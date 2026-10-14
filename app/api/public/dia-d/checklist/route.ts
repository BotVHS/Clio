/**
 * PUT /api/public/dia-d/checklist — desa respostes de la checklist d'una mesa (en lot,
 * idempotent: una resposta per persona i ítem) i, opcionalment, una fita de la mesa
 * (constituïda / votació tancada). Retorna el progrés per fase i les incidències suggerides
 * per als ítems marcats «NO».
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checklistSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, mesaDeActor, requireActorDiaD } from "@/lib/diad-acces";
import { checklistPerEleccio, itemChecklist, ORDRE_FASES } from "@/lib/diad-checklists";
import { tipusIncidencia } from "@/lib/diad-incidencies";
import { progresFase } from "@/lib/diad-core";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { ChecklistResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!a.personaId) return errorResponse("Cal una fitxa d'interventor", "SENSE_PERSONA", 403);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = checklistSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const mesa = await mesaDeActor(a, d.mesaId);
  if (!mesa) return errorResponse("No tens accés a aquesta mesa", "FORBIDDEN", 403);
  const desconeguts = d.respostes.filter((x) => !itemChecklist(x.itemId)).map((x) => x.itemId);
  if (desconeguts.length) return errorResponse(`Ítems desconeguts: ${desconeguts.join(", ")}`, "VALIDATION_ERROR", 400);
  const personaId = a.personaId;
  // Cua sense connexió: una resposta antiga que arriba tard no trepitja una de més nova
  const previes = new Map((await prisma.diaDChecklistResposta.findMany({ where: { mesaId: mesa.id, personaId, itemId: { in: d.respostes.map((x) => x.itemId) } }, select: { itemId: true, respostaAt: true } })).map((p) => [p.itemId, p.respostaAt]));
  const aDesar = d.respostes.filter((x) => {
    const prev = previes.get(x.itemId);
    return !prev || !x.respostaAt || new Date(x.respostaAt).getTime() >= prev.getTime();
  });
  await prisma.$transaction(
    aDesar.map((x) => {
      const item = itemChecklist(x.itemId)!;
      const dades = { fase: item.fase, valor: x.valor, nota: x.nota ?? null, respostaAt: x.respostaAt ? new Date(x.respostaAt) : new Date(), clientId: x.clientId ?? null };
      return prisma.diaDChecklistResposta.upsert({ where: { mesaId_personaId_itemId: { mesaId: mesa.id, personaId, itemId: x.itemId } }, create: { mesaId: mesa.id, personaId, itemId: x.itemId, ...dades }, update: dades });
    })
  );
  if (d.fita) {
    const at = new Date(d.fita.at);
    await prisma.diaDMesa.update({ where: { id: mesa.id }, data: d.fita.tipus === "CONSTITUIDA" ? { constituidaAt: mesa.constituidaAt ?? at } : { tancadaAt: mesa.tancadaAt ?? at } });
  }
  const totes = await prisma.diaDChecklistResposta.findMany({ where: { mesaId: mesa.id, personaId } });
  const respostes = new Map(totes.map((t) => [t.itemId, t.valor as "SI" | "NO" | "NA"]));
  const items = checklistPerEleccio(a.eleccio.tipus, { poblacio: resolAmbitMunicipi(mesa.municipiIne).poblacio });
  const progres = Object.fromEntries(ORDRE_FASES.map((f) => [f, progresFase(items.filter((i) => i.fase === f), respostes)]));
  const suggeriments = d.respostes
    .filter((x) => x.valor === "NO")
    .map((x) => itemChecklist(x.itemId)!)
    .filter((i) => i.incidencia)
    .map((i) => ({ itemId: i.id, incidencia: i.incidencia!, titol: tipusIncidencia(i.incidencia!)?.titol ?? i.incidencia! }));
  await audit({
    ...autorAudit(a),
    action: "DIAD_CHECKLIST_UPDATE",
    resource: "DiaDMesa",
    resourceId: mesa.id,
    details: { eleccioId: a.eleccioId, personaId, respostes: d.respostes.length, no: d.respostes.filter((x) => x.valor === "NO").length, fita: d.fita?.tipus ?? null },
    ...metaReq(req),
  });
  return json<ChecklistResposta>({ desades: d.respostes.length, progres, suggeriments });
}
