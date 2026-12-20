import Link from "next/link";
import { BrandLogo } from "@/components/brand";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-verde px-6 text-center text-branco">
      <BrandLogo size={72} />
      <h1 className="mt-6 font-display text-3xl font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-sm text-branco/70">O endereço acessado não existe ou foi removido.</p>
      <Link href="/admin" className="btn btn-gold mt-8">
        Ir para o painel
      </Link>
    </main>
  );
}
