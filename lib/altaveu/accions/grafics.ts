/**
 * Accions d'edició del grup «grafics» — paquet P5 (E1-E12 títols i gràfics).
 * Reducers purs (vegeu ./comuns.ts). Afegeix-hi funcions exportades; ./index.ts les reexporta.
 * Noms amb prefix temàtic (Capa, Tram, Camp, Plantilla) per no col·lidir amb els altres grups.
 */

import { nouId, type EstilText, type FormatClip } from "../base";
import { tipusCapa, validaPropsCapa } from "../capes";
import { EXT_TIPOGRAFIA, tipografiaDe, type Tipografia } from "../capes/text-ric";
import { transformDefecte, trobaClip, type Animacio, type CampPlantilla, type Clip, type ClipCapa, type ClipText, type Edicio, type EstilRic, type PistaGrafics, type ValorParam } from "../edicio";
import { aplicaCamps } from "../expansors/camps";
import { EXT_PLANTILLA, EXT_VALORS_CAMPS } from "../extensions/p5";
import { fiClip } from "../temps";
import { clona, muta, r3 } from "./comuns";

// ─── Capes del registre (E2, E3, E6, E8, E9, E10) ─────────────────────────────

/** Clip de capa nou amb les props per defecte del tipus (o les donades) */
export function nouClipCapa(capa: string, format: FormatClip, inici: number, extra: { props?: Record<string, unknown>; durada?: number; x?: number; y?: number; nom?: string; animEntrada?: Animacio; animSortida?: Animacio } = {}): ClipCapa {
  const t = tipusCapa(capa);
  if (!t) throw new Error(`Tipus de capa desconegut: ${capa}`);
  const props = extra.props ?? (t.defecte(format) as Record<string, unknown>);
  return {
    id: nouId("g"),
    tipus: "capa",
    capa,
    nom: extra.nom ?? t.nom,
    inici: r3(Math.max(0, inici)),
    durada: r3(extra.durada ?? t.duradaDefecte),
    transform: { ...transformDefecte(), x: extra.x ?? 0.5, y: extra.y ?? 0.5 },
    props,
    animEntrada: extra.animEntrada === undefined ? { id: "fosa", durada: 0.3 } : extra.animEntrada,
    animSortida: extra.animSortida === undefined ? { id: "fosa", durada: 0.25 } : extra.animSortida,
  };
}

/** Pista de gràfics on cap el clip [inici, inici+durada) sense encavalcar-se (o null) */
export function pistaGraficsLliure(e: Edicio, inici: number, durada: number, preferida?: string | null): string | null {
  const lliure = (p: PistaGrafics) => !p.bloquejada && !(p.clips as Clip[]).some((c) => c.inici < inici + durada - 1e-3 && fiClip(c) > inici + 1e-3);
  const pref = preferida ? e.pistes.find((p) => p.id === preferida && p.tipus === "grafics") : undefined;
  if (pref && lliure(pref as PistaGrafics)) return pref.id;
  for (let i = e.pistes.length - 1; i >= 0; i--) {
    const p = e.pistes[i];
    if (p.tipus === "grafics" && lliure(p as PistaGrafics)) return p.id;
  }
  return null;
}

/**
 * Afegeix un clip de gràfics (capa o text) a una pista de gràfics lliure al
 * seu instant (si no n'hi ha cap, en crea una de nova a dalt de tot).
 */
export function afegeixGrafic(e: Edicio, clip: ClipCapa | ClipText, pistaId?: string | null): Edicio {
  return muta(e, (x) => {
    const id = pistaGraficsLliure(x, clip.inici, clip.durada, pistaId);
    if (id) {
      (x.pistes.find((p) => p.id === id) as PistaGrafics).clips.push(clip);
    } else {
      const n = x.pistes.filter((p) => p.tipus === "grafics").length + 1;
      x.pistes.push({ id: nouId("p"), nom: `Gràfics ${n}`, tipus: "grafics", clips: [clip] });
    }
  });
}

/** Modifica les props d'una capa (només si el resultat és vàlid per al seu tipus) */
export function actualitzaPropsCapa(e: Edicio, clipId: string, canvi: Record<string, unknown> | ((p: Record<string, unknown>) => Record<string, unknown>)): Edicio {
  const f = trobaClip(e, clipId);
  if (!f || f.clip.tipus !== "capa") return e;
  const c = f.clip;
  const props = typeof canvi === "function" ? canvi(clona(c.props)) : { ...c.props, ...canvi };
  if (validaPropsCapa(c.capa, props) !== null) return e;
  if (JSON.stringify(props) === JSON.stringify(c.props)) return e;
  return muta(e, (x) => {
    const t = trobaClip(x, clipId);
    if (t && t.clip.tipus === "capa") t.clip.props = props;
  });
}

// ─── Text ric (E1, E7, E11) ───────────────────────────────────────────────────

function mutaText(e: Edicio, clipId: string, fn: (c: ClipText) => void): Edicio {
  const f = trobaClip(e, clipId);
  if (!f || f.clip.tipus !== "text") return e;
  return muta(e, (x) => {
    const t = trobaClip(x, clipId);
    if (t && t.clip.tipus === "text") fn(t.clip);
  });
}

/** Trams sense trossos buits ni fora del text */
function compacta(c: ClipText): void {
  const n = c.text.length;
  c.trams = (c.trams ?? [])
    .map((t) => ({ ...t, inici: Math.max(0, Math.min(n, t.inici)), fi: Math.max(0, Math.min(n, t.fi)) }))
    .filter((t) => t.fi > t.inici && Object.keys(t.estil).length > 0);
  if (!c.trams.length) delete c.trams;
}

/**
 * Aplica un estil a un tram [inici, fi) del text (font, mida, color…). Els
 * trams posteriors manen: les claus noves es treuen dels trams anteriors que
 * cobreixen el mateix rang (es parteixen si cal).
 */
export function posaEstilTram(e: Edicio, clipId: string, inici: number, fi: number, estil: Partial<EstilText>): Edicio {
  if (fi <= inici) return e;
  return mutaText(e, clipId, (c) => {
    const claus = Object.keys(estil) as Array<keyof EstilText>;
    const nous: NonNullable<ClipText["trams"]> = [];
    for (const t of c.trams ?? []) {
      if (t.fi <= inici || t.inici >= fi) {
        nous.push(t);
        continue;
      }
      // Part de fora del rang: tal qual
      if (t.inici < inici) nous.push({ ...t, fi: inici });
      if (t.fi > fi) nous.push({ ...t, inici: fi });
      // Part de dins: sense les claus que es canvien
      const resta = { ...t.estil };
      for (const k of claus) delete resta[k];
      if (Object.keys(resta).length) nous.push({ inici: Math.max(t.inici, inici), fi: Math.min(t.fi, fi), estil: resta });
    }
    nous.push({ inici, fi, estil });
    c.trams = nous.sort((a, b) => a.inici - b.inici);
    compacta(c);
  });
}

/** Treu tots els estils per tram d'un rang (o de tot el text) */
export function treuEstilsTram(e: Edicio, clipId: string, inici = 0, fi = Infinity): Edicio {
  return mutaText(e, clipId, (c) => {
    const nous: NonNullable<ClipText["trams"]> = [];
    for (const t of c.trams ?? []) {
      if (t.fi <= inici || t.inici >= fi) nous.push(t);
      else {
        if (t.inici < inici) nous.push({ ...t, fi: inici });
        if (t.fi > fi) nous.push({ ...t, inici: fi });
      }
    }
    c.trams = nous;
    compacta(c);
    const tip = tipografiaDe(c);
    if (tip?.trams) {
      const t2: NonNullable<Tipografia["trams"]> = [];
      for (const t of tip.trams) {
        if (t.fi <= inici || t.inici >= fi) t2.push(t);
        else {
          if (t.inici < inici) t2.push({ ...t, fi: inici });
          if (t.fi > fi) t2.push({ ...t, inici: fi });
        }
      }
      posaTipografia(c, { ...tip, trams: t2.length ? t2 : undefined });
    }
  });
}

function posaTipografia(c: ClipText, t: Tipografia | null): void {
  const net = t ? Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) : {};
  const ext = { ...(c.ext ?? {}) };
  if (Object.keys(net).length) ext[EXT_TIPOGRAFIA] = net;
  else delete ext[EXT_TIPOGRAFIA];
  if (Object.keys(ext).length) c.ext = ext;
  else delete c.ext;
}

/** Pes (100..900) d'un tram o, sense rang, de tot el text */
export function posaPesText(e: Edicio, clipId: string, pes: number | null, rang?: { inici: number; fi: number }): Edicio {
  return mutaText(e, clipId, (c) => {
    const tip: Tipografia = { ...(tipografiaDe(c) ?? {}) };
    if (!rang) {
      tip.pes = pes ?? undefined;
    } else if (rang.fi > rang.inici) {
      const trams = (tip.trams ?? []).flatMap((t) => (t.fi <= rang.inici || t.inici >= rang.fi ? [t] : [...(t.inici < rang.inici ? [{ ...t, fi: rang.inici }] : []), ...(t.fi > rang.fi ? [{ ...t, inici: rang.fi }] : [])]));
      if (pes) trams.push({ inici: rang.inici, fi: rang.fi, pes: Math.round(Math.max(100, Math.min(900, pes))) });
      tip.trams = trams.sort((a, b) => a.inici - b.inici);
    }
    posaTipografia(c, tip);
  });
}

export function posaEspaiatText(e: Edicio, clipId: string, espaiat: number): Edicio {
  return mutaText(e, clipId, (c) => posaTipografia(c, { ...(tipografiaDe(c) ?? {}), espaiat: espaiat ? Math.max(-20, Math.min(80, espaiat)) : undefined }));
}

export function posaEstilRic(e: Edicio, clipId: string, estilRic: EstilRic | null): Edicio {
  return mutaText(e, clipId, (c) => {
    const net: EstilRic = {};
    if (estilRic?.degradat?.colors?.length) net.degradat = estilRic.degradat;
    if (estilRic?.contorns?.length) net.contorns = estilRic.contorns.slice(0, 4);
    if (estilRic?.ombres?.length) net.ombres = estilRic.ombres.slice(0, 4);
    c.estilRic = Object.keys(net).length ? net : null;
  });
}

export function posaAnimLletra(e: Edicio, clipId: string, anim: ClipText["animLletra"]): Edicio {
  return mutaText(e, clipId, (c) => {
    c.animLletra = anim ?? null;
  });
}

export function posaCamiText(e: Edicio, clipId: string, cami: ClipText["cami"]): Edicio {
  return mutaText(e, clipId, (c) => {
    c.cami = cami ?? null;
  });
}

export function posaFarcimentText(e: Edicio, clipId: string, farciment: ClipText["farcimentRecurs"]): Edicio {
  return mutaText(e, clipId, (c) => {
    c.farcimentRecurs = farciment?.recursId ? farciment : null;
  });
}

// ─── Camps de plantilla (E4) ──────────────────────────────────────────────────

/** Afegeix o substitueix (per id) un camp */
export function desaCampPlantilla(e: Edicio, camp: CampPlantilla): Edicio {
  return muta(e, (x) => {
    const l = x.camps ?? [];
    const i = l.findIndex((c) => c.id === camp.id);
    if (i >= 0) l[i] = camp;
    else l.push(camp);
    x.camps = l;
  });
}

export function eliminaCampPlantilla(e: Edicio, campId: string): Edicio {
  if (!e.camps?.some((c) => c.id === campId)) return e;
  return muta(e, (x) => {
    x.camps = (x.camps ?? []).filter((c) => c.id !== campId);
    if (!x.camps.length) delete x.camps;
    for (const p of x.pistes) for (const c of p.clips as Clip[]) if ((c.tipus === "text" || c.tipus === "capa") && c.campId === campId) c.campId = null;
    const v = { ...((x.ext?.[EXT_VALORS_CAMPS] as Record<string, unknown>) ?? {}) };
    delete v[campId];
    posaExtEdicio(x, EXT_VALORS_CAMPS, Object.keys(v).length ? v : undefined);
  });
}

function posaExtEdicio(x: Edicio, clau: string, valor: unknown): void {
  const ext = { ...(x.ext ?? {}) };
  if (valor === undefined) delete ext[clau];
  else ext[clau] = valor;
  if (Object.keys(ext).length) x.ext = ext;
  else delete x.ext;
}

/** Valor actual d'un camp (el formulari); null el treu (torna al valor per defecte) */
export function posaValorCamp(e: Edicio, campId: string, valor: ValorParam | null): Edicio {
  if (!e.camps?.some((c) => c.id === campId)) return e;
  const actual = (e.ext?.[EXT_VALORS_CAMPS] as Record<string, unknown> | undefined)?.[campId];
  if (actual === valor || (valor === null && actual === undefined)) return e;
  return muta(e, (x) => {
    const v = { ...((x.ext?.[EXT_VALORS_CAMPS] as Record<string, unknown>) ?? {}) };
    if (valor === null) delete v[campId];
    else v[campId] = typeof valor === "string" ? valor.slice(0, 2000) : valor;
    posaExtEdicio(x, EXT_VALORS_CAMPS, Object.keys(v).length ? v : undefined);
  });
}

/** Crea un camp a partir d'una propietat d'un clip (amb el valor actual com a valor per defecte) */
export function creaCampDeClip(e: Edicio, clipId: string, prop: string, nom: string): { e: Edicio; campId: string | null } {
  const f = trobaClip(e, clipId);
  if (!f) return { e, campId: null };
  const c = f.clip;
  let valorDefecte: ValorParam | null = null;
  let tipus: CampPlantilla["tipus"] = "text";
  if (prop === "text") valorDefecte = c.tipus === "text" ? c.text : c.tipus === "retol" ? c.nom : null;
  else if (prop === "linia2" && c.tipus === "retol") valorDefecte = c.linia2 ?? "";
  else if (prop === "color") {
    tipus = "color";
    valorDefecte = c.tipus === "text" ? c.estil.color : c.tipus === "retol" || c.tipus === "color" ? c.color : null;
  } else if (prop === "recursId") {
    tipus = c.tipus === "imatge" ? "imatge" : "video";
    valorDefecte = "recursId" in c ? (c.recursId ?? null) : null;
  } else if (prop.startsWith("props.") && c.tipus === "capa") {
    const v = prop
      .slice(6)
      .split(".")
      .reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), c.props);
    if (typeof v === "number") tipus = "numero";
    valorDefecte = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : null;
  }
  const campId = nouId("f");
  return { e: desaCampPlantilla(e, { id: campId, nom: nom.trim().slice(0, 60) || "Camp", tipus, destins: [{ clipId, prop }], valorDefecte }), campId };
}

/**
 * Regenera: escriu als clips els valors actuals dels camps (permanent) i els
 * deixa com a valors per defecte, de manera que el projecte no depèn del
 * formulari. Els camps es conserven (es poden tornar a omplir).
 */
export function aplicaCampsAClips(e: Edicio): Edicio {
  if (!e.camps?.length) return e;
  const amb = aplicaCamps(e);
  const valors = (e.ext?.[EXT_VALORS_CAMPS] as Record<string, ValorParam | null> | undefined) ?? {};
  if (amb === e && !Object.keys(valors).length) return e;
  return muta(amb, (x) => {
    x.camps = (x.camps ?? []).map((c) => (valors[c.id] !== undefined && valors[c.id] !== null ? { ...c, valorDefecte: valors[c.id] } : c));
    posaExtEdicio(x, EXT_VALORS_CAMPS, undefined);
  });
}

// ─── Plantilles de projecte (E12) ─────────────────────────────────────────────

/** Converteix clips (de vídeo o imatge) en ranures buides d'una plantilla */
export function convertiARanures(e: Edicio, clipIds: string[]): Edicio {
  const ids = new Set(clipIds);
  let n = 0;
  const amb = muta(e, (x) => {
    for (const p of x.pistes)
      for (const c of p.clips as Clip[]) {
        if (!ids.has(c.id) || (c.tipus !== "video" && c.tipus !== "imatge")) continue;
        n++;
        c.ranura = c.ranura || (c.nom ? c.nom.toLocaleLowerCase("ca").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) : "") || `ranura-${n}`;
        c.nom = c.nom || `Ranura ${n}`;
        c.recursId = null;
      }
  });
  return n ? amb : e;
}

/** Marca l'edició amb la plantilla de projecte d'on surt (informatiu) */
export function marcaPlantillaOrigen(e: Edicio, plantilla: { id: string; nom: string } | null): Edicio {
  return muta(e, (x) => posaExtEdicio(x, EXT_PLANTILLA, plantilla ?? undefined));
}

/** Omple una ranura amb un recurs (tots els clips d'aquella ranura) */
export function ompleRanura(e: Edicio, ranura: string, recurs: { id: string; durada?: number | null; origenInici?: number | null }): Edicio {
  let canvi = false;
  const amb = muta(e, (x) => {
    for (const p of x.pistes)
      for (const c of p.clips as Clip[]) {
        if (c.ranura !== ranura) continue;
        if (c.tipus === "video") {
          const d = c.sortida - c.entrada;
          const a = recurs.origenInici ?? 0;
          c.recursId = recurs.id;
          c.entrada = r3(a);
          c.sortida = r3(a + Math.min(d, recurs.durada ?? d));
          canvi = true;
        } else if (c.tipus === "imatge") {
          c.recursId = recurs.id;
          canvi = true;
        }
      }
  });
  return canvi ? amb : e;
}
