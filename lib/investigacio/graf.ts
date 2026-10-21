/**
 * Graf d'una investigació i anàlisis (funcions pures, compartides client/servidor).
 *
 * El graf es construeix per IDENTITAT: les entitats fusionades (la mateixa persona amb
 * slugs diferents) són un sol node, i els seus vincles s'agreguen.
 */

import { categoriaCarrec, pesCarrec } from "./carrecs";
import { normalitza } from "./noms";

export interface CarrecAresta {
  carrec: string;
  actiu: boolean;
  desde: string | null;
  fins: string | null;
  mandats: number;
}

export interface NodeGraf {
  /** entitatId, o «i:<identitatId>» si agrupa diverses entitats */
  id: string;
  entitatIds: string[];
  slugs: string[];
  nom: string;
  /** Altres formes del nom (identitats fusionades) */
  variants: string[];
  tipus: "EMPRESA" | "PERSONA";
  nivell: number;
  origen: boolean;
  robinson: boolean;
  /** Estat al rastreig (PENDENT/FET/FULLA/ERROR...) */
  estat: string;
  ocult: boolean;
  estatEmpresa: string | null;
  cif: string | null;
  municipi: string | null;
  provincia: string | null;
  adreca: string | null;
  codiPostal: string | null;
  capitalEur: number | null;
  marques: string[];
  grau: number;
}

export interface ArestaGraf {
  id: string;
  /** Qui ocupa el càrrec */
  source: string;
  /** Empresa */
  target: string;
  carrecs: CarrecAresta[];
  actiu: boolean;
  pes: number;
}

export interface Graf {
  nodes: NodeGraf[];
  arestes: ArestaGraf[];
}

// ─── Construcció ───────────────────────────────────────────────────────────────

export interface EntitatEntrada {
  id: string;
  slug: string;
  nom: string;
  tipus: "EMPRESA" | "PERSONA";
  identitatId: string | null;
  identitatNom?: string | null;
  robinson: boolean;
  estatEmpresa: string | null;
  cif: string | null;
  municipi: string | null;
  provincia: string | null;
  adreca: string | null;
  codiPostal: string | null;
  capitalEur: number | null;
  nivell: number;
  estat: string;
  ocult: boolean;
  marques: string[];
}

export interface EnllacEntrada {
  id: string;
  origenId: string;
  destiId: string;
  carrec: string;
  actiu: boolean;
  desde: string | null;
  fins: string | null;
  mandats: number;
}

export function construeixGraf(entitats: EntitatEntrada[], enllacos: EnllacEntrada[], origenId: string | null, opts: { fusionar?: boolean } = {}): Graf {
  const fusionar = opts.fusionar !== false;
  const nodeDe = new Map<string, string>();
  const nodes = new Map<string, NodeGraf>();
  for (const e of entitats) {
    const id = fusionar && e.identitatId ? `i:${e.identitatId}` : e.id;
    nodeDe.set(e.id, id);
    const n = nodes.get(id);
    if (!n) {
      nodes.set(id, {
        id, entitatIds: [e.id], slugs: [e.slug], nom: (fusionar && e.identitatNom) || e.nom, variants: [e.nom], tipus: e.tipus, nivell: e.nivell,
        origen: e.id === origenId, robinson: e.robinson, estat: e.estat, ocult: e.ocult, estatEmpresa: e.estatEmpresa, cif: e.cif,
        municipi: e.municipi, provincia: e.provincia, adreca: e.adreca, codiPostal: e.codiPostal, capitalEur: e.capitalEur, marques: [...e.marques], grau: 0,
      });
    } else {
      n.entitatIds.push(e.id);
      n.slugs.push(e.slug);
      if (!n.variants.includes(e.nom)) n.variants.push(e.nom);
      n.nivell = Math.min(n.nivell, e.nivell);
      n.origen ||= e.id === origenId;
      n.robinson ||= e.robinson;
      n.ocult &&= e.ocult;
      n.cif ??= e.cif;
      n.municipi ??= e.municipi;
      n.provincia ??= e.provincia;
      n.adreca ??= e.adreca;
      n.codiPostal ??= e.codiPostal;
      n.capitalEur ??= e.capitalEur;
      n.estatEmpresa ??= e.estatEmpresa;
      for (const m of e.marques) if (!n.marques.includes(m)) n.marques.push(m);
      if (n.estat !== "FET" && e.estat === "FET") n.estat = "FET";
    }
  }
  for (const n of nodes.values()) if (n.variants.length === 1) n.variants = [];

  const arestes = new Map<string, ArestaGraf>();
  for (const l of enllacos) {
    const s = nodeDe.get(l.origenId);
    const t = nodeDe.get(l.destiId);
    if (!s || !t || s === t) continue;
    const id = `${s}>${t}`;
    let a = arestes.get(id);
    if (!a) arestes.set(id, (a = { id, source: s, target: t, carrecs: [], actiu: false, pes: 0 }));
    const prev = a.carrecs.find((c) => c.carrec === l.carrec);
    if (prev) {
      prev.actiu ||= l.actiu;
      prev.mandats += l.mandats;
      if (!prev.actiu && l.fins && (!prev.fins || dataOrd(l.fins) > dataOrd(prev.fins))) prev.fins = l.fins;
      if (l.actiu) prev.fins = null;
      if (l.desde && (!prev.desde || dataOrd(l.desde) < dataOrd(prev.desde))) prev.desde = l.desde;
    } else a.carrecs.push({ carrec: l.carrec, actiu: l.actiu, desde: l.desde, fins: l.actiu ? null : l.fins, mandats: l.mandats });
    a.actiu ||= l.actiu;
  }
  for (const a of arestes.values()) {
    a.carrecs.sort((x, y) => Number(y.actiu) - Number(x.actiu) || pesCarrec(y.carrec) - pesCarrec(x.carrec));
    a.pes = Math.max(...a.carrecs.map((c) => pesCarrec(c.carrec))) * (a.actiu ? 1 : 0.5);
    nodes.get(a.source)!.grau++;
    nodes.get(a.target)!.grau++;
  }
  return { nodes: [...nodes.values()], arestes: [...arestes.values()] };
}

/** «08/01/2025» o «2025-01-08» → «2025-01-08» per comparar */
export function dataOrd(d: string | null): string {
  if (!d) return "";
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : d;
}

// ─── Utilitats ─────────────────────────────────────────────────────────────────

function adjacencia(g: Graf, opts: { nomesActius?: boolean; ambOcults?: boolean } = {}) {
  const ocults = new Set(opts.ambOcults ? [] : g.nodes.filter((n) => n.ocult).map((n) => n.id));
  const adj = new Map<string, { vei: string; aresta: ArestaGraf }[]>();
  for (const n of g.nodes) if (!ocults.has(n.id)) adj.set(n.id, []);
  for (const a of g.arestes) {
    if (opts.nomesActius && !a.actiu) continue;
    if (!adj.has(a.source) || !adj.has(a.target)) continue;
    adj.get(a.source)!.push({ vei: a.target, aresta: a });
    adj.get(a.target)!.push({ vei: a.source, aresta: a });
  }
  return adj;
}

// ─── Camí més curt ─────────────────────────────────────────────────────────────

export interface Cami {
  nodes: string[];
  arestes: string[];
}

/** Camí més curt (BFS, no dirigit). Retorna null si no estan connectats. */
export function camiMesCurt(g: Graf, a: string, b: string, opts: { nomesActius?: boolean } = {}): Cami | null {
  const adj = adjacencia(g, { ...opts, ambOcults: true });
  if (!adj.has(a) || !adj.has(b)) return null;
  const pare = new Map<string, { node: string; aresta: string } | null>([[a, null]]);
  const cua = [a];
  while (cua.length) {
    const x = cua.shift()!;
    if (x === b) break;
    for (const { vei, aresta } of adj.get(x)!) {
      if (pare.has(vei)) continue;
      pare.set(vei, { node: x, aresta: aresta.id });
      cua.push(vei);
    }
  }
  if (!pare.has(b)) return null;
  const nodes = [b];
  const arestes: string[] = [];
  let cur = pare.get(b);
  while (cur) {
    nodes.push(cur.node);
    arestes.push(cur.aresta);
    cur = pare.get(cur.node);
  }
  return { nodes: nodes.reverse(), arestes: arestes.reverse() };
}

// ─── Consellers comuns (interlocking directorates) ─────────────────────────────

export interface ParellEmpreses {
  a: string;
  b: string;
  comuns: { id: string; nom: string; actiu: boolean }[];
}

/** Parells d'empreses amb ≥ minComuns administradors/càrrecs compartits */
export function consellersComuns(g: Graf, opts: { minComuns?: number; nomesActius?: boolean; nomesAdministracio?: boolean; limit?: number } = {}): ParellEmpreses[] {
  const min = opts.minComuns ?? 2;
  const perNode = new Map(g.nodes.map((n) => [n.id, n]));
  // titular → empreses
  const empresesDe = new Map<string, Map<string, boolean>>();
  for (const a of g.arestes) {
    if (opts.nomesActius && !a.actiu) continue;
    if (opts.nomesAdministracio && !a.carrecs.some((c) => categoriaCarrec(c.carrec) === "ADMINISTRACIO")) continue;
    if (perNode.get(a.source)?.ocult || perNode.get(a.target)?.ocult) continue;
    let m = empresesDe.get(a.source);
    if (!m) empresesDe.set(a.source, (m = new Map()));
    m.set(a.target, (m.get(a.target) ?? false) || a.actiu);
  }
  const parells = new Map<string, ParellEmpreses>();
  for (const [titular, empreses] of empresesDe) {
    const llista = [...empreses.keys()].sort();
    if (llista.length > 200) continue; // auditors i gestories amb centenars de clients
    for (let i = 0; i < llista.length; i++) for (let j = i + 1; j < llista.length; j++) {
      const k = `${llista[i]}|${llista[j]}`;
      let p = parells.get(k);
      if (!p) parells.set(k, (p = { a: llista[i], b: llista[j], comuns: [] }));
      p.comuns.push({ id: titular, nom: perNode.get(titular)?.nom ?? titular, actiu: !!(empreses.get(llista[i]) && empreses.get(llista[j])) });
    }
  }
  return [...parells.values()]
    .filter((p) => p.comuns.length >= min)
    .sort((x, y) => y.comuns.length - x.comuns.length)
    .slice(0, opts.limit ?? 100);
}

// ─── Centralitat ───────────────────────────────────────────────────────────────

export interface Centralitat {
  id: string;
  grau: number;
  /** Intermediació normalitzada 0..1 (Brandes; mostrejada per sobre de 1.500 nodes) */
  intermediacio: number;
}

export function centralitat(g: Graf, opts: { nomesActius?: boolean; mostres?: number } = {}): Centralitat[] {
  const adj = adjacencia(g, opts);
  const ids = [...adj.keys()];
  const n = ids.length;
  const bc = new Map(ids.map((id) => [id, 0]));
  const mostres = Math.min(n, opts.mostres ?? (n > 1500 ? 400 : n));
  // Fonts: totes, o una mostra determinista repartida
  const fonts = mostres >= n ? ids : ids.filter((_, i) => i % Math.ceil(n / mostres) === 0);
  for (const s of fonts) {
    const pila: string[] = [];
    const pred = new Map<string, string[]>();
    const sigma = new Map<string, number>([[s, 1]]);
    const dist = new Map<string, number>([[s, 0]]);
    const cua = [s];
    let cap = 0;
    while (cap < cua.length) {
      const v = cua[cap++];
      pila.push(v);
      for (const { vei: w } of adj.get(v)!) {
        if (!dist.has(w)) {
          dist.set(w, dist.get(v)! + 1);
          cua.push(w);
        }
        if (dist.get(w) === dist.get(v)! + 1) {
          sigma.set(w, (sigma.get(w) ?? 0) + sigma.get(v)!);
          (pred.get(w) ?? pred.set(w, []).get(w)!).push(v);
        }
      }
    }
    const delta = new Map<string, number>();
    while (pila.length) {
      const w = pila.pop()!;
      for (const v of pred.get(w) ?? []) delta.set(v, (delta.get(v) ?? 0) + (sigma.get(v)! / sigma.get(w)!) * (1 + (delta.get(w) ?? 0)));
      if (w !== s) bc.set(w, bc.get(w)! + (delta.get(w) ?? 0));
    }
  }
  const escala = n > 2 ? (n / fonts.length) / ((n - 1) * (n - 2)) : 0;
  return ids
    .map((id) => ({ id, grau: adj.get(id)!.length, intermediacio: bc.get(id)! * escala }))
    .sort((a, b) => b.intermediacio - a.intermediacio || b.grau - a.grau);
}

// ─── Comunitats (propagació d'etiquetes, determinista) ─────────────────────────

export function comunitats(g: Graf, iteracions = 20): Map<string, number> {
  const adj = adjacencia(g);
  const ids = [...adj.keys()].sort();
  const etiqueta = new Map(ids.map((id, i) => [id, i]));
  for (let it = 0; it < iteracions; it++) {
    let canvis = 0;
    for (const id of ids) {
      const pesos = new Map<number, number>();
      for (const { vei, aresta } of adj.get(id)!) {
        const e = etiqueta.get(vei)!;
        pesos.set(e, (pesos.get(e) ?? 0) + aresta.pes + 0.1);
      }
      if (!pesos.size) continue;
      const millor = [...pesos.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      if (millor !== etiqueta.get(id)) {
        etiqueta.set(id, millor);
        canvis++;
      }
    }
    if (!canvis) break;
  }
  // Renumera per mida
  const mides = new Map<number, number>();
  for (const e of etiqueta.values()) mides.set(e, (mides.get(e) ?? 0) + 1);
  const ordre = [...mides.entries()].sort((a, b) => b[1] - a[1]).map(([e]) => e);
  const nou = new Map(ordre.map((e, i) => [e, i]));
  return new Map([...etiqueta.entries()].map(([id, e]) => [id, nou.get(e)!]));
}

// ─── Senyals de risc ───────────────────────────────────────────────────────────

export type TipusSenyal =
  | "MULTIADMINISTRADOR"
  | "MATEIXA_ADRECA"
  | "CAPITAL_MINIM"
  | "EXTINGIDA"
  | "CONCURS"
  | "ADMINISTRADOR_EMPRESA"
  | "CONSELLERS_COMUNS"
  | "INTERMEDIARI";

export interface Senyal {
  tipus: TipusSenyal;
  /** 1 baixa · 2 mitjana · 3 alta */
  gravetat: 1 | 2 | 3;
  nodes: string[];
  titol: string;
  detall: string;
}

/**
 * Indicis que mereixen una mirada (no són proves): persones que administren moltes
 * empreses, diverses empreses al mateix domicili, capital mínim, societats que
 * administren altres societats, concursos i liquidacions, i parells d'empreses
 * amb el mateix consell.
 */
export function senyalsDeRisc(g: Graf): Senyal[] {
  const out: Senyal[] = [];
  const perNode = new Map(g.nodes.map((n) => [n.id, n]));
  const visibles = g.nodes.filter((n) => !n.ocult);

  // Persones (o societats) amb càrrec d'administració a moltes empreses
  const adminDe = new Map<string, Set<string>>();
  const concurs = new Set<string>();
  for (const a of g.arestes) {
    for (const c of a.carrecs) {
      const cat = categoriaCarrec(c.carrec);
      if (cat === "ADMINISTRACIO" && c.actiu) (adminDe.get(a.source) ?? adminDe.set(a.source, new Set()).get(a.source)!).add(a.target);
      if (cat === "LIQUIDACIO") concurs.add(a.target);
    }
  }
  for (const [id, emp] of adminDe) {
    const n = perNode.get(id);
    if (!n || n.ocult || emp.size < 5) continue;
    out.push({
      tipus: "MULTIADMINISTRADOR", gravetat: emp.size >= 15 ? 3 : emp.size >= 8 ? 2 : 1, nodes: [id, ...emp],
      titol: `${n.nom} administra ${emp.size} empreses vigents`,
      detall: "Molts càrrecs d'administració vigents en una sola persona poden indicar un testaferro, una gestoria o un grup d'empreses.",
    });
    if (n.tipus === "EMPRESA") {
      out.push({
        tipus: "ADMINISTRADOR_EMPRESA", gravetat: 1, nodes: [id, ...emp], titol: `La societat ${n.nom} administra altres societats`,
        detall: "Una persona jurídica com a administradora amaga qui pren realment les decisions.",
      });
    }
  }

  // Mateix domicili
  const perAdreca = new Map<string, string[]>();
  for (const n of visibles) {
    if (n.tipus !== "EMPRESA" || !n.adreca) continue;
    const k = `${normalitza(n.adreca)}|${n.codiPostal ?? ""}`;
    (perAdreca.get(k) ?? perAdreca.set(k, []).get(k)!).push(n.id);
  }
  for (const ids of perAdreca.values()) {
    if (ids.length < 3) continue;
    const n = perNode.get(ids[0])!;
    out.push({
      tipus: "MATEIXA_ADRECA", gravetat: ids.length >= 6 ? 3 : 2, nodes: ids,
      titol: `${ids.length} empreses al mateix domicili (${n.adreca}${n.municipi ? `, ${n.municipi}` : ""})`,
      detall: "Pot ser un domicili de gestoria o d'un grup, però també un indici de societats instrumentals.",
    });
  }

  for (const n of visibles) {
    if (n.tipus !== "EMPRESA") continue;
    if (n.capitalEur !== null && n.capitalEur > 0 && n.capitalEur <= 3100) {
      out.push({ tipus: "CAPITAL_MINIM", gravetat: 1, nodes: [n.id], titol: `${n.nom}: capital social de ${n.capitalEur.toLocaleString("ca-ES")} €`, detall: "Capital mínim legal o proper." });
    }
    if (n.estatEmpresa && !/activ/i.test(n.estatEmpresa)) {
      out.push({ tipus: "EXTINGIDA", gravetat: 1, nodes: [n.id], titol: `${n.nom}: ${n.estatEmpresa}`, detall: "Societat no activa." });
    }
    if (concurs.has(n.id)) {
      out.push({ tipus: "CONCURS", gravetat: 2, nodes: [n.id], titol: `${n.nom} té o ha tingut liquidadors o administració concursal`, detall: "En procés de liquidació o concurs de creditors." });
    }
  }

  for (const p of consellersComuns(g, { minComuns: 3, nomesActius: true, nomesAdministracio: true, limit: 30 })) {
    out.push({
      tipus: "CONSELLERS_COMUNS", gravetat: p.comuns.length >= 5 ? 3 : 2, nodes: [p.a, p.b, ...p.comuns.map((c) => c.id)],
      titol: `${perNode.get(p.a)?.nom} i ${perNode.get(p.b)?.nom} comparteixen ${p.comuns.length} administradors`,
      detall: p.comuns.map((c) => c.nom).join(", "),
    });
  }

  // Intermediaris: nodes que connecten parts del graf (intermediació alta)
  if (g.nodes.length >= 20) {
    for (const c of centralitat(g, { mostres: 300 }).slice(0, 5)) {
      if (c.intermediacio < 0.05) break;
      const n = perNode.get(c.id)!;
      out.push({
        tipus: "INTERMEDIARI", gravetat: c.intermediacio > 0.2 ? 2 : 1, nodes: [c.id],
        titol: `${n.nom} connecta parts del graf (intermediació ${(c.intermediacio * 100).toFixed(0)} %)`,
        detall: "Per aquest node passen molts dels camins més curts entre altres entitats.",
      });
    }
  }
  return out.sort((a, b) => b.gravetat - a.gravetat);
}
