/**
 * Accions de SEQÜÈNCIES (C4 niades, C10 diverses línies de temps, C11
 * multicàmera): les primitives del contracte v3. Propietari: P3 (C4, C10);
 * P1 hi afegeix la creació de multicàmeres a ./text.ts o un fitxer propi.
 */

import { nouId, type FormatClip } from "../base";
import {
  LIMITS_EDICIO_V3,
  SEQUENCIA_PRINCIPAL,
  audioDeClipDefecte,
  desaVistaSequencia,
  duckingDefecte,
  esClipAmbTram,
  normalitzaDesDe,
  pistaPrincipal,
  subtitolsV2DePlantilla,
  transformDefecte,
  trobaClip,
  trobaSequencia,
  type Clip,
  type ClipSequencia,
  type ClipVisual,
  type Edicio,
  type Pista,
  type PistaVideo,
  type Sequencia,
} from "../edicio";
import { fiClip } from "../temps";
import { clona, muta, r3 } from "./comuns";

/** Crea una seqüència buida (amb una pista principal) i en retorna l'id */
export function creaSequencia(e0: Edicio, opcions: { nom?: string; tipus?: Sequencia["tipus"]; format?: FormatClip } = {}): { e: Edicio; id: string } {
  const id = nouId("q");
  const format = opcions.format ?? e0.formatPrincipal;
  const pistes: Pista[] = [{ id: nouId("p"), nom: "Principal", tipus: "video", principal: true, clips: [] }];
  const e = muta(e0, (e) => {
    const n = (e.sequencies?.length ?? 0) + 2;
    (e.sequencies ??= []).push({
      id,
      nom: opcions.nom ?? `Seqüència ${n}`,
      tipus: opcions.tipus ?? "linia",
      pistes,
      transicions: [],
      subtitols: { ...subtitolsV2DePlantilla(e.subtitols.plantilla, format), activat: false },
      ducking: duckingDefecte(),
      marcadors: [],
      ...(opcions.format && opcions.format !== e.formatPrincipal ? { formatPrincipal: opcions.format } : {}),
    });
  });
  return { e, id };
}

export function renomenaSequencia(e0: Edicio, id: string, nom: string): Edicio {
  if (id === SEQUENCIA_PRINCIPAL) return muta(e0, (e) => (e.nomPrincipal = nom));
  if (!trobaSequencia(e0, id)) return e0;
  return muta(e0, (e) => {
    const q = e.sequencies!.find((x) => x.id === id)!;
    q.nom = nom;
  });
}

/** Duplica una seqüència (ids de clips i pistes nous) */
export function duplicaSequencia(e0: Edicio, id: string): { e: Edicio; id: string | null } {
  const q = trobaSequencia(e0, id);
  if (!q) return { e: e0, id: null };
  const nou = clona(q);
  nou.id = nouId("q");
  nou.nom = `${q.nom} (còpia)`;
  const mapa = new Map<string, string>();
  for (const p of nou.pistes) {
    p.id = nouId("p");
    for (const c of p.clips) {
      const n = nouId("c");
      mapa.set(c.id, n);
      c.id = n;
    }
  }
  nou.transicions = nou.transicions.map((t) => ({ ...t, id: nouId("t"), clipA: mapa.get(t.clipA) ?? t.clipA, clipB: mapa.get(t.clipB) ?? t.clipB }));
  if (nou.subtitols) nou.subtitols.linies = nou.subtitols.linies.map((l) => ({ ...l, id: nouId("s"), clipId: l.clipId ? mapa.get(l.clipId) ?? null : null }));
  return { e: muta(e0, (e) => (e.sequencies ??= []).push(nou)), id: nou.id };
}

/** Elimina una seqüència si cap clip no hi fa referència */
export function eliminaSequencia(e0: Edicio, id: string): Edicio {
  if (!trobaSequencia(e0, id)) return e0;
  const usada = [...e0.pistes, ...(e0.sequencies ?? []).flatMap((q) => q.pistes)].some((p) => (p.clips as Array<{ tipus: string; sequenciaId?: string }>).some((c) => (c.tipus === "sequencia" || c.tipus === "multicam") && c.sequenciaId === id));
  if (usada) return e0;
  return muta(e0, (e) => {
    e.sequencies = (e.sequencies ?? []).filter((q) => q.id !== id);
  });
}

// ═══ v3 (C4) · Niar i desniar ══════════════════════════════════════════════════

const EPS_NIA = 1e-4;

function clipsPista(p: Pista): Clip[] {
  return p.clips as Clip[];
}

/**
 * Nia la selecció en una seqüència nova (compound clip, C4). Els clips (de
 * qualsevol pista) passen a la seqüència niada conservant els ids, les pistes
 * relatives i els temps (desplaçats a 0); al seu lloc hi queda un
 * ClipSequencia. Si hi ha clips de la principal, el tram contigu entre el
 * primer i l'últim seleccionats és el que es nia i el clip niat hi queda a la
 * principal; si no, va a una pista de vídeo lliure.
 */
export function niaSeleccio(e0: Edicio, ids: string[], nom?: string): { e: Edicio; sequenciaId: string | null; clipId: string | null } {
  const res = { e: e0, sequenciaId: null as string | null, clipId: null as string | null };
  if ((e0.sequencies?.length ?? 0) >= LIMITS_EDICIO_V3.sequencies) return res;
  const pp = pistaPrincipal(e0);
  if (!pp) return res;
  // Tram contigu de la principal
  const idxsP = pp.clips.map((c, i) => (ids.includes(c.id) ? i : -1)).filter((i) => i >= 0);
  const triats = new Set(ids.filter((id) => trobaClip(e0, id)));
  if (idxsP.length) for (let i = idxsP[0]; i <= idxsP[idxsP.length - 1]; i++) triats.add(pp.clips[i].id);
  if (!triats.size) return res;
  const llista = Array.from(triats).map((id) => trobaClip(e0, id)!);
  if (llista.some((f) => f.pista.bloquejada)) return res;
  const t0 = Math.min(...llista.map((f) => f.clip.inici));
  const t1 = Math.max(...llista.map((f) => fiClip(f.clip)));
  if (t1 - t0 < 0.05) return res;
  const seqId = nouId("q");
  const clipId = nouId("c");
  const e = clona(e0);
  const principalE = pistaPrincipal(e)!;
  // Pistes de la seqüència niada (mateix ordre i tipus)
  const pistesQ: Pista[] = [];
  for (const p of e.pistes) {
    const mouen = clipsPista(p).filter((c) => triats.has(c.id));
    const esP = p === principalE;
    if (!mouen.length && !esP) continue;
    const q = { ...clona({ ...p, clips: [] as Clip[] }), id: nouId("p") } as Pista;
    if (q.tipus === "video") q.principal = esP;
    (q as { clips: Clip[] }).clips = mouen.map((c) => ({ ...c, inici: r3(c.inici - t0) }));
    delete q.bloquejada;
    pistesQ.push(q);
    (p as { clips: Clip[] }).clips = clipsPista(p).filter((c) => !triats.has(c.id));
  }
  const transQ = e.transicions.filter((t) => triats.has(t.clipA) && triats.has(t.clipB));
  const sub = e.subtitols.linies.filter((l) => l.clipId && triats.has(l.clipId));
  const seq: Sequencia = {
    id: seqId,
    nom: nom ?? `Niada ${(e.sequencies?.length ?? 0) + 1}`,
    tipus: "niada",
    pistes: pistesQ,
    transicions: transQ,
    ...(sub.length ? { subtitols: { ...clona(e.subtitols), linies: sub } } : {}),
  };
  e.subtitols.linies = e.subtitols.linies.filter((l) => !l.clipId || !triats.has(l.clipId));
  const primerP = idxsP.length ? pp.clips[idxsP[0]] : null;
  const ultimP = idxsP.length ? pp.clips[idxsP[idxsP.length - 1]] : null;
  e.transicions = e.transicions
    .filter((t) => !(triats.has(t.clipA) && triats.has(t.clipB)))
    .map((t) => ({ ...t, clipA: t.clipA === ultimP?.id ? clipId : t.clipA, clipB: t.clipB === primerP?.id ? clipId : t.clipB }))
    .filter((t) => !triats.has(t.clipA) && !triats.has(t.clipB));
  const niat: ClipSequencia = {
    id: clipId,
    tipus: "sequencia",
    sequenciaId: seqId,
    inici: r3(t0),
    recursId: null,
    entrada: 0,
    sortida: r3(t1 - t0),
    velocitat: 1,
    transform: transformDefecte(),
    efectes: [],
    mascares: [],
    audio: audioDeClipDefecte("veu"),
    nom: seq.nom,
  };
  (e.sequencies ??= []).push(seq);
  if (primerP) {
    // A la principal, al lloc del primer clip niat
    const idx = idxsP[0];
    principalE.clips.splice(Math.min(idx, principalE.clips.length), 0, niat);
  } else {
    // Pista de vídeo lliure on hi càpiga (o una de nova a sobre de la principal)
    const lliure = e.pistes.find((p): p is PistaVideo => p.tipus === "video" && !p.principal && !p.bloquejada && !p.clips.some((c) => c.inici < t1 - EPS_NIA && fiClip(c) > t0 + EPS_NIA));
    if (lliure) lliure.clips.push({ ...niat, ajust: "contenir" });
    else e.pistes.splice(e.pistes.indexOf(principalE) + 1, 0, { id: nouId("p"), nom: "Niades", tipus: "video", principal: false, clips: [{ ...niat, ajust: "contenir" }] });
  }
  // Grups d'usuari: els que quedaven partits es desfan
  if (e.grups) e.grups = e.grups.map((g) => ({ ...g, clipIds: g.clipIds.filter((c) => !triats.has(c)) })).filter((g) => g.clipIds.length > 1);
  return { e: normalitzaDesDe(e0, e), sequenciaId: seqId, clipId };
}

/** Retalla una còpia d'un clip a l'interval [a, b] de la línia de temps (velocitat constant). */
function retallaCopia(c: Clip, a: number, b: number): Clip | null {
  const ini = Math.max(a, c.inici);
  const fi = Math.min(b, fiClip(c));
  if (fi - ini < 0.05) return null;
  const x = clona(c);
  const dIni = ini - c.inici;
  if (esClipAmbTram(x)) {
    if (x.rampa || x.revers) {
      if (dIni > EPS_NIA || fi < fiClip(c) - EPS_NIA) return null;
    } else {
      const v = x.velocitat || 1;
      x.entrada = r3(x.entrada + dIni * v);
      x.sortida = r3(x.entrada + (fi - ini) * v);
    }
  } else x.durada = r3(fi - ini);
  if (x.keyframes && dIni > 0) for (const l of Object.values(x.keyframes)) for (const k of l) k.t = r3(k.t - dIni);
  x.inici = ini;
  return x;
}

/**
 * Desnia un ClipSequencia (C4): el substitueix pel contingut del seu tram
 * [entrada, sortida] amb ids nous (la seqüència es conserva per si s'usa a
 * més llocs). Només per a clips niats sense velocitat, rampa ni revers.
 */
export function desniar(e0: Edicio, clipId: string): { e: Edicio; nous: string[] } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "sequencia" || f.pista.bloquejada) return { e: e0, nous: [] };
  const c = f.clip;
  if ((c.velocitat || 1) !== 1 || c.rampa || c.revers) return { e: e0, nous: [] };
  const q = trobaSequencia(e0, c.sequenciaId);
  if (!q) return { e: e0, nous: [] };
  const desp = c.inici - c.entrada;
  const e = clona(e0);
  const nous: string[] = [];
  const mapa = new Map<string, string>();
  const principalE = pistaPrincipal(e)!;
  const esP = f.pista.tipus === "video" && f.pista.principal;
  const idxNiat = principalE.clips.findIndex((x) => x.id === clipId);
  for (const pq of q.pistes) {
    const copies: Clip[] = [];
    for (const k of clipsPista(pq)) {
      const r = retallaCopia(k, c.entrada, c.sortida);
      if (!r) continue;
      const nouIdClip = nouId("c");
      mapa.set(k.id, nouIdClip);
      r.id = nouIdClip;
      r.inici = r3(r.inici + desp);
      r.grupId = null;
      delete r.agrupacioId;
      nous.push(nouIdClip);
      copies.push(r);
    }
    if (!copies.length) continue;
    if (pq.tipus === "video" && pq.principal && esP) {
      principalE.clips.splice(idxNiat + 1, 0, ...(copies as ClipVisual[]));
      continue;
    }
    // Pista del mateix tipus on hi càpiguen (o una de nova)
    const ini = Math.min(...copies.map((x) => x.inici));
    const fi = Math.max(...copies.map((x) => fiClip(x)));
    let desti = e.pistes.find((p) => p.tipus === pq.tipus && !(p.tipus === "video" && p.principal) && !p.bloquejada && !clipsPista(p).some((x) => x.inici < fi - EPS_NIA && fiClip(x) > ini + EPS_NIA));
    if (!desti) {
      desti = { ...clona({ ...pq, clips: [] as Clip[] }), id: nouId("p") } as Pista;
      if (desti.tipus === "video") desti.principal = false;
      const pos = desti.tipus === "audio" ? e.pistes.length : e.pistes.indexOf(f.pista) + 1;
      e.pistes.splice(pos, 0, desti);
    }
    if (pq.tipus === "video" && pq.principal) for (const x of copies) if (x.tipus === "video" || x.tipus === "imatge" || x.tipus === "sequencia") (x as { ajust?: string }).ajust ??= "contenir";
    (desti as { clips: Clip[] }).clips = [...clipsPista(desti), ...copies];
  }
  // Treu el clip niat
  for (const p of e.pistes) (p as { clips: Clip[] }).clips = clipsPista(p).filter((x) => x.id !== clipId);
  if (esP) {
    const primer = nous.find((id) => principalE.clips.some((x) => x.id === id));
    const ultim = [...nous].reverse().find((id) => principalE.clips.some((x) => x.id === id));
    e.transicions = e.transicions.map((t) => ({ ...t, clipA: t.clipA === clipId && ultim ? ultim : t.clipA, clipB: t.clipB === clipId && primer ? primer : t.clipB })).filter((t) => t.clipA !== clipId && t.clipB !== clipId);
    for (const t of q.transicions) {
      const a = mapa.get(t.clipA);
      const b = mapa.get(t.clipB);
      if (a && b) e.transicions.push({ ...clona(t), id: nouId("t"), clipA: a, clipB: b });
    }
  } else e.transicions = e.transicions.filter((t) => t.clipA !== clipId && t.clipB !== clipId);
  return { e: normalitzaDesDe(e0, e), nous };
}

/**
 * Inversa de `vistaSequencia` per a la lent de l'editor: com `desaVistaSequencia`,
 * però conserva també les seqüències, seguiments i grups creats o canviats des
 * de la vista (p. ex. niar dins d'una seqüència niada).
 */
export function desaVistaAmbSequencies(full: Edicio, id: string, vista: Edicio, nova: Edicio): Edicio {
  const res = desaVistaSequencia(full, id, nova);
  if (id === SEQUENCIA_PRINCIPAL) return res;
  const out: Edicio = { ...res };
  if (nova.sequencies !== vista.sequencies) {
    const desada = res.sequencies?.find((q) => q.id === id);
    out.sequencies = (nova.sequencies ?? []).map((q) => (q.id === id && desada ? { ...desada, nom: q.nom } : q));
  }
  if (nova.seguiments !== vista.seguiments) out.seguiments = nova.seguiments;
  if (nova.grups !== vista.grups) out.grups = nova.grups;
  return out;
}

/** Seqüències en què es fa servir una seqüència (clips niats o multicàmera) */
export function usosSequencia(e: Edicio, id: string): Array<{ sequenciaId: string; clipId: string }> {
  const out: Array<{ sequenciaId: string; clipId: string }> = [];
  const mira = (sid: string, pistes: Pista[]) => {
    for (const p of pistes) for (const c of clipsPista(p)) if ((c.tipus === "sequencia" || c.tipus === "multicam") && c.sequenciaId === id) out.push({ sequenciaId: sid, clipId: c.id });
  };
  mira(SEQUENCIA_PRINCIPAL, e.pistes);
  for (const q of e.sequencies ?? []) mira(q.id, q.pistes);
  return out;
}
