// Testa a migração SQL em um Postgres embutido (PGlite), simulando os papéis
// do Supabase (anon, authenticated) e a função auth.uid().
// Uso: npm run test:db
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const dir = join(process.cwd(), "supabase", "migrations");
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

const db = new PGlite({ extensions: { unaccent } });

// --- Simulação mínima do ambiente Supabase --------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key, email text unique);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public, extensions to anon, authenticated;
  -- O Supabase concede privilégios padrão amplos; a migração deve revogá-los.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`);

for (const file of migrations) {
  await db.exec(readFileSync(join(dir, file), "utf8"));
}
// Rodar duas vezes confirma que a migração não quebra se reaplicada.
for (const file of migrations) {
  await db.exec(readFileSync(join(dir, file), "utf8"));
}

const ADMIN = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
await db.exec(`
  insert into auth.users values ('${ADMIN}', 'admin@exemplo.com'), ('${OTHER}', 'outro@exemplo.com');
  insert into public.admins (user_id) select id from auth.users where email = 'admin@exemplo.com';
`);

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FALHOU  ${name}\n        ${e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function as(role, uid, fn) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
async function fails(promise, msg) {
  try {
    await promise;
  } catch {
    return;
  }
  throw new Error(msg);
}

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz012345-_ab";
const TOKEN2 = "ZyXwVuTsRqPoNmLkJiHgFeDcBa98765432";

console.log("Migração aplicada. Testes:");

await check("admin cadastra cliente com status padrão Inativo", async () => {
  const r = await as("authenticated", ADMIN, () =>
    db.query(
      `insert into public.clients (full_name, whatsapp, verification_token)
       values ('João da Silva', '85999998888', $1) returning status, created_at`,
      [TOKEN],
    ),
  );
  assert(r.rows[0].status === "inativo", "status padrão deveria ser inativo");
  assert(r.rows[0].created_at, "created_at deveria ser preenchido");
});

await check("admin cadastra segundo cliente (nome único)", async () => {
  await as("authenticated", ADMIN, () =>
    db.query(
      `insert into public.clients (full_name, whatsapp, status, verification_token)
       values ('Madonna', '1133334444', 'ativo', $1)`,
      [TOKEN2],
    ),
  );
});

await check("token duplicado é rejeitado pelo banco", () =>
  fails(
    as("authenticated", ADMIN, () =>
      db.query(
        `insert into public.clients (full_name, whatsapp, verification_token) values ('X Y', '85988887777', $1)`,
        [TOKEN],
      ),
    ),
    "aceitou token duplicado",
  ),
);

await check("WhatsApp inválido é rejeitado pelo banco", () =>
  fails(
    as("authenticated", ADMIN, () =>
      db.query(
        `insert into public.clients (full_name, whatsapp, verification_token) values ('X Y', '0599', $1)`,
        ["b".repeat(40)],
      ),
    ),
    "aceitou WhatsApp inválido",
  ),
);

await check("token curto/fraco é rejeitado pelo banco", () =>
  fails(
    as("authenticated", ADMIN, () =>
      db.query(
        `insert into public.clients (full_name, whatsapp, verification_token) values ('X Y', '85988887777', 'abc')`,
      ),
    ),
    "aceitou token curto",
  ),
);

await check("verificação pública (anon) mostra só nome abreviado e status", async () => {
  const r = await as("anon", null, () =>
    db.query("select * from public.verify_client($1)", [TOKEN]),
  );
  assert(r.rows.length === 1, "deveria encontrar 1 linha");
  const keys = Object.keys(r.rows[0]).sort().join(",");
  assert(keys === "display_name,status", `colunas inesperadas: ${keys}`);
  assert(r.rows[0].display_name === "João S.", `nome: ${r.rows[0].display_name}`);
  assert(r.rows[0].status === "inativo", "status");
});

await check("nome único aparece sem inicial", async () => {
  const r = await as("anon", null, () =>
    db.query("select * from public.verify_client($1)", [TOKEN2]),
  );
  assert(r.rows[0].display_name === "Madonna", r.rows[0].display_name);
});

await check("token inexistente ou malformado não retorna nada", async () => {
  const a = await as("anon", null, () =>
    db.query("select * from public.verify_client($1)", ["x".repeat(40)]),
  );
  const b = await as("anon", null, () =>
    db.query("select * from public.verify_client($1)", ["' or 1=1 --"]),
  );
  assert(a.rows.length === 0 && b.rows.length === 0, "retornou linhas");
});

await check("anon não lê a tabela de clientes", () =>
  fails(as("anon", null, () => db.query("select * from public.clients")), "anon leu clients"),
);

await check("anon não usa busca nem totais do painel", async () => {
  await fails(as("anon", null, () => db.query("select * from public.search_clients('', 'todos')")), "anon buscou");
  await fails(as("anon", null, () => db.query("select * from public.client_counts()")), "anon contou");
});

await check("anon não insere cliente", () =>
  fails(
    as("anon", null, () =>
      db.query(`insert into public.clients (full_name, whatsapp, verification_token) values ('A B', '85988887777', $1)`, ["c".repeat(40)]),
    ),
    "anon inseriu",
  ),
);

await check("usuário autenticado não-admin não vê nem altera clientes", async () => {
  const r = await as("authenticated", OTHER, () => db.query("select * from public.clients"));
  assert(r.rows.length === 0, "não-admin viu clientes");
  const s = await as("authenticated", OTHER, () => db.query("select * from public.search_clients('', 'todos')"));
  assert(s.rows.length === 0, "não-admin buscou clientes");
  const u = await as("authenticated", OTHER, () => db.query("update public.clients set status = 'ativo' returning id"));
  assert(u.rows.length === 0, "não-admin atualizou");
  await fails(
    as("authenticated", OTHER, () =>
      db.query(`insert into public.clients (full_name, whatsapp, verification_token) values ('A B', '85988887777', $1)`, ["d".repeat(40)]),
    ),
    "não-admin inseriu",
  );
  const c = await as("authenticated", OTHER, () => db.query("select * from public.client_counts()"));
  assert(Number(c.rows[0].total) === 0, "não-admin contou clientes");
});

await check("não-admin não consegue se autopromover", () =>
  fails(
    as("authenticated", OTHER, () => db.query(`insert into public.admins (user_id) values ('${OTHER}')`)),
    "autopromoção permitida",
  ),
);

await check("admin vê o próprio registro em admins; outro usuário não", async () => {
  const a = await as("authenticated", ADMIN, () => db.query("select * from public.admins"));
  const o = await as("authenticated", OTHER, () => db.query("select * from public.admins"));
  assert(a.rows.length === 1 && o.rows.length === 0, "visibilidade de admins incorreta");
});

await check("admin ativa cliente e verificação reflete na hora", async () => {
  await as("authenticated", ADMIN, () =>
    db.query("update public.clients set status = 'ativo' where verification_token = $1", [TOKEN]),
  );
  const r = await as("anon", null, () => db.query("select * from public.verify_client($1)", [TOKEN]));
  assert(r.rows[0].status === "ativo", "status não mudou");
});

await check("editar ficha mantém token e data de cadastro", async () => {
  const before = await db.query("select verification_token, created_at from public.clients where verification_token = $1", [TOKEN]);
  await as("authenticated", ADMIN, () =>
    db.query(
      "update public.clients set full_name = 'João Pedro Souza', whatsapp = '85911112222', created_at = '2000-01-01' where verification_token = $1",
      [TOKEN],
    ),
  );
  const after = await db.query("select verification_token, created_at from public.clients where verification_token = $1", [TOKEN]);
  assert(after.rows.length === 1, "token mudou");
  assert(+after.rows[0].created_at === +before.rows[0].created_at, "created_at mudou");
  const v = await as("anon", null, () => db.query("select * from public.verify_client($1)", [TOKEN]));
  assert(v.rows[0].display_name === "João S.", v.rows[0].display_name);
});

await check("token não pode ser alterado", () =>
  fails(
    as("authenticated", ADMIN, () =>
      db.query("update public.clients set verification_token = $1 where verification_token = $2", ["e".repeat(40), TOKEN]),
    ),
    "token alterado",
  ),
);

await check("busca por nome ignora acentos e maiúsculas", async () => {
  const r = await as("authenticated", ADMIN, () => db.query("select full_name from public.search_clients('joao pedro', 'todos')"));
  assert(r.rows.length === 1, `encontrou ${r.rows.length}`);
});

await check("busca por WhatsApp com e sem máscara", async () => {
  for (const q of ["85911112222", "(85) 91111-2222", "+55 85 91111-2222", "1111-2"]) {
    const r = await as("authenticated", ADMIN, () => db.query("select full_name from public.search_clients($1, 'todos')", [q]));
    assert(r.rows.length === 1, `consulta "${q}" encontrou ${r.rows.length}`);
  }
});

await check("filtros e totais", async () => {
  await as("authenticated", ADMIN, () =>
    db.query("update public.clients set status = 'inativo' where full_name = 'Madonna'"),
  );
  const at = await as("authenticated", ADMIN, () => db.query("select * from public.search_clients('', 'ativo')"));
  const in_ = await as("authenticated", ADMIN, () => db.query("select * from public.search_clients('', 'inativo')"));
  const c = await as("authenticated", ADMIN, () => db.query("select * from public.client_counts()"));
  assert(at.rows.length === 1 && in_.rows.length === 1, "filtros incorretos");
  const t = c.rows[0];
  assert(Number(t.total) === 2 && Number(t.ativos) === 1 && Number(t.inativos) === 1, JSON.stringify(t));
});

await check("curingas na busca são tratados como texto", async () => {
  const r = await as("authenticated", ADMIN, () => db.query("select * from public.search_clients('%', 'todos')"));
  assert(r.rows.length === 0, "% casou com tudo");
});

console.log(failures ? `\n${failures} teste(s) falharam.` : "\nTodos os testes do banco passaram.");
process.exit(failures ? 1 : 0);
