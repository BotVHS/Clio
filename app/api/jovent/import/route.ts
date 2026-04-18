import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

// POST /api/jovent/import — upload xlsx and bulk-upsert militants
// For now returns a preview/dry-run result. Full Excel parsing requires xlsx package.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });

    // Only assessor general (or ADMIN) can import
    if (session.user.role !== "ADMIN" && responsable?.rol !== "ASSESSOR_GENERAL") {
      return errorResponse("Només l'assessor general pot importar dades", "FORBIDDEN", 403);
    }

    const formData = await req.formData();
    const file     = formData.get("file") as File | null;

    if (!file) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

    // File size check (5 MB max)
    const MAX_BYTES = 5 * 1024 * 1024;
    if (file.size > MAX_BYTES) {
      return errorResponse("El fitxer supera la mida màxima de 5 MB", "VALIDATION_ERROR", 400);
    }

    // File type check — only xlsx/xls accepted
    const allowedMime = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    const allowedExt = [".xlsx", ".xls"];
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!allowedMime.includes(file.type) && !allowedExt.includes(ext)) {
      return errorResponse("Tipus de fitxer no acceptat. Usa un fitxer .xlsx o .xls", "VALIDATION_ERROR", 400);
    }

    const nomFitxer = file.name;
    const midaBytes = file.size;

    // Parse the XLSX file using the xlsx package (server-side)
    let rows: Record<string, unknown>[] = [];
    try {
      const { read, utils } = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = read(buffer, { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = utils.sheet_to_json(sheet, { defval: "" });
    } catch {
      return errorResponse("Error llegint el fitxer Excel. Assegura't que és un .xlsx vàlid.", "PARSE_ERROR", 400);
    }

    // Row cap — reject files with more than 5 000 rows to prevent DoS
    const MAX_ROWS = 5000;
    if (rows.length > MAX_ROWS) {
      return errorResponse(`El fitxer conté ${rows.length} files; el límit és ${MAX_ROWS}`, "VALIDATION_ERROR", 400);
    }

    // Validate & classify rows
    const errors:    Array<{ fila: number; nom: string; error: string }> = [];
    const duplicats: Array<{ fila: number; nom: string; motiu: string }> = [];
    const valid:     Array<Record<string, unknown>> = [];

    const VALID_TERRITORIS = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"];

    for (let i = 0; i < rows.length; i++) {
      const row  = rows[i];
      const fila = i + 2; // 1-indexed, header is row 1
      const nom  = String(row["nom"] ?? row["Nom"] ?? "").trim();

      if (!nom) { errors.push({ fila, nom: "(buit)", error: "Nom obligatori" }); continue; }

      const dataNaixRaw = row["dataNaix"] ?? row["data_naix"] ?? row["DataNaixement"] ?? "";
      const dataNaix    = dataNaixRaw instanceof Date ? dataNaixRaw : new Date(String(dataNaixRaw));
      if (isNaN(dataNaix.getTime())) {
        errors.push({ fila, nom, error: "Data de naixement no vàlida" }); continue;
      }

      const edat = new Date().getFullYear() - dataNaix.getFullYear();
      if (edat < 16 || edat > 30) {
        errors.push({ fila, nom, error: `Edat (${edat}) fora del rang de jovent (16–30)` }); continue;
      }

      const territori = String(row["territori"] ?? row["Territori"] ?? "").trim().toUpperCase();
      if (!VALID_TERRITORIS.includes(territori)) {
        errors.push({ fila, nom, error: `Territori desconegut: "${territori}"` }); continue;
      }

      // Check for duplicate by nom + dataNaix
      const existing = await prisma.militantJove.findFirst({
        where: { nom: { equals: nom, mode: "insensitive" }, dataNaix },
      });
      if (existing) {
        duplicats.push({ fila, nom, motiu: `Ja existeix un militant amb el mateix nom i data de naixement (ID: ${existing.id})` });
        continue;
      }

      valid.push(row);
    }

    // For dry-run, return stats without saving
    const isDryRun = formData.get("dryRun") === "true";
    if (isDryRun) {
      return NextResponse.json({
        nomFitxer, midaBytes,
        totalRegistres: rows.length,
        nousRegistres:  valid.length,
        actualitzats:   0,
        baixes:         0,
        errors:         errors.length,
        duplicats:      duplicats.length,
        errorDetails:   errors,
        duplicatDetails: duplicats,
        isDryRun:       true,
      });
    }

    // Actual import
    let nousRegistres = 0;
    for (const row of valid) {
      const dataNaix = row["dataNaix"] instanceof Date
        ? row["dataNaix"] as Date
        : new Date(String(row["dataNaix"] ?? row["data_naix"] ?? ""));
      const dataAltaRaw = row["dataAlta"] ?? row["data_alta"] ?? row["DataAlta"];
      const dataAlta = dataAltaRaw instanceof Date ? dataAltaRaw : new Date(String(dataAltaRaw ?? new Date()));

      await prisma.militantJove.create({
        data: {
          nom:      String(row["nom"] ?? row["Nom"]).trim(),
          dataNaix,
          municipi: String(row["municipi"] ?? row["Municipi"] ?? "").trim(),
          comarca:  String(row["comarca"]  ?? row["Comarca"]  ?? "").trim(),
          territori: String(row["territori"] ?? row["Territori"] ?? "").toUpperCase() as never,
          dataAlta,
          estat:    "ACTIU",
          activitat: "ACTIU",
          potencial: "NO_VALORAT",
          etiquetes: [],
          creatPer:  session.user.id,
        },
      });
      nousRegistres++;
    }

    // Log import
    await prisma.joventImportLog.create({
      data: {
        nomFitxer, midaBytes,
        totalRegistres: rows.length,
        nousRegistres,
        actualitzats: 0,
        baixes:       0,
        errors:       errors.length,
        duplicats:    duplicats.length,
        autorId:      session.user.id,
        autorNom:     session.user.name ?? "Sistema",
      },
    });

    return NextResponse.json({
      nomFitxer, midaBytes,
      totalRegistres: rows.length,
      nousRegistres,
      actualitzats: 0,
      baixes:       0,
      errors:       errors.length,
      duplicats:    duplicats.length,
      errorDetails: errors,
      duplicatDetails: duplicats,
      isDryRun: false,
    });
  } catch (error) {
    logger.error({ error }, "Error importing militants");
    return errorResponse("Error important militants", "IMPORT_ERROR", 500);
  }
}

// GET /api/jovent/import — import history
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const logs = await prisma.joventImportLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return NextResponse.json(logs);
  } catch (error) {
    logger.error({ error }, "Error fetching import logs");
    return errorResponse("Error obtenint historial d'importació", "FETCH_ERROR", 500);
  }
}
