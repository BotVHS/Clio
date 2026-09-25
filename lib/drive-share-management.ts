/**
 * Helpers purs (sense BD) per a les rutes de gestió de compartició, "compartit
 * amb mi", recents i purga de versions del Drive. Testejats a
 * __tests__/drive-share-management.test.ts.
 */

export type SharePermis = "LECTURA" | "ESCRIPTURA";

const PERMIS_RANK: Record<SharePermis, number> = { LECTURA: 1, ESCRIPTURA: 2 };

/** Retorna el permís més alt d'una llista (null si és buida). */
export function highestPermis(list: readonly string[]): SharePermis | null {
  let best: SharePermis | null = null;
  for (const p of list) {
    if (p !== "LECTURA" && p !== "ESCRIPTURA") continue;
    if (!best || PERMIS_RANK[p] > PERMIS_RANK[best]) best = p;
  }
  return best;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Valida una data de caducitat: null/"" → sense caducitat; si no, ha de ser una
 * data vàlida i futura. `undefined` es considera error (camp obligatori al PATCH).
 */
export function parseExpiresAt(input: unknown, now: number = Date.now()): ParseResult<Date | null> {
  if (input === null || input === "") return { ok: true, value: null };
  if (typeof input !== "string" && typeof input !== "number") {
    return { ok: false, error: "Cal indicar expiresAt (data ISO o null)" };
  }
  const d = new Date(input);
  if (isNaN(d.getTime())) return { ok: false, error: "Data de caducitat invàlida" };
  if (d.getTime() <= now) return { ok: false, error: "La data de caducitat ha de ser futura" };
  return { ok: true, value: d };
}

/** true si la compartició ha caducat. */
export function isExpired(expiresAt: Date | string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return !isNaN(t) && t <= now;
}

/** Paràmetres de /api/drive/recent: `before` (ISO) i `limit` (1..100, per defecte 20). */
export function parseRecentParams(params: URLSearchParams): ParseResult<{ before: Date | null; limit: number }> {
  const rawLimit = params.get("limit");
  let limit = 20;
  if (rawLimit !== null && rawLimit !== "") {
    const n = Number(rawLimit);
    if (!Number.isFinite(n)) return { ok: false, error: "limit invàlid" };
    limit = Math.min(100, Math.max(1, Math.floor(n)));
  }
  const rawBefore = params.get("before");
  let before: Date | null = null;
  if (rawBefore) {
    before = new Date(rawBefore);
    if (isNaN(before.getTime())) return { ok: false, error: "before ha de ser una data ISO vàlida" };
  }
  return { ok: true, value: { before, limit } };
}

/** Cos de POST /api/drive/versions/purge. */
export function parsePurgeBody(body: unknown): ParseResult<{ olderThanDays: number; all: boolean }> {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid" };
  const { olderThanDays, all } = body as { olderThanDays?: unknown; all?: unknown };
  const n = typeof olderThanDays === "string" ? Number(olderThanDays) : olderThanDays;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 1) {
    return { ok: false, error: "olderThanDays ha de ser un número >= 1" };
  }
  if (n > 36500) return { ok: false, error: "olderThanDays massa gran" };
  return { ok: true, value: { olderThanDays: Math.floor(n), all: all === true } };
}

export const SHARE_TIPUS = ["PUBLIC", "USER", "GRUP"] as const;
export type ShareTipus = (typeof SHARE_TIPUS)[number];

export function isShareTipus(v: unknown): v is ShareTipus {
  return typeof v === "string" && (SHARE_TIPUS as readonly string[]).includes(v);
}
