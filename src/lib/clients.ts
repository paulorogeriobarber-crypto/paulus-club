import "server-only";
import { randomBytes } from "node:crypto";
import { publicAppUrl } from "@/lib/env";

export type ClientStatus = "ativo" | "inativo";

export type Client = {
  id: string;
  full_name: string;
  whatsapp: string;
  status: ClientStatus;
  verification_token: string;
  created_at: string;
  updated_at: string;
};

export type StatusFilter = "todos" | "ativos" | "inativos";

export function parseStatusFilter(value: unknown): StatusFilter {
  return value === "ativos" || value === "inativos" ? value : "todos";
}

export function filterToStatus(filter: StatusFilter): "todos" | ClientStatus {
  if (filter === "ativos") return "ativo";
  if (filter === "inativos") return "inativo";
  return "todos";
}

/** 32 bytes aleatórios (256 bits) em base64url: 43 caracteres. */
export function generateVerificationToken(): string {
  return randomBytes(32).toString("base64url");
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

export function verificationUrl(token: string): string {
  return `${publicAppUrl().url}/verificar/${token}`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
