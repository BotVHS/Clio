import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { invalidaAtles } from "@/lib/atles-dades";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

type BulkAction = "SET_ESTAT" | "SET_ACTIVITAT" | "ADD_ETIQUETA" | "REMOVE_ETIQUETA";

const VALID_ESTAT     = ["ACTIU", "BAIXA", "SUSPENS"];
const VALID_ACTIVITAT = ["MOLT_ACTIU", "ACTIU", "PASSIU", "INACTIU"];

export async function POST(req: NextRequest) {
  const perm = await checkPermission("jovent", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  if (!responsable && session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  const body = await req.json() as { ids?: string[]; action?: BulkAction; value?: string };
  const { ids, action, value } = body;

  if (!Array.isArray(ids) || ids.length === 0) return errorResponse("ids obligatoris", "VALIDATION_ERROR", 400);
  if (ids.length > 200) return errorResponse("Màxim 200 militants per operació", "VALIDATION_ERROR", 400);
  if (!action) return errorResponse("action obligatori", "VALIDATION_ERROR", 400);
  if (!value && action !== "REMOVE_ETIQUETA") return errorResponse("value obligatori", "VALIDATION_ERROR", 400);

  try {
    let updated = 0;

    if (action === "SET_ESTAT") {
      if (!VALID_ESTAT.includes(value!)) return errorResponse("Estat no vàlid", "VALIDATION_ERROR", 400);
      const res = await prisma.militantJove.updateMany({
        where: { id: { in: ids } },
        data:  { estat: value as never },
      });
      updated = res.count;

    } else if (action === "SET_ACTIVITAT") {
      if (!VALID_ACTIVITAT.includes(value!)) return errorResponse("Activitat no vàlida", "VALIDATION_ERROR", 400);
      const res = await prisma.militantJove.updateMany({
        where: { id: { in: ids } },
        data:  { activitat: value as never },
      });
      updated = res.count;

    } else if (action === "ADD_ETIQUETA") {
      if (!value?.trim()) return errorResponse("Etiqueta buida", "VALIDATION_ERROR", 400);
      const etiqueta = value.trim();
      const militants = await prisma.militantJove.findMany({ where: { id: { in: ids } }, select: { id: true, etiquetes: true } });
      await Promise.all(militants.map(m => {
        if (m.etiquetes.includes(etiqueta)) return Promise.resolve();
        return prisma.militantJove.update({ where: { id: m.id }, data: { etiquetes: [...m.etiquetes, etiqueta] } });
      }));
      updated = militants.length;

    } else if (action === "REMOVE_ETIQUETA") {
      const etiqueta = value?.trim() ?? "";
      const militants = await prisma.militantJove.findMany({ where: { id: { in: ids } }, select: { id: true, etiquetes: true } });
      await Promise.all(militants.map(m =>
        prisma.militantJove.update({ where: { id: m.id }, data: { etiquetes: m.etiquetes.filter(e => e !== etiqueta) } })
      ));
      updated = militants.length;

    } else {
      return errorResponse("Acció no reconeguda", "VALIDATION_ERROR", 400);
    }

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "JOVENT_MILITANT_BULK_UPDATE", resource: "MilitantJove",
      details: { action, value, count: updated, ids },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });

    if (updated) invalidaAtles();
    return NextResponse.json({ updated });
  } catch {
    return errorResponse("Error en l'actualització massiva", "SERVER_ERROR", 500);
  }
}
