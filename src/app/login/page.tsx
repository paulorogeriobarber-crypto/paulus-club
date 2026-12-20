import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BrandLogo, BrandWordmark } from "@/components/brand";
import { getAdmin } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

const NOTICES: Record<string, string> = {
  expirada: "Sua sessão expirou ou não foi encontrada. Entre novamente.",
  saiu: "Você saiu do painel.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-dvh flex-col bg-verde px-5 py-10 text-branco">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandLogo size={88} />
          <div className="mt-5">
            <BrandWordmark subtitle="Acesso administrativo" />
          </div>
        </div>

        <div className="rounded-3xl bg-branco p-6 text-grafite shadow-2xl shadow-black/20 sm:p-7">
          <Suspense fallback={null}>
            <LoginNotice searchParams={searchParams} />
          </Suspense>
          <LoginForm />
        </div>

        <p className="mt-8 text-center text-xs text-branco/50">
          Paulu&rsquo;s Barbershop · Uso exclusivo da equipe
        </p>
      </div>
    </main>
  );
}

async function LoginNotice({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const motivo = typeof params.motivo === "string" ? params.motivo : "";

  // Quem já está com sessão de administrador vai direto para o painel.
  if (isSupabaseConfigured() && motivo !== "expirada" && (await getAdmin())) {
    redirect("/admin");
  }

  const notice = NOTICES[motivo];
  if (!notice) return null;
  return (
    <p role="status" className="mb-5 rounded-xl bg-dourado/15 px-4 py-3 text-sm text-grafite">
      {notice}
    </p>
  );
}
