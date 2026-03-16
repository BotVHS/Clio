import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { parseCSV, detectFormat, ImportResult } from "@/lib/import-utils";
import { indexIntervencio } from "@/lib/meilisearch";

const TIPUS_INTERVENCIO_VALID = [
  "PREGUNTA_PRESIDENT",
  "RESPOSTA_PRESIDENT",
  "PREGUNTA_GOVERN",
  "RESPOSTA_GOVERN",
  "DEFENSA_PROPOSICIO",
  "DEFENSA_CRITICA",
  "POSICIONAMENT",
  "COMPAREIXENCA_EXPOSICIO",
  "DIPUTAT_PREGUNTA",
  "COMPAREIXENT_RESPOSTA",
  "SESSIO_INFORMATIVA",
  "PROPOSTA_RESOLUCIO",
  "SOL_LICITUD",
  "DEBAT_GENERAL",
] as const;

const VOTACIO_VALID = ["APROVAT", "REBUTJAT", "ABSTENCIO", "SENSE_VOTACIO", "NO_HI_EREM"] as const;
const TONALITAT_VALID = ["CRITICA", "PROPOSITIVA", "INFORMATIVA", "NEUTRAL"] as const;
const TIPUS_SESSIO_VALID = ["PLE", "COMISSIO"] as const;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("Accés no autoritzat", "FORBIDDEN", 403);
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) return errorResponse("Cap fitxer rebut", "BAD_REQUEST", 400);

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
          message: `tipusIntervencio no vàlid: "${row.tipusIntervencio}"`,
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
          result.errors.push({
            row: rowNum,
            message: `Comissió no trobada: "${comissioNom}"`,
          });
          continue;
        }
        comissioId = comissio.id;
      }

      // --- sessio (optional, look up by sessioId or by sessioData + comissio) ---
      let sessioId: string | null = null;
      if (row.sessioId?.trim()) {
        // Direct ID provided
        const sessio = await prisma.sessio.findUnique({ where: { id: row.sessioId.trim() }, select: { id: true } });
        if (!sessio) {
          result.errors.push({ row: rowNum, message: `Sessió no trobada amb id: "${row.sessioId}"` });
          continue;
        }
        sessioId = sessio.id;
      } else if (row.sessioData?.trim()) {
        // Look up by date (optionally filtered by comissio)
        const sessioDate = new Date(row.sessioData.trim());
        if (!isNaN(sessioDate.getTime())) {
          const nextDay = new Date(sessioDate);
          nextDay.setDate(nextDay.getDate() + 1);
          const sessio = await prisma.sessio.findFirst({
            where: {
              data: { gte: sessioDate, lt: nextDay },
              ...(comissioId ? { comissioId } : {}),
            },
            select: { id: true },
          });
          sessioId = sessio?.id ?? null;
        }
      }

      // --- optional enum fields ---
      const votacioRaw = (row.votacio ?? "").toUpperCase().trim();
      const votacio = VOTACIO_VALID.includes(votacioRaw as (typeof VOTACIO_VALID)[number])
        ? (votacioRaw as (typeof VOTACIO_VALID)[number])
        : null;

      const tonaليtatRaw = (row.tonalitat ?? "").toUpperCase().trim();
      const tonalitat = TONALITAT_VALID.includes(tonaليtatRaw as (typeof TONALITAT_VALID)[number])
        ? (tonaليtatRaw as (typeof TONALITAT_VALID)[number])
        : null;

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

      // --- ordre ---
      const ordreRaw = parseInt(row.ordre ?? "", 10);
      const ordre = isNaN(ordreRaw) ? null : ordreRaw;

      // --- valoracio ---
      const valoracioRaw = parseInt(row.valoracio ?? "", 10);
      const valoracio = isNaN(valoracioRaw) || valoracioRaw < 1 || valoracioRaw > 5 ? null : valoracioRaw;

      const created = await prisma.intervencio.create({
        data: {
          politic,
          grup: row.grup?.trim() || null,
          tramit: row.tramit?.trim() || null,
          tipusIntervencio: tipusIntervencio as (typeof TIPUS_INTERVENCIO_VALID)[number],
          tipusSessio,
          data: dataDate,
          sessioId,
          comissioId,
          autorId,
          resum: row.resum?.trim() || null,
          textComplet: row.textComplet?.trim() || null,
          textResum: row.textResum?.trim() || null,
          textPregunta: row.textPregunta?.trim() || null,
          textResposta: row.textResposta?.trim() || null,
          compareixent: row.compareixent?.trim() || null,
          entitat: row.entitat?.trim() || null,
          conseilerRespon: row.conseilerRespon?.trim() || null,
          notesPrivades: row.notesPrivades?.trim() || null,
          temesPrincipals,
          tags,
          ordre,
          votacio,
          tonalitat,
          valoracio,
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
        if (item.comissio) {
          await indexIntervencio(item as Parameters<typeof indexIntervencio>[0]);
        }
      }
    } catch {
      // Meilisearch unavailable — imports are still saved in DB
    }
  }

  return NextResponse.json(result, { status: result.created > 0 ? 201 : 400 });
}
