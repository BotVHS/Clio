import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const EDAT_MIN = 16;
const EDAT_MAX = 36;

// ─── Column mapping ───────────────────────────────────────────────────────────

type ColumnMapping = {
  nom?: string;
  dataNaix?: string;
  municipi?: string;
  comarca?: string;
  territori?: string;
  dataAlta?: string;
};

const COLUMN_PATTERNS: Record<keyof ColumnMapping, RegExp[]> = {
  nom:       [/^nom$/i, /^nombre$/i, /^nom\s+complet$/i, /^name$/i, /^nom\s+i\s+cognoms?$/i, /^cognoms?\s+i\s+nom$/i],
  dataNaix:  [/^datanaix$/i, /^data_naix$/i, /^datanaixement$/i, /^data\s+naix/i, /^fecha.nacimiento$/i, /^naix/i, /^fn$/i, /^date.of.birth$/i, /^birthdate$/i, /^fecha\s+nac/i],
  municipi:  [/^municipi$/i, /^municipio$/i, /^poble$/i, /^localitat$/i, /^localidad$/i, /^ciudad$/i, /^city$/i, /^town$/i],
  comarca:   [/^comarca$/i, /^comarcal$/i],
  territori: [/^territori$/i, /^territorio$/i, /^vegueria$/i, /^zona$/i, /^regi[oó]$/i, /^delegaci[oó]$/i],
  dataAlta:  [/^dataalta$/i, /^data_alta$/i, /^data\s+alta$/i, /^fecha\s+alta$/i, /^fecha\s+ingreso$/i, /^alta$/i, /^ingreso$/i],
};

/** Tries regex patterns first, falls back to Claude AI for unresolved fields. */
async function resolveColumnMapping(headers: string[]): Promise<{ mapping: ColumnMapping; aiUsed: boolean }> {
  const mapping: ColumnMapping = {};
  const missing: (keyof ColumnMapping)[] = [];

  for (const [field, patterns] of Object.entries(COLUMN_PATTERNS) as [keyof ColumnMapping, RegExp[]][]) {
    const match = headers.find((h) => patterns.some((p) => p.test(h.trim())));
    if (match) mapping[field] = match;
    else missing.push(field);
  }

  if (missing.length === 0 || !process.env.ANTHROPIC_API_KEY) {
    return { mapping, aiUsed: false };
  }

  // Claude fallback for unresolved columns
  try {
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const message = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
      max_tokens: 256,
      messages: [{
        role: "user",
        content: `Ets un assistent que mapeja columnes d'un Excel de militants de jovent.

Columnes disponibles: ${JSON.stringify(headers)}
Camps ja resolts: ${JSON.stringify(mapping)}
Camps per resoldre: ${JSON.stringify(missing)}

Definicions:
- nom: nom complet de la persona
- dataNaix: data de naixement
- municipi: poble o ciutat on viu
- comarca: comarca catalana on viu
- territori: vegueria/territori (valors vàlids: BCN, CENTRAL, GIRONA, TARRAGONA, EBRE, PONENT, PIRINEU)
- dataAlta: data d'alta com a militant (opcional)

Respon ÚNICAMENT amb JSON. Per a cada camp, posa el nom exacte de la columna de l'Excel, o null si no pots identificar-la:
${JSON.stringify(Object.fromEntries(missing.map((f) => [f, null])))}`,
      }],
    });

    const raw = message.content[0].type === "text" ? message.content[0].text.trim() : "";
    const jsonStr = raw.replace(/^```json?\s*/i, "").replace(/```\s*$/, "").trim();
    const aiResult = JSON.parse(jsonStr) as Partial<ColumnMapping>;

    for (const [field, col] of Object.entries(aiResult) as [keyof ColumnMapping, string | null][]) {
      if (col && headers.includes(col) && !mapping[field]) {
        mapping[field] = col;
      }
    }
    return { mapping, aiUsed: true };
  } catch (err) {
    logger.warn({ err, missing }, "[jovent/import] AI column mapping failed");
    return { mapping, aiUsed: false };
  }
}

function getCol(row: Record<string, unknown>, col: string | undefined): unknown {
  return col ? row[col] : undefined;
}

// POST /api/jovent/import — upload xlsx and bulk-upsert militants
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

    // Resolve column mapping (regex first, Claude fallback)
    const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    const { mapping, aiUsed } = await resolveColumnMapping(headers);
    logger.info({ mapping, aiUsed, headers }, "[jovent/import] Column mapping resolved");

    const missingRequired = (["nom", "dataNaix", "territori"] as (keyof ColumnMapping)[])
      .filter((f) => !mapping[f]);
    if (missingRequired.length > 0) {
      return errorResponse(
        `No s'han pogut identificar les columnes: ${missingRequired.join(", ")}. ` +
        `Columnes trobades: ${headers.join(", ")}`,
        "VALIDATION_ERROR",
        400
      );
    }

    // Validate & classify rows
    const errors:    Array<{ fila: number; nom: string; error: string }> = [];
    const duplicats: Array<{ fila: number; nom: string; motiu: string }> = [];
    const valid:     Array<Record<string, unknown>> = [];

    const VALID_TERRITORIS = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"];

    for (let i = 0; i < rows.length; i++) {
      const row  = rows[i];
      const fila = i + 2; // 1-indexed, header is row 1
      const nom  = String(getCol(row, mapping.nom) ?? "").trim();

      if (!nom) { errors.push({ fila, nom: "(buit)", error: "Nom obligatori" }); continue; }

      const dataNaixRaw = getCol(row, mapping.dataNaix) ?? "";
      let dataNaix: Date;
      if (dataNaixRaw instanceof Date) {
        dataNaix = dataNaixRaw;
      } else {
        const [d, m, y] = String(dataNaixRaw).trim().split("/");
        dataNaix = new Date(`${y}-${m?.padStart(2,"0")}-${d?.padStart(2,"0")}`);
      }
      if (isNaN(dataNaix.getTime())) {
        errors.push({ fila, nom, error: "Data de naixement no vàlida" }); continue;
      }

      const edat = new Date().getFullYear() - dataNaix.getFullYear();
      if (edat < EDAT_MIN || edat > EDAT_MAX) {
        errors.push({ fila, nom, error: `Edat (${edat}) fora del rang de jovent (${EDAT_MIN}–${EDAT_MAX})` }); continue;
      }

      const territori = String(getCol(row, mapping.territori) ?? "").trim().toUpperCase();
      if (!VALID_TERRITORIS.includes(territori)) {
        errors.push({ fila, nom, error: `Territori desconegut: "${territori}". Valors vàlids: ${VALID_TERRITORIS.join(", ")}` }); continue;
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
        columnMapping:  mapping,
        aiMappingUsed:  aiUsed,
      });
    }

    // Actual import
    const parseDMY = (raw: unknown): Date => {
      if (raw instanceof Date) return raw;
      const [d, m, y] = String(raw ?? "").trim().split("/");
      return new Date(`${y}-${m?.padStart(2, "0")}-${d?.padStart(2, "0")}`);
    };

    let nousRegistres = 0;
    for (const row of valid) {
      const dataNaix = parseDMY(getCol(row, mapping.dataNaix));
      const dataAltaRaw = getCol(row, mapping.dataAlta);
      const dataAlta = dataAltaRaw ? parseDMY(dataAltaRaw) : new Date();

      await prisma.militantJove.create({
        data: {
          nom:       String(getCol(row, mapping.nom)).trim(),
          dataNaix,
          municipi:  String(getCol(row, mapping.municipi) ?? "").trim(),
          comarca:   String(getCol(row, mapping.comarca)  ?? "").trim(),
          territori: String(getCol(row, mapping.territori) ?? "").trim().toUpperCase() as never,
          dataAlta,
          estat:     "ACTIU",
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

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_MILITANT_IMPORT",
      resource: "MilitantJove",
      details: { nomFitxer, totalRegistres: rows.length, nousRegistres, errors: errors.length, duplicats: duplicats.length },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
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
