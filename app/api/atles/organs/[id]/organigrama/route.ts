import { NextResponse, type NextRequest } from "next/server";
import type { OrganigramaAmbit, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { auditAtles, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { dadesOrganigrama } from "@/lib/atles-organs-servei";
import type { AtlesOrganigramaResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const AMBIT_ORGANIGRAMA: Record<string, OrganigramaAmbit> = {
  NACIONAL: "NACIONAL",
  VEGUERIA: "VEGUERIA",
  COMARCA: "COMARCAL",
  DISTRICTE: "COMARCAL",
  LOCAL: "LOCAL",
  BARRI: "LOCAL",
  SECTORIAL: "SECTORIAL",
  EXTERIOR: "ALTRE",
};

/**
 * POST /api/atles/organs/[id]/organigrama — genera (o actualitza) un organigrama del
 * mòdul Organigrama amb els càrrecs vigents de l'òrgan (només noms i càrrecs; mai
 * contactes). Requereix també el permís d'edició d'organigrames.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const permOrg = await checkPermission("organigrama", "EDIT");
  if (!permOrg.ok) return permOrg.response;
  const o = await prisma.atlesOrgan.findUnique({
    where: { id: params.id },
    include: {
      tipus: true,
      ambit: { select: { nom: true } },
      carrecs: { where: { dataFi: null }, include: { tipusCarrec: { select: { nom: true, clau: true } }, persona: { select: { nom: true, cognoms: true, anonimitzada: true } } }, orderBy: { ordre: "asc" } },
    },
  });
  if (!o) return noTrobat("Òrgan");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  const dades = dadesOrganigrama(
    { nom: o.nom, ambitNom: o.ambit.nom, tipusNom: o.tipus.nom },
    o.carrecs.map((c) => ({ id: c.id, carrec: c.tipusCarrec.nom, persona: c.persona, lider: c.tipusCarrec.clau.startsWith("PRESIDENT") }))
  ) as unknown as Prisma.InputJsonValue;
  const existent = o.organigramaId ? await prisma.organigrama.findUnique({ where: { id: o.organigramaId }, select: { id: true } }) : null;
  const org = existent
    ? await prisma.organigrama.update({ where: { id: existent.id }, data: { dades, editatPerId: g.ctx.userId, revisio: { increment: 1 } }, select: { id: true } })
    : await prisma.organigrama.create({
        data: { nom: o.nom, descripcio: `Generat des de l'Atles (${o.tipus.nom})`, ambit: AMBIT_ORGANIGRAMA[o.tipus.nivell] ?? "ALTRE", territori: o.ambit.nom, dades, creatPerId: g.ctx.userId, editatPerId: g.ctx.userId },
        select: { id: true },
      });
  if (!existent) await prisma.atlesOrgan.update({ where: { id: o.id }, data: { organigramaId: org.id } });
  await auditAtles(g.ctx, "ATLES_ORGANIGRAMA_GENERATE", "AtlesOrgan", o.id, { organigramaId: org.id, actualitzat: !!existent });
  return NextResponse.json({ organigramaId: org.id, actualitzat: !!existent } satisfies AtlesOrganigramaResposta);
}
