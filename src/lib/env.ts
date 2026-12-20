import "server-only";

/**
 * Configuração lida exclusivamente no servidor. Nenhuma variável aqui usa o
 * prefixo NEXT_PUBLIC_, então nada é embutido no JavaScript do navegador.
 */

export class ConfigError extends Error {}

function first(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

export function supabaseConfig(): { url: string; key: string } {
  const url = first("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const key = first(
    "SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  );
  if (!url || !key) {
    throw new ConfigError(
      "Supabase não configurado: defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  try {
    supabaseConfig();
    return true;
  } catch {
    return false;
  }
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * ADMIN_USERS associa nomes de usuário a e-mails de contas do Supabase Auth.
 * Formato: "usuario:email@dominio.com" (vários separados por vírgula).
 */
export function adminUsernameMap(): Map<string, string> {
  const raw = process.env.ADMIN_USERS ?? "";
  const map = new Map<string, string>();
  for (const entry of raw.split(",")) {
    const index = entry.indexOf(":");
    if (index <= 0) continue;
    const username = normalizeUsername(entry.slice(0, index));
    const email = entry.slice(index + 1).trim().toLowerCase();
    if (username && email.includes("@")) map.set(username, email);
  }
  return map;
}

export function emailForUsername(username: string): string | undefined {
  return adminUsernameMap().get(normalizeUsername(username));
}

/** Domínio público usado nos links de verificação e QR Codes (sem barra final). */
export function publicAppUrl(): { url: string; configured: boolean } {
  const explicit = first("PUBLIC_APP_URL");
  if (explicit) return { url: explicit.replace(/\/+$/, ""), configured: true };
  const vercel = first("VERCEL_PROJECT_PRODUCTION_URL");
  if (vercel) return { url: `https://${vercel.replace(/\/+$/, "")}`, configured: false };
  return { url: "http://localhost:3000", configured: false };
}

