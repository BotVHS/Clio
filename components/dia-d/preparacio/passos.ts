/**
 * Dia D — càlcul PUR de l'estat de preparació (readiness) d'una elecció a partir dels
 * comptadors. Testejat a __tests__/diad-ui-passos.test.ts.
 */

export type EstatPas = "fet" | "parcial" | "pendent";

export interface PasPreparacio {
  id: string;
  titol: string;
  detall: string;
  estat: EstatPas;
  /** 0-100 */
  progres: number;
  /** Segment de ruta dins de /dia-d/[id] */
  seg: string;
  accio: string;
  /** Ordre d'urgència per a la llista «Què falta» (més petit = abans) */
  urgencia: number;
}

export interface EntradaPassos {
  candidatures: number;
  candidaturaPropia: boolean | null;
  colegis: number;
  meses: number;
  persones: number;
  assignacions: number;
  coordinadors: number;
  accessosActius: number;
  /** Meses amb interventor (si es coneix) */
  mesesAmbInterventor: number | null;
  /** Municipis amb meses i amb coordinador (si es coneix) */
  municipisAmbMeses: number | null;
  municipisAmbCoordinador: number | null;
  terminiInterventorsTancat: boolean;
}

const n = (x: number) => new Intl.NumberFormat("ca-ES").format(x);

function estatDe(p: number): EstatPas {
  if (p >= 100) return "fet";
  if (p > 0) return "parcial";
  return "pendent";
}

export function passosPreparacio(e: EntradaPassos): PasPreparacio[] {
  const passos: PasPreparacio[] = [];

  const pCand = e.candidatures === 0 ? 0 : e.candidaturaPropia === false ? 50 : 100;
  passos.push({
    id: "candidatures",
    titol: "Candidatures",
    detall: e.candidatures === 0 ? "Cap candidatura configurada" : e.candidaturaPropia === false ? `${n(e.candidatures)} candidatures · falta marcar la pròpia` : `${n(e.candidatures)} candidatures configurades`,
    estat: estatDe(pCand),
    progres: pCand,
    seg: "configuracio",
    accio: e.candidatures === 0 ? "Afegeix les candidatures" : "Revisa les candidatures",
    urgencia: 2,
  });

  const pMeses = e.meses > 0 ? (e.colegis > 0 ? 100 : 60) : 0;
  passos.push({
    id: "meses",
    titol: "Col·legis i meses",
    detall: e.meses === 0 ? "Encara no s'ha importat cap mesa" : `${n(e.meses)} meses en ${n(e.colegis)} col·legis`,
    estat: estatDe(pMeses),
    progres: pMeses,
    seg: e.meses === 0 ? "importacio" : "meses",
    accio: e.meses === 0 ? "Importa la llista de col·legis i meses" : "Revisa col·legis i meses",
    urgencia: 1,
  });

  const pPers = e.persones > 0 ? 100 : 0;
  passos.push({
    id: "persones",
    titol: "Interventors i apoderats",
    detall: e.persones === 0 ? "Cap persona registrada" : `${n(e.persones)} persones registrades`,
    estat: estatDe(pPers),
    progres: pPers,
    seg: e.persones === 0 ? "importacio" : "persones",
    accio: e.persones === 0 ? "Importa o dona d'alta les persones" : "Revisa les persones",
    urgencia: 3,
  });

  const pAssig = e.meses > 0 && e.mesesAmbInterventor !== null ? Math.round((e.mesesAmbInterventor / e.meses) * 100) : e.assignacions > 0 ? 50 : 0;
  passos.push({
    id: "assignacions",
    titol: "Cobertura de meses",
    detall:
      e.mesesAmbInterventor !== null && e.meses > 0
        ? `${n(e.mesesAmbInterventor)} de ${n(e.meses)} meses amb interventor${e.terminiInterventorsTancat ? " · termini de nomenament tancat" : ""}`
        : `${n(e.assignacions)} assignacions`,
    estat: estatDe(pAssig),
    progres: pAssig,
    seg: "assignacions",
    accio: pAssig >= 100 ? "Revisa les assignacions" : "Assigna interventors a les meses",
    urgencia: e.terminiInterventorsTancat ? 9 : 4,
  });

  const pCoord =
    e.municipisAmbMeses && e.municipisAmbCoordinador !== null ? Math.round((e.municipisAmbCoordinador / e.municipisAmbMeses) * 100) : e.coordinadors > 0 ? 50 : 0;
  passos.push({
    id: "coordinacio",
    titol: "Coordinadors i àmbits",
    detall:
      e.municipisAmbMeses && e.municipisAmbCoordinador !== null
        ? `${n(e.municipisAmbCoordinador)} de ${n(e.municipisAmbMeses)} municipis amb coordinador`
        : e.coordinadors > 0
          ? `${n(e.coordinadors)} coordinadors`
          : "Cap coordinador assignat",
    estat: estatDe(pCoord),
    progres: pCoord,
    seg: "coordinacio",
    accio: e.coordinadors === 0 ? "Comença pel cap nacional" : "Completa l'arbre de coordinació",
    urgencia: 5,
  });

  const pAcc = e.persones > 0 ? Math.min(100, Math.round((e.accessosActius / e.persones) * 100)) : 0;
  passos.push({
    id: "accessos",
    titol: "Accessos de camp",
    detall: e.persones === 0 ? "Primer cal tenir persones" : `${n(e.accessosActius)} de ${n(e.persones)} persones amb accés actiu`,
    estat: estatDe(pAcc),
    progres: pAcc,
    seg: "accessos",
    accio: "Genera els enllaços i els PIN",
    urgencia: 6,
  });

  return passos;
}

/** Percentatge global de preparació (mitjana dels passos). */
export function progresGlobal(passos: readonly PasPreparacio[]): number {
  if (!passos.length) return 0;
  return Math.round(passos.reduce((s, p) => s + p.progres, 0) / passos.length);
}

/** Passos pendents ordenats per urgència. */
export function queFalta(passos: readonly PasPreparacio[]): PasPreparacio[] {
  return passos.filter((p) => p.estat !== "fet").sort((a, b) => a.urgencia - b.urgencia);
}
