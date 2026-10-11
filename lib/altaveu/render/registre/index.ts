/**
 * Altaveu v3 — REGISTRES DEL RENDER (vegeu ./tipus.ts i docs/altaveu/v3-contracte.md §3.1).
 *
 * Ordre de resolució: implementacions dels paquets (./paquets/p1…p7) i, si no
 * n'hi ha, les implementacions base v2 (efectes-ffmpeg.ts, transicions-ffmpeg.ts).
 * Un paquet pot SUBSTITUIR una implementació base registrant el mateix id.
 * Aquest fitxer NO s'edita per afegir implementacions.
 */

import { EFECTES, defEfecte, esTransicioId } from "../../cataleg";
import type { Clip } from "../../edicio";
import { EFECTES_FFMPEG } from "../efectes-ffmpeg";
import { TRANSICIONS_FFMPEG } from "../transicions-ffmpeg";
import { PAQUET_P1 } from "./paquets/p1";
import { PAQUET_P2 } from "./paquets/p2";
import { PAQUET_P3 } from "./paquets/p3";
import { PAQUET_P4 } from "./paquets/p4";
import { PAQUET_P5 } from "./paquets/p5";
import { PAQUET_P6 } from "./paquets/p6";
import { PAQUET_P7 } from "./paquets/p7";
import type { ImplClipRender, ImplEfecteAudioRender, ImplEfecteVideoRender, ImplTransicioRender, PaquetRender } from "./tipus";

export type * from "./tipus";

const PAQUETS: PaquetRender[] = [PAQUET_P1, PAQUET_P2, PAQUET_P3, PAQUET_P4, PAQUET_P5, PAQUET_P6, PAQUET_P7];

const efectesVideo = new Map<string, ImplEfecteVideoRender>();
const efectesAudio = new Map<string, ImplEfecteAudioRender>();
const transicions = new Map<string, ImplTransicioRender>();
const clips: ImplClipRender[] = [];

// Base v2 (efectes-ffmpeg.ts): s'hi accedeix amb la mateixa interfície
for (const [id, f] of Object.entries(EFECTES_FFMPEG)) {
  if (!f) continue;
  const def = EFECTES[id as keyof typeof EFECTES];
  if (def?.categoria === "audio") {
    efectesAudio.set(id, { id, ffmpeg: (p, ctx) => f(p, { ent: ctx.ent, sort: ctx.sort, id: ctx.id, w: 0, h: 0, k: 1, lutsDir: "", anim: ctx.anim, ordre: (filtre) => filtre }) });
  } else efectesVideo.set(id, { id, ffmpeg: f, alfa: id === "croma" });
}
for (const p of PAQUETS) {
  for (const x of p.efectesVideo ?? []) efectesVideo.set(x.id, x);
  for (const x of p.efectesAudio ?? []) efectesAudio.set(x.id, x);
  for (const x of p.transicions ?? []) transicions.set(x.id, x);
  for (const x of p.clips ?? []) clips.push(x);
}
const resolTransicions = PAQUETS.flatMap((p) => p.resolTransicio ?? []);
const resolEfectes = PAQUETS.flatMap((p) => p.resolEfecteVideo ?? []);

/** Implementació ffmpeg d'un efecte de vídeo (id del catàleg o `bib:<id>`), o undefined. */
export function implEfecteVideo(ref: string): ImplEfecteVideoRender | undefined {
  const x = efectesVideo.get(ref);
  if (x) return x;
  for (const r of resolEfectes) {
    const y = r(ref);
    if (y) return y;
  }
  return undefined;
}

export function implEfecteAudio(ref: string): ImplEfecteAudioRender | undefined {
  return efectesAudio.get(ref);
}

/** Implementació d'una transició (registre → resolucions dinàmiques → base xfade). */
export function implTransicio(ref: string): ImplTransicioRender | undefined {
  const x = transicions.get(ref);
  if (x) return x;
  for (const r of resolTransicions) {
    const y = r(ref);
    if (y) return y;
  }
  if (esTransicioId(ref)) return { id: ref, cami: "xfade", filtre: TRANSICIONS_FFMPEG[ref].filtre };
  return undefined;
}

/** Implementació del registre que gestiona un clip (o undefined: el planificador el fa amb el codi base). */
export function implClip(c: Clip): ImplClipRender | undefined {
  for (const x of clips) if (x.reclama?.(c)) return x;
  return clips.find((x) => !x.reclama && x.tipus === c.tipus && (c.tipus !== "capa" || x.capa === c.capa));
}

/** L'efecte produeix alfa (la capa principal s'ha de compondre sobre el fons). */
export function efecteAmbAlfa(ref: string): boolean {
  return !!implEfecteVideo(ref)?.alfa;
}

/** Cobertura (per als tests i la UI): efectes del catàleg sense implementació al render. */
export function efectesSenseRender(): string[] {
  return Object.keys(EFECTES).filter((id) => {
    const def = defEfecte(id);
    if (!def || def.fase === "3") return false;
    return def.categoria === "audio" ? !implEfecteAudio(id) : !implEfecteVideo(id);
  });
}
