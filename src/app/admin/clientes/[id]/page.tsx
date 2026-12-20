import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import QRCode from "qrcode";
import { ArrowLeft, Download, ExternalLink, MessageCircle } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createSessionClient } from "@/lib/supabase/server";
import { isUuid, verificationUrl, type Client } from "@/lib/clients";
import { formatDateTime } from "@/lib/format";
import { shortDisplayName } from "@/lib/names";
import { formatWhatsapp, whatsappLink } from "@/lib/whatsapp";
import { ClientForm } from "@/components/client-form";
import { CopyLinkButton } from "@/components/copy-link-button";
import { StatusBadge } from "@/components/status-badge";
import { StatusToggle } from "@/components/status-toggle";
import { setStatusAction, updateClientAction } from "../../actions";

export const metadata: Metadata = { title: "Ficha do cliente" };

export default function ClientPage({ params, searchParams }: PageProps<"/admin/clientes/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/admin" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-cinza hover:text-verde">
        <ArrowLeft aria-hidden className="size-4" /> Voltar para clientes
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-grafite/10" />}>
        <ClientDetails params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClientDetails({
  params,
  searchParams,
}: Pick<PageProps<"/admin/clientes/[id]">, "params" | "searchParams">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();

  const supabase = await createSessionClient();
  const { data, error } = await supabase.from("clients").select("*").eq("id", id).maybeSingle();
  if (error) {
    return (
      <p role="alert" className="rounded-xl bg-alerta/10 px-4 py-3 text-sm text-alerta">
        Não foi possível carregar a ficha. Recarregue a página.
      </p>
    );
  }
  if (!data) notFound();
  const client = data as Client;

  const url = verificationUrl(client.verification_token);
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: 640,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0A332A", light: "#FFFFFF" },
  });

  return (
    <div className="space-y-6">
      {sp.novo === "1" ? (
        <p role="status" className="rounded-xl bg-verde/10 px-4 py-3 text-sm font-medium text-verde">
          Cliente cadastrado. O link e o QR Code já estão prontos.
        </p>
      ) : null}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow">Ficha do cliente</p>
          <h1 className="font-display text-4xl leading-tight font-semibold break-words text-verde">
            {client.full_name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-cinza">
            <StatusBadge status={client.status} />
            <span>Cadastrado em {formatDateTime(client.created_at)}</span>
          </div>
        </div>
        <StatusToggle key={client.status} status={client.status} action={setStatusAction.bind(null, client.id)} />
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Dados</h2>
            <dl className="mt-4 grid gap-4 text-[15px] sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold tracking-wider text-cinza uppercase">WhatsApp</dt>
                <dd className="mt-1 flex items-center gap-2">
                  {formatWhatsapp(client.whatsapp)}
                  <a
                    href={whatsappLink(client.whatsapp)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex size-9 items-center justify-center rounded-lg text-verde hover:bg-verde/10"
                    aria-label="Abrir conversa no WhatsApp"
                  >
                    <MessageCircle aria-hidden className="size-4" />
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wider text-cinza uppercase">Na verificação aparece</dt>
                <dd className="mt-1">{shortDisplayName(client.full_name)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wider text-cinza uppercase">Data de cadastro</dt>
                <dd className="mt-1">{formatDateTime(client.created_at)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wider text-cinza uppercase">Última alteração</dt>
                <dd className="mt-1">{formatDateTime(client.updated_at)}</dd>
              </div>
            </dl>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">Editar ficha</h2>
            <ClientForm
              mode="edit"
              action={updateClientAction.bind(null, client.id)}
              initial={{ full_name: client.full_name, whatsapp: client.whatsapp }}
            />
          </section>
        </div>

        <section className="card h-fit space-y-4 p-5 sm:p-6" aria-labelledby="verificacao">
          <h2 id="verificacao" className="text-lg font-semibold">
            Verificação
          </h2>
          <div className="rounded-2xl border border-linha bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR Code gerado no servidor como data URL */}
            <img
              src={qrDataUrl}
              alt={`QR Code de verificação de ${shortDisplayName(client.full_name)}`}
              width={640}
              height={640}
              className="mx-auto aspect-square w-full max-w-[280px]"
            />
          </div>
          <a href={`/admin/clientes/${client.id}/qrcode`} className="btn btn-primary w-full">
            <Download aria-hidden className="size-4" /> Baixar QR Code (PNG)
          </a>
          <div>
            <p className="text-xs font-semibold tracking-wider text-cinza uppercase">Link individual</p>
            <p className="mt-1 rounded-lg bg-grafite/[0.04] px-3 py-2 font-mono text-xs break-all text-grafite/80">{url}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <CopyLinkButton url={url} />
            <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
              <ExternalLink aria-hidden className="size-4" /> Abrir
            </a>
          </div>
          <p className="text-xs text-cinza">O link e o QR Code não mudam ao editar a ficha ou alterar o status.</p>
        </section>
      </div>
    </div>
  );
}
