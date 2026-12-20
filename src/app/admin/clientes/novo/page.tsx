import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { ClientForm } from "@/components/client-form";
import { createClientAction } from "../../actions";

export const metadata: Metadata = { title: "Cadastrar cliente" };

export default function NewClientPage() {
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link href="/admin" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-cinza hover:text-verde">
        <ArrowLeft aria-hidden className="size-4" /> Voltar para clientes
      </Link>
      <div>
        <p className="eyebrow">Nova ficha</p>
        <h1 className="font-display text-4xl font-semibold text-verde">Cadastrar cliente</h1>
        <p className="mt-2 text-sm text-cinza">
          O link de verificação e o QR Code são gerados automaticamente ao salvar.
        </p>
      </div>
      <div className="card p-5 sm:p-6">
        <Suspense fallback={null}>
          <AdminGuard />
        </Suspense>
        <ClientForm mode="create" action={createClientAction} />
      </div>
    </div>
  );
}

/** Confere a sessão de administrador no servidor; sem ela, vai para /login. */
async function AdminGuard() {
  await requireAdmin();
  return null;
}
