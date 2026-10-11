/**
 * Altaveu v3 — catàleg d'efectes d'ÀUDIO (D1, D2) i presets de normalització
 * per plataforma (D9). NOMÉS DADES. Propietari: paquet P4.
 *
 * Els efectes d'àudio s'apliquen a un clip (`AudioDeClip.efectes`), a una
 * pista (`PistaAudio.efectes`) o a un bus (`BusAudio.efectes`). Implementació:
 * lib/altaveu/render/registre/audio/<id>.ts (ffmpeg) i
 * components/altaveu/motor/registre/audio/<id>.ts (WebAudio; si no n'hi ha,
 * l'efecte és `nomesRender`).
 */

import type { EfecteDef } from "../cataleg";

export const EFECTE_IDS_AUDIO = ["redueix-soroll-fft", "eq-parametric", "compressor", "de-esser", "limitador", "porta-soroll", "guany"] as const;
export type EfecteIdAudio = (typeof EFECTE_IDS_AUDIO)[number];

const AUDIO: EfecteDef["aplicaA"] = ["audio"];
const n = (id: string, nom: string, min: number, max: number, defecte: number, extra: Partial<EfecteDef["params"][number]> = {}) => ({ id, nom, tipus: "numero" as const, min, max, pas: (max - min) / 200, defecte, ...extra });

const banda = (i: number, f: number) => [
  n(`f${i}`, `Banda ${i}: freqüència`, 20, 20000, f, { unitat: "Hz" as const }),
  n(`g${i}`, `Banda ${i}: guany`, -24, 24, 0, { unitat: "dB" as const }),
  n(`q${i}`, `Banda ${i}: Q`, 0.1, 10, 1),
];

export const EFECTES_AUDIO: Record<EfecteIdAudio, EfecteDef<EfecteIdAudio>> = {
  "redueix-soroll-fft": {
    id: "redueix-soroll-fft",
    nom: "Reducció de soroll (perfil)",
    categoria: "audio",
    aplicaA: AUDIO,
    // D1: afftdn amb perfil de soroll aprés d'un tram (inici/fi en temps del recurs) o automàtic
    // Previsualització: aproximació (passa-alts + prestatge d'aguts); la UI marca «exportació»
    params: [
      n("nr", "Reducció", 0, 40, 12, { unitat: "dB" }),
      n("nf", "Nivell del soroll", -80, -20, -50, { unitat: "dB" }),
      { id: "perfil", nom: "Perfil", tipus: "opcio", defecte: "auto", opcions: [{ id: "auto", nom: "Segons el nivell" }, { id: "tram", nom: "D'un tram de silenci" }] },
      n("tramInici", "Tram: inici", 0, 600, 0, { unitat: "s" as const }),
      n("tramFi", "Tram: final", 0, 600, 0.5, { unitat: "s" as const }),
    ],
    cost: 2,
    nomesRender: true,
    fase: "mvp",
  },
  "eq-parametric": {
    id: "eq-parametric",
    nom: "EQ paramètric",
    categoria: "audio",
    aplicaA: AUDIO,
    // 6 bandes: passa-alts, 4 bandes (la 1 i la 4 poden ser prestatges) i passa-baixos (lib/altaveu/audio/biquad.ts)
    params: [
      n("passaAlts", "Passa-alts", 20, 400, 20, { unitat: "Hz" }),
      ...banda(1, 120),
      { id: "t1", nom: "Banda 1: tipus", tipus: "opcio", defecte: "campana", opcions: [{ id: "campana", nom: "Campana" }, { id: "prestatge", nom: "Prestatge" }] },
      ...banda(2, 800),
      ...banda(3, 3000),
      ...banda(4, 9000),
      { id: "t4", nom: "Banda 4: tipus", tipus: "opcio", defecte: "campana", opcions: [{ id: "campana", nom: "Campana" }, { id: "prestatge", nom: "Prestatge" }] },
      n("passaBaixos", "Passa-baixos", 1000, 20000, 20000, { unitat: "Hz" }),
    ],
    cost: 1,
    fase: "mvp",
  },
  compressor: {
    id: "compressor",
    nom: "Compressor",
    categoria: "audio",
    aplicaA: AUDIO,
    params: [
      n("llindar", "Llindar", -60, 0, -18, { unitat: "dB" }),
      n("ratio", "Ràtio", 1, 20, 3),
      n("atac", "Atac", 0.1, 200, 10, { unitat: "ms" }),
      n("alliberament", "Alliberament", 10, 2000, 200, { unitat: "ms" }),
      n("guany", "Guany de compensació", 0, 24, 2, { unitat: "dB" }),
    ],
    cost: 1,
    fase: "mvp",
  },
  "de-esser": {
    id: "de-esser",
    nom: "De-esser",
    categoria: "audio",
    aplicaA: AUDIO,
    params: [n("intensitat", "Intensitat", 0, 1, 0.5), n("f", "Freqüència", 3000, 10000, 6000, { unitat: "Hz" })],
    cost: 1,
    fase: "mvp",
  },
  limitador: {
    id: "limitador",
    nom: "Limitador",
    categoria: "audio",
    aplicaA: AUDIO,
    params: [n("sostre", "Sostre", -12, 0, -1, { unitat: "dB" })],
    cost: 1,
    fase: "mvp",
  },
  "porta-soroll": {
    id: "porta-soroll",
    nom: "Porta de soroll",
    categoria: "audio",
    aplicaA: AUDIO,
    params: [n("llindar", "Llindar", -80, -10, -45, { unitat: "dB" }), n("alliberament", "Alliberament", 10, 1000, 150, { unitat: "ms" })],
    cost: 1,
    // WebAudio no té porta de soroll nativa: només a l'exportació (agate)
    nomesRender: true,
    fase: "mvp",
  },
  guany: {
    id: "guany",
    nom: "Guany",
    categoria: "audio",
    aplicaA: AUDIO,
    params: [n("db", "Guany", -24, 24, 0, { unitat: "dB" })],
    cost: 1,
    fase: "mvp",
  },
};

/**
 * D9: objectius de sonoritat per plataforma (revisar a cada versió, com
 * PRESETS_EXPORT). Pic real màxim −1 dBTP (recomanació AES TD1008 / EBU R128).
 */
export const NORMALITZACIO_PLATAFORMES: Array<{ id: string; nom: string; lufs: number; picMaxim: number }> = [
  { id: "youtube", nom: "YouTube", lufs: -14, picMaxim: -1 },
  { id: "instagram", nom: "Instagram", lufs: -14, picMaxim: -1 },
  { id: "tiktok", nom: "TikTok", lufs: -14, picMaxim: -1 },
  { id: "x", nom: "X", lufs: -16, picMaxim: -1 },
  { id: "podcast", nom: "Pòdcast", lufs: -16, picMaxim: -1 },
  { id: "tv-ebu", nom: "Emissió (EBU R128)", lufs: -23, picMaxim: -1 },
];

/** Preset de plataforma per id */
export function plataformaNormalitzacio(id: string | null | undefined) {
  return NORMALITZACIO_PLATAFORMES.find((p) => p.id === id) ?? null;
}
