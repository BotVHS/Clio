import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, type AuditAction } from "@/lib/audit-logger";
import { requireRecurs } from "@/lib/altaveu/acces";
import { abortar, encuarPreparacio, posicionsCua } from "@/lib/altaveu/cua";
import { demanaAmpliacio } from "@/lib/altaveu/fonts";
import { configRecursos } from "@/lib/altaveu/fonts/comu";
import { RECURS_INCLUDE, auditAltaveuParams, recursDetall } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

type Params = { params: { id: string } };

const temps = z.number().finite().min(0).max(24 * 3600);
const schema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("reintentar") }),
  z.object({ accio: z.literal("cancellar") }),
  z.object({ accio: z.literal("ampliar"), inici: temps, fi: temps }),
  z.object({ accio: z.literal("restaurar") }),
  z.object({ accio: z.literal("transcriure") }),
  z.object({ accio: z.literal("derivar"), operacio: z.literal("estabilitza"), params: z.record(z.string(), z.number()).optional() }),
]);

const ACTIUS = ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"];
const AMB_INTERVAL = ["PLE_MUNICIPAL", "PLE_PARLAMENT", "YOUTUBE"];

/** POST /api/altaveu/recursos/[id]/accions — reintentar · cancellar · ampliar { inici, fi } · restaurar. */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await requireRecurs(params.id, "EDIT");
  if (!g.ok) return g.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Acció no vàlida", "VALIDATION_ERROR", 400);
  const a = parsed.data;
  if (a.accio === "transcriure" || a.accio === "derivar") return errorResponse("Encara no disponible", "NOT_IMPLEMENTED", 501);
  const recurs = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: params.id } });

  if (a.accio === "reintentar") {
    if (recurs.estat !== "ERROR" && recurs.estat !== "CANCELLAT") return errorResponse("Aquest mitjà no ha fallat", "CONFLICT", 409);
    const r = await prisma.videoRecurs.update({ where: { id: recurs.id }, data: { estat: "PENDENT", progres: 0, fase: "A la cua", error: null, intents: { increment: 1 } } });
    await encuarPreparacio(r.id, r.intents);
  } else if (a.accio === "cancellar") {
    if (!ACTIUS.includes(recurs.estat)) return errorResponse("Aquest mitjà no s'està preparant", "CONFLICT", 409);
    // Una ampliació cancel·lada conserva els fitxers anteriors
    const tornaLlest = recurs.estat === "AMPLIANT" && !!recurs.fontPath;
    await prisma.videoRecurs.updateMany({
      where: { id: recurs.id, estat: { in: ACTIUS } },
      data: tornaLlest ? { estat: "LLEST", progres: 100, fase: null } : { estat: "CANCELLAT", fase: null },
    });
    abortar(recurs.id);
  } else if (a.accio === "ampliar") {
    if (!AMB_INTERVAL.includes(recurs.origenTipus) || recurs.origenInici == null || recurs.origenFi == null) return errorResponse("Aquest mitjà no es pot ampliar", "CONFLICT", 409);
    if (a.fi - a.inici < 0.5) return errorResponse("L'interval no és vàlid", "INVALID_INTERVAL", 422);
    if (recurs.estat !== "LLEST" && recurs.estat !== "PENDENT") return errorResponse("Espera que acabi la preparació", "CONFLICT", 409);
    const cfg = configRecursos();
    const durOrigen = (recurs.origenMeta as { duradaOrigen?: number | null } | null)?.duradaOrigen ?? null;
    const inici = Math.max(0, Math.min(a.inici, recurs.origenInici));
    const fi = Math.max(a.fi, recurs.origenFi);
    const fiLimitat = durOrigen ? Math.min(durOrigen, fi) : fi;
    if (fiLimitat - inici > cfg.maxTros) return errorResponse(`El tros no pot superar ${Math.round(cfg.maxTros / 60)} minuts`, "TOO_LONG", 422);
    await demanaAmpliacio(recurs, { inici, fi: fiLimitat }, encuarPreparacio);
  } else if (a.accio === "restaurar") {
    if (recurs.estat !== "ARXIVAT") return errorResponse("Aquest mitjà no està arxivat", "CONFLICT", 409);
    const r = await prisma.videoRecurs.update({ where: { id: recurs.id }, data: { estat: "PENDENT", progres: 0, fase: "A la cua", error: null, intents: { increment: 1 } } });
    await encuarPreparacio(r.id, r.intents);
  }

  await audit(
    auditAltaveuParams(g.session, req, {
      action: "ALTAVEU_RECURS_ACCIO" as AuditAction,
      resource: "VideoRecurs",
      resourceId: recurs.id,
      espaiId: recurs.espaiMunicipalId,
      details: { accio: a.accio, ...(a.accio === "ampliar" ? { inici: a.inici, fi: a.fi } : {}) },
    }),
  );
  const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id }, include: RECURS_INCLUDE });
  return NextResponse.json({ recurs: recursDetall(row, await posicionsCua()) });
}
