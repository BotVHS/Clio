/**
 * Conversió (pura, sense BD) dels registres Socrata a les files de Prisma.
 * Testejat amb fixtures reals a __tests__/institucions-fonts.test.ts.
 */

import { data, int, num, text, url } from "./socrata";

type R = Record<string, unknown>;

// ─── Contractació ────────────────────────────────────────────────────────────

/** Estats que compten com a contracte adjudicat (per a totals i rànquings). */
export const ESTATS_ADJUDICAT = ["Adjudicació", "Formalització", "Execució", "menor", "adjudicació"];

export interface LicitacioMapejada {
  externalId: string;
  font: "PSCP" | "RPC";
  expedient: string | null;
  objecte: string;
  organ: string | null;
  adjudicatari: string | null;
  nifAdjudicatari: string | null;
  importAdjudicacio: number | null;
  importSenseIva: number | null;
  pressupostLicitacio: number | null;
  valorEstimat: number | null;
  ofertesRebudes: number | null;
  tipusContracte: string | null;
  procediment: string | null;
  codiCpv: string | null;
  lot: string | null;
  dataPublicacio: Date | null;
  dataAdjudicacio: Date | null;
  dataFormalitzacio: Date | null;
  durada: string | null;
  estat: string | null;
  url: string | null;
  raw: R;
}

/** Les publicacions agregades de contractes menors es descarten: venen (amb més detall) del RPC. */
export function esPscpImportable(r: R): boolean {
  return String(r.es_agregada ?? "").toUpperCase() !== "SÍ" && !!r.codi_expedient;
}

/** Divideix els camps multivalor de la PSCP («A||B||C»). */
export function divideix(v: unknown): string[] {
  if (v === null || v === undefined) return [];
  return String(v).split("||").map((x) => x.trim());
}

/**
 * Una publicació PSCP pot tenir diversos adjudicataris (lots o acords marc):
 * els camps d'adjudicatari, NIF i imports venen separats per «||» i es
 * converteixen en una fila per adjudicatari.
 */
export function mapejaPscp(r: R): LicitacioMapejada[] {
  const noms = divideix(r.denominacio_adjudicatari);
  const nifs = divideix(r.identificacio_adjudicatari);
  const ambIva = divideix(r.import_adjudicacio_amb_iva);
  const senseIva = divideix(r.import_adjudicacio_sense);
  const n = Math.max(1, noms.length, nifs.length);
  const lot = text(r.numero_lot, 40);
  const comu = {
    font: "PSCP" as const,
    expedient: text(r.codi_expedient, 120),
    objecte: text(r.objecte_contracte, 3000) || text(r.denominacio, 1000) || text(r.descripcio_lot, 1000) || "(sense objecte)",
    organ: text(r.nom_organ, 300),
    pressupostLicitacio: num(r.pressupost_licitacio_sense_1) ?? num(r.pressupost_licitacio_sense),
    valorEstimat: num(r.valor_estimat_expedient) ?? num(r.valor_estimat_contracte),
    ofertesRebudes: int(r.ofertes_rebudes),
    tipusContracte: text(r.tipus_contracte, 120),
    procediment: text(r.procediment, 160),
    codiCpv: text(r.codi_cpv, 40),
    lot,
    dataPublicacio: data(r.data_publicacio_anunci) ?? data(r.data_publicacio_adjudicacio) ?? data(r.data_publicacio_formalitzacio) ?? data(r.data_publicacio_futura),
    dataAdjudicacio: data(r.data_adjudicacio_contracte) ?? data(r.data_publicacio_adjudicacio),
    dataFormalitzacio: data(r.data_formalitzacio_contracte),
    durada: text(r.durada_contracte, 120),
    estat: text(r.fase_publicacio, 80) ?? text(r.resultat, 80),
    url: url(r.enllac_publicacio),
    raw: r,
  };
  const out: LicitacioMapejada[] = [];
  for (let i = 0; i < n; i++) {
    const adjudicatari = text(noms[i], 300);
    const nif = text(nifs[i], 40);
    const lotAdj = adjudicatari?.match(/\(lot ([^)]+)\)\s*$/i)?.[1] ?? null;
    out.push({
      ...comu,
      externalId: ["PSCP", r.codi_organ ?? "", r.codi_expedient ?? "", lot ?? "-", n > 1 ? `${i}` : "", nif ?? adjudicatari ?? "-"].join("|").slice(0, 400),
      adjudicatari: adjudicatari?.replace(/\s*\(lot [^)]+\)\s*$/i, "") || null,
      nifAdjudicatari: nif ? nif.toUpperCase() : null,
      importAdjudicacio: num(ambIva[i]) ?? num(senseIva[i]) ?? (n === 1 ? num(r.import_adjudicacio_amb_iva) : null),
      importSenseIva: num(senseIva[i]) ?? (n === 1 ? num(r.import_adjudicacio_sense) : null),
      lot: lotAdj ? `${lot ? `${lot} · ` : ""}${lotAdj}` : lot,
    });
  }
  return out;
}

/** RPC: només contractes menors i modificacions/pròrrogues (la resta ja ve de la PSCP). */
export const SITUACIONS_RPC = ["menor", "modificació", "pròrroga"];

export function mapejaRpc(r: R): LicitacioMapejada {
  const situacio = text(r.situaci_contractual, 40);
  const lot = text(r.numero_lot, 40);
  const adjudicatari = text(r.adjudicatari, 300);
  const extra = situacio === "modificació" ? `M${r.numero_modificacio ?? ""}` : situacio === "pròrroga" ? `P${r.numero_prorroga ?? ""}` : "";
  const importBase = situacio === "modificació" ? num(r.import_modificacio) ?? num(r.import_adjudicacio) : num(r.import_adjudicacio);
  const durada = [
    int(r.anys_durada) ? `${int(r.anys_durada)} anys` : null,
    int(r.mesos_durada) ? `${int(r.mesos_durada)} mesos` : null,
    int(r.dies_durada) ? `${int(r.dies_durada)} dies` : null,
  ].filter(Boolean).join(" ");
  return {
    externalId: ["RPC", r.id_organisme_contractant ?? "", r.codi_expedient ?? "", lot ?? "-", situacio ?? "", extra, adjudicatari ?? "-", r.exercici ?? ""].join("|").slice(0, 400),
    font: "RPC",
    expedient: text(r.codi_expedient, 120),
    objecte: text(r.descripcio_expedient, 3000) || text(r.contracte, 3000) || "(sense objecte)",
    organ: text(r.organisme_contractant, 300),
    adjudicatari,
    nifAdjudicatari: null,
    importAdjudicacio: importBase,
    // El RPC registra l'import d'adjudicació sense IVA
    importSenseIva: importBase,
    pressupostLicitacio: null,
    valorEstimat: null,
    ofertesRebudes: null,
    tipusContracte: text(r.tipus_contracte, 120)?.replace(/^\d+\.\s*/, "") ?? null,
    procediment: text(r.procediment_adjudicacio, 160),
    codiCpv: text(r.codi_cpv, 40),
    lot,
    dataPublicacio: null,
    dataAdjudicacio: data(r.data_adjudicacio) ?? data(r.data_aprovacio_modificacio) ?? data(r.data_inici_prorroga),
    dataFormalitzacio: null,
    durada: durada || null,
    estat: situacio,
    url: null,
    raw: r,
  };
}

// ─── Subvencions (RAISC) ─────────────────────────────────────────────────────

export interface SubvencioMapejada {
  externalId: string;
  organ: string | null;
  convocatoria: string | null;
  objecte: string | null;
  beneficiari: string | null;
  nifBeneficiari: string | null;
  tipusBeneficiari: string | null;
  import: number | null;
  dataConcessio: Date | null;
  any: number | null;
  finalitat: string | null;
  instrument: string | null;
  codiBdns: string | null;
  codiRaisc: string | null;
  basesUrl: string | null;
  raw: R;
}

const NO_PUBLICABLE = /no publicable/i;

export function mapejaRaisc(r: R): SubvencioMapejada {
  const benef = text(r.ra_social_del_beneficiari, 300);
  const nif = text(r.cif_beneficiari, 40);
  const dataC = data(r.data_concessi);
  return {
    externalId: String(r.clau ?? `${r.codi_raisc ?? ""}-${r.discriminador_de_la_concessi ?? ""}`).slice(0, 300),
    organ: text(r.entitat_oo_aa_o_departament_1, 300),
    convocatoria: text(r.t_tol_convocat_ria_catal, 1000),
    objecte: text(r.objecte_de_la_convocat_ria, 2000),
    beneficiari: benef && !NO_PUBLICABLE.test(benef) ? benef : null,
    nifBeneficiari: nif && !NO_PUBLICABLE.test(nif) ? nif.toUpperCase() : null,
    tipusBeneficiari: text(r.tipus_de_beneficiaris, 200),
    import: num(r.import_subvenci_pr_stec_ajut) ?? num(r.import_ajuda_equivalent),
    dataConcessio: dataC,
    any: int(r.any_de_la_convocat_ria) ?? dataC?.getUTCFullYear() ?? null,
    finalitat: [text(r.finalitat_p_blica, 200), text(r.subfinalitat, 200)].filter(Boolean).join(" · ") || null,
    instrument: text(r.tipus_d_instument_d_ajut_1, 200),
    codiBdns: text(r.codi_bdns, 40),
    codiRaisc: text(r.codi_raisc, 60),
    basesUrl: url(r.bases_reguladores_url_catal),
    raw: r,
  };
}

// ─── Convenis ────────────────────────────────────────────────────────────────

export interface ConveniMapejat {
  externalId: string;
  titol: string;
  objecte: string | null;
  materia: string | null;
  seccio: string | null;
  signants: string | null;
  dataSignatura: Date | null;
  dataVigencia: Date | null;
  vigent: boolean | null;
  aportacio: number | null;
  pdfUrl: string | null;
  raw: R;
}

export function mapejaConveni(r: R): ConveniMapejat {
  const signants = [text(r.organismes_signants_per_part, 600), text(r.organismes_signants_ens_locals, 600), text(r.altres_organismes_signants, 600)]
    .filter(Boolean)
    .join("; ");
  const vig = text(r.vigent, 10);
  return {
    externalId: String(r.n_mero_conveni_definitiu ?? r.t_tol_conveni ?? "").slice(0, 200),
    titol: text(r.t_tol_conveni, 1500) || "(sense títol)",
    objecte: text(r.objecte, 3000),
    materia: text(r.mat_ria, 200),
    seccio: text(r.secci, 200),
    signants: signants || null,
    dataSignatura: data(r.data_signatura),
    dataVigencia: data(r.data_vig_ncia),
    vigent: vig ? /^s/i.test(vig) : null,
    aportacio: num(r.sumatori_aportacions_totals),
    pdfUrl: url(r.desc_rrega_pdf_conveni),
    raw: r,
  };
}

// ─── Pressupostos ────────────────────────────────────────────────────────────

export interface PressupostMapejat {
  clau: string;
  anyExercici: number;
  fase: "APROVAT" | "LIQUIDAT";
  tipusPartida: string;
  classificacioTipus: "economica" | "funcional";
  classificacioCodi: string | null;
  concepte: string | null;
  nivell: number | null;
  import: number;
  importPrevist: number | null;
  importPagat: number | null;
}

export function mapejaPressupost(r: R, fase: "APROVAT" | "LIQUIDAT"): PressupostMapejat | null {
  const anyExercici = int(r.any_exercici);
  const tipusPartida = text(r.tipus_partida, 2);
  const classif = text(r.tipus_classif, 2);
  if (!anyExercici || !tipusPartida || !classif) return null;
  const classificacioTipus = classif === "F" ? "funcional" : "economica";
  const importVal = fase === "APROVAT" ? num(r.import) : num(r.import_dret_oblig);
  if (importVal === null) return null;
  const codi = text(r.codi_pantalla, 40);
  return {
    clau: [fase, anyExercici, tipusPartida, classif, codi ?? r.estructura ?? "-", r.nivell ?? ""].join("|"),
    anyExercici,
    fase,
    tipusPartida,
    classificacioTipus,
    classificacioCodi: codi,
    concepte: text(r.descripcio, 300),
    nivell: int(r.nivell),
    import: importVal,
    importPrevist: fase === "LIQUIDAT" ? num(r.import_prev_cred) : null,
    importPagat: fase === "LIQUIDAT" ? num(r.import_rec_pag) : null,
  };
}
