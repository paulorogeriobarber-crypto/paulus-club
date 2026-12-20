# Paulu's Club — Verificação de Clientes

Aplicativo da **Paulu's Barbershop** para cadastrar clientes do Paulu's Club e
verificar, por link ou QR Code, se cada cliente está **ativo** ou **inativo**.

- **Painel administrativo** (`/admin`): login por nome de usuário e senha,
  totais, busca por nome ou WhatsApp, filtros, cadastro, edição, ativação e
  inativação, cópia do link e QR Code em PNG.
- **Verificação pública** (`/verificar/<token>`): sem login, mostra só o nome
  abreviado (ex.: “João S.”) e “CLIENTE ATIVO” ou “CLIENTE INATIVO”, consultando
  o banco a cada acesso.

Tecnologias: Next.js 16 (App Router), TypeScript, Tailwind CSS 4 e Supabase
(Auth + Postgres com RLS).

---

## Sumário

1. [Instalar e executar](#1-instalar-e-executar)
2. [Criar o projeto no Supabase e aplicar a migração](#2-supabase-migração)
3. [Criar e autorizar o primeiro administrador](#3-primeiro-administrador)
4. [Publicar na Vercel](#4-publicar-na-vercel)
5. [Segurança: como o acesso é restrito](#5-segurança)
6. [Verificações e testes](#6-verificações-e-testes)
7. [Logomarca e personalização](#7-logomarca)
8. [Estrutura do projeto](#8-estrutura)

---

## 1. Instalar e executar

Requisitos: Node.js 20.9 ou superior (recomendado 22) e npm.

```bash
npm install
cp .env.example .env.local   # depois edite os valores (veja a seção 2)
npm run dev                  # http://localhost:3000
```

Scripts úteis:

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build e execução de produção |
| `npm run typecheck` | Checagem de tipos |
| `npm run lint` | Lint (ESLint) |
| `npm run test:db` | Testa a migração SQL e as políticas de acesso num Postgres embutido |

### Variáveis de ambiente

Todas são lidas **somente no servidor** (nenhuma usa `NEXT_PUBLIC_`).

| Variável | Exemplo | Para que serve |
| --- | --- | --- |
| `SUPABASE_URL` | `https://abcd.supabase.co` | URL do projeto Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | Chave pública (publishable). Em projetos antigos, a chave `anon`. **Nunca** use a chave secreta/`service_role` |
| `ADMIN_USERS` | `paulu:paulu@exemplo.com.br` | Associa o nome de usuário do login ao e-mail da conta no Supabase. Vários: separe por vírgula |
| `PUBLIC_APP_URL` | `https://club.paulusbarbershop.com.br` | Domínio público usado nos links e QR Codes (sem barra final) |
| `APP_TIMEZONE` | `America/Fortaleza` | Opcional. Fuso das datas exibidas |

O app não precisa da chave `service_role`: o painel usa a sessão do
administrador (sujeita às políticas do banco) e a página pública usa apenas a
função `verify_client`.

---

## 2. Supabase: migração

1. Crie um projeto em [supabase.com](https://supabase.com) (região sugerida: São Paulo).
2. Em **Project Settings → API Keys** (ou no botão **Connect**), copie a **URL do
   projeto** e a **publishable key** para `SUPABASE_URL` e
   `SUPABASE_PUBLISHABLE_KEY` no `.env.local`.
3. Aplique a migração `supabase/migrations/20261219000000_paulus_club.sql`,
   de uma destas formas:
   - **SQL Editor** do painel do Supabase: abra *New query*, cole o conteúdo
     do arquivo inteiro e clique em **Run**; ou
   - **Supabase CLI**: `npx supabase link --project-ref <ref>` e depois
     `npx supabase db push`.

A migração cria:

- `public.admins` — contas autorizadas a usar o painel.
- `public.clients` — fichas (nome completo, WhatsApp, status com padrão
  `inativo`, token de verificação único, datas).
- Políticas RLS: somente administradores leem, cadastram e editam clientes;
  visitantes não têm acesso à tabela.
- Funções: `verify_client` (pública, devolve só nome abreviado e status),
  `search_clients` e `client_counts` (painel), `is_admin` e
  `short_display_name`.
- Gatilhos que impedem alterar o token e a data de cadastro.

4. **Desative cadastros públicos**: em **Authentication → Sign In / Providers**
   (seção *User Signups*), desligue **Allow new users to sign up**. O app não
   tem tela de criação de conta e, mesmo que alguém criasse uma conta pela API,
   ela não teria acesso (não estaria em `public.admins`), mas desligar evita
   contas indesejadas.

---

## 3. Primeiro administrador

O login do app pede **nome de usuário** e **senha**. O Supabase Auth trabalha
com e-mail; por isso o nome de usuário é associado ao e-mail na variável
privada `ADMIN_USERS`. **A senha é definida por você no Supabase** e nunca fica
no código nem nas variáveis do app.

**Passo 1 — criar a conta e definir a senha (no Supabase):**

1. Abra **Authentication → Users**.
2. Clique em **Add user → Create new user**.
3. Informe o e-mail (ex.: `paulu@exemplo.com.br`) e **digite a senha que você
   quer usar no login**. Marque **Auto Confirm User**.
4. Clique em **Create user**.

> Para trocar a senha depois: em **Authentication → Users**, abra o usuário e
> use a opção de enviar link de recuperação, ou exclua e recrie o usuário com a
> nova senha (e repita o passo 2).

**Passo 2 — autorizar a conta (SQL Editor):**

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'paulu@exemplo.com.br';
```

Para revogar o acesso: `delete from public.admins where user_id = (select id from auth.users where email = '...');`

**Passo 3 — associar o nome de usuário ao e-mail (variável do app):**

```env
ADMIN_USERS=paulu:paulu@exemplo.com.br
```

Pronto: em `/login`, entre com usuário `paulu` e a senha definida no passo 1.
O nome de usuário não diferencia maiúsculas de minúsculas.

Para mais administradores, repita os passos e liste todos:
`ADMIN_USERS=paulu:paulu@exemplo.com.br,recepcao:recepcao@exemplo.com.br`.

---

## 4. Publicar na Vercel

1. Envie o projeto para um repositório no GitHub (ou GitLab/Bitbucket).
2. Na Vercel: **Add New → Project**, importe o repositório. O framework
   (Next.js) é detectado automaticamente; não é preciso alterar os comandos.
3. Em **Settings → Environment Variables**, cadastre para *Production* (e, se
   quiser, *Preview*):
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `ADMIN_USERS`
   - `PUBLIC_APP_URL` — o domínio público final, por exemplo
     `https://club.paulusbarbershop.com.br`
4. Clique em **Deploy**.
5. **Domínio dos QR Codes**: em **Settings → Domains**, adicione o domínio
   (ex.: `club.paulusbarbershop.com.br`) e configure o DNS conforme a Vercel
   indicar. Use exatamente esse endereço em `PUBLIC_APP_URL` e faça um novo
   deploy (**Deployments → … → Redeploy**) sempre que mudar a variável.

> **Importante:** os QR Codes apontam para `PUBLIC_APP_URL/verificar/<token>`.
> Defina o domínio definitivo **antes** de imprimir ou enviar QR Codes. Se a
> variável não existir, o app usa o domínio de produção `*.vercel.app` e mostra
> um aviso no painel.

---

## 5. Segurança

- **Login somente administrativo**: não há cadastro público de conta. O nome
  de usuário é convertido em e-mail apenas no servidor.
- **Autorização no servidor a cada operação**: o `proxy` (`src/proxy.ts`)
  renova a sessão e manda para `/login` quem não tem sessão; cada página do
  painel, cada Server Action e o download do QR Code chamam `getAdmin()`, que
  valida o JWT com o Supabase e confere a tabela `public.admins`.
- **Reforço no banco (RLS)**: mesmo com uma sessão válida, contas fora de
  `public.admins` não leem nem alteram clientes. Visitantes (`anon`) só
  executam `verify_client`, que devolve **apenas** nome abreviado e status.
- **Token de verificação**: 256 bits aleatórios gerados no servidor
  (`crypto.randomBytes`), com restrição `unique` no banco e nova tentativa
  automática em caso de colisão. O token não muda ao editar a ficha ou o status.
- **Sem cache na verificação**: a consulta ocorre no servidor a cada acesso
  (`connection()` + `Cache-Control: no-store`).
- **Sessão expirada**: o painel redireciona para `/login` com a mensagem
  “Sua sessão expirou ou não foi encontrada”.

---

## 6. Verificações e testes

```bash
npm run typecheck
npm run lint
npm run build
npm run test:db        # migração + RLS num Postgres embutido (PGlite)
```

### Teste de ponta a ponta local (opcional)

Há um teste em navegador real que percorre todo o fluxo (login, cadastro,
cópia do link, QR Code, verificação sem login, ativação, edição, busca,
filtros, acesso negado e “Sair”). Ele usa um **emulador local** do Supabase
(`scripts/e2e/mock-supabase.mjs`) que executa a migração real em um Postgres
embutido e aplica as mesmas políticas. Precisa do Google Chrome instalado.

```bash
npm run build
node scripts/e2e/mock-supabase.mjs &
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=mock-publishable-key \
ADMIN_USERS=paulu:paulu@paulus.test PUBLIC_APP_URL=http://127.0.0.1:3000 \
npx next start -H 127.0.0.1 -p 3000 &
node scripts/e2e/flow.test.mjs   # CHROME_PATH=/caminho/do/chrome se necessário
```

### Roteiro manual com o Supabase real

1. Entre em `/login` com o nome de usuário e a senha.
2. Cadastre um cliente (fica **Inativo**) e toque em **Copiar link**.
3. Escaneie o QR Code com outro celular: deve aparecer **CLIENTE INATIVO**, sem login.
4. No painel, toque em **Ativar cliente**; recarregue o mesmo link: **CLIENTE ATIVO**.
5. Edite a ficha e confirme que o link e o QR Code continuam funcionando.
6. Em uma janela anônima, abra `/admin`: deve ir para `/login`. A página
   pública mostra só o nome abreviado e o status.

> Para testar com o celular na rede local durante o desenvolvimento, use
> `npm run dev -- -H 0.0.0.0` e `PUBLIC_APP_URL=http://<IP-do-computador>:3000`.

---

## 7. Logomarca

O espaço da logomarca usa `public/brand/logo.svg` (um marcador provisório).
Substitua esse arquivo pela logomarca oficial da Paulu's Barbershop. Se o
arquivo for PNG, salve como `public/brand/logo.png` e altere `LOGO_SRC` em
`src/components/brand.tsx`. A logo aparece no login, no topo do painel e na
página de verificação, sobre fundo verde — prefira uma versão clara/dourada.

Cores da identidade (em `src/app/globals.css`): verde `#0A332A`, dourado
`#C29E78`, branco `#FCFCFC` e grafite `#151515`.

---

## 8. Estrutura

```
src/
  proxy.ts                        renova sessão e protege /admin
  app/
    login/                        tela de login, ações de entrar e sair
    admin/                        painel, ações (cadastrar, editar, status)
      clientes/novo/              cadastro
      clientes/[id]/              ficha, QR Code
      clientes/[id]/qrcode/       download do QR Code em PNG (exige admin)
    verificar/[token]/            verificação pública
  components/                     marca, formulários, botões
  lib/
    auth.ts                       getAdmin/requireAdmin (sessão + tabela admins)
    env.ts                        configuração privada do servidor
    supabase/server.ts            clientes Supabase (sessão e público)
    whatsapp.ts, names.ts, ...    validação, formatação, nome abreviado
supabase/migrations/              migração SQL
scripts/                          testes da migração e de ponta a ponta
```
