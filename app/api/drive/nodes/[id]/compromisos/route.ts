// /api/drive/nodes/[id]/compromisos — "Compromisos i coherència" d'un fitxer
//
// POST { force?: boolean } → encua l'anàlisi (o retorna la ja feta/en curs per a
//   la versió actual del contingut). Resposta: { id, estat, desactualitzat: false }
// GET → darrera anàlisi: { estat: "CAP" | "PENDENT" | "FET" | "ERROR", progres?, resultat?, error?, desactualitzat }
//   El resultat es filtra per a qui el llegeix (fonts sense accés amagades).
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { clauVersio, type CompromisosProgres, type CompromisosResultat } from "@/lib/drive-compromisos-core";
import { PENDENT_CADUCA_MS, resultatPerLector } from "@/lib/drive-compromisos";
import { enqueueAnalisiCompromisos } from "@/lib/drive-compromisos-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Anàlisis noves per usuari i dia (cada una són desenes de crides al LLM). */
const MAX_PER_DIA = 10;

async function loadNode(id: string) {
  return prisma.driveNode.findUnique({
    where: { id },
    select: { id: true, tipus: true, eliminat: true, sha256: true, updatedAt: true, textExtret: true },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  let force = false;
  try {
    const body = await req.json();
    force = body?.force === true;
  } catch { /* cos buit */ }

  const node = await loadNode(id);
  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (node.tipus !== "FITXER") return errorResponse("Només es poden analitzar fitxers", "VALIDATION_ERROR", 400);
  if (!node.textExtret?.trim()) {
    return errorResponse("El fitxer no té text extret. Processa'l amb IA primer.", "VALIDATION_ERROR", 400);
  }

  const clau = clauVersio(node);
  const existent = await prisma.driveAnalisiCompromisos.findUnique({
    where: { nodeId_sha256OrUpdatedAt: { nodeId: id, sha256OrUpdatedAt: clau } },
    select: { id: true, estat: true, updatedAt: true },
  });
  const enCurs = existent?.estat === "PENDENT" && Date.now() - existent.updatedAt.getTime() < PENDENT_CADUCA_MS;
  if (existent && (enCurs || (existent.estat === "FET" && !force))) {
    return Response.json({ id: existent.id, estat: existent.estat, desactualitzat: false });
  }

  const rl = checkRateLimit(`drive-compromisos:${session.user.id}`, MAX_PER_DIA, 24 * 60 * 60 * 1000);
  if (!rl.allowed) {
    return errorResponse(`Has arribat al límit de ${MAX_PER_DIA} anàlisis diàries. Torna-ho a provar demà.`, "RATE_LIMITED", 429);
  }

  // El resultat antic (si n'hi ha) se substitueix pel progrés inicial
  const inicial = { progres: { fase: "extraccio", fet: 0, total: 0 } };
  const analisi = await prisma.driveAnalisiCompromisos.upsert({
    where: { nodeId_sha256OrUpdatedAt: { nodeId: id, sha256OrUpdatedAt: clau } },
    create: { nodeId: id, sha256OrUpdatedAt: clau, estat: "PENDENT", resultat: inicial, solicitantId: session.user.id },
    update: { estat: "PENDENT", resultat: inicial, error: null, model: null, solicitantId: session.user.id },
    select: { id: true },
  });
  const via = await enqueueAnalisiCompromisos(analisi.id);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_IA_PROCESS",
    resource: "DriveNode",
    resourceId: id,
    details: { tipus: "compromisos", analisiId: analisi.id, force, via },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ id: analisi.id, estat: "PENDENT", desactualitzat: false }, { status: 202 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive.ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const node = await loadNode(id);
  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);

  const clau = clauVersio(node);
  const select = { id: true, estat: true, resultat: true, error: true, model: true, sha256OrUpdatedAt: true, updatedAt: true } as const;
  const analisi =
    (await prisma.driveAnalisiCompromisos.findUnique({
      where: { nodeId_sha256OrUpdatedAt: { nodeId: id, sha256OrUpdatedAt: clau } },
      select,
    })) ??
    (await prisma.driveAnalisiCompromisos.findFirst({
      where: { nodeId: id, estat: "FET" },
      orderBy: { updatedAt: "desc" },
      select,
    }));

  if (!analisi) return Response.json({ estat: "CAP", potAnalitzar: !!node.textExtret?.trim() });

  const desactualitzat = analisi.sha256OrUpdatedAt !== clau;
  const base = {
    id: analisi.id,
    estat: analisi.estat,
    desactualitzat,
    model: analisi.model,
    updatedAt: analisi.updatedAt.toISOString(),
    potAnalitzar: !!node.textExtret?.trim(),
  };
  if (analisi.estat === "PENDENT") {
    const caducada = Date.now() - analisi.updatedAt.getTime() >= PENDENT_CADUCA_MS;
    const progres = (analisi.resultat as CompromisosProgres | null)?.progres ?? null;
    return Response.json({ ...base, estat: caducada ? "ERROR" : "PENDENT", progres, error: caducada ? "L'anàlisi s'ha interromput. Torna-la a llançar." : null });
  }
  if (analisi.estat === "ERROR") return Response.json({ ...base, error: analisi.error ?? "Error desconegut" });

  const resultat = await resultatPerLector(session.user, analisi.resultat as unknown as CompromisosResultat);
  return Response.json({ ...base, resultat });
}
