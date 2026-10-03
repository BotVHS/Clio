/**
 * Etiquetes i colors dels elements de la transversal v2 (lib/municipi-plens-ia.ts).
 * Els colors d'estat sempre van acompanyats del text (mai només color).
 */

import type { MotiuPendent, Prioritat, Veredicte } from "@/lib/municipi-plens-ia";

export const VEREDICTE_LABEL: Record<Veredicte, string> = {
  FALS: "Fals",
  ENGANYOS: "Enganyós",
  PARCIAL: "Parcialment cert",
  CERT: "Cert",
  INVERIFICABLE: "Inverificable",
};

/** Ordre de presentació (més greu primer) */
export const VEREDICTES: Veredicte[] = ["FALS", "ENGANYOS", "PARCIAL", "CERT", "INVERIFICABLE"];

export const VEREDICTE_CLS: Record<Veredicte, string> = {
  FALS: "bg-red-50 text-red-700 border-red-200",
  ENGANYOS: "bg-orange-50 text-orange-800 border-orange-200",
  PARCIAL: "bg-amber-50 text-amber-800 border-amber-200",
  CERT: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INVERIFICABLE: "bg-slate-100 text-slate-600 border-slate-200",
};

/** Color de la barra apilada (mateix ordre que VEREDICTES) */
export const VEREDICTE_COLOR: Record<Veredicte, string> = {
  FALS: "#dc2626",
  ENGANYOS: "#ea580c",
  PARCIAL: "#d97706",
  CERT: "#059669",
  INVERIFICABLE: "#94a3b8",
};

export const TIPUS_AFIRMACIO_LABEL: Record<string, string> = {
  XIFRA: "Xifra",
  FET: "Fet",
  PROMESA: "Promesa",
  ATRIBUCIO: "Atribució",
  COMPARATIVA: "Comparativa",
};

export const TIPUS_FONT_LABEL: Record<string, string> = {
  PLE: "Ple",
  ACTA: "Acta",
  DECRET: "Decret",
  DOCUMENT: "Document",
  COMPROMIS: "Compromís",
  EXTERN: "Font externa",
};

export const TIPUS_NOVETAT_LABEL: Record<string, string> = {
  NOU_TEMA: "Tema nou",
  CANVI_VOT: "Canvi de vot",
  CANVI_ALIANCA: "Canvi d'aliances",
  CONFRONTACIO: "Confrontació",
  COMPROMIS: "Compromís",
  MENTIDA: "Afirmació falsa",
  ALTRE: "Altres",
};

export const TIPUS_ALERTA_LABEL: Record<string, string> = {
  RUPTURA_ALIANCA: "Ruptura d'aliança",
  PIC_CONFRONTACIO: "Pic de confrontació",
  COMPROMIS_VENCUT: "Compromís vençut",
  CANVI_VOT: "Canvi de vot",
  DESCENS_SINTONIA: "Descens de sintonia",
  TEMA_EMERGENT: "Tema emergent",
  DISSIDENCIA: "Dissidència",
  ALTRE: "Alerta",
};

export const PRIORITAT_LABEL: Record<Prioritat, string> = { ALT: "Alta", MITJA: "Mitjana", BAIX: "Baixa" };
export const PRIORITAT_CLS: Record<Prioritat, string> = {
  ALT: "bg-red-50 text-red-700 border-red-200",
  MITJA: "bg-amber-50 text-amber-800 border-amber-200",
  BAIX: "bg-slate-100 text-slate-600 border-slate-200",
};
export const PRIORITAT_ORDRE: Record<Prioritat, number> = { ALT: 0, MITJA: 1, BAIX: 2 };

export const TIPUS_OPORTUNITAT_LABEL: Record<string, string> = {
  MOCIO: "Moció",
  PREGUNTA: "Pregunta",
  PREC: "Prec",
  NOTA_PREMSA: "Nota de premsa",
  XARXES: "Xarxes",
  ALIANCA: "Aliança",
  ESMENA: "Esmena",
};

export const ORIGEN_VULNERABILITAT_LABEL: Record<string, string> = {
  CONTRADICCIO: "Contradicció",
  VOT: "Vot",
  ABSENCIA: "Absència",
  AFIRMACIO: "Afirmació",
  COMPROMIS: "Compromís",
};

export const TIPUS_CONTRADICCIO_LABEL: Record<string, string> = {
  DISCURS_VS_VOT: "Diu una cosa i en vota una altra",
  DISCURS_VS_DISCURS: "Canvi de discurs",
  VOT_VS_VOT: "Canvi de vot",
  PROMESA_VS_FET: "Promesa incomplerta",
};

export const TIPUS_ALIANCA_LABEL: Record<string, string> = {
  ESTABLE: "Estable",
  PUNTUAL: "Puntual",
  EMERGENT: "Emergent",
  TRENCADA: "Trencada",
};

export const TIPUS_ALIANCA_CLS: Record<string, string> = {
  ESTABLE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PUNTUAL: "bg-sky-50 text-sky-800 border-sky-200",
  EMERGENT: "bg-violet-50 text-violet-700 border-violet-200",
  TRENCADA: "bg-red-50 text-red-700 border-red-200",
};

export const US_CITA_LABEL: Record<string, string> = {
  ATAC: "Per atacar",
  DEFENSA: "Per defensar-nos",
  CONTRADICCIO: "Contradicció",
  TITULAR: "Titular",
};

export const MOTIU_PENDENT_LABEL: Record<MotiuPendent, string> = {
  NOU: "Ple nou, analitzat però encara no inclòs",
  REANALITZAT: "Reanalitzat després d'aquesta versió",
  SENSE_ANALISI: "Sense anàlisi del ple acceptada",
};

/** Format numèric català: 12.5 → "12,5" */
export function num(v: number | null | undefined, decimals = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const f = Math.pow(10, decimals);
  return String(Math.round(v * f) / f).replace(".", ",");
}

export function pctText(v: number | null | undefined, decimals = 0): string {
  return v == null || !Number.isFinite(v) ? "—" : `${num(v, decimals)} %`;
}

/** Valor amb la unitat d'un indicador */
export function valorAmbUnitat(v: number | null | undefined, unitat?: string | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (unitat === "%") return pctText(v, 1);
  return `${num(v, 1)}${unitat ? ` ${unitat}` : ""}`;
}
