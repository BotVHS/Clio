/**
 * Dia D — revisor d'actes: lògica PURA del formulari (valors inicials, confiança, canvis i
 * conversió al cos de validació). Testejat a __tests__/diad-ui-valors.test.ts.
 */

import type { ActaDetall, Candidatura } from "@/lib/diad-contracte";
import type { ValorsActa } from "@/lib/diad-core";

export const CAMPS_GENERALS = ["electors", "certificacions", "votants", "nuls", "blanc", "valids"] as const;
export type CampGeneral = (typeof CAMPS_GENERALS)[number];

export const ETIQUETA_CAMP: Record<CampGeneral, string> = {
  electors: "Electors (cens de la mesa)",
  certificacions: "Certificacions censals",
  votants: "Votants",
  nuls: "Vots nuls",
  blanc: "Vots en blanc",
  valids: "Vots vàlids",
};

/** Clau del formulari d'una candidatura. */
export const clauCand = (id: string) => `c:${id}`;

export type Formulari = Record<string, string>;
export type Origen = "VALIDADA" | "IA" | "INTERVENTOR" | "BUIT";

const s = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

/** Valors de partida: acta ja validada (correcció) > lectura IA > xifres de l'interventor > buit. */
export function valorsInicials(a: Pick<ActaDetall, "recomptes" | "valorsExtrets" | "discrepancies">, candidatures: readonly Candidatura[]): { form: Formulari; origen: Origen } {
  const form: Formulari = {};
  const validat = a.recomptes.find((r) => r.font === "ACTA_VALIDADA");
  if (validat) {
    for (const c of CAMPS_GENERALS) form[c] = s(validat[c] as number | null | undefined);
    for (const c of candidatures) form[clauCand(c.id)] = s(validat.linies.find((l) => l.candidaturaId === c.id)?.vots ?? null);
    return { form, origen: "VALIDADA" };
  }
  const ia = a.valorsExtrets;
  if (ia) {
    for (const c of CAMPS_GENERALS) form[c] = s(ia[c]);
    for (const c of candidatures) form[clauCand(c.id)] = s(ia.candidatures.find((l) => l.candidaturaId === c.id)?.vots ?? null);
    return { form, origen: "IA" };
  }
  const vi = a.discrepancies?.valorsInterventor;
  if (vi) {
    for (const c of CAMPS_GENERALS) form[c] = s((vi as unknown as Record<string, number | null | undefined>)[c]);
    for (const c of candidatures) form[clauCand(c.id)] = s(vi.linies.find((l) => l.candidaturaId === c.id)?.vots ?? null);
    return { form, origen: "INTERVENTOR" };
  }
  for (const c of CAMPS_GENERALS) form[c] = "";
  for (const c of candidatures) form[clauCand(c.id)] = "";
  return { form, origen: "BUIT" };
}

/** Confiança de la IA per camp (0-1) o null si no n'hi ha. */
export function confiancaCamp(a: Pick<ActaDetall, "valorsExtrets">, clau: string): number | null {
  const ia = a.valorsExtrets;
  if (!ia) return null;
  if (clau.startsWith("c:")) {
    const id = clau.slice(2);
    return ia.candidatures.find((l) => l.candidaturaId === id)?.confianca ?? null;
  }
  const v = ia.confianca?.[clau];
  return typeof v === "number" ? v : null;
}

export const LLINDAR_CONFIANCA = 0.85;

/** Valor que va enviar l'interventor per a un camp (per mostrar discrepàncies). */
export function valorInterventor(a: Pick<ActaDetall, "discrepancies">, clau: string): number | null {
  const vi = a.discrepancies?.valorsInterventor;
  if (!vi) return null;
  if (clau.startsWith("c:")) return vi.linies.find((l) => l.candidaturaId === clau.slice(2))?.vots ?? null;
  const v = (vi as Record<string, unknown>)[clau];
  return typeof v === "number" ? v : null;
}

export function aNombre(v: string | undefined): number | null {
  if (v === undefined) return null;
  const t = v.trim().replace(/\./g, "");
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : NaN;
}

/** Valors per a la validació aritmètica (diad-core). */
export function aValorsActa(f: Formulari, candidatures: readonly Candidatura[]): ValorsActa {
  return {
    electors: aNombre(f.electors),
    certificacions: aNombre(f.certificacions),
    votants: aNombre(f.votants),
    nuls: aNombre(f.nuls),
    blanc: aNombre(f.blanc),
    valids: aNombre(f.valids),
    linies: candidatures.map((c) => ({ candidaturaId: c.id, sigles: c.sigles, vots: aNombre(f[clauCand(c.id)]) })),
  };
}

/** Camps que tenen un valor no enter o negatiu. */
export function campsInvalids(f: Formulari): string[] {
  return Object.entries(f)
    .filter(([, v]) => v.trim() !== "" && Number.isNaN(aNombre(v) as number))
    .map(([k]) => k);
}

/** Camps obligatoris buits (votants, nuls, blancs i cada candidatura). */
export function campsBuits(f: Formulari, candidatures: readonly Candidatura[]): string[] {
  const oblig = ["votants", "nuls", "blanc", ...candidatures.map((c) => clauCand(c.id))];
  return oblig.filter((k) => !(f[k] ?? "").trim());
}

/** Claus que han canviat respecte dels valors de partida. */
export function canvis(f: Formulari, inicial: Formulari): string[] {
  return Object.keys({ ...f, ...inicial }).filter((k) => (aNombre(f[k]) ?? null) !== (aNombre(inicial[k]) ?? null));
}

/** Cos de POST …/validar (només si no hi ha buits ni invàlids). */
export function cosValidacio(f: Formulari, candidatures: readonly Candidatura[]) {
  const n = (k: string) => aNombre(f[k]);
  return {
    electors: n("electors"),
    certificacions: n("certificacions"),
    votants: n("votants") ?? 0,
    nuls: n("nuls") ?? 0,
    blanc: n("blanc") ?? 0,
    valids: n("valids"),
    linies: candidatures.map((c) => ({ candidaturaId: c.id, vots: n(clauCand(c.id)) ?? 0 })),
  };
}
