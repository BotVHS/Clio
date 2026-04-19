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

const parseDMY = (raw: unknown): Date => {
  if (raw instanceof Date) return raw;
  const [d, m, y] = String(raw ?? "").trim().split("/");
  return new Date(`${y}-${m?.padStart(2, "0")}-${d?.padStart(2, "0")}`);
};

// ─── Comarca/Municipi resolution helpers ─────────────────────────────────────

async function resolveComarca(nom: string): Promise<string | null> {
  const normalized = nom.trim();
  // Direct match
  const direct = await prisma.comarca.findFirst({
    where: { nom: { equals: normalized, mode: "insensitive" } },
  });
  if (direct) return direct.nom;
  // Synonym match
  const sinonim = await prisma.comarcaSinonim.findFirst({
    where: { nom: { equals: normalized, mode: "insensitive" } },
    include: { comarca: true },
  });
  return sinonim?.comarca.nom ?? null;
}

async function resolveMunicipi(nom: string, comarcaNom: string | null): Promise<string | null> {
  const normalized = nom.trim();
  // Direct match (within comarca if known)
  const whereBase = comarcaNom
    ? { nom: { equals: normalized, mode: "insensitive" as const }, comarca: { nom: { equals: comarcaNom, mode: "insensitive" as const } } }
    : { nom: { equals: normalized, mode: "insensitive" as const } };
  const direct = await prisma.municipi.findFirst({ where: whereBase });
  if (direct) return direct.nom;
  // Synonym match
  const sinonim = await prisma.municipiSinonim.findFirst({
    where: { nom: { equals: normalized, mode: "insensitive" } },
    include: { municipi: true },
  });
  return sinonim?.municipi.nom ?? null;
}

// POST /api/jovent/import — upload xlsx and bulk-upsert militants
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });

    if (session.user.role !== "ADMIN" && responsable?.rol !== "ASSESSOR_GENERAL") {
      return errorResponse("Només l'assessor general pot importar dades", "FORBIDDEN", 403);
    }

    const formData = await req.formData();
    const file     = formData.get("file") as File | null;
    const isDryRun = formData.get("dryRun") === "true";

    // ── Decisions del dry-run ──────────────────────────────────────────────────
    // Passed as JSON strings on the final apply call
    const decisionsMissing: Record<string, "BAIXA" | "IGNORAR"> =
      JSON.parse((formData.get("decisionsMissing") as string) || "{}");
    const decisionsComarca: Record<string, string> =
      JSON.parse((formData.get("decisionsComarca") as string) || "{}");
    const decisionsMunicipi: Record<string, string> =
      JSON.parse((formData.get("decisionsMunicipi") as string) || "{}");
    const saveSinonims = formData.get("saveSinonims") === "true";

    if (!file) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

    const MAX_BYTES = 5 * 1024 * 1024;
    if (file.size > MAX_BYTES) {
      return errorResponse("El fitxer supera la mida màxima de 5 MB", "VALIDATION_ERROR", 400);
    }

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

    const MAX_ROWS = 5000;
    if (rows.length > MAX_ROWS) {
      return errorResponse(`El fitxer conté ${rows.length} files; el límit és ${MAX_ROWS}`, "VALIDATION_ERROR", 400);
    }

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

    const VALID_TERRITORIS = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"];

    // ── Validate & classify rows ───────────────────────────────────────────────
    const errors:    Array<{ fila: number; nom: string; error: string }> = [];
    const duplicats: Array<{ fila: number; nom: string; motiu: string }> = [];
    const valid:     Array<{ row: Record<string, unknown>; nomFinal: string; dataNaix: Date; comarcaFinal: string; municipiFinal: string; territori: string }> = [];

    // Collect unresolved comarques / municipis for the dry-run warning
    const unresolvedComarques: Array<{ nomOriginal: string; fila: number }> = [];
    const unresolvedMunicipis: Array<{ nomOriginal: string; comarcaOriginal: string; fila: number }> = [];
    const nomsMilitantsImport = new Set<string>(); // track nom+dataNaix for missing detection

    for (let i = 0; i < rows.length; i++) {
      const row  = rows[i];
      const fila = i + 2;
      const nom  = String(getCol(row, mapping.nom) ?? "").trim();

      if (!nom) { errors.push({ fila, nom: "(buit)", error: "Nom obligatori" }); continue; }

      const dataNaix = parseDMY(getCol(row, mapping.dataNaix) ?? "");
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

      // ── Comarca resolution ───────────────────────────────────────────────────
      const comarcaRaw = String(getCol(row, mapping.comarca) ?? "").trim();
      let comarcaFinal = comarcaRaw;
      if (comarcaRaw) {
        // Check user's manual decision first
        const decComarca = decisionsComarca[comarcaRaw];
        if (decComarca) {
          comarcaFinal = decComarca;
        } else {
          const resolved = await resolveComarca(comarcaRaw);
          if (resolved) {
            comarcaFinal = resolved;
          } else if (!unresolvedComarques.find(u => u.nomOriginal === comarcaRaw)) {
            unresolvedComarques.push({ nomOriginal: comarcaRaw, fila });
          }
        }
      }

      // ── Municipi resolution ──────────────────────────────────────────────────
      const municipiRaw = String(getCol(row, mapping.municipi) ?? "").trim();
      let municipiFinal = municipiRaw;
      if (municipiRaw) {
        const decMunicipi = decisionsMunicipi[municipiRaw];
        if (decMunicipi) {
          municipiFinal = decMunicipi;
        } else {
          const resolved = await resolveMunicipi(municipiRaw, comarcaFinal || null);
          if (resolved) {
            municipiFinal = resolved;
          } else if (!unresolvedMunicipis.find(u => u.nomOriginal === municipiRaw)) {
            unresolvedMunicipis.push({ nomOriginal: municipiRaw, comarcaOriginal: comarcaFinal, fila });
          }
        }
      }

      // ── Duplicate detection ──────────────────────────────────────────────────
      const key = `${nom.toLowerCase()}|${dataNaix.toISOString().slice(0, 10)}`;
      nomsMilitantsImport.add(key);

      const existing = await prisma.militantJove.findFirst({
        where: { nom: { equals: nom, mode: "insensitive" }, dataNaix },
      });
      if (existing) {
        duplicats.push({ fila, nom, motiu: `Ja existeix un militant amb el mateix nom i data de naixement (ID: ${existing.id})` });
        continue;
      }

      valid.push({ row, nomFinal: nom, dataNaix, comarcaFinal, municipiFinal, territori });
    }

    // ── Detect militants in DB not present in import (potencial baixes) ────────
    let potencialBaixes: Array<{ id: string; nom: string; dataNaix: string; municipi: string; comarca: string; territori: string; estat: string }> = [];
    if (isDryRun || Object.keys(decisionsMissing).length > 0) {
      const allActius = await prisma.militantJove.findMany({
        where: { estat: "ACTIU" },
        select: { id: true, nom: true, dataNaix: true, municipi: true, comarca: true, territori: true, estat: true },
      });
      potencialBaixes = allActius
        .filter((m) => {
          const key = `${m.nom.toLowerCase()}|${m.dataNaix.toISOString().slice(0, 10)}`;
          return !nomsMilitantsImport.has(key);
        })
        .map((m) => ({
          id: m.id,
          nom: m.nom,
          dataNaix: m.dataNaix.toISOString().slice(0, 10),
          municipi: m.municipi,
          comarca: m.comarca,
          territori: m.territori,
          estat: m.estat,
        }));
    }

    // ── Dry run: return stats + warnings ─────────────────────────────────────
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
        potencialBaixes,
        unresolvedComarques,
        unresolvedMunicipis,
      });
    }

    // ── If unresolved items remain without decision, block ────────────────────
    const stillUnresolvedComarca = unresolvedComarques.filter(u => !decisionsComarca[u.nomOriginal]);
    const stillUnresolvedMunicipi = unresolvedMunicipis.filter(u => !decisionsMunicipi[u.nomOriginal]);
    if (stillUnresolvedComarca.length > 0 || stillUnresolvedMunicipi.length > 0) {
      return NextResponse.json({
        nomFitxer, midaBytes,
        totalRegistres: rows.length,
        nousRegistres: valid.length,
        errors: errors.length,
        duplicats: duplicats.length,
        isDryRun: false,
        needsResolution: true,
        unresolvedComarques: stillUnresolvedComarca,
        unresolvedMunicipis: stillUnresolvedMunicipi,
        potencialBaixes,
      }, { status: 422 });
    }

    // ── Save synonyms if requested ─────────────────────────────────────────────
    if (saveSinonims) {
      for (const [nomOriginal, nomCanonic] of Object.entries(decisionsComarca)) {
        const comarca = await prisma.comarca.findFirst({ where: { nom: { equals: nomCanonic, mode: "insensitive" } } });
        if (comarca) {
          await prisma.comarcaSinonim.upsert({
            where: { nom: nomOriginal },
            update: {},
            create: { nom: nomOriginal, comarcaId: comarca.id },
          }).catch(() => {});
        }
      }
      for (const [nomOriginal, nomCanonic] of Object.entries(decisionsMunicipi)) {
        const municipi = await prisma.municipi.findFirst({ where: { nom: { equals: nomCanonic, mode: "insensitive" } } });
        if (municipi) {
          await prisma.municipiSinonim.upsert({
            where: { nom: nomOriginal },
            update: {},
            create: { nom: nomOriginal, municipiId: municipi.id },
          }).catch(() => {});
        }
      }
    }

    // ── Apply missing militant decisions ──────────────────────────────────────
    let baixes = 0;
    for (const [militantId, decision] of Object.entries(decisionsMissing)) {
      if (decision === "BAIXA") {
        await prisma.militantJove.update({
          where: { id: militantId },
          data: { estat: "BAIXA" },
        }).catch(() => {});
        baixes++;
      }
    }

    // ── Actual import ─────────────────────────────────────────────────────────
    let nousRegistres = 0;
    for (const v of valid) {
      const dataAltaRaw = getCol(v.row, mapping.dataAlta);
      const dataAlta = dataAltaRaw ? parseDMY(dataAltaRaw) : new Date();

      await prisma.militantJove.create({
        data: {
          nom:       v.nomFinal,
          dataNaix:  v.dataNaix,
          municipi:  v.municipiFinal,
          comarca:   v.comarcaFinal,
          territori: v.territori as never,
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

    await prisma.joventImportLog.create({
      data: {
        nomFitxer, midaBytes,
        totalRegistres: rows.length,
        nousRegistres,
        actualitzats: 0,
        baixes,
        errors:   errors.length,
        duplicats: duplicats.length,
        autorId:   session.user.id,
        autorNom:  session.user.name ?? "Sistema",
      },
    });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_MILITANT_IMPORT",
      resource: "MilitantJove",
      details: { nomFitxer, totalRegistres: rows.length, nousRegistres, baixes, errors: errors.length, duplicats: duplicats.length },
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
      baixes,
      errors:   errors.length,
      duplicats: duplicats.length,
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
