/**
 * Expansor «camps» (P5, E4): aplica els valors dels CAMPS EDITABLES d'una
 * plantilla (`EdicioV3.camps`) als clips de destí abans d'avaluar o
 * renderitzar. Els valors actuals són a `ext["p5.valors-camps"]` (campId →
 * valor); si un camp no en té, s'usa el `valorDefecte`. Així el formulari de
 * camps es veu a l'instant a la previsualització i el render surt igual, sense
 * reescriure els clips (l'acció `aplicaCampsAClips` ho fa de manera permanent).
 *
 * Destins (`{ clipId, prop }`):
 *   text      → ClipText.text, ClipRetol.nom
 *   linia2    → ClipRetol.linia2
 *   color     → ClipColor.color, ClipRetol.color, ClipText.estil.color
 *   recursId  → ClipVideo/ClipImatge/ClipAdhesiu.recursId (omple la ranura)
 *   props.<camí> → ClipCapa.props (validat amb l'esquema del tipus de capa)
 *   estil.<clau> → ClipText.estil (validat)
 * Un ClipText o ClipCapa amb `campId` rep el camp a `text` (o a `props.text`
 * / `props.titol` si la capa en té).
 */

import { estilTextSchema } from "../base";
import { validaPropsCapa } from "../capes";
import type { CampPlantilla, Clip, Edicio, Pista, ValorParam } from "../edicio";
import { EXT_VALORS_CAMPS } from "../extensions/p5";
import type { Expansor } from "./tipus";

export type ValorCamp = ValorParam | null;

export function valorsCamps(e: Edicio): Record<string, ValorCamp> {
  const v = e.ext?.[EXT_VALORS_CAMPS];
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, ValorCamp>) : {};
}

/** Valor efectiu d'un camp */
export function valorCamp(e: Edicio, camp: CampPlantilla): ValorCamp {
  const v = valorsCamps(e)[camp.id];
  return v === undefined ? (camp.valorDefecte ?? null) : v;
}

function posaCami(obj: Record<string, unknown>, cami: string[], valor: unknown): Record<string, unknown> {
  const [cap, ...resta] = cami;
  if (!cap || cap === "__proto__" || cap === "constructor" || cap === "prototype") return obj;
  if (!resta.length) return { ...obj, [cap]: valor };
  const fill = obj[cap];
  return { ...obj, [cap]: posaCami(fill && typeof fill === "object" && !Array.isArray(fill) ? (fill as Record<string, unknown>) : {}, resta, valor) };
}

/** Aplica un valor a una propietat d'un clip (nou objecte, o el mateix si no s'hi pot aplicar) */
export function aplicaValorAClip(c: Clip, prop: string, v: ValorCamp): Clip {
  if (v === null || v === undefined) return c;
  const text = typeof v === "string" ? v : typeof v === "number" ? String(v) : null;
  const color = typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
  if (prop === "text") {
    if (text === null) return c;
    if (c.tipus === "text") return c.text === text ? c : { ...c, text };
    if (c.tipus === "retol") return c.nom === text ? c : { ...c, nom: text };
    if (c.tipus === "capa") return aplicaValorAClip(c, "props.text", v);
    return c;
  }
  if (prop === "linia2") return c.tipus === "retol" && text !== null ? { ...c, linia2: text } : c;
  if (prop === "color") {
    if (!color) return c;
    if (c.tipus === "color" || c.tipus === "retol") return { ...c, color };
    if (c.tipus === "text") return { ...c, estil: { ...c.estil, color } };
    return c;
  }
  if (prop === "recursId") {
    if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) return c;
    if (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "adhesiu") return { ...c, recursId: v } as Clip;
    return c;
  }
  if (prop.startsWith("props.") && c.tipus === "capa") {
    const cami = prop.slice(6).split(".").filter(Boolean);
    if (!cami.length) return c;
    // A les capes, els números escrits com a text es converteixen (comptadors, xifres)
    const actual = cami.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), c.props);
    const valor = typeof actual === "number" && typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v.replace(",", "."))) ? Number(v.replace(",", ".")) : v;
    const props = posaCami(c.props, cami, valor);
    return validaPropsCapa(c.capa, props) === null ? { ...c, props } : c;
  }
  if (prop.startsWith("estil.") && c.tipus === "text") {
    const estil = { ...c.estil, [prop.slice(6)]: v };
    return estilTextSchema.safeParse(estil).success ? { ...c, estil: estil as typeof c.estil } : c;
  }
  return c;
}

/** Destins d'un camp (explícits i clips amb `campId`) */
export function destinsCamp(camp: CampPlantilla, clips: Clip[]): Array<{ clipId: string; prop: string }> {
  const out = [...camp.destins];
  for (const c of clips) {
    if ((c.tipus === "text" || c.tipus === "capa") && c.campId === camp.id && !out.some((d) => d.clipId === c.id)) {
      const prop = c.tipus === "text" ? "text" : "titol" in c.props ? "props.titol" : "props.text";
      out.push({ clipId: c.id, prop });
    }
  }
  return out;
}

function totsElsClipsDe(e: Edicio): Clip[] {
  const out: Clip[] = [];
  for (const p of e.pistes) out.push(...(p.clips as Clip[]));
  for (const q of e.sequencies ?? []) for (const p of q.pistes) out.push(...(p.clips as Clip[]));
  return out;
}

/** Edició amb els valors dels camps aplicats (la mateixa referència si no canvia res) */
export function aplicaCamps(e: Edicio): Edicio {
  if (!e.camps?.length) return e;
  const clips = totsElsClipsDe(e);
  const canvis = new Map<string, Array<{ prop: string; v: ValorCamp }>>();
  for (const camp of e.camps) {
    const v = valorCamp(e, camp);
    if (v === null || v === undefined) continue;
    for (const d of destinsCamp(camp, clips)) {
      const l = canvis.get(d.clipId) ?? [];
      l.push({ prop: d.prop, v });
      canvis.set(d.clipId, l);
    }
  }
  if (!canvis.size) return e;
  let algun = false;
  const pistes = (ps: Pista[]): Pista[] =>
    ps.map((p) => {
      let canvi = false;
      const nous = (p.clips as Clip[]).map((c) => {
        const l = canvis.get(c.id);
        if (!l) return c;
        let x = c;
        for (const { prop, v } of l) x = aplicaValorAClip(x, prop, v);
        if (x !== c) canvi = true;
        return x;
      });
      if (!canvi) return p;
      algun = true;
      return { ...p, clips: nous } as Pista;
    });
  const arrel = pistes(e.pistes);
  const sequencies = e.sequencies?.map((q) => {
    const ps = pistes(q.pistes);
    return ps.every((p, i) => p === q.pistes[i]) ? q : { ...q, pistes: ps };
  });
  if (!algun) return e;
  return { ...e, pistes: arrel as Edicio["pistes"], ...(e.sequencies ? { sequencies } : {}) };
}

export const expansorCamps: Expansor = {
  id: "camps",
  ambits: ["render", "previsualitzacio"],
  ordre: 5,
  aplica: (e) => aplicaCamps(e),
};
