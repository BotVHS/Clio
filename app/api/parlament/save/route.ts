import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { indexIntervencio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { TipusIntervencio, TipusSessio } from "@prisma/client";
import type { ParlamentIntervencio } from "@/app/api/parlament/search/route";

// ─── Mapping helpers ──────────────────────────────────────────────────────────

function actuacioToTipus(actuacio: string): TipusIntervencio {
  const a = actuacio.toLowerCase().trim();
  if (a.includes("pregunta")) return TipusIntervencio.PREGUNTA_GOVERN;
  if (a.includes("resposta")) return TipusIntervencio.RESPOSTA_GOVERN;
  if (a.includes("defensa") || a.includes("presentació")) return TipusIntervencio.DEFENSA_PROPOSICIO;
  if (a.includes("intervenció") || a.includes("intervencio")) return TipusIntervencio.POSICIONAMENT;
  if (a.includes("posició") || a.includes("posicio")) return TipusIntervencio.POSICIONAMENT;
  if (a.includes("esmena") || a.includes("esmenes")) return TipusIntervencio.POSICIONAMENT;
  if (a.includes("ordenació") || a.includes("ordenacio")) return TipusIntervencio.POSICIONAMENT;
  if (a.includes("lectura")) return TipusIntervencio.POSICIONAMENT;
  if (a.includes("compareixença") || a.includes("compareixenca")) return TipusIntervencio.COMPAREIXENCA_EXPOSICIO;
  if (a.includes("sessió informativa") || a.includes("sessio informativa")) return TipusIntervencio.SESSIO_INFORMATIVA;
  if (a.includes("proposta") || a.includes("resolució")) return TipusIntervencio.PROPOSTA_RESOLUCIO;
  if (a.includes("debat")) return TipusIntervencio.DEBAT_GENERAL;
  return TipusIntervencio.POSICIONAMENT;
}

function organToTipusSessio(organ: string): TipusSessio {
  const o = organ.toLowerCase();
  if (o.includes("ple") || o.includes("parlament")) return TipusSessio.PLE;
  return TipusSessio.COMISSIO;
}

/** "DD/MM/YYYY" → Date (UTC midnight) */
function parseDataReunio(data: string): Date | null {
  const m = data.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return new Date(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T00:00:00.000Z`);
}

/** Extract commission name from organ string.
 *  "Comissió de Salut" → "Comissió de Salut"
 *  "Ple del Parlament" → null
 */
function extractComissioName(organ: string): string | null {
  const o = organ.trim();
  if (/^(ple|junta)/i.test(o)) return null;
  return o || null;
}

// ─── Save result type ─────────────────────────────────────────────────────────

interface SaveResult {
  created: number;
  skipped: number;
  errors: Array<{ index: number; expedient: string; message: string }>;
}

/** Check if an intervention already exists (by politic + date + actuacio + description snippet) */
async function isDuplicate(item: ParlamentIntervencio, data: Date): Promise<boolean> {
  const existing = await prisma.intervencio.findFirst({
    where: {
      politic: item.intervinent,
      data: {
        gte: new Date(data.getTime()),
        lt: new Date(data.getTime() + 86_400_000),
      },
      OR: [
        { resum: item.descripcio || undefined },
        {
          tags: {
            has: item.expedient,
          },
        },
      ],
    },
    select: { id: true },
  });
  return existing !== null;
}

// ─── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN")
    return errorResponse("Accés denegat", "FORBIDDEN", 403);

  let body: { items: ParlamentIntervencio[] };
  try {
    body = await req.json();
  } catch {
    return errorResponse("JSON invàlid", "BAD_REQUEST", 400);
  }

  const { items } = body;
  if (!Array.isArray(items) || items.length === 0)
    return errorResponse("Cap element per desar", "BAD_REQUEST", 400);

  const result: SaveResult = { created: 0, skipped: 0, errors: [] };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      const data = parseDataReunio(item.data);
      if (!data) throw new Error(`Data invàlida: "${item.data}"`);

      // Skip if already saved
      if (await isDuplicate(item, data)) {
        result.skipped++;
        continue;
      }

      const tipusSessio = organToTipusSessio(item.organ);
      const tipusIntervencio = actuacioToTipus(item.actuacio);

      // Try to find matching Comissio
      const comissioName = extractComissioName(item.organ);
      let comissioId: string | undefined;
      if (comissioName) {
        const comissio = await prisma.comissio.findFirst({
          where: { nom: { contains: comissioName, mode: "insensitive" } },
        });
        if (comissio) comissioId = comissio.id;
      }

      // Try to find a matching Sessio (same date + type + commission)
      let sessioId: string | undefined;
      const sessioCandidates = await prisma.sessio.findMany({
        where: {
          data: {
            gte: new Date(data.getTime()),
            lt: new Date(data.getTime() + 86_400_000), // same day
          },
          tipusSessio,
          ...(comissioId ? { comissioId } : {}),
        },
        take: 1,
      });
      if (sessioCandidates.length > 0) sessioId = sessioCandidates[0].id;

      // Build page reference text
      const pageRef =
        item.dspcStartPage && item.dspcEndPage
          ? item.dspcStartPage === item.dspcEndPage
            ? `Pàgina ${item.dspcStartPage}`
            : `Pàgines ${item.dspcStartPage}-${item.dspcEndPage}`
          : null;

      const tags = [
        item.expedient,
        item.dspc ? `DSPC ${item.dspc}` : null,
        item.actuacio,
      ].filter(Boolean) as string[];

      const intervencio = await prisma.intervencio.create({
        data: {
          autorId: session.user.id,
          politic: item.intervinent,
          data,
          tipusIntervencio,
          tipusSessio,
          resum: item.descripcio || null,
          textComplet: null, // filled later via PDF extraction
          paginesPDF: item.pdfUrl
            ? `${item.pdfUrl}${pageRef ? ` (${pageRef})` : ""}`
            : pageRef,
          tags,
          sessioId: sessioId ?? null,
          comissioId: comissioId ?? null,
          temesPrincipals: [],
        },
        include: { comissio: true },
      });

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await indexIntervencio(intervencio as any);
      } catch (e) {
        logger.warn({ e }, "Meilisearch index failed (non-fatal)");
      }

      result.created++;
    } catch (err) {
      logger.error({ err, item }, `Error saving item ${i}`);
      result.errors.push({
        index: i,
        expedient: item.expedient,
        message: err instanceof Error ? err.message : "Error desconegut",
      });
    }
  }

  return NextResponse.json(result, { status: result.errors.length === 0 ? 201 : 207 });
}
