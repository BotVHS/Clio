/**
 * Altaveu v3 (P6) — GALERIA de la biblioteca: elements (natius del catàleg +
 * `bib:*`), cerca amb sinònims en català (sense accents ni majúscules),
 * categories i filtres d'accessibilitat. Pur (client i servidor).
 */

import { EFECTES, EFECTE_IDS, TRANSICIONS, TRANSICIO_IDS } from "../cataleg";
import { CATEGORIES_BIBLIOTECA, llistaBiblioteca, type CategoriaBiblioteca, type EntradaBiblioteca } from "../cataleg/biblioteca";
import { riscRef } from "./fotosensibilitat";

export interface ElementGaleria {
  /** referència a l'edició: id del catàleg o `bib:<id>` */
  ref: string;
  tipus: "transicio" | "efecte";
  nom: string;
  descripcio: string;
  categoria: CategoriaBiblioteca;
  etiquetes: string[];
  risc: "cap" | "baix" | "alt";
  motiuRisc?: string;
  /** 1 barat … 5 molt lent al render */
  cost: number;
  duradaDefecte?: number;
  biblioteca?: EntradaBiblioteca;
}

/** Normalitza per cercar: minúscules, sense diacrítics, «l·l» → «ll», sense puntuació */
export function normalitza(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/l[·.•]l/g, "ll")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Grups de sinònims (català). Una paraula de la consulta s'expandeix a tot el seu grup. */
export const SINONIMS: string[][] = [
  ["fos", "fosa", "fondre", "encadenat", "encadena", "barreja", "dissol", "dissolucio", "fade"],
  ["gir", "gira", "girar", "rotacio", "volta", "roda", "rodar", "remoli", "espiral", "voltes"],
  ["zoom", "apropa", "acosta", "allunya", "amplia", "augmenta"],
  ["flaix", "llum", "brillant", "brillantor", "blanc", "llampec", "lluentor", "crema", "cremat"],
  ["ona", "ones", "onada", "aigua", "ondulacio", "gota", "estany", "liquid"],
  ["glitch", "error", "interferencia", "digital", "fallada", "distorsio", "trencat"],
  ["desenfoca", "desenfocament", "borros", "difumina", "difuminat", "blur", "moviment"],
  ["3d", "perspectiva", "cub", "profunditat", "tridimensional", "caixa"],
  ["cercle", "rodo", "circular", "bombolla", "bombolles", "rodona"],
  ["persiana", "llesques", "tires", "franges", "finestra", "laminat"],
  ["antic", "retro", "vell", "vintage", "tele", "televisio", "analogic", "nostalgia"],
  ["soroll", "estatica", "neu", "gra", "senyal"],
  ["color", "colors", "to", "tons", "saturacio", "tint", "viu"],
  ["gris", "grisos", "blanc i negre", "monocrom", "desatura"],
  ["pixel", "pixels", "pixelat", "mosaic", "quadres", "quadrats", "rajoles", "graella"],
  ["lliscament", "llisca", "desplaça", "desplaçament", "empeny", "corre", "slide"],
  ["cortina", "escombra", "escombrat", "wipe", "revela", "obre", "tanca"],
  ["paper", "pagina", "full", "llibre", "plega", "plec", "doblega"],
  ["deforma", "deformacio", "estira", "warp", "transforma", "morf"],
  ["estrella", "cor", "forma", "formes", "figura"],
  ["dibuix", "tinta", "comic", "vores", "contorn", "gravat", "semito", "impressio", "punts", "trama"],
];

const INDEX_SINONIMS = new Map<string, Set<string>>();
for (const g of SINONIMS) {
  const norm = g.map(normalitza);
  for (const w of norm) {
    const s = INDEX_SINONIMS.get(w) ?? new Set<string>();
    norm.forEach((x) => s.add(x));
    INDEX_SINONIMS.set(w, s);
  }
}

/** Paraules equivalents (incloent-hi la mateixa) */
export function expandeix(paraula: string): string[] {
  const p = normalitza(paraula);
  return Array.from(INDEX_SINONIMS.get(p) ?? new Set([p]));
}

// ─── Elements natius ──────────────────────────────────────────────────────────

const CATEGORIA_TRANSICIO: Record<string, CategoriaBiblioteca> = {
  fos: "fos",
  "fos-negre": "fos",
  "fos-blanc": "llum",
  dissol: "fos",
  grisos: "color",
  distancia: "fos",
  zoom: "distorsio",
  desenfoca: "desenfocament",
  pixelat: "estil",
  glitch: "retro",
  estreny: "distorsio",
};
function categoriaTransicio(id: string): CategoriaBiblioteca {
  if (CATEGORIA_TRANSICIO[id]) return CATEGORIA_TRANSICIO[id];
  if (id.startsWith("llisca") || id.startsWith("suau")) return "lliscament";
  if (id.startsWith("cortina")) return "lliscament";
  return "forma";
}
const CATEGORIA_EFECTE: Record<string, CategoriaBiblioteca> = { color: "color", estil: "estil", desenfocament: "desenfocament", geometria: "estil", temps: "estil" };

const RISC_NATIU: Record<string, { risc: "baix" | "alt"; motiu: string }> = {
  "fos-blanc": { risc: "baix", motiu: "Un sol flaix blanc." },
  glitch: { risc: "baix", motiu: "Bandes que parpellegen breument." },
};

function paraules(nom: string): string[] {
  return normalitza(nom).split(" ").filter((w) => w.length > 2);
}

/** Tots els elements de la galeria d'un tipus (natius de fase «mvp» + biblioteca) */
export function elementsGaleria(tipus: "transicio" | "efecte"): ElementGaleria[] {
  const out: ElementGaleria[] = [];
  if (tipus === "transicio") {
    for (const id of TRANSICIO_IDS) {
      const d = TRANSICIONS[id];
      if (d.fase !== "mvp") continue;
      const r = RISC_NATIU[id];
      out.push({ ref: id, tipus, nom: d.nom, descripcio: `Transició ${d.nom.toLowerCase()} (ffmpeg xfade).`, categoria: categoriaTransicio(id), etiquetes: paraules(d.nom), risc: r?.risc ?? "cap", motiuRisc: r?.motiu, cost: id === "glitch" ? 2 : 1, duradaDefecte: d.duradaDefecte });
    }
  } else {
    for (const id of EFECTE_IDS) {
      const d = EFECTES[id];
      if (d.fase !== "mvp" || d.categoria === "audio") continue;
      out.push({ ref: id, tipus, nom: d.nom, descripcio: `Efecte ${d.nom.toLowerCase()}.`, categoria: CATEGORIA_EFECTE[d.categoria] ?? "estil", etiquetes: paraules(d.nom), risc: "cap", cost: d.cost });
    }
  }
  for (const e of llistaBiblioteca(tipus)) {
    if (e.fase !== "mvp") continue;
    const ref = `bib:${e.id}`;
    out.push({
      ref,
      tipus,
      nom: e.nom,
      descripcio: e.descripcio ?? "",
      categoria: (e.categoria && e.categoria in CATEGORIES_BIBLIOTECA ? e.categoria : "estil") as CategoriaBiblioteca,
      etiquetes: e.etiquetes ?? [],
      risc: riscRef(ref),
      motiuRisc: e.fotosensibilitat.motiu,
      cost: e.cost ?? 2,
      duradaDefecte: e.duradaDefecte,
      biblioteca: e,
    });
  }
  return out;
}

export interface FiltresGaleria {
  q?: string;
  categoria?: CategoriaBiblioteca | null;
  /** amaga les de risc de flaixos (baix i alt) */
  senseFlaixos?: boolean;
  /** només les de cost ≤ 2 */
  rapides?: boolean;
  /** només aquestes referències (favorits) */
  nomes?: Set<string> | null;
  /** mostra també les de risc «alt» (amagades per defecte) */
  mostraTot?: boolean;
}

/** Puntuació d'un element per a una consulta (0 = no coincideix) */
export function puntua(el: ElementGaleria, q: string): number {
  const termes = normalitza(q).split(" ").filter(Boolean);
  if (!termes.length) return 1;
  const nom = normalitza(el.nom);
  const etiquetes = el.etiquetes.map(normalitza);
  const desc = normalitza(`${el.descripcio} ${el.ref}`);
  let total = 0;
  for (const t of termes) {
    const variants = expandeix(t);
    let millor = 0;
    for (const v of variants) {
      const exacte = v === t;
      if (nom.split(" ").some((w) => w.startsWith(v))) millor = Math.max(millor, exacte ? 10 : 7);
      else if (nom.includes(v)) millor = Math.max(millor, exacte ? 8 : 5);
      if (etiquetes.some((x) => x.split(" ").some((w) => w.startsWith(v)))) millor = Math.max(millor, exacte ? 6 : 4);
      if (desc.includes(v)) millor = Math.max(millor, exacte ? 3 : 2);
    }
    if (!millor) return 0;
    total += millor;
  }
  return total;
}

/** Cerca i filtra (ordenat per rellevància i, a igualtat, per nom) */
export function cercaGaleria(els: ElementGaleria[], f: FiltresGaleria = {}): ElementGaleria[] {
  const q = f.q?.trim() ?? "";
  return els
    .filter((el) => (f.mostraTot || el.risc !== "alt") && (!f.senseFlaixos || el.risc === "cap") && (!f.rapides || el.cost <= 2) && (!f.categoria || el.categoria === f.categoria) && (!f.nomes || f.nomes.has(el.ref)))
    .map((el) => ({ el, p: puntua(el, q) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.el.nom.localeCompare(b.el.nom, "ca"))
    .map((x) => x.el);
}

/** Etiqueta per al lector de pantalla: «Remolí, transició de distorsió, 0,8 s, sense flaixos» */
export function etiquetaAccessible(el: ElementGaleria): string {
  const cat = CATEGORIES_BIBLIOTECA[el.categoria]?.toLowerCase() ?? el.categoria;
  const durada = el.duradaDefecte != null ? `, ${String(el.duradaDefecte).replace(".", ",")} s` : "";
  const risc = el.risc === "alt" ? ", risc alt de flaixos" : el.risc === "baix" ? ", amb algun flaix" : ", sense flaixos";
  const cost = el.cost >= 3 ? ", render lent" : "";
  return `${el.nom}, ${el.tipus === "transicio" ? "transició" : "efecte"} · ${cat}${durada}${risc}${cost}`;
}
