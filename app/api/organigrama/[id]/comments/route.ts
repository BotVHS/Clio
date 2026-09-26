import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";

type Ctx = { params: { id: string } };

const createSchema = z.object({
  nodeId: z.string().min(1).max(100),
  text: z.string().trim().min(1).max(2000),
});

// ─── GET /api/organigrama/[id]/comments[?nodeId=…] ─────────────────────────────
export async function GET(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;
  const nodeId = req.nextUrl.searchParams.get("nodeId");

  const comments = await prisma.organigramaComentari.findMany({
    where: { organigramaId: params.id, ...(nodeId ? { nodeId } : {}) },
    select: { id: true, nodeId: true, text: true, createdAt: true, autor: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return NextResponse.json(comments);
}

// ─── POST /api/organigrama/[id]/comments ───────────────────────────────────────
export async function POST(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("organigrama", "VIEW");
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

  const exists = await prisma.organigrama.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!exists) return errorResponse("Organigrama no trobat", "NOT_FOUND", 404);

  const comment = await prisma.organigramaComentari.create({
    data: { organigramaId: params.id, nodeId: parsed.data.nodeId, text: parsed.data.text, autorId: user.id },
    select: { id: true, nodeId: true, text: true, createdAt: true, autor: { select: { id: true, name: true } } },
  });
  return NextResponse.json(comment, { status: 201 });
}
