import Image from "next/image";

/**
 * Espaço reservado para a logomarca oficial da Paulu's Barbershop.
 * Para trocar, substitua public/brand/logo.svg (ou aponte LOGO_SRC para
 * outro arquivo em public/, como /brand/logo.png).
 */
export const LOGO_SRC = "/brand/logo.svg";

export function BrandLogo({ size = 56, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <Image
        src={LOGO_SRC}
        alt="Paulu's Barbershop"
        width={size}
        height={size}
        unoptimized
        priority
        className="h-full w-full object-contain"
      />
    </span>
  );
}

export function BrandWordmark({
  tone = "light",
  subtitle,
}: {
  tone?: "light" | "dark";
  subtitle?: string;
}) {
  return (
    <span className="flex flex-col leading-none">
      <span
        className={`font-display text-2xl font-semibold tracking-wide ${
          tone === "light" ? "text-branco" : "text-verde"
        }`}
      >
        Paulu&rsquo;s Club
      </span>
      {subtitle ? <span className="eyebrow mt-1.5">{subtitle}</span> : null}
    </span>
  );
}
