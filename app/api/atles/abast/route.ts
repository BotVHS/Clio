import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { ambitNode, ambitRef, auditAtles, cos, foraAbast, guarda, noTrobat } from "@/lib/atles-api";
import { abastCrea } from "@/lib/atles-schemas";
import type { AtlesAbastResposta } from "@/lib/atles-contracte";
import type { AtlesAbastCreat, AtlesAbastRetirat } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/abast?usuari= — assignacions d'abast territorial (sense files, l'usuari veu tot Catalunya). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  // Gestionar abastos només ho pot fer qui veu tot Catalunya: un usuari amb abast limitat
  // podria esborrar-se la seva assignació (sense cap fila = tot Catalunya) o ampliar-la
  if (!g.ctx.abast.total) return foraAbast();
  const usuari = req.nextUrl.searchParams.get("usuari");
  const files = await prisma.atlesAmbitUsuari.findMany({
    where: usuari ? { userId: usuari } : {},
    include: { ambit: { select: { id: true, tipus: true, codi: true, nom: true } } },
    orderBy: [{ userId: "asc" }, { createdAt: "asc" }],
  });
  const usuaris = new Map((await prisma.user.findMany({ where: { id: { in: Array.from(new Set(files.map((f) => f.userId))) } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u]));
  const resposta: AtlesAbastResposta = {
    assignacions: files.map((f) => {
      const u = usuaris.get(f.userId);
      return { id: f.id, userId: f.userId, usuari: u ? { id: u.id, nom: u.name, email: u.email } : null, ambit: ambitRef(f.ambit), edicio: f.edicio, createdAt: f.createdAt.toISOString() };
    }),
  };
  return NextResponse.json(resposta);
}

/** POST /api/atles/abast — assigna (o actualitza) l'abast d'un usuari sobre un àmbit i el seu subarbre. */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  // Gestionar abastos només ho pot fer qui veu tot Catalunya: un usuari amb abast limitat
  // podria esborrar-se la seva assignació (sense cap fila = tot Catalunya) o ampliar-la
  if (!g.ctx.abast.total) return foraAbast();
  const b = await cos(req, abastCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const [u, a] = await Promise.all([prisma.user.findUnique({ where: { id: v.userId }, select: { id: true } }), ambitNode(v.ambitId)]);
  if (!u) return noTrobat("Usuari");
  if (!a) return noTrobat("Àmbit");
  const f = await prisma.atlesAmbitUsuari.upsert({
    where: { userId_ambitId: { userId: v.userId, ambitId: v.ambitId } },
    update: { edicio: v.edicio ?? false },
    create: { userId: v.userId, ambitId: v.ambitId, edicio: v.edicio ?? false, creatPerId: g.ctx.userId },
  });
  await auditAtles(g.ctx, "ATLES_ABAST_ASSIGN", "AtlesAmbitUsuari", f.id, { userId: v.userId, ambitId: v.ambitId, edicio: f.edicio }, { severity: "WARN" });
  return NextResponse.json({ id: f.id } satisfies AtlesAbastCreat, { status: 201 });
}

/** DELETE /api/atles/abast?id= — retira una assignació (si no en queda cap, l'usuari torna a veure tot Catalunya). */
export async function DELETE(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  // Gestionar abastos només ho pot fer qui veu tot Catalunya: un usuari amb abast limitat
  // podria esborrar-se la seva assignació (sense cap fila = tot Catalunya) o ampliar-la
  if (!g.ctx.abast.total) return foraAbast();
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return errorResponse("Falta l'id", "VALIDATION_ERROR", 400);
  const f = await prisma.atlesAmbitUsuari.findUnique({ where: { id } });
  if (!f) return noTrobat("Assignació");
  await prisma.atlesAmbitUsuari.delete({ where: { id } });
  const queden = await prisma.atlesAmbitUsuari.count({ where: { userId: f.userId } });
  await auditAtles(g.ctx, "ATLES_ABAST_REVOKE", "AtlesAmbitUsuari", id, { userId: f.userId, ambitId: f.ambitId, quedenAssignacions: queden }, { severity: "WARN" });
  return NextResponse.json({ ok: true, avis: queden === 0 ? "Sense cap assignació, aquest usuari veu tot Catalunya (si té el permís de l'Atles)." : null } satisfies AtlesAbastRetirat);
}
