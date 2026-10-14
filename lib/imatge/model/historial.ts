/**
 * Altaveu Imatge — HISTORIAL pur (docs/imatge/contracte.md §4.3). Cada pas és un
 * gest de l'usuari (un traç, un arrossegament, un filtre) amb les seves
 * operacions ja compactades. Desfer aplica la inversa del pas; refer el torna a
 * aplicar. Les instantànies (F1.7) són documents sencers (barats: les
 * tessel·les es comparteixen per hash).
 */

import type { DocumentImatge } from "./document";
import { aplica, compacta, inverteix, tessellesOperacio, type Operacio } from "./operacions";
import type { Hash } from "./tesselles";

export interface PasHistorial {
  id: string;
  /** text del panell d'historial («Pinzell», «Mou», «Nivells»…) */
  nom: string;
  /** eina o ordre que l'ha generat */
  origen?: string;
  /** ms (Date.now()) */
  t: number;
  ops: Operacio[];
}

export interface Instantania {
  id: string;
  nom: string;
  t: number;
  document: DocumentImatge;
}

export interface Historial {
  passos: PasHistorial[];
  /** nombre de passos aplicats (passos[cursor..] són per refer) */
  cursor: number;
  /** passos màxims (els més antics es descarten) */
  limit: number;
  instantanies: Instantania[];
  /** pas més antic descartat: no es pot desfer més enllà */
  descartats: number;
}

export const LIMIT_HISTORIAL = 200;

export function historialBuit(limit = LIMIT_HISTORIAL): Historial {
  return { passos: [], cursor: 0, limit, instantanies: [], descartats: 0 };
}

let n = 0;
function idPas(): string {
  n = (n + 1) % 1e9;
  return `p${Date.now().toString(36)}${n.toString(36)}`;
}

/** Afegeix un pas (ja aplicat al document): descarta el que es podia refer i els passos que sobrepassen el límit */
export function registra(h: Historial, pas: Omit<PasHistorial, "id" | "t"> & Partial<Pick<PasHistorial, "id" | "t">>): Historial {
  const ops = compacta(pas.ops);
  if (!ops.length) return h;
  const nou: PasHistorial = { id: pas.id ?? idPas(), t: pas.t ?? Date.now(), nom: pas.nom, origen: pas.origen, ops };
  let passos = [...h.passos.slice(0, h.cursor), nou];
  let descartats = h.descartats;
  if (passos.length > h.limit) {
    const sobra = passos.length - h.limit;
    passos = passos.slice(sobra);
    descartats += sobra;
  }
  return { ...h, passos, cursor: passos.length, descartats };
}

export function potDesfer(h: Historial): boolean {
  return h.cursor > 0;
}
export function potRefer(h: Historial): boolean {
  return h.cursor < h.passos.length;
}

export function desfesPas(h: Historial, doc: DocumentImatge): { historial: Historial; document: DocumentImatge } | null {
  if (!potDesfer(h)) return null;
  const pas = h.passos[h.cursor - 1];
  let d = doc;
  for (const op of pas.ops.slice().reverse()) d = aplica(d, inverteix(op));
  return { historial: { ...h, cursor: h.cursor - 1 }, document: d };
}

export function refesPas(h: Historial, doc: DocumentImatge): { historial: Historial; document: DocumentImatge } | null {
  if (!potRefer(h)) return null;
  const pas = h.passos[h.cursor];
  let d = doc;
  for (const op of pas.ops) d = aplica(d, op);
  return { historial: { ...h, cursor: h.cursor + 1 }, document: d };
}

/** Salta a un estat del panell d'historial (cursor = nombre de passos aplicats) */
export function saltaA(h: Historial, doc: DocumentImatge, cursor: number): { historial: Historial; document: DocumentImatge } {
  let r = { historial: h, document: doc };
  const objectiu = Math.max(0, Math.min(h.passos.length, cursor));
  while (r.historial.cursor > objectiu) r = desfesPas(r.historial, r.document)!;
  while (r.historial.cursor < objectiu) r = refesPas(r.historial, r.document)!;
  return r;
}

export function afegeixInstantania(h: Historial, doc: DocumentImatge, nom: string, id = idPas()): Historial {
  return { ...h, instantanies: [...h.instantanies, { id, nom, t: Date.now(), document: doc }] };
}

/** Tessel·les que l'historial necessita (per no esborrar-les del magatzem) */
export function tessellesHistorial(h: Historial): Set<Hash> {
  const s = new Set<Hash>();
  for (const p of h.passos) for (const op of p.ops) tessellesOperacio(op, s);
  for (const i of h.instantanies) tessellesOperacio({ op: "objecte.posa", id: "_", abans: null, despres: i.document }, s);
  return s;
}
