/**
 * Retenció legal i política de retenció del Drive — part pura (testejada a
 * __tests__/drive-retencio.test.ts). La part amb BD és a lib/drive-retencio.ts.
 */

export interface TreeRowLike {
  id: string;
  parentId: string | null;
}

/**
 * Filtra les files d'un subarbre que es poden purgar definitivament.
 * `held` = ids sota retenció legal (el node o algun avantpassat en té).
 * Es conserven:
 *  - els nodes retinguts (i, per construcció, tot el seu subarbre, perquè
 *    `held` ja inclou els descendents d'un node retingut);
 *  - els avantpassats (dins de `rows`) d'un node retingut: esborrar-los
 *    arrossegaria el node retingut per l'ON DELETE CASCADE de parentId.
 */
export function filterPurgeableRows<T extends TreeRowLike>(rows: readonly T[], held: ReadonlySet<string>): T[] {
  if (!held.size) return rows.slice();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const keep = new Set<string>();
  for (const r of rows) {
    if (!held.has(r.id)) continue;
    // El node retingut + la cadena d'avantpassats dins del subarbre
    let cur: T | undefined = r;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      keep.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  // Descendents d'un node conservat que siguin retinguts ja hi són; la resta de
  // descendents d'un avantpassat conservat es poden purgar (esborrat explícit).
  // Però un descendent d'un node RETINGUT sempre s'ha de conservar:
  const heldRoots = rows.filter((r) => held.has(r.id)).map((r) => r.id);
  if (heldRoots.length) {
    const children = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.parentId) continue;
      const list = children.get(r.parentId) ?? [];
      list.push(r.id);
      children.set(r.parentId, list);
    }
    const queue = [...heldRoots];
    while (queue.length) {
      const id = queue.pop()!;
      for (const c of children.get(id) ?? []) {
        if (keep.has(c)) continue;
        keep.add(c);
        queue.push(c);
      }
    }
  }
  return rows.filter((r) => !keep.has(r.id));
}

export const RETENCIO_DIES_MAX = 36500; // 100 anys
export const HOLD_MOTIU_MAX = 500;

export interface RetencioInput {
  legalHold?: boolean;
  holdMotiu?: string | null;
  eliminarDespresDies?: number | null;
}

/** Valida el cos de PUT /api/drive/nodes/[id]/retencio. */
export function parseRetencioBody(body: unknown): { ok: true; value: RetencioInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Cos invàlid" };
  const b = body as Record<string, unknown>;
  const out: RetencioInput = {};
  if (b.legalHold !== undefined) {
    if (typeof b.legalHold !== "boolean") return { ok: false, error: "legalHold ha de ser booleà" };
    out.legalHold = b.legalHold;
  }
  if (b.holdMotiu !== undefined) {
    if (b.holdMotiu !== null && typeof b.holdMotiu !== "string") return { ok: false, error: "Motiu invàlid" };
    const m = typeof b.holdMotiu === "string" ? b.holdMotiu.replace(/\s+/g, " ").trim() : "";
    if (m.length > HOLD_MOTIU_MAX) return { ok: false, error: `El motiu no pot superar ${HOLD_MOTIU_MAX} caràcters` };
    out.holdMotiu = m || null;
  }
  if (b.eliminarDespresDies !== undefined) {
    const d = b.eliminarDespresDies;
    if (d !== null && (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > RETENCIO_DIES_MAX)) {
      return { ok: false, error: `Els dies de retenció han de ser un enter entre 1 i ${RETENCIO_DIES_MAX}` };
    }
    out.eliminarDespresDies = d as number | null;
  }
  if (out.legalHold === undefined && out.holdMotiu === undefined && out.eliminarDespresDies === undefined) {
    return { ok: false, error: "No hi ha res a actualitzar" };
  }
  if (out.legalHold === true && !out.holdMotiu) {
    return { ok: false, error: "Cal indicar el motiu de la retenció legal" };
  }
  return { ok: true, value: out };
}

export interface RetentionCandidate {
  id: string;
  tipus: string;
  createdAt: Date;
  /** Node amb la política més propera */
  root: string;
  dies: number;
}

/** Fitxers que han superat els dies de la seva política (la més propera). */
export function pickExpired(rows: readonly RetentionCandidate[], now: Date): RetentionCandidate[] {
  return rows.filter(
    (r) => r.tipus === "FITXER" && r.dies > 0 && r.createdAt.getTime() < now.getTime() - r.dies * 86_400_000
  );
}

/** Retenció (dies) dels registres d'auditoria DRIVE_* (per defecte 2 anys). */
export function driveAuditRetentionDays(env: Record<string, string | undefined> = process.env): number {
  const n = parseInt(env.AUDIT_LOG_DRIVE_RETENTION_DAYS ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 730;
}
