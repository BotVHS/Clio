/**
 * Altaveu Imatge — REGISTRES DEL MODEL (vegeu ./tipus.ts i docs/imatge/contracte.md §5).
 * Aquest fitxer NO s'edita: cada tasca declara les seves entrades a
 * ./paquets/f<N>/t<MM>.ts. Isomòrfic (navegador i servidor).
 */

import type { ModeFusio } from "../model/base";
import { PAQUET_BASE } from "./paquets/base";
import { PAQUETS_F1 } from "./paquets/f1";
import { PAQUETS_F2 } from "./paquets/f2";
import { PAQUETS_F3 } from "./paquets/f3";
import { PAQUETS_F4 } from "./paquets/f4";
import { PAQUETS_F5 } from "./paquets/f5";
import type { AjustDef, EstilCapaDef, ExtensioDef, FiltreDef, FormatDef, ModeFusioDef, PaquetImatge, PlantillaImatgeDef } from "./tipus";

export type * from "./tipus";

export const PAQUETS_IMATGE: readonly PaquetImatge[] = [PAQUET_BASE, ...PAQUETS_F1, ...PAQUETS_F2, ...PAQUETS_F3, ...PAQUETS_F4, ...PAQUETS_F5];

function uneix<T>(clau: keyof PaquetImatge, id: (x: T) => string): Map<string, T> {
  const m = new Map<string, T>();
  for (const p of PAQUETS_IMATGE) for (const x of (p[clau] as T[] | undefined) ?? []) m.set(id(x), x);
  return m;
}

const FUSIO = uneix<ModeFusioDef>("fusio", (x) => x.id);
const FILTRES = uneix<FiltreDef>("filtres", (x) => x.id);
const AJUSTOS = uneix<AjustDef>("ajustos", (x) => x.id);
const ESTILS = uneix<EstilCapaDef>("estils", (x) => x.id);
const FORMATS = uneix<FormatDef>("formats", (x) => x.id);
const PLANTILLES = uneix<PlantillaImatgeDef>("plantilles", (x) => x.id);
const EXTENSIONS = uneix<ExtensioDef>("extensions", (x) => x.clau);

export const MODES_FUSIO_REG: readonly ModeFusioDef[] = Array.from(FUSIO.values());
export const FILTRES_REG: readonly FiltreDef[] = Array.from(FILTRES.values());
export const AJUSTOS_REG: readonly AjustDef[] = Array.from(AJUSTOS.values());
export const ESTILS_REG: readonly EstilCapaDef[] = Array.from(ESTILS.values());
export const FORMATS_REG: readonly FormatDef[] = Array.from(FORMATS.values());
export const PLANTILLES_REG: readonly PlantillaImatgeDef[] = Array.from(PLANTILLES.values());
export const EXTENSIONS_REG: readonly ExtensioDef[] = Array.from(EXTENSIONS.values());

/** Implementació d'un mode (sense implementació: `normal`, i la validació en dona un avís) */
export function modeFusio(id: ModeFusio | string): ModeFusioDef {
  return FUSIO.get(id) ?? FUSIO.get("normal")!;
}
export function teModeFusio(id: string): boolean {
  return FUSIO.has(id);
}
export function filtre(id: string): FiltreDef | undefined {
  return FILTRES.get(id);
}
export function ajust(id: string): AjustDef | undefined {
  return AJUSTOS.get(id);
}
export function estilCapa(id: string): EstilCapaDef | undefined {
  return ESTILS.get(id);
}
export function format(id: string): FormatDef | undefined {
  return FORMATS.get(id);
}
/** Format per extensió (".png", "png") o MIME */
export function formatPer(extensioOMime: string): FormatDef | undefined {
  const x = extensioOMime.toLowerCase();
  const ext = x.startsWith(".") ? x : `.${x}`;
  return FORMATS_REG.find((f) => f.mimes.includes(x) || f.extensions.includes(ext));
}
/** Format pels primers bytes */
export function detectaFormat(cap: Uint8Array): FormatDef | undefined {
  return FORMATS_REG.find((f) => f.detecta?.(cap));
}
export function plantilla(id: string): PlantillaImatgeDef | undefined {
  return PLANTILLES.get(id);
}
export function extensio(clau: string): ExtensioDef | undefined {
  return EXTENSIONS.get(clau);
}
