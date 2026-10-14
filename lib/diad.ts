/**
 * Dia D — accés a BD i conversió a DTO (NOMÉS servidor).
 *
 * RGPD (art. 9): DNI, telèfon i correu es desen xifrats (encryptField, AES-256-GCM) i
 * amb hash HMAC per deduplicar; els llistats només mostren màscares (minimitzaPersona).
 * Cap dada de votants ni del cens (A-funcional §7.4).
 */

import type { DiaDColegi, DiaDCandidatura, DiaDEleccio, DiaDMesa, DiaDPersona, DiaDRecompte, DiaDRecompteLinia, DiaDFontRecompte, Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { decryptField, encryptField } from "./database-encryption";
import { getClientIp, getUserAgent } from "./audit-logger";
import { errorResponse } from "./api-utils";
import { logger } from "./logger";
import { notify } from "./notificacions";
import {
  calendariEleccio,
  codiMesa,
  configAlertes,
  configEscalat,
  dataIso,
  horesAvancPerDefecte,
  mascaraDni,
  mascaraTelefon,
  momentDifusioResultats,
  normalitzaDocument,
  normalitzaTelefon,
  terminiInterventorsTancat,
  validaDniNie,
  type CoordinacioActiva,
  type Ubicacio,
} from "./diad-core";
import { hashDni, hashTelefon } from "./diad-acces-core";
import type {
  Candidatura,
  Colegi,
  ConfigMunicipis,
  EleccioDetall,
  EleccioResum,
  Mesa,
  PersonaMinima,
  Recompte,
} from "./diad-contracte";
import { resolAmbitMunicipi } from "./diad-territori";

// ═══════════════════════════════════════════════════════════════════════════
// Utilitats de rutes
// ═══════════════════════════════════════════════════════════════════════════

export const CAPCALERES_DIAD = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } as const;

/** Llegeix el cos JSON; null si no és JSON vàlid. */
export async function llegeixJson(req: Request): Promise<unknown | null> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function cosInvalid() {
  return errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
}

/** Noms femenins que fan servir les rutes del Dia D (concordança de «no trobada»). */
const FEMENINS = new Set(["Acta", "Assignació", "Candidatura", "Coordinació", "Elecció", "Incidència", "Mesa", "Persona", "Sol·licitud"]);

export function noTrobat(que = "Recurs") {
  return errorResponse(`${que} no ${FEMENINS.has(que) ? "trobada" : "trobat"}`, "NOT_FOUND", 404);
}

export function json<T>(dades: T, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json(dades, { status: init?.status ?? 200, headers: { ...CAPCALERES_DIAD, ...(init?.headers ?? {}) } });
}

/** Camps comuns d'auditoria (IP i UA) a partir de la petició. */
export function metaReq(req: NextRequest) {
  return { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
}

/** Error de clau única de Prisma (P2002). */
export function esUnic(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

export function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Eleccions
// ═══════════════════════════════════════════════════════════════════════════

export async function carregaEleccio(id: string): Promise<DiaDEleccio | null> {
  if (!id || id.length > 64) return null;
  return prisma.diaDEleccio.findUnique({ where: { id } });
}

export function eleccioResum(e: DiaDEleccio): EleccioResum {
  return {
    id: e.id,
    nom: e.nom,
    tipus: e.tipus,
    data: dataIso(e.data),
    estat: e.estat,
    ambitDescripcio: e.ambitDescripcio,
    horaObertura: e.horaObertura,
    horaTancament: e.horaTancament,
    createdAt: e.createdAt.toISOString(),
  };
}

export function horesAvanc(e: Pick<DiaDEleccio, "horesAvanc" | "tipus">): string[] {
  return e.horesAvanc?.length ? e.horesAvanc : horesAvancPerDefecte(e.tipus);
}

export function configMunicipis(e: Pick<DiaDEleccio, "configMunicipis">): ConfigMunicipis {
  const c = e.configMunicipis;
  return c && typeof c === "object" && !Array.isArray(c) ? (c as ConfigMunicipis) : {};
}

export function enDirecte(e: Pick<DiaDEleccio, "estat">): boolean {
  return e.estat === "ACTIVA" || e.estat === "ESCRUTINI";
}

export async function eleccioDetall(e: DiaDEleccio, now = new Date()): Promise<EleccioDetall> {
  const [candidatures, colegis, meses, persones, assignacions, coordinadors, accessosActius] = await Promise.all([
    prisma.diaDCandidatura.count({ where: { eleccioId: e.id } }),
    prisma.diaDColegi.count({ where: { eleccioId: e.id } }),
    prisma.diaDMesa.count({ where: { eleccioId: e.id } }),
    prisma.diaDPersona.count({ where: { eleccioId: e.id, actiu: true } }),
    prisma.diaDAssignacio.count({ where: { eleccioId: e.id } }),
    prisma.diaDCoordinacio.count({ where: { eleccioId: e.id, actiu: true } }),
    prisma.diaDAcces.count({ where: { eleccioId: e.id, revocatAt: null, caducaAt: { gt: now } } }),
  ]);
  return {
    ...eleccioResum(e),
    configEscalat: configEscalat(e.configEscalat),
    configAlertes: configAlertes(e.configAlertes),
    configMunicipis: configMunicipis(e),
    horesAvanc: horesAvanc(e),
    iaPermetExterna: e.iaPermetExterna,
    purgaDadesAt: iso(e.purgaDadesAt),
    dadesPurgadesAt: iso(e.dadesPurgadesAt),
    calendari: calendariEleccio(e.data, e.tipus),
    terminiInterventorsTancat: terminiInterventorsTancat(e.data, now),
    difusioResultatsDes: momentDifusioResultats(e).toISOString(),
    comptadors: { candidatures, colegis, meses, persones, assignacions, coordinadors, accessosActius },
  };
}

/** Data de purga per defecte: 90 dies després de l'elecció (configurable). */
export function purgaPerDefecte(data: Date | string): Date {
  const d = new Date(`${dataIso(data)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 90);
  return d;
}

// ═══════════════════════════════════════════════════════════════════════════
// Catàleg territorial
// ═══════════════════════════════════════════════════════════════════════════

export function candidaturaDTO(c: DiaDCandidatura): Candidatura {
  return { id: c.id, sigles: c.sigles, nom: c.nom, color: c.color, propia: c.propia, ambitIne: c.ambitIne, circumscripcio: c.circumscripcio, ordre: c.ordre, sinonims: c.sinonims };
}

export function colegiDTO(c: DiaDColegi & { _count?: { meses: number } }): Colegi {
  return {
    id: c.id,
    nom: c.nom,
    adreca: c.adreca,
    municipiIne: c.municipiIne,
    municipiNom: c.municipiNom,
    comarcaCodi: c.comarcaCodi,
    vegueriaCodi: c.vegueriaCodi,
    lat: c.lat,
    lng: c.lng,
    notes: c.notes,
    meses: c._count?.meses ?? 0,
  };
}

export function mesaDTO(m: DiaDMesa & { colegi?: { nom: string; municipiNom?: string | null } | null }): Mesa {
  return {
    id: m.id,
    codi: codiMesa(m),
    provincia: m.provincia,
    municipiIne: m.municipiIne,
    municipiNom: m.colegi?.municipiNom ?? resolAmbitMunicipi(m.municipiIne).nom,
    districte: m.districte,
    seccio: m.seccio,
    mesa: m.mesa,
    electors: m.electors,
    colegiId: m.colegiId,
    colegiNom: m.colegi?.nom ?? null,
    comarcaCodi: m.comarcaCodi,
    vegueriaCodi: m.vegueriaCodi,
    prioritaria: m.prioritaria,
    constituidaAt: iso(m.constituidaAt),
    tancadaAt: iso(m.tancadaAt),
  };
}

/** Candidatures aplicables a una mesa (municipals: les del seu municipi + les generals). */
export function candidaturesDeMesa<T extends { ambitIne: string; ordre: number }>(totes: readonly T[], municipiIne: string): T[] {
  return totes.filter((c) => c.ambitIne === "" || c.ambitIne === municipiIne).sort((a, b) => a.ordre - b.ordre);
}

export function ubicacioMesa(m: { id: string; colegiId: string | null; municipiIne: string; comarcaCodi: string | null; vegueriaCodi: string | null }): Ubicacio {
  return { mesaId: m.id, colegiId: m.colegiId, municipiIne: m.municipiIne, comarcaCodi: m.comarcaCodi, vegueriaCodi: m.vegueriaCodi };
}

/** Ubicació completa a partir d'una mesa, un col·legi o un municipi. */
export async function resolUbicacio(eleccioId: string, ref: { mesaId?: string | null; colegiId?: string | null; municipiIne?: string | null }): Promise<(Ubicacio & { municipiIne: string }) | null> {
  if (ref.mesaId) {
    const m = await prisma.diaDMesa.findFirst({ where: { id: ref.mesaId, eleccioId }, select: { id: true, colegiId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } });
    return m ? { ...ubicacioMesa(m), municipiIne: m.municipiIne } : null;
  }
  if (ref.colegiId) {
    const c = await prisma.diaDColegi.findFirst({ where: { id: ref.colegiId, eleccioId }, select: { id: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } });
    return c ? { colegiId: c.id, municipiIne: c.municipiIne, comarcaCodi: c.comarcaCodi, vegueriaCodi: c.vegueriaCodi } : null;
  }
  if (ref.municipiIne) {
    const a = resolAmbitMunicipi(ref.municipiIne);
    return { municipiIne: ref.municipiIne, comarcaCodi: a.comarcaCodi, vegueriaCodi: a.vegueriaCodi };
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Persones: xifratge i minimització
// ═══════════════════════════════════════════════════════════════════════════

export class DadaInvalida extends Error {}

/** Desxifra sense llançar (null si no es pot: clau absent o dada malmesa). */
export function desxifra(v: string | null | undefined, camp: string): string | null {
  if (!v) return null;
  try {
    return decryptField(v, camp);
  } catch (err) {
    logger.warn({ camp, err: String(err) }, "[diad] No s'ha pogut desxifrar un camp");
    return null;
  }
}

/**
 * Camps xifrats d'una persona a partir de DNI, telèfon i correu en clar.
 * `undefined` = no es toca; `null` = s'esborra. Llença DadaInvalida si el DNI no és vàlid.
 */
export function xifraDadesPersona(d: { dni?: string | null; telefon?: string | null; email?: string | null }): Partial<Pick<DiaDPersona, "dniXifrat" | "dniHash" | "dniFinal" | "telefonXifrat" | "telefonHash" | "emailXifrat">> {
  const out: Partial<Pick<DiaDPersona, "dniXifrat" | "dniHash" | "dniFinal" | "telefonXifrat" | "telefonHash" | "emailXifrat">> = {};
  if (d.dni !== undefined) {
    if (d.dni === null || d.dni.trim() === "") {
      Object.assign(out, { dniXifrat: null, dniHash: null, dniFinal: null });
    } else {
      const n = normalitzaDocument(d.dni);
      if (!validaDniNie(n)) throw new DadaInvalida("DNI/NIE invàlid (lletra de control incorrecta)");
      Object.assign(out, { dniXifrat: encryptField(n, "diad.dni"), dniHash: hashDni(n), dniFinal: n.slice(-4) });
    }
  }
  if (d.telefon !== undefined) {
    if (d.telefon === null || d.telefon.trim() === "") {
      Object.assign(out, { telefonXifrat: null, telefonHash: null });
    } else {
      const t = normalitzaTelefon(d.telefon);
      if (!t) throw new DadaInvalida("Telèfon invàlid");
      Object.assign(out, { telefonXifrat: encryptField(t, "diad.telefon"), telefonHash: hashTelefon(t) });
    }
  }
  if (d.email !== undefined) {
    out.emailXifrat = d.email ? encryptField(d.email.trim().toLowerCase(), "diad.email") : null;
  }
  return out;
}

/** Persona minimitzada per a llistats: només màscares (mai DNI ni telèfon en clar). */
export function minimitzaPersona(p: DiaDPersona & { _count?: { assignacions: number } }): PersonaMinima {
  return {
    id: p.id,
    nom: p.nom,
    rolPrincipal: p.rolPrincipal,
    dniMascara: mascaraDni(p.dniFinal),
    telefonMascara: mascaraTelefon(desxifra(p.telefonXifrat, "diad.telefon")),
    teEmail: !!p.emailXifrat,
    municipiIne: p.municipiIne,
    mesaPreferidaId: p.mesaPreferidaId,
    userId: p.userId,
    actiu: p.actiu,
    consentiment: !!p.consentimentAt,
    assignacions: p._count?.assignacions ?? 0,
    createdAt: p.createdAt.toISOString(),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Coordinació
// ═══════════════════════════════════════════════════════════════════════════

export async function coordinacionsActives(eleccioId: string): Promise<(CoordinacioActiva & { id: string })[]> {
  const rows = await prisma.diaDCoordinacio.findMany({
    where: { eleccioId, actiu: true, persona: { actiu: true } },
    select: { id: true, personaId: true, nivell: true, vegueriaCodi: true, comarcaCodi: true, municipiIne: true, colegiId: true, principal: true, actiu: true, tornInici: true, tornFi: true },
  });
  return rows;
}

/**
 * Avisa els coordinadors d'un nivell per a una ubicació: notificació a Clio (si la persona
 * té usuari) i, si cal, WhatsApp (best-effort). No llança mai.
 */
export async function avisaCoordinadors(
  eleccioId: string,
  u: Ubicacio,
  nivell: CoordinacioActiva["nivell"],
  missatge: { titol: string; cos?: string; url?: string; entitatId?: string },
  opts: { whatsapp?: boolean; excloure?: string[] } = {}
): Promise<{ notificats: number; whatsapps: number }> {
  try {
    const { coordinadorsDe, cadenaAmbits } = await import("./diad-core");
    const ambit = cadenaAmbits(u).find((a) => a.nivell === nivell);
    if (!ambit) return { notificats: 0, whatsapps: 0 };
    const coords = coordinadorsDe(ambit, await coordinacionsActives(eleccioId), new Date()).filter((c) => !opts.excloure?.includes(c.personaId));
    if (!coords.length) return { notificats: 0, whatsapps: 0 };
    const persones = await prisma.diaDPersona.findMany({ where: { id: { in: coords.map((c) => c.personaId) } }, select: { id: true, userId: true, telefonXifrat: true } });
    const notificats = await notify(
      persones.map((p) => p.userId),
      { tipus: "DIA_D", titol: missatge.titol, cos: missatge.cos ?? null, url: missatge.url ?? "/dia-d", entitatId: missatge.entitatId ?? null }
    );
    let whatsapps = 0;
    if (opts.whatsapp) {
      const { sendWhatsAppMessage } = await import("./whatsapp");
      for (const p of persones) {
        const tel = desxifra(p.telefonXifrat, "diad.telefon");
        if (!tel) continue;
        try {
          await sendWhatsAppMessage(`${tel}@s.whatsapp.net`, `*Dia D* · ${missatge.titol}${missatge.cos ? `\n${missatge.cos}` : ""}`);
          whatsapps++;
        } catch {
          /* WhatsApp no connectat: n'hi ha prou amb la notificació */
        }
      }
    }
    return { notificats, whatsapps };
  } catch (err) {
    logger.warn({ err: String(err) }, "[diad] Error avisant coordinadors");
    return { notificats: 0, whatsapps: 0 };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Recomptes
// ═══════════════════════════════════════════════════════════════════════════

export function recompteDTO(r: DiaDRecompte & { linies: (DiaDRecompteLinia & { candidatura?: { sigles: string } | null })[] }): Recompte {
  return {
    id: r.id,
    font: r.font,
    electors: r.electors,
    votants: r.votants,
    nuls: r.nuls,
    blanc: r.blanc,
    valids: r.valids,
    certificacions: r.certificacions,
    linies: r.linies.map((l) => ({ candidaturaId: l.candidaturaId, sigles: l.candidatura?.sigles ?? "", vots: l.vots })),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export interface ValorsRecompte {
  electors?: number | null;
  certificacions?: number | null;
  votants: number;
  nuls: number;
  blanc: number;
  valids?: number | null;
  linies: { candidaturaId: string; vots: number }[];
}

/** Desa (upsert) el recompte d'una mesa i font, substituint les línies. Retorna el recompte anterior (per a l'auditoria). */
export async function desaRecompte(
  mesaId: string,
  font: DiaDFontRecompte,
  v: ValorsRecompte,
  autor: { personaId?: string | null; userId?: string | null },
  actaId?: string | null,
  tx?: Prisma.TransactionClient
) {
  // Sempre dins d'una transacció: dos enviaments simultanis del mateix recompte (cua sense
  // connexió que es buida alhora que un reintent) intercalaven deleteMany/createMany i fallaven
  // amb P2002 a (recompteId, candidaturaId). L'upsert bloqueja la fila del recompte fins al final.
  if (!tx) return prisma.$transaction((t) => desaRecompteTx(mesaId, font, v, autor, actaId, t), { timeout: 20_000 });
  return desaRecompteTx(mesaId, font, v, autor, actaId, tx);
}

async function desaRecompteTx(mesaId: string, font: DiaDFontRecompte, v: ValorsRecompte, autor: { personaId?: string | null; userId?: string | null }, actaId: string | null | undefined, tx: Prisma.TransactionClient) {
  const anterior = await tx.diaDRecompte.findUnique({ where: { mesaId_font: { mesaId, font } }, include: { linies: true } });
  const dades = {
    electors: v.electors ?? null,
    certificacions: v.certificacions ?? null,
    votants: v.votants,
    nuls: v.nuls,
    blanc: v.blanc,
    valids: v.valids ?? null,
    actaId: actaId ?? anterior?.actaId ?? null,
    registratPerPersonaId: autor.personaId ?? null,
    registratPerUserId: autor.userId ?? null,
  };
  const r = await tx.diaDRecompte.upsert({ where: { mesaId_font: { mesaId, font } }, create: { mesaId, font, ...dades }, update: dades });
  await tx.diaDRecompteLinia.deleteMany({ where: { recompteId: r.id } });
  const vistes = new Set<string>();
  const linies = v.linies.filter((l) => !vistes.has(l.candidaturaId) && vistes.add(l.candidaturaId));
  if (linies.length) await tx.diaDRecompteLinia.createMany({ data: linies.map((l) => ({ recompteId: r.id, candidaturaId: l.candidaturaId, vots: l.vots })) });
  const desat = await tx.diaDRecompte.findUniqueOrThrow({ where: { id: r.id }, include: { linies: { include: { candidatura: { select: { sigles: true } } } } } });
  return { recompte: desat, anterior };
}

/** Resum numèric d'un recompte per a l'auditoria (sense dades personals). */
export function resumRecompte(r: { votants: number; nuls: number; blanc: number; electors?: number | null; linies: { candidaturaId: string; vots: number }[] } | null) {
  if (!r) return null;
  return { V: r.votants, N: r.nuls, B: r.blanc, E: r.electors ?? null, vots: Object.fromEntries(r.linies.map((l) => [l.candidaturaId, l.vots])) };
}
