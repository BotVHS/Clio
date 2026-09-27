/**
 * Lectura obligatòria de documents del Drive (part amb BD). NOMÉS servidor.
 *
 * Qui gestiona el document (propietari/admin: canManage), o l'ADMIN_GRUP o la
 * SECRETARIA d'un grup quan l'envia al seu grup, pot demanar que els membres
 * d'un grup i/o usuaris concrets confirmin "He llegit i entès". Els
 * destinataris es resolen en crear-la (i han de poder VEURE el document). El
 * seguiment mostra el % confirmat, qui està pendent i qui l'ha obert (auditoria
 * DRIVE_NODE_VIEW/DRIVE_FILE_DOWNLOAD). Un cron diari envia recordatoris.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { notify } from "./notificacions";
import { driveNodeUrl } from "./notificacions-drive";
import { getNodeAccess, type DriveAccessUser, type NodeAccess } from "./drive-access";
import { getRolAlGrup, membersWithRol } from "./grup-roles";
import {
  MAX_DESTINATARIS_LECTURA,
  computeLecturaStatus,
  mergeDestinataris,
  shouldRemind,
  textRecordatori,
  type LecturaInput,
} from "./drive-lectures-core";

export class LecturaError extends Error {
  constructor(message: string, public status = 400, public code = "VALIDATION_ERROR") {
    super(message);
    this.name = "LecturaError";
  }
}

const ROLS_QUE_ENVIEN = ["ADMIN_GRUP", "SECRETARIA"] as const;

/** Pot crear una lectura obligatòria (per al grup indicat, si n'hi ha)? */
export async function canCreateLectura(user: DriveAccessUser, acc: NodeAccess, grupId: string | null): Promise<boolean> {
  if (!acc.canView) return false;
  if (acc.canManage) return true;
  if (!grupId) return false;
  const rol = await getRolAlGrup(user.id, grupId);
  return !!rol && (ROLS_QUE_ENVIEN as readonly string[]).includes(rol);
}

/** Grups on l'usuari pot enviar lectures pel seu rol (ADMIN_GRUP/SECRETARIA). */
async function grupsAmbRolEnviador(userId: string): Promise<Array<{ id: string; nom: string }>> {
  const rows = await prisma.grupMembre.findMany({
    where: { userId, rol: { in: [...ROLS_QUE_ENVIEN] } },
    select: { grup: { select: { id: true, nom: true } } },
  });
  return rows.map((r) => r.grup);
}

/** Filtra els usuaris actius que poden veure el node (lots en paral·lel). */
async function filterCanView(userIds: readonly string[], nodeId: string): Promise<{ ok: string[]; senseAcces: string[] }> {
  const users = await prisma.user.findMany({
    where: { id: { in: [...userIds] }, active: true },
    select: { id: true, role: true },
  });
  const ok: string[] = [];
  const BATCH = 20;
  for (let i = 0; i < users.length; i += BATCH) {
    const slice = users.slice(i, i + BATCH);
    const res = await Promise.all(
      slice.map(async (u) => ((await getNodeAccess({ id: u.id, role: u.role }, nodeId)).canView ? u.id : null))
    );
    for (const id of res) if (id) ok.push(id);
  }
  const okSet = new Set(ok);
  return { ok, senseAcces: userIds.filter((u) => !okSet.has(u)) };
}

export async function createLectura(
  actor: DriveAccessUser & { name?: string | null },
  node: { id: string; nom: string },
  input: LecturaInput
): Promise<{ id: string; destinataris: number; senseAcces: Array<{ id: string; nom: string | null }> }> {
  let grupMembres: string[] = [];
  if (input.grupId) {
    const grup = await prisma.grup.findUnique({ where: { id: input.grupId }, select: { id: true } });
    if (!grup) throw new LecturaError("Grup no trobat", 404, "NOT_FOUND");
    grupMembres = (await membersWithRol(input.grupId)).map((m) => m.userId);
  }
  const candidats = mergeDestinataris(grupMembres, input.userIds, actor.id);
  if (candidats.length > MAX_DESTINATARIS_LECTURA) {
    throw new LecturaError(`Massa destinataris (màxim ${MAX_DESTINATARIS_LECTURA})`);
  }
  const { ok, senseAcces } = await filterCanView(candidats, node.id);
  if (!ok.length) throw new LecturaError("Cap destinatari actiu té accés a aquest document");

  const lectura = await prisma.lecturaObligatoria.create({
    data: { nodeId: node.id, grupId: input.grupId, userIds: ok, dataLimit: input.dataLimit, creatPerId: actor.id },
    select: { id: true },
  });

  const limit = input.dataLimit
    ? ` abans del ${input.dataLimit.toLocaleDateString("ca-ES", { day: "numeric", month: "long" })}`
    : "";
  await notify(ok, {
    tipus: "LECTURA",
    titol: `${actor.name?.trim() || "Algú"} et demana que llegeixis «${node.nom}»${limit}`,
    cos: "Lectura obligatòria: obre el document i confirma «He llegit i entès».",
    url: driveNodeUrl(node.id),
    entitatId: node.id,
    actorId: actor.id,
  });

  const noms = senseAcces.length
    ? await prisma.user.findMany({ where: { id: { in: senseAcces } }, select: { id: true, name: true } })
    : [];
  return { id: lectura.id, destinataris: ok.length, senseAcces: noms.map((u) => ({ id: u.id, nom: u.name })) };
}

/** Primer cop que cada usuari ha obert el node des de `since` (auditoria). */
async function obertsDes(nodeId: string, userIds: readonly string[], since: Date): Promise<Map<string, Date>> {
  if (!userIds.length) return new Map();
  const rows = await prisma.auditLog.groupBy({
    by: ["userId"],
    where: {
      action: { in: ["DRIVE_NODE_VIEW", "DRIVE_FILE_DOWNLOAD"] },
      resourceId: nodeId,
      userId: { in: [...userIds] },
      timestamp: { gte: since },
    },
    _min: { timestamp: true },
  });
  const out = new Map<string, Date>();
  for (const r of rows) if (r.userId && r._min.timestamp) out.set(r.userId, r._min.timestamp);
  return out;
}

export async function getLecturesForNode(user: DriveAccessUser, nodeId: string, acc: NodeAccess) {
  const lectures = await prisma.lecturaObligatoria.findMany({
    where: { nodeId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true, userIds: true, dataLimit: true, createdAt: true, creatPerId: true,
      grup: { select: { id: true, nom: true } },
      creatPer: { select: { id: true, name: true } },
      confirmacions: { select: { userId: true, confirmadaAt: true } },
    },
  });

  // Seguiment complet: gestors del node i qui l'ha creada
  const gestionables = lectures.filter((l) => acc.canManage || l.creatPerId === user.id);
  const allIds = Array.from(new Set(gestionables.flatMap((l) => l.userIds)));
  const users = allIds.length
    ? await prisma.user.findMany({ where: { id: { in: allIds } }, select: { id: true, name: true, email: true, active: true } })
    : [];
  const userMap = new Map(users.map((u) => [u.id, { id: u.id, nom: u.name, email: u.email, actiu: u.active }]));
  const now = new Date();

  const seguiment = await Promise.all(
    gestionables.map(async (l) => {
      const oberts = await obertsDes(nodeId, l.userIds, l.createdAt);
      const conf = new Map(l.confirmacions.map((c) => [c.userId, c.confirmadaAt]));
      return {
        id: l.id,
        grup: l.grup,
        creatPer: { id: l.creatPer.id, nom: l.creatPer.name },
        createdAt: l.createdAt.toISOString(),
        dataLimit: l.dataLimit?.toISOString() ?? null,
        oberts: l.userIds.filter((u) => oberts.has(u)).length,
        ...computeLecturaStatus(l.userIds, userMap, conf, oberts, l.dataLimit, now),
      };
    })
  );

  const meves = lectures
    .filter((l) => l.userIds.includes(user.id))
    .map((l) => {
      const c = l.confirmacions.find((x) => x.userId === user.id);
      return {
        id: l.id,
        creatPer: { id: l.creatPer.id, nom: l.creatPer.name },
        dataLimit: l.dataLimit?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
        confirmadaAt: c?.confirmadaAt.toISOString() ?? null,
      };
    });

  const grupsEnviador = acc.canManage ? [] : await grupsAmbRolEnviador(user.id);
  return {
    canCreate: acc.canManage || grupsEnviador.length > 0,
    /** Si no gestiona el node, només pot enviar-la a aquests grups */
    grupsPermesos: acc.canManage ? null : grupsEnviador,
    lectures: seguiment,
    meves,
  };
}

export async function confirmLectura(
  user: DriveAccessUser,
  lecturaId: string
): Promise<{ nodeId: string; confirmadaAt: string; completa: boolean }> {
  const l = await prisma.lecturaObligatoria.findUnique({
    where: { id: lecturaId },
    select: { id: true, nodeId: true, userIds: true, creatPerId: true, node: { select: { nom: true } } },
  });
  // Mateixa resposta si no existeix o no n'és destinatari: no es revela res
  if (!l || !l.userIds.includes(user.id)) throw new LecturaError("No trobat", 404, "NOT_FOUND");
  const acc = await getNodeAccess(user, l.nodeId);
  if (!acc.canView) throw new LecturaError("No trobat", 404, "NOT_FOUND");

  await prisma.confirmacioLectura.createMany({ data: [{ lecturaId, userId: user.id }], skipDuplicates: true });
  const [mine, count] = await Promise.all([
    prisma.confirmacioLectura.findUniqueOrThrow({ where: { lecturaId_userId: { lecturaId, userId: user.id } } }),
    prisma.confirmacioLectura.count({ where: { lecturaId, userId: { in: l.userIds } } }),
  ]);
  const completa = count >= new Set(l.userIds).size;
  // Avís a qui l'ha creada quan tothom ha confirmat (només el que tanca la llista)
  if (completa && mine.confirmadaAt.getTime() > Date.now() - 5_000) {
    await notify([l.creatPerId], {
      tipus: "LECTURA",
      titol: `Tothom ha confirmat la lectura de «${l.node.nom}»`,
      url: driveNodeUrl(l.nodeId),
      entitatId: l.nodeId,
      actorId: user.id,
    });
  }
  return { nodeId: l.nodeId, confirmadaAt: mine.confirmadaAt.toISOString(), completa };
}

// ─── Recordatoris diaris ──────────────────────────────────────────────────────

export async function runLecturesReminders(now = new Date()): Promise<{ lectures: number; avisos: number }> {
  const desde = new Date(now.getTime() - 400 * 86_400_000);
  const rows = await prisma.lecturaObligatoria.findMany({
    where: { createdAt: { gte: desde }, node: { eliminat: false } },
    select: {
      id: true, nodeId: true, userIds: true, dataLimit: true, createdAt: true,
      node: { select: { nom: true } },
      confirmacions: { select: { userId: true } },
    },
    take: 2000,
  });
  const out = { lectures: 0, avisos: 0 };
  for (const l of rows) {
    if (!shouldRemind(l, now)) continue;
    const fets = new Set(l.confirmacions.map((c) => c.userId));
    const pendents = l.userIds.filter((u) => !fets.has(u));
    if (!pendents.length) continue;
    // Només qui encara està actiu i hi té accés (pot haver-lo perdut)
    const { ok } = await filterCanView(pendents, l.nodeId);
    if (!ok.length) continue;
    out.lectures++;
    out.avisos += await notify(ok, {
      tipus: "LECTURA",
      titol: textRecordatori(l.node.nom, l.dataLimit, now),
      cos: "Obre el document i confirma «He llegit i entès».",
      url: driveNodeUrl(l.nodeId),
      entitatId: l.nodeId,
    });
  }
  return out;
}

interface CronLike {
  schedule: (expr: string, fn: () => void | Promise<void>) => unknown;
}

/** Registra el recordatori diari (cridat des d'instrumentation-node.ts). */
export function registerLecturesCron(cron: CronLike): void {
  cron.schedule("17 9 * * *", async () => {
    try {
      const r = await runLecturesReminders();
      if (r.avisos) logger.info(r, "[cron] Recordatoris de lectures obligatòries enviats");
    } catch (err) {
      logger.error({ err: String(err) }, "[cron] Error en els recordatoris de lectures obligatòries");
    }
  });
  console.log("[scheduler] Drive mandatory-reading reminders scheduled daily at 09:17");
}
