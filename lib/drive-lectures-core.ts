/**
 * Lectura obligatòria de documents del Drive (part pura, testejada a
 * __tests__/drive-lectures.test.ts). La part amb BD és a lib/drive-lectures.ts.
 */

export const MAX_DESTINATARIS_LECTURA = 500;
/** Sense data límit, es recorda durant aquests dies des de la creació. */
export const RECORDATORI_DIES_SENSE_LIMIT = 14;
/** Amb data límit, es continua recordant fins a aquests dies després de vèncer. */
export const RECORDATORI_DIES_DESPRES_LIMIT = 3;
/** No es recorda el mateix dia de la creació (ja s'ha notificat). */
export const RECORDATORI_MARGE_INICIAL_MS = 20 * 3600_000;

const DAY = 86_400_000;

export interface LecturaInput {
  grupId: string | null;
  userIds: string[];
  dataLimit: Date | null;
}

/** Valida el cos del POST. Retorna un missatge d'error (string) si és invàlid. */
export function parseLecturaInput(body: unknown, now = new Date()): LecturaInput | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const grupId = typeof b.grupId === "string" && b.grupId.trim() ? b.grupId.trim().slice(0, 64) : null;
  let userIds: string[] = [];
  if (b.userIds !== undefined && b.userIds !== null) {
    if (!Array.isArray(b.userIds) || b.userIds.some((u) => typeof u !== "string" || !u || u.length > 64)) {
      return "userIds invàlid";
    }
    userIds = Array.from(new Set(b.userIds as string[]));
  }
  if (userIds.length > MAX_DESTINATARIS_LECTURA) return `Màxim ${MAX_DESTINATARIS_LECTURA} destinataris`;
  if (!grupId && !userIds.length) return "Cal indicar un grup o almenys un usuari";
  let dataLimit: Date | null = null;
  if (b.dataLimit !== undefined && b.dataLimit !== null && b.dataLimit !== "") {
    if (typeof b.dataLimit !== "string") return "Data límit invàlida";
    const d = new Date(b.dataLimit);
    if (isNaN(d.getTime())) return "Data límit invàlida";
    if (d.getTime() < now.getTime() - DAY) return "La data límit no pot ser passada";
    if (d.getTime() > now.getTime() + 366 * DAY) return "La data límit és massa llunyana";
    dataLimit = d;
  }
  return { grupId, userIds, dataLimit };
}

/** Destinataris finals: únics, sense el creador. */
export function mergeDestinataris(
  grupMembres: readonly string[],
  userIds: readonly string[],
  creatorId: string
): string[] {
  return Array.from(new Set([...grupMembres, ...userIds])).filter((u) => u && u !== creatorId);
}

export interface LecturaStatus<U> {
  total: number;
  confirmades: number;
  percent: number;
  confirmats: Array<U & { confirmadaAt: string }>;
  pendents: Array<U & { obertAt: string | null }>;
  vencuda: boolean;
}

/**
 * Estat d'una lectura: % confirmat, pendents (amb si l'han obert, segons
 * l'auditoria DRIVE_NODE_VIEW) i confirmats.
 */
export function computeLecturaStatus<U extends { id: string }>(
  userIds: readonly string[],
  users: ReadonlyMap<string, U>,
  confirmacions: ReadonlyMap<string, Date>,
  oberts: ReadonlyMap<string, Date>,
  dataLimit: Date | null,
  now = new Date()
): LecturaStatus<U> {
  const unique = Array.from(new Set(userIds));
  const confirmats: Array<U & { confirmadaAt: string }> = [];
  const pendents: Array<U & { obertAt: string | null }> = [];
  for (const id of unique) {
    const u = users.get(id) ?? ({ id } as U);
    const c = confirmacions.get(id);
    if (c) confirmats.push({ ...u, confirmadaAt: c.toISOString() });
    else pendents.push({ ...u, obertAt: oberts.get(id)?.toISOString() ?? null });
  }
  confirmats.sort((a, b) => a.confirmadaAt.localeCompare(b.confirmadaAt));
  // Pendents: primer els que ni l'han obert
  pendents.sort((a, b) => (a.obertAt ? 1 : 0) - (b.obertAt ? 1 : 0));
  const total = unique.length;
  return {
    total,
    confirmades: confirmats.length,
    percent: total ? Math.round((confirmats.length / total) * 100) : 0,
    confirmats,
    pendents,
    vencuda: !!dataLimit && dataLimit.getTime() < now.getTime() && pendents.length > 0,
  };
}

/** S'ha d'enviar el recordatori diari d'aquesta lectura avui? */
export function shouldRemind(l: { createdAt: Date; dataLimit: Date | null }, now = new Date()): boolean {
  const t = now.getTime();
  if (t - l.createdAt.getTime() < RECORDATORI_MARGE_INICIAL_MS) return false;
  if (l.dataLimit) return t <= l.dataLimit.getTime() + RECORDATORI_DIES_DESPRES_LIMIT * DAY;
  return t <= l.createdAt.getTime() + RECORDATORI_DIES_SENSE_LIMIT * DAY;
}

/** Text del recordatori segons la data límit. */
export function textRecordatori(nom: string, dataLimit: Date | null, now = new Date()): string {
  if (!dataLimit) return `Recordatori: tens pendent de llegir «${nom}»`;
  const dies = Math.ceil((dataLimit.getTime() - now.getTime()) / DAY);
  if (dies < 0) return `Lectura vençuda: «${nom}»`;
  if (dies === 0) return `Avui venç la lectura de «${nom}»`;
  if (dies === 1) return `Demà venç la lectura de «${nom}»`;
  return `Recordatori: queden ${dies} dies per llegir «${nom}»`;
}
