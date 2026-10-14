/**
 * Atles (fitxes i gestió) — format i etiquetes en català (pur, sense React).
 */

import type {
  AtlesActivitatTipus,
  AtlesAmbitTipus,
  AtlesCandidatEstat,
  AtlesCarrecEstat,
  AtlesCategoriaCarrec,
  AtlesComptador,
  AtlesEleccioTipus,
  AtlesGestioAlerta,
  AtlesImportTipus,
  AtlesNivell,
  AtlesObjectiuTipus,
  AtlesOrganEstat,
  AtlesPrioritat,
  AtlesRegidorEstat,
  AtlesSeveritat,
  AtlesSexe,
} from "@/lib/atles-contracte";

const NUM = new Intl.NumberFormat("ca-ES");
const DEC1 = new Intl.NumberFormat("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 47040 → "47.040" (l'Intl de "ca" no agrupa els de 4 xifres: ho forcem). */
export function nombre(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = NUM.format(n);
  return Math.abs(n) >= 1000 && Math.abs(n) < 10000 && !/\./.test(s) ? s.replace(/^(-?\d)(\d{3})/, "$1.$2") : s;
}

export function decimal(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return DEC1.format(n);
}

export function pct(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${decimals ? DEC1.format(n) : Math.round(n)} %`;
}

/** Comptador que pot venir emmascarat ("<3"). */
export function comptador(c: AtlesComptador | null | undefined): string {
  if (c === null || c === undefined) return "—";
  if (typeof c === "string") return `menys de ${c.slice(1)}`;
  return nombre(c);
}

export const esEmmascarat = (c: AtlesComptador | null | undefined) => typeof c === "string";

function aData(s: string | Date): Date {
  if (s instanceof Date) return s;
  return new Date(s.length === 10 ? `${s}T12:00:00` : s);
}

/** "13/10/2026" */
export function data(s: string | null | undefined): string {
  if (!s) return "—";
  const d = aData(s);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** "13 d’oct. 2026" → usem forma llarga clara: "13 d'octubre de 2026" */
export function dataLlarga(s: string | null | undefined): string {
  if (!s) return "—";
  const d = aData(s);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" });
}

/** "03/2025" */
export function mesAny(s: string | null | undefined): string {
  if (!s) return "—";
  const d = aData(s);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export function dataHora(s: string | null | undefined): string {
  if (!s) return "—";
  const d = aData(s);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Temps relatiu: "fa 3 dies", "d'aquí a 2 mesos", "avui". */
export function relatiu(s: string | Date | null | undefined, ara: Date = new Date()): string {
  if (!s) return "—";
  const d = aData(s);
  if (Number.isNaN(d.getTime())) return "—";
  const segons = Math.round((d.getTime() - ara.getTime()) / 1000);
  const abs = Math.abs(segons);
  const futur = segons > 0;
  const fmt = (n: number, sing: string, plur: string) => {
    const u = `${n} ${n === 1 ? sing : plur}`;
    return futur ? `d'aquí a ${u}` : `fa ${u}`;
  };
  if (abs < 45) return futur ? "d'aquí a uns segons" : "ara mateix";
  if (abs < 3600) return fmt(Math.max(1, Math.round(abs / 60)), "minut", "minuts");
  if (abs < 86400) return fmt(Math.round(abs / 3600), "hora", "hores");
  const dies = Math.round(abs / 86400);
  if (dies === 1) return futur ? "demà" : "ahir";
  if (dies < 31) return fmt(dies, "dia", "dies");
  if (dies < 365) return fmt(Math.round(dies / 30.4), "mes", "mesos");
  return fmt(Math.round(dies / 365), "any", "anys");
}

/** Dies → text curt: 0 → "avui", 1 → "demà", -3 → "fa 3 dies". */
export function dies(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n === 0) return "avui";
  if (n === 1) return "demà";
  if (n === -1) return "ahir";
  return n > 0 ? `d'aquí a ${nombre(n)} dies` : `fa ${nombre(-n)} dies`;
}

/** Elisió de l'article/preposició davant de noms: "de Vic" / "d'Olot" / "d'Hostalric". */
export function de(nom: string): string {
  return /^[aeiouàèéíòóúh]/i.test(nom.trim()) ? `d'${nom}` : `de ${nom}`;
}

/** Plural simple. */
export function pl(n: number, sing: string, plur: string): string {
  return `${nombre(n)} ${n === 1 ? sing : plur}`;
}

// ─── Etiquetes ────────────────────────────────────────────────────────────────

export const TIPUS_AMBIT: Record<AtlesAmbitTipus, string> = {
  CATALUNYA: "Nacional",
  VEGUERIA: "Vegueria",
  DEMARCACIO: "Comarca",
  MUNICIPI: "Municipi",
  DISTRICTE: "Districte",
  BARRI: "Barri",
  ALTRE: "Àmbit propi",
};

export const NIVELL: Record<AtlesNivell, string> = {
  NACIONAL: "Nacional",
  VEGUERIA: "Vegueria",
  COMARCA: "Comarca",
  LOCAL: "Local",
  DISTRICTE: "Districte",
  BARRI: "Barri",
  SECTORIAL: "Sectorial",
  EXTERIOR: "Exterior",
};

export const PRIORITAT: Record<AtlesPrioritat, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa" };

export const SEVERITAT: Record<AtlesSeveritat, string> = { CRITICA: "Crítica", AVIS: "Avís", INFO: "Informació" };

export const ESTAT_ORGAN: Record<AtlesOrganEstat, string> = {
  PROVISIONAL: "Provisional",
  CONSTITUIT: "Constituït",
  EN_RENOVACIO: "En renovació",
  DISSOLT: "Dissolt",
};

export const ESTAT_CARREC: Record<AtlesCarrecEstat, string> = {
  VACANT: "Vacant",
  OCUPAT: "Ocupat",
  EN_FUNCIONS: "En funcions",
  PROPOSAT: "Proposat",
};

export const CATEGORIA_CARREC: Record<AtlesCategoriaCarrec, string> = {
  ORGANIC: "Orgànic",
  ELECTORAL: "Electoral",
  INSTITUCIONAL: "Institucional",
  TERRITORIAL: "Territorial",
  ALTRE: "Altres",
};

export const ESTAT_CANDIDAT: Record<AtlesCandidatEstat, string> = {
  PROPOSAT: "Proposat/da",
  CONFIRMAT: "Confirmat/da",
  ACCEPTACIO_SIGNADA: "Acceptació signada",
  DOCUMENTACIO_OK: "Documentació correcta",
  RENUNCIA: "Renúncia",
};

export const ESTAT_REGIDOR: Record<AtlesRegidorEstat, string> = {
  ACTIU: "Actiu/va",
  NO_ADSCRIT: "No adscrit/a",
  BAIXA: "Baixa",
  EXPULSAT: "Expulsat/da",
};

export const TIPUS_ACTIVITAT: Record<AtlesActivitatTipus, string> = {
  NOTA: "Nota",
  REUNIO: "Reunió",
  CONTACTE: "Contacte",
  ACTE: "Acte",
  INCIDENCIA: "Incidència",
  TASCA: "Tasca",
};

export const TIPUS_OBJECTIU: Record<AtlesObjectiuTipus, string> = {
  ESTAT_IMPLANTACIO: "Estat d'implantació",
  CAP_DE_LLISTA: "Cap de llista",
  LLISTA_COMPLETA: "Llista completa",
  ORGAN_CONSTITUIT: "Òrgan constituït",
  AFILIATS: "Afiliats",
  MILITANTS_JOVES: "Militants joves",
  REGIDORS: "Regidors",
  PERCENTATGE_VOT: "Percentatge de vot",
};

export const TIPUS_ELECCIO: Record<AtlesEleccioTipus, string> = {
  MUNICIPALS: "Municipals",
  PARLAMENT: "Parlament de Catalunya",
  GENERALS: "Generals",
  EUROPEES: "Europees",
  ALTRES: "Altres",
};

export const GESTIO_ALERTA: Record<AtlesGestioAlerta, string> = {
  OBERTA: "Oberta",
  ASSIGNADA: "Assignada",
  AJORNADA: "Ajornada",
  DESCARTADA: "Descartada",
};

export const SEXE: Record<AtlesSexe, string> = { D: "Dona", H: "Home", X: "No binari" };
export const SEXE_CURT: Record<AtlesSexe, string> = { D: "D", H: "H", X: "X" };

export const IMPORT_TIPUS: Record<AtlesImportTipus, { nom: string; descripcio: string }> = {
  ESTATS: { nom: "Estats i prioritats", descripcio: "Estat d'implantació fixat, prioritat i etiquetes per municipi o barri." },
  RESULTATS: { nom: "Resultats electorals", descripcio: "Vots, percentatge i regidors d'una elecció per municipi." },
  RECOMPTES: { nom: "Recomptes", descripcio: "Afiliats, simpatitzants, contactes i voluntaris agregats per àmbit." },
  PERSONES: { nom: "Persones", descripcio: "Persones de l'organització amb el seu àmbit (cal el permís de persones)." },
  CANDIDATS: { nom: "Candidats", descripcio: "Llistes municipals: ordre, titular o suplent i estat (cal el permís de candidatures)." },
  CARRECS: { nom: "Càrrecs", descripcio: "Assignació de persones a càrrecs d'òrgans (cal el permís d'òrgans)." },
  REGIDORS: { nom: "Regidors", descripcio: "Regidors propis per municipi, amb govern i data d'alta." },
};

/** Text de salut d'un òrgan (0 sense · 1 provisional · 2 amb vacants · 3 complet · 4 caducat). */
export const SALUT_ORGAN: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "Sense òrgan",
  1: "Provisional",
  2: "Amb vacants",
  3: "Complet",
  4: "Mandat caducat",
};

/** Color de text llegible sobre un fons hex (contrast AA aproximat per luminància). */
export function textSobre(hex: string | null | undefined): "#FFFFFF" | "#0D1B2A" {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "#0D1B2A";
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  // Contrast amb blanc vs amb el text primari: tria el millor
  const ambBlanc = 1.05 / (L + 0.05);
  const ambFosc = (L + 0.05) / (0.0213 + 0.05);
  return ambBlanc >= ambFosc ? "#FFFFFF" : "#0D1B2A";
}
