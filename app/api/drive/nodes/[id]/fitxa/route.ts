// GET /api/drive/nodes/[id]/fitxa — fitxa IA d'un fitxer (tipus, autor, data,
// punts clau i entitats amb les coincidències a Clio). Es genera en el
// processament IA (lib/drive-fitxa.ts); per regenerar-la, reprocessar el fitxer.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { hasPermission } from "@/lib/permissions";
import { readFitxaIA, entitatCercaUrl } from "@/lib/drive-fitxa-core";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  if (!(await getNodeAccess(session.user, id)).canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { fitxaIA: true, processatIA: true },
  });
  if (!node) return errorResponse("No trobat", "NOT_FOUND", 404);

  const fitxa = readFitxaIA(node.fitxaIA);
  if (!fitxa) return Response.json({ fitxa: null, processatIA: node.processatIA });

  const [canMunicipi, canEditDrive] = await Promise.all([
    hasPermission(session.user.id, session.user.role, "municipi", "VIEW"),
    hasPermission(session.user.id, session.user.role, "drive", "EDIT"),
  ]);

  const municipiIds = fitxa.coincidencies.municipis.map((m) => m.municipiId);
  const [vinculats, existents] = await Promise.all([
    municipiIds.length
      ? prisma.driveEnllac.findMany({
          where: { nodeId: id, entitatTipus: "MUNICIPI", entitatId: { in: municipiIds } },
          select: { entitatId: true },
        })
      : Promise.resolve([]),
    // Descarta coincidències amb municipis esborrats després de generar la fitxa
    municipiIds.length
      ? prisma.municipi.findMany({ where: { id: { in: municipiIds } }, select: { id: true } })
      : Promise.resolve([]),
  ]);
  const linked = new Set(vinculats.map((v) => v.entitatId));
  const alive = new Set(existents.map((m) => m.id));

  return Response.json({
    processatIA: node.processatIA,
    canVincular: canMunicipi && canEditDrive,
    fitxa: {
      tipusDocument: fitxa.tipusDocument,
      autorOGrup: fitxa.autorOGrup,
      data: fitxa.data,
      puntsClau: fitxa.puntsClau,
      persones: fitxa.persones.map((text) => {
        const m = fitxa.coincidencies.persones.find((p) => p.text === text);
        return {
          text,
          persona: m ? { id: m.personId, nom: m.nom, codiPersona: m.codiPersona } : null,
          url: entitatCercaUrl(m?.nom ?? text),
        };
      }),
      organitzacions: fitxa.organitzacions.map((text) => ({ text, url: entitatCercaUrl(text) })),
      municipis: fitxa.municipis.map((text) => {
        const m = fitxa.coincidencies.municipis.find((c) => c.text === text && alive.has(c.municipiId));
        return {
          text,
          municipi: m && canMunicipi ? { id: m.municipiId, nom: m.nom, vinculat: linked.has(m.municipiId) } : null,
          url: entitatCercaUrl(m?.nom ?? text),
        };
      }),
      model: fitxa.model,
      generatAt: fitxa.generatAt,
    },
  });
}
