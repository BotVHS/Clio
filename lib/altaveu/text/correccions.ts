/**
 * Altaveu v3 · P1 (A4) — correccions de la transcripció fetes des dels
 * subtítols: es desen a `Edicio.correccions` (estat «local») i es poden
 * proposar al ple (`VideoCorreccioTranscripcio`). Pur.
 */

import { nouId, paraulesProporcionals, type SegmentContext } from "../base";
import type { CorreccioTranscripcio, Edicio, LiniaSubtitolV2 } from "../edicio";

/** Text d'una línia sense salts (per comparar) */
export function textPla(t: string): string {
  return t.replace(/\s+/g, " ").trim();
}

/**
 * Línia amb el text corregit. Si el nombre de paraules es manté, conserva els
 * temps de cada paraula; si no, els reparteix dins del tram de la línia.
 */
export function liniaCorregida(l: LiniaSubtitolV2, nouText: string): LiniaSubtitolV2 {
  const text = nouText.replace(/[ \t]+/g, " ").trim();
  const mots = text.split(/\s+/).filter(Boolean);
  if (!l.paraules?.length) return { ...l, text, manual: true };
  if (mots.length === l.paraules.length) return { ...l, text, manual: true, paraules: l.paraules.map((w, i) => ({ ...w, t: mots[i] })) };
  const a = l.paraules[0].inici;
  const b = l.paraules[l.paraules.length - 1].fi;
  return { ...l, text, manual: true, paraules: paraulesProporcionals(a, b, text.replace(/\n/g, " ")) };
}

/**
 * Registra (o actualitza) la correcció d'una línia lligada a un clip d'un
 * recurs. Si el text torna a ser l'original, la correcció local s'esborra.
 * Muta `e` (fes-ho dins de `muta`).
 */
export function registraCorreccio(e: Edicio, recursId: string, l: LiniaSubtitolV2, nouText: string): void {
  const llista = (e.correccions ??= []);
  const i = llista.findIndex((c) => c.recursId === recursId && c.estat === "local" && Math.abs(c.inici - l.inici) < 0.01 && Math.abs(c.fi - l.fi) < 0.01);
  const original = i >= 0 ? llista[i].original : textPla(l.text);
  const corregit = textPla(nouText);
  if (corregit === original) {
    if (i >= 0) llista.splice(i, 1);
  } else if (i >= 0) llista[i] = { ...llista[i], corregit };
  else llista.push({ id: nouId("k"), recursId, inici: l.inici, fi: l.fi, original: original.slice(0, 2000), corregit: corregit.slice(0, 2000), estat: "local", propostaId: null });
  if (!llista.length) delete e.correccions;
}

/** Correccions pendents de proposar, agrupades per recurs */
export function correccionsPerProposar(e: Edicio): Map<string, CorreccioTranscripcio[]> {
  const m = new Map<string, CorreccioTranscripcio[]>();
  for (const c of e.correccions ?? []) {
    if (c.estat !== "local") continue;
    const l = m.get(c.recursId) ?? [];
    l.push(c);
    m.set(c.recursId, l);
  }
  return m;
}

/**
 * Aplica una correcció acceptada als segments d'una transcripció: substitueix
 * el text original pel corregit dins dels segments que se solapen amb
 * [inici, fi]. Retorna els segments nous i si s'ha pogut aplicar.
 */
export function aplicaCorreccioASegments(segments: SegmentContext[], c: Pick<CorreccioTranscripcio, "inici" | "fi" | "original" | "corregit">): { segments: SegmentContext[]; aplicada: boolean } {
  const ori = textPla(c.original);
  const nou = textPla(c.corregit);
  if (!ori || ori === nou) return { segments, aplicada: false };
  let aplicada = false;
  const out = segments.map((s) => {
    if (aplicada || s.end < c.inici - 0.5 || s.start > c.fi + 0.5) return s;
    const text = textPla(s.text);
    const k = text.indexOf(ori);
    if (k < 0) return s;
    aplicada = true;
    const nouText = text.slice(0, k) + nou + text.slice(k + ori.length);
    const mots = nouText.split(" ");
    const paraules = s.paraules?.length && mots.length === s.paraules.length ? s.paraules.map(([a, b], i) => [a, b, mots[i]] as [number, number, string]) : s.paraules?.length ? paraulesProporcionals(s.start, s.end, nouText).map((w) => [w.inici, w.fi, w.t] as [number, number, string]) : s.paraules;
    return { ...s, text: nouText, ...(paraules !== undefined ? { paraules } : {}) };
  });
  return { segments: out, aplicada };
}
