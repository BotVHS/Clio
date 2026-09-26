/**
 * Estats de document i tasques/revisions del Drive — part pura (sense BD).
 * Testejat a __tests__/drive-tasques.test.ts. La part amb BD és a
 * lib/drive-tasques.ts; el cron de recordatoris a lib/drive-tasques-cron.ts.
 */

export const DRIVE_ESTATS = ["ESBORRANY", "REVISIO", "APROVAT", "ARXIVAT"] as const;
export type DriveEstatValue = (typeof DRIVE_ESTATS)[number];

export const ESTAT_INFO: Record<DriveEstatValue, { label: string; badge: string; dot: string }> = {
  ESBORRANY: { label: "Esborrany", badge: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  REVISIO: { label: "En revisió", badge: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  APROVAT: { label: "Aprovat", badge: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  ARXIVAT: { label: "Arxivat", badge: "bg-zinc-100 text-zinc-500", dot: "bg-zinc-400" },
};

export function isDriveEstat(v: unknown): v is DriveEstatValue {
  return typeof v === "string" && (DRIVE_ESTATS as readonly string[]).includes(v);
}

/** Es notifica el propietari i els assignats quan una revisió s'aprova. */
export function isAprovacio(anterior: string | null | undefined, nou: string | null | undefined): boolean {
  return anterior === "REVISIO" && nou === "APROVAT";
}

// ─── Tasques ────────────────────────────────────────────────────────────────

export const TASCA_TEXT_MAX = 500;
/** Tasques obertes màximes per node (evita abusos). */
export const MAX_TASQUES_NODE = 100;
/** Venciment raonable: entre fa 1 any i d'aquí a 5 anys. */
const VENCIMENT_MIN_MS = -365 * 24 * 3600_000;
const VENCIMENT_MAX_MS = 5 * 365 * 24 * 3600_000;

export function parseTascaText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  if (!t || t.length > TASCA_TEXT_MAX) return null;
  return t;
}

/**
 * Venciment d'una petició: `undefined` = no informat, `null` = sense venciment,
 * `Date` = vàlid, `"invalid"` = error de validació.
 */
export function parseVenciment(v: unknown, now = Date.now()): Date | null | undefined | "invalid" {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string" && typeof v !== "number") return "invalid";
  const d = new Date(v);
  const t = d.getTime();
  if (!Number.isFinite(t)) return "invalid";
  if (t < now + VENCIMENT_MIN_MS || t > now + VENCIMENT_MAX_MS) return "invalid";
  return d;
}

// ─── Recordatoris (cron horari) ─────────────────────────────────────────────

export const RECORDATORI_ABANS_MS = 24 * 3600_000;

export interface TascaRecordatoriRow {
  venciment: Date | null;
  fetaAt: Date | null;
  recordatoriEnviatAt: Date | null;
  vencudaAvisadaAt: Date | null;
}

/**
 * Quin avís toca enviar ara (com a màxim un per crida, i cadascun una sola vegada):
 *  - "vencuda": el venciment ja ha passat i encara no s'ha avisat.
 *  - "aviat": vençà en menys de 24 h i encara no s'ha enviat el recordatori.
 */
export function recordatoriPendent(t: TascaRecordatoriRow, now = Date.now()): "aviat" | "vencuda" | null {
  if (!t.venciment || t.fetaAt) return null;
  const v = t.venciment.getTime();
  if (v <= now) return t.vencudaAvisadaAt ? null : "vencuda";
  if (v - now <= RECORDATORI_ABANS_MS) return t.recordatoriEnviatAt ? null : "aviat";
  return null;
}

// ─── Safata "Per a mi" ──────────────────────────────────────────────────────

export type InboxTipus = "tasca" | "notificacio" | "suggeriment" | "pujada";

export interface InboxItem {
  /** Clau única dins la safata: `${tipus}:${id}` */
  key: string;
  tipus: InboxTipus;
  id: string;
  nodeId: string | null;
  titol: string;
  detall: string | null;
  /** Data d'ordenació (ISO) */
  data: string;
  venciment?: string | null;
  vencuda?: boolean;
  /** Només suggeriments */
  tagsSuggerits?: string[];
  carpetaSuggerida?: { id: string; nom: string } | null;
}

/**
 * Ordre de la safata: primer les tasques vençudes, després les que tenen
 * venciment (el més proper primer), i la resta de més nou a més antic.
 */
export function ordenarInbox(items: InboxItem[]): InboxItem[] {
  const rank = (i: InboxItem) => (i.vencuda ? 0 : i.venciment ? 1 : 2);
  return [...items].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    if (a.venciment && b.venciment) return a.venciment.localeCompare(b.venciment);
    return b.data.localeCompare(a.data);
  });
}

export const POSPOSAR_OPCIONS = { "1d": 24 * 3600_000, "1w": 7 * 24 * 3600_000 } as const;
export type PosposarOpcio = keyof typeof POSPOSAR_OPCIONS;

export function posposarFins(opcio: unknown, now = Date.now()): Date | null {
  if (opcio !== "1d" && opcio !== "1w") return null;
  return new Date(now + POSPOSAR_OPCIONS[opcio]);
}
