import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/env";
import { createSessionClient } from "@/lib/supabase/server";

export type Admin = { userId: string; email: string | null };

/**
 * Lê a sessão no servidor (JWT verificado pelo Supabase) e confirma, no banco,
 * que a conta está na tabela public.admins. Retorna null se não for admin.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  await cookies();
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) return null;

  const { data: row, error: adminError } = await supabase
    .from("admins")
    .select("user_id")
    .eq("user_id", sub)
    .maybeSingle();
  if (adminError || !row) return null;

  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  return { userId: sub, email };
});

/** Para páginas do painel: sem sessão válida de admin, vai para /login. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/login?motivo=expirada");
  return admin;
}

/**
 * Para Server Actions: confere sessão e autorização antes de qualquer leitura
 * ou alteração e devolve o cliente Supabase ligado à sessão (sujeito a RLS).
 */
export async function adminClientForAction() {
  const admin = await getAdmin();
  if (!admin) redirect("/login?motivo=expirada");
  const supabase = await createSessionClient();
  return { admin, supabase };
}
