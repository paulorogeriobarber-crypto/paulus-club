import { CircleCheck, CircleX } from "lucide-react";
import type { ClientStatus } from "@/lib/clients";

export function StatusBadge({ status }: { status: ClientStatus }) {
  const active = status === "ativo";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        active ? "bg-verde text-branco" : "bg-grafite/[0.06] text-grafite/75"
      }`}
    >
      {active ? (
        <CircleCheck aria-hidden className="size-3.5 text-dourado" />
      ) : (
        <CircleX aria-hidden className="size-3.5 text-alerta" />
      )}
      {active ? "Ativo" : "Inativo"}
    </span>
  );
}
