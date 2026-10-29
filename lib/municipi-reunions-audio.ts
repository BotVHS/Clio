/**
 * Reunions — àudio i transcripció: funcions PURES (sense BD ni disc), compartides
 * pel pipeline (lib/municipi-reunions-pipeline.ts), les pujades
 * (lib/municipi-reunions-pujades.ts) i les rutes. Tests a
 * __tests__/municipi-reunions-audio.test.ts.
 */

import type { PleSegment, PleTranscripcio } from "./municipi-plens";
import type { Correccio } from "./municipi-plens-ia";

/** Temps per paraula (format ParaulesPle): un array per segment, alineat amb transcripcio.segments. */
export interface ParaulesReunio {
  versio: 1;
  segments: Array<Array<[number, number, string]> | null>;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// ─── Pista de parlants (§2.4) ─────────────────────────────────────────────────

/**
 * Mínim i màxim de parlants per a la diarització. `n` = participants previstos
 * no marcats ABSENT. «Exacte» → min = max = n; si no, [max(1, n-1), n+2].
 * `min`/`max` explícits (diàleg «Transcriure») sobreescriuen el càlcul.
 */
export function pistaParlants(
  n: number,
  opts: { exacte?: boolean; min?: number | null; max?: number | null } = {}
): { min: number | null; max: number | null } {
  let min: number | null = null;
  let max: number | null = null;
  if (n > 0) {
    if (opts.exacte) {
      min = n;
      max = n;
    } else {
      min = Math.max(1, n - 1);
      max = n + 2;
    }
  }
  if (opts.min != null && opts.min > 0) min = Math.round(opts.min);
  if (opts.max != null && opts.max > 0) max = Math.round(opts.max);
  if (min != null) min = Math.min(30, min);
  if (max != null) max = Math.min(30, max);
  if (min != null && max != null && max < min) max = min;
  return { min, max };
}

// ─── Desplaçament dels temps (retall) ─────────────────────────────────────────

/** Desplaça tots els temps `+offset` (el retall es va enviar a partir d'`offset`). */
export function desplacarTranscripcio(t: PleTranscripcio, offset: number): PleTranscripcio {
  if (!offset) return t;
  return { ...t, segments: t.segments.map((s) => ({ ...s, start: r2(s.start + offset), end: r2(s.end + offset) })) };
}

export function desplacarParaules(p: ParaulesReunio | null, offset: number): ParaulesReunio | null {
  if (!p || !offset) return p;
  return { versio: 1, segments: p.segments.map((ws) => (ws ? ws.map(([a, b, w]) => [r2(a + offset), r2(b + offset), w] as [number, number, string]) : null)) };
}

/** Cert si els temps per paraula corresponen als segments (mateix nombre i dins dels seus límits). */
export function paraulesCompatibles(p: unknown, t: PleTranscripcio | null): p is ParaulesReunio {
  if (!t || !p || typeof p !== "object") return false;
  const segs = (p as ParaulesReunio).segments;
  if (!Array.isArray(segs) || segs.length !== t.segments.length) return false;
  for (let i = 0; i < segs.length; i++) {
    const ws = segs[i];
    if (!ws || !ws.length) continue;
    const s = t.segments[i];
    if (ws[0][0] < s.start - 2 || ws[ws.length - 1][1] > s.end + 2) return false;
  }
  return true;
}

/**
 * Manté els temps per paraula alineats després d'aplicar correccions DIVIDIR:
 * cada divisió parteix la llista de paraules pel temps de tall del segment
 * resultant (el mateix ordre que aplicarCorreccions: de l'últim al primer).
 */
export function ajustarParaulesDivisions(p: ParaulesReunio | null, resultat: PleTranscripcio, correccions: Correccio[]): ParaulesReunio | null {
  if (!p) return null;
  const divisions = correccions
    .filter((c): c is Extract<Correccio, { tipus: "DIVIDIR" }> => c.tipus === "DIVIDIR")
    .map((c) => c.segment)
    .sort((a, b) => b - a);
  if (!divisions.length) return p;
  const segs = p.segments.slice();
  for (const s of divisions) {
    // Índex final de la primera meitat: les divisions anteriors a s el desplacen
    const finalIdx = s + divisions.filter((d) => d < s).length;
    const tall = resultat.segments[finalIdx]?.end;
    const ws = segs[s] ?? null;
    if (tall === undefined || !ws) {
      segs.splice(s, 1, null, null);
      continue;
    }
    const a = ws.filter((w) => w[0] < tall);
    const b = ws.filter((w) => w[0] >= tall);
    segs.splice(s, 1, a.length ? a : null, b.length ? b : null);
  }
  return { versio: 1, segments: segs };
}

// ─── Conversió (ffmpeg) ───────────────────────────────────────────────────────

export type PlaConversio =
  | { tipus: "CAP" }
  | { tipus: "SENCER"; ids: string[] }
  | { tipus: "AFEGIR"; ids: string[] }
  | { tipus: "ERROR"; missatge: string };

/**
 * Decideix com obtenir l'àudio de treball a partir dels fitxers (en ordre).
 * `incorporats` = ids dels fitxers que ja conté l'àudio de treball (en ordre),
 * o null si no n'hi ha cap.
 *  - CAP: l'àudio de treball ja correspon als fitxers actuals.
 *  - SENCER: es reconstrueix a partir de tots els originals.
 *  - AFEGIR: s'hi concatenen al final els fitxers nous (els originals
 *    incorporats ja s'han esborrat).
 */
export function planConversio(fitxers: Array<{ id: string; disponible: boolean }>, incorporats: string[] | null, treballExisteix: boolean): PlaConversio {
  if (!fitxers.length) {
    return treballExisteix ? { tipus: "CAP" } : { tipus: "ERROR", missatge: "No hi ha cap fitxer d'àudio" };
  }
  const ids = fitxers.map((f) => f.id);
  if (treballExisteix && incorporats && incorporats.length === ids.length && incorporats.every((x, i) => x === ids[i])) return { tipus: "CAP" };
  if (fitxers.every((f) => f.disponible)) return { tipus: "SENCER", ids };
  if (!treballExisteix || !incorporats) {
    return { tipus: "ERROR", missatge: "Els fitxers originals ja no són al servidor: torna a pujar l'àudio" };
  }
  // Els no disponibles han de ser exactament els incorporats, al principi i en el mateix ordre
  const prefix = ids.slice(0, incorporats.length);
  if (!incorporats.every((x, i) => x === prefix[i])) {
    return { tipus: "ERROR", missatge: "Els originals ja convertits no es poden reordenar ni esborrar: esborra l'àudio i torna'l a pujar" };
  }
  const nous = fitxers.slice(incorporats.length);
  if (nous.some((f) => !f.disponible)) return { tipus: "ERROR", missatge: "Falta algun fitxer original: torna'l a pujar" };
  return nous.length ? { tipus: "AFEGIR", ids: nous.map((f) => f.id) } : { tipus: "CAP" };
}

export const FILTRE_NORMALITZACIO = "highpass=f=80,dynaudnorm=f=250:g=15";

/** Arguments d'ffmpeg: una o diverses entrades → mp3 mono 16 kHz 64 kbps. */
export function argsConversio(entrades: string[], sortida: string, normalitzar: boolean): string[] {
  const base = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y"];
  const fi = ["-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "-progress", "pipe:1", sortida];
  if (entrades.length === 1) {
    return [...base, "-i", entrades[0], "-vn", "-map", "0:a:0", "-ac", "1", "-ar", "16000", ...(normalitzar ? ["-af", FILTRE_NORMALITZACIO] : []), ...fi];
  }
  const ins = entrades.flatMap((e) => ["-i", e]);
  const prep = entrades.map((_, i) => `[${i}:a:0]aresample=16000,aformat=sample_fmts=fltp:sample_rates=16000:channel_layouts=mono[a${i}]`).join(";");
  const concat = `${entrades.map((_, i) => `[a${i}]`).join("")}concat=n=${entrades.length}:v=0:a=1${normalitzar ? `,${FILTRE_NORMALITZACIO}` : ""}[a]`;
  return [...base, ...ins, "-filter_complex", `${prep};${concat}`, "-map", "[a]", "-vn", "-ac", "1", "-ar", "16000", ...fi];
}

/** Arguments d'ffmpeg per retallar l'àudio de treball sense recodificar. */
export function argsRetall(entrada: string, sortida: string, inici: number | null, fi: number | null): string[] {
  return [
    "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
    ...(inici && inici > 0 ? ["-ss", inici.toFixed(3)] : []),
    ...(fi != null && fi > 0 ? ["-to", fi.toFixed(3)] : []),
    "-i", entrada, "-c", "copy", "-f", "mp3", sortida,
  ];
}

/** Valida el retall sobre una durada coneguda. Retorna el missatge d'error o null. */
export function errorRetall(inici: number | null | undefined, fi: number | null | undefined, durada: number | null | undefined): string | null {
  if (inici != null && inici < 0) return "L'inici del retall no pot ser negatiu";
  if (fi != null && fi <= (inici ?? 0) + 1) return "El final del retall ha de ser posterior a l'inici";
  if (durada && inici != null && inici >= durada - 1) return "L'inici del retall és posterior al final de l'àudio";
  return null;
}

// ─── Pujades per parts ────────────────────────────────────────────────────────

export function nombreParts(mida: number, midaPart: number): number {
  return Math.max(1, Math.ceil(mida / midaPart));
}

/** Bytes que ha de tenir la part `index` (l'última pot ser més curta). null si l'índex no és vàlid. */
export function midaEsperadaPart(index: number, mida: number, midaPart: number): number | null {
  const n = nombreParts(mida, midaPart);
  if (!Number.isInteger(index) || index < 0 || index >= n) return null;
  return Math.min(midaPart, mida - index * midaPart);
}

export const nomPart = (index: number) => `part-${String(index).padStart(6, "0")}`;

/** Índexs rebuts a partir dels noms dels marcadors del directori. */
export function partsRebudes(noms: string[], parts: number): number[] {
  const out = new Set<number>();
  for (const n of noms) {
    const m = /^part-(\d{6})$/.exec(n);
    if (!m) continue;
    const i = parseInt(m[1], 10);
    if (i < parts) out.add(i);
  }
  return Array.from(out).sort((a, b) => a - b);
}

export function partsQueFalten(rebudes: number[], parts: number): number[] {
  const s = new Set(rebudes);
  const out: number[] = [];
  for (let i = 0; i < parts; i++) if (!s.has(i)) out.push(i);
  return out;
}

// ─── Exportació ───────────────────────────────────────────────────────────────

/**
 * Transcripció amb el parlant de cada segment resolt al participant (assignació
 * per segment > per veu), i el mapa clau → nom per a transcripcioATxt/Srt.
 * Les veus sense participant es queden com a SPEAKER_xx («Parlant N»).
 */
export function resoldreParlantsExport(
  t: PleTranscripcio,
  parlants: Record<string, string>,
  segments: Record<string, string>,
  noms: Map<string, string>
): { transcripcio: PleTranscripcio; parlants: Record<string, string> } {
  const mapa: Record<string, string> = { __noid: "No identificat" };
  const segs: PleSegment[] = t.segments.map((s, i) => {
    const forcat = segments[String(i)];
    const pid = forcat !== undefined ? forcat : s.speaker ? parlants[s.speaker] : undefined;
    if (forcat === "") return { ...s, speaker: "__noid" };
    if (pid && noms.has(pid)) {
      const k = `p_${pid}`;
      mapa[k] = noms.get(pid)!;
      return { ...s, speaker: k };
    }
    return s;
  });
  return { transcripcio: { ...t, diaritzat: t.diaritzat || segs.some((s) => s.speaker), segments: segs }, parlants: mapa };
}
