/**
 * Metadades de tràmit parlamentari d'un document del Drive (DriveTramit) —
 * part pura (sense BD): etiquetes, validació del cos de PUT i regles d'estat.
 * Es pot importar des del client. Testejat a __tests__/drive-tramit-core.test.ts.
 */

export const TRAMIT_TIPUS = [
  "MOCIO",
  "PREGUNTA",
  "ESMENA",
  "PROPOSTA_RESOLUCIO",
  "PNL",
  "SOLLICITUD_COMPAREIXENCA",
  "ALTRE",
] as const;
export type TramitTipus = (typeof TRAMIT_TIPUS)[number];

export const TRAMIT_ESTATS = [
  "ESBORRANY",
  "REVISIO_GRUP",
  "APROVAT_GRUP",
  "REGISTRAT",
  "TRAMITAT",
  "RETIRAT",
] as const;
export type TramitEstat = (typeof TRAMIT_ESTATS)[number];

export const TRAMIT_TIPUS_LABEL: Record<TramitTipus, string> = {
  MOCIO: "Moció",
  PREGUNTA: "Pregunta",
  ESMENA: "Esmena",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  PNL: "Proposició no de llei",
  SOLLICITUD_COMPAREIXENCA: "Sol·licitud de compareixença",
  ALTRE: "Altre",
};

export const TRAMIT_ESTAT_LABEL: Record<TramitEstat, string> = {
  ESBORRANY: "Esborrany",
  REVISIO_GRUP: "En revisió del grup",
  APROVAT_GRUP: "Aprovat pel grup",
  REGISTRAT: "Registrat",
  TRAMITAT: "Tramitat",
  RETIRAT: "Retirat",
};

/** Classes Tailwind del badge d'estat */
export const TRAMIT_ESTAT_BADGE: Record<TramitEstat, string> = {
  ESBORRANY: "bg-slate-100 text-slate-700",
  REVISIO_GRUP: "bg-amber-50 text-amber-800",
  APROVAT_GRUP: "bg-blue-50 text-blue-700",
  REGISTRAT: "bg-emerald-50 text-emerald-700",
  TRAMITAT: "bg-violet-50 text-violet-700",
  RETIRAT: "bg-red-50 text-red-700",
};

/** Estats en què el contingut del document queda congelat (només lectura, excepte admin). */
export const ESTATS_NOMES_LECTURA: ReadonlySet<TramitEstat> = new Set<TramitEstat>(["REGISTRAT", "TRAMITAT"]);

export function isTramitTipus(v: unknown): v is TramitTipus {
  return typeof v === "string" && (TRAMIT_TIPUS as readonly string[]).includes(v);
}
export function isTramitEstat(v: unknown): v is TramitEstat {
  return typeof v === "string" && (TRAMIT_ESTATS as readonly string[]).includes(v);
}

export function esNomesLectura(estat: string | null | undefined): boolean {
  return !!estat && ESTATS_NOMES_LECTURA.has(estat as TramitEstat);
}

/**
 * Pot l'usuari passar de `from` a `to`? Sortir d'un estat registrat/tramitat
 * cap a un estat de redacció (reobrir el document) només ho pot fer un admin.
 */
export function canTransition(from: TramitEstat | null, to: TramitEstat, isAdmin: boolean): boolean {
  if (isAdmin || !from || from === to) return true;
  if (esNomesLectura(from)) return to === "REGISTRAT" || to === "TRAMITAT" || to === "RETIRAT";
  return true;
}

export interface TramitInput {
  tipus: TramitTipus;
  estat: TramitEstat;
  numRegistre: string | null;
  dataRegistre: Date | null;
  numTram: string | null;
  bopc: string | null;
  legislatura: string | null;
  comissioId: string | null;
  diputatCodi: string | null;
}

export type ParsedTramit = { ok: true; value: TramitInput } | { ok: false; error: string };

const SHORT_RE = /^[A-Za-z0-9À-ÿ·ºª .,:;/()'’_-]{1,60}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function optStr(v: unknown, re: RegExp, max = 60): string | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return null;
  if (s.length > max || !re.test(s)) return undefined;
  return s;
}

/**
 * Valida el cos de PUT /api/drive/nodes/[id]/tramit. `numTram` es normalitza
 * (fn externa per no duplicar el regex) i ha de tenir el format 000-00000/00.
 */
export function parseTramitInput(
  body: unknown,
  normalizeTram: (s: string) => string | null
): ParsedTramit {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;
  if (!isTramitTipus(b.tipus)) return { ok: false, error: "Tipus de tràmit invàlid" };
  if (!isTramitEstat(b.estat)) return { ok: false, error: "Estat invàlid" };

  const numRegistre = optStr(b.numRegistre, SHORT_RE);
  if (numRegistre === undefined) return { ok: false, error: "Número de registre invàlid" };
  const bopc = optStr(b.bopc, SHORT_RE);
  if (bopc === undefined) return { ok: false, error: "Referència BOPC invàlida" };
  const legislatura = optStr(b.legislatura, /^[0-9A-Za-z]{1,6}$/, 6);
  if (legislatura === undefined) return { ok: false, error: "Legislatura invàlida" };
  const comissioId = optStr(b.comissioId, ID_RE, 64);
  if (comissioId === undefined) return { ok: false, error: "Comissió invàlida" };
  const diputatCodi = optStr(b.diputatCodi, /^[A-Za-z0-9_-]{1,40}$/, 40);
  if (diputatCodi === undefined) return { ok: false, error: "Diputat invàlid" };

  let numTram: string | null = null;
  if (b.numTram !== undefined && b.numTram !== null && b.numTram !== "") {
    if (typeof b.numTram !== "string" || b.numTram.length > 40) return { ok: false, error: "Número de tram invàlid" };
    numTram = normalizeTram(b.numTram);
    if (!numTram) return { ok: false, error: "Número de tram invàlid (format 250-00123/15)" };
  }

  let dataRegistre: Date | null = null;
  if (b.dataRegistre !== undefined && b.dataRegistre !== null && b.dataRegistre !== "") {
    if (typeof b.dataRegistre !== "string") return { ok: false, error: "Data de registre invàlida" };
    const d = new Date(b.dataRegistre);
    if (isNaN(d.getTime())) return { ok: false, error: "Data de registre invàlida" };
    dataRegistre = d;
  }

  return {
    ok: true,
    value: { tipus: b.tipus, estat: b.estat, numRegistre, dataRegistre, numTram, bopc, legislatura, comissioId, diputatCodi },
  };
}

/** Legislatura per defecte (XV) si no es configura PARLAMENT_LEGISLATURA. */
export const LEGISLATURA_DEFECTE = "15";
