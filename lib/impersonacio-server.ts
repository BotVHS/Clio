/**
 * Impersonació (MASTER) — part amb BD. NOMÉS servidor (Node).
 *
 * L'estat autoritatiu és a la UserSession del login del MASTER
 * (impersonantUserId, impersonacioIniciAt, impersonacioExpiraAt). Vegeu
 * lib/impersonacio.ts per al model de seguretat complet.
 */

import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { esMaster } from "./roles";
import {
  caducitatImpersonacio,
  validaIniciImpersonacio,
  type ImpersonacioToken,
  type MotiuRebuigImpersonacio,
} from "./impersonacio";

export type MotiuFiImpersonacio = "SORTIDA" | "EXPIRADA" | "NO_MASTER" | "DESTI_INVALID" | "LOGOUT";

interface Meta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Tanca la impersonació d'una sessió (si n'hi havia) i ho audita.
 * Retorna cert si hi havia una impersonació oberta.
 */
export async function tancaImpersonacio(opts: {
  sid: string;
  realUserId: string;
  realEmail?: string | null;
  motiu: MotiuFiImpersonacio;
  meta?: Meta;
}): Promise<boolean> {
  const record = await prisma.userSession
    .findUnique({ where: { id: opts.sid }, select: { impersonantUserId: true, impersonacioIniciAt: true } })
    .catch(() => null);
  if (!record?.impersonantUserId) return false;

  // updateMany amb la condició: si dues peticions la tanquen alhora, només una l'audita
  const r = await prisma.userSession
    .updateMany({
      where: { id: opts.sid, impersonantUserId: record.impersonantUserId },
      data: { impersonantUserId: null, impersonacioIniciAt: null, impersonacioExpiraAt: null },
    })
    .catch(() => ({ count: 0 }));
  if (r.count === 0) return false;

  const durada = record.impersonacioIniciAt ? Math.round((Date.now() - record.impersonacioIniciAt.getTime()) / 1000) : null;
  await audit({
    userId: opts.realUserId,
    userEmail: opts.realEmail ?? null,
    sessionId: opts.sid,
    action: "MASTER_IMPERSONACIO_FI",
    resource: "User",
    resourceId: record.impersonantUserId,
    details: { motiu: opts.motiu, impersonatorId: opts.realUserId, targetId: record.impersonantUserId, duradaSegons: durada },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: opts.meta?.ipAddress ?? null,
    userAgent: opts.meta?.userAgent ?? null,
  }).catch(() => null);
  return true;
}

/**
 * Llegeix (i valida) la impersonació activa d'una sessió des de la BD. Si ha
 * caducat, el MASTER ja no ho és o el destí ja no és vàlid, la tanca i
 * l'audita. Cridat des del callback jwt() de lib/auth.ts en cada revalidació.
 */
export async function resolImpersonacioDb(opts: {
  sid: string;
  realUserId: string;
  realRole: string;
  record: { impersonantUserId: string | null; impersonacioIniciAt: Date | null; impersonacioExpiraAt: Date | null } | null;
  now: number;
}): Promise<ImpersonacioToken | null> {
  const rec = opts.record;
  if (!rec?.impersonantUserId) return null;

  const tanca = async (motiu: MotiuFiImpersonacio) => {
    await tancaImpersonacio({ sid: opts.sid, realUserId: opts.realUserId, motiu }).catch(() => null);
    return null;
  };

  if (!esMaster(opts.realRole)) return tanca("NO_MASTER");
  const expiraAt = rec.impersonacioExpiraAt?.getTime() ?? 0;
  if (expiraAt <= opts.now) return tanca("EXPIRADA");

  const target = await prisma.user.findUnique({
    where: { id: rec.impersonantUserId },
    select: { id: true, name: true, email: true, role: true, active: true, mcpOnly: true, municipiOnly: true },
  });
  if (!target || !target.active || esMaster(target.role) || target.id === opts.realUserId) return tanca("DESTI_INVALID");

  return {
    targetId: target.id,
    targetName: target.name,
    targetEmail: target.email,
    targetRole: target.role,
    targetMcpOnly: target.mcpOnly,
    targetMunicipiOnly: target.municipiOnly,
    iniciAt: rec.impersonacioIniciAt?.getTime() ?? opts.now,
    expiraAt,
  };
}

/**
 * Inicia una impersonació a la sessió `sid` del MASTER `realUserId`. Es valida
 * amb el rol REAL de la BD (mai amb el de la sessió). No toca el JWT: qui la
 * crida ha de refrescar-lo (unstable_update) perquè el token l'adopti.
 */
export async function iniciaImpersonacio(opts: {
  sid: string;
  realUserId: string;
  targetId: string;
  meta?: Meta;
}): Promise<{ ok: true; expiraAt: number; target: { id: string; name: string } } | { ok: false; motiu: MotiuRebuigImpersonacio }> {
  const [actor, record, target] = await Promise.all([
    prisma.user.findUnique({ where: { id: opts.realUserId }, select: { id: true, email: true, role: true, active: true } }),
    prisma.userSession.findUnique({ where: { id: opts.sid }, select: { userId: true, revokedAt: true, impersonantUserId: true, impersonacioExpiraAt: true } }),
    prisma.user.findUnique({ where: { id: opts.targetId }, select: { id: true, name: true, email: true, role: true, active: true } }),
  ]);

  const sessioValida = !!record && record.userId === opts.realUserId && !record.revokedAt;
  const impersonant =
    !!record?.impersonantUserId && (record.impersonacioExpiraAt?.getTime() ?? 0) > Date.now();
  const v = validaIniciImpersonacio(
    { id: opts.realUserId, role: actor?.active && sessioValida ? actor.role : null, impersonant },
    target
  );

  if (!v.ok) {
    await audit({
      userId: opts.realUserId,
      userEmail: actor?.email ?? null,
      sessionId: opts.sid,
      action: "MASTER_IMPERSONACIO_INICI",
      resource: "User",
      resourceId: opts.targetId,
      details: { motiu: v.motiu, targetId: opts.targetId },
      outcome: "FAILURE",
      severity: v.motiu === "NO_MASTER" ? "CRITICAL" : "WARN",
      ipAddress: opts.meta?.ipAddress ?? null,
      userAgent: opts.meta?.userAgent ?? null,
    }).catch(() => null);
    return v;
  }

  const ara = new Date();
  const expiraAt = caducitatImpersonacio(ara.getTime());
  await prisma.userSession.update({
    where: { id: opts.sid },
    data: { impersonantUserId: target!.id, impersonacioIniciAt: ara, impersonacioExpiraAt: new Date(expiraAt) },
  });

  await audit({
    userId: opts.realUserId,
    userEmail: actor?.email ?? null,
    sessionId: opts.sid,
    action: "MASTER_IMPERSONACIO_INICI",
    resource: "User",
    resourceId: target!.id,
    details: { impersonatorId: opts.realUserId, targetId: target!.id, targetRole: target!.role, expiraAt: new Date(expiraAt).toISOString() },
    outcome: "SUCCESS",
    severity: "CRITICAL",
    ipAddress: opts.meta?.ipAddress ?? null,
    userAgent: opts.meta?.userAgent ?? null,
  }).catch(() => null);

  return { ok: true, expiraAt, target: { id: target!.id, name: target!.name } };
}
