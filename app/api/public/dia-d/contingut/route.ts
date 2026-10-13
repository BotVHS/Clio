/**
 * GET /api/public/dia-d/contingut — contingut estàtic per a ús sense connexió (checklists,
 * catàleg d'incidències, plantilles ca/es, guia legal i assistent «És vàlid?»). No conté
 * dades personals; cal igualment una sessió de camp o de Clio. Cacheable al client.
 */
import { NextRequest, NextResponse } from "next/server";
import { CHECKLISTS, SECCIONS_CHECKLIST } from "@/lib/diad-checklists";
import { CATALEG_INCIDENCIES, INCIDENCIES_RAPIDES, ACCIONS } from "@/lib/diad-incidencies";
import { PLANTILLES } from "@/lib/diad-plantilles";
import { AVIS_GUIA, DATA_REVISIO_GUIA, GUIA, PRINCIPIS } from "@/lib/diad-guia";
import { PREGUNTES_PAPERETES } from "@/lib/diad-paperetes";
import { requireActorDiaD } from "@/lib/diad-acces";
import type { ContingutResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const dades: ContingutResposta & { seccions: typeof SECCIONS_CHECKLIST; accions: typeof ACCIONS } = {
    versio: DATA_REVISIO_GUIA,
    checklists: CHECKLISTS,
    seccions: SECCIONS_CHECKLIST,
    incidencies: CATALEG_INCIDENCIES,
    incidenciesRapides: INCIDENCIES_RAPIDES,
    accions: ACCIONS,
    plantilles: PLANTILLES,
    guia: GUIA,
    principis: PRINCIPIS,
    preguntesPaperetes: PREGUNTES_PAPERETES,
    avisGuia: AVIS_GUIA,
  };
  return NextResponse.json(dades, { headers: { "Cache-Control": "private, max-age=3600", "Referrer-Policy": "no-referrer" } });
}
