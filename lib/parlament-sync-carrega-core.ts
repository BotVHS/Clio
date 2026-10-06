/**
 * «Càrrega completa» d'un espai — part pura (sense BD ni xarxa): definició dels
 * carrils, decisions del planificador i càlcul del progrés i l'ETA. La fa
 * servir lib/parlament-sync-carrega.ts (servidor) i la pantalla Sincronització.
 *
 * La càrrega recorre tota la legislatura amb totes les fonts fins que les cues
 * queden buides, sense esperar les finestres horàries del cron:
 *  1. «composicio» (primer, en sèrie): composició i òrgans (la resta de fonts
 *     en fan servir els codis).
 *  2. En paral·lel (cada carril repeteix la seva font en mode BACKFILL fins que
 *     és completa o deixa d'avançar): sessions (llista, ordres del dia, acords,
 *     DSPC i torns), Canal (vídeos i intervencions), iniciatives, adscripcions,
 *     intervencions del Govern.
 *  3. Quan les iniciatives (i les sessions) han acabat: documents (text dels
 *     BOPC/DSPC/transcripcions), vídeos de les iniciatives i índex de cerca.
 * L'estat es desa a ParlamentSyncCursor (font «carrega») i es repren després
 * d'un reinici del servidor.
 */

export type EstatCarril = "PENDENT" | "EN_CURS" | "COMPLET" | "AMB_PENDENTS" | "ERROR" | "ATURAT";

export interface DefCarril {
  clau: string;
  titol: string;
  /** Fonts que s'executen una sola vegada, en ordre, abans de la principal */
  previes?: string[];
  /** Font que es repeteix fins que és completa (si no n'hi ha, el carril són només les prèvies) */
  font?: string;
  /** Carrils que han d'haver acabat abans de començar */
  depen?: string[];
  /** Carrils que, mentre corren, poden afegir feina a aquest (es continua mentre no acabin) */
  alimentatPer?: string[];
  /** Els errors no fan fallar la càrrega (índex de cerca, vídeos per iniciativa) */
  opcional?: boolean;
  /** Màxim d'execucions de la font principal (seguretat) */
  maxExecucions?: number;
}

export const CARRILS_CARREGA: DefCarril[] = [
  { clau: "composicio", titol: "Composició i òrgans", previes: ["composicio", "organs"] },
  { clau: "adscripcions", titol: "Adscripcions i personal", previes: ["adscripcions"], depen: ["composicio"] },
  { clau: "sessions", titol: "Sessions, ordres del dia, acords i text", previes: ["agenda"], font: "sessions", depen: ["composicio"], maxExecucions: 40 },
  { clau: "canal", titol: "Vídeos i intervencions del Canal", font: "canal", depen: ["composicio"], alimentatPer: ["sessions"], maxExecucions: 40 },
  { clau: "iniciatives", titol: "Iniciatives i tràmits", font: "iniciatives", depen: ["composicio"], maxExecucions: 20 },
  { clau: "govern", titol: "Intervencions del Govern", previes: ["govern-intervencions"] },
  { clau: "documents", titol: "Documents (BOPC, DSPC, transcripcions)", font: "documents", depen: ["iniciatives"], alimentatPer: ["sessions"], maxExecucions: 60 },
  { clau: "videos-iniciatives", titol: "Vídeos de les iniciatives", font: "videos-iniciatives", depen: ["iniciatives", "canal"], opcional: true, maxExecucions: 3 },
  { clau: "cerca", titol: "Índex de cerca", previes: ["cerca-index"], depen: ["sessions", "documents", "iniciatives"], opcional: true },
];

export interface CarrilEstat {
  estat: EstatCarril;
  execucions: number;
  /** Pendents de la font en acabar la darrera execució */
  pendents: number | null;
  /** Pendents de les execucions anteriors (per detectar que no avança) */
  historialPendents?: number[];
  inici: string | null;
  fi: string | null;
  error: string | null;
  /** Execució en curs o darrera (ParlamentSincronitzacio.id) */
  execucioId: string | null;
}

export interface MostraProgres {
  /** Instant (ms) */
  t: number;
  /** Elements pendents (suma de totes les fonts) */
  pendents: number;
  /** Elements fets (suma de cobertures) */
  fets: number;
}

export interface EstatCarrega {
  actiu: boolean;
  motiu: "MANUAL" | "ESPAI_NOU" | "REPRESA";
  disparadaPer: string;
  inici: string;
  fi: string | null;
  carrils: Record<string, CarrilEstat>;
  mostres: MostraProgres[];
}

export function carrilBuit(): CarrilEstat {
  return { estat: "PENDENT", execucions: 0, pendents: null, historialPendents: [], inici: null, fi: null, error: null, execucioId: null };
}

export function estatInicial(motiu: EstatCarrega["motiu"], disparadaPer: string, ara: Date): EstatCarrega {
  return {
    actiu: true,
    motiu,
    disparadaPer,
    inici: ara.toISOString(),
    fi: null,
    carrils: Object.fromEntries(CARRILS_CARREGA.map((c) => [c.clau, carrilBuit()])),
    mostres: [],
  };
}

const ACABATS: EstatCarril[] = ["COMPLET", "AMB_PENDENTS", "ERROR", "ATURAT"];

export function carrilAcabat(e: CarrilEstat | undefined): boolean {
  return !!e && ACABATS.includes(e.estat);
}

/** Cert si un carril ja pot començar (tots els carrils dels quals depèn han acabat). */
export function potComencar(def: DefCarril, carrils: Record<string, CarrilEstat>): boolean {
  return (def.depen ?? []).every((d) => carrilAcabat(carrils[d]));
}

/**
 * Decisió després d'una execució de la font principal d'un carril:
 *  - "COMPLET": la font diu que no li queda res (i cap carril que l'alimenta corre);
 *  - "CONTINUA": queda feina i avança (o algun carril que l'alimenta encara corre);
 *  - "AMB_PENDENTS": queden elements però tres execucions seguides no n'han reduït
 *    el nombre (esperen reintents amb espera creixent) o s'ha arribat al màxim.
 */
export function decideixCarril(
  def: DefCarril,
  e: Pick<CarrilEstat, "execucions" | "historialPendents">,
  r: { complet: boolean; pendents: number | null; alimentadorsActius: boolean; progres: boolean }
): "COMPLET" | "CONTINUA" | "AMB_PENDENTS" {
  if (r.complet && !r.alimentadorsActius) return "COMPLET";
  if (e.execucions >= (def.maxExecucions ?? 20)) return r.complet ? "COMPLET" : "AMB_PENDENTS";
  if (r.complet && r.alimentadorsActius) return "CONTINUA";
  const h = [...(e.historialPendents ?? []), ...(r.pendents !== null ? [r.pendents] : [])];
  // Sense avanç: els pendents no baixen en tres execucions seguides i l'execució no ha fet res
  if (!r.progres && h.length >= 3) {
    const [a, b, c] = h.slice(-3);
    if (c >= b && b >= a && !r.alimentadorsActius) return "AMB_PENDENTS";
  }
  return "CONTINUA";
}

// ─── Progrés i ETA ───────────────────────────────────────────────────────────

/** Afegeix una mostra (com a molt una cada 20 s; se'n guarden les darreres 180). */
export function afegeixMostra(mostres: MostraProgres[], m: MostraProgres): MostraProgres[] {
  const darrera = mostres[mostres.length - 1];
  if (darrera && m.t - darrera.t < 20_000) return [...mostres.slice(0, -1), { ...m }];
  return [...mostres, m].slice(-180);
}

export interface Progres {
  pendents: number | null;
  fets: number | null;
  /** 0–100 (null si encara no se sap) */
  percent: number | null;
  /** Elements per minut (fets) de la finestra recent */
  ritme: number | null;
  /** Estimació d'acabament (ISO) */
  eta: string | null;
}

/**
 * Progrés a partir de les mostres: percentatge = fets / (fets + pendents);
 * ritme = elements fets per minut en la finestra (10 min per defecte);
 * ETA = pendents / ritme. Mentre els pendents creixen (es descobreixen cues
 * noves) o no hi ha prou mostres, l'ETA és null.
 */
export function calculaProgres(mostres: MostraProgres[], ara = Date.now(), finestraMs = 10 * 60_000): Progres {
  const d = mostres[mostres.length - 1];
  if (!d) return { pendents: null, fets: null, percent: null, ritme: null, eta: null };
  const total = d.fets + d.pendents;
  const percent = total > 0 ? Math.round((d.fets / total) * 1000) / 10 : null;
  const finestra = mostres.filter((m) => m.t >= d.t - finestraMs);
  const p = finestra[0];
  if (!p || d.t - p.t < 60_000) return { pendents: d.pendents, fets: d.fets, percent, ritme: null, eta: null };
  const minuts = (d.t - p.t) / 60_000;
  const ritme = Math.max(0, (d.fets - p.fets) / minuts);
  const eta = total === 0 ? null : ritme > 0 && d.pendents > 0 ? new Date(ara + (d.pendents / ritme) * 60_000).toISOString() : d.pendents === 0 ? new Date(ara).toISOString() : null;
  return { pendents: d.pendents, fets: d.fets, percent, ritme: Math.round(ritme * 10) / 10, eta };
}

/** Lectura tolerant de l'estat desat al cursor. */
export function llegeixEstatCarrega(v: unknown): EstatCarrega | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Partial<EstatCarrega>;
  if (typeof o.inici !== "string" || !o.carrils || typeof o.carrils !== "object") return null;
  const carrils: Record<string, CarrilEstat> = {};
  for (const c of CARRILS_CARREGA) carrils[c.clau] = { ...carrilBuit(), ...(o.carrils as Record<string, CarrilEstat>)[c.clau] };
  return {
    actiu: !!o.actiu,
    motiu: o.motiu === "ESPAI_NOU" || o.motiu === "REPRESA" ? o.motiu : "MANUAL",
    disparadaPer: typeof o.disparadaPer === "string" ? o.disparadaPer : "CRON",
    inici: o.inici,
    fi: typeof o.fi === "string" ? o.fi : null,
    carrils,
    mostres: Array.isArray(o.mostres) ? o.mostres.filter((m) => m && typeof m.t === "number") : [],
  };
}

/** DTO per a la pantalla Sincronització (additiu a la resposta GET). */
export interface CarregaDTO {
  actiu: boolean;
  motiu: EstatCarrega["motiu"];
  inici: string;
  fi: string | null;
  durada: number;
  carrils: Array<{ clau: string; titol: string; opcional: boolean } & CarrilEstat>;
  progres: Progres;
  /** Peticions a parlament.cat: per minut (darrer minut), en curs i canals frenats */
  xarxa: { perMinut: number; enCurs: number; saturacions: number; canals: Array<{ canal: string; limit: number; max: number; perMinut: number; frenat: boolean }> };
}
