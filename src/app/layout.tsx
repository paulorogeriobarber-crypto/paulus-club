import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Paulu's Club — Verificação de Clientes",
    template: "%s · Paulu's Club",
  },
  description: "Verificação de clientes do Paulu's Club, da Paulu's Barbershop.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0A332A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
