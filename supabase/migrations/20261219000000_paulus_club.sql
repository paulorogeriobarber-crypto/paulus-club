-- =============================================================================
-- Paulu's Club — Verificação de Clientes
-- Migração inicial: administradores, clientes, políticas de acesso (RLS) e
-- funções usadas pelo painel e pela página pública de verificação.
--
-- Pode ser aplicada no SQL Editor do Supabase ou com `supabase db push`.
-- É idempotente nas partes onde isso é seguro (extensões e funções).
-- =============================================================================

create extension if not exists unaccent with schema extensions;

-- -----------------------------------------------------------------------------
-- Administradores autorizados
-- Somente contas do Supabase Auth listadas aqui podem usar o painel.
-- Inserções nesta tabela são feitas manualmente pelo dono do projeto
-- (SQL Editor), nunca pelo aplicativo.
-- -----------------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.admins is
  'Contas do Supabase Auth autorizadas a acessar o painel do Paulu''s Club.';

alter table public.admins enable row level security;

revoke all on table public.admins from public, anon, authenticated;
grant select on table public.admins to authenticated;

drop policy if exists "admins: cada conta lê apenas o próprio registro" on public.admins;
create policy "admins: cada conta lê apenas o próprio registro"
  on public.admins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Verdadeiro quando a sessão atual pertence a um administrador autorizado.
-- SECURITY DEFINER para poder ser usada dentro das políticas sem recursão.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a where a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- -----------------------------------------------------------------------------
-- Clientes
-- -----------------------------------------------------------------------------
create table if not exists public.clients (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null
                     constraint clients_full_name_length
                     check (char_length(btrim(full_name)) between 2 and 120),
  -- Somente dígitos: DDD + número (10 dígitos para fixo, 11 para celular).
  whatsapp           text not null
                     constraint clients_whatsapp_format
                     check (whatsapp ~ '^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$'),
  status             text not null default 'inativo'
                     constraint clients_status_values
                     check (status in ('ativo', 'inativo')),
  -- Token aleatório gerado no servidor (base64url, 32+ caracteres).
  verification_token text not null
                     constraint clients_verification_token_key unique
                     constraint clients_verification_token_format
                     check (verification_token ~ '^[A-Za-z0-9_-]{32,64}$'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.clients is 'Fichas de clientes do Paulu''s Club.';
comment on column public.clients.verification_token is
  'Token do link individual de verificação e do QR Code. Imutável.';

create index if not exists clients_status_idx on public.clients (status);
create index if not exists clients_created_at_idx on public.clients (created_at desc);

-- Mantém o token e a data de cadastro imutáveis e atualiza updated_at.
create or replace function public.clients_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.verification_token is distinct from old.verification_token then
    raise exception 'O token de verificação não pode ser alterado.'
      using errcode = '42501';
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists clients_before_update on public.clients;
create trigger clients_before_update
  before update on public.clients
  for each row execute function public.clients_before_update();

-- Na inserção, a data de cadastro é sempre a do banco.
create or replace function public.clients_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists clients_before_insert on public.clients;
create trigger clients_before_insert
  before insert on public.clients
  for each row execute function public.clients_before_insert();

alter table public.clients enable row level security;

-- Visitantes (anon) não têm nenhum acesso direto à tabela.
revoke all on table public.clients from public, anon, authenticated;
grant select, insert, update on table public.clients to authenticated;

drop policy if exists "clients: administradores leem" on public.clients;
create policy "clients: administradores leem"
  on public.clients for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "clients: administradores cadastram" on public.clients;
create policy "clients: administradores cadastram"
  on public.clients for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "clients: administradores editam" on public.clients;
create policy "clients: administradores editam"
  on public.clients for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- Nome abreviado: primeiro nome + inicial do último sobrenome ("João S.").
-- -----------------------------------------------------------------------------
create or replace function public.short_display_name(p_full_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[];
  n int;
begin
  parts := regexp_split_to_array(
    btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), ' '
  );
  n := coalesce(array_length(parts, 1), 0);
  if n = 0 or parts[1] = '' then
    return '';
  elsif n = 1 then
    return parts[1];
  end if;
  return parts[1] || ' ' || upper(left(parts[n], 1)) || '.';
end;
$$;

revoke all on function public.short_display_name(text) from public, anon;
grant execute on function public.short_display_name(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Verificação pública
-- Única porta de entrada para visitantes: recebe um token e devolve somente o
-- nome abreviado e o status daquele cadastro. Nunca expõe nome completo,
-- WhatsApp ou outros clientes.
-- -----------------------------------------------------------------------------
create or replace function public.verify_client(p_token text)
returns table (display_name text, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select public.short_display_name(c.full_name), c.status
  from public.clients c
  where p_token ~ '^[A-Za-z0-9_-]{32,64}$'
    and c.verification_token = p_token
  limit 1;
$$;

revoke all on function public.verify_client(text) from public;
grant execute on function public.verify_client(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Funções do painel (SECURITY INVOKER: respeitam as políticas acima, então
-- quem não é administrador recebe zero linhas).
-- -----------------------------------------------------------------------------
create or replace function public.search_clients(
  p_query  text default '',
  p_status text default 'todos'
)
returns setof public.clients
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  q      text := btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'));
  digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  pattern text;
begin
  if p_status not in ('todos', 'ativo', 'inativo') then
    p_status := 'todos';
  end if;

  -- Busca por WhatsApp: consulta sem letras, com ou sem máscara.
  if q <> '' and q !~ '[[:alpha:]]' and digits <> '' then
    if char_length(digits) >= 12 and left(digits, 2) = '55' then
      digits := substr(digits, 3);
    end if;
    return query
      select c.* from public.clients c
      where (p_status = 'todos' or c.status = p_status)
        and strpos(c.whatsapp, digits) > 0
      order by c.created_at desc
      limit 500;
    return;
  end if;

  -- Busca por nome: sem diferenciar maiúsculas nem acentos.
  pattern := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select c.* from public.clients c
    where (p_status = 'todos' or c.status = p_status)
      and (
        q = ''
        or extensions.unaccent(lower(regexp_replace(c.full_name, '\s+', ' ', 'g')))
           like '%' || extensions.unaccent(lower(pattern)) || '%'
      )
    order by c.created_at desc
    limit 500;
end;
$$;

revoke all on function public.search_clients(text, text) from public, anon;
grant execute on function public.search_clients(text, text) to authenticated;

create or replace function public.client_counts()
returns table (total bigint, ativos bigint, inativos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where c.status = 'ativo'),
    count(*) filter (where c.status = 'inativo')
  from public.clients c;
$$;

revoke all on function public.client_counts() from public, anon;
grant execute on function public.client_counts() to authenticated;
