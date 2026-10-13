/**
 * Dia D — instantània del war room i cobertura per àmbit (NOMÉS servidor).
 * La lògica (cobertura, alertes, anomalies, SLA) és pura a lib/diad-core.ts; aquí només es
 * carreguen les dades i s'hi apliquen.
 */

import type { DiaDEleccio, DiaDFontRecompte } from "@prisma/client";
import { prisma } from "./prisma";
import {
  agregaCobertura,
  alertesWarRoom,
  codiMesa,
  configAlertes,
  configEscalat,
  comparaRecomptes,
  estatCoberturaMeses,
  estatSla,
  type MesaCobertura,
  type ResultatMesaAnomalia,
} from "./diad-core";
import { eleccioResum, enDirecte, horesAvanc } from "./diad";
import { etiquetaAmbit } from "./diad-territori";
import { DIAD_ETIQUETES, type AgregatCobertura, type AlertaWarRoom, type FeedElement, type KpisWarRoom, type WarRoomResposta } from "./diad-contracte";

/** Ordre de preferència de les fonts pròpies per a una mesa. */
export const FONTS_PROPIES: DiaDFontRecompte[] = ["ACTA_VALIDADA", "ACTA_IA", "INTERVENTOR"];

export type RecompteAmbLinies = { mesaId: string; font: DiaDFontRecompte; electors: number | null; votants: number; nuls: number; blanc: number; valids: number | null; linies: { candidaturaId: string; vots: number }[] };

/** Millor recompte propi per mesa (acta validada > lectura IA > paral·lel) i recomptes oficials. */
export function indexaRecomptes(rs: RecompteAmbLinies[]) {
  const propi = new Map<string, RecompteAmbLinies>();
  const provisional = new Map<string, RecompteAmbLinies>();
  const oficial = new Map<string, RecompteAmbLinies>();
  for (const r of rs) {
    if (r.font === "PROVISIONAL") provisional.set(r.mesaId, r);
    else if (r.font === "OFICIAL") oficial.set(r.mesaId, r);
    else {
      const ja = propi.get(r.mesaId);
      if (!ja || FONTS_PROPIES.indexOf(r.font) < FONTS_PROPIES.indexOf(ja.font)) propi.set(r.mesaId, r);
    }
  }
  return { propi, provisional, oficial };
}

function aComparable(r: RecompteAmbLinies) {
  return { votants: r.votants, nuls: r.nuls, blanc: r.blanc, vots: Object.fromEntries(r.linies.map((l) => [l.candidaturaId, l.vots])) };
}

function agregats(meses: MesaCobertura[], cob: ReturnType<typeof estatCoberturaMeses>, nivell: "VEGUERIA" | "COMARCA" | "MUNICIPI" | "COLEGI", colegis?: Map<string, string>): AgregatCobertura[] {
  return agregaCobertura(meses, cob, nivell).map((a) => ({
    ...a,
    etiqueta: a.ref === "—" ? "Sense assignar" : etiquetaAmbit({ nivell, vegueriaCodi: a.ref, comarcaCodi: a.ref, municipiIne: a.ref }, colegis?.get(a.ref)),
  }));
}

export async function construeixWarRoom(e: DiaDEleccio, des: Date | null, now = new Date()): Promise<WarRoomResposta> {
  const eleccioId = e.id;
  const [meses, assignacions, incsOberts, solsOberts, actes, recomptes, participacio, acks, candidatures] = await Promise.all([
    prisma.diaDMesa.findMany({ where: { eleccioId }, select: { id: true, colegiId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true, electors: true, prioritaria: true, districte: true, seccio: true, mesa: true } }),
    prisma.diaDAssignacio.findMany({ where: { eleccioId, rol: { not: "COORDINADOR" } }, select: { id: true, personaId: true, rol: true, mesaId: true, colegiId: true, torn: true } }),
    prisma.diaDIncidencia.findMany({ where: { eleccioId, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] } }, select: { id: true, colegiId: true, mesaId: true, gravetat: true, prioritat: true, createdAt: true, primeraRespostaAt: true, presaAt: true, estat: true, assignadaAId: true, nivellActual: true, escalats: true } }),
    prisma.diaDSollicitud.findMany({ where: { eleccioId, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] } }, select: { id: true, mesaId: true, prioritat: true, createdAt: true, primeraRespostaAt: true, presaAt: true, estat: true, assignadaAId: true, nivellActual: true, escalats: true } }),
    prisma.diaDActa.findMany({ where: { mesa: { eleccioId } }, select: { id: true, mesaId: true, estat: true, discrepancies: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.diaDRecompte.findMany({ where: { mesa: { eleccioId } }, select: { mesaId: true, font: true, electors: true, votants: true, nuls: true, blanc: true, valids: true, linies: { select: { candidaturaId: true, vots: true } } } }),
    prisma.diaDParticipacio.findMany({ where: { mesa: { eleccioId } }, select: { mesaId: true, hora: true, votants: true } }),
    prisma.diaDAlertaAck.findMany({ where: { eleccioId } }),
    prisma.diaDCandidatura.findMany({ where: { eleccioId }, select: { id: true, propia: true } }),
  ]);
  const checkins = assignacions.length ? await prisma.diaDCheckin.findMany({ where: { assignacioId: { in: assignacions.map((a) => a.id) } }, select: { assignacioId: true, tipus: true, at: true } }) : [];
  const mesesC = meses.map((m) => ({ ...m, codi: codiMesa(m) }));
  const cob = estatCoberturaMeses(mesesC, assignacions, checkins);
  const cfg = configEscalat(e.configEscalat);

  // Darrera acta per mesa
  const actaMesa = new Map<string, (typeof actes)[number]>();
  for (const a of actes) if (!actaMesa.has(a.mesaId)) actaMesa.set(a.mesaId, a);
  const comptaActes = (estats: string[]) => Array.from(actaMesa.values()).filter((a) => estats.includes(a.estat)).length;

  // Participació a la darrera hora de control amb dades
  const hores = horesAvanc(e);
  let partKpi: KpisWarRoom["participacio"] = null;
  const perMesaPart = new Map<string, { hora: string; votants: number }[]>();
  for (const p of participacio) perMesaPart.set(p.mesaId, [...(perMesaPart.get(p.mesaId) ?? []), { hora: p.hora, votants: p.votants }]);
  for (const h of [...hores].reverse()) {
    const punts = participacio.filter((p) => p.hora === h);
    if (punts.length) {
      const electorsDe = new Map(meses.map((m) => [m.id, m.electors ?? 0]));
      const votants = punts.reduce((a, p) => a + p.votants, 0);
      const electors = punts.reduce((a, p) => a + (electorsDe.get(p.mesaId) ?? 0), 0);
      partKpi = { hora: h, votants, electors, percentatge: electors ? Math.round((votants / electors) * 1000) / 10 : 0 };
      break;
    }
  }

  const oberts = [...incsOberts, ...solsOberts];
  const estats = Array.from(cob.values());
  const kpis: KpisWarRoom = {
    meses: meses.length,
    ambInterventor: estats.filter((c) => c.estat !== "SENSE_INTERVENTOR").length,
    cobertes: estats.filter((c) => c.estat === "COBERTA").length,
    senseInterventor: estats.filter((c) => c.estat === "SENSE_INTERVENTOR").length,
    prioritariesSenseInterventor: meses.filter((m) => m.prioritaria && cob.get(m.id)?.estat === "SENSE_INTERVENTOR").length,
    incidenciesObertes: incsOberts.length,
    incidenciesCritiques: incsOberts.filter((i) => i.gravetat === "CRITICA").length,
    sollicitudsObertes: solsOberts.length,
    senseAssignar: oberts.filter((x) => !x.assignadaAId).length,
    vencudes: oberts.filter((x) => estatSla(x, cfg, now).vencut).length,
    actesRebudes: actaMesa.size,
    actesValidades: comptaActes(["VALIDADA"]),
    actesDiscrepants: comptaActes(["AMB_DISCREPANCIES"]),
    actesEnCuaIa: comptaActes(["PENDENT_IA", "PROCESSANT_IA"]),
    participacio: partKpi,
  };

  // Alertes
  const { propi, provisional } = indexaRecomptes(recomptes as RecompteAmbLinies[]);
  const discrepanciesProvisional: { mesaId: string; candidaturaId: string; diferencia: number }[] = [];
  for (const [mesaId, p] of Array.from(provisional.entries())) {
    const o = propi.get(mesaId);
    if (!o) continue;
    for (const d of comparaRecomptes(aComparable(o), aComparable(p)).diferencies) if (d.candidaturaId) discrepanciesProvisional.push({ mesaId, candidaturaId: d.candidaturaId, diferencia: d.diferencia });
  }
  const propia = candidatures.find((c) => c.propia)?.id;
  const resultatsMesa: ResultatMesaAnomalia[] = Array.from(propi.values()).map((r) => {
    const m = meses.find((x) => x.id === r.mesaId);
    const vots = r.linies.map((l) => l.vots);
    return {
      mesaId: r.mesaId,
      colegiId: m?.colegiId,
      municipiIne: m?.municipiIne ?? "",
      electors: r.electors ?? m?.electors ?? null,
      votants: r.votants,
      nuls: r.nuls,
      blanc: r.blanc,
      votsPropia: propia ? r.linies.find((l) => l.candidaturaId === propia)?.vots ?? 0 : 0,
      votsGuanyador: vots.length ? Math.max(...vots) : 0,
      horari: perMesaPart.get(r.mesaId),
      discrepancia: actaMesa.get(r.mesaId)?.estat === "AMB_DISCREPANCIES",
    };
  });
  const incPerColegi = new Map<string, number>();
  for (const i of incsOberts) if (i.colegiId) incPerColegi.set(i.colegiId, (incPerColegi.get(i.colegiId) ?? 0) + 1);
  const brut = alertesWarRoom({
    eleccio: e,
    config: configAlertes(e.configAlertes),
    now,
    meses: mesesC,
    cobertura: cob,
    mesesAmbActa: new Set(actaMesa.keys()),
    actesDiscrepants: Array.from(actaMesa.values())
      .filter((a) => a.estat === "AMB_DISCREPANCIES")
      .map((a) => {
        const d = a.discrepancies as { validacio?: { errors?: { id: string }[] }; comparacions?: { problemes: { id: string }[] }[] } | null;
        return { mesaId: a.mesaId, actaId: a.id, motius: [...(d?.validacio?.errors ?? []).map((x) => x.id), ...(d?.comparacions ?? []).flatMap((c) => c.problemes.map((p) => p.id))] };
      }),
    discrepanciesProvisional,
    participacio: perMesaPart,
    incidenciesPerColegi: incPerColegi,
    resultatsMesa,
    escalatsNacional: [
      ...incsOberts.filter((x) => x.nivellActual === "NACIONAL" && x.escalats > 0 && !x.assignadaAId).map((x) => ({ id: x.id, kind: "INCIDENCIA" as const, mesaId: x.mesaId })),
      ...solsOberts.filter((x) => x.nivellActual === "NACIONAL" && x.escalats > 0 && !x.assignadaAId).map((x) => ({ id: x.id, kind: "SOLLICITUD" as const, mesaId: x.mesaId })),
    ],
  });
  const ackDe = new Map(acks.map((a) => [a.clau, a]));
  const alertes: AlertaWarRoom[] = brut.map((a) => {
    const k = ackDe.get(a.clau);
    return { ...a, ack: k ? { at: k.at.toISOString(), perUserId: k.ackPerUserId, nota: k.nota } : null };
  });

  // Feed
  const filtreFeed = des ? { updatedAt: { gt: des } } : {};
  const [incsFeed, solsFeed] = await Promise.all([
    prisma.diaDIncidencia.findMany({ where: { eleccioId, ...filtreFeed }, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, titol: true, gravetat: true, prioritat: true, estat: true, nivellActual: true, mesaId: true, municipiIne: true, updatedAt: true, createdAt: true } }),
    prisma.diaDSollicitud.findMany({ where: { eleccioId, ...filtreFeed }, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, tipus: true, prioritat: true, estat: true, nivellActual: true, mesaId: true, municipiIne: true, updatedAt: true, createdAt: true } }),
  ]);
  const codiDe = new Map(mesesC.map((m) => [m.id, m.codi]));
  const feed: FeedElement[] = [
    ...incsFeed.map((x) => ({ kind: "INCIDENCIA" as const, id: x.id, titol: x.titol, gravetat: x.gravetat, prioritat: x.prioritat, estat: x.estat, nivellActual: x.nivellActual, mesaCodi: x.mesaId ? codiDe.get(x.mesaId) ?? null : null, municipiIne: x.municipiIne, updatedAt: x.updatedAt.toISOString(), createdAt: x.createdAt.toISOString() })),
    ...solsFeed.map((x) => ({ kind: "SOLLICITUD" as const, id: x.id, titol: DIAD_ETIQUETES.tipusSollicitud[x.tipus], gravetat: null, prioritat: x.prioritat, estat: x.estat, nivellActual: x.nivellActual, mesaCodi: x.mesaId ? codiDe.get(x.mesaId) ?? null : null, municipiIne: x.municipiIne, updatedAt: x.updatedAt.toISOString(), createdAt: x.createdAt.toISOString() })),
  ]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 50);

  return {
    generatAt: now.toISOString(),
    eleccio: eleccioResum(e),
    enDirecte: enDirecte(e),
    kpis,
    coberturaPerVegueria: agregats(mesesC, cob, "VEGUERIA"),
    coberturaPerComarca: agregats(mesesC, cob, "COMARCA"),
    coberturaPerMunicipi: agregats(mesesC, cob, "MUNICIPI"),
    feed,
    alertes,
    alertesCritiquesSenseAck: alertes.filter((a) => a.gravetat === "CRITICA" && !a.ack).length,
  };
}
