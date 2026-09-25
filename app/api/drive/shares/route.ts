// GET /api/drive/shares — llista de comparticions (enllaços públics, usuaris i grups)
// dels nodes que són meus. DriveShare no desa qui l'ha creat: només el propietari
// del node (o un admin) en pot crear, així que "creades per mi" ≡ "nodes meus".
// Admins: ?all=1 per veure les de tothom.
// Filtres opcionals: ?tipus=PUBLIC|USER|GRUP, ?expired=1|0
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { isExpired, isShareTipus } from "@/lib/drive-share-management";
import { logger } from "@/lib/logger";

const MAX_ITEMS = 1000;

export async function GET(req: NextRequest) {
  // Retorna tokens d'enllaços públics → mateix permís que gestionar-los
  const perm = await checkPermission("drive.compartir", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const sp = req.nextUrl.searchParams;

  const isAdmin = session.user.role === "ADMIN";
  const all = isAdmin && (sp.get("all") === "1" || sp.get("all") === "true");

  const tipus = sp.get("tipus");
  if (tipus && !isShareTipus(tipus)) return errorResponse("Tipus invàlid", "VALIDATION_ERROR", 400);
  const expired = sp.get("expired");
  const now = new Date();

  const and: Prisma.DriveShareWhereInput[] = [];
  if (!all) and.push({ node: { ownerId: session.user.id } });
  if (tipus && isShareTipus(tipus)) and.push({ tipus });
  if (expired === "1" || expired === "true") and.push({ expiresAt: { lte: now } });
  else if (expired === "0" || expired === "false") and.push({ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });

  let shares;
  try {
    shares = await prisma.driveShare.findMany({
    where: { AND: and },
    orderBy: { createdAt: "desc" },
    take: MAX_ITEMS,
    select: {
      id: true, tipus: true, permis: true, token: true, expiresAt: true, createdAt: true,
      node: {
        select: {
          id: true, nom: true, tipus: true, eliminat: true,
          owner: { select: { id: true, name: true } },
        },
      },
      user: { select: { id: true, name: true } },
      grup: { select: { id: true, nom: true } },
    },
    });
  } catch (err) {
    // Abans petava amb un 500 opac (p. ex. files antigues amb columnes a NULL);
    // ara queda registrat i el client rep un missatge entenedor.
    logger.error({ err }, "[drive-shares] Error llegint les comparticions");
    return errorResponse("No s'han pogut carregar els enllaços compartits", "INTERNAL_ERROR", 500);
  }

  return Response.json(
    shares.filter((s) => s.node).map((s) => ({
      id: s.id,
      node: { id: s.node.id, nom: s.node.nom, tipus: s.node.tipus, eliminat: s.node.eliminat },
      owner: s.node.owner ? { id: s.node.owner.id, nom: s.node.owner.name } : null,
      tipus: s.tipus,
      permis: s.permis,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
      expired: isExpired(s.expiresAt, now.getTime()),
      target:
        s.tipus === "USER" && s.user
          ? { tipus: "USER" as const, id: s.user.id, nom: s.user.name }
          : s.tipus === "GRUP" && s.grup
            ? { tipus: "GRUP" as const, id: s.grup.id, nom: s.grup.nom }
            : null,
      url: s.tipus === "PUBLIC" && s.token ? `/share/${s.token}` : null,
    }))
  );
}
