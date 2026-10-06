import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { ESTAT_COMPROMIS, type EntradaSeguiment } from "@/lib/parlament-plens-ia";
import { COMPROMIS_INCLUDE, serialitzarCompromis } from "@/lib/parlament-plens-ia-server";
import { potAnalitzarSessio } from "@/lib/parlament-plens-ia-access";

type Params = { params: { slug: string; id: string } };

const schema = z.object({
  estat: z.enum(ESTAT_COMPROMIS).optional(),
  nota: z.string().trim().max(2000).optional(),
  dataPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

/** PATCH { estat?, nota?, dataPrevista? } — verificació manual d'un compromís (plens/comissions.analitzar sobre la sessió). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.analitzar", "comissions.analitzar"]);
  if (!perm.ok) return perm.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  if (!/^[a-z0-9]{10,40}$/i.test(params.id)) return errorResponse("Compromís no trobat", "NOT_FOUND", 404);
  const c = await prisma.parlamentCompromis.findFirst({ where: { id: params.id, espaiId: perm.access.espai.id }, include: COMPROMIS_INCLUDE });
  if (!c) return errorResponse("Compromís no trobat", "NOT_FOUND", 404);
  if (!potAnalitzarSessio(perm.access, c.sessio.organCodi)) return errorResponse("No tens permís per actualitzar aquest compromís", "FORBIDDEN", 403);
  const d = parsed.data;
  const seguiment = Array.isArray(c.seguiment) ? (c.seguiment as unknown[]) : [];
  if (d.estat || d.nota) {
    const e: EntradaSeguiment = { data: new Date().toISOString(), estat: d.estat ?? (c.estat as EntradaSeguiment["estat"]), nota: d.nota ?? "", origen: "MANUAL", autor: perm.session.user.id };
    seguiment.push(e);
  }
  const nou = await prisma.parlamentCompromis.update({
    where: { id: c.id },
    data: {
      ...(d.estat ? { estat: d.estat } : {}),
      ...(d.dataPrevista !== undefined ? { dataPrevista: d.dataPrevista ? new Date(`${d.dataPrevista}T12:00:00Z`) : null } : {}),
      seguiment: seguiment as Prisma.InputJsonValue,
    },
    include: COMPROMIS_INCLUDE,
  });
  await auditParlament(perm, req, {
    action: "PARLAMENT_COMPROMIS_UPDATE", resource: "ParlamentCompromis", resourceId: c.id,
    details: { numero: c.numero, estat: d.estat ? `${c.estat}→${d.estat}` : null, dataPrevista: d.dataPrevista !== undefined, nota: !!d.nota },
  });
  return NextResponse.json(serialitzarCompromis(nou));
}
