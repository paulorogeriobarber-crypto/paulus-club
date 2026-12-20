/** Utilitários de WhatsApp (Brasil). Usado no servidor e no navegador. */

// DDDs válidos no Brasil (Anatel).
const VALID_DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37,
  38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66,
  67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92,
  93, 94, 95, 96, 97, 98, 99,
]);

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Converte a entrada para DDD + número (10 ou 11 dígitos), removendo o código
 * do país (+55) e o zero de operadora, se presentes.
 */
export function normalizeWhatsapp(value: string): string {
  let digits = onlyDigits(value);
  if (digits.length >= 12 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length >= 11 && digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  return digits;
}

export type WhatsappValidation = { ok: true; value: string } | { ok: false; error: string };

export function validateWhatsapp(value: string): WhatsappValidation {
  const digits = normalizeWhatsapp(value);
  if (!digits) return { ok: false, error: "Informe o WhatsApp." };
  if (digits.length !== 10 && digits.length !== 11) {
    return { ok: false, error: "Informe o WhatsApp com DDD, por exemplo (85) 99999-9999." };
  }
  const ddd = Number(digits.slice(0, 2));
  if (!VALID_DDDS.has(ddd)) return { ok: false, error: "DDD inválido." };
  const number = digits.slice(2);
  if (digits.length === 11 && number[0] !== "9") {
    return { ok: false, error: "Celular deve começar com 9 após o DDD." };
  }
  if (digits.length === 10 && !/^[2-5]/.test(number)) {
    return { ok: false, error: "Número fixo inválido. Para celular, inclua o 9." };
  }
  return { ok: true, value: digits };
}

/** Formata para exibição: (85) 99999-8888 ou (85) 3333-4444. */
export function formatWhatsapp(value: string): string {
  const d = normalizeWhatsapp(value).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  if (d.length <= 10) return `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`;
  return `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`;
}

/** Link wa.me para abrir conversa. */
export function whatsappLink(value: string): string {
  return `https://wa.me/55${normalizeWhatsapp(value)}`;
}
