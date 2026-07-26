import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { parseCSV, detectFormat, ImportResult } from "@/lib/import-utils";
import { indexIntervencio } from "@/lib/meilisearch";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";

const TIPUS_INTERVENCIO_VALID = [
  "PREGUNTA_GOVERN",
  "RESPOSTA_GOVERN",
  "DEFENSA_PROPOSICIO",
  "POSICIONAMENT",
  "COMPAREIXENCA_EXPOSICIO",
  "SESSIO_INFORMATIVA",
  "PROPOSTA_RESOLUCIO",
  "DEBAT_GENERAL",
] as const;

const TIPUS_SESSIO_VALID = ["PLE", "COMISSIO"] as const;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT")))) {
    return errorResponse("Accés no autoritzat", "FORBIDDEN", 403);
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) return errorResponse("Cap fitxer rebut", "BAD_REQUEST", 400);

  // SEC-009: Validació de mida i tipus MIME
  const MAX_IMPORT_SIZE = 10 * 1024 * 1024; // 10 MB
  if (file.size > MAX_IMPORT_SIZE) {
    return errorResponse("Fitxer massa gran (màxim 10 MB)", "BAD_REQUEST", 400);
  }
  const ALLOWED_IMPORT_MIMES = ["text/csv", "text/plain", "application/json", "application/octet-stream"];
  if (file.type && !ALLOWED_IMPORT_MIMES.includes(file.type)) {
    return errorResponse("Format no suportat. Utilitza CSV o JSON.", "BAD_REQUEST", 400);
  }

  const text = await file.text();
  const format = detectFormat(file.name, file.type);

  let records: Record<string, string>[];
  try {
    if (format === "json") {
      const parsed = JSON.parse(text);
      records = (Array.isArray(parsed) ? parsed : [parsed]).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")]))
      );
    } else {
      records = parseCSV(text);
    }
  } catch {
    return errorResponse("Error parsejant el fitxer. Comprova el format.", "PARSE_ERROR", 400);
  }

  if (records.length === 0) {
    return errorResponse("El fitxer no conté cap registre", "EMPTY_FILE", 400);
  }

  // Pre-load lookups
  const comissions = await prisma.comissio.findMany();
  const comissioMap = new Map(comissions.map((c) => [c.nom.toLowerCase(), c]));

  const autorId = session.user.id;
  const result: ImportResult = { total: records.length, created: 0, errors: [] };
  const toIndex: string[] = [];

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const rowNum = i + 2;

    try {
      // --- politic (required) ---
      const politic = (row.politic ?? "").trim();
      if (!politic) {
        result.errors.push({ row: rowNum, message: "El camp 'politic' és obligatori" });
        continue;
      }

      // --- tipusIntervencio (required) ---
      const tipusIntervencio = (row.tipusIntervencio ?? "").toUpperCase().trim();
      if (!TIPUS_INTERVENCIO_VALID.includes(tipusIntervencio as (typeof TIPUS_INTERVENCIO_VALID)[number])) {
        result.errors.push({
          row: rowNum,
          message: `tipusIntervencio no vàlid: "${row.tipusIntervencio}". Valors vàlids: ${TIPUS_INTERVENCIO_VALID.join(", ")}`,
        });
        continue;
      }

      // --- data (required) ---
      const dataStr = (row.data ?? "").trim();
      if (!dataStr) {
        result.errors.push({ row: rowNum, message: "El camp 'data' és obligatori (format AAAA-MM-DD)" });
        continue;
      }
      const dataDate = new Date(dataStr);
      if (isNaN(dataDate.getTime())) {
        result.errors.push({ row: rowNum, message: `Data no vàlida: "${dataStr}"` });
        continue;
      }

      // --- comissio (optional) ---
      let comissioId: string | null = null;
      const comissioNom = (row.comissio ?? "").trim();
      if (comissioNom) {
        const comissio = comissioMap.get(comissioNom.toLowerCase());
        if (!comissio) {
          result.errors.push({ row: rowNum, message: `Comissió no trobada: "${comissioNom}"` });
          continue;
        }
        comissioId = comissio.id;
      }

      // --- tipusSessio (optional) ---
      const tipusSessioRaw = (row.tipusSessio ?? "").toUpperCase().trim();
      const tipusSessio = TIPUS_SESSIO_VALID.includes(tipusSessioRaw as (typeof TIPUS_SESSIO_VALID)[number])
        ? (tipusSessioRaw as (typeof TIPUS_SESSIO_VALID)[number])
        : null;

      // --- array fields (comma-separated strings) ---
      const temesPrincipals = row.temesPrincipals
        ? row.temesPrincipals.split(",").map((t) => t.trim()).filter(Boolean)
        : [];
      const tags = row.tags
        ? row.tags.split(",").map((t) => t.trim()).filter(Boolean)
        : [];

      // --- valoracio ---
      const valoracioRaw = parseInt(row.valoracio ?? "", 10);
      const valoracio = isNaN(valoracioRaw) || valoracioRaw < 1 || valoracioRaw > 5 ? null : valoracioRaw;

      const created = await prisma.intervencio.create({
        data: {
          politic,
          tipusIntervencio: tipusIntervencio as (typeof TIPUS_INTERVENCIO_VALID)[number],
          tipusSessio,
          data: dataDate,
          comissioId,
          autorId,
          resum: row.resum?.trim() || null,
          textComplet: row.textComplet?.trim() || null,
          paginesPDF: row.paginesPDF?.trim() || null,
          notesPrivades: row.notesPrivades?.trim() || null,
          temesPrincipals,
          tags,
          valoracio,
          linkVideo: row.linkVideo?.trim() || null,
        },
        include: { comissio: true },
      });

      toIndex.push(created.id);
      result.created++;
    } catch (err) {
      result.errors.push({
        row: rowNum,
        message: err instanceof Error ? err.message : "Error desconegut creant la intervenció",
      });
    }
  }

  // Batch-index in Meilisearch (best-effort, don't fail the import)
  if (toIndex.length > 0) {
    try {
      const created = await prisma.intervencio.findMany({
        where: { id: { in: toIndex } },
        include: { comissio: true },
      });
      for (const item of created) {
        await indexIntervencio(item as Parameters<typeof indexIntervencio>[0]);
      }
    } catch {
      // Meilisearch unavailable — imports are still saved in DB
    }
  }

  await audit({ userId: session.user.id, userEmail: session.user.email, action: "IMPORT_INTERVENCIONS", resource: "Intervencio", details: { filename: file.name, total: result.total, created: result.created, errors: result.errors.length }, outcome: result.created > 0 ? "SUCCESS" : "FAILURE", severity: result.errors.length > 0 ? "WARN" : "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
  return NextResponse.json(result, { status: result.created > 0 ? 201 : 400 });
}
