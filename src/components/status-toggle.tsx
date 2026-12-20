"use client";

import { useActionState } from "react";
import type { StatusState } from "@/app/admin/actions";
import type { ClientStatus } from "@/lib/clients";
import { SubmitButton } from "@/components/submit-button";

export function StatusToggle({
  status,
  action,
  compact = false,
}: {
  status: ClientStatus;
  action: (prev: StatusState, formData: FormData) => Promise<StatusState>;
  compact?: boolean;
}) {
  const [state, formAction] = useActionState<StatusState, FormData>(action, {});
  const next: ClientStatus = status === "ativo" ? "inativo" : "ativo";
  const label = next === "ativo" ? "Ativar cliente" : "Inativar cliente";

  return (
    <form action={formAction} className={compact ? "contents" : "space-y-2"}>
      <input type="hidden" name="status" value={next} />
      <SubmitButton
        pendingText="Salvando…"
        className={`btn ${next === "ativo" ? "btn-gold" : "btn-danger-outline"} ${
          compact ? "" : "w-full sm:w-auto"
        }`}
      >
        {label}
      </SubmitButton>
      {state.error ? (
        <p role="alert" className="field-error">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
