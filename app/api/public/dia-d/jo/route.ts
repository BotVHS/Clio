/**
 * GET /api/public/dia-d/jo — tot el que necessita l'app de camp (i que desa per a ús sense
 * connexió): persona, elecció, les meves meses (amb candidatures, checklist, participació,
 * recompte i actes), contactes de coordinació, avisos i comptadors. Galeta o sessió de Clio.
 * Mai inclou dades d'altres interventors (només nom i telèfon dels coordinadors).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { candidaturaDTO, candidaturesDeMesa, coordinacionsActives, desxifra, eleccioResum, enDirecte, horesAvanc, json, mesaDTO, recompteDTO, ubicacioMesa } from "@/lib/diad";
import { requireActorDiaD } from "@/lib/diad-acces";
import { avisosPersona } from "@/lib/diad-missatges";
import { cadenaAmbits, coordinadorsDe, dataLocal, dataIso, elegibilitatInterventor, codiMesa, type Ubicacio } from "@/lib/diad-core";
import { etiquetaAmbit, resolAmbitMunicipi } from "@/lib/diad-territori";
import type { CoordinadorContacte, JoResposta, MesaCamp } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const e = a.eleccio;
  const now = new Date();
  const assignacions = a.assignacions.filter((x) => x.rol !== "COORDINADOR");
  const mesaIds = assignacions.map((x) => x.mesaId).filter((x): x is string => !!x);
  const colegiIds = Array.from(new Set(assignacions.map((x) => x.colegiId).filter((x): x is string => !!x)));
  const [meses, colegis, candidatures, coords, checkins] = await Promise.all([
    mesaIds.length ? prisma.diaDMesa.findMany({ where: { id: { in: mesaIds } }, include: { colegi: { select: { nom: true, municipiNom: true } } } }) : [],
    colegiIds.length ? prisma.diaDColegi.findMany({ where: { id: { in: colegiIds } } }) : [],
    prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id }, orderBy: { ordre: "asc" } }),
    coordinacionsActives(e.id),
    assignacions.length ? prisma.diaDCheckin.findMany({ where: { assignacioId: { in: assignacions.map((x) => x.id) } }, orderBy: { at: "desc" } }) : [],
  ]);
  const persona = a.personaId ? await prisma.diaDPersona.findUnique({ where: { id: a.personaId }, select: { municipiIne: true } }) : null;
  const personesCoord = new Map(
    (await prisma.diaDPersona.findMany({ where: { id: { in: coords.map((c) => c.personaId) } }, select: { id: true, nom: true, telefonXifrat: true } })).map((p) => [p.id, p])
  );
  const contactes = (u: Ubicacio): CoordinadorContacte[] => {
    const out: CoordinadorContacte[] = [];
    for (const amb of cadenaAmbits(u)) {
      const cs = coordinadorsDe(amb, coords, now).filter((c) => c.personaId !== a.personaId);
      for (const c of cs.slice(0, 2)) {
        const p = personesCoord.get(c.personaId);
        if (p) out.push({ nom: p.nom, nivell: amb.nivell, etiqueta: etiquetaAmbit(amb, colegis.find((x) => x.id === amb.colegiId)?.nom ?? null), telefon: desxifra(p.telefonXifrat, "diad.telefon") });
      }
      if (out.length >= 3) break;
    }
    return out;
  };

  const mesesCamp: MesaCamp[] = [];
  for (const as of assignacions) {
    const mesa = as.mesaId ? meses.find((m) => m.id === as.mesaId) ?? null : null;
    const colegiId = mesa?.colegiId ?? as.colegiId;
    const colegi = colegiId ? colegis.find((c) => c.id === colegiId) ?? (await prisma.diaDColegi.findUnique({ where: { id: colegiId } })) : null;
    const municipiIne = mesa?.municipiIne ?? colegi?.municipiIne ?? as.municipiIne ?? null;
    let mesesAccessibles: MesaCamp["mesesAccessibles"] = [];
    if (!mesa && (colegiId || as.municipiIne)) {
      const ms = await prisma.diaDMesa.findMany({
        where: { eleccioId: e.id, ...(colegiId ? { colegiId } : { municipiIne: as.municipiIne! }) },
        take: 300,
        orderBy: [{ districte: "asc" }, { seccio: "asc" }, { mesa: "asc" }],
        select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true, _count: { select: { assignacions: { where: { rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT"] } } } } } },
      });
      mesesAccessibles = ms.map((m) => ({ id: m.id, codi: codiMesa(m), teInterventor: m._count.assignacions > 0 }));
    }
    const [checklist, participacio, recompte, actes] = mesa
      ? await Promise.all([
          a.personaId ? prisma.diaDChecklistResposta.findMany({ where: { mesaId: mesa.id, personaId: a.personaId } }) : [],
          prisma.diaDParticipacio.findMany({ where: { mesaId: mesa.id }, orderBy: { hora: "asc" } }),
          prisma.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId: mesa.id, font: "INTERVENTOR" } }, include: { linies: { include: { candidatura: { select: { sigles: true } } } } } }),
          prisma.diaDActa.findMany({ where: { mesaId: mesa.id }, orderBy: { createdAt: "desc" }, select: { id: true, estat: true, createdAt: true } }),
        ])
      : [[], [], null, []];
    const darrer = checkins.find((c) => c.assignacioId === as.id);
    const ubic: Ubicacio = mesa ? ubicacioMesa(mesa) : { colegiId, municipiIne, comarcaCodi: colegi?.comarcaCodi ?? (municipiIne ? resolAmbitMunicipi(municipiIne).comarcaCodi : null), vegueriaCodi: colegi?.vegueriaCodi ?? (municipiIne ? resolAmbitMunicipi(municipiIne).vegueriaCodi : null) };
    mesesCamp.push({
      assignacioId: as.id,
      rol: as.rol,
      torn: as.torn,
      estatAcreditacio: as.estatAcreditacio,
      mesa: mesa ? mesaDTO(mesa) : null,
      colegi: colegi ? { id: colegi.id, nom: colegi.nom, adreca: colegi.adreca, lat: colegi.lat, lng: colegi.lng } : null,
      mesesAccessibles,
      candidatures: municipiIne ? candidaturesDeMesa(candidatures, municipiIne).map(candidaturaDTO) : candidatures.map(candidaturaDTO),
      darrerCheckin: darrer ? { tipus: darrer.tipus, at: darrer.at.toISOString() } : null,
      checklist: Object.fromEntries(checklist.map((c) => [c.itemId, { valor: c.valor as "SI" | "NO" | "NA", nota: c.nota, at: c.respostaAt.toISOString() }])),
      participacio: participacio.map((p) => ({ hora: p.hora, votants: p.votants })),
      recompte: recompte ? recompteDTO(recompte) : null,
      actes: actes.map((x) => ({ id: x.id, estat: x.estat, createdAt: x.createdAt.toISOString() })),
      elegibilitat: mesa && (as.rol === "INTERVENTOR" || as.rol === "INTERVENTOR_SUPLENT") ? elegibilitatInterventor(e.tipus, persona?.municipiIne, mesa.municipiIne) : null,
      coordinadors: contactes(ubic),
    });
  }

  // Comptadors dels meus elements
  let elements = { incidenciesObertes: 0, sollicitudsObertes: 0, respostesNoLlegides: 0 };
  if (a.personaId) {
    const oberts = { creadaPerPersonaId: a.personaId, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] as ("OBERTA" | "PRESA" | "EN_CURS")[] } };
    const [incs, sols] = await Promise.all([
      prisma.diaDIncidencia.findMany({ where: oberts, select: { id: true, missatges: { where: { intern: false }, orderBy: { createdAt: "desc" }, take: 1, select: { autorPersonaId: true } } } }),
      prisma.diaDSollicitud.findMany({ where: oberts, select: { id: true, missatges: { where: { intern: false }, orderBy: { createdAt: "desc" }, take: 1, select: { autorPersonaId: true } } } }),
    ]);
    elements = {
      incidenciesObertes: incs.length,
      sollicitudsObertes: sols.length,
      respostesNoLlegides: [...incs, ...sols].filter((x) => x.missatges[0] && x.missatges[0].autorPersonaId !== a.personaId).length,
    };
  }
  const colegisAmbits = new Map((await prisma.diaDColegi.findMany({ where: { id: { in: a.ambits.map((x) => x.colegiId).filter((x): x is string => !!x) } }, select: { id: true, nom: true } })).map((c) => [c.id, c.nom]));
  const dies = Math.round((Date.parse(`${dataIso(e.data)}T00:00:00Z`) - Date.parse(`${dataLocal(now)}T00:00:00Z`)) / 86_400_000);
  return json<JoResposta>({
    serverTime: now.toISOString(),
    persona: a.persona ? { id: a.persona.id, nom: a.persona.nom, rolPrincipal: a.persona.rolPrincipal, consentiment: !!a.persona.consentimentAt } : null,
    usuariClio: !a.persona,
    eleccio: { ...eleccioResum(e), horesAvanc: horesAvanc(e), diesFins: dies, enDirecte: enDirecte(e) },
    meses: mesesCamp,
    esCoordinador: a.ambits.length > 0,
    ambits: a.ambits.map((x) => ({ ...x, etiqueta: etiquetaAmbit(x, x.colegiId ? colegisAmbits.get(x.colegiId) : null) })),
    avisos: a.personaId ? await avisosPersona(e.id, a.personaId) : [],
    elements,
    permisos: { warroom: a.warroom, warroomEdit: a.warroomEdit },
  });
}
