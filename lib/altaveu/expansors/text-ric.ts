/**
 * Expansor «text-ric» (P5, E1/E7/E11), només al RENDER: cada ClipText amb
 * camps rics (lib/altaveu/capes/text-ric.ts: esTextRic) es converteix en una
 * capa del registre `text-ric` amb el MATEIX id, inici, durada, transformació,
 * fotogrames clau i animacions de bloc, i el clip original a `props.clip`.
 * Així surt de l'ASS i el planificador i filtres.ts el tracten com qualsevol
 * altra capa (sense tocar-los); el pinta el pintor compartit amb la
 * previsualització (render/registre/clips/text-ric.ts).
 */

import { esTextRic } from "../capes/text-ric";
import { transformDefecte, type Clip, type ClipCapa, type ClipText, type Edicio, type Pista } from "../edicio";
import type { Expansor } from "./tipus";

export function capaDeTextRic(t: ClipText): ClipCapa {
  return {
    id: t.id,
    tipus: "capa",
    capa: "text-ric",
    inici: t.inici,
    durada: t.durada,
    nom: t.nom,
    keyframes: t.keyframes,
    transform: { ...transformDefecte(), ...t.transform },
    transformPerFormat: t.transformPerFormat,
    props: { clip: t as unknown as Record<string, unknown> },
    // L'animació «escriu»/«esborra» la fa el pintor (revela); la resta, la capa
    animEntrada: t.animEntrada,
    animSortida: t.animSortida,
    animContinua: t.animContinua,
  };
}

function pistes(ps: Pista[]): Pista[] | null {
  let canvi = false;
  const out = ps.map((p) => {
    if (p.tipus !== "grafics" || !(p.clips as Clip[]).some((c) => c.tipus === "text" && esTextRic(c))) return p;
    canvi = true;
    return { ...p, clips: (p.clips as Clip[]).map((c) => (c.tipus === "text" && esTextRic(c) ? capaDeTextRic(c) : c)) } as Pista;
  });
  return canvi ? out : null;
}

export function expandeixTextRic(e: Edicio): Edicio {
  const arrel = pistes(e.pistes);
  let seqCanvi = false;
  const sequencies = e.sequencies?.map((q) => {
    const ps = pistes(q.pistes);
    if (!ps) return q;
    seqCanvi = true;
    return { ...q, pistes: ps };
  });
  if (!arrel && !seqCanvi) return e;
  return { ...e, pistes: (arrel ?? e.pistes) as Edicio["pistes"], ...(seqCanvi ? { sequencies } : {}) };
}

export const expansorTextRic: Expansor = {
  id: "text-ric",
  ambits: ["render"],
  ordre: 95,
  aplica: (e) => expandeixTextRic(e),
};
