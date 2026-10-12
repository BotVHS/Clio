/**
 * Detector de faltes — part de servidor. Crida LanguageTool (autoallotjat) i, si
 * no hi és, aplica les regles locals (lib/office/ortografia-core).
 *
 * Configuració:
 *  - LANGUAGETOOL_URL: URL del servidor LanguageTool (p.ex. http://languagetool:8010).
 *    Recomanat: el contenidor del docker-compose (el text no surt del servidor).
 *  - LANGUAGETOOL_PUBLIC_API=1: si no hi ha LANGUAGETOOL_URL, permet fer servir l'API
 *    pública https://api.languagetool.org (el text dels documents SURT del servidor;
 *    desactivat per defecte).
 *  - LANGUAGETOOL_USERNAME / LANGUAGETOOL_API_KEY: opcionals (LanguageTool Premium).
 *
 * NOMÉS servidor.
 */

import crypto from "crypto";
import {
  codiLanguageTool, normalitzaLanguageTool, regleslocals, MAX_TEXT_ORTOGRAFIA, lotsDeBlocs, uneixBlocs,
  type IdiomaOrtografia, type ResultatOrtografia, type FaltaOrtografia,
} from "./ortografia-core";

const PUBLIC_API = "https://api.languagetool.org";
const TIMEOUT_MS = 15_000;
/** Si LanguageTool falla, no s'hi torna a provar fins passat aquest temps */
const BACKOFF_MS = 60_000;
const CACHE_MAX = 400;

let caigutFins = 0;
const cache = new Map<string, FaltaOrtografia[]>();

export function languageToolUrl(): string | null {
  const url = process.env.LANGUAGETOOL_URL?.trim();
  if (url) return url.replace(/\/+$/, "");
  if (process.env.LANGUAGETOOL_PUBLIC_API === "1") return PUBLIC_API;
  return null;
}

export function estatMotor(): { motor: "languagetool" | "local"; extern: boolean } {
  const url = languageToolUrl();
  return { motor: url && Date.now() >= caigutFins ? "languagetool" : "local", extern: url === PUBLIC_API };
}

function clauCache(text: string, idioma: string, exigent: boolean): string {
  return crypto.createHash("sha1").update(`${idioma}\u0000${exigent ? 1 : 0}\u0000${text}`).digest("hex");
}

/** Error de LanguageTool. `servei`: el servei no està disponible (5xx, 429, xarxa, temps esgotat). */
class LanguageToolError extends Error {
  constructor(message: string, public readonly servei: boolean) { super(message); }
}

/** L'API pública limita la mida de cada petició (≈20 KB): es parteix en trossos per paràgrafs */
const MAX_PETICIO_PUBLICA = 18_000;

/** Revisa el text en un o més trossos (separats per paràgrafs) i en recompon els offsets. */
async function revisaPerTrossos(base: string, text: string, idioma: IdiomaOrtografia, exigent: boolean): Promise<FaltaOrtografia[]> {
  const max = base === PUBLIC_API ? MAX_PETICIO_PUBLICA : MAX_TEXT_ORTOGRAFIA;
  if (text.length <= max) return cridaLanguageTool(base, text, idioma, exigent);
  // Paràgrafs amb el seu inici real dins el text (es conserven els separadors originals)
  const blocs: { id: string; text: string; inici: number }[] = [];
  const re = /[^\n]*(?:\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m[0] !== "") {
    blocs.push({ id: String(blocs.length), text: m[0], inici: m.index });
    if (re.lastIndex >= text.length) break;
  }
  const out: FaltaOrtografia[] = [];
  for (const lot of lotsDeBlocs(blocs.map(({ id, text: t }) => ({ id, text: t })), max)) {
    const { text: unit, inicis } = uneixBlocs(lot);
    const faltes = await cridaLanguageTool(base, unit, idioma, exigent);
    for (const f of faltes) {
      // Posició del tros dins `unit` → posició dins el text original
      let i = inicis.length - 1;
      while (i > 0 && inicis[i] > f.offset) i--;
      const b = blocs[Number(lot[i].id)];
      const rel = f.offset - inicis[i];
      if (rel < 0 || rel + f.length > lot[i].text.length) continue;
      out.push({ ...f, offset: b.inici + rel, text: text.slice(b.inici + rel, b.inici + rel + f.length) });
    }
  }
  return out;
}

async function cridaLanguageTool(base: string, text: string, idioma: IdiomaOrtografia, exigent: boolean): Promise<FaltaOrtografia[]> {
  const params = new URLSearchParams({ text, language: codiLanguageTool(idioma) });
  if (exigent) params.set("level", "picky");
  if (process.env.LANGUAGETOOL_USERNAME && process.env.LANGUAGETOOL_API_KEY) {
    params.set("username", process.env.LANGUAGETOOL_USERNAME);
    params.set("apiKey", process.env.LANGUAGETOOL_API_KEY);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/v2/check`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: params.toString(),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new LanguageToolError(`LanguageTool ${res.status}`, res.status >= 500 || res.status === 429);
    return normalitzaLanguageTool(text, await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Revisa un text. Mai llança per culpa del motor: si LanguageTool no respon,
 * retorna el resultat de les regles locals (motor: "local").
 */
export async function revisaText(text: string, idioma: IdiomaOrtografia, opts: { exigent?: boolean } = {}): Promise<ResultatOrtografia> {
  const t = text.length > MAX_TEXT_ORTOGRAFIA ? text.slice(0, MAX_TEXT_ORTOGRAFIA) : text;
  const exigent = opts.exigent === true;
  if (!t.trim()) return { faltes: [], motor: estatMotor().motor, idioma };

  const base = languageToolUrl();
  if (base && Date.now() >= caigutFins) {
    const key = clauCache(t, idioma, exigent);
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      return { faltes: hit, motor: "languagetool", idioma };
    }
    try {
      const faltes = await revisaPerTrossos(base, t, idioma, exigent);
      cache.set(key, faltes);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
      return { faltes, motor: "languagetool", idioma };
    } catch (err) {
      // Només es deixa de fer servir LanguageTool (per a tothom) si el servei ha caigut;
      // un error d'una sola petició (4xx) no l'ha de desactivar
      if (!(err instanceof LanguageToolError) || err.servei) caigutFins = Date.now() + BACKOFF_MS;
      console.warn("[ortografia] LanguageTool no ha respost, s'usen les regles locals:", (err as Error).message);
    }
  }
  return { faltes: regleslocals(t, idioma), motor: "local", idioma };
}
