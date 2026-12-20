// Emulador mínimo do Supabase (Auth + PostgREST) para teste local de ponta a
// ponta. Executa a migração real em um Postgres embutido (PGlite) e aplica as
// mesmas políticas de acesso (RLS) por papel: anon ou authenticated.
// NÃO é usado em produção. Uso: node scripts/e2e/mock-supabase.mjs
import { createServer } from "node:http";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const PORT = Number(process.env.MOCK_PORT ?? 54321);
const ANON_KEY = process.env.MOCK_ANON_KEY ?? "mock-publishable-key";
const SECRET = "segredo-apenas-para-teste-local";

const USERS = [
  { id: "11111111-1111-4111-8111-111111111111", email: "paulu@paulus.test", password: "SenhaForte#2026", admin: true },
  { id: "22222222-2222-4222-8222-222222222222", email: "funcionario@paulus.test", password: "OutraSenha#2026", admin: false },
];

const db = new PGlite({ extensions: { unaccent } });
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema extensions; create schema auth;
  create table auth.users (id uuid primary key, email text unique);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public, extensions to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`);
const dir = join(process.cwd(), "supabase", "migrations");
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(dir, f), "utf8"));
}
for (const u of USERS) {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [u.id, u.email]);
  if (u.admin) await db.query("insert into public.admins (user_id) values ($1)", [u.id]);
}

// ---------------------------------------------------------------- JWT ------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function sign(payload) {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64(payload);
  const sig = createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
function verify(token) {
  const [h, p, s] = String(token).split(".");
  if (!h || !p || !s) return null;
  const expected = createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
  if (expected !== s) return null;
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  if (payload.exp * 1000 < Date.now()) return null;
  return payload;
}
const refreshTokens = new Map();
function session(user) {
  const now = Math.floor(Date.now() / 1000);
  const ttl = Number(process.env.MOCK_JWT_TTL ?? 3600);
  const access_token = sign({
    sub: user.id, email: user.email, role: "authenticated", aud: "authenticated",
    iat: now, exp: now + ttl, aal: "aal1", session_id: randomUUID(), is_anonymous: false,
  });
  const refresh_token = randomBytes(16).toString("hex");
  refreshTokens.set(refresh_token, user.id);
  return { access_token, token_type: "bearer", expires_in: ttl, expires_at: now + ttl, refresh_token, user: publicUser(user) };
}
function publicUser(u) {
  return {
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
    email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: {},
    identities: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", is_anonymous: false,
  };
}

// ------------------------------------------------------------ helpers ------
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}
async function asRole(claims, sql, params) {
  return serial(async () => {
    await db.exec("begin");
    try {
      await db.exec(`set local role ${claims ? "authenticated" : "anon"}`);
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [claims?.sub ?? ""]);
      const r = await db.query(sql, params);
      await db.exec("commit");
      return r.rows;
    } catch (e) {
      await db.exec("rollback");
      throw e;
    }
  });
}
const IDENT = /^[a-z_][a-z0-9_]*$/;
function cols(select) {
  if (!select || select === "*") return "*";
  const list = select.split(",").map((c) => c.trim());
  if (!list.every((c) => IDENT.test(c))) throw Object.assign(new Error("select inválido"), { code: "PGRST100" });
  return list.map((c) => `"${c}"`).join(", ");
}
function filters(searchParams, startAt = 1) {
  const where = [];
  const params = [];
  for (const [k, v] of searchParams) {
    if (["select", "limit", "order", "columns"].includes(k)) continue;
    if (!IDENT.test(k) || !v.startsWith("eq.")) throw Object.assign(new Error(`filtro não suportado: ${k}`), { code: "PGRST100" });
    params.push(v.slice(3));
    where.push(`"${k}" = $${startAt + params.length - 1}`);
  }
  return { where: where.length ? ` where ${where.join(" and ")}` : "", params };
}
function send(res, status, body, extra = {}) {
  res.writeHead(status, { "content-type": "application/json", ...extra });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
function pgError(res, e) {
  const status = e.code === "42501" ? 403 : e.code === "23505" ? 409 : e.code?.startsWith("PGRST") ? 400 : 400;
  send(res, status, { code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: null });
}
function respondRows(req, res, rows) {
  const wantsObject = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  if (wantsObject) {
    if (rows.length !== 1) {
      return send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `${rows.length} rows`, hint: null });
    }
    return send(res, 200, rows[0]);
  }
  send(res, 200, rows);
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  if (!raw) return {};
  if ((req.headers["content-type"] ?? "").includes("x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(raw));
  return JSON.parse(raw);
}

// ------------------------------------------------------------- server ------
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.headers.apikey !== ANON_KEY) return send(res, 401, { message: "Invalid API key" });
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const claims = bearer && bearer !== ANON_KEY ? verify(bearer) : null;

    // ---- Auth
    if (url.pathname === "/auth/v1/token" && req.method === "POST") {
      const body = await readBody(req);
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") {
        const user = USERS.find((u) => u.email === String(body.email).toLowerCase() && u.password === body.password);
        if (!user) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return send(res, 200, session(user));
      }
      if (grant === "refresh_token") {
        const id = refreshTokens.get(body.refresh_token);
        refreshTokens.delete(body.refresh_token);
        const user = USERS.find((u) => u.id === id);
        if (!user) return send(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        return send(res, 200, session(user));
      }
      return send(res, 400, { error_code: "unsupported_grant_type", msg: "unsupported" });
    }
    if (url.pathname === "/auth/v1/user" && req.method === "GET") {
      if (!claims) return send(res, 403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" });
      return send(res, 200, publicUser(USERS.find((u) => u.id === claims.sub)));
    }
    if (url.pathname === "/auth/v1/logout") return send(res, 204);
    if (url.pathname === "/auth/v1/signup") return send(res, 422, { error_code: "signup_disabled", msg: "Signups not allowed" });
    if (url.pathname.startsWith("/auth/v1/.well-known/jwks.json")) return send(res, 200, { keys: [] });

    // ---- PostgREST: RPC
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (rpc && req.method === "POST") {
      const body = await readBody(req);
      const names = Object.keys(body);
      if (!names.every((n) => IDENT.test(n))) return send(res, 400, { code: "PGRST100", message: "arg inválido" });
      const args = names.map((n, i) => `${n} => $${i + 1}`).join(", ");
      const rows = await asRole(claims, `select * from public.${rpc[1]}(${args})`, names.map((n) => body[n]));
      return respondRows(req, res, rows);
    }

    // ---- PostgREST: tabelas
    const table = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
    if (table) {
      const name = table[1];
      const select = cols(url.searchParams.get("select"));
      if (req.method === "GET") {
        const f = filters(url.searchParams);
        return respondRows(req, res, await asRole(claims, `select ${select} from public."${name}"${f.where}`, f.params));
      }
      if (req.method === "POST") {
        const body = await readBody(req);
        const keys = Object.keys(body);
        if (!keys.every((k) => IDENT.test(k))) throw new Error("coluna inválida");
        const sql = `insert into public."${name}" (${keys.map((k) => `"${k}"`).join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning ${select}`;
        const rows = await asRole(claims, sql, keys.map((k) => body[k]));
        return respondRows(req, res, rows);
      }
      if (req.method === "PATCH") {
        const body = await readBody(req);
        const keys = Object.keys(body);
        if (!keys.every((k) => IDENT.test(k))) throw new Error("coluna inválida");
        const f = filters(url.searchParams, keys.length + 1);
        const sql = `update public."${name}" set ${keys.map((k, i) => `"${k}" = $${i + 1}`).join(", ")}${f.where} returning ${select}`;
        const rows = await asRole(claims, sql, [...keys.map((k) => body[k]), ...f.params]);
        return respondRows(req, res, rows);
      }
    }
    send(res, 404, { message: `rota não emulada: ${req.method} ${url.pathname}` });
  } catch (e) {
    pgError(res, e);
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`Supabase emulado em http://127.0.0.1:${PORT}`));
