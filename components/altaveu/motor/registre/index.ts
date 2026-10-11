/**
 * Altaveu v3 — REGISTRES DEL MOTOR DE PREVISUALITZACIÓ (vegeu ./tipus.ts).
 * Resolució: paquets (./paquets/p1…p7) → implementacions base v2
 * (shaders/efectes.ts, shaders/transicions.ts, MotorAudio.ts: EFECTES_WEBAUDIO).
 * Aquest fitxer NO s'edita per afegir implementacions.
 */

import { esTransicioId } from "@/lib/altaveu/cataleg";
import { EFECTES_WEBAUDIO } from "../audio-base";
import { EFECTES_GLSL } from "../shaders/efectes";
import { TRANSICIONS_GLSL } from "../shaders/transicions";
import { PAQUET_MOTOR_P1 } from "./paquets/p1";
import { PAQUET_MOTOR_P2 } from "./paquets/p2";
import { PAQUET_MOTOR_P3 } from "./paquets/p3";
import { PAQUET_MOTOR_P4 } from "./paquets/p4";
import { PAQUET_MOTOR_P5 } from "./paquets/p5";
import { PAQUET_MOTOR_P6 } from "./paquets/p6";
import { PAQUET_MOTOR_P7 } from "./paquets/p7";
import type { CapaPreviewReg, EfecteGlslReg, NodeAudioReg, PaquetMotor, TransicioGlslReg } from "./tipus";

export type { CapaPreviewReg, EfecteGlslReg, NodeAudioReg, PaquetMotor, TransicioGlslReg } from "./tipus";

const PAQUETS: PaquetMotor[] = [PAQUET_MOTOR_P1, PAQUET_MOTOR_P2, PAQUET_MOTOR_P3, PAQUET_MOTOR_P4, PAQUET_MOTOR_P5, PAQUET_MOTOR_P6, PAQUET_MOTOR_P7];

const efectes = new Map<string, EfecteGlslReg>();
const transicions = new Map<string, TransicioGlslReg>();
const audio = new Map<string, NodeAudioReg>();
const capes = new Map<string, CapaPreviewReg>();

for (const [id, x] of Object.entries(EFECTES_GLSL)) if (x) efectes.set(id, { id, ...x });
for (const [id, x] of Object.entries(TRANSICIONS_GLSL)) if (x) transicions.set(id, { id, glsl: x.glsl, convencio: "altaveu" });
for (const [id, f] of Object.entries(EFECTES_WEBAUDIO)) if (f) audio.set(id, { id, crea: f });
for (const p of PAQUETS) {
  for (const x of p.efectes ?? []) efectes.set(x.id, x);
  for (const x of p.transicions ?? []) transicions.set(x.id, x);
  for (const x of p.audio ?? []) audio.set(x.id, x);
  for (const x of p.capes ?? []) capes.set(x.capa, x);
}
const resolTransicions = PAQUETS.flatMap((p) => p.resolTransicio ?? []);
const resolEfectes = PAQUETS.flatMap((p) => p.resolEfecte ?? []);

export function efecteGlsl(ref: string): EfecteGlslReg | undefined {
  const x = efectes.get(ref);
  if (x) return x;
  for (const r of resolEfectes) {
    const y = r(ref);
    if (y) {
      efectes.set(ref, y);
      return y;
    }
  }
  return undefined;
}

/** Shader d'una transició; sense implementació, el fos (la UI ja n'avisa per `fase`). */
export function transicioGlsl(ref: string): TransicioGlslReg {
  const x = transicions.get(ref);
  if (x) return x;
  for (const r of resolTransicions) {
    const y = r(ref);
    if (y) {
      transicions.set(ref, y);
      return y;
    }
  }
  return transicions.get("fos")!;
}

export function teTransicioGlsl(ref: string): boolean {
  return transicions.has(ref) || resolTransicions.some((r) => !!r(ref)) || (esTransicioId(ref) && !!TRANSICIONS_GLSL[ref]);
}

export function nodeAudio(ref: string): NodeAudioReg | undefined {
  return audio.get(ref);
}

export function capaPreview(capa: string): CapaPreviewReg | undefined {
  return capes.get(capa);
}
