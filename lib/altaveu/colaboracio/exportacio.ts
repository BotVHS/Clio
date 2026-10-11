/**
 * Altaveu v3 · G2 — punt d'extensió de les rutes compartides (NOMÉS servidor):
 *  - `comprovaAprovacioExport`: a la creació d'exportacions FINAL, si l'àmbit
 *    exigeix aprovació (VideoConfiguracio), cal APROVAT a la revisió actual;
 *    una proposta MCP pendent (propostaEstat = PENDENT) no s'exporta mai;
 *  - `reobreSiAprovat`: desar l'edició d'un projecte APROVAT el torna a ESBORRANY
 *    (amb una entrada REOBRE a l'historial).
 */

import type { Session } from "next-auth";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "../../prisma";
import { audit } from "../../audit-logger";
import { auditAltaveuParams } from "../db";
import { estatDespresDesar, exportPermesaPerAprovacio } from "./regles";
import { configuracioDe } from "./servidor";

/** null si es pot exportar; si no, la resposta 409 `APROVACIO_REQUERIDA` (i queda a l'auditoria). */
export async function comprovaAprovacioExport(
  p: { id: string; espaiMunicipalId: string | null },
  session: Pick<Session, "user">,
  req: Pick<Request, "headers"> | null,
): Promise<Response | null> {
  const [config, row] = await Promise.all([
    configuracioDe(p.espaiMunicipalId),
    prisma.videoProjecte.findUnique({ where: { id: p.id }, select: { estat: true, aprovatRevisio: true, revisio: true, propostaEstat: true } }),
  ]);
  // MCP: una proposta pendent no s'exporta fins que una persona l'accepta
  if (row?.propostaEstat === "PENDENT") {
    await audit(
      auditAltaveuParams(session, req, {
        action: "ALTAVEU_EXPORT_BLOQUEJADA",
        resource: "VideoProjecte",
        resourceId: p.id,
        espaiId: p.espaiMunicipalId,
        details: { motiu: "PROPOSTA_PENDENT", revisio: row.revisio },
      }),
    );
    return NextResponse.json({ error: "Aquest projecte és una proposta: cal acceptar-la abans d'exportar-lo", code: "PROPOSTA_PENDENT", estat: row.estat }, { status: 409 });
  }
  if (!row || exportPermesaPerAprovacio(config.exigirAprovacio, row)) return null;
  await audit(
    auditAltaveuParams(session, req, {
      action: "ALTAVEU_EXPORT_BLOQUEJADA",
      resource: "VideoProjecte",
      resourceId: p.id,
      espaiId: p.espaiMunicipalId,
      details: { estat: row.estat, revisio: row.revisio, aprovatRevisio: row.aprovatRevisio },
    }),
  );
  return NextResponse.json(
    { error: row.estat === "APROVAT" ? "El projecte ha canviat des de l'aprovació: cal tornar-lo a aprovar abans d'exportar" : "Cal que el projecte estigui aprovat abans d'exportar-lo", code: "APROVACIO_REQUERIDA", estat: row.estat },
    { status: 409 },
  );
}

/**
 * Dins la transacció del desat: si l'edició ha canviat i el projecte era
 * APROVAT, torna a ESBORRANY i ho anota a l'historial.
 */
export async function reobreSiAprovat(tx: Prisma.TransactionClient, projecteId: string, userId: string, revisio: number, edicioCanviada: boolean): Promise<boolean> {
  if (!edicioCanviada) return false;
  const p = await tx.videoProjecte.findUnique({ where: { id: projecteId }, select: { estat: true } });
  if (!p || estatDespresDesar(p.estat, true) === p.estat) return false;
  await tx.videoProjecte.update({ where: { id: projecteId }, data: { estat: "ESBORRANY", aprovatPerId: null, aprovatAt: null, aprovatRevisio: null } });
  await tx.videoAprovacio.create({ data: { projecteId, accio: "REOBRE", estat: "ESBORRANY", autorId: userId, comentari: "Edició modificada després de l'aprovació", revisio } });
  return true;
}
