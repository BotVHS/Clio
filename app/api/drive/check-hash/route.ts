// POST /api/drive/check-hash — comprovar si un fitxer ja existeix per hash SHA-256
//
// Cos: { hash: string (sha256 hex), size: number }
// Resposta: { duplicates: [{ id, nom }] } — només coincidències EXACTES de contingut.
//
// No hi ha columna de hash a la BD (sense canvis d'esquema), així que es
// filtren candidats per mida i es calcula el SHA-256 dels fitxers al disc en
// streaming. Abans es retornaven tots els fitxers de la mateixa mida com a
// "duplicats", cosa que donava molts falsos positius.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hashFile } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mida màxima per a la qual es fa la comprovació (el client tampoc en calcula el hash per sobre). */
const MAX_CHECK_SIZE = 50 * 1024 * 1024;
/** Màxim de candidats a hashejar per petició (cost d'E/S acotat). */
const MAX_CANDIDATES = 10;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Cada petició pot hashejar fins a MAX_CANDIDATES fitxers del disc
  const rl = checkRateLimit(`drive-check-hash:${session.user.id}`, 300, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa comprovacions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { hash?: unknown; size?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const { hash, size } = body;
  if (typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash)) {
    return errorResponse("Hash SHA-256 requerit", "BAD_REQUEST", 400);
  }
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) {
    return errorResponse("Mida no vàlida", "BAD_REQUEST", 400);
  }
  if (size > MAX_CHECK_SIZE) return Response.json({ duplicates: [] });

  // Pre-filtre per mida: fitxers de l'usuari o de l'Espai Comú
  const candidates = await prisma.driveNode.findMany({
    where: {
      tipus: "FITXER",
      eliminat: false,
      mida: BigInt(size),
      OR: [{ ownerId: session.user.id }, { esCompartit: true }],
    },
    select: { id: true, nom: true, rutaFisica: true, encryptedFileKey: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_CANDIDATES,
  });

  const wanted = hash.toLowerCase();
  const duplicates: { id: string; nom: string }[] = [];
  for (const c of candidates) {
    // Els fitxers xifrats al disc no es poden comparar pel hash del contingut en clar
    if (!c.rutaFisica || c.encryptedFileKey) continue;
    try {
      if ((await hashFile(c.rutaFisica)) === wanted) duplicates.push({ id: c.id, nom: c.nom });
    } catch {
      // Fitxer inexistent al disc o il·legible: s'ignora
    }
  }

  return Response.json({ duplicates });
}
