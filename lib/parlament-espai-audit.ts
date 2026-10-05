/**
 * Auditoria dels espais parlamentaris — ISO/IEC 27001:2022 A.8.15. NOMÉS servidor.
 *
 * Embolcall fi sobre audit() perquè totes les rutes /api/parlament/espais/[slug]/...
 * deixin el rastre amb el mateix format:
 *
 *   await auditParlament(perm, req, { action: "PARLAMENT_TASCA_UPDATE", resource: "ParlamentTasca", resourceId: tasca.id,
 *     details: { camps: campsCanviats(parsed.data) } });
 *
 * - Sempre details.espaiId i details.slug (i la columna AuditLog.espaiId).
 * - Usuari, IP i User-Agent de la petició.
 * - Mai continguts ni dades personals: ids, recomptes, noms de camps canviats i,
 *   per a camps de configuració petits (enums, booleans), valor antic → nou.
 */

import type { Session } from "next-auth";
import type { LogOutcome, LogSeverity } from "@prisma/client";
import type { NextRequest } from "next/server";
import { audit, getClientIp, getUserAgent, type AuditAction } from "./audit-logger";

/** El que cal de requireParlamentApi() (perm.ok === true) per auditar. */
export interface ParlamentAuditActor {
  session: Pick<Session, "user"> | { user: { id: string; email?: string | null } };
  access: { espai: { id: string; slug: string } };
}

export interface ParlamentAuditEvent {
  action: AuditAction;
  resource: string;
  resourceId?: string | null;
  details?: Record<string, unknown> | null;
  outcome?: LogOutcome;
  severity?: LogSeverity;
}

type RequestLike = Pick<Request, "headers"> | null | undefined;

/** Claus de details que porten llistes de noms de camps (es desen com a text, no com a recompte). */
const CLAUS_LLISTA_CAMPS = new Set(["camps", "campsCanviats"]);

/**
 * Detalls normalitzats d'un event parlamentari: espaiId i slug sempre presents
 * (no se'ls pot sobreescriure des de la crida) i les llistes de camps com a text
 * (audit() redueix les llistes a la seva longitud).
 */
export function parlamentAuditDetails(
  espai: { id: string; slug: string },
  details?: Record<string, unknown> | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details ?? {})) {
    if (v === undefined) continue;
    if (CLAUS_LLISTA_CAMPS.has(k) && Array.isArray(v)) out[k] = v.filter((x) => typeof x === "string").join(",");
    else out[k] = v;
  }
  out.espaiId = espai.id;
  out.slug = espai.slug;
  return out;
}

/** Noms dels camps presents en un objecte de canvis (PATCH), ordenats i separats per comes. */
export function campsCanviats(data: Record<string, unknown> | null | undefined): string {
  if (!data) return "";
  return Object.keys(data)
    .filter((k) => data[k] !== undefined)
    .sort()
    .join(",");
}

/** Cert si un valor és prou petit i no personal per desar-lo tal qual (enum, booleà, número). */
function valorSegur(v: unknown): boolean {
  if (v === null || typeof v === "boolean" || typeof v === "number") return true;
  return typeof v === "string" && v.length <= 40 && /^[A-Za-z0-9_.:-]*$/.test(v);
}

/**
 * Valor antic → nou dels camps de configuració indicats que han canviat. Només
 * per a valors petits (enums, booleans, números); la resta es marca com a
 * «canviat» sense revelar-ne el contingut.
 */
export function canvisConfig(
  abans: Record<string, unknown> | null | undefined,
  despres: Record<string, unknown> | null | undefined,
  claus: readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of claus) {
    const a = abans?.[k];
    const d = despres?.[k];
    if (d === undefined || JSON.stringify(a) === JSON.stringify(d)) continue;
    out[k] = valorSegur(a) && valorSegur(d) ? `${String(a ?? "∅")}→${String(d ?? "∅")}` : "canviat";
  }
  return out;
}

/**
 * Escriu l'event d'auditoria d'un espai parlamentari. Mai llança (com audit()).
 * `req` pot ser null (tasques en segon pla): llavors no hi ha IP ni User-Agent.
 */
export async function auditParlament(actor: ParlamentAuditActor, req: RequestLike, ev: ParlamentAuditEvent): Promise<void> {
  const espai = actor.access.espai;
  const user = actor.session.user as { id: string; email?: string | null };
  await audit({
    userId: user.id,
    userEmail: user.email ?? null,
    action: ev.action,
    resource: ev.resource,
    resourceId: ev.resourceId ?? null,
    details: parlamentAuditDetails(espai, ev.details),
    espaiId: espai.id,
    ipAddress: req ? getClientIp(req as NextRequest) : null,
    userAgent: req ? getUserAgent(req as NextRequest) : null,
    outcome: ev.outcome ?? "SUCCESS",
    severity: ev.severity ?? (ev.outcome && ev.outcome !== "SUCCESS" ? "WARN" : "INFO"),
  }).catch(() => null);
}
