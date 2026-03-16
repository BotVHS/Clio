import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { parseCSV, detectFormat, ImportResult } from "@/lib/import-utils";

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

  // Pre-load all comissions for efficient lookup
  const comissions = await prisma.comissio.findMany();
  const comissioMap = new Map(comissions.map((c) => [c.nom.toLowerCase(), c]));

  const result: ImportResult = { total: records.length, created: 0, errors: [] };

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const rowNum = i + 2; // 1-indexed, +1 for header row

    try {
      // --- tipusSessio (required) ---
      const tipusSessio = (row.tipusSessio ?? "").toUpperCase().trim();
      if (!TIPUS_SESSIO_VALID.includes(tipusSessio as (typeof TIPUS_SESSIO_VALID)[number])) {
        result.errors.push({
          row: rowNum,
          message: `tipusSessio no vàlid: "${row.tipusSessio}". Valors acceptats: PLE, COMISSIO`,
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
        result.errors.push({ row: rowNum, message: `Data no vàlida: "${dataStr}". Format esperat: AAAA-MM-DD` });
        continue;
      }

      // --- comissio (optional, must exist if provided) ---
      let comissioId: string | null = null;
      const comissioNom = (row.comissio ?? "").trim();
      if (comissioNom) {
        const comissio = comissioMap.get(comissioNom.toLowerCase());
        if (!comissio) {
          result.errors.push({
            row: rowNum,
            message: `Comissió no trobada: "${comissioNom}". Comprova que existeix al sistema.`,
          });
          continue;
        }
        comissioId = comissio.id;
      }

      await prisma.sessio.create({
        data: {
          tipusSessio: tipusSessio as "PLE" | "COMISSIO",
          tipusPle: row.tipusPle?.trim() || null,
          numero: row.numero?.trim() || null,
          data: dataDate,
          hora: row.hora?.trim() || null,
          descripcio: row.descripcio?.trim() || null,
          comissioId,
        },
      });

      result.created++;
    } catch (err) {
      result.errors.push({
        row: rowNum,
        message: err instanceof Error ? err.message : "Error desconegut creant la sessió",
      });
    }
  }

  return NextResponse.json(result, { status: result.created > 0 ? 201 : 400 });
}
