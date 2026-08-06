import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile } from "@/lib/drive-storage";
import { CONEIXEMENT_TIPUS_VALIDS, isAcceptedConeixementFile, MAX_FILE_SIZE, processDocumentConeixementAsync } from "@/lib/document-coneixement";
import type { TipusDocumentConeixement } from "@prisma/client";

const TIPUS_VALIDS = CONEIXEMENT_TIPUS_VALIDS;
const MAX_FILES_PER_UPLOAD = 100;

// ─── GET /api/coneixement ──────────────────────────────────────────────────────
// ?ids=id1,id2,... permet consultar només un subconjunt (p.ex. per seguir el
// progrés d'una pujada concreta sense carregar tot el llistat).
export async function GET(req: NextRequest) {
  const perm = await checkPermission("coneixement", "VIEW");
  if (!perm.ok) return perm.response;

  const idsParam = req.nextUrl.searchParams.get("ids");
  const ids = idsParam ? idsParam.split(",").filter(Boolean) : null;

  const docs = await prisma.documentConeixement.findMany({
    where: ids ? { id: { in: ids } } : undefined,
    select: {
      id: true, nom: true, fitxerNom: true, tipus: true, mimetype: true, mida: true,
      tags: true, temesPrincipals: true, processatEstat: true, processatPas: true, processatError: true,
      embeddingAt: true, createdAt: true,
      autor: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // BigInt no és serialitzable directament a JSON
  return NextResponse.json(docs.map((d) => ({ ...d, mida: d.mida.toString() })));
}

// ─── POST /api/coneixement ─────────────────────────────────────────────────────
// Puja un o més documents (multipart/form-data: files[], tipus opcional).
export async function POST(req: NextRequest) {
  const perm = await checkPermission("coneixement", "EDIT");
  if (!perm.ok) return perm.response;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }

  const files = formData.getAll("files") as File[];
  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
  if (files.length > MAX_FILES_PER_UPLOAD) {
    return errorResponse(`Màxim ${MAX_FILES_PER_UPLOAD} fitxers per pujada`, "VALIDATION_ERROR", 400);
  }

  const tipusRaw = formData.get("tipus");
  const tipus: TipusDocumentConeixement = TIPUS_VALIDS.includes(tipusRaw as TipusDocumentConeixement)
    ? (tipusRaw as TipusDocumentConeixement)
    : "ALTRE";

  const created: { id: string; nom: string; fitxerNom: string }[] = [];
  const errors: { fitxer: string; error: string }[] = [];

  for (const file of files) {
    try {
      if (file.size > MAX_FILE_SIZE) {
        errors.push({ fitxer: file.name, error: "Fitxer massa gran (màxim 20 MB)" });
        continue;
      }
      const mimeType = file.type || "application/octet-stream";
      if (!isAcceptedConeixementFile(file.name, mimeType)) {
        errors.push({ fitxer: file.name, error: "Format no suportat" });
        continue;
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const rutaFisica = generatePhysicalPath(file.name, undefined, undefined, "coneixement");
      await writeFile(rutaFisica, buffer);

      const nom = file.name.replace(/\.[^.]+$/, "");
      const doc = await prisma.documentConeixement.create({
        data: {
          autorId: perm.session.user.id,
          nom,
          fitxerNom: file.name,
          tipus,
          mimetype: mimeType,
          mida: BigInt(file.size),
          rutaFisica,
        },
        select: { id: true, nom: true, fitxerNom: true },
      });

      created.push(doc);
      // Fire-and-forget: no bloquegem la resposta HTTP pel processament IA
      processDocumentConeixementAsync(doc.id).catch(() => null);
    } catch (err) {
      errors.push({ fitxer: file.name, error: err instanceof Error ? err.message : "Error desconegut" });
    }
  }

  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "CONEIXEMENT_DOCUMENT_UPLOAD",
    resource: "DocumentConeixement",
    details: { count: created.length, errors: errors.length, tipus },
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
    outcome: errors.length > 0 && created.length === 0 ? "FAILURE" : "SUCCESS",
    severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ created, errors });
}
