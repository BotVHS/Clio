import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import {
  createEspaiParlamentari,
  currentParlamentUser,
  esUsuariClio,
  isClioAdminParlament,
  listUserEspaisParlament,
  potCrearEspaisParlament,
} from "@/lib/parlament-espai-access";
import { esConflicteUnic, listTotsEspaisParlament } from "@/lib/parlament-espai-db";
import { isValidParlamentSlug, slugifyParlament } from "@/lib/parlament-espai-permissions";

/**
 * GET /api/parlament/espais — espais parlamentaris de l'usuari. Els
 * administradors de Clio reben també `tots` (per gestionar-los).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const user = await currentParlamentUser(session);
  if (!esUsuariClio(user)) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const [meus, potCrear] = await Promise.all([listUserEspaisParlament(user.id), potCrearEspaisParlament(user)]);
  const tots = isClioAdminParlament(user) ? await listTotsEspaisParlament() : null;
  return NextResponse.json({ espais: meus, tots, potCrear }, { headers: { "Cache-Control": "private, no-store" } });
}

const createSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().max(50).optional().nullable(),
  legislatura: z.string().trim().max(40).optional().nullable(),
  descripcio: z.string().trim().max(500).optional().nullable(),
  grupPropi: z.string().trim().max(120).optional().nullable(),
});

/**
 * POST /api/parlament/espais — crea un espai amb els rols per defecte. Qui el
 * crea n'esdevé membre amb el rol Administrador. Admins de Clio o permís global
 * «parlament» (EDIT).
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const user = await currentParlamentUser(session);
  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  if (!(await potCrearEspaisParlament(user))) {
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "PERMISSION_DENIED", resource: "EspaiParlamentari",
      details: { key: "parlament", min: "EDIT", reason: "CREATE_ESPAI" },
      outcome: "FAILURE", severity: "WARN", ipAddress, userAgent,
    }).catch(() => null);
    return errorResponse("No tens permís per crear espais parlamentaris", "FORBIDDEN", 403);
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const slug = parsed.data.slug || slugifyParlament(parsed.data.nom);
  if (!isValidParlamentSlug(slug)) {
    return errorResponse("Identificador invàlid: només minúscules, números i guions (no pot ser una paraula reservada)", "VALIDATION_ERROR", 400);
  }
  if (await prisma.espaiParlamentari.findUnique({ where: { slug }, select: { id: true } })) {
    return errorResponse("Ja existeix un espai amb aquest identificador", "CONFLICT", 409);
  }

  const espai = await createEspaiParlamentari({
    slug,
    nom: parsed.data.nom,
    legislatura: parsed.data.legislatura || null,
    descripcio: parsed.data.descripcio || null,
    grupPropi: parsed.data.grupPropi || null,
    creadorId: user.id,
  }).catch((e) => {
    if (esConflicteUnic(e)) return null;
    throw e;
  });
  if (!espai) return errorResponse("Ja existeix un espai amb aquest identificador", "CONFLICT", 409);

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "ESPAI_PARLAMENTARI_CREATE", resource: "EspaiParlamentari", resourceId: espai.id,
    details: { espaiId: espai.id, slug, nom: espai.nom },
    outcome: "SUCCESS", severity: "WARN", ipAddress, userAgent,
  });

  // Espai nou amb legislatura: càrrega completa de tota la legislatura en segon pla
  if (espai.legislatura) {
    void import("@/lib/parlament-sync-carrega")
      .then((m) => m.iniciaCarrega(espai.id, { disparadaPer: session.user.id, motiu: "ESPAI_NOU" }))
      .catch(() => null);
  }

  return NextResponse.json(espai, { status: 201 });
}
