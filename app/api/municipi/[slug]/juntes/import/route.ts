import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { encuarJuntes, importarActa, JUNTA_MAX_BYTES } from "@/lib/municipi-juntes-server";
import type { ResultatImportJunta } from "@/lib/municipi-juntes";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_FITXERS = 20;

/** POST multipart `files` (actes PDF/DOCX/TXT) → { creades, duplicades, errors, results, encuatsIa } */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  if (Number(req.headers.get("content-length") ?? "0") > MAX_FITXERS * JUNTA_MAX_BYTES) {
    return errorResponse(`La pujada supera el màxim (${MAX_FITXERS} fitxers de 25 MB)`, "PAYLOAD_TOO_LARGE", 413);
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("FormData invàlid", "BAD_REQUEST", 400);
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
  if (files.length > MAX_FITXERS) return errorResponse(`Màxim ${MAX_FITXERS} fitxers per importació`, "VALIDATION_ERROR", 400);

  const results: ResultatImportJunta[] = [];
  for (const file of files) {
    try {
      results.push(await importarActa({ espaiId, autorId: perm.session.user.id, nom: file.name, buffer: Buffer.from(await file.arrayBuffer()) }));
    } catch (err) {
      logger.error({ err, filename: file.name }, "[juntes] error important l'acta");
      results.push({ filename: file.name, ok: false, error: "No s'ha pogut importar l'acta" });
    }
  }
  const creades = results.filter((r) => r.ok).length;
  const duplicades = results.filter((r) => r.duplicat).length;
  const errors = results.length - creades - duplicades;

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_JUNTA_IMPORT", resource: "MunicipiJunta",
    details: { espaiId, creades, duplicades, errors, fitxers: files.length },
    outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const encuatsIa = await encuarJuntes(espaiId, results.filter((r) => r.ok && r.id).map((r) => r.id!)).catch(() => 0);
  return NextResponse.json({ creades, duplicades, errors, results, encuatsIa });
}
