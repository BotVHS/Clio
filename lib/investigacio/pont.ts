/**
 * Pont local cap a datoscif.es: quan datoscif bloqueja la IP del servidor de Clio
 * (passa amb les IP de centres de dades), les peticions es poden fer des de
 * l'ordinador d'un usuari. L'script tools/investigacio/pont-datoscif.mjs corre al
 * seu ordinador, demana a Clio les peticions pendents (long polling, darrere de
 * qualsevol NAT, autenticat amb la clau MCP), les fa a datoscif i retorna la
 * resposta. Rutes: app/api/investigacio/pont/route.ts.
 *
 * Cua en memòria del procés (Clio corre en un sol procés Node).
 */

import { randomUUID } from "crypto";

export interface PeticioPont {
  id: string;
  metode: "GET" | "POST";
  /** Ruta relativa a datoscif («/filtros.ajax», «/empresa/slug») */
  ruta: string;
  /** Cos application/x-www-form-urlencoded (POST) o query (GET) */
  params: Record<string, string>;
}

interface Pendent extends PeticioPont {
  creadaAt: number;
  reclamadaAt: number | null;
  resol: (r: { status: number; cos: string }) => void;
  rebutja: (e: Error) => void;
  timer: NodeJS.Timeout;
}

const pendents = new Map<string, Pendent>();
const esperant = new Set<() => void>();
let ultimContacte = 0;
let ultimUsuari: string | null = null;

const TIMEOUT_MS = 90_000;
const REINTENT_RECLAMADA_MS = 45_000;

/** Hi ha un pont connectat (ha demanat feina fa menys de 60 s) */
export function pontActiu(): boolean {
  return Date.now() - ultimContacte < 60_000;
}

export function estatPont() {
  return { actiu: pontActiu(), ultimContacte: ultimContacte ? new Date(ultimContacte).toISOString() : null, usuari: ultimUsuari, pendents: pendents.size };
}

/** Encua una petició per al pont i espera la resposta */
export function peticioPerPont(p: Omit<PeticioPont, "id">): Promise<{ status: number; cos: string }> {
  return new Promise((resol, rebutja) => {
    const id = randomUUID();
    const timer = setTimeout(() => {
      pendents.delete(id);
      rebutja(new Error("El pont local no ha respost a temps"));
    }, TIMEOUT_MS);
    pendents.set(id, { ...p, id, creadaAt: Date.now(), reclamadaAt: null, resol, rebutja, timer });
    for (const w of esperant) w();
  });
}

/** El pont reclama feina: espera fins a `esperaMs` si no n'hi ha */
export async function reclamaPeticions(usuari: string, max: number, esperaMs: number): Promise<PeticioPont[]> {
  ultimContacte = Date.now();
  ultimUsuari = usuari;
  const agafa = () => {
    const ara = Date.now();
    const out: PeticioPont[] = [];
    for (const p of pendents.values()) {
      if (out.length >= max) break;
      if (p.reclamadaAt && ara - p.reclamadaAt < REINTENT_RECLAMADA_MS) continue;
      p.reclamadaAt = ara;
      out.push({ id: p.id, metode: p.metode, ruta: p.ruta, params: p.params });
    }
    return out;
  };
  let out = agafa();
  if (out.length || esperaMs <= 0) return out;
  await new Promise<void>((r) => {
    const w = () => {
      clearTimeout(t);
      esperant.delete(w);
      r();
    };
    const t = setTimeout(w, esperaMs);
    esperant.add(w);
  });
  ultimContacte = Date.now();
  out = agafa();
  return out;
}

/** El pont retorna el resultat d'una petició */
export function resolPeticio(id: string, r: { status: number; cos: string } | { error: string }): boolean {
  const p = pendents.get(id);
  if (!p) return false;
  pendents.delete(id);
  clearTimeout(p.timer);
  if ("error" in r) p.rebutja(new Error(`Pont local: ${r.error}`));
  else p.resol(r);
  return true;
}
