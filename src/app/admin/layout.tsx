import Link from "next/link";
import { LogOut } from "lucide-react";
import { BrandLogo, BrandWordmark } from "@/components/brand";
import { logout } from "@/app/login/actions";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#f6f4ef]">
      <header className="sticky top-0 z-20 bg-verde text-branco shadow-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/admin" className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-dourado">
            <BrandLogo size={36} />
            <BrandWordmark subtitle="Painel" />
          </Link>
          <form action={logout}>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-branco/15 px-3.5 text-sm font-medium text-branco/90 transition hover:border-dourado hover:text-branco"
            >
              <LogOut aria-hidden className="size-4" />
              Sair
            </button>
          </form>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6">{children}</div>
    </div>
  );
}
