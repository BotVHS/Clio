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
  /**
   * Elements (sessions, pàgines, documents...) que no s'han pogut llegir en
   * aquesta execució. Si n'hi ha cap, l'execució acaba PARCIAL (no OK).
   */
  fallits?: number;
  /** Detall dels elements fallits (màx. ~50): quin element, de quina font i per què */
  itemsFallits?: Array<{ item: string; font?: string; error: string }>;
  /** Elements que queden pendents de la càrrega de l'històric (es continuaran a la propera execució) */
  pendents?: number;
}

/**
 * Mode d'execució d'una font:
 *  - INCREMENTAL: el de sempre (cron o «Sincronitza ara»): novetats i, si la
 *    càrrega de l'històric no és completa, un tros més (cursor).
 *  - HISTORIC: «Recarrega l'històric»: reinicia els cursors de la font i
 *    recorre tota la legislatura (i les configurades) amb pressupostos amplis.
 *  - BACKFILL: execució horària automàtica mentre queda històric pendent.
 */
export type ModeSync = "INCREMENTAL" | "HISTORIC" | "BACKFILL";
export const MODES_SYNC: readonly ModeSync[] = ["INCREMENTAL", "HISTORIC", "BACKFILL"];

export interface ContextSync {
  espaiId: string;
  /** Legislatura normalitzada en xifres aràbigues ("15") */
  legislatura: string;
  /** S'activa si l'usuari cancel·la o si se supera el temps màxim */
  signal?: AbortSignal;
  /** Registre de progrés (es desa, retallat, a l'historial) */
  log: (m: string) => void;
  /** Mode d'execució (per defecte INCREMENTAL) */
  mode?: ModeSync;
  /**
   * Instant (ms) a partir del qual la font ha de plegar ordenadament (desant
   * cursors) per no arribar al temps màxim. Les fonts el consulten amb tempsEsgotat().
   */
  limitAt?: number;
}

/** Cert si s'ha superat el temps de treball de l'execució (cal desar i plegar). */
export function tempsEsgotat(ctx: Pick<ContextSync, "limitAt">): boolean {
  return !!ctx.limitAt && Date.now() >= ctx.limitAt;
}

// ─── Salut d'una font (diagnòstic per a la pantalla Sincronització) ──────────

export interface CoberturaSalut {
  /** Identificador estable: "sessionsAmbDspc", "videosAmbIntervencions"... */
  clau: string;
  etiqueta: string;
  n: number;
  total: number;
  /** Percentatge amb un decimal (null si total = 0) */
  percent: number | null;
}

export interface CursorSalut {
  clau: string;
  legislatura: string;
  complet: boolean;
  /** Elements o pàgines pendents (si se sap) */
  pendents: number | null;
  /** Darrer avanç (ISO) */
  actualitzat: string | null;
  /** Darrer error del cursor */
  error: string | null;
}

export interface SalutDades {
  /** La font té càrrega de l'històric (admet mode HISTORIC) */
  historic: boolean;
  /** Tots els cursors complets (null si la font no té històric) */
  historicComplet: boolean | null;
  /** Elements pendents de l'històric (suma dels cursors i cues) */
  pendents: number | null;
  cursors: CursorSalut[];
  cobertura: CoberturaSalut[];
  /** Avisos de validació (p. ex. «la web llista 53 sessions del Ple i el SIAP 51») */
  avisos: string[];
}

export interface SalutFont extends SalutDades {
  /** Darrera execució acabada OK (ISO) */
  darrerOk: string | null;
  /** Darrera execució amb errors, parcial o fallida */
  darrerError: { at: string; estat: EstatSync; missatge: string | null } | null;
}

export function salutBuida(historic = false): SalutDades {
  return { historic, historicComplet: null, pendents: null, cursors: [], cobertura: [], avisos: [] };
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
  /** Temps màxim en mode HISTORIC (per defecte 2 × tempsMaxim) */
  tempsMaximHistoric?: number;
  executa(ctx: ContextSync): Promise<ResultatSync>;
  /** La font admet «Recarrega l'històric» (mode HISTORIC) i té cursors de represa */
  historic?: boolean;
  /** Diagnòstic: cursors, pendents i cobertura (sense peticions a parlament.cat) */
  salut?(espaiId: string, legislatura: string): Promise<SalutDades>;
}

/** Metadades d'una font (sense la funció) per enviar al client. */
export interface FontSyncInfo {
  clau: string;
  titol: string;
  descripcio: string;
  cadencia: CadenciaSync;
  /** Admet «Recarrega l'històric» */
  historic: boolean;
}

export const ESTATS_SYNC = ["EN_CURS", "OK", "AMB_ERRORS", "PARCIAL", "ERROR", "CANCELLADA"] as const;
export type EstatSync = (typeof ESTATS_SYNC)[number];

/** Estats d'una execució que ha acabat i ha desat dades (per a «darrera correcta» i cursors). */
export const ESTATS_ACABATS_AMB_DADES: EstatSync[] = ["OK", "AMB_ERRORS", "PARCIAL"];

export const ESTAT_SYNC_LABELS: Record<EstatSync, string> = {
  EN_CURS: "En curs",
  OK: "Correcta",
  AMB_ERRORS: "Amb errors",
  PARCIAL: "Parcial",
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

/**
 * Registra un element que no s'ha pogut llegir (sessió, pàgina, document...):
 * compta per a l'estat PARCIAL i en desa el detall (limitat).
 */
export function registraFallada(r: ResultatSync, item: string, error: unknown, font?: string): void {
  const missatge = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LEN);
  r.fallits = (r.fallits ?? 0) + 1;
  r.itemsFallits ??= [];
  if (r.itemsFallits.length < MAX_ERRORS) r.itemsFallits.push({ item: item.slice(0, 200), ...(font && { font }), error: missatge });
  afegeixError(r, `${item}: ${missatge}`);
}

/**
 * Estat final d'una execució a partir del resultat: PARCIAL si algun element
 * ha fallat, AMB_ERRORS si només hi ha avisos, OK si tot ha anat bé.
 */
export function estatFinal(r: ResultatSync): EstatSync {
  if ((r.fallits ?? 0) > 0) return "PARCIAL";
  return r.errors.length ? "AMB_ERRORS" : "OK";
}

// ─── Configuració de l'espai (EspaiParlamentari.syncConfig) ──────────────────

export const TERMINIS_AUTO = ["PROPIES_I_SEGUIDES", "PROPIES", "SEGUIDES", "CAP"] as const;
export type TerminisAuto = (typeof TERMINIS_AUTO)[number];

export const TERMINIS_AUTO_LABELS: Record<TerminisAuto, string> = {
  PROPIES_I_SEGUIDES: "Iniciatives pròpies i seguides",
  PROPIES: "Només les pròpies",
  SEGUIDES: "Només les seguides",
  CAP: "Cap (desactivat)",
};

export interface ConfigSync {
  /** Sincronització automàtica (cron) activada */
  auto: boolean;
  /** De quines iniciatives es creen terminis automàtics a l'agenda */
  terminis: TerminisAuto;
  /**
   * Legislatures anteriors (xifres aràbigues del SIAP: "13" = XIII-XIV, "12"...)
   * de les quals també es carrega l'històric de sessions. Per defecte cap.
   */
  legislaturesHistoric: string[];
}

export function llegeixConfigSync(raw: unknown): ConfigSync {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const legs = Array.isArray(o.legislaturesHistoric) ? o.legislaturesHistoric.map(String).filter((x) => /^\d{1,2}$/.test(x)) : [];
  return {
    auto: o.auto !== false,
    terminis: (TERMINIS_AUTO as readonly string[]).includes(o.terminis as string) ? (o.terminis as TerminisAuto) : "PROPIES_I_SEGUIDES",
    legislaturesHistoric: Array.from(new Set(legs)).slice(0, 10),
  };
}

/** Cert si cal crear terminis automàtics per a una iniciativa amb aquesta configuració. */
export function volTerminis(cfg: Pick<ConfigSync, "terminis">, ini: { propia: boolean; seguida: boolean }): boolean {
  switch (cfg.terminis) {
    case "PROPIES_I_SEGUIDES":
      return ini.propia || ini.seguida;
    case "PROPIES":
      return ini.propia;
    case "SEGUIDES":
      return ini.seguida;
    default:
      return false;
  }
}
