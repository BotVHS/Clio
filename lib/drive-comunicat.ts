/**
 * Comunicats de premsa del Drive (part amb BD). NOMÉS servidor.
 * Màquina d'estats pura: lib/drive-comunicat-core.ts.
 */

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getAncestorChains, getNodeAccess } from "@/lib/drive-access";
import { notify } from "@/lib/notificacions";
import { driveNodeUrl } from "@/lib/notificacions-drive";
import { formatEmbargo } from "@/lib/drive-embargo";
import type { ComunicatEstat } from "@/lib/drive-comunicat-core";

export const comunicatSelect = {
  nodeId: true, estat: true, embargoFins: true, aprovatAt: true, publicatAt: true, createdAt: true, updatedAt: true,
  aprovatPer: { select: { id: true, name: true } },
} as const;

/** Enllaç públic de lectura (no sol·licitud de fitxers) del node, si n'hi ha. */
export function findPublicReadShare(nodeId: string) {
  return prisma.driveShare.findFirst({
    where: { nodeId, tipus: "PUBLIC", permis: { not: "NOMES_PUJADA" } },
    select: { id: true, token: true, expiresAt: true, actiuDes: true, kitPremsa: true, demanaMitja: true },
  });
}

function generateShareToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Aplica l'efecte d'una transició a l'enllaç públic del node:
 *  - embargo: crea/actualitza l'enllaç amb actiuDes = embargoFins
 *  - publish: crea/actualitza l'enllaç amb actiuDes = null
 *  - remove: esborra l'enllaç públic de lectura
 * Retorna l'id de l'enllaç afectat (o null).
 */
export async function applyShareEffect(
  nodeId: string,
  effect: "none" | "embargo" | "publish" | "remove",
  embargoFins: Date | null
): Promise<string | null> {
  if (effect === "none") return null;
  const existing = await findPublicReadShare(nodeId);
  if (effect === "remove") {
    if (existing) await prisma.driveShare.delete({ where: { id: existing.id } }).catch(() => null);
    return existing?.id ?? null;
  }
  const actiuDes = effect === "embargo" ? embargoFins : null;
  if (existing) {
    await prisma.driveShare.update({
      where: { id: existing.id },
      data: { actiuDes, ...(existing.token ? {} : { token: generateShareToken() }) },
    });
    return existing.id;
  }
  const created = await prisma.driveShare.create({
    data: { nodeId, tipus: "PUBLIC", permis: "LECTURA", token: generateShareToken(), actiuDes },
    select: { id: true },
  });
  return created.id;
}

/**
 * Qui ha de saber que un comunicat canvia d'estat: el propietari i els usuaris
 * amb una compartició USER/GRUP vigent sobre el node o un avantpassat (filtrats
 * amb getNodeAccess). L'Espai Comú no fa difusió a tothom.
 */
export async function comunicatRecipients(nodeId: string): Promise<string[]> {
  const chain = (await getAncestorChains([nodeId])).get(nodeId) ?? [];
  if (!chain.length) return [];
  const ids = chain.map((r) => r.id);
  const now = new Date();
  const shares = await prisma.driveShare.findMany({
    where: {
      nodeId: { in: ids },
      tipus: { in: ["USER", "GRUP"] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { userId: true, grupId: true },
  });
  const grupIds = shares.map((s) => s.grupId).filter((g): g is string => !!g);
  const membres = grupIds.length
    ? await prisma.grupMembre.findMany({ where: { grupId: { in: grupIds } }, select: { userId: true } })
    : [];
  const candidates = new Set<string>();
  if (chain[0].ownerId) candidates.add(chain[0].ownerId);
  for (const s of shares) if (s.userId) candidates.add(s.userId);
  for (const m of membres) candidates.add(m.userId);
  if (!candidates.size) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(candidates) }, active: true },
    select: { id: true, role: true },
    take: 500,
  });
  const checks = await Promise.all(
    users.map(async (u) => ((await getNodeAccess(u, nodeId)).canView ? u.id : null))
  );
  return checks.filter((x): x is string => !!x);
}

const TITOL: Record<ComunicatEstat, (nom: string) => string> = {
  ESBORRANY: (n) => `El comunicat «${n}» torna a ser un esborrany`,
  APROVAT: (n) => `Comunicat aprovat: «${n}»`,
  EMBARGAT: (n) => `Comunicat embargat: «${n}»`,
  PUBLICAT: (n) => `Comunicat publicat: «${n}»`,
  RETIRAT: (n) => `Comunicat retirat: «${n}»`,
};

export async function notifyComunicat(nodeId: string, estat: ComunicatEstat, actorId: string | null): Promise<void> {
  const [node, com, recipients] = await Promise.all([
    prisma.driveNode.findUnique({ where: { id: nodeId }, select: { nom: true } }),
    prisma.driveComunicat.findUnique({ where: { nodeId }, select: { embargoFins: true } }),
    comunicatRecipients(nodeId),
  ]);
  if (!node || !recipients.length) return;
  await notify(recipients, {
    tipus: "COMUNICAT",
    titol: TITOL[estat](node.nom),
    cos: estat === "EMBARGAT" && com?.embargoFins ? `Embargat fins a ${formatEmbargo(com.embargoFins)}` : null,
    url: driveNodeUrl(nodeId),
    entitatId: nodeId,
    actorId,
  });
}

/**
 * Comunicat que es mostra a la portada d'un kit de premsa: el mateix node (si
 * és un fitxer amb comunicat) o el comunicat PUBLICAT més recent entre els
 * fills directes (vius) de la carpeta compartida. Mai no es mostra un
 * comunicat que no estigui PUBLICAT.
 */
export async function findKitComunicat(rootId: string): Promise<{ nodeId: string; nom: string; text: string | null; publicatAt: Date | null } | null> {
  const c = await prisma.driveComunicat.findFirst({
    where: {
      estat: "PUBLICAT",
      node: { eliminat: false, OR: [{ id: rootId }, { parentId: rootId }] },
    },
    orderBy: [{ publicatAt: "desc" }, { updatedAt: "desc" }],
    select: { nodeId: true, publicatAt: true, node: { select: { nom: true, textExtret: true } } },
  });
  if (!c) return null;
  const text = c.node.textExtret ? c.node.textExtret.slice(0, 20_000) : null;
  return { nodeId: c.nodeId, nom: c.node.nom, text, publicatAt: c.publicatAt };
}
