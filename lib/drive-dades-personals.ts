/**
 * Dades personals al Drive (RGPD) — part de servidor.
 *
 *  - desarDadesPersonalsNode: després de l'extracció de text (lib/drive-ia),
 *    desa a DriveNode.dadesPersonals el resum de tipus + recomptes (mostres
 *    emmascarades, MAI valors en clar).
 *  - resumDadesPersonalsSubarbre: agregat d'un node i (si és carpeta) dels seus
 *    descendents vius.
 *  - guardPublicShareDadesPersonals: crear un enllaç PÚBLIC d'un node amb dades
 *    personals exigeix `{confirmaDadesPersonals: true, motiu}` → auditoria.
 */

import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { audit, getClientIp, getUserAgent } from "./audit-logger";
import {
  buildDadesPersonalsInfo,
  parseDadesPersonals,
  PII_CATEGORIA_ESPECIAL,
  PII_TIPUS,
  type PiiTipus,
} from "./pii-detector";

/** No llança mai: un error aquí no ha de fer fallar el processament IA. */
export async function desarDadesPersonalsNode(nodeId: string, text: string | null | undefined): Promise<void> {
  try {
    const info = buildDadesPersonalsInfo(text);
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { dadesPersonals: info ? (info as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
  } catch (err) {
    logger.error({ err, nodeId }, "[drive-dades-personals] Error desant la detecció");
  }
}

export interface ResumSubarbre {
  /** Nodes (del subarbre) amb dades personals */
  nodes: number;
  categoriaEspecial: boolean;
  tipus: { tipus: PiiTipus; count: number }[];
}

/** Agregat de dades personals del node i els seus descendents vius (màx. 5000 nodes). */
export async function resumDadesPersonalsSubarbre(nodeId: string): Promise<ResumSubarbre | null> {
  const rows = await prisma.$queryRaw<Array<{ dadesPersonals: unknown }>>`
    WITH RECURSIVE tree AS (
      SELECT id, "dadesPersonals", ARRAY[id] AS path FROM "DriveNode" WHERE id = ${nodeId}
      UNION ALL
      SELECT d.id, d."dadesPersonals", t.path || d.id FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path) AND d.eliminat = false
    )
    SELECT "dadesPersonals" FROM tree WHERE "dadesPersonals" IS NOT NULL LIMIT 5000
  `;
  const counts = new Map<PiiTipus, number>();
  let nodes = 0;
  for (const r of rows) {
    const info = parseDadesPersonals(r.dadesPersonals);
    if (!info) continue;
    nodes++;
    for (const t of info.tipus) counts.set(t.tipus, (counts.get(t.tipus) ?? 0) + t.count);
  }
  if (!nodes) return null;
  const tipus = PII_TIPUS.filter((t) => counts.has(t)).map((t) => ({ tipus: t, count: counts.get(t)! }));
  return { nodes, categoriaEspecial: tipus.some((t) => PII_CATEGORIA_ESPECIAL.has(t.tipus)), tipus };
}

export const CODI_CONFIRMACIO_DADES_PERSONALS = "DADES_PERSONALS_CONFIRMACIO";
export const MOTIU_MIN = 10;
export const MOTIU_MAX = 500;

/**
 * Guarda per a la creació d'un enllaç PÚBLIC. Retorna una resposta 409 si cal
 * confirmació (o el motiu no és vàlid), o null si es pot continuar (sense dades
 * personals, o confirmat → queda auditat amb severitat CRITICAL).
 */
export async function guardPublicShareDadesPersonals(
  req: NextRequest,
  user: Session["user"],
  nodeId: string,
  body: unknown
): Promise<Response | null> {
  let resum: ResumSubarbre | null;
  try {
    resum = await resumDadesPersonalsSubarbre(nodeId);
  } catch (err) {
    logger.error({ err, nodeId }, "[drive-dades-personals] Error comprovant dades personals");
    resum = null;
  }
  if (!resum) return null;

  const b = (body ?? {}) as { confirmaDadesPersonals?: unknown; motiu?: unknown };
  const motiu = typeof b.motiu === "string" ? b.motiu.trim() : "";
  if (b.confirmaDadesPersonals !== true || motiu.length < MOTIU_MIN) {
    return Response.json(
      {
        error:
          b.confirmaDadesPersonals === true
            ? `Cal indicar un motiu (mínim ${MOTIU_MIN} caràcters)`
            : "Aquest element conté dades personals: cal confirmar-ho i indicar el motiu per crear un enllaç públic",
        code: CODI_CONFIRMACIO_DADES_PERSONALS,
        dadesPersonals: resum,
      },
      { status: 409 }
    );
  }

  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DRIVE_PERSONAL_DATA_PUBLIC_SHARE",
    resource: "DriveNode",
    resourceId: nodeId,
    details: {
      motiu: motiu.slice(0, MOTIU_MAX),
      nodesAmbDades: resum.nodes,
      categoriaEspecial: resum.categoriaEspecial,
      tipus: resum.tipus.map((t) => `${t.tipus}:${t.count}`).join(","),
    },
    outcome: "SUCCESS",
    severity: "CRITICAL",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return null;
}
