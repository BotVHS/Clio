/**
 * Accions d'edició del grup «audio» — paquet P4 (D1-D3, D5-D10 àudio).
 * Reducers purs (vegeu ./comuns.ts). Afegeix-hi funcions exportades; ./index.ts les reexporta.
 */

import { nouId } from "../base";
import { defEfecte, paramsAmbDefectes } from "../cataleg";
import { plataformaNormalitzacio } from "../cataleg/audio";
import type { BusAudio, ClipAudio, Edicio, EfecteAplicat, EfecteRef, Marcador, Pista, PistaAudio, ValorParam } from "../edicio";
import { trobaClip } from "../edicio";
import { fiClip } from "../temps";
import { planificaCompassos } from "../audio/compassos";
import { esRol, NOMS_ROL } from "../audio/mescla";
import { EXT_FOS_PRINCIPAL } from "../expansors/fosos-creuats";
import { clamp, muta, r3 } from "./comuns";

// ─── Pistes i busos (D6) ──────────────────────────────────────────────────────

/** Destí d'una cadena d'efectes o d'un canal del mesclador */
export type CanalAudio = { tipus: "pista"; id: string } | { tipus: "bus"; id: string } | { tipus: "clip"; id: string };

function pistaAudio(e: Edicio, id: string): PistaAudio | null {
  const p = e.pistes.find((x) => x.id === id);
  return p && p.tipus === "audio" ? p : null;
}

/** Bus desat; si és de rol i no existeix, el crea (neutre) */
function busMutable(e: Edicio, id: string): BusAudio | null {
  e.busos ??= [];
  let b = e.busos.find((x) => x.id === id);
  if (!b && esRol(id)) {
    b = { id, nom: NOMS_ROL[id], volum: 0, efectes: [] };
    e.busos.push(b);
  }
  return b ?? null;
}

/** Canvia camps d'una pista d'àudio (volum, pan, bus, silenci, solo, fos creuat) */
export function actualitzaPistaAudio(e0: Edicio, pistaId: string, canvi: Partial<Pick<PistaAudio, "volum" | "pan" | "busId" | "silenciada" | "solo" | "fosCreuat">>): Edicio {
  if (!pistaAudio(e0, pistaId)) return e0;
  return muta(e0, (e) => {
    const p = pistaAudio(e, pistaId)!;
    if (canvi.volum != null) p.volum = r3(clamp(canvi.volum, -60, 12));
    if (canvi.pan !== undefined) p.pan = canvi.pan == null || Math.abs(canvi.pan) < 0.005 ? undefined : r3(clamp(canvi.pan, -1, 1));
    if (canvi.busId !== undefined) p.busId = canvi.busId && canvi.busId !== p.rol ? canvi.busId : undefined;
    if (canvi.silenciada !== undefined) p.silenciada = canvi.silenciada || undefined;
    if (canvi.solo !== undefined) p.solo = canvi.solo || undefined;
    if (canvi.fosCreuat !== undefined) p.fosCreuat = canvi.fosCreuat && canvi.fosCreuat > 0 ? r3(clamp(canvi.fosCreuat, 0, 10)) : undefined;
  });
}

/** Canvia un bus (els de rol es creen en tocar-los) */
export function actualitzaBus(e0: Edicio, busId: string, canvi: Partial<Pick<BusAudio, "nom" | "volum" | "pan" | "silenciat" | "solo">>): Edicio {
  if (!esRol(busId) && !e0.busos?.some((b) => b.id === busId)) return e0;
  return muta(e0, (e) => {
    const b = busMutable(e, busId)!;
    if (canvi.nom != null) b.nom = canvi.nom.slice(0, 80) || b.nom;
    if (canvi.volum != null) b.volum = r3(clamp(canvi.volum, -60, 12));
    if (canvi.pan !== undefined) b.pan = canvi.pan == null || Math.abs(canvi.pan) < 0.005 ? undefined : r3(clamp(canvi.pan, -1, 1));
    if (canvi.silenciat !== undefined) b.silenciat = canvi.silenciat || undefined;
    if (canvi.solo !== undefined) b.solo = canvi.solo || undefined;
  });
}

/** Crea un bus propi (màxim 8 entre tots) */
export function creaBus(e0: Edicio, nom: string): { e: Edicio; id: string | null } {
  if ((e0.busos ?? []).filter((b) => !esRol(b.id)).length >= 5 || (e0.busos ?? []).length >= 8) return { e: e0, id: null };
  const id = nouId("bus");
  return { e: muta(e0, (e) => (e.busos ??= []).push({ id, nom: nom.slice(0, 80) || "Bus", volum: 0, efectes: [] })), id };
}

/** Elimina un bus propi (les pistes que hi anaven tornen al bus del seu rol) */
export function eliminaBus(e0: Edicio, busId: string): Edicio {
  if (esRol(busId) || !e0.busos?.some((b) => b.id === busId)) return e0;
  return muta(e0, (e) => {
    e.busos = (e.busos ?? []).filter((b) => b.id !== busId);
    for (const p of e.pistes) if (p.tipus === "audio" && p.busId === busId) p.busId = undefined;
  });
}

/** Panoràmica d'un clip de vídeo o d'àudio */
export function posaPanClip(e0: Edicio, clipId: string, pan: number): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || (f.clip.tipus !== "video" && f.clip.tipus !== "audio")) return e0;
  return muta(e0, (e) => {
    const c = trobaClip(e, clipId)!.clip;
    if (c.tipus !== "video" && c.tipus !== "audio") return;
    c.audio.pan = Math.abs(pan) < 0.005 ? undefined : r3(clamp(pan, -1, 1));
  });
}

// ─── Cadenes d'efectes (D2: clip, pista o bus) ────────────────────────────────

function efectesDe(e: Edicio, canal: CanalAudio, crea: boolean): EfecteAplicat[] | null {
  if (canal.tipus === "pista") {
    const p = pistaAudio(e, canal.id);
    if (!p) return null;
    if (crea) p.efectes ??= [];
    return p.efectes ?? [];
  }
  if (canal.tipus === "bus") {
    const b = crea ? busMutable(e, canal.id) : (e.busos?.find((x) => x.id === canal.id) ?? null);
    return b ? b.efectes : esRol(canal.id) ? [] : null;
  }
  const c = trobaClip(e, canal.id)?.clip;
  return c && (c.tipus === "video" || c.tipus === "audio") ? c.audio.efectes : null;
}

function canalExisteix(e: Edicio, canal: CanalAudio): boolean {
  if (canal.tipus === "pista") return !!pistaAudio(e, canal.id);
  if (canal.tipus === "bus") return esRol(canal.id) || !!e.busos?.some((b) => b.id === canal.id);
  const c = trobaClip(e, canal.id)?.clip;
  return !!c && (c.tipus === "video" || c.tipus === "audio");
}

/** Efectes d'àudio d'un canal (sense modificar l'edició) */
export function efectesCanal(e: Edicio, canal: CanalAudio): EfecteAplicat[] {
  if (canal.tipus === "bus") return e.busos?.find((x) => x.id === canal.id)?.efectes ?? [];
  return efectesDe(e, canal, false) ?? [];
}

export function afegeixEfecteAudio(e0: Edicio, canal: CanalAudio, efecte: string, params: Record<string, ValorParam> = {}): { e: Edicio; id: string | null } {
  const def = defEfecte(efecte);
  if (!def || def.categoria !== "audio" || !canalExisteix(e0, canal)) return { e: e0, id: null };
  const id = nouId("fx");
  const e = muta(e0, (e) => {
    const efs = efectesDe(e, canal, true);
    if (!efs || efs.length >= 20) return;
    efs.push({ id, efecte: efecte as EfecteRef, params: { ...paramsAmbDefectes(efecte, undefined), ...params }, actiu: true });
  });
  return { e, id };
}

export function actualitzaEfecteAudio(e0: Edicio, canal: CanalAudio, efId: string, canvi: { params?: Record<string, ValorParam>; actiu?: boolean }): Edicio {
  if (!efectesCanal(e0, canal).some((x) => x.id === efId)) return e0;
  return muta(e0, (e) => {
    const ef = efectesDe(e, canal, true)?.find((x) => x.id === efId);
    if (!ef) return;
    if (canvi.params) ef.params = { ...ef.params, ...canvi.params };
    if (canvi.actiu !== undefined) ef.actiu = canvi.actiu;
  });
}

export function eliminaEfecteAudio(e0: Edicio, canal: CanalAudio, efId: string): Edicio {
  if (!efectesCanal(e0, canal).some((x) => x.id === efId)) return e0;
  return muta(e0, (e) => {
    const efs = efectesDe(e, canal, true);
    if (!efs) return;
    const i = efs.findIndex((x) => x.id === efId);
    if (i >= 0) efs.splice(i, 1);
  });
}

// ─── Màster i normalització per plataforma (D9) ───────────────────────────────

export function aplicaPlataforma(e0: Edicio, plataformaId: string | null): Edicio {
  const pl = plataformaNormalitzacio(plataformaId);
  return muta(e0, (e) => {
    if (!pl) {
      e.audioMaster.plataforma = null;
      return;
    }
    e.audioMaster.normalitzar = true;
    e.audioMaster.lufs = pl.lufs;
    e.audioMaster.picMaxim = pl.picMaxim;
    e.audioMaster.plataforma = pl.id;
  });
}

/** Objectiu manual (treu el preset si no hi coincideix) */
export function posaObjectiuSonoritat(e0: Edicio, canvi: { lufs?: number; picMaxim?: number | null; normalitzar?: boolean; limitador?: boolean }): Edicio {
  return muta(e0, (e) => {
    const m = e.audioMaster;
    if (canvi.normalitzar !== undefined) m.normalitzar = canvi.normalitzar;
    if (canvi.limitador !== undefined) m.limitador = canvi.limitador;
    if (canvi.lufs != null) m.lufs = Math.round(clamp(canvi.lufs, -30, -8) * 10) / 10;
    if (canvi.picMaxim !== undefined) m.picMaxim = canvi.picMaxim == null ? undefined : Math.round(clamp(canvi.picMaxim, -9, 0) * 10) / 10;
    const pl = plataformaNormalitzacio(m.plataforma);
    if (pl && (pl.lufs !== m.lufs || pl.picMaxim !== (m.picMaxim ?? null))) m.plataforma = null;
  });
}

// ─── Fosos creuats (D7) ───────────────────────────────────────────────────────

/** Fos creuat automàtic als talls d'una pista (d'àudio, o la principal) */
export function posaFosCreuat(e0: Edicio, pistaId: string, segons: number): Edicio {
  const p = e0.pistes.find((x) => x.id === pistaId);
  if (!p) return e0;
  if (p.tipus === "audio") return actualitzaPistaAudio(e0, pistaId, { fosCreuat: segons });
  if (p.tipus !== "video" || !p.principal) return e0;
  return muta(e0, (e) => {
    const q = e.pistes.find((x) => x.id === pistaId)!;
    const ext = { ...(q.ext ?? {}) };
    if (segons > 0) ext[EXT_FOS_PRINCIPAL] = r3(clamp(segons, 0, 2));
    else delete ext[EXT_FOS_PRINCIPAL];
    q.ext = Object.keys(ext).length ? ext : undefined;
  });
}

export function fosCreuatDe(p: Pista): number {
  if (p.tipus === "audio") return p.fosCreuat ?? 0;
  return Number(p.ext?.[EXT_FOS_PRINCIPAL] ?? 0) || 0;
}

// ─── Ritme (D5) ───────────────────────────────────────────────────────────────

export const COLOR_RITME = "#7FA597";
const MAX_MARCADORS = 2000;

/**
 * Substitueix els marcadors de ritme pels beats (temps de la línia de temps).
 * `compassos`: índexs (dins de `beats`) que són primer temps de compàs.
 */
export function posaMarcadorsRitme(e0: Edicio, beats: number[], opcions: { primersTemps?: number[]; nomesCompassos?: boolean; de?: number; a?: number } = {}): Edicio {
  const de = opcions.de ?? 0;
  const a = opcions.a ?? Infinity;
  const primers = new Set((opcions.primersTemps ?? []).map((t) => r3(t)));
  const llista = (opcions.nomesCompassos && primers.size ? Array.from(primers) : beats.map(r3)).filter((t) => t >= de && t <= a).sort((x, y) => x - y);
  return muta(e0, (e) => {
    const altres = e.marcadors.filter((m) => m.tipus !== "ritme");
    const lliures = Math.max(0, MAX_MARCADORS - altres.length);
    let compas = 0;
    const nous: Marcador[] = llista.slice(0, lliures).map((t) => {
      const esPrimer = primers.has(t);
      if (esPrimer) compas++;
      return { id: nouId("m"), t: Math.max(0, t), nom: esPrimer ? String(compas) : "", color: COLOR_RITME, tipus: "ritme" };
    });
    e.marcadors = [...altres, ...nous];
  });
}

export function treuMarcadorsRitme(e0: Edicio): Edicio {
  if (!e0.marcadors.some((m) => m.tipus === "ritme")) return e0;
  return muta(e0, (e) => {
    e.marcadors = e.marcadors.filter((m) => m.tipus !== "ritme");
  });
}

/** Desa el tempo d'un clip d'àudio (`primerTemps` en temps del recurs) */
export function posaTempoClip(e0: Edicio, clipId: string, tempo: ClipAudio["tempo"]): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "audio") return e0;
  return muta(e0, (e) => {
    const c = trobaClip(e, clipId)!.clip as ClipAudio;
    c.tempo = tempo ? { bpm: Math.round(clamp(tempo.bpm, 20, 300) * 100) / 100, compas: Math.round(clamp(tempo.compas, 1, 16)), primerTemps: r3(Math.max(0, tempo.primerTemps)) } : null;
  });
}

// ─── Música per compassos (D8) ────────────────────────────────────────────────

/** Final del vídeo (pistes de vídeo i gràfics), sense comptar l'àudio */
export function fiVideo(e: Edicio): number {
  let fi = 0;
  for (const p of e.pistes) if (p.tipus !== "audio") for (const c of p.clips) fi = Math.max(fi, fiClip(c));
  return fi;
}

/**
 * Talla o repeteix compassos sencers del clip de música perquè acabi amb el
 * vídeo (o duri `objectiu` s). Necessita `ClipAudio.tempo` (D5). Els trams
 * queden contigus a la mateixa pista amb fos creuat (D7) de `fos` segons.
 */
export function ajustaMusicaACompassos(e0: Edicio, clipId: string, opcions: { objectiu?: number; duradaRecurs: number; fos?: number }): { e: Edicio; error: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "audio" || f.pista.tipus !== "audio") return { e: e0, error: "Selecciona un clip d'àudio" };
  const c = f.clip;
  if (!c.tempo) return { e: e0, error: "Primer cal detectar el ritme de la música" };
  if (Math.abs((c.velocitat || 1) - 1) > 1e-6 || c.revers || c.rampa?.length) return { e: e0, error: "La música ha d'anar a velocitat normal" };
  const objectiu = opcions.objectiu ?? fiVideo(e0) - c.inici;
  if (!(objectiu > 0.5)) return { e: e0, error: "No hi ha vídeo després de l'inici de la música" };
  const pla = planificaCompassos({ entrada: c.entrada, fiRecurs: opcions.duradaRecurs, bpm: c.tempo.bpm, compas: c.tempo.compas, primerTemps: c.tempo.primerTemps, objectiu });
  if (!pla) return { e: e0, error: "La música és massa curta per tallar-la per compassos" };
  const fos = opcions.fos ?? Math.min(0.5, pla.compasS / 4);
  const e = muta(e0, (e) => {
    const p = e.pistes.find((x) => x.id === f.pista.id) as PistaAudio;
    const i = p.clips.findIndex((x) => x.id === clipId);
    const orig = p.clips[i];
    const fosaSortida = orig.audio.fosaSortida;
    const nous: ClipAudio[] = pla.trams.map((tr, k) => ({
      ...orig,
      id: k === 0 ? orig.id : nouId("c"),
      inici: r3(orig.inici + tr.inici),
      entrada: tr.entrada,
      sortida: tr.sortida,
      keyframes: k === 0 ? orig.keyframes : undefined,
      audio: { ...orig.audio, efectes: orig.audio.efectes.map((x) => ({ ...x, id: k === 0 ? x.id : nouId("fx") })), fosaEntrada: k === 0 ? orig.audio.fosaEntrada : 0, fosaSortida: k === pla.trams.length - 1 ? Math.max(fosaSortida, pla.retallat ? Math.min(2, pla.compasS) : 0) : 0 },
      preses: undefined,
    }));
    // Treu els clips posteriors de la mateixa pista que quedarien trepitjats
    const fi = r3(orig.inici + pla.durada);
    p.clips = [...p.clips.slice(0, i), ...nous, ...p.clips.slice(i + 1).filter((x) => x.inici >= fi - 1e-3)];
    if (pla.trams.length > 1 && !(p.fosCreuat && p.fosCreuat > 0)) p.fosCreuat = r3(fos);
  });
  return { e, error: null };
}

// ─── Preses de la veu en off (D10) ────────────────────────────────────────────

export type Presa = NonNullable<ClipAudio["preses"]>[number];

/** Afegeix una presa al clip (la vigent és la del clip; `tria` la fa vigent) */
export function afegeixPresa(e0: Edicio, clipId: string, presa: Omit<Presa, "id">, tria = true): { e: Edicio; id: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "audio") return { e: e0, id: null };
  const id = nouId("pr");
  const e = muta(e0, (e) => {
    const c = trobaClip(e, clipId)!.clip as ClipAudio;
    const preses = c.preses ?? [];
    // La vigent també és una presa (perquè es pugui recuperar)
    if (c.recursId && !preses.some((x) => x.recursId === c.recursId && x.entrada === c.entrada && x.sortida === c.sortida)) preses.push({ id: nouId("pr"), recursId: c.recursId, entrada: c.entrada, sortida: c.sortida, nom: c.nom ?? `Presa ${preses.length + 1}` });
    preses.push({ id, ...presa });
    c.preses = preses.slice(-30);
    if (tria) {
      c.recursId = presa.recursId;
      c.entrada = presa.entrada;
      c.sortida = presa.sortida;
      c.nom = presa.nom;
    }
  });
  return { e, id };
}

/** Fa vigent una presa (manté l'inici del clip a la línia de temps) */
export function triaPresa(e0: Edicio, clipId: string, presaId: string): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "audio" || !f.clip.preses?.some((x) => x.id === presaId)) return e0;
  return muta(e0, (e) => {
    const c = trobaClip(e, clipId)!.clip as ClipAudio;
    const p = c.preses!.find((x) => x.id === presaId)!;
    c.recursId = p.recursId;
    c.entrada = p.entrada;
    c.sortida = p.sortida;
    c.nom = p.nom;
  });
}

export function eliminaPresa(e0: Edicio, clipId: string, presaId: string): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "audio" || !f.clip.preses?.some((x) => x.id === presaId)) return e0;
  return muta(e0, (e) => {
    const c = trobaClip(e, clipId)!.clip as ClipAudio;
    const p = c.preses!.find((x) => x.id === presaId)!;
    if (p.recursId === c.recursId && p.entrada === c.entrada && p.sortida === c.sortida) return;
    c.preses = c.preses!.filter((x) => x.id !== presaId);
    if (!c.preses.length) c.preses = undefined;
  });
}

/** Substitueix un recurs (provisional → pujat) a les preses */
export function substitueixRecursPreses(e0: Edicio, de: string, a: string): Edicio {
  let hi = false;
  for (const p of e0.pistes) for (const c of p.clips) if (c.tipus === "audio" && c.preses?.some((x) => x.recursId === de)) hi = true;
  if (!hi) return e0;
  return muta(e0, (e) => {
    for (const p of e.pistes) for (const c of p.clips) if (c.tipus === "audio" && c.preses) for (const x of c.preses) if (x.recursId === de) x.recursId = a;
  });
}

/** Durada útil d'una presa (s) */
export const duradaPresa = (p: Presa) => r3(Math.max(0, p.sortida - p.entrada));
