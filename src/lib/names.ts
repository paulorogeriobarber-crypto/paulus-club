/** Remove espaços extras do nome digitado. */
export function cleanName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Primeiro nome + inicial do último sobrenome ("João da Silva" → "João S.").
 * Mesma regra da função SQL public.short_display_name.
 */
export function shortDisplayName(fullName: string): string {
  const parts = cleanName(fullName).split(" ").filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  return `${parts[0]} ${Array.from(last)[0].toUpperCase()}.`;
}
