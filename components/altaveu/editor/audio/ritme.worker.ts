/**
 * Rendiment (docs/altaveu/rendiment.md): l'anàlisi de ritme (FFT, flux
 * espectral, tempo i beats: uns centenars de ms per minut d'àudio) es fa en un
 * Web Worker perquè no bloquegi el fil principal de l'editor.
 */

import { analitzaRitme } from "@/lib/altaveu/audio/ritme";

type Peticio = { id: number; mono: Float32Array; sr: number; compas: number };

const ctx = self as unknown as { onmessage: ((ev: MessageEvent<Peticio>) => void) | null; postMessage: (m: unknown) => void };

ctx.onmessage = (ev) => {
  const { id, mono, sr, compas } = ev.data;
  try {
    ctx.postMessage({ id, ok: true, resultat: analitzaRitme(mono, sr, { compas }) });
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : "Error en l'anàlisi de ritme" });
  }
};
