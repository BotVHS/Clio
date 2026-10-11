import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { abortarAltaveu, esborrarFitxersExport } from "@/lib/altaveu-pipeline";
import { ID_RE } from "@/lib/altaveu-db";

type Params = { params: { slug: string; id: string; expId: string } };

/**
 * DELETE /api/municipi/[slug]/altaveu/clips/[id]/exportacions/[expId] — l'autor
 * de l'exportació (o del clip) o qui té altaveu.eliminar. Cancel·la el render si
 * és en curs i n'esborra els fitxers.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "altaveu", "EDIT");
  if (!perm.ok) return perm.response;
  if (!ID_RE.test(params.id) || !ID_RE.test(params.expId)) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  const exp = await prisma.municipiClipExport.findFirst({
    where: { id: params.expId, clipId: params.id, clip: { espaiId: perm.access.espai.id } },
    select: { id: true, estat: true, format: true, autorId: true, path: true, srtPath: true, posterPath: true, clip: { select: { autorId: true } } },
  });
  if (!exp) return errorResponse("Exportació no trobada", "NOT_FOUND", 404);
  const me = perm.session.user.id;
  if (exp.autorId !== me && exp.clip.autorId !== me && !canMunicipi(perm.access, "altaveu.eliminar", "EDIT")) {
    return errorResponse("Només l'autor o qui té permís per eliminar clips d'altri la pot eliminar", "FORBIDDEN", 403);
  }

  if (exp.estat === "PENDENT" || exp.estat === "RENDERITZANT") {
    await prisma.municipiClipExport.updateMany({ where: { id: exp.id }, data: { estat: "CANCELLAT" } });
    abortarAltaveu(exp.id);
  }
  await prisma.municipiClipExport.delete({ where: { id: exp.id } });
  await esborrarFitxersExport(exp);

  await audit({
    userId: me, userEmail: perm.session.user.email,
    action: "MUNICIPI_ALTAVEU_EXPORT_DELETE", resource: "MunicipiClipExport", resourceId: exp.id,
    details: { espaiId: perm.access.espai.id, clipId: params.id, format: exp.format, estat: exp.estat },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return NextResponse.json({ ok: true });
}
