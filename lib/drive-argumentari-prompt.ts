/**
 * Argumentari — prompt i validació de la resposta del LLM (funcions pures,
 * testejades a __tests__/drive-argumentari.test.ts). Reutilitza el format de
 * fonts numerades i l'extracció de cites de lib/drive-ask.
 */
import { extractCitations, type AskSource } from "./drive-ask";
import { MAX_PUNTS_PER_SECCIO, SECCIONS, type ArgumentariSeccions, type PuntArgumentari } from "./drive-argumentari-core";

export function buildArgumentariPrompt(tema: string, fonts: readonly AskSource[], maxCharsPerFont = 1800): string {
  const context = fonts.map((f) => `[${f.n}] (${f.nom})\n${f.text.slice(0, maxCharsPerFont)}`).join("\n\n---\n\n");
  return `Ets un assessor de comunicació política d'un grup parlamentari català. Prepara un ARGUMENTARI sobre el tema indicat a partir ÚNICAMENT de les fonts numerades.

REGLES:
- Escriu en català, frases curtes i directes, llestes per fer servir en una entrevista o un debat.
- CADA punt ha de portar almenys una cita de font amb el seu número entre claudàtors, p. ex. [2] o [1][3], just després de l'afirmació. Un punt sense cita no és vàlid.
- No inventis dades ni xifres: només les que apareixen a les fonts.
- Màxim ${MAX_PUNTS_PER_SECCIO} punts per secció.

Respon NOMÉS amb un objecte JSON amb aquesta forma exacta:
{
  "missatgesClau": ["missatge amb cita [1]", ...],
  "dadesXifres": ["dada concreta amb cita [2]", ...],
  "atacsRespostes": [{"atac": "crítica previsible del rival [3]", "resposta": "resposta suggerida [1]"}, ...],
  "queNoDir": ["expressió o argument a evitar i per què [2]", ...]
}

TEMA: ${tema}

FONTS:
${context}`;
}

function str(v: unknown, max = 1200): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/**
 * Valida la resposta del LLM: només es queden els punts amb almenys una cita
 * vàlida (1..maxFont). Retorna també quants se n'han descartat.
 */
export function parseArgumentari(data: unknown, maxFont: number): { seccions: ArgumentariSeccions; descartats: number } {
  const obj = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const seccions = { missatgesClau: [], dadesXifres: [], atacsRespostes: [], queNoDir: [] } as ArgumentariSeccions;
  let descartats = 0;
  for (const s of SECCIONS) {
    const raw = Array.isArray(obj[s]) ? (obj[s] as unknown[]) : [];
    for (const item of raw) {
      if (seccions[s].length >= MAX_PUNTS_PER_SECCIO) break;
      let punt: PuntArgumentari | null = null;
      if (s === "atacsRespostes") {
        const o = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
        const text = str(o.atac ?? o.text);
        const resposta = str(o.resposta);
        if (text && resposta) punt = { text, resposta, cites: extractCitations(`${text} ${resposta}`, maxFont) };
      } else {
        const text = str(typeof item === "object" && item ? (item as Record<string, unknown>).text : item);
        if (text) punt = { text, cites: extractCitations(text, maxFont) };
      }
      if (!punt) continue;
      if (!punt.cites.length) { descartats++; continue; }
      seccions[s].push(punt);
    }
  }
  return { seccions, descartats };
}

export function totalPunts(s: ArgumentariSeccions): number {
  return SECCIONS.reduce((acc, k) => acc + s[k].length, 0);
}

/** Números de font citats en tot l'argumentari (ordenats). */
export function fontsCitades(s: ArgumentariSeccions): number[] {
  const set = new Set<number>();
  for (const k of SECCIONS) for (const p of s[k]) p.cites.forEach((c) => set.add(c));
  return Array.from(set).sort((a, b) => a - b);
}
