// Teste de ponta a ponta do fluxo pedido (seção 6), em navegador real
// (Chrome headless) contra o app em produção local + Supabase emulado.
// Pré-requisitos: mock-supabase.mjs e `next start` rodando.
// Uso: APP_URL=http://127.0.0.1:3000 node scripts/e2e/flow.test.mjs
import { chromium } from "playwright-core";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { mkdirSync } from "node:fs";

const APP = process.env.APP_URL ?? "http://127.0.0.1:3000";
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS_DIR ?? "e2e-screens";
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FALHOU  ${name}\n        ${e.message.split("\n")[0]}`);
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const admin = await browser.newContext({ ...phone, permissions: ["clipboard-read", "clipboard-write"] });
const page = await admin.newPage();

const NAME = "João Batista da Silva";
let clientUrl = "";
let link = "";

console.log("Fluxo de validação:");

await step("painel sem sessão redireciona para /login", async () => {
  await page.goto(`${APP}/admin`);
  assert(new URL(page.url()).pathname === "/login", `foi para ${page.url()}`);
  await page.screenshot({ path: `${SHOTS}/01-login.png` });
});

await step("senha errada mostra erro em português", async () => {
  await page.fill("#username", "paulu");
  await page.fill("#password", "errada");
  await page.click("button[type=submit]");
  await page.getByText("Nome de usuário ou senha inválidos.").waitFor({ timeout: 10000 });
});

await step("usuário autenticado que não é admin é recusado", async () => {
  const ctx = await browser.newContext(phone);
  const p = await ctx.newPage();
  // "funcionario" não está em ADMIN_USERS → mesma mensagem genérica
  await p.goto(`${APP}/login`);
  await p.fill("#username", "funcionario");
  await p.fill("#password", "OutraSenha#2026");
  await p.click("button[type=submit]");
  await p.getByText(/inválidos|não tem permissão/).waitFor({ timeout: 10000 });
  await p.goto(`${APP}/admin`);
  assert(new URL(p.url()).pathname === "/login", "não-admin entrou no painel");
  await ctx.close();
});

await step("1. entra em /login com nome de usuário e senha", async () => {
  await page.fill("#username", "Paulu");
  await page.fill("#password", "SenhaForte#2026");
  await page.click("button[type=submit]");
  await page.waitForURL(`${APP}/admin`, { timeout: 15000 });
  await page.getByRole("heading", { name: "Clientes" }).waitFor();
  await page.screenshot({ path: `${SHOTS}/02-painel-vazio.png` });
});

await step("validação de WhatsApp no servidor", async () => {
  await page.click("text=Cadastrar cliente");
  await page.waitForURL(/\/admin\/clientes\/novo$/);
  await page.fill("#full_name", "Teste");
  await page.fill("#whatsapp", "0012345");
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  await page.getByText(/WhatsApp com DDD|DDD inválido/).waitFor({ timeout: 10000 });
});

await step("2. cadastra cliente (Inativo por padrão) e copia o link", async () => {
  await page.goto(`${APP}/admin/clientes/novo`);
  assert(await page.isChecked("input[name=status][value=inativo]"), "Inativo não é o padrão");
  await page.fill("#full_name", `  ${NAME}  `);
  await page.locator("#whatsapp").pressSequentially("85999998888");
  assert((await page.inputValue("#whatsapp")) === "(85) 99999-8888", `máscara: ${await page.inputValue("#whatsapp")}`);
  await page.screenshot({ path: `${SHOTS}/03-cadastro.png` });
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  await page.waitForURL(/\/admin\/clientes\/[0-9a-f-]{36}\?novo=1$/, { timeout: 15000 });
  clientUrl = page.url().split("?")[0];
  await page.getByText("Cliente cadastrado.").first().waitFor();
  await page.getByText("Inativo", { exact: true }).first().waitFor();
  link = (await page.locator("p.font-mono").textContent()).trim();
  assert(/^http:\/\/127\.0\.0\.1:3000\/verificar\/[A-Za-z0-9_-]{43}$/.test(link), `link: ${link}`);
  await page.getByRole("button", { name: "Copiar link" }).first().click();
  await page.getByText("Link copiado").first().waitFor();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert(clip === link, `área de transferência: ${clip}`);
  await page.screenshot({ path: `${SHOTS}/04-ficha.png`, fullPage: true });
});

async function qrFromDownload() {
  const res = await page.request.get(`${clientUrl}/qrcode`);
  assert(res.ok(), `download QR status ${res.status()}`);
  assert(res.headers()["content-type"] === "image/png", "não é PNG");
  assert(/attachment; filename="qrcode-paulus-club-.*\.png"/.test(res.headers()["content-disposition"]), "sem nome de arquivo");
  const png = PNG.sync.read(await res.body());
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert(code, "QR Code ilegível");
  return code.data;
}

await step("QR Code baixado em PNG contém a mesma URL do link", async () => {
  assert((await qrFromDownload()) === link, "QR diferente do link");
  const img = await page.locator("img[alt^='QR Code']").getAttribute("src");
  const png = PNG.sync.read(Buffer.from(img.split(",")[1], "base64"));
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert(code?.data === link, "QR exibido na ficha difere do link");
});

let visitor;
await step("3. outro aparelho (sem login) vê CLIENTE INATIVO", async () => {
  visitor = await (await browser.newContext(phone)).newPage();
  const res = await visitor.goto(link);
  await visitor.getByText("CLIENTE INATIVO").waitFor();
  const short = NAME.split(" ")[0] + " " + NAME.split(" ").at(-1)[0] + ".";
  await visitor.getByText(short, { exact: true }).waitFor();
  const html = await visitor.content();
  assert(!html.includes("Batista da Silva"), "nome completo vazou na página pública");
  assert(!html.includes("99999") && !html.includes("85999998888"), "WhatsApp vazou na página pública");
  assert((res.headers()["cache-control"] ?? "").includes("no-store"), `cache-control: ${res.headers()["cache-control"]}`);
  await visitor.screenshot({ path: `${SHOTS}/05-verificacao-inativo.png` });
});

await step("4. ativa no painel; recarregar o mesmo link mostra CLIENTE ATIVO", async () => {
  await page.getByRole("button", { name: "Ativar cliente" }).click();
  await page.getByRole("button", { name: "Inativar cliente" }).waitFor({ timeout: 10000 });
  await page.getByText("Ativo", { exact: true }).first().waitFor();
  await visitor.reload();
  await visitor.getByText("CLIENTE ATIVO").waitFor();
  await visitor.screenshot({ path: `${SHOTS}/06-verificacao-ativo.png` });
});

await step("lista e totais refletem o novo status", async () => {
  await page.goto(`${APP}/admin?filtro=ativos`);
  await page.getByText(NAME).waitFor();
  const [total, ativos, inativos] = (await page.locator("section[aria-label=Totais] p.tabular-nums").allInnerTexts()).map(Number);
  assert(total === ativos + inativos && ativos >= 1, `totais: ${total}/${ativos}/${inativos}`);
  await page.goto(`${APP}/admin?filtro=inativos`);
  assert((await page.getByText(NAME).count()) === 0, "cliente ativo aparece em Inativos");
});

await step("busca por nome (sem acento) e por WhatsApp com/sem máscara", async () => {
  for (const q of ["joao batista", "85999998888", "(85) 99999-8888", "+55 85 99999 8888"]) {
    await page.goto(`${APP}/admin?q=${encodeURIComponent(q)}`);
    await page.getByText(NAME).waitFor({ timeout: 5000 });
  }
  await page.goto(`${APP}/admin?q=${encodeURIComponent("ninguém com esse nome")}`);
  await page.getByText("Nenhum cliente encontrado.").waitFor();
});

await step("inativar e ativar pela lista", async () => {
  await page.goto(`${APP}/admin?q=${encodeURIComponent("joao batista")}`);
  await page.getByRole("button", { name: "Inativar cliente" }).click();
  await page.getByRole("button", { name: "Ativar cliente" }).waitFor({ timeout: 10000 });
  await visitor.reload();
  await visitor.getByText("CLIENTE INATIVO").waitFor();
  await page.getByRole("button", { name: "Ativar cliente" }).click();
  await page.getByRole("button", { name: "Inativar cliente" }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: `${SHOTS}/07-lista.png`, fullPage: true });
});

await step("5. edita a ficha; link e QR Code continuam funcionando", async () => {
  await page.goto(clientUrl);
  await page.fill("#full_name", "Carlos Eduardo Souza");
  await page.fill("#whatsapp", "(11) 3333-4444");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await page.getByText("Alterações salvas.").waitFor({ timeout: 10000 });
  await page.getByRole("heading", { name: "Carlos Eduardo Souza" }).waitFor();
  const after = (await page.locator("p.font-mono").textContent()).trim();
  assert(after === link, "link mudou após editar");
  assert((await qrFromDownload()) === link, "QR mudou após editar");
  await visitor.reload();
  await visitor.getByText("Carlos S.", { exact: true }).waitFor();
  await visitor.getByText("CLIENTE ATIVO").waitFor();
});

await step("token inválido ou inexistente", async () => {
  for (const t of ["abc", "x".repeat(43), "%27%20or%201%3D1--"]) {
    await visitor.goto(`${APP}/verificar/${t}`);
    await visitor.getByText("Não foi possível localizar este cadastro").waitFor();
  }
  await visitor.screenshot({ path: `${SHOTS}/08-nao-encontrado.png` });
});

await step("6. visitante não acessa painel, ficha nem download do QR", async () => {
  const ctx = visitor.context();
  for (const path of ["/admin", "/admin/clientes/novo", clientUrl.replace(APP, "")]) {
    await visitor.goto(`${APP}${path}`);
    assert(new URL(visitor.url()).pathname === "/login", `${path} acessível sem login`);
  }
  const res = await ctx.request.get(`${clientUrl}/qrcode`, { maxRedirects: 0 });
  assert([302, 307, 401].includes(res.status()), `qrcode sem login: ${res.status()}`);
});

await step("Sair encerra a sessão e o painel volta a exigir login", async () => {
  await page.goto(`${APP}/admin`);
  await page.getByRole("button", { name: "Sair" }).click();
  await page.waitForURL(/\/login\?motivo=saiu/);
  await page.getByText("Você saiu do painel.").waitFor();
  await page.goto(`${APP}/admin`);
  assert(new URL(page.url()).pathname === "/login", "painel acessível após sair");
});

await browser.close();
console.log(failures ? `\n${failures} etapa(s) falharam.` : "\nFluxo completo validado.");
process.exit(failures ? 1 : 0);
