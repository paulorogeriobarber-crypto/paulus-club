"use server";

import { redirect } from "next/navigation";
import { emailForUsername, isSupabaseConfigured } from "@/lib/env";
import { createSessionClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; username?: string };

const INVALID = "Nome de usuário ou senha inválidos.";

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    return { error: "Informe o nome de usuário e a senha.", username };
  }
  if (username.length > 100 || password.length > 200) {
    return { error: INVALID, username };
  }
  if (!isSupabaseConfigured()) {
    return {
      error: "O sistema ainda não está configurado. Verifique as variáveis do Supabase.",
      username,
    };
  }

  // O nome de usuário é associado ao e-mail da conta somente no servidor.
  const email = emailForUsername(username);
  if (!email) return { error: INVALID, username };

  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    if (error?.status === 429 || error?.code === "over_request_rate_limit") {
      return { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente.", username };
    }
    if (error?.code === "email_not_confirmed") {
      return { error: "Conta ainda não confirmada no Supabase.", username };
    }
    if (error && error.status && error.status >= 500) {
      return { error: "Não foi possível conectar ao servidor. Tente novamente.", username };
    }
    return { error: INVALID, username };
  }

  // Somente contas explicitamente autorizadas (tabela public.admins).
  const { data: adminRow } = await supabase
    .from("admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (!adminRow) {
    await supabase.auth.signOut();
    return { error: "Esta conta não tem permissão para acessar o painel.", username };
  }

  redirect("/admin");
}

export async function logout() {
  if (isSupabaseConfigured()) {
    const supabase = await createSessionClient();
    await supabase.auth.signOut();
  }
  redirect("/login?motivo=saiu");
}
