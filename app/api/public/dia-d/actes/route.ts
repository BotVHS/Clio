/**
 * POST /api/public/dia-d/actes — puja l'acta d'una mesa (multipart):
 *   clientId, mesaId, capturatAt?, tipusDocument?, sha256 (un per foto, calculat al dispositiu),
 *   valors? (JSON amb les xifres verificades per l'interventor), fotos (0..6).
 * Idempotent per (mesa, clientId): repetir l'enviament amb fotos noves les afegeix a la mateixa
 * acta (cas sense connexió: primer les xifres i després la foto). Les fotos es desen xifrades i
 * s'encua la lectura amb IA; la validació aritmètica de l'interventor es desa per al revisor.
 */
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { actaPujadaSchema } from "@/lib/diad-schemas";
import { candidaturesDeMesa, configMunicipis, json, metaReq } from "@/lib/diad";
import { autorAudit, mesaDeActor, requireActorDiaD } from "@/lib/diad-acces";
import { desaFotos, llegeixFotos } from "@/lib/diad-camp";
import { ErrorFitxer } from "@/lib/diad-fitxers";
import { analitzaActa, encuaLecturaActa } from "@/lib/diad-acta-ia";
import { validaAritmetica, type ValorsActa } from "@/lib/diad-core";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { ActaPujadaResposta, DiscrepanciesActa } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-acta:${a.personaId ?? a.userId}`, 20, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse("Formulari invàlid", "VALIDATION_ERROR", 400);
  }
  let valorsRaw: unknown = undefined;
  const vr = form.get("valors");
  if (typeof vr === "string" && vr.trim()) {
    try {
      valorsRaw = JSON.parse(vr);
    } catch {
      return errorResponse("`valors` no és JSON vàlid", "VALIDATION_ERROR", 400);
    }
  }
  const parsed = actaPujadaSchema.safeParse({
    clientId: form.get("clientId"),
    mesaId: form.get("mesaId"),
    capturatAt: form.get("capturatAt") || undefined,
    tipusDocument: form.get("tipusDocument") || undefined,
    sha256: form.getAll("sha256").filter((x) => typeof x === "string" && x),
    valors: valorsRaw,
  });
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const mesa = await mesaDeActor(a, d.mesaId);
  if (!mesa) return errorResponse("No tens accés a aquesta mesa", "FORBIDDEN", 403);
  let fotos;
  try {
    fotos = await llegeixFotos(form);
  } catch (err) {
    if (err instanceof ErrorFitxer) return errorResponse(err.message, "FITXER_INVALID", err.status);
    throw err;
  }
  if (!fotos.length && !d.valors) return errorResponse("Cal almenys una foto o les xifres de l'acta", "VALIDATION_ERROR", 400);
  const cands = candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: a.eleccioId } }), mesa.municipiIne);
  if (d.valors?.linies.some((l) => !cands.some((c) => c.id === l.candidaturaId))) return errorResponse("Hi ha candidatures que no corresponen a la mesa", "VALIDATION_ERROR", 400);

  let acta = await prisma.diaDActa.findUnique({ where: { mesaId_clientId: { mesaId: mesa.id, clientId: d.clientId } } });
  const duplicat = !!acta;
  if (!acta) {
    try {
      acta = await prisma.diaDActa.create({ data: { mesaId: mesa.id, personaId: a.personaId, estat: fotos.length ? "PENDENT_IA" : "PENDENT_REVISIO", clientId: d.clientId } });
    } catch (err) {
      acta = await prisma.diaDActa.findUnique({ where: { mesaId_clientId: { mesaId: mesa.id, clientId: d.clientId } } });
      if (!acta) throw err;
    }
  }
  // Fotos noves (en un reenviament, només si no s'havien rebut ja: es compara el hash original)
  let desats: ActaPujadaResposta["fitxers"] = [];
  if (fotos.length && acta.estat !== "VALIDADA") {
    const existents = new Set((await prisma.diaDFitxer.findMany({ where: { actaId: acta.id }, select: { sha256Original: true } })).map((f) => f.sha256Original));
    const { sha256: shaClient } = d;
    const crypto = await import("crypto");
    const noves = fotos.map((f, i) => ({ f, sha: shaClient?.[i], orig: crypto.createHash("sha256").update(f.buffer).digest("hex") })).filter((x) => !existents.has(x.orig));
    try {
      desats = await desaFotos(a.eleccioId, "actes", noves.map((x) => x.f), { actaId: acta.id }, { personaId: a.personaId, userId: a.personaId ? null : a.userId }, { capturatAt: d.capturatAt ? new Date(d.capturatAt) : null, tipusDocument: d.tipusDocument ?? "ESCRUTINI", sha256Client: noves.map((x) => x.sha) });
    } catch (err) {
      if (err instanceof ErrorFitxer) return errorResponse(err.message, "FITXER_INVALID", err.status);
      throw err;
    }
    if (desats.length && (d.tipusDocument ?? "ESCRUTINI") === "ESCRUTINI") {
      await prisma.diaDActa.update({ where: { id: acta.id }, data: { estat: "PENDENT_IA" } });
    }
  }

  // Xifres verificades per l'interventor: validació aritmètica en el moment (§5.2-5.3)
  let validacio = null;
  // Una acta ja validada per una persona no es pot alterar des del camp (ni les xifres ni les fotos)
  if (d.valors && acta.estat !== "VALIDADA") {
    const valors: ValorsActa = { ...d.valors, linies: d.valors.linies.map((l) => ({ candidaturaId: l.candidaturaId, vots: l.vots })) };
    const poblacio = configMunicipis(a.eleccio)[mesa.municipiIne]?.poblacio ?? resolAmbitMunicipi(mesa.municipiIne).poblacio;
    validacio = validaAritmetica(valors, { tipus: a.eleccio.tipus, candidatures: cands, electorsOficial: mesa.electors, poblacio });
    const actual = (await prisma.diaDActa.findUniqueOrThrow({ where: { id: acta.id } })).discrepancies as DiscrepanciesActa | null;
    const nou = { ...(actual ?? { validacio, comparacions: [] }), validacioInterventor: validacio, valorsInterventor: d.valors };
    await prisma.diaDActa.update({ where: { id: acta.id }, data: { discrepancies: nou as unknown as Prisma.InputJsonValue } });
    // Sense foto, el revisor treballa amb les xifres de l'interventor
    if (!fotos.length && !desats.length && acta.estat === "PENDENT_REVISIO") await analitzaActa(acta.id, valors, { validacioInterventor: validacio });
  }
  const final = await prisma.diaDActa.findUniqueOrThrow({ where: { id: acta.id } });
  if (final.estat === "PENDENT_IA") encuaLecturaActa(final.id);
  await audit({
    ...autorAudit(a),
    action: "DIAD_ACTA_UPLOAD",
    resource: "DiaDActa",
    resourceId: final.id,
    details: { eleccioId: a.eleccioId, mesaId: mesa.id, fotos: desats.length, ambXifres: !!d.valors, errorsValidacio: validacio?.errors.length ?? null, duplicat, hashos: desats.map((x) => x.sha256Original.slice(0, 16)).join(",") },
    ...metaReq(req),
  });
  // Només la comparació amb el recompte paral·lel de l'interventor (la del provisional és per a la coordinació)
  const comparacions = d.valors ? ((final.discrepancies as DiscrepanciesActa | null)?.comparacions ?? []).filter((c) => c.font === "INTERVENTOR") : [];
  return json<ActaPujadaResposta>({ actaId: final.id, estat: final.estat, fitxers: desats, duplicat, validacio, comparacions }, { status: duplicat ? 200 : 201 });
}
