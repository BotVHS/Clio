"use client";

/**
 * Client del detector de faltes: agrupa blocs de text en lots, crida
 * /api/drive/ortografia, guarda a memòria cau els resultats per text i aplica
 * el diccionari personal i les paraules ignorades (localStorage).
 * Idioma per defecte: català.
 */

import {
  uneixBlocs, repartirFaltes, lotsDeBlocs, clauDiccionari, regleslocals, IDIOMA_PER_DEFECTE, esIdiomaOrtografia,
  type BlocText, type FaltaOrtografia, type IdiomaOrtografia, type ResultatOrtografia,
} from "@/lib/office/ortografia-core";

const DICC_KEY = "clio-ortografia-diccionari";
const IDIOMA_KEY = "clio-ortografia-idioma";
const ACTIU_KEY = "clio-ortografia-activa";

const cache = new Map<string, FaltaOrtografia[]>();
const CACHE_MAX = 3000;
let darrerMotor: "languagetool" | "local" | null = null;

export function motorActual(): "languagetool" | "local" | null { return darrerMotor; }

// ─── Preferències ────────────────────────────────────────────────────────────

export function idiomaDesat(): IdiomaOrtografia {
  try {
    const v = localStorage.getItem(IDIOMA_KEY);
    if (esIdiomaOrtografia(v)) return v;
  } catch { /* sense storage */ }
  return IDIOMA_PER_DEFECTE;
}

export function desaIdioma(idioma: IdiomaOrtografia) {
  try { localStorage.setItem(IDIOMA_KEY, idioma); } catch { /* sense storage */ }
}

export function revisioActivaDesada(): boolean {
  try { return localStorage.getItem(ACTIU_KEY) !== "0"; } catch { return true; }
}

export function desaRevisioActiva(v: boolean) {
  try { localStorage.setItem(ACTIU_KEY, v ? "1" : "0"); } catch { /* sense storage */ }
}

// ─── Diccionari personal i ignorades ─────────────────────────────────────────

let diccionari: Set<string> | null = null;
/** Ignorades només durant la sessió (no persisteixen) */
const ignoradesSessio = new Set<string>();
const subscriptors = new Set<() => void>();

function carregaDiccionari(): Set<string> {
  if (diccionari) return diccionari;
  try { diccionari = new Set(JSON.parse(localStorage.getItem(DICC_KEY) ?? "[]") as string[]); } catch { diccionari = new Set(); }
  return diccionari;
}

function notifica() { subscriptors.forEach((f) => f()); }

/** Subscriu-se als canvis del diccionari / ignorades (per tornar a pintar). */
export function subscriuDiccionari(f: () => void): () => void {
  subscriptors.add(f);
  return () => { subscriptors.delete(f); };
}

export function afegeixAlDiccionari(paraula: string) {
  const d = carregaDiccionari();
  d.add(clauDiccionari(paraula));
  try { localStorage.setItem(DICC_KEY, JSON.stringify(Array.from(d))); } catch { /* sense storage */ }
  notifica();
}

export function treuDelDiccionari(paraula: string) {
  const d = carregaDiccionari();
  d.delete(clauDiccionari(paraula));
  try { localStorage.setItem(DICC_KEY, JSON.stringify(Array.from(d))); } catch { /* sense storage */ }
  notifica();
}

export function paraulesDiccionari(): string[] {
  return Array.from(carregaDiccionari()).sort((a, b) => a.localeCompare(b, "ca"));
}

export function ignoraTot(text: string) {
  ignoradesSessio.add(clauDiccionari(text));
  notifica();
}

/** Filtra les faltes del diccionari personal i de les ignorades. */
export function filtraFaltes(faltes: FaltaOrtografia[]): FaltaOrtografia[] {
  const d = carregaDiccionari();
  return faltes.filter((f) => {
    const k = clauDiccionari(f.text);
    if (ignoradesSessio.has(k)) return false;
    return !(f.tipus === "ortografia" && d.has(k));
  });
}

// ─── Revisió ─────────────────────────────────────────────────────────────────

async function revisaLot(text: string, idioma: IdiomaOrtografia, signal?: AbortSignal): Promise<{ faltes: FaltaOrtografia[]; motor: "languagetool" | "local" }> {
  const res = await fetch("/api/drive/ortografia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, idioma }),
    signal,
  });
  if (!res.ok) {
    // Sense servei (o límit de freqüència): regles locals al navegador
    darrerMotor = "local";
    return { faltes: regleslocals(text, idioma), motor: "local" };
  }
  const data = (await res.json()) as ResultatOrtografia;
  darrerMotor = data.motor;
  return { faltes: Array.isArray(data.faltes) ? data.faltes : [], motor: data.motor === "languagetool" ? "languagetool" : "local" };
}

/**
 * Revisa una llista de blocs (paràgrafs, cel·les, quadres de text). Retorna les
 * faltes de cada bloc (offsets relatius al bloc), ja filtrades pel diccionari.
 * Els blocs ja revisats amb el mateix text i idioma surten de la memòria cau.
 */
export async function revisaBlocs(blocs: BlocText[], idioma: IdiomaOrtografia = IDIOMA_PER_DEFECTE, signal?: AbortSignal): Promise<Map<string, FaltaOrtografia[]>> {
  const out = new Map<string, FaltaOrtografia[]>();
  const pendents: BlocText[] = [];
  for (const b of blocs) {
    if (!b.text.trim()) { out.set(b.id, []); continue; }
    const hit = cache.get(`${idioma}\u0000${b.text}`);
    if (hit) out.set(b.id, hit);
    else pendents.push(b);
  }
  for (const lot of lotsDeBlocs(pendents)) {
    if (signal?.aborted) break;
    const { text, inicis } = uneixBlocs(lot);
    let faltes: FaltaOrtografia[];
    let motor: "languagetool" | "local" = "local";
    try {
      ({ faltes, motor } = await revisaLot(text, idioma, signal));
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      darrerMotor = "local";
      faltes = regleslocals(text, idioma);
    }
    const per = repartirFaltes(lot, inicis, faltes);
    for (const b of lot) {
      const f = per.get(b.id) ?? [];
      // Els resultats de les regles de reserva no es guarden: quan LanguageTool torni,
      // el paràgraf es revisarà de debò
      if (motor === "languagetool") cache.set(`${idioma}\u0000${b.text}`, f);
      out.set(b.id, f);
    }
    if (cache.size > CACHE_MAX) {
      const it = cache.keys();
      for (let i = 0; i < 500; i++) cache.delete(it.next().value as string);
    }
  }
  for (const [k, v] of Array.from(out.entries())) out.set(k, filtraFaltes(v));
  return out;
}

/** Revisa un sol text. */
export async function revisaTextClient(text: string, idioma: IdiomaOrtografia = IDIOMA_PER_DEFECTE, signal?: AbortSignal): Promise<FaltaOrtografia[]> {
  const r = await revisaBlocs([{ id: "t", text }], idioma, signal);
  return r.get("t") ?? [];
}
