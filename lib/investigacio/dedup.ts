/**
 * Detecció de duplicats (funcions pures): troba entitats que són la mateixa
 * persona o empresa amb noms escrits diferent i decideix si es fusionen
 * automàticament o es proposen a l'usuari.
 *
 * Persones:
 *  - EXACTE (mateixes paraules en un altre ordre): fusió automàtica si el nom té
 *    3 paraules o més; amb 2 paraules («Joan Garcia»), només si comparteixen
 *    context al graf (massa homònims).
 *  - VARIANT (Elisabet / Elisabeth, Jordi / Jorge...): fusió automàtica si
 *    comparteixen context (una empresa en comú o a 2 salts); si no, suggeriment.
 *  - DIFUS (una paraula mal escrita): mai automàtic; suggeriment si la puntuació
 *    (amb el bonus de context) arriba a 0,88 i totes les paraules menys una
 *    coincideixen.
 * Empreses: mateix CIF → automàtic; mateix nom sense forma jurídica → suggeriment.
 *
 * Els parells rebutjats per l'usuari no es tornen a proposar mai.
 */

import { clauEmpresa, comparaNoms, normalitzaCif, tokenCanonic, tokensNom } from "./noms";

export interface EntitatDedup {
  id: string;
  tipus: "EMPRESA" | "PERSONA";
  nom: string;
  cif?: string | null;
  identitatId?: string | null;
}

export interface ArestaDedup {
  origenId: string;
  destiId: string;
}

export interface ParellDuplicat {
  /** a < b */
  a: string;
  b: string;
  puntuacio: number;
  metode: "EXACTE" | "VARIANT" | "DIFUS" | "CIF" | "NOM_EMPRESA";
  auto: boolean;
  motius: string[];
}

/** Clau ordenada d'un parell, per als conjunts de parells rebutjats */
export function clauParell(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const MAX_BLOC = 400;

export function detectaDuplicats(
  entitats: EntitatDedup[],
  arestes: ArestaDedup[],
  opts: { rebutjats?: Set<string>; nomsPer?: Map<string, string> } = {}
): ParellDuplicat[] {
  const rebutjats = opts.rebutjats ?? new Set<string>();
  const perId = new Map(entitats.map((e) => [e.id, e]));

  // Veïns (no dirigits)
  const veins = new Map<string, Set<string>>();
  const afegeix = (x: string, y: string) => {
    let s = veins.get(x);
    if (!s) veins.set(x, (s = new Set()));
    s.add(y);
  };
  for (const a of arestes) {
    afegeix(a.origenId, a.destiId);
    afegeix(a.destiId, a.origenId);
  }
  const context = (x: string, y: string): { directe: string[]; dosSalts: boolean } => {
    const vx = veins.get(x) ?? new Set<string>();
    const vy = veins.get(y) ?? new Set<string>();
    const directe = [...vx].filter((v) => vy.has(v));
    if (directe.length) return { directe, dosSalts: true };
    // A 2 salts: un veí de x és veí d'un veí de y
    for (const v of vx) {
      const vv = veins.get(v);
      if (!vv) continue;
      for (const w of vy) if (vv.has(w)) return { directe, dosSalts: true };
    }
    return { directe, dosSalts: false };
  };
  const nomDe = (id: string) => opts.nomsPer?.get(id) ?? perId.get(id)?.nom ?? id;

  const resultat: ParellDuplicat[] = [];
  const vistos = new Set<string>();
  const consideraParell = (x: EntitatDedup, y: EntitatDedup, fn: () => ParellDuplicat | null) => {
    const k = clauParell(x.id, y.id);
    if (vistos.has(k)) return;
    vistos.add(k);
    if (rebutjats.has(k)) return;
    if (x.identitatId && x.identitatId === y.identitatId) return;
    const p = fn();
    if (p) resultat.push(p);
  };

  // ── Persones: blocs per paraula canònica ────────────────────────────────────
  const persones = entitats.filter((e) => e.tipus === "PERSONA");
  const tokens = new Map(persones.map((p) => [p.id, [...new Set(tokensNom(p.nom).map(tokenCanonic))]]));
  const blocs = new Map<string, string[]>();
  for (const p of persones) for (const t of tokens.get(p.id)!) {
    if (t.length < 2) continue;
    let l = blocs.get(t);
    if (!l) blocs.set(t, (l = []));
    l.push(p.id);
  }
  // Parells que comparteixen com a mínim 2 paraules canòniques (o 1 si un nom en té 2)
  const compartides = new Map<string, number>();
  for (const ids of blocs.values()) {
    if (ids.length < 2 || ids.length > MAX_BLOC) continue;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const k = clauParell(ids[i], ids[j]);
      compartides.set(k, (compartides.get(k) ?? 0) + 1);
    }
  }
  for (const [k, n] of compartides) {
    const [ia, ib] = k.split("|");
    const x = perId.get(ia)!;
    const y = perId.get(ib)!;
    const minParaules = Math.min(tokens.get(ia)!.length, tokens.get(ib)!.length);
    if (n < Math.min(2, minParaules)) continue;
    consideraParell(x, y, () => {
      const c = comparaNoms(x.nom, y.nom);
      if (!c) return null;
      const ctx = context(x.id, y.id);
      const bonus = ctx.directe.length ? 0.1 : ctx.dosSalts ? 0.05 : 0;
      const motius: string[] = [];
      if (c.metode === "EXACTE") motius.push("Mateixes paraules en un altre ordre");
      else if (c.metode === "VARIANT") motius.push("Variant del nom de pila");
      else motius.push(`Noms semblants (${Math.round(c.puntuacio * 100)} %)`);
      if (ctx.directe.length) motius.push(`${ctx.directe.length === 1 ? "Empresa" : `${ctx.directe.length} empreses`} en comú: ${ctx.directe.slice(0, 3).map(nomDe).join(", ")}`);
      else if (ctx.dosSalts) motius.push("Vinculats a empreses relacionades (2 salts)");

      if (c.metode === "EXACTE") {
        const auto = c.paraules >= 3 || ctx.dosSalts;
        return { a: x.id < y.id ? x.id : y.id, b: x.id < y.id ? y.id : x.id, puntuacio: auto ? 1 : 0.9, metode: "EXACTE", auto, motius };
      }
      if (c.metode === "VARIANT") {
        const auto = ctx.dosSalts && c.paraules >= 2;
        return { a: x.id < y.id ? x.id : y.id, b: x.id < y.id ? y.id : x.id, puntuacio: Math.min(1, 0.92 + bonus), metode: "VARIANT", auto, motius };
      }
      const p = Math.min(0.99, c.puntuacio + bonus);
      if (p < 0.88 || c.exactes < c.paraules - 1 || c.paraules < 2) return null;
      return { a: x.id < y.id ? x.id : y.id, b: x.id < y.id ? y.id : x.id, puntuacio: p, metode: "DIFUS", auto: false, motius };
    });
  }

  // ── Empreses: CIF i nom sense forma jurídica ────────────────────────────────
  const empreses = entitats.filter((e) => e.tipus === "EMPRESA");
  const perCif = new Map<string, EntitatDedup[]>();
  const perNom = new Map<string, EntitatDedup[]>();
  for (const e of empreses) {
    const cif = normalitzaCif(e.cif);
    if (cif) (perCif.get(cif) ?? perCif.set(cif, []).get(cif)!).push(e);
    const n = clauEmpresa(e.nom);
    if (n.length >= 4) (perNom.get(n) ?? perNom.set(n, []).get(n)!).push(e);
  }
  for (const [cif, l] of perCif) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const [x, y] = [l[i], l[j]];
    consideraParell(x, y, () => ({ a: x.id < y.id ? x.id : y.id, b: x.id < y.id ? y.id : x.id, puntuacio: 1, metode: "CIF", auto: true, motius: [`Mateix CIF (${cif})`] }));
  }
  for (const l of perNom.values()) {
    if (l.length > MAX_BLOC) continue;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const [x, y] = [l[i], l[j]];
      const cx = normalitzaCif(x.cif);
      const cy = normalitzaCif(y.cif);
      if (cx && cy && cx !== cy) continue; // dues societats diferents amb el mateix nom
      consideraParell(x, y, () => ({
        a: x.id < y.id ? x.id : y.id, b: x.id < y.id ? y.id : x.id, puntuacio: 0.85, metode: "NOM_EMPRESA", auto: false,
        motius: ["Mateix nom amb una altra forma jurídica o grafia"],
      }));
    }
  }

  return resultat.sort((p, q) => q.puntuacio - p.puntuacio);
}

/** Agrupa parells en grups connexos (union-find). Retorna només grups de 2 o més. */
export function agrupa(parells: { a: string; b: string }[]): string[][] {
  const pare = new Map<string, string>();
  const arrel = (x: string): string => {
    let r = x;
    while (pare.has(r) && pare.get(r) !== r) r = pare.get(r)!;
    let y = x;
    while (pare.has(y) && pare.get(y) !== r) {
      const n = pare.get(y)!;
      pare.set(y, r);
      y = n;
    }
    return r;
  };
  for (const { a, b } of parells) {
    if (!pare.has(a)) pare.set(a, a);
    if (!pare.has(b)) pare.set(b, b);
    const ra = arrel(a);
    const rb = arrel(b);
    if (ra !== rb) pare.set(rb, ra);
  }
  const grups = new Map<string, string[]>();
  for (const x of pare.keys()) {
    const r = arrel(x);
    (grups.get(r) ?? grups.set(r, []).get(r)!).push(x);
  }
  return [...grups.values()].filter((g) => g.length > 1);
}
