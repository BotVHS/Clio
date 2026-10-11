/**
 * Altaveu v3 · P1 (A6) — cerca per paraula dita dins d'una transcripció. Pur.
 * La consulta (una o diverses paraules) es compara sense accents ni
 * majúscules; el resultat és la FRASE que conté la coincidència.
 */

import type { SegmentContext } from "../base";
import { frasesDe, normalitzaParaula, paraulesDeSegments } from "./paraules";

export interface CoincidenciaParaula {
  /** temps del recurs de la frase */
  inici: number;
  fi: number;
  /** temps de les paraules que coincideixen */
  iniciParaula: number;
  fiParaula: number;
  /** frase amb la coincidència entre «**» */
  context: string;
  parlant: string | null;
}

export function senseAccents(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function termesConsulta(q: string): string[] {
  return senseAccents(q).split(/\s+/).map(normalitzaParaula).filter(Boolean).slice(0, 8);
}

/** Coincidències d'una consulta (paraules consecutives; l'última pot ser un prefix de ≥ 3 lletres) */
export function cercaEnSegments(segments: SegmentContext[], q: string, max = 50): CoincidenciaParaula[] {
  const termes = termesConsulta(q);
  if (!termes.length) return [];
  const ws = paraulesDeSegments(segments);
  const norm = ws.map((w) => senseAccents(normalitzaParaula(w.t)));
  const frases = frasesDe(ws);
  const out: CoincidenciaParaula[] = [];
  let f = 0;
  for (let i = 0; i + termes.length <= ws.length && out.length < max; i++) {
    const ok = termes.every((t, k) => {
      const w = norm[i + k];
      return k === termes.length - 1 && t.length >= 3 ? w.startsWith(t) : w === t;
    });
    if (!ok) continue;
    while (f < frases.length - 1 && frases[f].b < i) f++;
    const fr = frases[f];
    const j = i + termes.length - 1;
    const mots = ws.slice(fr.a, fr.b + 1).map((w, k) => (fr.a + k === i ? `**${w.t}` : w.t) + (fr.a + k === j ? "**" : ""));
    out.push({ inici: fr.inici, fi: fr.fi, iniciParaula: ws[i].inici, fiParaula: ws[j].fi, context: retallaContext(mots.join(" ")), parlant: ws[i].parlant });
    i = j;
  }
  return out;
}

/** Retalla el context a ~220 caràcters al voltant de la marca */
function retallaContext(t: string, max = 220): string {
  if (t.length <= max) return t;
  const k = t.indexOf("**");
  const a = Math.max(0, Math.min(k - 80, t.length - max));
  return `${a > 0 ? "…" : ""}${t.slice(a, a + max).trim()}…`;
}

const VOCALS: Record<string, string> = { a: "[aàá]", e: "[eèé]", i: "[iíïì]", o: "[oòó]", u: "[uúüù]", c: "[cç]", n: "[nñ]" };

/** Patró POSIX (insensible a accents) per prefiltrar a Postgres (`~*`) */
export function patroPrefiltre(terme: string): string {
  return Array.from(senseAccents(terme.toLowerCase()))
    .map((ch) => VOCALS[ch] ?? ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("");
}
