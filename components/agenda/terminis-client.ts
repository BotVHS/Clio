/** Tipus i crides de client per als terminis parlamentaris (vegeu lib/terminis.ts). */

import type { TerminiTipusKey } from "@/lib/terminis-core";

export interface TerminiDocument {
  id: string;
  nom: string;
  mimetype: string | null;
  mida: string | null;
  resumIA: string | null;
}

export interface Termini {
  id: string;
  tipus: TerminiTipusKey;
  titol: string;
  descripcio: string | null;
  data: string;
  comissio: { id: string; nom: string; color: string } | null;
  numTram: string | null;
  font: "MANUAL" | "AUTO";
  externalId: string | null;
  creatPer: { id: string; name: string } | null;
  seguidors: { id: string; name: string }[];
  documents: TerminiDocument[];
  documentsOcults: number;
  canEdit: boolean;
  createdAt: string;
}

export async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data && typeof data.error === "string" && data.error) || fallback;
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
  });
  if (!res.ok) throw new Error(await readError(res, "S'ha produït un error"));
  return res.json() as Promise<T>;
}

export function dossierUrl(id: string): string {
  return `/api/terminis/${encodeURIComponent(id)}/dossier`;
}
