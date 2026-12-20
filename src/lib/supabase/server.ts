import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseConfig } from "@/lib/env";

/**
 * Cliente ligado à sessão do administrador (cookies). Todas as consultas feitas
 * com ele passam pelas políticas de acesso (RLS) do banco.
 */
export async function createSessionClient() {
  // cookies() primeiro: marca a renderização como dinâmica (por requisição).
  const cookieStore = await cookies();
  await connection();
  const { url, key } = supabaseConfig();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Chamado a partir de um Server Component: o proxy renova os cookies.
        }
      },
    },
  });
}

/**
 * Cliente sem sessão (papel "anon") para a verificação pública. Só consegue
 * executar a função verify_client, que devolve nome abreviado e status.
 */
export function createPublicClient() {
  const { url, key } = supabaseConfig();
  return createPlainClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
