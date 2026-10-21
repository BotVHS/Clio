"use client";

/** Crides de la UI a /api/investigacio/* */

export class ErrorApi extends Error {
  constructor(message: string, public codi?: string, public status?: number) {
    super(message);
  }
}

export async function api<T = unknown>(ruta: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api/investigacio${ruta}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorApi(j?.error ?? j?.message ?? `Error ${r.status}`, j?.code, r.status);
  return j as T;
}

export interface Suggeriment {
  slug: string;
  nom: string;
  tipus: "EMPRESA" | "PERSONA";
  uri: string | null;
  nomNou: string | null;
}

export interface EstatRastreigApi {
  rastreig: {
    id: string;
    estat: "PENDENT" | "EN_CURS" | "ATURANT" | "ATURAT" | "COMPLETAT" | "ERROR" | "BLOQUEJAT";
    parametres: { profunditat?: number | null; maxNodes?: number };
    nodesVisitats: number;
    peticions: number;
    errors: number;
    ultimError: string | null;
    motiuFi: string | null;
    iniciatAt: string;
    acabatAt: string | null;
    heartbeatAt: string | null;
  } | null;
  nodes: number;
  pendents: number;
  fets: number;
  fulles: number;
  errors: number;
  client?: { freFins: string | null; pontActiu: boolean; mode: string; bloquejos: number };
}

export const enCurs = (e: EstatRastreigApi | null | undefined) => !!e?.rastreig && ["PENDENT", "EN_CURS", "ATURANT"].includes(e.rastreig.estat);
