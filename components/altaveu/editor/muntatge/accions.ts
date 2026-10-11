"use client";

/**
 * Operacions de muntatge del paquet P3 per a l'editor (ordres, menú del clip i
 * panells): apliquen els reducers purs (lib/altaveu/accions/{muntatge,
 * sequencies}.ts) a l'historial i mantenen la selecció i els avisos.
 */

import type { RecursPerClip } from "@/lib/altaveu/accions-edicio";
import {
  agrupaClips,
  desagrupaClips,
  desenllacaClips,
  editaTresPunts,
  enllacaClips,
  reemplacaClip,
  separaAudio,
  slideClipMuntatge,
  tallJL,
} from "@/lib/altaveu/accions/muntatge";
import { desniar, niaSeleccio } from "@/lib/altaveu/accions/sequencies";
import { esClipAmbTram, trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { clipActiu, tRecursDe } from "@/lib/altaveu/temps";
import type { EditorCtxValue } from "../EditorContext";
import { estatMuntatge, posaEstatMuntatge } from "./estat";

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function seleccionat(c: EditorCtxValue): Clip | null {
  const id = c.seleccio[0];
  return id ? trobaClip(c.e, id)?.clip ?? null : null;
}

/** Recurs (RecursPerClip) d'un id del projecte */
export function recursPerClip(c: EditorCtxValue, id: string | null | undefined): RecursPerClip | null {
  if (!id) return null;
  const r = c.recursos.get(id);
  if (!r || (r.tipus !== "VIDEO" && r.tipus !== "AUDIO" && r.tipus !== "IMATGE")) return null;
  return { id: r.id, tipus: r.tipus, durada: r.durada, origenInici: r.origenInici, origenFi: r.origenFi, fitxerOffset: r.fitxerOffset, nom: r.nom };
}

// ─── C3: marques i edicions de 3/4 punts ──────────────────────────────────────

/** Marca In/Out de la FONT: el recurs i el temps del recurs al capçal del clip seleccionat (o de qualsevol actiu) */
export function marcaFont(c: EditorCtxValue, quin: "in" | "out"): void {
  const t = c.rep.t;
  const sel = seleccionat(c);
  const cand = sel && esClipAmbTram(sel) && sel.recursId ? sel : (c.e.pistes.flatMap((p) => p.clips as Clip[]).find((x) => esClipAmbTram(x) && !!x.recursId && clipActiu(x, t)) ?? null);
  if (!cand || !esClipAmbTram(cand) || !cand.recursId) {
    c.avisa("Selecciona un clip de vídeo o d'àudio per marcar la font");
    return;
  }
  const tr = r3(tRecursDe(cand, Math.min(Math.max(t, cand.inici), cand.inici + 1e6)));
  const f = estatMuntatge().font;
  const mateix = f.recursId === cand.recursId;
  posaEstatMuntatge({ font: { recursId: cand.recursId, in: quin === "in" ? tr : mateix ? f.in : null, out: quin === "out" ? tr : mateix ? f.out : null } });
  c.avisa(`${quin === "in" ? "In" : "Out"} de font marcat`);
}

export function marcaSeq(c: EditorCtxValue, quin: "in" | "out"): void {
  const t = r3(c.rep.t);
  posaEstatMuntatge((e) => ({ seq: { ...e.seq, [quin]: t } }));
  c.avisa(`${quin === "in" ? "In" : "Out"} de seqüència marcat`);
}

export function netejaMarques(): void {
  posaEstatMuntatge({ seq: { in: null, out: null }, font: { ...estatMuntatge().font, in: null, out: null } });
}

/** Insert (,) o overwrite (.) amb les marques (3 o 4 punts; sense marques de seqüència, al capçal) */
export function editaAmbMarques(c: EditorCtxValue, mode: "insert" | "overwrite"): void {
  const m = estatMuntatge();
  const recurs = recursPerClip(c, m.font.recursId);
  if (!recurs) {
    c.avisa("Marca primer la font (Maj+I / Maj+O) o tria un recurs al panell Muntatge");
    return;
  }
  const sel = seleccionat(c);
  const pista = sel ? c.e.pistes.find((p) => (p.clips as Clip[]).some((x) => x.id === sel.id)) ?? null : null;
  const compatible = pista && (recurs.tipus === "AUDIO" ? pista.tipus === "audio" : pista.tipus === "video");
  let nou: string | null = null;
  let error: string | undefined;
  c.ed.canvia(mode === "insert" ? "Insereix" : "Sobreescriu", (x) => {
    const r = editaTresPunts(x, recurs, { font: m.font.recursId ? { recursId: m.font.recursId, in: m.font.in, out: m.font.out } : null, seq: m.seq }, { mode, pistaId: compatible ? pista!.id : null, capcal: c.rep.t, limits: c.limits, ajust4: m.ajust4 });
    nou = r.clipId;
    error = r.error;
    return r.e;
  });
  c.ed.tancaGrup();
  if (error) c.avisa(error, "error");
  else if (nou) {
    c.selecciona([nou]);
    posaEstatMuntatge({ seq: { in: null, out: null } });
  }
}

/** Reemplaça el clip seleccionat amb la font marcada (conserva durada i efectes) */
export function reemplacaSeleccionat(c: EditorCtxValue, recursId?: string | null): void {
  const sel = seleccionat(c);
  const m = estatMuntatge();
  const rid = recursId ?? m.font.recursId;
  const r = recursPerClip(c, rid);
  if (!sel || !r) {
    c.avisa(!sel ? "Selecciona el clip que vols reemplaçar" : "Tria la font del reemplaçament");
    return;
  }
  let motiu: string | null = null;
  c.ed.canvia("Reemplaça el clip", (x) => {
    const res = reemplacaClip(x, sel.id, { recursId: r.id, tipus: r.tipus, entrada: rid === m.font.recursId ? m.font.in : null }, { limits: c.limits });
    motiu = res.motiu;
    return res.e;
  });
  if (motiu) c.avisa(motiu, "error");
}

export function slideSeleccionat(c: EditorCtxValue, delta: number): void {
  const sel = seleccionat(c);
  if (!sel) return;
  c.ed.canvia("Slide", (x) => slideClipMuntatge(x, sel.id, delta, { limits: c.limits }), `slide:${sel.id}`);
}

// ─── C4: niar ─────────────────────────────────────────────────────────────────

export function niaSeleccionats(c: EditorCtxValue): void {
  if (!c.seleccio.length) {
    c.avisa("Selecciona els clips que vols niar");
    return;
  }
  let nou: string | null = null;
  c.ed.canvia("Nia en una seqüència", (x) => {
    const r = niaSeleccio(x, c.seleccio);
    nou = r.clipId;
    return r.e;
  });
  if (nou) c.selecciona([nou]);
  else c.avisa("No s'ha pogut niar la selecció (pistes bloquejades o massa seqüències)", "error");
}

export function desniaSeleccionat(c: EditorCtxValue): void {
  const sel = seleccionat(c);
  if (!sel || sel.tipus !== "sequencia") return;
  let nous: string[] = [];
  c.ed.canvia("Desnia", (x) => {
    const r = desniar(x, sel.id);
    nous = r.nous;
    return r.e;
  });
  if (nous.length) c.selecciona(nous);
  else c.avisa("Només es poden desniar clips niats sense canvis de velocitat", "error");
}

export function obreSequencia(c: EditorCtxValue, id: string): void {
  c.selecciona([]);
  c.setSequenciaActiva(id);
}

// ─── C8: enllaços i talls J/L ─────────────────────────────────────────────────

export function enllacaSeleccionats(c: EditorCtxValue): void {
  if (c.seleccio.length < 2) return c.avisa("Selecciona com a mínim dos clips");
  c.ed.canvia("Enllaça", (x) => enllacaClips(x, c.seleccio));
}

export function desenllacaSeleccionats(c: EditorCtxValue): void {
  c.ed.canvia("Desenllaça", (x) => desenllacaClips(x, c.seleccio));
}

export function separaAudioSeleccionat(c: EditorCtxValue): void {
  const sel = seleccionat(c);
  if (!sel || sel.tipus !== "video") return;
  let id: string | null = null;
  c.ed.canvia("Separa l'àudio", (x) => {
    const r = separaAudio(x, sel.id);
    id = r.audioId;
    return r.e;
  });
  if (!id) c.avisa("Aquest clip no té àudio per separar");
}

/** J (l'àudio entra abans) o L (l'àudio continua després) del clip seleccionat */
export function tallJLSeleccionat(c: EditorCtxValue, tipus: "J" | "L", segons = 0.5): void {
  const sel = seleccionat(c);
  if (!sel || sel.tipus !== "video") return c.avisa("Selecciona un clip de vídeo");
  const fes = (x: typeof c.e) => tallJL(x, sel.id, tipus === "J" ? "inici" : "fi", segons, { limits: c.limits });
  if (fes(c.e) === c.e) return c.avisa(`No hi ha prou material per fer el tall ${tipus}`);
  c.ed.canvia(tipus === "J" ? "Tall J" : "Tall L", fes, `jl:${sel.id}:${tipus}`);
}

// ─── C9: grups ────────────────────────────────────────────────────────────────

export function agrupaSeleccionats(c: EditorCtxValue): void {
  if (c.seleccio.length < 2) return c.avisa("Selecciona com a mínim dos clips");
  c.ed.canvia("Agrupa", (x) => agrupaClips(x, c.seleccio).e);
}

export function desagrupaSeleccionats(c: EditorCtxValue): void {
  c.ed.canvia("Desagrupa", (x) => desagrupaClips(x, c.seleccio));
}
