/**
 * Atles (client) — capes temàtiques del mapa i les seves paletes, a partir del contracte
 * (`AtlesMapaFila`, lib/atles-contracte.ts). Mòdul PUR: sense React, testejat a
 * __tests__/atles-capes.test.ts.
 *
 * Principis (B-uiux §3):
 *  - Per defecte el mapa té un COLOR UNIFORME (capa "base"): només les capes temàtiques
 *    hi posen color. La coloració per vegueria és un interruptor opcional.
 *  - Escales seqüencials d'una sola tonalitat (lluminositat monotònica, aptes per a
 *    daltonisme) i, quan dues classes es podrien confondre, un PATRÓ (punts o ratlles):
 *    el color no és mai l'únic canal.
 *  - "Sense dades" sempre és el neutre #E8EDF3.
 */

import { ATLES_MASCARA, type AtlesEstatCandidaturaRef, type AtlesEstatRef, type AtlesMapaFila, type AtlesPermisos, type AtlesEleccioRef } from "@/lib/atles-contracte";

export type Patro = "punts" | "ratlles" | "creuat";

export interface ClasseCapa {
  id: string;
  nom: string;
  color: string;
  patro?: Patro;
  /** Color del patró (per defecte, fosc o clar segons el fons) */
  colorPatro?: string;
}

export type CapaId =
  | "base"
  | "estat"
  | "cap"
  | "llista"
  | "organ"
  | "regidors"
  | "joves"
  | "afiliats"
  | "prioritat"
  | "alertes"
  | "resultats"
  | "radar"
  | "activitat";

export const CAPA_PER_DEFECTE: CapaId = "base";

export const NEUTRE = "#E8EDF3";
/** Color estàndard uniforme dels municipis (capa base) */
export const COLOR_BASE = "#D5DEE8";
export const COLOR_FORA = "#EEF1F5";
const AMBRE = "#B7791F";

/** Context de classificació (catàlegs i permisos de la resposta /api/atles/mapa). */
export interface ContextCapa {
  estats: AtlesEstatRef[];
  estatsCandidatura: AtlesEstatCandidaturaRef[];
  eleccioResultats: AtlesEleccioRef | null;
  permisos: AtlesPermisos | null;
  /** Cert si la resposta no porta militància (totes les files a -1: sense permís) */
  senseMilitancia: boolean;
}

export const CONTEXT_BUIT: ContextCapa = { estats: [], estatsCandidatura: [], eleccioResultats: null, permisos: null, senseMilitancia: false };

/** Context de les capes a partir de la resposta de /api/atles/mapa. */
export function contextDeMapa(r: {
  estats: AtlesEstatRef[];
  estatsCandidatura: AtlesEstatCandidaturaRef[];
  eleccioResultats: AtlesEleccioRef | null;
  permisos: AtlesPermisos;
  files: ReadonlyArray<AtlesMapaFila>;
} | null | undefined): ContextCapa {
  if (!r) return CONTEXT_BUIT;
  return {
    estats: r.estats,
    estatsCandidatura: r.estatsCandidatura,
    eleccioResultats: r.eleccioResultats,
    permisos: r.permisos,
    senseMilitancia: r.files.length > 0 && r.files.every((f) => f[20] === 1 || f[12] === ATLES_MASCARA.SENSE_PERMIS),
  };
}

export type TipusAgregat = "pct" | "suma" | "mitjana";

export interface DefCapa {
  id: CapaId;
  nom: string;
  /** Nom curt per a xips i llegenda */
  curt: string;
  descripcio: string;
  /** Classes per a un context donat (les d'estat venen del catàleg) */
  classes: (ctx: ContextCapa) => ClasseCapa[];
  /** Índex de classe d'una fila; -1 = sense dades */
  classifica: (f: AtlesMapaFila, ctx: ContextCapa) => number;
  /** Text del valor per al tooltip i l'aria-label */
  valor: (f: AtlesMapaFila, ctx: ContextCapa) => string;
  /** Contorn vermell de "forat estratègic" (prioritat alta sense cap de llista) */
  contorn?: (f: AtlesMapaFila) => boolean;
  /** Si la capa no es pot veure, el motiu (sense permís) */
  bloquejada?: (ctx: ContextCapa) => string | null;
  /** Agregació per a la vista per comarca/vegueria */
  agregat: null | {
    tipus: TipusAgregat;
    nom: string;
    /** Valor de la unitat (null = s'ignora) i pes (per a les mitjanes ponderades) */
    metrica: (f: AtlesMapaFila, ctx: ContextCapa) => number | null;
    rampa: [string, string, string, string, string];
  };
  /** Avís que acompanya la llegenda */
  nota?: string;
}

const rampaBlau: [string, string, string, string, string] = [NEUTRE, "#C6DAF0", "#7FA9D6", "#2F6DB5", "#0A3A63"];
const rampaTeal: [string, string, string, string, string] = [NEUTRE, "#B7E3DC", "#4DB6AC", "#00897B", "#00574B"];
const rampaVioleta: [string, string, string, string, string] = [NEUTRE, "#E3D9F5", "#B79EE3", "#7E57C2", "#4527A0"];
const rampaCian: [string, string, string, string, string] = [NEUTRE, "#CFF1F7", "#7DD3E6", "#22A9C9", "#0B6E86"];
const rampaAmbre: [string, string, string, string, string] = [NEUTRE, "#FDE7B0", "#F2A33A", "#D9731A", "#9A3412"];
const rampaTaronja: [string, string, string, string, string] = [NEUTRE, "#FDE4CF", "#F8B98B", "#E07B39", "#9A3412"];
const rampaIndi: [string, string, string, string, string] = [NEUTRE, "#E0E7FF", "#A5B4FC", "#6366F1", "#312E81"];

/** Classes de 5 trams per a comptadors (0 · 1 · 2 · 3-4 · 5+ o similars). */
function trams(rampa: string[], noms: string[]): ClasseCapa[] {
  return noms.map((nom, i) => ({ id: `t${i}`, nom, color: rampa[i] }));
}

const fmtPct = (n: number) => `${n.toLocaleString("ca-ES", { maximumFractionDigits: 1 })} %`;

/** Comptador amb la codificació de la tupla (-1 sense permís, -2 emmascarat). */
export function textComptador(v: number, llindar = 3): string {
  if (v === ATLES_MASCARA.SENSE_PERMIS) return "Sense permís";
  if (v === ATLES_MASCARA.EMMASCARAT) return `<${llindar}`;
  return v.toLocaleString("ca-ES");
}

export const CAPES: DefCapa[] = [
  {
    id: "base",
    nom: "Cap capa (color uniforme)",
    curt: "Uniforme",
    descripcio: "Tots els municipis amb el mateix color. Tria una capa per acolorir el mapa amb dades.",
    classes: () => [{ id: "m", nom: "Municipi", color: COLOR_BASE }],
    classifica: () => 0,
    valor: () => "",
    agregat: null,
  },
  {
    id: "estat",
    nom: "Estat d'implantació",
    curt: "Implantació",
    descripcio: "Escala del catàleg d'estats (calculat a partir de les dades o fixat a mà).",
    classes: (ctx) =>
      ctx.estats.map((e, i) => ({
        id: e.clau,
        nom: e.nom,
        color: e.color || rampaBlau[Math.min(4, i)],
        // Els estats intermedis porten punts perquè dues tonalitats veïnes no es confonguin
        ...(i > 0 && i % 2 === 1 && ctx.estats.length > 5 ? { patro: "punts" as Patro } : {}),
      })),
    classifica: (f, ctx) => (f[1] >= 0 && f[1] < ctx.estats.length ? f[1] : -1),
    valor: (f, ctx) => {
      const e = ctx.estats[f[1]];
      return e ? `${e.nom}${f[2] ? " (fixat a mà)" : ""}` : "Sense dades";
    },
    agregat: {
      tipus: "pct",
      nom: "% de municipis amb presència",
      metrica: (f, ctx) => (f[1] < 0 ? null : ctx.estats[f[1]]?.presencia ? 100 : 0),
      rampa: rampaBlau,
    },
  },
  {
    id: "cap",
    nom: "Cap de llista",
    curt: "Cap de llista",
    descripcio: "Candidatura de l'elecció activa: cap de llista designat o confirmat.",
    classes: () => [
      { id: "no", nom: "Sense cap de llista", color: NEUTRE },
      { id: "prov", nom: "Designat (per confirmar)", color: "#7FA9D6", patro: "punts" },
      { id: "conf", nom: "Confirmat", color: "#0A3A63" },
    ],
    classifica: (f) => f[4],
    valor: (f) => ["Sense cap de llista", "Cap de llista designat, per confirmar", "Cap de llista confirmat"][f[4]] ?? "",
    contorn: (f) => f[3] === 1 && f[4] === 0,
    agregat: { tipus: "pct", nom: "% de municipis amb cap de llista", metrica: (f) => (f[4] > 0 ? 100 : 0), rampa: rampaBlau },
    nota: "Contorn vermell: prioritat alta sense cap de llista.",
  },
  {
    id: "llista",
    nom: "Completesa de llista",
    curt: "Llista",
    descripcio: "Percentatge de titulars coberts sobre la mida del ple (LOREG art. 179).",
    classes: () => [
      { id: "cap", nom: "Sense candidats", color: NEUTRE },
      { id: "baix", nom: "1 – 49 %", color: "#C6DAF0" },
      { id: "mig", nom: "50 – 99 %", color: "#5B8FCB", patro: "punts" },
      { id: "complet", nom: "Llista completa", color: "#0A3A63" },
    ],
    classifica: (f) => (f[6] <= 0 ? 0 : f[6] < 50 ? 1 : f[6] < 100 ? 2 : 3),
    valor: (f) => (f[7] ? `${fmtPct(f[6])} dels ${f[7]} titulars` : fmtPct(f[6])),
    agregat: { tipus: "pct", nom: "% de llistes completes", metrica: (f) => (f[6] >= 100 ? 100 : 0), rampa: rampaBlau },
  },
  {
    id: "organ",
    nom: "Comitè local",
    curt: "Comitè",
    descripcio: "Salut de l'òrgan local: provisional, amb càrrecs obligatoris vacants, complet o amb el mandat caducat.",
    classes: () => [
      { id: "sense", nom: "Sense comitè", color: NEUTRE },
      { id: "prov", nom: "Provisional", color: "#B7E3DC", patro: "punts" },
      { id: "vacants", nom: "Amb vacants", color: "#4DB6AC" },
      { id: "complet", nom: "Complet", color: "#00574B" },
      { id: "caducat", nom: "Mandat caducat", color: "#B7E3DC", patro: "ratlles", colorPatro: AMBRE },
    ],
    classifica: (f) => f[8],
    valor: (f) => {
      const n = ["Sense comitè", "Comitè provisional", "Comitè amb vacants", "Comitè complet", "Comitè amb el mandat caducat"][f[8]] ?? "";
      return f[9] >= 0 && f[8] > 0 ? `${n} · ${f[9]} % dels càrrecs obligatoris` : n;
    },
    agregat: { tipus: "pct", nom: "% de municipis amb comitè", metrica: (f) => (f[8] >= 2 ? 100 : 0), rampa: rampaTeal },
  },
  {
    id: "regidors",
    nom: "Regidors",
    curt: "Regidors",
    descripcio: "Regidors propis vigents. Govern i alcaldia es mostren al detall.",
    classes: () => trams(rampaVioleta, ["Cap", "1", "2", "3 – 4", "5 o més"]),
    classifica: (f) => (f[10] <= 0 ? 0 : f[10] === 1 ? 1 : f[10] === 2 ? 2 : f[10] <= 4 ? 3 : 4),
    valor: (f) => {
      const n = f[10] === 1 ? "1 regidor/a" : `${f[10]} regidors`;
      return f[11] === 2 ? `${n} · alcaldia` : f[11] === 1 ? `${n} · al govern` : n;
    },
    agregat: { tipus: "suma", nom: "Regidors", metrica: (f) => Math.max(0, f[10]), rampa: rampaVioleta },
  },
  {
    id: "joves",
    nom: "Militants joves",
    curt: "Joves",
    descripcio: "Militants del Jovent per municipi. Els valors petits poden aparèixer emmascarats (<3).",
    classes: () => trams(rampaCian, ["Cap", "1 – 2 (o <3)", "3 – 4", "5 – 9", "10 o més"]),
    classifica: (f) => classeComptador(f[12]),
    valor: (f) => `${textComptador(f[12])} militants joves`,
    bloquejada: (ctx) => (ctx.senseMilitancia ? "Cal permís per veure la militància" : null),
    agregat: { tipus: "suma", nom: "Militants joves", metrica: (f) => (f[12] > 0 ? f[12] : null), rampa: rampaCian },
    nota: "Per privacitat, els comptadors inferiors al llindar es mostren com a «<3».",
  },
  {
    id: "afiliats",
    nom: "Afiliats",
    curt: "Afiliats",
    descripcio: "Afiliats agregats per municipi (mai dades individuals).",
    classes: () => trams(rampaCian, ["Cap", "1 – 2 (o <3)", "3 – 4", "5 – 9", "10 o més"]),
    classifica: (f) => classeComptador(f[13]),
    valor: (f) => `${textComptador(f[13])} afiliats`,
    bloquejada: (ctx) => (ctx.senseMilitancia ? "Cal permís per veure la militància" : null),
    agregat: { tipus: "suma", nom: "Afiliats", metrica: (f) => (f[13] > 0 ? f[13] : null), rampa: rampaCian },
    nota: "Per privacitat, els comptadors inferiors al llindar es mostren com a «<3».",
  },
  {
    id: "prioritat",
    nom: "Prioritat i objectiu",
    curt: "Prioritat",
    descripcio: "Prioritat territorial. Ratllat: objectiu vençut.",
    classes: () => [
      { id: "cap", nom: "Sense prioritat", color: NEUTRE },
      { id: "baixa", nom: "Baixa", color: "#FDE7B0" },
      { id: "mitjana", nom: "Mitjana", color: "#F2A33A" },
      { id: "alta", nom: "Alta", color: "#C2410C" },
      { id: "vencut", nom: "Objectiu vençut", color: "#F2A33A", patro: "ratlles", colorPatro: "#7C2D12" },
    ],
    classifica: (f) => (f[17] === 3 ? 4 : f[3] === 1 ? 3 : f[3] === 2 ? 2 : f[3] === 3 ? 1 : 0),
    valor: (f) => {
      const p = ["Sense prioritat", "Prioritat alta", "Prioritat mitjana", "Prioritat baixa"][f[3]] ?? "";
      const o = ["", " · objectiu en curs", " · objectiu assolit", " · objectiu vençut"][f[17]] ?? "";
      return p + o;
    },
    contorn: (f) => f[3] === 1 && f[4] === 0,
    agregat: { tipus: "suma", nom: "Municipis de prioritat alta", metrica: (f) => (f[3] === 1 ? 1 : 0), rampa: rampaAmbre },
    nota: "Contorn vermell: prioritat alta sense cap de llista.",
  },
  {
    id: "alertes",
    nom: "Alertes",
    curt: "Alertes",
    descripcio: "Alertes obertes per municipi, segons la severitat més alta.",
    classes: () => [
      { id: "cap", nom: "Sense alertes", color: NEUTRE },
      { id: "info", nom: "Informació", color: "#BAE6FD" },
      { id: "avis", nom: "Avís", color: "#F2A33A", patro: "punts", colorPatro: "#7C2D12" },
      { id: "critica", nom: "Crítica", color: "#B91C1C", patro: "ratlles", colorPatro: "#FFFFFF" },
    ],
    classifica: (f) => f[15],
    valor: (f) => (f[14] === 0 ? "Sense alertes" : `${f[14]} ${f[14] === 1 ? "alerta oberta" : "alertes obertes"}`),
    agregat: { tipus: "suma", nom: "Alertes obertes", metrica: (f) => f[14], rampa: rampaAmbre },
  },
  {
    id: "resultats",
    nom: "Resultats electorals",
    curt: "Resultats",
    descripcio: "Percentatge de vot de l'elecció de referència.",
    classes: () => [
      { id: "cap", nom: "Sense dades", color: NEUTRE },
      { id: "r1", nom: "Menys del 2 %", color: rampaTaronja[1] },
      { id: "r2", nom: "2 – 5 %", color: rampaTaronja[2] },
      { id: "r3", nom: "5 – 10 %", color: rampaTaronja[3] },
      { id: "r4", nom: "10 % o més", color: rampaTaronja[4] },
    ],
    classifica: (f) => (f[19] < 0 ? -1 : f[19] < 20 ? 1 : f[19] < 50 ? 2 : f[19] < 100 ? 3 : 4),
    valor: (f, ctx) => (f[19] < 0 ? "Sense resultats" : `${fmtPct(f[19] / 10)} de vot${ctx.eleccioResultats ? ` (${ctx.eleccioResultats.nom})` : ""}`),
    agregat: { tipus: "mitjana", nom: "% de vot mitjà", metrica: (f) => (f[19] < 0 ? null : f[19] / 10), rampa: rampaTaronja },
  },
  {
    id: "radar",
    nom: "Radar d'oportunitat",
    curt: "Radar",
    descripcio: "Puntuació territorial (població, vot, veïns forts, militància). No perfila persones.",
    classes: () => trams(rampaIndi, ["0 – 19", "20 – 39", "40 – 59", "60 – 79", "80 – 100"]),
    classifica: (f) => Math.min(4, Math.max(0, Math.floor(f[18] / 20))),
    valor: (f) => `Oportunitat ${Math.round(f[18])}/100`,
    agregat: { tipus: "mitjana", nom: "Radar mitjà", metrica: (f) => f[18], rampa: rampaIndi },
    nota: "Indicador agregat per territori: no fa servir dades de votants.",
  },
  {
    id: "activitat",
    nom: "Activitat recent",
    curt: "Activitat",
    descripcio: "Dies des de l'última activitat registrada (reunió, acte, nota…).",
    classes: () => [
      { id: "mai", nom: "Cap activitat", color: NEUTRE },
      { id: "a180", nom: "Fa més de 180 dies", color: "#C6DAF0", patro: "ratlles", colorPatro: AMBRE },
      { id: "a90", nom: "91 – 180 dies", color: "#7FA9D6" },
      { id: "a30", nom: "31 – 90 dies", color: "#2F6DB5" },
      { id: "recent", nom: "Últims 30 dies", color: "#0A3A63" },
    ],
    classifica: (f) => (f[16] < 0 ? 0 : f[16] <= 30 ? 4 : f[16] <= 90 ? 3 : f[16] <= 180 ? 2 : 1),
    valor: (f) => (f[16] < 0 ? "Sense activitat registrada" : f[16] === 0 ? "Activitat avui" : `Última activitat fa ${f[16]} ${f[16] === 1 ? "dia" : "dies"}`),
    agregat: { tipus: "pct", nom: "% amb activitat en 90 dies", metrica: (f) => (f[16] >= 0 && f[16] <= 90 ? 100 : 0), rampa: rampaBlau },
  },
];

function classeComptador(v: number): number {
  if (v === ATLES_MASCARA.EMMASCARAT) return 1;
  if (v < 0) return -1;
  return v === 0 ? 0 : v <= 2 ? 1 : v <= 4 ? 2 : v <= 9 ? 3 : 4;
}

export const CAPA_PER_ID: ReadonlyMap<CapaId, DefCapa> = new Map(CAPES.map((c) => [c.id, c]));

export function capaValida(id: string | null | undefined): CapaId {
  return id && CAPA_PER_ID.has(id as CapaId) ? (id as CapaId) : CAPA_PER_DEFECTE;
}

export function defCapa(id: CapaId): DefCapa {
  return CAPA_PER_ID.get(id) ?? CAPES[0];
}

// ─── Agregació (vista per comarca o vegueria) ────────────────────────────────

export interface ResultatAgregat {
  valor: number | null;
  unitats: number;
}

/** Agrega les files d'un grup segons la capa (percentatge, suma o mitjana ponderada per població). */
export function agrega(capa: DefCapa, files: ReadonlyArray<{ fila: AtlesMapaFila; pob: number | null }>, ctx: ContextCapa): ResultatAgregat {
  const a = capa.agregat;
  if (!a) return { valor: null, unitats: files.length };
  let suma = 0;
  let pes = 0;
  let n = 0;
  for (const { fila, pob } of files) {
    if (fila[20] === 1) continue;
    const v = a.metrica(fila, ctx);
    if (v === null || Number.isNaN(v)) continue;
    n++;
    if (a.tipus === "suma") suma += v;
    else if (a.tipus === "pct") {
      suma += v;
      pes += 1;
    } else {
      const w = Math.max(1, pob ?? 1);
      suma += v * w;
      pes += w;
    }
  }
  if (n === 0) return { valor: null, unitats: files.length };
  return { valor: a.tipus === "suma" ? suma : pes > 0 ? suma / pes : null, unitats: files.length };
}

/** Classes per als agregats (5 trams segons el tipus). */
export function classesAgregat(capa: DefCapa): ClasseCapa[] {
  const a = capa.agregat;
  if (!a) return [{ id: "m", nom: "Sense dades", color: COLOR_BASE }];
  const noms =
    a.tipus === "pct"
      ? ["0 %", "1 – 9 %", "10 – 24 %", "25 – 49 %", "50 % o més"]
      : a.tipus === "suma"
        ? ["Cap", "1 – 2", "3 – 9", "10 – 24", "25 o més"]
        : capa.id === "radar"
          ? ["0 – 19", "20 – 39", "40 – 59", "60 – 79", "80 – 100"]
          : ["Menys del 2 %", "2 – 5 %", "5 – 10 %", "10 – 20 %", "20 % o més"];
  return noms.map((nom, i) => ({ id: `g${i}`, nom, color: a.rampa[i] }));
}

export function classificaAgregat(capa: DefCapa, valor: number | null): number {
  const a = capa.agregat;
  if (!a || valor === null) return -1;
  const v = valor;
  if (a.tipus === "pct") return v <= 0 ? 0 : v < 10 ? 1 : v < 25 ? 2 : v < 50 ? 3 : 4;
  if (a.tipus === "suma") return v <= 0 ? 0 : v <= 2 ? 1 : v <= 9 ? 2 : v <= 24 ? 3 : 4;
  if (capa.id === "radar") return Math.min(4, Math.max(0, Math.floor(v / 20)));
  return v < 2 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4;
}

export function textAgregat(capa: DefCapa, valor: number | null): string {
  const a = capa.agregat;
  if (!a) return "";
  if (valor === null) return "Sense dades";
  if (a.tipus === "pct") return `${Math.round(valor)} %`;
  if (a.tipus === "suma") return valor.toLocaleString("ca-ES");
  return capa.id === "radar" ? `${Math.round(valor)}/100` : fmtPct(valor);
}

// ─── Colors per vegueria (interruptor opcional «Mostra vegueries») ───────────

/**
 * Paleta categòrica de les vegueries, inspirada en TERRITORI_COLORS del Jovent però
 * suavitzada perquè els límits i la selecció hi destaquin. Les parelles que es poden
 * confondre en daltonisme verd-vermell porten patró.
 */
export const COLORS_VEGUERIA: Record<string, ClasseCapa> = {
  "00": { id: "00", nom: "Val d'Aran", color: "#D8C7EE", patro: "punts", colorPatro: "#6D28D9" },
  "01": { id: "01", nom: "Barcelona", color: "#A9C4E2" },
  "02": { id: "02", nom: "Girona", color: "#9FD7E2" },
  "03": { id: "03", nom: "Lleida", color: "#F0B8B0", patro: "ratlles", colorPatro: "#9F1239" },
  "04": { id: "04", nom: "Camp de Tarragona", color: "#F4D29C" },
  "05": { id: "05", nom: "Terres de l'Ebre", color: "#B5DDB0", patro: "punts", colorPatro: "#166534" },
  "06": { id: "06", nom: "Alt Pirineu", color: "#CDB8E8" },
  "07": { id: "07", nom: "Catalunya Central", color: "#C8C2F0", patro: "ratlles", colorPatro: "#4338CA" },
  "08": { id: "08", nom: "Penedès", color: "#E9D3B5" },
};

/** Id estable del patró SVG d'una classe (per a `fill="url(#…)"`). */
export function idPatro(prefix: string, c: ClasseCapa): string {
  return `${prefix}-${c.patro}-${c.color.replace("#", "")}-${(c.colorPatro ?? "").replace("#", "")}`;
}

/** Color del patró per defecte: fosc sobre fons clars i blanc sobre fons foscos. */
export function colorPatroPerDefecte(c: ClasseCapa): string {
  if (c.colorPatro) return c.colorPatro;
  const hex = c.color.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? "#0D1B2A" : "#FFFFFF";
}

/** Color de text llegible sobre un fons (per a les insígnies amb el color del catàleg). */
export function textSobre(color: string): string {
  const hex = color.replace("#", "");
  if (hex.length < 6) return "#0D1B2A";
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? "#0D1B2A" : "#FFFFFF";
}
