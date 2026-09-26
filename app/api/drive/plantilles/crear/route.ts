// POST /api/drive/plantilles/crear — crea un document nou a partir d'una plantilla
// {plantillaId, parentId, esCompartit?, tipus?, valors: {titol, diputatCodi, comissioId, legislatura, grup, data}}
import { NextRequest } from "next/server";
import { z } from "zod";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { generatePhysicalPath, writeFile, deleteFile } from "@/lib/drive-storage";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { sha256OfBuffer } from "@/lib/drive-hash";
import { validateFileName } from "@/lib/drive-upload";
import { createUploadedFileNode, hiddenTempPathFor, resolveUploadTarget } from "@/lib/drive-upload-server";
import { generarContingut, llegirPlantilla, marcadorsPlantilla, seguentNumero, MAX_PLANTILLA_BYTES } from "@/lib/drive-plantilles";
import { formatDataLlargaCa, nomFitxerNou, type PlaceholderValues } from "@/lib/drive-plantilles-core";
import { LEGISLATURA_DEFECTE, TRAMIT_TIPUS } from "@/lib/drive-tramit-core";

const ID = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const text = (max: number) => z.string().trim().max(max).optional().nullable();

const bodySchema = z.object({
  plantillaId: ID,
  parentId: ID.nullable().optional(),
  esCompartit: z.boolean().optional(),
  tipus: z.enum(TRAMIT_TIPUS).optional(),
  valors: z.object({
    titol: text(200),
    diputatCodi: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional().nullable(),
    comissioId: ID.optional().nullable(),
    legislatura: z.string().regex(/^[0-9A-Za-z]{1,6}$/).optional().nullable(),
    grup: text(120),
    /** Data del document (ISO); per defecte avui */
    data: z.string().max(40).optional().nullable(),
  }).default({}),
});

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-plantilla:${session.user.id}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa documents creats en poc temps. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  let raw: unknown;
  try { raw = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const { plantillaId, parentId = null, esCompartit = false, valors } = parsed.data;

  // La plantilla s'ha de poder veure; la carpeta destí, editar (resolveUploadTarget)
  const accPl = await getNodeAccess(session.user, plantillaId);
  if (!accPl.canView || accPl.trashed) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
  const targetRes = await resolveUploadTarget(session.user, parentId, esCompartit);
  if (!targetRes.ok) return errorResponse(targetRes.error, targetRes.code, targetRes.status);
  const target = targetRes.value;

  const plantilla = await prisma.driveNode.findUnique({
    where: { id: plantillaId },
    select: { nom: true, mimetype: true, tramit: { select: { tipus: true } } },
  });
  if (!plantilla) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
  const tipus = parsed.data.tipus ?? plantilla.tramit?.tipus ?? "ALTRE";

  const [diputat, comissio] = await Promise.all([
    valors.diputatCodi ? prisma.parlamentPerson.findUnique({ where: { codiPersona: valors.diputatCodi }, select: { nom: true } }) : null,
    valors.comissioId ? prisma.comissio.findUnique({ where: { id: valors.comissioId }, select: { nom: true } }) : null,
  ]);
  if (valors.diputatCodi && !diputat) return errorResponse("El diputat no existeix", "VALIDATION_ERROR", 400);
  if (valors.comissioId && !comissio) return errorResponse("La comissió no existeix", "VALIDATION_ERROR", 400);

  let data = new Date();
  if (valors.data) {
    const d = new Date(valors.data);
    if (isNaN(d.getTime())) return errorResponse("Data invàlida", "VALIDATION_ERROR", 400);
    data = d;
  }
  const legislatura = valors.legislatura || process.env.PARLAMENT_LEGISLATURA || LEGISLATURA_DEFECTE;

  let font;
  try {
    font = await llegirPlantilla(plantillaId);
  } catch (err) {
    console.error("[plantilles] Error llegint la plantilla", plantillaId, err);
    return errorResponse("No s'ha pogut llegir la plantilla", "BAD_REQUEST", 400);
  }
  if ("error" in font) return errorResponse(font.error, "BAD_REQUEST", font.status);

  let marcadors;
  try {
    marcadors = await marcadorsPlantilla(font);
  } catch {
    return errorResponse("La plantilla no és un document vàlid", "BAD_REQUEST", 400);
  }
  // Només es consumeix un número si la plantilla té {{num}}
  const num = marcadors.includes("num") ? await seguentNumero(tipus, legislatura) : null;

  const values: PlaceholderValues = {
    diputat: diputat?.nom ?? "",
    comissio: comissio?.nom ?? "",
    legislatura,
    data_llarga_ca: formatDataLlargaCa(data),
    grup: valors.grup ?? process.env.GRUP_PARLAMENTARI ?? "",
    titol: valors.titol ?? "",
    ...(num != null ? { num: String(num) } : {}),
  };

  let buffer: Buffer;
  try {
    buffer = await generarContingut(font, values);
  } catch {
    return errorResponse("No s'ha pogut generar el document", "BAD_REQUEST", 400);
  }
  if (buffer.length > MAX_PLANTILLA_BYTES) return errorResponse("Document massa gran", "PAYLOAD_TOO_LARGE", 413);

  const nom = nomFitxerNou(plantilla.nom, valors.titol, num);
  const nameErr = validateFileName(nom);
  if (nameErr) return errorResponse(nameErr, "VALIDATION_ERROR", 400);

  const bytes = BigInt(buffer.length);
  try {
    await reserveAndIncrementQuota(target.quotaUserId, bytes);
  } catch {
    return errorResponse("Quota d'emmagatzematge exhaurida", "INSUFFICIENT_STORAGE", 507);
  }
  const relativePath = generatePhysicalPath(nom, target.esCompartit ? null : target.ownerId, target.esCompartit, target.parentFolderPath);
  const tempPath = hiddenTempPathFor(relativePath);
  let node;
  try {
    await writeFile(tempPath, buffer);
    node = await createUploadedFileNode({
      user: session.user, nom, mimetype: plantilla.mimetype, mida: bytes, rutaFisica: relativePath, target, tempPath,
      sha256: sha256OfBuffer(buffer),
    });
  } catch (err) {
    console.error("[plantilles] Error creant el document", err);
    await deleteFile(tempPath).catch(() => null);
    await decrementUsed(target.quotaUserId, bytes).catch(() => null);
    return errorResponse("Error creant el document", "INTERNAL_ERROR", 500);
  }

  await prisma.driveTramit.create({
    data: {
      nodeId: node.id, tipus, estat: "ESBORRANY", legislatura,
      comissioId: valors.comissioId ?? null, diputatCodi: valors.diputatCodi ?? null,
    },
  }).catch((err) => console.warn("[plantilles] No s'ha pogut crear el tràmit", node.id, err));

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    resourceId: node.id,
    details: { action: "plantilla_crear", plantillaId, parentId, tipus, legislatura, num },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ id: node.id, nom: node.nom, num, parentId: node.parentId }, { status: 201 });
}
