import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { CircleCheck, CircleX, SearchX, ShieldAlert } from "lucide-react";
import { BrandLogo, BrandWordmark } from "@/components/brand";
import { createPublicClient } from "@/lib/supabase/server";
import { TOKEN_PATTERN, type ClientStatus } from "@/lib/clients";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = {
  title: "Verificação",
  robots: { index: false, follow: false, nocache: true },
};

export default function VerifyPage({ params }: PageProps<"/verificar/[token]">) {
  return (
    <main className="flex min-h-dvh flex-col bg-verde px-5 py-8 text-branco">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <header className="flex flex-col items-center text-center">
          <BrandLogo size={80} />
          <div className="mt-4">
            <BrandWordmark subtitle="Verificação de cliente" />
          </div>
        </header>

        <div className="flex flex-1 flex-col justify-center py-8">
          <Suspense fallback={<ResultSkeleton />}>
            <VerificationResult params={params} />
          </Suspense>
        </div>

        <footer className="text-center text-xs text-branco/50">Paulu&rsquo;s Barbershop</footer>
      </div>
    </main>
  );
}

type Result =
  | { kind: "found"; name: string; status: ClientStatus }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function lookup(token: string): Promise<Result> {
  if (!TOKEN_PATTERN.test(token)) return { kind: "not_found" };
  if (!isSupabaseConfigured()) return { kind: "unavailable" };
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc("verify_client", { p_token: token });
    if (error) return { kind: "unavailable" };
    const row = Array.isArray(data) ? data[0] : null;
    if (!row || (row.status !== "ativo" && row.status !== "inativo")) return { kind: "not_found" };
    return { kind: "found", name: String(row.display_name), status: row.status };
  } catch {
    return { kind: "unavailable" };
  }
}

async function VerificationResult({ params }: { params: PageProps<"/verificar/[token]">["params"] }) {
  // Consulta no servidor a cada acesso, sem cache.
  await connection();
  const { token } = await params;
  const result = await lookup(token);
  const checkedAt = formatDateTime(new Date());

  if (result.kind === "not_found") {
    return (
      <Panel icon={<SearchX aria-hidden className="size-14 text-dourado" />}>
        <p className="text-xl font-semibold">Não foi possível localizar este cadastro</p>
        <p className="mt-2 text-sm text-branco/70">Confira se o link ou o QR Code está correto.</p>
      </Panel>
    );
  }

  if (result.kind === "unavailable") {
    return (
      <Panel icon={<ShieldAlert aria-hidden className="size-14 text-dourado" />}>
        <p className="text-xl font-semibold">Verificação indisponível no momento</p>
        <p className="mt-2 text-sm text-branco/70">Tente novamente em instantes.</p>
      </Panel>
    );
  }

  const active = result.status === "ativo";
  return (
    <div className="space-y-4">
      <div
        className={`rounded-3xl px-6 py-9 text-center shadow-2xl shadow-black/25 ${
          active ? "bg-branco text-verde" : "bg-grafite text-branco"
        }`}
        role="status"
      >
        <p className={`text-xs font-semibold tracking-[0.22em] uppercase ${active ? "text-dourado-escuro" : "text-branco/50"}`}>
          Cliente
        </p>
        <p className="mt-2 font-display text-4xl leading-tight font-semibold break-words">{result.name}</p>

        <div className="mt-7 flex justify-center">
          {active ? (
            <span className="flex size-24 items-center justify-center rounded-full bg-verde ring-4 ring-dourado/60">
              <CircleCheck aria-hidden className="size-14 text-dourado" strokeWidth={1.75} />
            </span>
          ) : (
            <span className="flex size-24 items-center justify-center rounded-full bg-alerta/15 ring-4 ring-alerta/40">
              <CircleX aria-hidden className="size-14 text-alerta" strokeWidth={1.75} />
            </span>
          )}
        </div>

        <p className={`mt-6 text-2xl font-bold tracking-[0.08em] ${active ? "text-verde" : "text-branco"}`}>
          {active ? "CLIENTE ATIVO" : "CLIENTE INATIVO"}
        </p>
      </div>
      <p className="text-center text-xs text-branco/60">Consulta realizada em {checkedAt}</p>
    </div>
  );
}

function Panel({
  children,
  icon,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-branco/10 bg-branco/[0.04] px-6 py-10 text-center" role="status">
      <div className="mb-5 flex justify-center">{icon}</div>
      {children}
    </div>
  );
}

function ResultSkeleton() {
  return (
    <div className="animate-pulse rounded-3xl bg-branco/10 px-6 py-10" aria-busy="true" aria-label="Verificando">
      <div className="mx-auto h-4 w-20 rounded bg-branco/20" />
      <div className="mx-auto mt-4 h-9 w-40 rounded bg-branco/20" />
      <div className="mx-auto mt-7 size-24 rounded-full bg-branco/20" />
      <div className="mx-auto mt-6 h-7 w-48 rounded bg-branco/20" />
    </div>
  );
}
