/**
 * PATCH /api/public/dia-d/coord/[entitat]/[id] — accions de triatge sobre una incidència o
 * sol·licitud (entitat = incidencia | sollicitud). Cos: unió discriminada per `accio`:
 * prendre · assignar · estat · prioritat · gravetat · escalar · retornar · marques · convertir.
 * `versio` (updatedAt llegit) activa la concurrència optimista: 409 CONFLICTE si ha canviat.
 */
import { NextRequest, NextResponse } from "next/server";
import type { DiaDIncidencia, DiaDSollicitud } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { notify } from "@/lib/notificacions";
import { accioCuaSchema } from "@/lib/diad-schemas";
import { CAPCALERES_DIAD, coordinacionsActives, cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement, creaIncidencia, escalaElement, ubicacioElement } from "@/lib/diad-triatge";
import { calculaEscalaAt, configEscalat, dinsAmbit, estatObert, potActuar, prioritatPerDefecte, transicioTriatge, type AccioTriatge } from "@/lib/diad-core";
import type { AccioCuaResposta, KindElement } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { entitat: string; id: string } };

const MOTIUS: Record<string, string> = { DECISIO_SUPERIOR: "Necessito decisió superior", JURIDIC: "Requereix assessor jurídic", FORA_AMBIT: "Fora del meu àmbit", ALTRES: "Altres" };

export async function PATCH(req: NextRequest, { params }: Params) {
  const kind: KindElement | null = params.entitat === "incidencia" ? "INCIDENCIA" : params.entitat === "sollicitud" ? "SOLLICITUD" : null;
  if (!kind) return noTrobat("Element");
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = accioCuaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const el = await carregaElement(a, kind, params.id);
  if (!el) return noTrobat("Element");
  const raw: DiaDIncidencia | DiaDSollicitud | null = kind === "INCIDENCIA" ? await prisma.diaDIncidencia.findUnique({ where: { id: el.id } }) : await prisma.diaDSollicitud.findUnique({ where: { id: el.id } });
  if (!raw) return noTrobat("Element");
  if (d.versio && d.versio !== raw.updatedAt.toISOString()) {
    return NextResponse.json({ error: "Aquest element ha canviat. Torna-ho a provar amb la versió actual.", code: "CONFLICTE", element: el }, { status: 409, headers: CAPCALERES_DIAD });
  }
  const triatge = { ...ubicacioElement(raw), id: raw.id, kind, estat: raw.estat, nivellActual: raw.nivellActual, prioritat: raw.prioritat, creadaPerPersonaId: raw.creadaPerPersonaId, assignadaAId: raw.assignadaAId };
  const accioPermis: AccioTriatge = d.accio === "gravetat" ? "estat" : d.accio === "marques" ? "marques" : d.accio;
  if (!potActuar(a, triatge, accioPermis)) return errorResponse("No pots fer aquesta acció en aquest element (fora del teu àmbit o nivell)", "FORBIDDEN", 403);
  const ara = new Date();
  const cfg = configEscalat(a.eleccio.configEscalat);
  // Concurrència optimista ATÒMICA: l'UPDATE només s'aplica si l'element no ha canviat des que
  // s'ha llegit (dos coordinadors que «prenen» alhora: el segon rep 409 en lloc de trepitjar-lo)
  const conflicte = () => NextResponse.json({ error: "Aquest element ha canviat. Torna-ho a provar amb la versió actual.", code: "CONFLICTE", element: el }, { status: 409, headers: CAPCALERES_DIAD });
  const update = async (data: Record<string, unknown>): Promise<boolean> => {
    const where = { id: raw.id, updatedAt: raw.updatedAt };
    const r = kind === "INCIDENCIA" ? await prisma.diaDIncidencia.updateMany({ where, data }) : await prisma.diaDSollicitud.updateMany({ where, data });
    return r.count === 1;
  };
  const nota = async (text: string, intern: boolean) =>
    prisma.diaDMissatgeFil.create({ data: { ...(kind === "INCIDENCIA" ? { incidenciaId: raw.id } : { sollicitudId: raw.id }), autorPersonaId: a.personaId, autorUserId: a.personaId ? null : a.userId, autorNom: a.nomAutor, text, intern } });
  let incidenciaCreadaId: string | undefined;
  const detalls: Record<string, unknown> = { eleccioId: a.eleccioId, accio: d.accio, kind };

  switch (d.accio) {
    case "prendre": {
      if (!estatObert(raw.estat)) return errorResponse("L'element ja està tancat", "TANCAT", 409);
      if (!(await update({ assignadaAId: a.clauAssignacio, estat: raw.estat === "OBERTA" ? "PRESA" : raw.estat, presaAt: raw.presaAt ?? ara, escalaAt: null }))) return conflicte();
      break;
    }
    case "assignar": {
      if (!estatObert(raw.estat)) return errorResponse("L'element ja està tancat", "TANCAT", 409);
      const desti = await prisma.diaDPersona.findFirst({ where: { id: d.personaId, eleccioId: a.eleccioId, actiu: true }, select: { id: true, userId: true, nom: true } });
      if (!desti) return errorResponse("Persona no trobada", "NOT_FOUND", 404);
      const coords = (await coordinacionsActives(a.eleccioId)).filter((c) => c.personaId === desti.id);
      const u = ubicacioElement(raw);
      if (!coords.some((c) => dinsAmbit(c, u)) && !a.warroomEdit) return errorResponse("Aquesta persona no coordina l'àmbit de l'element", "FORA_AMBIT", 409);
      if (!(await update({ assignadaAId: desti.id, estat: raw.estat === "OBERTA" ? "PRESA" : raw.estat, presaAt: raw.presaAt ?? ara, escalaAt: null }))) return conflicte();
      await nota(`Assignada a ${desti.nom}`, true);
      if (desti.userId) await notify([desti.userId], { tipus: "DIA_D", titol: `T'han assignat: ${el.titol}`, url: "/interventor/coord", entitatId: raw.id, actorId: a.userId });
      detalls.assignadaA = desti.id;
      break;
    }
    case "estat": {
      const t = transicioTriatge(raw.estat, d.estat, d.nota);
      if (!t.ok) return errorResponse(t.error, "TRANSICIO_INVALIDA", 409);
      const tanca = !estatObert(t.estat);
      const reobre = estatObert(t.estat) && !estatObert(raw.estat);
      // Tornar a OBERTA un element pres l'allibera: torna a la safata sense assignar i es reprèn
      // l'escalada automàtica (abans quedava amb escalaAt = null i no s'escalava mai més)
      const allibera = t.estat === "OBERTA" && (raw.estat === "PRESA" || raw.estat === "EN_CURS");
      // Passar-la a PRESA o EN_CURS equival a «prendre»: s'assigna a qui actua si no té ningú i
      // s'atura l'escalada (abans PRESA deixava escalaAt i el cron la treia de les mans)
      const pren = (t.estat === "PRESA" || t.estat === "EN_CURS") && t.estat !== raw.estat;
      const ok = await update({
        estat: t.estat,
        ...(tanca ? { resoltaAt: ara, escalaAt: null } : {}),
        ...(reobre ? { resoltaAt: null, escalaAt: calculaEscalaAt(raw.prioritat, cfg, ara) } : {}),
        ...(allibera ? { assignadaAId: null, presaAt: null, escalaAt: calculaEscalaAt(raw.prioritat, cfg, ara) } : {}),
        ...(pren ? { escalaAt: null, ...(!raw.assignadaAId ? { assignadaAId: a.clauAssignacio, presaAt: raw.presaAt ?? ara } : {}) } : {}),
        ...(kind === "INCIDENCIA" && d.nota && tanca ? { resolucio: d.nota } : {}),
        ...(!raw.primeraRespostaAt && t.estat !== "OBERTA" ? { primeraRespostaAt: ara } : {}),
      });
      if (!ok) return conflicte();
      if (d.nota) await nota(tanca ? `${t.estat === "RESOLTA" ? "Resolta" : "No es pot atendre"}: ${d.nota}` : d.nota, false);
      detalls.de = raw.estat;
      detalls.a = t.estat;
      break;
    }
    case "prioritat": {
      if (!(await update({ prioritat: d.prioritat, ...(estatObert(raw.estat) && !raw.assignadaAId ? { escalaAt: calculaEscalaAt(d.prioritat, cfg, ara) } : {}) }))) return conflicte();
      detalls.prioritat = d.prioritat;
      break;
    }
    case "gravetat": {
      if (kind !== "INCIDENCIA") return errorResponse("Només les incidències tenen gravetat", "VALIDATION_ERROR", 400);
      const prioritat = prioritatPerDefecte({ kind: "INCIDENCIA", gravetat: d.gravetat });
      if (!(await update({ gravetat: d.gravetat, prioritat, ...(estatObert(raw.estat) && !raw.assignadaAId ? { escalaAt: calculaEscalaAt(prioritat, cfg, ara) } : {}) }))) return conflicte();
      detalls.gravetat = d.gravetat;
      break;
    }
    case "marques": {
      if (kind !== "INCIDENCIA") return errorResponse("Només les incidències tenen aquestes marques", "VALIDATION_ERROR", 400);
      const { protestaFormulada, consignadaActa, reclamacioJE } = d;
      if (!(await update({ ...(protestaFormulada !== undefined ? { protestaFormulada } : {}), ...(consignadaActa !== undefined ? { consignadaActa } : {}), ...(reclamacioJE !== undefined ? { reclamacioJE } : {}) }))) return conflicte();
      break;
    }
    case "escalar":
    case "retornar": {
      if (!estatObert(raw.estat)) return errorResponse("L'element ja està tancat", "TANCAT", 409);
      const res = await escalaElement(a.eleccio, kind, raw, d.accio === "escalar" ? "MANUAL" : "RETORN", { personaId: a.personaId, userId: a.personaId ? null : a.userId }, ara);
      if (!res.escalat) return errorResponse(res.motiu, "NO_ESCALAT", 409);
      await nota(d.accio === "escalar" ? `Escalada a ${res.a.toLowerCase()} — ${MOTIUS[d.motiu]}${d.nota ? `: ${d.nota}` : ""}` : `Retornada a ${res.a.toLowerCase()}${d.nota ? `: ${d.nota}` : ""}`, true);
      detalls.de = res.de;
      detalls.a = res.a;
      if (d.accio === "escalar") detalls.motiu = d.motiu;
      break;
    }
    case "convertir": {
      if (kind !== "SOLLICITUD") return errorResponse("Només es poden convertir sol·licituds", "VALIDATION_ERROR", 400);
      const sol = raw as DiaDSollicitud;
      if (sol.incidenciaId) return errorResponse("Ja s'ha convertit en incidència", "JA_CONVERTIDA", 409);
      const { incidencia } = await creaIncidencia(a.eleccio, {
        clientId: `conv-${sol.id}`,
        codi: d.codi,
        ubicacio: { ...ubicacioElement(sol), municipiIne: sol.municipiIne },
        descripcio: sol.descripcio ?? "",
        creadaPerPersonaId: sol.creadaPerPersonaId,
        creadaPerUserId: sol.creadaPerUserId,
      });
      incidenciaCreadaId = incidencia.id;
      if (!(await update({ incidenciaId: incidencia.id, estat: "RESOLTA", resoltaAt: ara, escalaAt: null, ...(!sol.primeraRespostaAt ? { primeraRespostaAt: ara } : {}) }))) return conflicte();
      await nota("Convertida en incidència", false);
      detalls.incidenciaId = incidencia.id;
      break;
    }
  }
  await audit({ ...autorAudit(a), action: "DIAD_TRIATGE", resource: kind === "INCIDENCIA" ? "DiaDIncidencia" : "DiaDSollicitud", resourceId: raw.id, details: detalls, ...metaReq(req) });
  const element = await carregaElement(a, kind, raw.id);
  if (!element) return json<AccioCuaResposta>({ element: el, ...(incidenciaCreadaId ? { incidenciaCreadaId } : {}) });
  return json<AccioCuaResposta>({ element, ...(incidenciaCreadaId ? { incidenciaCreadaId } : {}) });
}
