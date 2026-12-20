"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";
import { SubmitButton } from "@/components/submit-button";

export function LoginForm() {
  const [state, action] = useActionState<LoginState, FormData>(login, {});

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-alerta/10 px-4 py-3 text-sm text-alerta">
          {state.error}
        </p>
      ) : null}

      <div>
        <label htmlFor="username" className="field-label">
          Nome de usuário
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          defaultValue={state.username}
          className="field-input"
          aria-invalid={Boolean(state.error) || undefined}
        />
      </div>

      <div>
        <label htmlFor="password" className="field-label">
          Senha
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="field-input"
          aria-invalid={Boolean(state.error) || undefined}
        />
      </div>

      <SubmitButton pendingText="Entrando…" className="btn btn-primary w-full">
        Entrar
      </SubmitButton>
    </form>
  );
}
