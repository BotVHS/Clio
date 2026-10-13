/**
 * Atles — normalització i resolució de noms de municipi a codi INE.
 *
 * Mòdul PUR (sense BD ni fitxers): el poden fer servir el servidor, el client
 * (cercador del mapa) i els scripts. La clau de l'Atles és sempre el codi INE de
 * 5 xifres; qualsevol text (MilitantJove.municipi, EspaiMunicipal.nom, columnes
 * d'una importació…) s'hi resol amb `resolNom()`:
 *
 *   1. codi INE (5 xifres) o Idescat (6 xifres) escrit directament;
 *   2. nom oficial normalitzat (cap col·lisió entre els 947 noms oficials);
 *   3. sinònim conegut (noms antics, nuclis de població, formes abreujades);
 *   4. prefix únic d'un nom oficial ("Esplugues" → Esplugues de Llobregat);
 *   5. similitud (Levenshtein ≤ 2) → només PROPOSTA per a revisió manual.
 *
 * Només els mètodes 1-3 (i el 4 quan no és ambigu) es consideren segurs per
 * aplicar automàticament; la resta torna candidats.
 *
 * La mateixa funció normalitza() és a scripts/seed-territori.js (CommonJS, s'executa
 * a l'arrencada del contenidor); __tests__/atles-noms.test.ts comprova que coincideixen.
 */

import sinonimsJson from "@/prisma/data/atles-sinonims.json";

/** Articles que poden anar postposats entre parèntesis ("Garriga (la)"). */
const ARTICLES = "el|la|els|les|l'|es|lo|sa|ses";

/**
 * Normalitza un nom de municipi: minúscules, sense accents, apòstrofs unificats,
 * article postposat "Garriga (la)" → "la garriga", forma invertida
 * "Besora (Santa Maria de)" → "santa maria de besora", sense article inicial,
 * ela geminada (l·l, l.l) → ll, guions i comes com a espais.
 */
export function normalitza(nom: string): string {
  let s = String(nom ?? "").trim().replace(/[’`´ʼ]/g, "'").replace(/\s+/g, " ");
  const post = s.match(new RegExp(`^(.*?)\\s*\\((${ARTICLES})\\)$`, "i"));
  if (post) s = `${post[2]}${post[2].endsWith("'") ? "" : " "}${post[1].trim()}`;
  else {
    const inv = s.match(/^(.*?)\s*\(([^()]+)\)$/);
    if (inv && /\b(de|d'|del|dels)$/i.test(inv[2].trim())) {
      const pre = inv[2].trim();
      s = `${pre}${pre.endsWith("'") ? "" : " "}${inv[1].trim()}`;
    }
  }
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  s = s.replace(/·/g, ".").replace(/l\.l/g, "ll");
  s = s.replace(/^(el|la|els|les|es|lo|sa|ses)\s+/, "").replace(/^l'/, "");
  return s.replace(/[,]/g, " ").replace(/[-\s]+/g, " ").trim();
}

export type TipusSinonim = "NOM_ANTIC" | "NUCLI" | "VARIANT" | "ABREUJAT";

/**
 * Sinònims coneguts (text → nom OFICIAL), a prisma/data/atles-sinonims.json
 * (compartit amb el seed). S'han extret de la conciliació del seed antic
 * (scripts/atles/casa-noms.mjs) i de les formes que fa servir Jovent.
 * Els que no tenen una correspondència segura (p. ex. "Valhermoso", "Nonasp"
 * — fora de Catalunya —, "Règim") no hi són: queden per a revisió manual.
 */
export const SINONIMS_MUNICIPIS: ReadonlyArray<{ nom: string; oficial: string; tipus: TipusSinonim }> =
  (sinonimsJson as { sinonims: Array<{ nom: string; oficial: string; tipus: TipusSinonim }> }).sinonims;

export interface EntradaNom {
  ine: string;
  nom: string;
  /** Codi de comarca oficial ("01".."43") per desambiguar */
  comarca?: string;
  /** Població (per ordenar candidats ambigus) */
  pob?: number;
  /** Codi Idescat de 6 xifres */
  idescat?: string;
}

export interface IndexNoms {
  entrades: EntradaNom[];
  perIne: Map<string, EntradaNom>;
  perIdescat: Map<string, string>;
  /** nom normalitzat → entrades (en la pràctica, 1) */
  perNom: Map<string, EntradaNom[]>;
  /** sinònim normalitzat → INE */
  sinonims: Map<string, string>;
}

/**
 * Construeix l'índex de cerca. `sinonimsExtra` permet afegir-hi els sinònims de
 * la BD (MunicipiSinonim, conciliacions confirmades) com a parells nom → INE.
 */
export function construeixIndex(
  municipis: ReadonlyArray<EntradaNom>,
  sinonimsExtra: ReadonlyArray<{ nom: string; ine: string }> = []
): IndexNoms {
  const perIne = new Map<string, EntradaNom>();
  const perIdescat = new Map<string, string>();
  const perNom = new Map<string, EntradaNom[]>();
  for (const m of municipis) {
    perIne.set(m.ine, m);
    if (m.idescat) perIdescat.set(m.idescat, m.ine);
    const k = normalitza(m.nom);
    const arr = perNom.get(k);
    if (arr) arr.push(m);
    else perNom.set(k, [m]);
  }
  const sinonims = new Map<string, string>();
  for (const s of SINONIMS_MUNICIPIS) {
    const desti = perNom.get(normalitza(s.oficial));
    if (desti?.length === 1) sinonims.set(normalitza(s.nom), desti[0].ine);
  }
  for (const s of sinonimsExtra) {
    if (perIne.has(s.ine)) sinonims.set(normalitza(s.nom), s.ine);
  }
  // Un sinònim no pot tapar mai un nom oficial
  for (const k of Array.from(sinonims.keys())) if (perNom.has(k)) sinonims.delete(k);
  return { entrades: [...municipis], perIne, perIdescat, perNom, sinonims };
}

export type MetodeResolucio = "INE" | "EXACTE" | "SINONIM" | "PREFIX" | "SIMILAR" | "CAP";

export interface CandidatNom {
  ine: string;
  nom: string;
  distancia?: number;
}

export interface ResolucioNom {
  /** INE resolt (null si no és segur o no s'ha trobat) */
  ine: string | null;
  metode: MetodeResolucio;
  /** Cert si es pot aplicar sense revisió humana */
  segur: boolean;
  /** Propostes quan no és segur (ordenades per proximitat i població) */
  candidats: CandidatNom[];
}

/** Distància de Levenshtein amb tall (retorna max+1 si se supera). */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let minFila = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < minFila) minFila = v;
    }
    if (minFila > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function ordenaCandidats(cs: EntradaNom[], comarca?: string): EntradaNom[] {
  return [...cs].sort((a, b) => {
    if (comarca) {
      const ca = a.comarca === comarca ? 0 : 1;
      const cb = b.comarca === comarca ? 0 : 1;
      if (ca !== cb) return ca - cb;
    }
    return (b.pob ?? 0) - (a.pob ?? 0) || a.nom.localeCompare(b.nom, "ca");
  });
}

/**
 * Resol un text a codi INE. `comarca` (codi oficial) desambigua prefixos i
 * similituds (p. ex. "Sant Boi" amb comarca 11 → Sant Boi de Llobregat).
 */
export function resolNom(index: IndexNoms, text: string | null | undefined, opts: { comarca?: string | null } = {}): ResolucioNom {
  const net = String(text ?? "").trim();
  const comarca = opts.comarca ?? undefined;
  if (!net) return { ine: null, metode: "CAP", segur: false, candidats: [] };

  if (/^\d{5}$/.test(net) && index.perIne.has(net)) return { ine: net, metode: "INE", segur: true, candidats: [] };
  if (/^\d{6}$/.test(net) && index.perIdescat.has(net)) return { ine: index.perIdescat.get(net)!, metode: "INE", segur: true, candidats: [] };

  const k = normalitza(net);
  const exactes = index.perNom.get(k);
  if (exactes?.length === 1) return { ine: exactes[0].ine, metode: "EXACTE", segur: true, candidats: [] };
  if (exactes && exactes.length > 1) {
    const ord = ordenaCandidats(exactes, comarca);
    const unic = comarca ? exactes.filter((e) => e.comarca === comarca) : [];
    return unic.length === 1
      ? { ine: unic[0].ine, metode: "EXACTE", segur: true, candidats: [] }
      : { ine: null, metode: "EXACTE", segur: false, candidats: ord.map((e) => ({ ine: e.ine, nom: e.nom })) };
  }

  const sin = index.sinonims.get(k);
  if (sin) return { ine: sin, metode: "SINONIM", segur: true, candidats: [] };

  // Prefix de paraula sencera: "esplugues" → "esplugues de llobregat"
  if (k.length >= 4) {
    const pref = index.entrades.filter((e) => {
      const n = normalitza(e.nom);
      return n.startsWith(k + " ");
    });
    if (pref.length) {
      const deComarca = comarca ? pref.filter((e) => e.comarca === comarca) : [];
      if (pref.length === 1 || deComarca.length === 1) {
        const e = pref.length === 1 ? pref[0] : deComarca[0];
        return { ine: e.ine, metode: "PREFIX", segur: true, candidats: [] };
      }
      return {
        ine: null,
        metode: "PREFIX",
        segur: false,
        candidats: ordenaCandidats(pref, comarca).slice(0, 8).map((e) => ({ ine: e.ine, nom: e.nom })),
      };
    }
  }

  // Similitud: només propostes
  const maxDist = k.length <= 5 ? 1 : 2;
  const sim: Array<EntradaNom & { d: number }> = [];
  for (const e of index.entrades) {
    const d = levenshtein(k, normalitza(e.nom), maxDist);
    if (d <= maxDist) sim.push({ ...e, d });
  }
  if (sim.length) {
    sim.sort((a, b) => a.d - b.d || (comarca ? (a.comarca === comarca ? 0 : 1) - (b.comarca === comarca ? 0 : 1) : 0) || (b.pob ?? 0) - (a.pob ?? 0));
    return { ine: null, metode: "SIMILAR", segur: false, candidats: sim.slice(0, 8).map((e) => ({ ine: e.ine, nom: e.nom, distancia: e.d })) };
  }
  return { ine: null, metode: "CAP", segur: false, candidats: [] };
}

/**
 * Cerca per a autocompletar (cercador del mapa): coincidències que comencen
 * pel text o el contenen, ordenades per rellevància i població.
 */
export function cercaNoms(index: IndexNoms, text: string, limit = 10): EntradaNom[] {
  const k = normalitza(text);
  if (!k) return [];
  if (/^\d{5}$/.test(text.trim())) {
    const e = index.perIne.get(text.trim());
    return e ? [e] : [];
  }
  const puntua = (e: EntradaNom): number => {
    const n = normalitza(e.nom);
    if (n === k) return 0;
    if (n.startsWith(k)) return 1;
    if (n.split(" ").some((p) => p.startsWith(k))) return 2;
    if (n.includes(k)) return 3;
    return 9;
  };
  return index.entrades
    .map((e) => ({ e, p: puntua(e) }))
    .filter((x) => x.p < 9)
    .sort((a, b) => a.p - b.p || (b.e.pob ?? 0) - (a.e.pob ?? 0))
    .slice(0, limit)
    .map((x) => x.e);
}
