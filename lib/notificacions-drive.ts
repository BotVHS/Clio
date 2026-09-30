/**
 * Disparadors de notificacions del Drive. NOMÉS servidor.
 *
 * Cada funció és "fire-and-forget" des de la ruta que la crida:
 *   notifyDriveComment({...}).catch(() => null);
 * Cap d'elles no llança errors cap amunt de manera intencionada, però les rutes
 * les encapsulen igualment perquè una notificació mai no trenqui l'operació.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { getUsersNodeAccess, type DriveAccessUser } from "./drive-access";
import { notify } from "./notificacions";
import {
  extractPlainMentions,
  matchPlainMentions,
  mentionsToPlainText,
  normalizeHandle,
  parseMentionTokens,
} from "./mencions";

/** Màxim d'usuaris mencionats que es notifiquen per comentari. */
export const MAX_MENCIONS = 20;
/** Finestra d'agregació de les pujades: una notificació per carpeta. */
export const PUJADA_FINESTRA_MS = 10 * 60 * 1000;

interface Actor {
  id: string;
  name?: string | null;
}

export function driveNodeUrl(nodeId: string): string {
  return `/arxius?obrir=${encodeURIComponent(nodeId)}`;
}

function actorName(actor: Actor): string {
  return actor.name?.trim() || "Algú";
}

/** Dels candidats, els que (actius) poden veure el node. */
async function filterUsersWhoCanView(userIds: readonly string[], nodeId: string): Promise<string[]> {
  if (!userIds.length) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) }, active: true },
    select: { id: true, role: true },
  });
  // Una sola passada per a tots els usuaris (abans, 2-3 queries per usuari mencionat)
  const acc = await getUsersNodeAccess(users as DriveAccessUser[], nodeId);
  return users.filter((u) => acc.get(u.id)?.canView).map((u) => u.id);
}

/**
 * Usuaris mencionats en un text: tokens `@[Nom](id)` + `@nom` escrits a mà
 * (resolts contra els usuaris actius, amb el mateix criteri que
 * /api/drive/members: nom o correu).
 */
export async function resolveMentionedUserIds(text: string): Promise<string[]> {
  const ids = new Set(parseMentionTokens(text).map((t) => t.userId));
  const handles = extractPlainMentions(text).slice(0, MAX_MENCIONS);
  if (handles.length) {
    const firstWords = Array.from(new Set(handles.map((h) => h.split(/[._-]/)[0]).filter((h) => h.length >= 2)));
    if (firstWords.length) {
      const candidates = await prisma.user.findMany({
        where: {
          active: true,
          municipiOnly: false,
          OR: firstWords.flatMap((h) => [
            { name: { contains: h, mode: "insensitive" as const } },
            { email: { startsWith: h, mode: "insensitive" as const } },
          ]),
        },
        select: { id: true, name: true, email: true },
        take: 200,
      });
      // Els noms amb accents no sempre casen amb `contains`: segona passada
      // amb normalització per als handles que no hagin trobat ningú.
      matchPlainMentions(handles, candidates).forEach((id) => ids.add(id));
      const unmatched = handles.filter((h) => !matchPlainMentions([h], candidates).length);
      if (unmatched.length) {
        const all = await prisma.user.findMany({
          where: { active: true, municipiOnly: false },
          select: { id: true, name: true, email: true },
          take: 2000,
        });
        const keys = new Set(unmatched.map(normalizeHandle));
        const pool = all.filter((u) =>
          Array.from(keys).some((k) => normalizeHandle(u.name ?? "").includes(k) || normalizeHandle(u.email ?? "").startsWith(k))
        );
        matchPlainMentions(unmatched, pool).forEach((id) => ids.add(id));
      }
    }
  }
  return Array.from(ids).slice(0, MAX_MENCIONS);
}

/**
 * Comentari nou: notifica els mencionats que poden veure el node
 * (DRIVE_MENCIO) i el propietari del fitxer (DRIVE_COMENTARI) si no és
 * l'autor ni ja ha rebut la menció.
 */
export async function notifyDriveComment(opts: {
  nodeId: string;
  commentId: string;
  text: string;
  actor: Actor;
}): Promise<void> {
  try {
    const node = await prisma.driveNode.findUnique({
      where: { id: opts.nodeId },
      select: { nom: true, ownerId: true },
    });
    if (!node) return;
    const url = driveNodeUrl(opts.nodeId);
    const cos = mentionsToPlainText(opts.text);
    const who = actorName(opts.actor);

    const mentioned = (await resolveMentionedUserIds(opts.text)).filter((id) => id !== opts.actor.id);
    const allowed = await filterUsersWhoCanView(mentioned, opts.nodeId);
    if (allowed.length) {
      await notify(allowed, {
        tipus: "DRIVE_MENCIO",
        titol: `${who} t'ha mencionat a «${node.nom}»`,
        cos,
        url,
        entitatId: opts.nodeId,
        actorId: opts.actor.id,
      });
    }

    if (node.ownerId && node.ownerId !== opts.actor.id && !allowed.includes(node.ownerId)) {
      await notify([node.ownerId], {
        tipus: "DRIVE_COMENTARI",
        titol: `${who} ha comentat «${node.nom}»`,
        cos,
        url,
        entitatId: opts.nodeId,
        actorId: opts.actor.id,
      });
    }
  } catch (err) {
    logger.error({ err: String(err), nodeId: opts.nodeId }, "[notificacions] Error notificant un comentari");
  }
}

/**
 * Compartició USER/GRUP nova: notifica el destinatari o els membres del grup.
 * `createdAt` és el de la fila retornada per l'upsert: si és antic, l'upsert
 * només ha canviat el permís d'una compartició existent i no es notifica.
 */
export async function notifyDriveShare(opts: {
  nodeId: string;
  tipus: "USER" | "GRUP";
  userId?: string | null;
  grupId?: string | null;
  permis: string;
  createdAt: Date;
  actor: Actor;
}): Promise<void> {
  try {
    if (Date.now() - new Date(opts.createdAt).getTime() > 15_000) return;
    let recipients: string[] = [];
    if (opts.tipus === "USER" && opts.userId) recipients = [opts.userId];
    if (opts.tipus === "GRUP" && opts.grupId) {
      const membres = await prisma.grupMembre.findMany({
        where: { grupId: opts.grupId, user: { active: true } },
        select: { userId: true },
      });
      recipients = membres.map((m) => m.userId);
    }
    if (!recipients.length) return;
    const node = await prisma.driveNode.findUnique({ where: { id: opts.nodeId }, select: { nom: true, tipus: true } });
    if (!node) return;
    const que = node.tipus === "CARPETA" ? "la carpeta" : "el fitxer";
    await notify(recipients, {
      tipus: "DRIVE_COMPARTIT",
      titol: `${actorName(opts.actor)} ha compartit amb tu ${que} «${node.nom}»`,
      cos: opts.permis === "LECTURA" ? "Permís de lectura" : "Permís d'escriptura",
      url: driveNodeUrl(opts.nodeId),
      entitatId: opts.nodeId,
      actorId: opts.actor.id,
    });
  } catch (err) {
    logger.error({ err: String(err), nodeId: opts.nodeId }, "[notificacions] Error notificant una compartició");
  }
}

// ─── Pujades agregades ────────────────────────────────────────────────────────

/** Text del cos de la notificació de pujada: el recompte va al principi. */
export function uploadCos(count: number, actorNom: string | null): string {
  const n = Math.max(1, Math.floor(count));
  const fitxers = n === 1 ? "1 fitxer nou pujat" : `${n} fitxers nous pujats`;
  return actorNom ? `${fitxers} per ${actorNom}` : `${fitxers} per diverses persones`;
}

/** Recompte guardat al cos (inversa d'uploadCos); 0 si no se'n pot llegir. */
export function parseUploadCount(cos: string | null | undefined): number {
  const m = /^(\d+) fitxers? nous?/.exec(cos ?? "");
  return m ? Number(m[1]) : 0;
}

/** Serialitza les agregacions per carpeta dins del procés (evita duplicats en pujades concurrents). */
const uploadLocks = new Map<string, Promise<void>>();

/**
 * Pujada a una carpeta d'un altre: una sola notificació per carpeta i
 * finestra de 10 min per al propietari. Les pujades posteriors dins la
 * finestra n'actualitzen el recompte (i la tornen a marcar com a no llegida).
 */
export async function notifyDriveUpload(opts: {
  folderId: string | null | undefined;
  count: number;
  actor: Actor;
}): Promise<void> {
  const folderId = opts.folderId;
  if (!folderId || opts.count <= 0) return;
  const key = folderId;
  const prev = uploadLocks.get(key) ?? Promise.resolve();
  const run = prev.then(() => doNotifyUpload(folderId, opts.count, opts.actor)).catch((err) => {
    logger.error({ err: String(err), folderId }, "[notificacions] Error notificant una pujada");
  });
  uploadLocks.set(key, run);
  await run;
  if (uploadLocks.get(key) === run) uploadLocks.delete(key);
}

async function doNotifyUpload(folderId: string, count: number, actor: Actor): Promise<void> {
  const folder = await prisma.driveNode.findUnique({
    where: { id: folderId },
    select: { nom: true, ownerId: true, tipus: true, eliminat: true },
  });
  if (!folder || folder.tipus !== "CARPETA" || folder.eliminat) return;
  const ownerId = folder.ownerId;
  if (!ownerId || ownerId === actor.id) return;

  const existing = await prisma.notificacio.findFirst({
    where: {
      userId: ownerId,
      tipus: "DRIVE_PUJADA",
      entitatId: folderId,
      createdAt: { gte: new Date(Date.now() - PUJADA_FINESTRA_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, cos: true, actorId: true },
  });

  if (existing) {
    const total = parseUploadCount(existing.cos) + count;
    const sameActor = existing.actorId === actor.id;
    await prisma.notificacio.update({
      where: { id: existing.id },
      data: {
        cos: uploadCos(total, sameActor ? actorName(actor) : null),
        titol: sameActor
          ? `${actorName(actor)} ha pujat fitxers a «${folder.nom}»`
          : `Fitxers nous a «${folder.nom}»`,
        actorId: sameActor ? actor.id : null,
        llegida: false,
      },
    });
    return;
  }

  await notify([ownerId], {
    tipus: "DRIVE_PUJADA",
    titol: `${actorName(actor)} ha pujat fitxers a «${folder.nom}»`,
    cos: uploadCos(count, actorName(actor)),
    url: driveNodeUrl(folderId),
    entitatId: folderId,
    actorId: actor.id,
  });
}
