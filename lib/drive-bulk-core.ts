/**
 * Operacions massives del Drive (POST /api/drive/bulk): validació del cos i
 * càlcul de les etiquetes/color resultants. Lògica pura (sense BD), testejada
 * a __tests__/drive-bulk-rename.test.ts. La part amb BD és a lib/drive-bulk.ts.
 */
import { normalizeTag, MAX_TAG_LEN } from "./drive-tags";
import { MAX_BULK_IDS, validateRenameOptions, type BulkRenameOptions } from "./drive-bulk-rename";

export type BulkOp = "tag" | "untag" | "rename" | "color";
export const BULK_OPS: readonly BulkOp[] = ["tag", "untag", "rename", "color"];

/** Mateixos límits que PUT /api/drive/nodes/[id] */
export const MAX_TAGS_PER_NODE = 50;
export const MAX_TAGS_TOTAL_LEN = 1000;

export type BulkRequest =
  | { ids: string[]; op: "tag" | "untag"; tags: string[]; dryRun: boolean }
  | { ids: string[]; op: "rename"; rename: BulkRenameOptions; dryRun: boolean }
  | { ids: string[]; op: "color"; color: string | null; dryRun: boolean };

export const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

/** Valida i normalitza el cos de la petició. */
export function parseBulkRequest(body: unknown): { ok: true; value: BulkRequest } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.ids) || !b.ids.length) return { ok: false, error: "Cal almenys un element" };
  if (b.ids.length > MAX_BULK_IDS) return { ok: false, error: `Màxim ${MAX_BULK_IDS} elements per operació` };
  if (b.ids.some((id) => typeof id !== "string" || !id || id.length > 100)) return { ok: false, error: "Ids no vàlids" };
  const ids = Array.from(new Set(b.ids as string[]));
  const op = b.op as BulkOp;
  if (!BULK_OPS.includes(op)) return { ok: false, error: "Operació no vàlida" };
  const dryRun = b.dryRun === true;

  if (op === "tag" || op === "untag") {
    if (!Array.isArray(b.tags) || !b.tags.length || b.tags.length > MAX_TAGS_PER_NODE) {
      return { ok: false, error: "Cal indicar entre 1 i 50 etiquetes" };
    }
    if (b.tags.some((t) => typeof t !== "string" || t.length > MAX_TAG_LEN)) return { ok: false, error: "Etiquetes no vàlides" };
    const tags: string[] = [];
    const keys = new Set<string>();
    for (const raw of b.tags as string[]) {
      const t = raw.trim().replace(/\s+/g, " ");
      const k = normalizeTag(t);
      if (!t || !k || keys.has(k)) continue;
      keys.add(k);
      tags.push(t);
    }
    if (!tags.length) return { ok: false, error: "Etiquetes buides" };
    return { ok: true, value: { ids, op, tags, dryRun } };
  }
  if (op === "color") {
    const color = b.color;
    if (color !== null && (typeof color !== "string" || !COLOR_RE.test(color))) return { ok: false, error: "Color invàlid" };
    return { ok: true, value: { ids, op, color: color as string | null, dryRun } };
  }
  const r = (b.rename ?? {}) as Record<string, unknown>;
  if (typeof r !== "object" || Array.isArray(r)) return { ok: false, error: "Opcions de reanomenament no vàlides" };
  const rename: BulkRenameOptions = {
    patro: typeof r.patro === "string" ? r.patro : undefined,
    cerca: typeof r.cerca === "string" ? r.cerca : undefined,
    substitueix: typeof r.substitueix === "string" ? r.substitueix : undefined,
    regex: r.regex === true,
    majuscules: r.majuscules === true,
    inici: r.inici === undefined || r.inici === null || r.inici === "" ? undefined : Number(r.inici),
  };
  const err = validateRenameOptions(rename);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { ids, op, rename, dryRun } };
}

/** Afegeix etiquetes (sense duplicats normalitzats). Error si se superen els límits. */
export function addTags(current: readonly string[], add: readonly string[]): { tags: string[] } | { error: string } {
  const out = [...current];
  const keys = new Set(current.map(normalizeTag));
  for (const t of add) {
    const k = normalizeTag(t);
    if (keys.has(k)) continue;
    keys.add(k);
    out.push(t);
  }
  if (out.length > MAX_TAGS_PER_NODE) return { error: "Massa etiquetes (màxim 50)" };
  if (out.reduce((a, t) => a + t.length, 0) > MAX_TAGS_TOTAL_LEN) return { error: "El total d'etiquetes és massa llarg" };
  return { tags: out };
}

/** Treu les etiquetes indicades (comparació normalitzada: "Lleis" = "lleis"). */
export function removeTags(current: readonly string[], remove: readonly string[]): string[] {
  const keys = new Set(remove.map(normalizeTag));
  return current.filter((t) => !keys.has(normalizeTag(t)));
}

export function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}
