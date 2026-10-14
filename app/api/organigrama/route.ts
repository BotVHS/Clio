import { NextRequest, NextResponse } from "next/server";
import type { Prisma, Role } from "@prisma/client";
import { accesAtlesUsuari } from "@/lib/atles-organigrama-servei";
import { potVeure } from "@/lib/atles-ambits";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { createSchema, dadesTooLarge } from "@/lib/organigrama/schema";

// ─── GET /api/organigrama ──────────────────────────────────────────────────────
// Llistat (sense el JSON del diagrama). ?arxivats=1 retorna només els arxivats.
export async function GET(req: NextRequest) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const arxivats = req.nextUrl.searchParams.get("arxivats") === "1";
  const items = await prisma.organigrama.findMany({
    where: { arxivat: arxivats },
    select: {
      id: true, nom: true, descripcio: true, ambit: true, territori: true,
      miniatura: true, arxivat: true, createdAt: true, updatedAt: true, shareExpiresAt: true,
      atlesAbast: true, atlesAmbitId: true,
      creatPer: { select: { id: true, name: true } },
      editatPer: { select: { id: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  // Atles: la miniatura d'un organigrama vinculat s'ha dibuixat amb els noms; qui no els pot
  // veure (sense atles.organs o fora del seu abast) no la rep
  if (!items.some((i) => i.atlesAbast)) return NextResponse.json(items);
  const u = perm.session.user;
  const acces = await accesAtlesUsuari(u.id, u.role as Role).catch(() => null);
  const veuNoms = (ambitId: string | null) => !!acces?.organs && (acces.abast.total || (!!ambitId && potVeure(acces.abast, ambitId)));
  return NextResponse.json(items.map((i) => (i.atlesAbast && !veuNoms(i.atlesAmbitId) ? { ...i, miniatura: null } : i)));
}

// ─── POST /api/organigrama ─────────────────────────────────────────────────────
// Crea un organigrama nou (des d'una plantilla del client) o en duplica un.
export async function POST(req: NextRequest) {
  const perm = await checkPermission("organigrama", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const { nom, descripcio, ambit, territori, duplicarDe } = parsed.data;

  let dades: unknown = parsed.data.dades ?? { versio: 1, nodes: [], edges: [] };
  let miniatura: string | null = null;
  if (duplicarDe) {
    const origen = await prisma.organigrama.findUnique({
      where: { id: duplicarDe },
      select: { dades: true, miniatura: true },
    });
    if (!origen) return errorResponse("Organigrama d'origen no trobat", "NOT_FOUND", 404);
    dades = origen.dades;
    miniatura = origen.miniatura;
  }
  if (dadesTooLarge(dades)) return errorResponse("El diagrama és massa gran", "PAYLOAD_TOO_LARGE", 413);

  const creat = await prisma.organigrama.create({
    data: {
      nom, descripcio: descripcio ?? null, ambit, territori: territori ?? null,
      dades: dades as Prisma.InputJsonValue, miniatura,
      creatPerId: user.id, editatPerId: user.id,
    },
    select: { id: true, nom: true },
  });

  await audit({
    userId: user.id, userEmail: user.email,
    action: duplicarDe ? "ORGANIGRAMA_DUPLICATE" : "ORGANIGRAMA_CREATE",
    resource: "Organigrama", resourceId: creat.id,
    details: { nom, ambit, duplicarDe: duplicarDe ?? undefined },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json(creat, { status: 201 });
}
