"use client";

import { useActionState, useState } from "react";
import type { ClientFormState } from "@/app/admin/actions";
import { SubmitButton } from "@/components/submit-button";
import { formatWhatsapp } from "@/lib/whatsapp";

type Props = {
  mode: "create" | "edit";
  action: (prev: ClientFormState, formData: FormData) => Promise<ClientFormState>;
  initial?: { full_name: string; whatsapp: string };
};

export function ClientForm({ mode, action, initial }: Props) {
  const [state, formAction] = useActionState<ClientFormState, FormData>(action, {});
  const [whatsapp, setWhatsapp] = useState(formatWhatsapp(initial?.whatsapp ?? ""));
  const nameError = state.fieldErrors?.full_name;
  const phoneError = state.fieldErrors?.whatsapp;
  const statusValue = state.values?.status ?? "inativo";

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-alerta/10 px-4 py-3 text-sm text-alerta">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p role="status" className="rounded-xl bg-verde/10 px-4 py-3 text-sm font-medium text-verde">
          {state.message}
        </p>
      ) : null}

      <div>
        <label htmlFor="full_name" className="field-label">
          Nome completo <span className="text-alerta">*</span>
        </label>
        <input
          id="full_name"
          name="full_name"
          type="text"
          autoComplete="off"
          autoCapitalize="words"
          required
          maxLength={120}
          defaultValue={state.values?.full_name ?? initial?.full_name ?? ""}
          key={`name-${state.values?.full_name ?? initial?.full_name ?? ""}`}
          className="field-input"
          aria-invalid={Boolean(nameError) || undefined}
          aria-describedby={nameError ? "full_name-error" : undefined}
          placeholder="Ex.: João da Silva"
        />
        {nameError ? (
          <p id="full_name-error" className="field-error">
            {nameError}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="whatsapp" className="field-label">
          WhatsApp <span className="text-alerta">*</span>
        </label>
        <input
          id="whatsapp"
          name="whatsapp"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          required
          value={whatsapp}
          onChange={(e) => setWhatsapp(formatWhatsapp(e.target.value))}
          className="field-input"
          aria-invalid={Boolean(phoneError) || undefined}
          aria-describedby={phoneError ? "whatsapp-error" : "whatsapp-hint"}
          placeholder="(85) 99999-9999"
        />
        {phoneError ? (
          <p id="whatsapp-error" className="field-error">
            {phoneError}
          </p>
        ) : (
          <p id="whatsapp-hint" className="mt-1.5 text-xs text-cinza">
            Com DDD. O +55 é opcional.
          </p>
        )}
      </div>

      {mode === "create" ? (
        <fieldset>
          <legend className="field-label">Status</legend>
          <div className="grid grid-cols-2 gap-3" key={`status-${statusValue}`}>
            {(
              [
                ["inativo", "Inativo"],
                ["ativo", "Ativo"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-linha bg-white px-4 text-[15px] font-medium has-checked:border-verde has-checked:bg-verde/5 has-checked:ring-2 has-checked:ring-verde/15"
              >
                <input
                  type="radio"
                  name="status"
                  value={value}
                  defaultChecked={statusValue === value}
                  className="size-4 accent-verde"
                />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-cinza">Novos cadastros começam como Inativo.</p>
        </fieldset>
      ) : null}

      <SubmitButton
        pendingText={mode === "create" ? "Cadastrando…" : "Salvando…"}
        className="btn btn-primary w-full sm:w-auto"
      >
        {mode === "create" ? "Cadastrar cliente" : "Salvar alterações"}
      </SubmitButton>
    </form>
  );
}
