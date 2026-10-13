/**
 * Dia D — lectura de l'acta d'escrutini amb IA: prompt i interpretació de la resposta. PUR.
 * La IA només llegeix xifres per contrastar-les; MAI valida una acta (ho fa una persona).
 */

import { z } from "zod";
import { matchCandidatura, type CandidaturaRef, type ValorsActa } from "./diad-core";
import type { ValorsExtretsIA } from "./diad-contracte";

export const SISTEMA_ACTA = `Ets un lector d'actes d'escrutini de meses electorals espanyoles (LOREG).
Llegeix NOMÉS les xifres escrites a la imatge. No inventis res: si una xifra no és llegible, posa null.
No interpretis ni corregeixis sumes: transcriu el que hi ha escrit encara que no quadri.
Respon ÚNICAMENT amb un objecte JSON amb aquesta forma:
{"electors": number|null, "certificacions": number|null, "votants": number|null, "nuls": number|null, "blanc": number|null, "valids": number|null,
 "candidatures": [{"sigles": string, "vots": number|null, "confianca": number}],
 "confianca": {"electors": number, "votants": number, "nuls": number, "blanc": number},
 "observacions": string|null}
"confianca" és un valor entre 0 i 1 de la seguretat de cada lectura. "electors" són els electors censats; "certificacions", les certificacions censals aportades; "votants", el total de votants; "valids", els vots vàlids si l'acta els porta.`;

/** Prompt de l'usuari amb les candidatures esperades (ajuda a llegir les files). */
export function promptActa(candidatures: readonly Pick<CandidaturaRef, "sigles" | "nom">[], mesaCodi: string): string {
  const llista = candidatures.map((c, i) => `${i + 1}. ${c.sigles}${c.nom ? ` (${c.nom})` : ""}`).join("\n");
  return `Acta d'escrutini de la mesa ${mesaCodi}.
Candidatures proclamades, en l'ordre en què haurien d'aparèixer a l'acta:
${llista || "(desconegudes)"}
Transcriu les xifres de l'acta en el JSON indicat. Fes servir les sigles de la llista per a cada fila.`;
}

const numero = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v == null) return null;
    if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
    const net = v.replace(/[.\s]/g, "").replace(/,/g, "");
    return /^\d{1,7}$/.test(net) ? Number(net) : null;
  });

const confianca = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : null;
  });

export const respostaIaSchema = z.object({
  electors: numero,
  certificacions: numero,
  votants: numero,
  nuls: numero,
  blanc: numero,
  valids: numero,
  candidatures: z
    .array(z.object({ sigles: z.string().max(80), vots: numero, confianca }))
    .max(100)
    .optional()
    .default([]),
  confianca: z.record(z.string(), z.union([z.number(), z.string()])).optional().default({}),
  observacions: z.string().max(2000).nullable().optional(),
});

export type RespostaIA = z.infer<typeof respostaIaSchema>;

/** Interpreta la resposta (ja parsejada com a JSON) i associa les files a candidatures. */
export function interpretaRespostaIA(data: unknown, candidatures: readonly CandidaturaRef[]): ValorsExtretsIA | null {
  const r = respostaIaSchema.safeParse(data);
  if (!r.success) return null;
  const conf: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.data.confianca)) {
    const n = typeof v === "string" ? Number(v) : v;
    if (Number.isFinite(n)) conf[k] = Math.max(0, Math.min(1, n));
  }
  return {
    electors: r.data.electors,
    certificacions: r.data.certificacions,
    votants: r.data.votants,
    nuls: r.data.nuls,
    blanc: r.data.blanc,
    valids: r.data.valids,
    candidatures: r.data.candidatures.map((c) => ({ sigles: c.sigles, candidaturaId: matchCandidatura(c.sigles, candidatures)?.id ?? null, vots: c.vots, confianca: c.confianca })),
    confianca: conf,
    observacions: r.data.observacions ?? null,
  };
}

/** Converteix valors extrets a ValorsActa (per a validaAritmetica). */
export function valorsActaDeIA(v: ValorsExtretsIA): ValorsActa {
  return {
    electors: v.electors,
    certificacions: v.certificacions,
    votants: v.votants,
    nuls: v.nuls,
    blanc: v.blanc,
    valids: v.valids,
    linies: v.candidatures.map((c) => ({ candidaturaId: c.candidaturaId, sigles: c.sigles, vots: c.vots })),
  };
}

/** Camps llegits amb confiança baixa (< llindar): la UI els ressalta per revisar-los. */
export function campsBaixaConfianca(v: ValorsExtretsIA, llindar = 0.85): string[] {
  const out = Object.entries(v.confianca).filter(([, c]) => c < llindar).map(([k]) => k);
  for (const c of v.candidatures) if (c.confianca != null && c.confianca < llindar) out.push(`candidatura:${c.candidaturaId ?? c.sigles}`);
  return out;
}

/** Prompt del pla B: text OCR (Tesseract/visió) → JSON. */
export function promptDesDeText(text: string, candidatures: readonly Pick<CandidaturaRef, "sigles" | "nom">[], mesaCodi: string): string {
  return `${promptActa(candidatures, mesaCodi)}

Text obtingut per OCR de la imatge (pot tenir errors de lectura):
"""
${text.slice(0, 6000)}
"""`;
}
