import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, type AuditAction } from "@/lib/audit-logger";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import type { CrearRecursResponse } from "@/lib/altaveu/api";
import { encuarPreparacio, posicionsCua } from "@/lib/altaveu/cua";
import { respostaErrorFont } from "@/lib/altaveu/fonts";
import { crearRecursDePujada } from "@/lib/altaveu/fonts/pujada";
import { RECURS_INCLUDE, auditAltaveuParams, recursDetall } from "@/lib/altaveu/db";

export const dynamic = "force-dynamic";

type Params = { params: { uploadId: string } };

/** POST /api/altaveu/recursos/pujades/[uploadId]/completa — crea el recurs (o reutilitza el mateix fitxer) → 201 { recurs }. */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  try {
    const { recurs, reutilitzat } = await crearRecursDePujada(r.ctx, params.uploadId, (id) => encuarPreparacio(id, 0));
    if (!reutilitzat) {
      await audit(
        auditAltaveuParams(r.session, req, {
          action: "ALTAVEU_RECURS_CREATE" as AuditAction,
          resource: "VideoRecurs",
          resourceId: recurs.id,
          espaiId: recurs.espaiMunicipalId,
          details: { origen: recurs.origenTipus, nom: recurs.nom, mida: recurs.mida != null ? Number(recurs.mida) : null },
        }),
      );
    }
    const row = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id }, include: RECURS_INCLUDE });
    const body: CrearRecursResponse = { recurs: recursDetall(row, await posicionsCua()), ...(reutilitzat ? { reutilitzat: true } : {}) };
    return NextResponse.json(body, { status: reutilitzat ? 200 : 201 });
  } catch (err) {
    const resp = respostaErrorFont(err);
    if (resp) return resp;
    throw err;
  }
}
