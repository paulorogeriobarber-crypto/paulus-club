"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminClientForAction } from "@/lib/auth";
import { generateVerificationToken, isUuid, type ClientStatus } from "@/lib/clients";
import { cleanName } from "@/lib/names";
import { validateWhatsapp } from "@/lib/whatsapp";

export type ClientFormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: { full_name?: string; whatsapp?: string };
  values?: { full_name: string; whatsapp: string; status?: ClientStatus };
};

type Parsed =
  | { ok: true; full_name: string; whatsapp: string }
  | { ok: false; state: ClientFormState };

function parseClientFields(formData: FormData): Parsed {
  const rawName = String(formData.get("full_name") ?? "");
  const rawWhatsapp = String(formData.get("whatsapp") ?? "");
  const full_name = cleanName(rawName);
  const fieldErrors: ClientFormState["fieldErrors"] = {};

  if (!full_name) fieldErrors.full_name = "Informe o nome completo.";
  else if (full_name.length < 2) fieldErrors.full_name = "Nome muito curto.";
  else if (full_name.length > 120) fieldErrors.full_name = "Use no máximo 120 caracteres.";
  else if (!/\p{L}/u.test(full_name)) fieldErrors.full_name = "Informe um nome válido.";

  const phone = validateWhatsapp(rawWhatsapp);
  if (!phone.ok) fieldErrors.whatsapp = phone.error;

  if (fieldErrors.full_name || fieldErrors.whatsapp || !phone.ok) {
    return {
      ok: false,
      state: {
        error: "Revise os campos destacados.",
        fieldErrors,
        values: { full_name: rawName, whatsapp: rawWhatsapp },
      },
    };
  }
  return { ok: true, full_name, whatsapp: phone.value };
}

function parseStatus(value: FormDataEntryValue | null): ClientStatus | null {
  return value === "ativo" || value === "inativo" ? value : null;
}

const DB_ERROR = "Não foi possível salvar no banco de dados. Tente novamente.";

export async function createClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  const { supabase } = await adminClientForAction();

  const parsed = parseClientFields(formData);
  const status = parseStatus(formData.get("status")) ?? "inativo";
  if (!parsed.ok) {
    return { ...parsed.state, values: { ...parsed.state.values!, status } };
  }

  let createdId: string | null = null;
  // O token é único no banco; em caso (improvável) de colisão, gera outro.
  for (let attempt = 0; attempt < 3 && !createdId; attempt++) {
    const { data, error } = await supabase
      .from("clients")
      .insert({
        full_name: parsed.full_name,
        whatsapp: parsed.whatsapp,
        status,
        verification_token: generateVerificationToken(),
      })
      .select("id")
      .single();

    if (!error && data) {
      createdId = data.id as string;
      break;
    }
    const collision = error?.code === "23505" && error.message.includes("verification_token");
    if (!collision) {
      return {
        error: DB_ERROR,
        values: { full_name: parsed.full_name, whatsapp: parsed.whatsapp, status },
      };
    }
  }

  if (!createdId) return { error: DB_ERROR };

  revalidatePath("/admin", "layout");
  redirect(`/admin/clientes/${createdId}?novo=1`);
}

export async function updateClientAction(
  clientId: string,
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  const { supabase } = await adminClientForAction();
  if (!isUuid(clientId)) return { error: "Cliente não encontrado." };

  const parsed = parseClientFields(formData);
  if (!parsed.ok) return parsed.state;

  const { data, error } = await supabase
    .from("clients")
    .update({ full_name: parsed.full_name, whatsapp: parsed.whatsapp })
    .eq("id", clientId)
    .select("id, full_name, whatsapp")
    .maybeSingle();

  if (error) return { error: DB_ERROR, values: { full_name: parsed.full_name, whatsapp: parsed.whatsapp } };
  if (!data) return { error: "Cliente não encontrado ou sem permissão para editar." };

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: "Alterações salvas.",
    values: { full_name: data.full_name as string, whatsapp: data.whatsapp as string },
  };
}

export type StatusState = { error?: string; ok?: boolean };

export async function setStatusAction(
  clientId: string,
  _prev: StatusState,
  formData: FormData,
): Promise<StatusState> {
  const { supabase } = await adminClientForAction();
  const status = parseStatus(formData.get("status"));
  if (!isUuid(clientId) || !status) return { error: "Solicitação inválida." };

  const { data, error } = await supabase
    .from("clients")
    .update({ status })
    .eq("id", clientId)
    .select("id, status")
    .maybeSingle();

  if (error) return { error: "Não foi possível alterar o status. Tente novamente." };
  if (!data) return { error: "Cliente não encontrado ou sem permissão." };

  // Atualiza ficha, lista e totais somente depois da confirmação do banco.
  revalidatePath("/admin", "layout");
  return { ok: true };
}
