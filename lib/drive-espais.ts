/**
 * Espais de treball del Drive (per comissió/campanya) — NOMÉS servidor.
 *
 * Un espai és una carpeta arrel (DriveNode) amb metadades (comissió, grup,
 * dates) i un tauler. Regles:
 *  - Només els ADMIN en creen, modifiquen o eliminen (l'eliminació treu l'espai,
 *    no la carpeta).
 *  - Accés a l'espai = canView sobre la carpeta arrel (lib/drive-access).
 *  - En crear-ne un: o bé es crea (o s'adopta, si ja n'hi ha una amb el mateix
 *    nom) una carpeta a l'arrel de l'Espai Comú (mode "comu"), o bé es crea una
 *    carpeta privada de l'admin i es comparteix amb el GRUP triat amb permís
 *    d'ESCRIPTURA (mode "grup"), amb la mateixa lògica que
 *    /api/drive/nodes/[id]/share (etiquetes de confidencialitat, notificació).
 *    També es pot adoptar una carpeta existent indicant `arrelId`.
 */

import { esAdminOMaster } from "./roles";
import path from "path";
import { z } from "zod";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodeAccess, getNodesAccess, type DriveAccessUser } from "./drive-access";
import { resolvePhysicalPath, ensureDir } from "./drive-storage";
import { validateNodeName } from "./drive-upload";
import { audit } from "./audit-logger";
import { logger } from "./logger";
import { notifyDriveShare } from "./notificacions-drive";
import { getEffectiveClassificacio } from "./drive-classificacio-server";
import { maxShareDays, resolveShareExpiry } from "./drive-classificacio";
import { liveDescendantIds } from "./drive-colleccions";
import { getTasquesObertesDeNodes } from "./drive-tasques";
import { hasPermission } from "./permissions";

// ─── Validació ──────────────────────────────────────────────────────────────

const idSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/, "Identificador invàlid");
const dateSchema = z
  .string()
  .trim()
  .refine((s) => !isNaN(new Date(s).getTime()), "Data invàlida");

const espaiBase = {
  nom: z.string().trim().min(1, "El nom és obligatori").max(120),
  descripcio: z.string().trim().max(2000).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color invàlid").nullable().optional(),
  comissioId: idSchema.nullable().optional(),
  grupId: idSchema.nullable().optional(),
  dataInici: dateSchema.nullable().optional(),
  dataFi: dateSchema.nullable().optional(),
};

export const espaiCreateSchema = z
  .object({
    ...espaiBase,
    /** "comu": carpeta a l'Espai Comú; "grup": carpeta compartida amb el grup (ESCRIPTURA) */
    mode: z.enum(["comu", "grup"]).default("comu"),
    /** Adopta una carpeta existent en lloc de crear-ne una */
    arrelId: idSchema.optional(),
  })
  .strict()
  .refine((v) => v.mode !== "grup" || !!v.grupId, { message: "Cal triar un grup", path: ["grupId"] })
  .refine((v) => !v.dataInici || !v.dataFi || new Date(v.dataInici) <= new Date(v.dataFi), {
    message: "L'interval de dates és invàlid",
    path: ["dataFi"],
  });

export const espaiPatchSchema = z.object(espaiBase).partial().strict();

export type EspaiCreateInput = z.output<typeof espaiCreateSchema>;
export type EspaiPatchInput = z.output<typeof espaiPatchSchema>;

export interface ReqMeta { ipAddress?: string | null; userAgent?: string | null }
type Actor = DriveAccessUser & { email?: string | null; name?: string | null };

export class EspaiError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); }
}

// ─── Serialització ──────────────────────────────────────────────────────────

export const ESPAI_SELECT = {
  id: true,
  nom: true,
  descripcio: true,
  color: true,
  arrelId: true,
  comissioId: true,
  grupId: true,
  dataInici: true,
  dataFi: true,
  creatPerId: true,
  createdAt: true,
  arrel: { select: { id: true, nom: true, esCompartit: true, eliminat: true } },
  comissio: { select: { id: true, nom: true, color: true } },
  grup: { select: { id: true, nom: true, color: true } },
  creatPer: { select: { id: true, name: true } },
} satisfies Prisma.DriveEspaiSelect;

export type EspaiRow = Prisma.DriveEspaiGetPayload<{ select: typeof ESPAI_SELECT }>;

export function serializeEspai(e: EspaiRow) {
  const { arrel, ...rest } = e;
  return { ...rest, arrel: { id: arrel.id, nom: arrel.nom, esCompartit: arrel.esCompartit } };
}

// ─── Lectura ────────────────────────────────────────────────────────────────

/** Espais visibles per a l'usuari (canView sobre l'arrel). */
export async function listEspais(user: DriveAccessUser): Promise<EspaiRow[]> {
  const rows = await prisma.driveEspai.findMany({
    where: { arrel: { eliminat: false } },
    select: ESPAI_SELECT,
    orderBy: [{ nom: "asc" }],
    take: 500,
  });
  if (!rows.length) return [];
  const acc = await getNodesAccess(user, rows.map((r) => r.arrelId));
  return rows.filter((r) => acc.get(r.arrelId)?.canView);
}

/** Espai si l'usuari en pot veure l'arrel; null si no (o no existeix). */
export async function getEspaiForUser(user: DriveAccessUser, id: string) {
  const e = await prisma.driveEspai.findUnique({ where: { id }, select: ESPAI_SELECT });
  if (!e) return null;
  const acc = await getNodeAccess(user, e.arrelId);
  if (!acc.canView) return null;
  return { espai: e, access: acc };
}

// ─── Creació ────────────────────────────────────────────────────────────────

async function uniqueRuta(base: string, nom: string): Promise<string> {
  const safeName = nom.trim().replace(/[/\\:*?"<>|]/g, "_");
  let candidate = path.join(base, safeName);
  for (let i = 2; i < 1000; i++) {
    const taken = await prisma.driveNode.findFirst({ where: { rutaFisica: candidate }, select: { id: true } });
    if (!taken) break;
    candidate = path.join(base, `${safeName} (${i})`);
  }
  return candidate;
}

/** Crea una carpeta arrel (Espai Comú sense propietari o privada de l'actor), amb directori físic. */
async function createRootFolder(nom: string, esCompartit: boolean, actor: Actor, meta: ReqMeta) {
  const rutaFisica = await uniqueRuta(esCompartit ? "comu" : path.join("users", actor.id), nom);
  try {
    await ensureDir(resolvePhysicalPath(rutaFisica) + "/.keep");
  } catch (err) {
    logger.warn({ err }, "[drive-espais] No s'ha pogut crear el directori físic — la carpeta funcionarà virtualment");
  }
  const node = await prisma.driveNode.create({
    data: { nom: nom.trim(), tipus: "CARPETA", ownerId: esCompartit ? null : actor.id, esCompartit, parentId: null, rutaFisica },
    select: { id: true },
  });
  await audit({
    userId: actor.id, userEmail: actor.email ?? null,
    action: "DRIVE_FOLDER_CREATE", resource: "DriveNode", resourceId: node.id,
    details: { nom, parentId: null, esCompartit, espai: true },
    outcome: "SUCCESS", severity: "INFO", ...meta,
  });
  return node.id;
}

/** Comparteix la carpeta amb el grup (ESCRIPTURA), amb les regles de les etiquetes de confidencialitat. */
export async function grantGrupEscriptura(nodeId: string, grupId: string, actor: Actor, meta: ReqMeta) {
  const classificacio = await getEffectiveClassificacio(nodeId);
  const expiry = resolveShareExpiry(classificacio, null);
  if (!expiry.ok) throw new EspaiError(expiry.error, "POLICY_BLOCKED", 400);
  const labelExpiry = maxShareDays(classificacio) !== null ? expiry.expiresAt : undefined;
  const share = await prisma.driveShare.upsert({
    where: { nodeId_grupId: { nodeId, grupId } },
    update: { permis: "ESCRIPTURA", ...(labelExpiry !== undefined ? { expiresAt: labelExpiry } : {}) },
    create: { nodeId, tipus: "GRUP", grupId, permis: "ESCRIPTURA", token: null, expiresAt: labelExpiry ?? null },
    select: { id: true, createdAt: true },
  });
  await audit({
    userId: actor.id, userEmail: actor.email ?? null,
    action: "DRIVE_SHARE_CREATE", resource: "DriveNode", resourceId: nodeId,
    details: { tipus: "GRUP", grupId, permis: "ESCRIPTURA", shareId: share.id, espai: true },
    outcome: "SUCCESS", severity: "WARN", ...meta,
  });
  notifyDriveShare({ nodeId, tipus: "GRUP", grupId, permis: "ESCRIPTURA", createdAt: share.createdAt, actor }).catch(() => null);
  return share.id;
}

async function assertRefs(input: { comissioId?: string | null; grupId?: string | null }) {
  if (input.comissioId) {
    const c = await prisma.comissio.findUnique({ where: { id: input.comissioId }, select: { id: true } });
    if (!c) throw new EspaiError("Comissió no trobada", "NOT_FOUND", 404);
  }
  if (input.grupId) {
    const g = await prisma.grup.findUnique({ where: { id: input.grupId }, select: { id: true } });
    if (!g) throw new EspaiError("Grup no trobat", "NOT_FOUND", 404);
  }
}

const toDate = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : new Date(v));

/** Crea un espai (només ADMIN: ho comprova la ruta i aquí també). */
export async function createEspai(actor: Actor, input: EspaiCreateInput, meta: ReqMeta = {}) {
  if (!esAdminOMaster(actor.role)) throw new EspaiError("Només els administradors poden crear espais", "FORBIDDEN", 403);
  const nameErr = validateNodeName(input.nom.trim(), "CARPETA");
  if (nameErr) throw new EspaiError(nameErr, "VALIDATION_ERROR", 400);
  await assertRefs(input);

  let arrelId: string;
  let carpetaCreada = false;
  if (input.arrelId) {
    const acc = await getNodeAccess(actor, input.arrelId);
    if (!acc.canView || acc.node?.tipus !== "CARPETA") throw new EspaiError("Carpeta no trobada", "NOT_FOUND", 404);
    arrelId = input.arrelId;
  } else if (input.mode === "comu") {
    // Adopta la carpeta de l'arrel de l'Espai Comú amb el mateix nom, si n'hi ha
    const existent = await prisma.driveNode.findFirst({
      where: { parentId: null, esCompartit: true, tipus: "CARPETA", eliminat: false, nom: input.nom.trim() },
      select: { id: true },
    });
    if (existent) arrelId = existent.id;
    else { arrelId = await createRootFolder(input.nom, true, actor, meta); carpetaCreada = true; }
  } else {
    arrelId = await createRootFolder(input.nom, false, actor, meta);
    carpetaCreada = true;
  }

  const ja = await prisma.driveEspai.findUnique({ where: { arrelId }, select: { id: true } });
  if (ja) throw new EspaiError("Aquesta carpeta ja és l'arrel d'un altre espai", "CONFLICT", 409);

  // Mode grup (o carpeta adoptada fora de l'Espai Comú amb grup): compartició d'ESCRIPTURA
  const arrel = await prisma.driveNode.findUnique({ where: { id: arrelId }, select: { esCompartit: true } });
  let shareId: string | null = null;
  if (input.grupId && (input.mode === "grup" || !arrel?.esCompartit)) {
    shareId = await grantGrupEscriptura(arrelId, input.grupId, actor, meta);
  }

  const espai = await prisma.driveEspai.create({
    data: {
      nom: input.nom.trim(),
      descripcio: input.descripcio ?? null,
      color: input.color ?? null,
      arrelId,
      comissioId: input.comissioId ?? null,
      grupId: input.grupId ?? null,
      dataInici: toDate(input.dataInici) ?? null,
      dataFi: toDate(input.dataFi) ?? null,
      creatPerId: actor.id,
    },
    select: ESPAI_SELECT,
  });
  return { espai, carpetaCreada, shareId };
}

export async function updateEspai(actor: Actor, id: string, input: EspaiPatchInput, meta: ReqMeta = {}) {
  if (!esAdminOMaster(actor.role)) throw new EspaiError("Només els administradors poden modificar espais", "FORBIDDEN", 403);
  const e = await prisma.driveEspai.findUnique({ where: { id }, select: { id: true, arrelId: true, grupId: true } });
  if (!e) throw new EspaiError("Espai no trobat", "NOT_FOUND", 404);
  await assertRefs(input);
  const arrel = await prisma.driveNode.findUnique({ where: { id: e.arrelId }, select: { esCompartit: true } });
  // Grup nou sobre una arrel que no és de l'Espai Comú → se li dona accés d'escriptura
  if (input.grupId && input.grupId !== e.grupId && !arrel?.esCompartit) {
    await grantGrupEscriptura(e.arrelId, input.grupId, actor, meta);
  }
  return prisma.driveEspai.update({
    where: { id },
    data: {
      ...(input.nom !== undefined ? { nom: input.nom.trim() } : {}),
      ...(input.descripcio !== undefined ? { descripcio: input.descripcio } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.comissioId !== undefined ? { comissioId: input.comissioId } : {}),
      ...(input.grupId !== undefined ? { grupId: input.grupId } : {}),
      ...(input.dataInici !== undefined ? { dataInici: toDate(input.dataInici) } : {}),
      ...(input.dataFi !== undefined ? { dataFi: toDate(input.dataFi) } : {}),
    },
    select: ESPAI_SELECT,
  });
}

// ─── Tauler ─────────────────────────────────────────────────────────────────

const MAX_SUBARBRE = 5000;

export async function getEspaiDashboard(user: { id: string; role: Role }, espai: EspaiRow, now = new Date()) {
  // Subarbre viu i visible (la regla d'accés és per node: es torna a comprovar)
  let ids = (await liveDescendantIds(espai.arrelId)).slice(0, MAX_SUBARBRE);
  if (ids.length) {
    const acc = await getNodesAccess(user, ids);
    ids = ids.filter((id) => acc.get(id)?.canView);
  }

  const [canAgenda, canIntervencions] = await Promise.all([
    hasPermission(user.id, user.role, "agenda", "VIEW"),
    hasPermission(user.id, user.role, "intervencions", "VIEW"),
  ]);

  const [recents, fitxers, carpetes, tasques, terminis, intervencions] = await Promise.all([
    ids.length
      ? prisma.driveNode.findMany({
          where: { id: { in: ids }, tipus: "FITXER" },
          orderBy: { updatedAt: "desc" },
          take: 10,
          select: { id: true, nom: true, mimetype: true, mida: true, updatedAt: true, estat: true, parentId: true, owner: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
    ids.length ? prisma.driveNode.count({ where: { id: { in: ids }, tipus: "FITXER" } }) : Promise.resolve(0),
    ids.length ? prisma.driveNode.count({ where: { id: { in: ids }, tipus: "CARPETA" } }) : Promise.resolve(0),
    ids.length ? getTasquesObertesDeNodes(user, ids) : Promise.resolve([]),
    canAgenda && (ids.length || espai.comissioId)
      ? prisma.terminiParlamentari.findMany({
          where: {
            data: { gte: now },
            OR: [
              ...(espai.comissioId ? [{ comissioId: espai.comissioId }] : []),
              ...(ids.length ? [{ documents: { some: { nodeId: { in: ids } } } }] : []),
            ],
          },
          orderBy: { data: "asc" },
          take: 10,
          select: {
            id: true, tipus: true, titol: true, data: true, numTram: true,
            comissio: { select: { id: true, nom: true, color: true } },
            documents: { where: { nodeId: { in: ids } }, select: { node: { select: { id: true, nom: true } } }, take: 5 },
          },
        })
      : Promise.resolve([]),
    canIntervencions && espai.comissioId
      ? prisma.intervencio.findMany({
          where: { comissioId: espai.comissioId },
          orderBy: { data: "desc" },
          take: 5,
          select: { id: true, politic: true, data: true, tipusIntervencio: true, resum: true },
        })
      : Promise.resolve([]),
  ]);

  const nodeNames = new Map<string, string>();
  const parentIds = Array.from(new Set(tasques.map((t) => t.nodeId)));
  if (parentIds.length) {
    const ns = await prisma.driveNode.findMany({ where: { id: { in: parentIds } }, select: { id: true, nom: true } });
    for (const n of ns) nodeNames.set(n.id, n.nom);
  }

  return {
    espai: serializeEspai(espai),
    stats: { fitxers, carpetes, tasquesObertes: tasques.length },
    recents: recents.map((r) => ({ ...r, mida: r.mida?.toString() ?? null })),
    tasques: tasques.slice(0, 20).map((t) => ({ ...t, nodeNom: nodeNames.get(t.nodeId) ?? null })),
    terminis: terminis.map((t) => ({ ...t, documents: t.documents.map((d) => d.node) })),
    intervencions: intervencions.map((i) => ({ ...i, resum: i.resum ? i.resum.slice(0, 280) : null })),
    permisos: { agenda: canAgenda, intervencions: canIntervencions },
  };
}
