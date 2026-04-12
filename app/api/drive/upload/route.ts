// POST /api/drive/upload — pujar fitxers (multipart)
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile, writeFileStream, deleteFile } from "@/lib/drive-storage";
import { reserveAndIncrementQuota } from "@/lib/drive-quota";
import { processNodeAsync } from "@/lib/drive-ia";
import { indexDriveNode } from "@/lib/drive-search";
import { encryptFile, encryptFileKey, validateEncryptionSetup } from "@/lib/file-encryption";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let formData: FormData;
  try { formData = await req.formData(); } catch { return errorResponse("Formulari invàlid", "BAD_REQUEST", 400); }

  const parentId = formData.get("parentId") as string | null;
  const esCompartit = formData.get("esCompartit") === "true";
  const files = formData.getAll("files") as File[];

  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

  // Verificar carpeta pare
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({ where: { id: parentId }, select: { ownerId: true, esCompartit: true } });
    if (!parent) return errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    if (!parent.esCompartit && parent.ownerId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  const created = [];
  const errors: { name: string; error: string }[] = [];

  const MAX_FILE_SIZE = 3 * 1024 * 1024 * 1024; // 3 GB per fitxer

  // SEC-017: Extensions executables / perilloses que no s'han d'acceptar mai
  const BLOCKED_EXTENSIONS = new Set([
    ".exe", ".dll", ".bat", ".cmd", ".com", ".msi", ".ps1", ".psm1",
    ".sh", ".bash", ".zsh", ".fish",
    ".php", ".php3", ".php4", ".php5", ".phtml",
    ".asp", ".aspx", ".jsp", ".jspx", ".cfm",
    ".cgi", ".pl", ".py", ".rb",
    ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh",
    ".hta", ".scr", ".pif", ".reg",
  ]);

  for (const file of files.slice(0, 20)) { // Max 20 fitxers per petició
    // SEC-017: Rebutjar extensions executables
    const ext = file.name.includes(".")
      ? "." + file.name.split(".").pop()!.toLowerCase()
      : "";
    if (BLOCKED_EXTENSIONS.has(ext)) {
      errors.push({ name: file.name, error: `Extensió de fitxer no permesa: ${ext}` });
      continue;
    }

    // Validar mida ABANS de llegir en memòria
    if (file.size > MAX_FILE_SIZE) {
      errors.push({ name: file.name, error: "Fitxer massa gran (màxim 3 GB)" });
      continue;
    }
    if (file.size === 0) {
      errors.push({ name: file.name, error: "No es permeten fitxers buits" });
      continue;
    }

    const bytes = BigInt(file.size);

    // FIX A1 — Quota atòmica: comprova I incrementa en una sola transacció serialitzable
    // Evita la race condition TOCTOU entre checkQuota i incrementUsed separats
    if (!esCompartit) {
      try {
        await reserveAndIncrementQuota(session.user.id, bytes);
      } catch {
        errors.push({ name: file.name, error: "Quota insuficient" });
        continue;
      }
    }

    // Fetch parent folder's physical path (if any) for organized storage
    let parentFolderPath: string | null = null;
    if (parentId) {
      const parentFolder = await prisma.driveNode.findUnique({
        where: { id: parentId },
        select: { rutaFisica: true, tipus: true },
      });
      if (parentFolder?.rutaFisica && parentFolder.tipus === "CARPETA") {
        parentFolderPath = parentFolder.rutaFisica;
      }
    }

    const relativePath = generatePhysicalPath(
      file.name,
      esCompartit ? null : session.user.id,
      esCompartit,
      parentFolderPath
    );

    // SEC-002: Escriure fitxer físic (amb encriptació per fitxers menors)
    // Streaming per fitxers >50 MB per evitar OOM (encriptació future)
    const STREAM_THRESHOLD = 50 * 1024 * 1024; // 50 MB
    let encryptedFileKeyString: string | null = null;
    let encryptionIVHex: string | null = null;
    let encryptionAuthTagHex: string | null = null;

    if (file.size > STREAM_THRESHOLD) {
      // Large files: streaming without encryption (for now)
      await writeFileStream(relativePath, file.stream());
    } else {
      // Small files: encrypt before storing
      const buffer = Buffer.from(await file.arrayBuffer());

      // SEC-002: Encrypt file with AES-256-GCM
      const encrypted = encryptFile(buffer, file.name);

      // Write encrypted file to disk
      await writeFile(relativePath, encrypted.encryptedBuffer);

      // Encrypt the file key with master key (for DB storage)
      try {
        encryptedFileKeyString = encryptFileKey(encrypted.fileKey, file.name);
        // Store IV and authTag as hex for later decryption
        encryptionIVHex = encrypted.iv.toString("hex");
        encryptionAuthTagHex = encrypted.authTag.toString("hex");
      } catch (keyEncErr) {
        // If key encryption fails, log but continue (graceful degradation)
        console.warn(`[upload] Failed to encrypt file key for ${file.name}:`, keyEncErr);
      }
    }

    // FIX A2 — Fitxer orfe: si la creació a la BD falla, esborra el fitxer físic
    let node: Awaited<ReturnType<typeof prisma.driveNode.create>>;
    try {
      node = await prisma.driveNode.create({
        data: {
          nom: file.name,
          tipus: "FITXER",
          ownerId: esCompartit ? null : session.user.id,
          esCompartit,
          parentId: parentId ?? null,
          mimetype: file.type || null,
          mida: bytes,
          rutaFisica: relativePath,
          processatIA: "NO_PROCESSAT",
          // SEC-002: Store encryption metadata for decryption on retrieval
          encryptedFileKey: encryptedFileKeyString,
          encryptionIV: encryptionIVHex,
          encryptionAuthTag: encryptionAuthTagHex,
        },
      });
    } catch (dbErr) {
      // Neteja el fitxer físic per evitar dades òrfenes al disc
      await deleteFile(relativePath).catch(() => null);
      // Retornar la quota reservada
      if (!esCompartit) {
        const { decrementUsed } = await import("@/lib/drive-quota");
        await decrementUsed(session.user.id, bytes).catch(() => null);
      }
      errors.push({ name: file.name, error: "Error intern en guardar el fitxer" });
      continue;
    }

    // Quota ja incrementada atòmicament per reserveAndIncrementQuota

    // IA + indexació en background (errors logats, no silenciats)
    processNodeAsync(node.id).catch((err) =>
      console.warn("[upload] IA processing failed for node", node.id, err)
    );
    indexDriveNode(node.id).catch((err) =>
      console.warn("[upload] Search indexing failed for node", node.id, err)
    );

    created.push({ id: node.id, nom: node.nom, mida: bytes.toString() });
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    details: { count: created.length, parentId, esCompartit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ uploaded: created, errors }, { status: 201 });
}
