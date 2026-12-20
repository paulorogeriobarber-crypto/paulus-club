import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ExternalLink, Plus, Search } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createSessionClient } from "@/lib/supabase/server";
import {
  filterToStatus,
  parseStatusFilter,
  verificationUrl,
  type Client,
  type StatusFilter,
} from "@/lib/clients";
import { publicAppUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { formatWhatsapp } from "@/lib/whatsapp";
import { StatusBadge } from "@/components/status-badge";
import { CopyLinkButton } from "@/components/copy-link-button";
import { StatusToggle } from "@/components/status-toggle";
import { setStatusAction } from "./actions";

export const metadata: Metadata = { title: "Painel" };

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const filter = parseStatusFilter(params.filtro);

  const supabase = await createSessionClient();
  const [countsResult, listResult] = await Promise.all([
    supabase.rpc("client_counts").single(),
    supabase.rpc("search_clients", { p_query: q, p_status: filterToStatus(filter) }),
  ]);

  const counts = (countsResult.data ?? { total: 0, ativos: 0, inativos: 0 }) as {
    total: number;
    ativos: number;
    inativos: number;
  };
  const clients = (listResult.data ?? []) as Client[];
  const loadError = countsResult.error || listResult.error;
  const urlConfig = publicAppUrl();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Paulu&rsquo;s Barbershop</p>
          <h1 className="font-display text-4xl font-semibold text-verde">Clientes</h1>
        </div>
        <Link href="/admin/clientes/novo" className="btn btn-primary w-full sm:w-auto">
          <Plus aria-hidden className="size-4" /> Cadastrar cliente
        </Link>
      </div>

      {!urlConfig.configured && process.env.NODE_ENV === "production" ? (
        <p className="rounded-xl bg-dourado/15 px-4 py-3 text-sm">
          A variável PUBLIC_APP_URL não está definida. Os links e QR Codes estão usando{" "}
          <strong>{urlConfig.url}</strong>. Defina o domínio público antes de distribuir os QR Codes.
        </p>
      ) : null}

      {loadError ? (
        <p role="alert" className="rounded-xl bg-alerta/10 px-4 py-3 text-sm text-alerta">
          Não foi possível carregar os clientes. Verifique a conexão com o Supabase e recarregue a página.
        </p>
      ) : null}

      <section aria-label="Totais" className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <Stat label="Cadastrados" value={Number(counts.total)} />
        <Stat label="Ativos" value={Number(counts.ativos)} tone="verde" />
        <Stat label="Inativos" value={Number(counts.inativos)} tone="muted" />
      </section>

      <section className="card space-y-4 p-4 sm:p-5">
        <form action="/admin" method="get" role="search" className="flex gap-2">
          {filter !== "todos" ? <input type="hidden" name="filtro" value={filter} /> : null}
          <label htmlFor="q" className="sr-only">
            Buscar por nome completo ou WhatsApp
          </label>
          <div className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-cinza" />
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Nome ou WhatsApp"
              className="field-input pl-10"
              enterKeyHint="search"
            />
          </div>
          <button type="submit" className="btn btn-outline px-4">
            Buscar
          </button>
        </form>

        <nav aria-label="Filtrar por status" className="flex gap-2">
          {(
            [
              ["todos", "Todos"],
              ["ativos", "Ativos"],
              ["inativos", "Inativos"],
            ] as [StatusFilter, string][]
          ).map(([value, label]) => {
            const sp = new URLSearchParams();
            if (q) sp.set("q", q);
            if (value !== "todos") sp.set("filtro", value);
            const href = sp.size ? `/admin?${sp}` : "/admin";
            const current = filter === value;
            return (
              <Link
                key={value}
                href={href}
                aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition ${
                  current ? "bg-verde text-branco" : "bg-grafite/[0.05] text-grafite/80 hover:bg-grafite/10"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </section>

      <section aria-label="Lista de clientes" className="space-y-3">
        {q ? (
          <p className="text-sm text-cinza">
            {clients.length} resultado{clients.length === 1 ? "" : "s"} para &ldquo;{q}&rdquo;
            {" · "}
            <Link href={filter === "todos" ? "/admin" : `/admin?filtro=${filter}`} className="font-medium text-verde underline underline-offset-4">
              Limpar busca
            </Link>
          </p>
        ) : null}

        {clients.length === 0 && !loadError ? (
          <div className="card px-5 py-10 text-center">
            <p className="font-medium">
              {q || filter !== "todos" ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}
            </p>
            {!q && filter === "todos" ? (
              <p className="mt-1 text-sm text-cinza">Use &ldquo;Cadastrar cliente&rdquo; para começar.</p>
            ) : null}
          </div>
        ) : null}

        <ul className="space-y-3">
          {clients.map((client) => {
            const url = verificationUrl(client.verification_token);
            return (
              <li key={client.id} className="card p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/admin/clientes/${client.id}`} className="min-w-0 flex-1 group">
                    <p className="truncate text-[17px] font-semibold group-hover:text-verde">{client.full_name}</p>
                    <p className="mt-0.5 text-sm text-cinza">
                      {formatWhatsapp(client.whatsapp)} · desde {formatDate(client.created_at)}
                    </p>
                  </Link>
                  <StatusBadge status={client.status} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <Link href={`/admin/clientes/${client.id}`} className="btn btn-outline">
                    Abrir ficha
                  </Link>
                  <CopyLinkButton url={url} />
                  <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
                    <ExternalLink aria-hidden className="size-4" /> Verificação
                  </a>
                  <StatusToggle
                    key={client.status}
                    status={client.status}
                    action={setStatusAction.bind(null, client.id)}
                    compact
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {clients.length >= 500 ? (
          <p className="text-center text-sm text-cinza">Mostrando os 500 cadastros mais recentes. Use a busca para refinar.</p>
        ) : null}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "verde" | "muted" }) {
  return (
    <div
      className={`rounded-2xl p-3.5 sm:p-5 ${
        tone === "verde" ? "bg-verde text-branco" : "card"
      }`}
    >
      <p className={`text-[11px] font-semibold tracking-wider uppercase sm:text-xs ${tone === "verde" ? "text-dourado" : "text-cinza"}`}>
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Carregando">
      <div className="h-12 w-40 rounded-lg bg-grafite/10" />
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-grafite/10" />
        ))}
      </div>
      <div className="h-32 rounded-2xl bg-grafite/10" />
      <div className="h-36 rounded-2xl bg-grafite/10" />
    </div>
  );
}
