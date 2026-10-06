/**
 * Contracte de les fonts de sincronització del mòdul Parlament — part pura
 * (sense BD): s'importa des del client (pantalla Sincronització), des del
 * registre (lib/parlament-sync-fonts.ts) i des de cada font.
 *
 * Una font és qualsevol procés que porta dades de parlament.cat (o d'una altra
 * font pública) a un espai parlamentari: composició, iniciatives, agenda,
 * sessions... El runner (lib/parlament-sync.ts) s'encarrega del bloqueig per
 * espai+font, de l'historial (ParlamentSincronitzacio) i de la programació.
 */

export type CadenciaSync = "HORARIA" | "DIARIA" | "MANUAL";

export interface ResultatSync {
  creats: number;
  actualitzats: number;
  /** Errors no fatals (la sincronització continua); màx. ~50 missatges curts */
  errors: string[];
  /** Comptadors o dades addicionals per mostrar a l'historial (petit, serialitzable) */
  detalls?: Record<string, unknown>;
}

export interface ContextSync {
  espaiId: string;
  /** Legislatura normalitzada en xifres aràbigues ("15") */
  legislatura: string;
  /** S'activa si l'usuari cancel·la o si se supera el temps màxim */
  signal?: AbortSignal;
  /** Registre de progrés (es desa, retallat, a l'historial) */
  log: (m: string) => void;
}

export interface FontSync {
  /** Identificador estable (es desa a ParlamentSincronitzacio.font): "composicio", "iniciatives"... */
  clau: string;
  titol: string;
  descripcio: string;
  /** HORARIA: cada hora · DIARIA: un cop al dia (de matinada) · MANUAL: només amb «Sincronitza ara» */
  cadencia: CadenciaSync;
  /** Temps màxim d'una execució en ms (per defecte 30 min) */
  tempsMaxim?: number;
  executa(ctx: ContextSync): Promise<ResultatSync>;
}

/** Metadades d'una font (sense la funció) per enviar al client. */
export interface FontSyncInfo {
  clau: string;
  titol: string;
  descripcio: string;
  cadencia: CadenciaSync;
}

export const ESTATS_SYNC = ["EN_CURS", "OK", "AMB_ERRORS", "ERROR", "CANCELLADA"] as const;
export type EstatSync = (typeof ESTATS_SYNC)[number];

export const ESTAT_SYNC_LABELS: Record<EstatSync, string> = {
  EN_CURS: "En curs",
  OK: "Correcta",
  AMB_ERRORS: "Amb errors",
  ERROR: "Error",
  CANCELLADA: "Cancel·lada",
};

export const CADENCIA_LABELS: Record<CadenciaSync, string> = {
  HORARIA: "Cada hora",
  DIARIA: "Diària",
  MANUAL: "Manual",
};

/** Resultat buit per començar a comptar. */
export function resultatBuit(): ResultatSync {
  return { creats: 0, actualitzats: 0, errors: [] };
}

const MAX_ERRORS = 50;
const MAX_ERROR_LEN = 300;

/** Afegeix un error (retallat i limitat) al resultat. */
export function afegeixError(r: ResultatSync, missatge: string): void {
  if (r.errors.length >= MAX_ERRORS) return;
  r.errors.push(missatge.length > MAX_ERROR_LEN ? `${missatge.slice(0, MAX_ERROR_LEN)}…` : missatge);
}

/** Estat final d'una execució a partir del resultat. */
export function estatFinal(r: ResultatSync): EstatSync {
  return r.errors.length ? "AMB_ERRORS" : "OK";
}
