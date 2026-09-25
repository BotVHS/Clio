// POST /api/drive/check-hash — comprovar si un fitxer ja existeix per hash SHA-256
//
// Cos: { hash: string (sha256 hex), size: number }
// Resposta: { duplicates: [{ id, nom }] } — només coincidències EXACTES de contingut.
//
// Es compara amb la columna DriveNode.sha256 (calculada en pujar el fitxer).
// Per als fitxers antics sense hash (sha256 = null) es manté el càlcul al vol:
// candidats de la mateixa mida, SHA-256 del fitxer al disc en streaming (amb
// els mateixos límits d'abans), i el resultat es desa (backfill oportunista)
// perquè la propera comprovació ja no hagi de llegir el disc.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hashFile } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { storeNodeHash } from "@/lib/drive-hash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mida màxima per a la qual es fa la comprovació (el client tampoc en calcula el hash per sobre). */
const MAX_CHECK_SIZE = 50 * 1024 * 1024;
/** Màxim de candidats sense hash a hashejar al vol per petició (cost d'E/S acotat). */
const MAX_CANDIDATES = 10;
/** Màxim de duplicats (per hash guardat) a retornar. */
const MAX_STORED_MATCHES = 20;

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

  const wanted = hash.toLowerCase();
  const accessWhere = {
    tipus: "FITXER" as const,
    eliminat: false,
    mida: BigInt(size),
    OR: [{ ownerId: session.user.id }, { esCompartit: true }],
  };

  // 1. Coincidències pel hash guardat (índex DriveNode_sha256_idx)
  const stored = await prisma.driveNode.findMany({
    where: { ...accessWhere, sha256: wanted },
    select: { id: true, nom: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_STORED_MATCHES,
  });
  const duplicates: { id: string; nom: string }[] = stored.map((n) => ({ id: n.id, nom: n.nom }));

  // 2. Fitxers antics sense hash: pre-filtre per mida i càlcul al vol
  const candidates = await prisma.driveNode.findMany({
    where: { ...accessWhere, sha256: null },
    select: { id: true, nom: true, rutaFisica: true, encryptedFileKey: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_CANDIDATES,
  });

  for (const c of candidates) {
    // Els fitxers xifrats al disc no es poden comparar pel hash del contingut en clar
    if (!c.rutaFisica || c.encryptedFileKey) continue;
    try {
      const actual = await hashFile(c.rutaFisica);
      // Backfill: desar el hash (només si el fitxer no ha canviat mentrestant)
      await storeNodeHash(c.id, c.rutaFisica, actual);
      if (actual === wanted) duplicates.push({ id: c.id, nom: c.nom });
    } catch {
      // Fitxer inexistent al disc o il·legible: s'ignora
    }
  }

  return Response.json({ duplicates });
}
