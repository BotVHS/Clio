import { NextRequest, NextResponse } from "next/server";
import { TerritoriJovent } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidaAtles } from "@/lib/atles-dades";
import { resolutorIne } from "@/lib/atles-integracions";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";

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
  telefon?: string;
  emailContacte?: string;
};

const COLUMN_PATTERNS: Record<keyof ColumnMapping, RegExp[]> = {
  nom:           [/^nom$/i, /^nombre$/i, /^nom\s+complet$/i, /^name$/i, /^nom\s+i\s+cognoms?$/i, /^cognoms?\s+i\s+nom$/i],
  dataNaix:      [/^datanaix$/i, /^data_naix$/i, /^datanaixement$/i, /^data\s+naix/i, /^fecha.nacimiento$/i, /^naix/i, /^fn$/i, /^date.of.birth$/i, /^birthdate$/i, /^fecha\s+nac/i],
  municipi:      [/^municipi$/i, /^municipio$/i, /^poble$/i, /^localitat$/i, /^localidad$/i, /^ciudad$/i, /^city$/i, /^town$/i],
  comarca:       [/^comarca$/i, /^comarcal$/i],
  territori:     [/^territori$/i, /^territorio$/i, /^vegueria$/i, /^zona$/i, /^regi[oó]$/i, /^delegaci[oó]$/i],
  dataAlta:      [/^dataalta$/i, /^data_alta$/i, /^data\s+alta$/i, /^fecha\s+alta$/i, /^fecha\s+ingreso$/i, /^alta$/i, /^ingreso$/i],
  telefon:       [/^telefon$/i, /^telèfon$/i, /^tel$/i, /^phone$/i, /^mobile$/i, /^mòbil$/i, /^mobil$/i, /^tel[eè]fon\s+m[oò]bil$/i],
  emailContacte: [/^email$/i, /^correu$/i, /^e-mail$/i, /^mail$/i, /^emailcontacte$/i, /^correu\s+electr[oò]nic$/i],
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

// ─── In-memory lookup tables for comarca/municipi resolution ─────────────────
// Loaded once per request to avoid N+1 queries.

interface ComarcaLookup {
  byNomLower: Map<string, string>;    // lowercase nom → canonical nom
  sinonimToNom: Map<string, string>;  // lowercase sinonim → canonical nom
}

interface MunicipiLookup {
  // key: `${lowercase nom}|${lowercase comarcaNom}` → canonical nom
  byNomComarca: Map<string, string>;
  // key: lowercase nom (no comarca) → canonical nom (first match)
  byNom: Map<string, string>;
  // key: lowercase sinonim → canonical nom
  sinonimToNom: Map<string, string>;
}

async function loadComarcaLookup(): Promise<ComarcaLookup> {
  const [comarques, sinonims] = await Promise.all([
    prisma.comarca.findMany({ select: { nom: true } }),
    prisma.comarcaSinonim.findMany({ include: { comarca: { select: { nom: true } } } }),
  ]);
  const byNomLower = new Map<string, string>();
  for (const c of comarques) byNomLower.set(c.nom.toLowerCase(), c.nom);
  const sinonimToNom = new Map<string, string>();
  for (const s of sinonims) sinonimToNom.set(s.nom.toLowerCase(), s.comarca.nom);
  return { byNomLower, sinonimToNom };
}

async function loadMunicipiLookup(): Promise<MunicipiLookup> {
  const [municipis, sinonims] = await Promise.all([
    prisma.municipi.findMany({ include: { comarca: { select: { nom: true } } } }),
    prisma.municipiSinonim.findMany({ include: { municipi: { select: { nom: true } } } }),
  ]);
  const byNomComarca = new Map<string, string>();
  const byNom = new Map<string, string>();
  for (const m of municipis) {
    byNomComarca.set(`${m.nom.toLowerCase()}|${m.comarca.nom.toLowerCase()}`, m.nom);
    if (!byNom.has(m.nom.toLowerCase())) byNom.set(m.nom.toLowerCase(), m.nom);
  }
  const sinonimToNom = new Map<string, string>();
  for (const s of sinonims) sinonimToNom.set(s.nom.toLowerCase(), s.municipi.nom);
  return { byNomComarca, byNom, sinonimToNom };
}

function resolveComarcaLocal(nom: string, lookup: ComarcaLookup): string | null {
  const lower = nom.trim().toLowerCase();
  return lookup.byNomLower.get(lower) ?? lookup.sinonimToNom.get(lower) ?? null;
}

function resolveMunicipiLocal(nom: string, comarcaNom: string | null, lookup: MunicipiLookup): string | null {
  const lower = nom.trim().toLowerCase();
  if (comarcaNom) {
    const withComarca = lookup.byNomComarca.get(`${lower}|${comarcaNom.toLowerCase()}`);
    if (withComarca) return withComarca;
  }
  const direct = lookup.byNom.get(lower);
  if (direct) return direct;
  return lookup.sinonimToNom.get(lower) ?? null;
}

// POST /api/jovent/import — upload xlsx and bulk-upsert militants
export async function POST(req: NextRequest) {
  const perm = await checkPermission("jovent.import", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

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

    // ── Load in-memory lookups (avoids N+1 queries per row) ───────────────────
    const [comarcaLookup, municipiLookup] = await Promise.all([
      loadComarcaLookup(),
      loadMunicipiLookup(),
    ]);

    // Load existing militants once for duplicate detection (nom+dataNaix)
    const existingMilitants = await prisma.militantJove.findMany({
      select: { id: true, nom: true, dataNaix: true, municipi: true, comarca: true, territori: true, estat: true },
    });
    const existingByKey = new Map<string, typeof existingMilitants[number]>();
    for (const m of existingMilitants) {
      existingByKey.set(`${m.nom.toLowerCase()}|${m.dataNaix.toISOString().slice(0, 10)}`, m);
    }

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

      // ── Comarca resolution (local lookup — no DB query per fila) ─────────────
      const comarcaRaw = String(getCol(row, mapping.comarca) ?? "").trim();
      let comarcaFinal = comarcaRaw;
      if (comarcaRaw) {
        const decComarca = decisionsComarca[comarcaRaw];
        if (decComarca) {
          comarcaFinal = decComarca;
        } else {
          const resolved = resolveComarcaLocal(comarcaRaw, comarcaLookup);
          if (resolved) {
            comarcaFinal = resolved;
          } else if (!unresolvedComarques.find(u => u.nomOriginal === comarcaRaw)) {
            unresolvedComarques.push({ nomOriginal: comarcaRaw, fila });
          }
        }
      }

      // ── Municipi resolution (local lookup — no DB query per fila) ────────────
      const municipiRaw = String(getCol(row, mapping.municipi) ?? "").trim();
      let municipiFinal = municipiRaw;
      if (municipiRaw) {
        const decMunicipi = decisionsMunicipi[municipiRaw];
        if (decMunicipi) {
          municipiFinal = decMunicipi;
        } else {
          const resolved = resolveMunicipiLocal(municipiRaw, comarcaFinal || null, municipiLookup);
          if (resolved) {
            municipiFinal = resolved;
          } else if (!unresolvedMunicipis.find(u => u.nomOriginal === municipiRaw)) {
            unresolvedMunicipis.push({ nomOriginal: municipiRaw, comarcaOriginal: comarcaFinal, fila });
          }
        }
      }

      // ── Duplicate detection (in-memory — no DB query per fila) ───────────────
      const key = `${nom.toLowerCase()}|${dataNaix.toISOString().slice(0, 10)}`;
      nomsMilitantsImport.add(key);

      const existing = existingByKey.get(key);
      if (existing) {
        duplicats.push({ fila, nom, motiu: `Ja existeix un militant amb el mateix nom i data de naixement (ID: ${existing.id})` });
        continue;
      }

      valid.push({ row, nomFinal: nom, dataNaix, comarcaFinal, municipiFinal, territori });
    }

    // ── Detect militants in DB not present in import (potencial baixes) ────────
    // Uses existingMilitants already loaded above — no extra DB query.
    let potencialBaixes: Array<{ id: string; nom: string; dataNaix: string; municipi: string; comarca: string; territori: string; estat: string }> = [];
    if (isDryRun || Object.keys(decisionsMissing).length > 0) {
      potencialBaixes = existingMilitants
        .filter((m) => {
          if (m.estat !== "ACTIU") return false;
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
    // Atles: INE del municipi (resolució segura; la resta es concilia a l'Atles)
    const ineDe = await resolutorIne().catch(() => () => null);
    for (const v of valid) {
      const dataAltaRaw = getCol(v.row, mapping.dataAlta);
      const dataAlta = dataAltaRaw ? parseDMY(dataAltaRaw) : new Date();

      await prisma.militantJove.create({
        data: {
          nom:       v.nomFinal,
          dataNaix:  v.dataNaix,
          municipi:  v.municipiFinal,
          comarca:   v.comarcaFinal,
          municipiIne: ineDe(v.municipiFinal, v.comarcaFinal),
          territori: v.territori as TerritoriJovent,
          dataAlta,
          estat:     "ACTIU",
          activitat: "ACTIU",
          potencial: "NO_VALORAT",
          etiquetes:     [],
          telefon:       mapping.telefon       ? (String(getCol(v.row, mapping.telefon)       ?? "").trim() || null) : null,
          emailContacte: mapping.emailContacte ? (String(getCol(v.row, mapping.emailContacte) ?? "").trim() || null) : null,
          creatPer:      session.user.id,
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
    invalidaAtles(); // els militants joves compten a l'Atles (estat, alertes)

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
export async function GET(_req: NextRequest) {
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
