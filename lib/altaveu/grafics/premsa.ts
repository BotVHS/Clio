/**
 * Altaveu v3 (P5, E9) — targetes de PREMSA: tipus i conversió (pura, també al
 * client) d'una notícia o publicació a les props d'una capa «targeta». La
 * cerca a la BD és a lib/altaveu/fonts/premsa.ts (servidor).
 */

import { propsTargetaDe, type PropsTargeta } from "../capes/targeta";

export interface ElementPremsa {
  tipus: "noticia" | "post";
  id: string;
  titol: string;
  text: string;
  mitja: string;
  autor: string;
  /** ISO */
  data: string;
  url: string | null;
  plataforma: string | null;
  metriques: { respostes: number; comparticions: number; likes: number } | null;
}

export interface CercaPremsaResponse {
  elements: ElementPremsa[];
  premsa: boolean;
  xarxes: boolean;
}

const MESOS = ["de gener", "de febrer", "de març", "d'abril", "de maig", "de juny", "de juliol", "d'agost", "de setembre", "d'octubre", "de novembre", "de desembre"];

/** «12 d'octubre de 2026» */
export function dataLlarga(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MESOS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

export function urlCurta(u: string | null): string {
  if (!u) return "";
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.length > 1 ? x.pathname : ""}`.slice(0, 60);
  } catch {
    return "";
  }
}

/** Props d'una targeta a partir d'un element de premsa (pur) */
export function targetaDeElement(el: ElementPremsa): PropsTargeta {
  if (el.tipus === "post") {
    return {
      ...propsTargetaDe("tuit"),
      titol: el.titol.slice(0, 400),
      mitja: el.mitja.slice(0, 120),
      autor: el.autor.slice(0, 120),
      data: dataLlarga(el.data),
      url: urlCurta(el.url),
      metriques: el.metriques,
      origen: { tipus: "post", id: el.id },
    };
  }
  return {
    ...propsTargetaDe("titular"),
    titol: el.titol.slice(0, 400),
    text: el.text.slice(0, 600),
    mitja: el.mitja.slice(0, 120),
    autor: el.autor.slice(0, 120),
    data: dataLlarga(el.data),
    url: urlCurta(el.url),
    origen: { tipus: "noticia", id: el.id },
  };
}

