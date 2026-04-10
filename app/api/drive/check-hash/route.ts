// POST /api/drive/check-hash — comprovar si un fitxer ja existeix per hash SHA-256
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let body: { hash: string; size: number };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const { hash, size } = body;
  if (!hash) return errorResponse("Hash requerit", "BAD_REQUEST", 400);

  // Find files with same size (quick pre-filter) owned by user or in shared space
  const candidates = await prisma.driveNode.findMany({
    where: {
      tipus: "FITXER",
      eliminat: false,
      mida: BigInt(size),
      OR: [{ ownerId: session.user.id }, { esCompartit: true }],
    },
    select: { id: true, nom: true, rutaFisica: true },
  });

  // Note: computing hash of every candidate could be slow; we return size-based pre-check candidates.
  // A full hash comparison would require storing SHA-256 in the DB (future schema change).
  // For now, return candidates for the client to treat as potential duplicates.
  return Response.json({
    duplicates: candidates.map((c) => ({ id: c.id, nom: c.nom })),
  });
}
