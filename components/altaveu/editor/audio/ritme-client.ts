/**
 * D5 — detecció de ritme al navegador: descodifica l'àudio del recurs
 * (OfflineAudioContext a 22,05 kHz, remostreig del navegador) i hi aplica
 * `analitzaRitme` (lib/altaveu/audio/ritme.ts: flux espectral, tempo i beats).
 * Sense servidor, sense IA.
 */

import { aMono, analitzaRitme, SR_RITME, type ResultatRitme } from "@/lib/altaveu/audio/ritme";

/** Màxim que es descodifica (memòria del navegador) */
export const MAX_RITME_S = 20 * 60;

const cache = new Map<string, Promise<AudioBuffer>>();

async function descodifica(url: string): Promise<AudioBuffer> {
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      const r = await fetch(url, { credentials: "same-origin" });
      if (!r.ok) throw new Error("No s'ha pogut baixar l'àudio");
      const buf = await r.arrayBuffer();
      const C = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
      const ctx = new C(1, SR_RITME, SR_RITME);
      return await ctx.decodeAudioData(buf);
    })();
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

/**
 * Analitza el tram [de, a] (segons del FITXER) d'un àudio. Els temps
 * retornats són relatius a `de`.
 */
export async function analitzaRitmeUrl(url: string, de: number, a: number, compas = 4): Promise<ResultatRitme> {
  if (a - de > MAX_RITME_S) throw new Error("El tram és massa llarg per analitzar-ne el ritme");
  const ab = await descodifica(url);
  const i0 = Math.max(0, Math.floor(de * ab.sampleRate));
  const i1 = Math.min(ab.length, Math.ceil(a * ab.sampleRate));
  const canals: Float32Array[] = [];
  for (let ch = 0; ch < ab.numberOfChannels; ch++) canals.push(ab.getChannelData(ch).subarray(i0, i1));
  const mono = aMono(canals);
  // Rendiment: el càlcul (uns centenars de ms per a uns minuts) va a un Web Worker
  const w = treballador();
  if (w) {
    try {
      return await enWorker(w, mono, ab.sampleRate, compas);
    } catch {
      /* worker no disponible: es fa aquí */
    }
  }
  await new Promise((r) => setTimeout(r, 0));
  return analitzaRitme(mono, ab.sampleRate, { compas });
}

let worker: Worker | null | undefined;
let seguent = 0;
const pendents = new Map<number, { ok: (r: ResultatRitme) => void; ko: (e: Error) => void }>();

function treballador(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === "function" ? new Worker(new URL("./ritme.worker.ts", import.meta.url)) : null;
    worker?.addEventListener("message", (ev: MessageEvent<{ id: number; ok: boolean; resultat?: ResultatRitme; error?: string }>) => {
      const p = pendents.get(ev.data.id);
      if (!p) return;
      pendents.delete(ev.data.id);
      if (ev.data.ok && ev.data.resultat) p.ok(ev.data.resultat);
      else p.ko(new Error(ev.data.error ?? "Error"));
    });
    worker?.addEventListener("error", () => {
      pendents.forEach((p) => p.ko(new Error("worker")));
      pendents.clear();
      worker?.terminate();
      worker = null;
    });
  } catch {
    worker = null;
  }
  return worker;
}

function enWorker(w: Worker, mono: Float32Array, sr: number, compas: number): Promise<ResultatRitme> {
  return new Promise((ok, ko) => {
    const id = ++seguent;
    pendents.set(id, { ok, ko });
    // Es copia (no es transfereix): si el worker falla, el càlcul es repeteix aquí amb les mateixes dades
    w.postMessage({ id, mono, sr, compas });
  });
}

/**
 * D1 — nivell RMS (dBFS) d'un tram del fitxer: el «nivell del soroll» que
 * necessita afftdn (`nf`) quan el tram és silenci de fons.
 */
export async function nivellTram(url: string, de: number, a: number): Promise<number> {
  const ab = await descodifica(url);
  const i0 = Math.max(0, Math.floor(de * ab.sampleRate));
  const i1 = Math.min(ab.length, Math.ceil(a * ab.sampleRate));
  let s = 0;
  let n = 0;
  for (let ch = 0; ch < ab.numberOfChannels; ch++) {
    const x = ab.getChannelData(ch);
    for (let i = i0; i < i1; i++, n++) s += x[i] * x[i];
  }
  return n ? 10 * Math.log10(Math.max(1e-12, s / n)) : -Infinity;
}
