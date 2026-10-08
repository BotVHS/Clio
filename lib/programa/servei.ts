/**
 * Programa electoral — capa de servei única.
 *
 * Totes les mutacions (web, MCP i IA) passen per aquí perquè els bloquejos,
 * les transicions d'estat, la traçabilitat (ProgramaActivitat) i l'auditoria
 * (AuditLog, sanititzat) visquin en un sol lloc. Les rutes API i les eines MCP
 * només fan: autenticar → construir Actor → cridar una funció d'aquest fitxer.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { audit, type AuditAction } from "../audit-logger";
import { municipiAuditDetails } from "../municipi-audit";
import { logger } from "../logger";
import {
  EIXOS_PER_DEFECTE,
  PUNT_ESTATS,
  PUNT_TRANSICIONS,
  PUNT_ESTAT_LABEL,
  AMBITS_MUNICIPALS,
  etiquetaTransicio,
  transicioRequereixComentari,
  codiPunt,
  type ElementEstatT,
  type PrioritatT,
  type ProgramaEstatT,
  type PuntEstatT,
  type OrigenT,
  type VincleTipusT,
} from "./constants";
import {
  TIPUS_CATALEG,
  TIPUS_ELEMENT,
  validaDades,
  importMesura,
  type TipusElementT,
} from "./tipus";
import { calculaCompletesa, textDesactualitzat } from "./completesa";
import {
  ProgramaError,
  exigeix,
  exigeixModul,
  resolAcces,
  potCrearPrograma,
  programaDelPunt,
  programaDeElement,
  permisosClio,
  type Actor,
  type AccesPrograma,
} from "./acces";
import { municipiLevelAtLeast } from "../municipi-permissions";
import { esConflicteUnic, rolPermisos } from "../municipi-db";
import type {
  ActivitatDTO,
  Capacitats,
  ComentariDTO,
  DadesMunicipi,
  EixDTO,
  ElementDTO,
  MembreDTO,
  Paginat,
  ProgramaConfiguracio,
  ProgramaDetall,
  ProgramaResum,
  PuntDetall,
  PuntResum,
  TaulerDTO,
  TransicioDTO,
  VersioDTO,
} from "./types";

export { ProgramaError, type Actor } from "./acces";

// ─── Límits ──────────────────────────────────────────────────────────────────

export const LIMITS = {
  titol: 300,
  contingut: 20_000,
  dadesBytes: 16_000,
  textDefinitiu: 60_000,
  fitxa: 20_000,
  lot: 50,
  comentari: 5_000,
};

// ─── Utilitats internes ──────────────────────────────────────────────────────

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

function retalla(s: string | null | undefined, max: number): string | null {
  if (s == null) return null;
  const t = String(s);
  return t.length > max ? t.slice(0, max) : t;
}

function textObligatori(s: unknown, camp: string, max: number, min = 1): string {
  const t = typeof s === "string" ? s.trim() : "";
  if (t.length < min) throw new ProgramaError(`El camp '${camp}' és obligatori`, "BAD_INPUT");
  if (t.length > max) throw new ProgramaError(`El camp '${camp}' supera el màxim de ${max} caràcters`, "BAD_INPUT");
  return t;
}

function textOpcional(s: unknown, camp: string, max: number): string | null | undefined {
  if (s === undefined) return undefined;
  if (s === null) return null;
  if (typeof s !== "string") throw new ProgramaError(`El camp '${camp}' ha de ser text`, "BAD_INPUT");
  const t = s.trim();
  if (t.length > max) throw new ProgramaError(`El camp '${camp}' supera el màxim de ${max} caràcters`, "BAD_INPUT");
  return t.length ? t : null;
}

function dataOpcional(s: unknown, camp: string): Date | null | undefined {
  if (s === undefined) return undefined;
  if (s === null || s === "") return null;
  const d = new Date(String(s));
  if (isNaN(d.getTime())) throw new ProgramaError(`Data no vàlida a '${camp}'`, "BAD_INPUT");
  return d;
}

function enumOpcional<T extends string>(s: unknown, valors: readonly T[], camp: string): T | undefined {
  if (s === undefined || s === null || s === "") return undefined;
  if (!valors.includes(s as T)) throw new ProgramaError(`Valor no vàlid per a '${camp}': ${String(s)}`, "BAD_INPUT");
  return s as T;
}

const PRIORITATS_V = ["ALTA", "MITJANA", "BAIXA"] as const;
const ELEMENT_ESTATS_V = ["PENDENT", "EN_CURS", "ACCEPTAT", "DESCARTAT"] as const;

async function auditPrograma(
  actor: Actor,
  action: AuditAction,
  resource: string,
  resourceId: string | null,
  details: Record<string, unknown> = {},
  severity: "INFO" | "WARN" = "INFO"
): Promise<void> {
  await audit({
    userId: actor.userId,
    userEmail: actor.email,
    action,
    resource,
    resourceId,
    details: municipiAuditDetails(actor.espai, { via: actor.via, ...(actor.clientNom ? { client: actor.clientNom } : {}), ...details }),
    espaiId: actor.espai.id,
    ipAddress: actor.ipAddress ?? null,
    userAgent: actor.userAgent ?? null,
    outcome: "SUCCESS",
    severity,
  }).catch(() => null);
}

type Tx = Prisma.TransactionClient;

async function registraActivitat(
  db: Tx | typeof prisma,
  actor: Actor,
  a: { programaId: string; puntId?: string | null; elementId?: string | null; accio: string; detalls?: Record<string, unknown> }
): Promise<void> {
  await db.programaActivitat.create({
    data: {
      programaId: a.programaId,
      puntId: a.puntId ?? null,
      elementId: a.elementId ?? null,
      accio: a.accio,
      detalls: (a.detalls ?? undefined) as Prisma.InputJsonValue | undefined,
      via: actor.via,
      usuariId: actor.userId,
      usuariNom: actor.nom,
      clientNom: actor.clientNom ?? null,
    },
  });
}

function origenDetall(actor: Actor, extra?: string): string | null {
  if (actor.via === "MCP") return `MCP${actor.clientNom ? ` · ${actor.clientNom}` : ""}`;
  if (actor.via === "IA") return `Assistent IA${extra ? ` · ${extra}` : ""}`;
  return null;
}

// ─── Completesa (desnormalitzada) ────────────────────────────────────────────

export async function recalculaCompletesa(puntId: string): Promise<number> {
  const punt = await prisma.programaPunt.findUnique({
    where: { id: puntId },
    select: {
      id: true, programaId: true, diagnosi: true, problema: true, missatgeClau: true, textDefinitiu: true, textDefinitiuAt: true, completesa: true,
      elements: { select: { tipus: true, estat: true, dades: true, updatedAt: true } },
    },
  });
  if (!punt) return 0;
  const actesRelacionades = await prisma.programaElement.count({
    where: { programaId: punt.programaId, tipus: "ACTA", puntIds: { has: puntId }, estat: { not: "DESCARTAT" } },
  });
  const { completesa } = calculaCompletesa({ ...punt, elements: punt.elements as never, actesRelacionades });
  if (completesa !== punt.completesa) {
    await prisma.programaPunt.update({ where: { id: puntId }, data: { completesa } });
  }
  return completesa;
}

function recalculaEnSegonPla(puntIds: (string | null | undefined)[]): void {
  for (const id of Array.from(new Set(puntIds.filter(Boolean) as string[]))) {
    recalculaCompletesa(id).catch((e) => logger.warn({ err: String(e), puntId: id }, "[programa] Error recalculant completesa"));
  }
}

// ─── Codis de punt ───────────────────────────────────────────────────────────

/** Calcula el codi visible de tots els punts d'un programa (ordre eix → ordre punt). */
async function mapaCodis(programaId: string): Promise<Map<string, string>> {
  const [eixos, punts] = await Promise.all([
    prisma.programaEix.findMany({ where: { programaId }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: { id: true } }),
    prisma.programaPunt.findMany({ where: { programaId }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: { id: true, codi: true, eixId: true } }),
  ]);
  const idxEix = new Map(eixos.map((e, i) => [e.id, i]));
  const comptador = new Map<string, number>();
  const out = new Map<string, string>();
  for (const p of punts) {
    const k = p.eixId ?? "__sense";
    const n = comptador.get(k) ?? 0;
    comptador.set(k, n + 1);
    out.set(p.id, codiPunt(p, p.eixId ? idxEix.get(p.eixId) ?? null : null, n));
  }
  return out;
}

// ─── Programes ───────────────────────────────────────────────────────────────

const PROGRAMA_SELECT = {
  id: true, titol: true, lema: true, eleccioAny: true, dataEleccions: true, estat: true,
  capLlistaNom: true, updatedAt: true,
  espai: { select: { slug: true, nom: true } },
} satisfies Prisma.ProgramaElectoralSelect;

type ProgramaRow = Prisma.ProgramaElectoralGetPayload<{ select: typeof PROGRAMA_SELECT }>;

function buitPerEstat(): Record<PuntEstatT, number> {
  return Object.fromEntries(PUNT_ESTATS.map((e) => [e, 0])) as Record<PuntEstatT, number>;
}

async function estadistiquesPunts(programaIds: string[]): Promise<Map<string, { total: number; perEstat: Record<PuntEstatT, number>; mitjana: number }>> {
  const out = new Map<string, { total: number; perEstat: Record<PuntEstatT, number>; mitjana: number }>();
  if (!programaIds.length) return out;
  const grups = await prisma.programaPunt.groupBy({
    by: ["programaId", "estat"],
    where: { programaId: { in: programaIds } },
    _count: { _all: true },
    _avg: { completesa: true },
  });
  for (const g of grups) {
    const cur = out.get(g.programaId) ?? { total: 0, perEstat: buitPerEstat(), mitjana: 0 };
    const n = g._count._all;
    // mitjana ponderada incremental
    cur.mitjana = (cur.mitjana * cur.total + (g._avg.completesa ?? 0) * n) / (cur.total + n || 1);
    cur.total += n;
    cur.perEstat[g.estat as PuntEstatT] = n;
    out.set(g.programaId, cur);
  }
  return out;
}

function mapProgramaResum(p: ProgramaRow, st?: { total: number; perEstat: Record<PuntEstatT, number>; mitjana: number }): ProgramaResum {
  return {
    id: p.id,
    titol: p.titol,
    lema: p.lema,
    espai: { slug: p.espai.slug, nom: p.espai.nom },
    eleccioAny: p.eleccioAny,
    dataEleccions: iso(p.dataEleccions),
    estat: p.estat as ProgramaEstatT,
    capLlistaNom: p.capLlistaNom,
    totalPunts: st?.total ?? 0,
    puntsPerEstat: st?.perEstat ?? buitPerEstat(),
    completesaMitjana: Math.round(st?.mitjana ?? 0),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/** Programes de l'espai de l'actor (un per eleccions). */
export async function llistarProgrames(actor: Actor): Promise<{ items: ProgramaResum[]; potCrear: boolean }> {
  exigeixModul(actor);
  const rows = await prisma.programaElectoral.findMany({
    where: { espaiId: actor.espai.id },
    orderBy: [{ eleccioAny: "desc" }, { updatedAt: "desc" }],
    select: PROGRAMA_SELECT,
  });
  const st = await estadistiquesPunts(rows.map((r) => r.id));
  return { items: rows.map((r) => mapProgramaResum(r, st.get(r.id))), potCrear: potCrearPrograma(actor) };
}

export interface CrearProgramaInput {
  eleccioAny: number;
  titol: string;
  lema?: string | null;
  capLlistaNom?: string | null;
  dataEleccions?: string | null;
  eixos?: "PER_DEFECTE" | "BUIT";
  /** Programa anterior de l'espai del qual es copien eixos i punts (p. ex. eleccions anteriors) */
  basatEnId?: string | null;
}

export async function crearPrograma(actor: Actor, input: CrearProgramaInput): Promise<ProgramaResum> {
  exigeixModul(actor);
  if (!potCrearPrograma(actor)) throw new ProgramaError("Cal el permís «Coordinar el programa» per crear-ne un", "FORBIDDEN");
  const titol = textObligatori(input.titol, "titol", 200, 3);
  const any = Number(input.eleccioAny);
  if (!Number.isInteger(any) || any < 2000 || any > 2100) throw new ProgramaError("Any d'eleccions no vàlid", "BAD_INPUT");
  const existeix = await prisma.programaElectoral.findFirst({ where: { espaiId: actor.espai.id, eleccioAny: any }, select: { id: true } });
  if (existeix) throw new ProgramaError("Ja existeix un programa d'aquest municipi per a aquestes eleccions", "CONFLICTE", { programaId: existeix.id });

  let base: { eixos: { id: string; nom: string; descripcio: string | null; color: string | null; ordre: number }[]; punts: { titol: string; resum: string | null; eixId: string | null; ordre: number; diagnosi: string | null; problema: string | null; missatgeClau: string | null; ambits: string[] }[] } | null = null;
  if (input.basatEnId) {
    await resolAcces(actor, input.basatEnId);
    base = await prisma.programaElectoral.findUnique({
      where: { id: input.basatEnId },
      select: {
        eixos: { select: { id: true, nom: true, descripcio: true, color: true, ordre: true } },
        punts: { where: { estat: { not: "DESCARTAT" } }, select: { titol: true, resum: true, eixId: true, ordre: true, diagnosi: true, problema: true, missatgeClau: true, ambits: true } },
      },
    });
  }

  let programa: ProgramaRow;
  try {
    programa = await prisma.$transaction(async (tx) => {
      const p = await tx.programaElectoral.create({
        data: {
          espaiId: actor.espai.id,
          eleccioAny: any,
          titol,
          lema: retalla(input.lema?.trim() || null, 300),
          capLlistaNom: retalla(input.capLlistaNom?.trim() || null, 200),
          dataEleccions: dataOpcional(input.dataEleccions, "dataEleccions") ?? null,
          creatPer: actor.userId,
          configuracio: { coordinadorPotAprovar: false, document: { incloureCostos: true, incloureCalendari: true, incloureIndicadors: true } },
        },
        select: PROGRAMA_SELECT,
      });
      if (base) {
        const mapEix = new Map<string, string>();
        for (const e of base.eixos) {
          const nou = await tx.programaEix.create({ data: { programaId: p.id, nom: e.nom, descripcio: e.descripcio, color: e.color, ordre: e.ordre } });
          mapEix.set(e.id, nou.id);
        }
        for (const pt of base.punts) {
          await tx.programaPunt.create({
            data: {
              programaId: p.id, titol: pt.titol, resum: pt.resum, eixId: pt.eixId ? mapEix.get(pt.eixId) ?? null : null, ordre: pt.ordre,
              diagnosi: pt.diagnosi, problema: pt.problema, missatgeClau: pt.missatgeClau, ambits: pt.ambits, origen: "PLANTILLA", creatPer: actor.userId,
            },
          });
        }
      } else if ((input.eixos ?? "PER_DEFECTE") === "PER_DEFECTE") {
        await tx.programaEix.createMany({
          data: EIXOS_PER_DEFECTE.map((e, i) => ({ programaId: p.id, nom: e.nom, descripcio: e.descripcio, color: e.color, ordre: i })),
        });
      }
      await registraActivitat(tx, actor, { programaId: p.id, accio: "PROGRAMA_CREAT", detalls: { titol } });
      return p;
    });
  } catch (e) {
    if (esConflicteUnic(e)) throw new ProgramaError("Ja existeix un programa d'aquest municipi per a aquestes eleccions", "CONFLICTE");
    throw e;
  }

  await auditPrograma(actor, "MUNICIPI_PROGRAMA_CREATE", "ProgramaElectoral", programa.id, { eleccioAny: any, basatEnAnterior: !!base });
  return mapProgramaResum(programa);
}

/** Membres de l'espai que poden veure el programa (equip), amb el seu rol municipal. */
async function equipPrograma(espaiId: string): Promise<MembreDTO[]> {
  const membres = await prisma.municipiMembre.findMany({
    where: { espaiId },
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, createdAt: true, user: { select: { name: true, email: true, active: true } }, rol: { select: { nom: true, sistema: true, permisos: true } } },
  });
  return membres
    .filter((m) => m.user.active)
    .map((m) => ({ m, p: rolPermisos(m.rol) }))
    .filter(({ p }) => municipiLevelAtLeast(p.programa, "VIEW"))
    .map(({ m, p }) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      rolNom: m.rol.nom,
      potEditar: municipiLevelAtLeast(p.programa, "EDIT"),
      potAprovar: municipiLevelAtLeast(p["programa.aprovar"], "EDIT"),
      potCoordinar: municipiLevelAtLeast(p["programa.gestionar"], "EDIT"),
      createdAt: m.createdAt.toISOString(),
    }));
}

export async function obtenirPrograma(actor: Actor, programaId: string): Promise<ProgramaDetall> {
  const acces = await resolAcces(actor, programaId);
  const p = await prisma.programaElectoral.findUnique({
    where: { id: programaId },
    select: {
      ...PROGRAMA_SELECT,
      textIntroduccio: true, resumExecutiu: true, dadesMunicipi: true, configuracio: true, analisiIA: true, analisiIAAt: true,
      aprovatAt: true, publicatAt: true, createdAt: true,
      eixos: { orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: { id: true, nom: true, descripcio: true, color: true, ordre: true, _count: { select: { punts: true } } } },
    },
  });
  if (!p) throw new ProgramaError("Programa no trobat", "NOT_FOUND");
  const [st, membres] = await Promise.all([estadistiquesPunts([p.id]), equipPrograma(actor.espai.id)]);
  return {
    ...mapProgramaResum(p, st.get(p.id)),
    textIntroduccio: p.textIntroduccio,
    resumExecutiu: p.resumExecutiu,
    dadesMunicipi: (p.dadesMunicipi as DadesMunicipi | null) ?? null,
    configuracio: (p.configuracio as ProgramaConfiguracio | null) ?? null,
    analisiIA: p.analisiIA ?? null,
    analisiIAAt: iso(p.analisiIAAt),
    aprovatAt: iso(p.aprovatAt),
    publicatAt: iso(p.publicatAt),
    createdAt: p.createdAt.toISOString(),
    eixos: p.eixos.map((e) => ({ id: e.id, nom: e.nom, descripcio: e.descripcio, color: e.color, ordre: e.ordre, totalPunts: e._count.punts })),
    membres,
    capacitats: acces.capacitats,
  };
}

export interface ActualitzarProgramaInput {
  titol?: string;
  lema?: string | null;
  capLlistaNom?: string | null;
  dataEleccions?: string | null;
  textIntroduccio?: string | null;
  resumExecutiu?: string | null;
  dadesMunicipi?: DadesMunicipi | null;
  configuracio?: ProgramaConfiguracio | null;
}

export async function actualitzarPrograma(actor: Actor, programaId: string, input: ActualitzarProgramaInput): Promise<ProgramaDetall> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "gestionar");
  const data: Prisma.ProgramaElectoralUpdateInput = {};
  const camps: string[] = [];
  if (input.titol !== undefined) { data.titol = textObligatori(input.titol, "titol", 200, 3); camps.push("titol"); }
  if (input.lema !== undefined) { data.lema = textOpcional(input.lema, "lema", 300); camps.push("lema"); }
  if (input.capLlistaNom !== undefined) { data.capLlistaNom = textOpcional(input.capLlistaNom, "capLlistaNom", 200); camps.push("capLlistaNom"); }
  if (input.dataEleccions !== undefined) { data.dataEleccions = dataOpcional(input.dataEleccions, "dataEleccions"); camps.push("dataEleccions"); }
  if (input.textIntroduccio !== undefined) { data.textIntroduccio = textOpcional(input.textIntroduccio, "textIntroduccio", LIMITS.fitxa); camps.push("textIntroduccio"); }
  if (input.resumExecutiu !== undefined) { data.resumExecutiu = textOpcional(input.resumExecutiu, "resumExecutiu", LIMITS.fitxa); camps.push("resumExecutiu"); }
  if (input.dadesMunicipi !== undefined) { data.dadesMunicipi = (input.dadesMunicipi ?? undefined) as Prisma.InputJsonValue; camps.push("dadesMunicipi"); }
  if (input.configuracio !== undefined) {
    const cfg = input.configuracio ?? {};
    if (cfg.coordinadorPotAprovar !== undefined && !municipiLevelAtLeast(actor.permisos["programa.aprovar"], "EDIT")) {
      const actual = await prisma.programaElectoral.findUnique({ where: { id: programaId }, select: { configuracio: true } });
      const prev = (actual?.configuracio as ProgramaConfiguracio | null)?.coordinadorPotAprovar ?? false;
      if (prev !== cfg.coordinadorPotAprovar) throw new ProgramaError("Només el cap de llista pot delegar l'aprovació a la coordinació", "FORBIDDEN");
    }
    data.configuracio = cfg as Prisma.InputJsonValue;
    camps.push("configuracio");
  }
  if (!camps.length) return obtenirPrograma(actor, programaId);
  await prisma.programaElectoral.update({ where: { id: programaId }, data });
  await registraActivitat(prisma, actor, { programaId, accio: "PROGRAMA_ACTUALITZAT", detalls: { camps } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_UPDATE", "ProgramaElectoral", programaId, { camps });
  return obtenirPrograma(actor, programaId);
}

const PROGRAMA_TRANSICIONS: Record<ProgramaEstatT, ProgramaEstatT[]> = {
  EN_PREPARACIO: ["EN_REVISIO", "ARXIVAT"],
  EN_REVISIO: ["EN_PREPARACIO", "APROVAT", "ARXIVAT"],
  APROVAT: ["PUBLICAT", "EN_PREPARACIO", "ARXIVAT"],
  PUBLICAT: ["ARXIVAT", "APROVAT"],
  ARXIVAT: ["EN_PREPARACIO"],
};

export async function canviarEstatPrograma(actor: Actor, programaId: string, estat: ProgramaEstatT): Promise<ProgramaDetall> {
  await resolAcces(actor, programaId);
  if (actor.via === "MCP") throw new ProgramaError("L'estat del programa no es pot canviar via MCP", "FORBIDDEN");
  const p = await prisma.programaElectoral.findUnique({ where: { id: programaId }, select: { estat: true } });
  if (!p) throw new ProgramaError("Programa no trobat", "NOT_FOUND");
  const de = p.estat as ProgramaEstatT;
  if (!PROGRAMA_TRANSICIONS[de].includes(estat)) throw new ProgramaError(`No es pot passar de ${de} a ${estat}`, "TRANSICIO_INVALIDA");
  const potAprovar = municipiLevelAtLeast(actor.permisos["programa.aprovar"], "EDIT");
  const potCoordinar = municipiLevelAtLeast(actor.permisos["programa.gestionar"], "EDIT");
  if (!potAprovar && !potCoordinar) throw new ProgramaError("Cal el permís «Coordinar el programa» o «Aprovar (cap de llista)»", "FORBIDDEN");
  if (estat === "APROVAT") {
    if (!potAprovar) throw new ProgramaError("Només el cap de llista pot aprovar el programa", "FORBIDDEN");
    const pendents = await prisma.programaPunt.findMany({
      where: { programaId, estat: { notIn: ["APROVAT", "DESCARTAT"] } },
      select: { id: true, titol: true, estat: true },
    });
    if (pendents.length) {
      throw new ProgramaError(`Encara hi ha ${pendents.length} punts sense aprovar`, "TRANSICIO_INVALIDA", { pendents });
    }
  }
  await prisma.programaElectoral.update({
    where: { id: programaId },
    data: {
      estat,
      ...(estat === "APROVAT" ? { aprovatAt: new Date(), aprovatPer: actor.nom } : {}),
      ...(estat === "PUBLICAT" ? { publicatAt: new Date() } : {}),
    },
  });
  await registraActivitat(prisma, actor, { programaId, accio: "PROGRAMA_ESTAT", detalls: { de, a: estat } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_ESTAT_CHANGE", "ProgramaElectoral", programaId, { de, a: estat });
  return obtenirPrograma(actor, programaId);
}

export async function eliminarPrograma(actor: Actor, programaId: string): Promise<void> {
  await resolAcces(actor, programaId);
  if (actor.via === "MCP") throw new ProgramaError("No es pot eliminar via MCP", "FORBIDDEN");
  if (!municipiLevelAtLeast(actor.permisos["programa.eliminar"], "EDIT") || !municipiLevelAtLeast(actor.permisos["programa.gestionar"], "EDIT")) {
    throw new ProgramaError("Cal el permís d'eliminar i el de coordinar el programa", "FORBIDDEN");
  }
  const p = await prisma.programaElectoral.findUnique({ where: { id: programaId }, select: { estat: true } });
  if (p?.estat !== "ARXIVAT") throw new ProgramaError("Només es poden eliminar programes arxivats", "TRANSICIO_INVALIDA");
  await prisma.programaElectoral.delete({ where: { id: programaId } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_DELETE", "ProgramaElectoral", programaId, {}, "WARN");
}

// ─── Equip ───────────────────────────────────────────────────────────────────

/** Persones assignables (responsables de punts i tasques): membres de l'espai que poden editar el programa. */
export async function membresAssignables(actor: Actor, programaId: string): Promise<{ id: string; name: string; rol: string }[]> {
  await resolAcces(actor, programaId);
  const equip = await equipPrograma(actor.espai.id);
  return equip.filter((m) => m.potEditar).map((m) => ({ id: m.userId, name: m.name, rol: m.rolNom })).sort((a, b) => a.name.localeCompare(b.name, "ca"));
}

// ─── Eixos ───────────────────────────────────────────────────────────────────

export async function crearEix(actor: Actor, programaId: string, input: { nom: string; descripcio?: string | null; color?: string | null }): Promise<EixDTO> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "gestionar");
  const nom = textObligatori(input.nom, "nom", 120);
  const max = await prisma.programaEix.aggregate({ where: { programaId }, _max: { ordre: true } });
  const e = await prisma.programaEix.create({
    data: { programaId, nom, descripcio: textOpcional(input.descripcio, "descripcio", 5000) ?? null, color: validaColor(input.color), ordre: (max._max.ordre ?? -1) + 1 },
  });
  await registraActivitat(prisma, actor, { programaId, accio: "EIX_CREAT", detalls: { nom } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_EIX_CHANGE", "ProgramaEix", e.id, { op: "create" });
  return { id: e.id, nom: e.nom, descripcio: e.descripcio, color: e.color, ordre: e.ordre, totalPunts: 0 };
}

function validaColor(c: string | null | undefined): string | null {
  if (!c) return null;
  if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new ProgramaError("Color no vàlid (format #RRGGBB)", "BAD_INPUT");
  return c;
}

export async function actualitzarEix(actor: Actor, programaId: string, eixId: string, input: { nom?: string; descripcio?: string | null; color?: string | null }): Promise<void> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "gestionar");
  const e = await prisma.programaEix.findFirst({ where: { id: eixId, programaId }, select: { id: true } });
  if (!e) throw new ProgramaError("Eix no trobat", "NOT_FOUND");
  await prisma.programaEix.update({
    where: { id: eixId },
    data: {
      ...(input.nom !== undefined ? { nom: textObligatori(input.nom, "nom", 120) } : {}),
      ...(input.descripcio !== undefined ? { descripcio: textOpcional(input.descripcio, "descripcio", 5000) } : {}),
      ...(input.color !== undefined ? { color: validaColor(input.color) } : {}),
    },
  });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_EIX_CHANGE", "ProgramaEix", eixId, { op: "update" });
}

export async function eliminarEix(actor: Actor, programaId: string, eixId: string): Promise<void> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "gestionar");
  const e = await prisma.programaEix.findFirst({ where: { id: eixId, programaId }, select: { id: true, nom: true } });
  if (!e) throw new ProgramaError("Eix no trobat", "NOT_FOUND");
  await prisma.programaEix.delete({ where: { id: eixId } });
  await registraActivitat(prisma, actor, { programaId, accio: "EIX_ELIMINAT", detalls: { nom: e.nom } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_EIX_CHANGE", "ProgramaEix", eixId, { op: "delete" });
}

export async function ordenarEixos(actor: Actor, programaId: string, ids: string[]): Promise<void> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "gestionar");
  await prisma.$transaction(ids.map((id, i) => prisma.programaEix.updateMany({ where: { id, programaId }, data: { ordre: i } })));
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_EIX_CHANGE", "ProgramaEix", null, { op: "reorder" });
}

// ─── Punts ───────────────────────────────────────────────────────────────────

const PUNT_RESUM_SELECT = {
  id: true, programaId: true, codi: true, titol: true, resum: true, estat: true, prioritat: true, eixId: true, dataLimit: true,
  ordre: true, completesa: true, origen: true, updatedAt: true,
  responsable: { select: { id: true, name: true } },
} satisfies Prisma.ProgramaPuntSelect;

type PuntResumRow = Prisma.ProgramaPuntGetPayload<{ select: typeof PUNT_RESUM_SELECT }>;

async function comptadorsPunts(puntIds: string[]): Promise<Map<string, PuntResum["comptadors"]>> {
  const out = new Map<string, PuntResum["comptadors"]>();
  for (const id of puntIds) out.set(id, { idees: 0, mesures: 0, mesuresAcceptades: 0, tasquesObertes: 0, comentarisOberts: 0, pendentsRevisio: 0 });
  if (!puntIds.length) return out;
  const [els, coms, rev] = await Promise.all([
    prisma.programaElement.groupBy({ by: ["puntId", "tipus", "estat"], where: { puntId: { in: puntIds }, tipus: { in: ["IDEA", "MESURA", "TASCA"] } }, _count: { _all: true } }),
    prisma.programaComentari.groupBy({ by: ["puntId"], where: { puntId: { in: puntIds }, resolt: false }, _count: { _all: true } }),
    prisma.programaElement.groupBy({ by: ["puntId"], where: { puntId: { in: puntIds }, origen: { in: ["IA", "MCP"] }, estat: "PENDENT" }, _count: { _all: true } }),
  ]);
  for (const g of els) {
    const c = out.get(g.puntId!);
    if (!c) continue;
    const n = g._count._all;
    if (g.tipus === "IDEA" && g.estat !== "DESCARTAT") c.idees += n;
    if (g.tipus === "MESURA" && g.estat !== "DESCARTAT") c.mesures += n;
    if (g.tipus === "MESURA" && g.estat === "ACCEPTAT") c.mesuresAcceptades += n;
    if (g.tipus === "TASCA" && (g.estat === "PENDENT" || g.estat === "EN_CURS")) c.tasquesObertes += n;
  }
  for (const g of coms) { const c = out.get(g.puntId); if (c) c.comentarisOberts = g._count._all; }
  for (const g of rev) { const c = out.get(g.puntId!); if (c) c.pendentsRevisio = g._count._all; }
  return out;
}

function mapPuntResum(p: PuntResumRow, codi: string, comptadors: PuntResum["comptadors"]): PuntResum {
  return {
    id: p.id,
    programaId: p.programaId,
    codi,
    titol: p.titol,
    resum: p.resum,
    estat: p.estat as PuntEstatT,
    prioritat: p.prioritat as PrioritatT,
    eixId: p.eixId,
    responsable: p.responsable,
    dataLimit: iso(p.dataLimit),
    ordre: p.ordre,
    completesa: p.completesa,
    origen: p.origen as OrigenT,
    comptadors,
    updatedAt: p.updatedAt.toISOString(),
  };
}

export interface FiltresPunts {
  eixId?: string | null;
  estat?: PuntEstatT;
  responsableId?: string;
  prioritat?: PrioritatT;
  q?: string;
}

export async function llistarPunts(actor: Actor, programaId: string, f: FiltresPunts = {}): Promise<PuntResum[]> {
  await resolAcces(actor, programaId);
  const where: Prisma.ProgramaPuntWhereInput = { programaId };
  if (f.eixId !== undefined) where.eixId = f.eixId;
  if (f.estat) where.estat = f.estat;
  if (f.responsableId) where.responsableId = f.responsableId;
  if (f.prioritat) where.prioritat = f.prioritat;
  if (f.q?.trim()) where.OR = [{ titol: { contains: f.q.trim(), mode: "insensitive" } }, { resum: { contains: f.q.trim(), mode: "insensitive" } }];
  const [rows, codis] = await Promise.all([
    prisma.programaPunt.findMany({ where, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: PUNT_RESUM_SELECT }),
    mapaCodis(programaId),
  ]);
  const comptadors = await comptadorsPunts(rows.map((r) => r.id));
  return rows.map((r) => mapPuntResum(r, codis.get(r.id) ?? "", comptadors.get(r.id)!));
}

export interface CrearPuntInput {
  titol: string;
  eixId?: string | null;
  /** Alternativa per a MCP: nom exacte de l'eix */
  eixNom?: string | null;
  resum?: string | null;
  diagnosi?: string | null;
  problema?: string | null;
  missatgeClau?: string | null;
  prioritat?: PrioritatT;
  responsableId?: string | null;
  dataLimit?: string | null;
  ambits?: string[];
  transversals?: string[];
  codi?: string | null;
}

async function resolEix(programaId: string, eixId?: string | null, eixNom?: string | null): Promise<string | null | undefined> {
  if (eixId === null) return null;
  if (eixId) {
    const e = await prisma.programaEix.findFirst({ where: { id: eixId, programaId }, select: { id: true } });
    if (e) return e.id;
    // MCP: l'usuari pot haver passat el nom com a id
    eixNom = eixNom ?? eixId;
  }
  if (eixNom) {
    const e = await prisma.programaEix.findFirst({ where: { programaId, nom: { equals: eixNom.trim(), mode: "insensitive" } }, select: { id: true } });
    if (!e) throw new ProgramaError(`Eix '${eixNom}' no trobat en aquest programa`, "BAD_INPUT");
    return e.id;
  }
  return undefined;
}

async function validaResponsable(programaId: string, userId: string | null | undefined): Promise<string | null | undefined> {
  if (userId === undefined) return undefined;
  if (!userId) return null;
  const m = await prisma.municipiMembre.findFirst({
    where: { userId, espai: { programes: { some: { id: programaId } } } },
    select: { rol: { select: { sistema: true, permisos: true } } },
  });
  if (!m || !municipiLevelAtLeast(rolPermisos(m.rol).programa, "EDIT")) {
    throw new ProgramaError("El responsable ha de ser membre del municipi amb permís d'edició del programa", "BAD_INPUT");
  }
  return userId;
}

function validaAmbits(a: unknown): string[] | undefined {
  if (a === undefined) return undefined;
  if (!Array.isArray(a)) throw new ProgramaError("'ambits' ha de ser una llista", "BAD_INPUT");
  const valids = new Set(AMBITS_MUNICIPALS.map((x) => x.key));
  return Array.from(new Set(a.map(String).filter((x) => valids.has(x)))).slice(0, 10);
}

function validaLlistaText(a: unknown, camp: string): string[] | undefined {
  if (a === undefined) return undefined;
  if (!Array.isArray(a)) throw new ProgramaError(`'${camp}' ha de ser una llista`, "BAD_INPUT");
  return Array.from(new Set(a.map((x) => String(x).trim()).filter(Boolean))).slice(0, 20).map((x) => x.slice(0, 80));
}

export async function crearPunt(actor: Actor, programaId: string, input: CrearPuntInput, opts: { clientRef?: string | null } = {}): Promise<PuntResum> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  const titol = textObligatori(input.titol, "titol", 200, 2);
  const eixId = await resolEix(programaId, input.eixId, input.eixNom);
  const responsableId = await validaResponsable(programaId, input.responsableId === undefined ? undefined : input.responsableId);

  // Idempotència MCP: un punt amb el mateix títol creat via MCP en els darrers 10 minuts
  if (opts.clientRef && actor.via === "MCP") {
    const dup = await prisma.programaPunt.findFirst({
      where: { programaId, titol, origen: "MCP", createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
      select: { id: true },
    });
    if (dup) return (await llistarPunts(actor, programaId)).find((p) => p.id === dup.id)!;
  }

  const max = await prisma.programaPunt.aggregate({ where: { programaId, eixId: eixId ?? null }, _max: { ordre: true } });
  const punt = await prisma.$transaction(async (tx) => {
    const p = await tx.programaPunt.create({
      data: {
        programaId,
        titol,
        eixId: eixId ?? null,
        codi: textOpcional(input.codi, "codi", 20) ?? null,
        resum: textOpcional(input.resum, "resum", 500) ?? null,
        diagnosi: textOpcional(input.diagnosi, "diagnosi", LIMITS.fitxa) ?? null,
        problema: textOpcional(input.problema, "problema", 5000) ?? null,
        missatgeClau: textOpcional(input.missatgeClau, "missatgeClau", 300) ?? null,
        prioritat: enumOpcional(input.prioritat, PRIORITATS_V, "prioritat") ?? "MITJANA",
        responsableId: responsableId ?? (actor.via === "MANUAL" && acces.capacitats.editar ? actor.userId : null),
        dataLimit: dataOpcional(input.dataLimit, "dataLimit") ?? null,
        ambits: validaAmbits(input.ambits) ?? [],
        transversals: validaLlistaText(input.transversals, "transversals") ?? [],
        ordre: (max._max.ordre ?? -1) + 1,
        origen: actor.via === "MANUAL" ? "MANUAL" : actor.via,
        creatPer: actor.userId,
      },
      select: { id: true },
    });
    await registraActivitat(tx, actor, { programaId, puntId: p.id, accio: "PUNT_CREAT", detalls: { titol } });
    return p;
  });
  // el creador ha de poder ser responsable encara que no sigui membre (admin/supervisió): no forcem
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_PUNT_CREATE", "ProgramaPunt", punt.id, { programaId });
  recalculaEnSegonPla([punt.id]);
  return (await llistarPunts(actor, programaId)).find((p) => p.id === punt.id)!;
}

export async function obtenirPunt(actor: Actor, puntId: string): Promise<PuntDetall> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  const p = await prisma.programaPunt.findUnique({
    where: { id: puntId },
    select: {
      ...PUNT_RESUM_SELECT,
      diagnosi: true, problema: true, missatgeClau: true, ambits: true, transversals: true, ods: true,
      textDefinitiu: true, textDefinitiuAt: true, versioDefinitiu: true, aprovatAt: true, aprovatPer: true,
      analisiIA: true, versio: true, createdAt: true,
      eix: { select: { id: true, nom: true, color: true } },
      elements: { select: { tipus: true, estat: true, dades: true, updatedAt: true } },
    },
  });
  if (!p) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  const [codis, comptadors, actesRelacionades] = await Promise.all([
    mapaCodis(programaId),
    comptadorsPunts([puntId]),
    prisma.programaElement.count({ where: { programaId, tipus: "ACTA", puntIds: { has: puntId }, estat: { not: "DESCARTAT" } } }),
  ]);
  const { checklist } = calculaCompletesa({ ...p, elements: p.elements as never, actesRelacionades });
  const comptadorsPerTipus: PuntDetall["comptadorsPerTipus"] = {};
  for (const e of p.elements) {
    const t = e.tipus as TipusElementT;
    comptadorsPerTipus[t] = comptadorsPerTipus[t] ?? {};
    comptadorsPerTipus[t]![e.estat as ElementEstatT] = (comptadorsPerTipus[t]![e.estat as ElementEstatT] ?? 0) + 1;
  }
  comptadorsPerTipus.ACTA = { ...(comptadorsPerTipus.ACTA ?? {}), ACCEPTAT: actesRelacionades };
  const estat = p.estat as PuntEstatT;
  return {
    ...mapPuntResum(p, codis.get(p.id) ?? "", comptadors.get(p.id)!),
    diagnosi: p.diagnosi,
    problema: p.problema,
    missatgeClau: p.missatgeClau,
    ambits: p.ambits,
    transversals: p.transversals,
    ods: p.ods,
    textDefinitiu: p.textDefinitiu,
    textDefinitiuAt: iso(p.textDefinitiuAt),
    versioDefinitiu: p.versioDefinitiu,
    textDesactualitzat: textDesactualitzat({ textDefinitiuAt: p.textDefinitiuAt, elements: p.elements as never }),
    aprovatAt: iso(p.aprovatAt),
    aprovatPer: p.aprovatPer,
    analisiIA: (p.analisiIA as Record<string, unknown> | null) ?? null,
    versio: p.versio,
    eix: p.eix,
    checklist,
    transicions: transicionsPermeses(estat, acces.capacitats, actor, p.versioDefinitiu),
    comptadorsPerTipus,
    capacitats: acces.capacitats,
    bloquejat: estat === "APROVAT",
    createdAt: p.createdAt.toISOString(),
  };
}

function transicionsPermeses(estat: PuntEstatT, caps: Capacitats, actor: Actor, versioDefinitiu: number): TransicioDTO[] {
  return PUNT_TRANSICIONS[estat].map((a) => {
    const t: TransicioDTO = { a, label: etiquetaTransicio(estat, a), requereixComentari: transicioRequereixComentari(estat, a), permesa: true };
    const motiu = motiuTransicioNoPermesa(estat, a, caps, actor, versioDefinitiu);
    if (motiu) { t.permesa = false; t.motiu = motiu; }
    return t;
  });
}

function motiuTransicioNoPermesa(de: PuntEstatT, a: PuntEstatT, caps: Capacitats, actor: Actor, versioDefinitiu: number): string | null {
  if (!PUNT_TRANSICIONS[de].includes(a)) return `No es pot passar de ${PUNT_ESTAT_LABEL[de]} a ${PUNT_ESTAT_LABEL[a]}`;
  if (actor.via === "MCP" && !(a === "EN_DESENVOLUPAMENT" && de === "ESBORRANY") && a !== "EN_REVISIO") {
    return "Via MCP només es pot començar a desenvolupar o enviar a revisió";
  }
  if (a === "APROVAT") {
    if (!caps.aprovar) return "Només el cap de llista pot aprovar";
    if (versioDefinitiu < 1) return "Cal desar el text definitiu abans d'aprovar";
    return null;
  }
  if (a === "DESCARTAT" || de === "APROVAT" || (de === "EN_REVISIO" && a === "EN_DESENVOLUPAMENT") || de === "DESCARTAT") {
    return caps.revisar ? null : "Només coordinació o el cap de llista";
  }
  return caps.editar ? null : "El teu rol no permet canviar l'estat";
}

export interface ActualitzarPuntInput {
  versio?: number;
  titol?: string;
  codi?: string | null;
  resum?: string | null;
  diagnosi?: string | null;
  problema?: string | null;
  missatgeClau?: string | null;
  prioritat?: PrioritatT;
  eixId?: string | null;
  eixNom?: string | null;
  responsableId?: string | null;
  dataLimit?: string | null;
  ambits?: string[];
  transversals?: string[];
  ods?: number[];
}

/** Camps que es poden editar encara que el punt estigui aprovat (gestió, no compromís). */
const CAMPS_LLIURES_APROVAT = new Set(["prioritat", "responsableId", "dataLimit", "eixId", "codi"]);

export async function actualitzarPunt(actor: Actor, puntId: string, input: ActualitzarPuntInput): Promise<PuntDetall> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  const actual = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { versio: true, estat: true, titol: true } });
  if (!actual) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  if (input.versio !== undefined && input.versio !== actual.versio) {
    throw new ProgramaError("Algú altre ha modificat aquest punt. Recarrega'l per veure els canvis.", "CONFLICTE", { versioActual: actual.versio });
  }

  const data: Prisma.ProgramaPuntUncheckedUpdateInput = {};
  const camps: string[] = [];
  const set = <K extends keyof Prisma.ProgramaPuntUncheckedUpdateInput>(k: K, v: Prisma.ProgramaPuntUncheckedUpdateInput[K] | undefined) => {
    if (v !== undefined) { data[k] = v; camps.push(String(k)); }
  };
  if (input.titol !== undefined) set("titol", textObligatori(input.titol, "titol", 200, 2));
  set("codi", textOpcional(input.codi, "codi", 20));
  set("resum", textOpcional(input.resum, "resum", 500));
  set("diagnosi", textOpcional(input.diagnosi, "diagnosi", LIMITS.fitxa));
  set("problema", textOpcional(input.problema, "problema", 5000));
  set("missatgeClau", textOpcional(input.missatgeClau, "missatgeClau", 300));
  set("prioritat", enumOpcional(input.prioritat, PRIORITATS_V, "prioritat"));
  if (input.eixId !== undefined || input.eixNom) set("eixId", await resolEix(programaId, input.eixId, input.eixNom));
  set("responsableId", await validaResponsable(programaId, input.responsableId));
  set("dataLimit", dataOpcional(input.dataLimit, "dataLimit"));
  set("ambits", validaAmbits(input.ambits));
  set("transversals", validaLlistaText(input.transversals, "transversals"));
  if (input.ods !== undefined) {
    if (!Array.isArray(input.ods)) throw new ProgramaError("'ods' ha de ser una llista", "BAD_INPUT");
    set("ods", Array.from(new Set(input.ods.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 17))));
  }
  if (!camps.length) return obtenirPunt(actor, puntId);
  if (actual.estat === "APROVAT" && camps.some((c) => !CAMPS_LLIURES_APROVAT.has(c))) {
    throw new ProgramaError("El punt està aprovat: reobre'l per modificar-ne el contingut", "PUNT_BLOQUEJAT");
  }
  data.versio = { increment: 1 };

  const res = await prisma.programaPunt.updateMany({ where: { id: puntId, versio: actual.versio }, data: data as Prisma.ProgramaPuntUpdateManyMutationInput });
  if (res.count === 0) throw new ProgramaError("Algú altre ha modificat aquest punt. Recarrega'l per veure els canvis.", "CONFLICTE");
  await registraActivitat(prisma, actor, {
    programaId, puntId, accio: "PUNT_ACTUALITZAT",
    detalls: { camps, ...(input.titol && input.titol !== actual.titol ? { titolAnterior: actual.titol } : {}) },
  });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_PUNT_UPDATE", "ProgramaPunt", puntId, { camps });
  await recalculaCompletesa(puntId);
  return obtenirPunt(actor, puntId);
}

export async function eliminarPunt(actor: Actor, puntId: string): Promise<void> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  if (actor.via === "MCP") throw new ProgramaError("No es pot eliminar via MCP", "FORBIDDEN");
  exigeix(acces, "eliminar");
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { titol: true } });
  await prisma.programaPunt.delete({ where: { id: puntId } });
  await registraActivitat(prisma, actor, { programaId, puntId, accio: "PUNT_ELIMINAT", detalls: { titol: p?.titol } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_PUNT_DELETE", "ProgramaPunt", puntId, { programaId }, "WARN");
}

export async function ordenarPunts(actor: Actor, programaId: string, items: { id: string; eixId: string | null; ordre: number }[]): Promise<void> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  if (!Array.isArray(items) || items.length > 500) throw new ProgramaError("Llista no vàlida", "BAD_INPUT");
  const eixos = new Set((await prisma.programaEix.findMany({ where: { programaId }, select: { id: true } })).map((e) => e.id));
  for (const it of items) if (it.eixId && !eixos.has(it.eixId)) throw new ProgramaError("Eix no vàlid", "BAD_INPUT");
  await prisma.$transaction(items.map((it) => prisma.programaPunt.updateMany({ where: { id: it.id, programaId }, data: { eixId: it.eixId, ordre: it.ordre } })));
  await registraActivitat(prisma, actor, { programaId, accio: "PUNTS_REORDENATS", detalls: { n: items.length } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_PUNT_UPDATE", "ProgramaPunt", null, { op: "reorder", n: items.length });
}

/** Fotografia dels compromisos (registre de l'aprovació). */
async function snapshotCompromisos(puntId: string): Promise<Prisma.InputJsonValue> {
  const p = await prisma.programaPunt.findUnique({
    where: { id: puntId },
    select: {
      titol: true, resum: true, diagnosi: true, problema: true, missatgeClau: true, ambits: true, prioritat: true,
      elements: {
        where: { tipus: { in: ["OBJECTIU", "INDICADOR", "MESURA", "DADA"] }, estat: "ACCEPTAT" },
        select: { id: true, tipus: true, titol: true, contingut: true, dades: true, prioritat: true },
        orderBy: [{ tipus: "asc" }, { ordre: "asc" }],
      },
    },
  });
  return JSON.parse(JSON.stringify(p ?? {})) as Prisma.InputJsonValue;
}

export async function canviarEstatPunt(actor: Actor, puntId: string, input: { estat: PuntEstatT; comentari?: string | null }): Promise<PuntDetall> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { estat: true, versioDefinitiu: true, textDefinitiu: true, titol: true } });
  if (!p) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  const de = p.estat as PuntEstatT;
  const a = enumOpcional(input.estat, PUNT_ESTATS, "estat");
  if (!a) throw new ProgramaError("Cal indicar l'estat", "BAD_INPUT");
  if (de === a) return obtenirPunt(actor, puntId);
  const motiu = motiuTransicioNoPermesa(de, a, acces.capacitats, actor, p.versioDefinitiu);
  if (motiu) throw new ProgramaError(motiu, PUNT_TRANSICIONS[de].includes(a) ? "FORBIDDEN" : "TRANSICIO_INVALIDA");
  const comentari = textOpcional(input.comentari, "comentari", LIMITS.comentari) ?? null;
  if (transicioRequereixComentari(de, a) && !comentari) throw new ProgramaError("Cal un comentari per a aquest canvi d'estat", "BAD_INPUT");

  await prisma.$transaction(async (tx) => {
    const data: Prisma.ProgramaPuntUpdateInput = { estat: a, versio: { increment: 1 } };
    if (a === "APROVAT") {
      data.aprovatAt = new Date();
      data.aprovatPer = actor.nom;
      const numero = p.versioDefinitiu + 1;
      await tx.programaVersio.create({
        data: {
          puntId, numero, text: p.textDefinitiu ?? "", snapshot: await snapshotCompromisos(puntId),
          motiu: "Aprovat pel cap de llista", origen: actor.via === "MANUAL" ? "MANUAL" : actor.via, autorId: actor.userId, autorNom: actor.nom,
        },
      });
      data.versioDefinitiu = numero;
    }
    if (de === "APROVAT") { data.aprovatAt = null; data.aprovatPer = null; }
    await tx.programaPunt.update({ where: { id: puntId }, data });
    if (comentari) {
      await tx.programaComentari.create({
        data: { puntId, autorId: actor.userId, text: comentari, esRevisio: true, origen: actor.via === "MANUAL" ? "MANUAL" : actor.via },
      });
    }
    await registraActivitat(tx, actor, { programaId, puntId, accio: "ESTAT_CANVIAT", detalls: { de, a, ...(comentari ? { comentari: comentari.slice(0, 500) } : {}) } });
  });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_PUNT_ESTAT_CHANGE", "ProgramaPunt", puntId, { de, a }, "INFO");
  return obtenirPunt(actor, puntId);
}

// ─── Text definitiu i versions ───────────────────────────────────────────────

export async function desarTextDefinitiu(
  actor: Actor,
  puntId: string,
  input: { text: string; motiu?: string | null; versioBase?: number; origen?: "MANUAL" | "IA" }
): Promise<PuntDetall> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  const text = textObligatori(input.text, "text", LIMITS.textDefinitiu, actor.via === "MCP" ? 50 : 1);
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { estat: true, versioDefinitiu: true } });
  if (!p) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  if (p.estat === "APROVAT") throw new ProgramaError("El punt està aprovat: reobre'l per modificar el text definitiu", "PUNT_BLOQUEJAT");
  if (input.versioBase !== undefined && input.versioBase !== p.versioDefinitiu) {
    throw new ProgramaError(`El text s'ha modificat mentrestant (versió actual v${p.versioDefinitiu}). Recarrega'l.`, "CONFLICTE", { versioActual: p.versioDefinitiu });
  }
  const numero = p.versioDefinitiu + 1;
  const origen: OrigenT = actor.via === "MCP" ? "MCP" : input.origen === "IA" ? "IA" : "MANUAL";
  const motiu = textOpcional(input.motiu, "motiu", 200) ?? (origen === "IA" ? "Redactat amb l'assistent IA" : origen === "MCP" ? "Desat via MCP" : "Edició manual");
  await prisma.$transaction(async (tx) => {
    await tx.programaVersio.create({ data: { puntId, numero, text, motiu, origen, autorId: actor.userId, autorNom: actor.nom } });
    await tx.programaPunt.update({ where: { id: puntId }, data: { textDefinitiu: text, textDefinitiuAt: new Date(), versioDefinitiu: numero, versio: { increment: 1 } } });
    await registraActivitat(tx, actor, { programaId, puntId, accio: "TEXT_DEFINITIU_DESAT", detalls: { versio: numero, motiu, paraules: text.split(/\s+/).length } });
  });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_TEXT_DEFINITIU_SAVE", "ProgramaPunt", puntId, { versio: numero, origen });
  await recalculaCompletesa(puntId);
  return obtenirPunt(actor, puntId);
}

export async function llistarVersions(actor: Actor, puntId: string): Promise<VersioDTO[]> {
  const programaId = await programaDelPunt(puntId, actor);
  await resolAcces(actor, programaId);
  const v = await prisma.programaVersio.findMany({
    where: { puntId }, orderBy: { numero: "desc" },
    select: { id: true, numero: true, motiu: true, origen: true, autorNom: true, createdAt: true },
  });
  return v.map((x) => ({ ...x, origen: x.origen as OrigenT, createdAt: x.createdAt.toISOString() }));
}

export async function obtenirVersio(actor: Actor, puntId: string, numero: number): Promise<VersioDTO & { snapshot: unknown }> {
  const programaId = await programaDelPunt(puntId, actor);
  await resolAcces(actor, programaId);
  const v = await prisma.programaVersio.findUnique({ where: { puntId_numero: { puntId, numero } } });
  if (!v) throw new ProgramaError("Versió no trobada", "NOT_FOUND");
  return { id: v.id, numero: v.numero, text: v.text, motiu: v.motiu, origen: v.origen as OrigenT, autorNom: v.autorNom, createdAt: v.createdAt.toISOString(), snapshot: v.snapshot };
}

export async function restaurarVersio(actor: Actor, puntId: string, numero: number): Promise<PuntDetall> {
  const v = await obtenirVersio(actor, puntId, numero);
  const res = await desarTextDefinitiu(actor, puntId, { text: v.text ?? "", motiu: `Restaurat de la v${numero}` });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_VERSIO_RESTORE", "ProgramaPunt", puntId, { numero });
  return res;
}

// ─── Elements ────────────────────────────────────────────────────────────────

const ELEMENT_SELECT = {
  id: true, programaId: true, puntId: true, puntIds: true, tipus: true, titol: true, contingut: true, dades: true, estat: true,
  prioritat: true, ordre: true, data: true, dataLimit: true, votants: true, parentId: true, vincleTipus: true, vincleId: true,
  fitxerNom: true, fitxerMime: true, fitxerMida: true, textExtret: true, confidencial: true, origen: true, origenDetall: true,
  createdAt: true, updatedAt: true,
  assignat: { select: { id: true, name: true } },
  autor: { select: { id: true, name: true } },
  derivats: { select: { id: true, tipus: true, titol: true } },
  _count: { select: { comentaris: true } },
} satisfies Prisma.ProgramaElementSelect;

type ElementRow = Prisma.ProgramaElementGetPayload<{ select: typeof ELEMENT_SELECT }>;

function mapElement(e: ElementRow, actor: Actor): ElementDTO {
  return {
    id: e.id,
    programaId: e.programaId,
    puntId: e.puntId,
    puntIds: e.puntIds,
    tipus: e.tipus as TipusElementT,
    titol: e.titol,
    contingut: e.contingut,
    dades: (e.dades as Record<string, unknown>) ?? {},
    estat: e.estat as ElementEstatT,
    prioritat: (e.prioritat as PrioritatT | null) ?? null,
    ordre: e.ordre,
    data: iso(e.data),
    assignat: e.assignat,
    dataLimit: iso(e.dataLimit),
    vots: e.votants.length,
    votatPerMi: e.votants.includes(actor.userId),
    parentId: e.parentId,
    derivats: e.derivats.map((d) => ({ ...d, tipus: d.tipus as TipusElementT })),
    vincleTipus: e.vincleTipus,
    vincleId: e.vincleId,
    fitxer: e.fitxerNom ? { nom: e.fitxerNom, mime: e.fitxerMime, mida: e.fitxerMida } : null,
    teTextExtret: !!e.textExtret,
    confidencial: e.confidencial,
    origen: e.origen as OrigenT,
    origenDetall: e.origenDetall,
    autor: e.autor,
    comentaris: e._count.comentaris,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

export interface FiltresElements {
  puntId?: string;
  /** Inclou també elements de programa amb puntIds ∋ puntId (actes, entitats) */
  incloureRelacionats?: boolean;
  sensePunt?: boolean;
  tipus?: TipusElementT[];
  estat?: ElementEstatT[];
  origen?: OrigenT[];
  assignatId?: string;
  q?: string;
  cursor?: string;
  limit?: number;
  /** Excloure confidencials (MCP / IA) */
  senseConfidencials?: boolean;
}

export async function llistarElements(actor: Actor, programaId: string, f: FiltresElements = {}): Promise<Paginat<ElementDTO>> {
  await resolAcces(actor, programaId);
  if (f.puntId) {
    const pid = await programaDelPunt(f.puntId, actor);
    if (pid !== programaId) throw new ProgramaError("El punt no pertany a aquest programa", "BAD_INPUT");
  }
  const limit = Math.min(Math.max(f.limit ?? 200, 1), 500);
  const where: Prisma.ProgramaElementWhereInput = { programaId };
  if (f.puntId) {
    where.OR = f.incloureRelacionats ? [{ puntId: f.puntId }, { puntId: null, puntIds: { has: f.puntId } }] : undefined;
    if (!f.incloureRelacionats) where.puntId = f.puntId;
  }
  if (f.sensePunt) where.puntId = null;
  if (f.tipus?.length) where.tipus = { in: f.tipus };
  if (f.estat?.length) where.estat = { in: f.estat };
  if (f.origen?.length) where.origen = { in: f.origen };
  if (f.assignatId) where.assignatId = f.assignatId;
  if (f.senseConfidencials) where.confidencial = false;
  if (f.q?.trim()) {
    const q = f.q.trim();
    where.AND = [{ OR: [{ titol: { contains: q, mode: "insensitive" } }, { contingut: { contains: q, mode: "insensitive" } }] }];
  }
  const rows = await prisma.programaElement.findMany({
    where,
    orderBy: [{ ordre: "asc" }, { createdAt: "desc" }],
    take: limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    select: ELEMENT_SELECT,
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, -1) : rows;
  return { items: page.map((r) => mapElement(r, actor)), nextCursor: hasMore ? page[page.length - 1].id : null };
}

export async function obtenirElement(actor: Actor, elementId: string): Promise<ElementDTO & { textExtret: string | null }> {
  const programaId = await programaDeElement(elementId, actor);
  await resolAcces(actor, programaId);
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: ELEMENT_SELECT });
  if (!e) throw new ProgramaError("Element no trobat", "NOT_FOUND");
  return { ...mapElement(e, actor), textExtret: e.textExtret };
}

export interface CrearElementInput {
  tipus: TipusElementT;
  puntId?: string | null;
  puntIds?: string[];
  titol: string;
  contingut?: string | null;
  dades?: Record<string, unknown> | null;
  estat?: ElementEstatT;
  prioritat?: PrioritatT | null;
  data?: string | null;
  assignatId?: string | null;
  dataLimit?: string | null;
  parentId?: string | null;
  vincle?: { tipus: VincleTipusT; id: string } | null;
  confidencial?: boolean;
  clientRef?: string | null;
  fitxer?: { nom: string; mime: string | null; mida: number; rutaFisica: string } | null;
  /** Detall de procedència (p.ex. operació IA) */
  origenDetall?: string | null;
}

/** Comprova bloqueig de compromisos si el punt està aprovat. */
async function comprovaBloqueig(puntId: string | null | undefined, tipus: TipusElementT): Promise<void> {
  if (!puntId || !TIPUS_CATALEG[tipus].esCompromis) return;
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { estat: true } });
  if (p?.estat === "APROVAT") throw new ProgramaError(`El punt està aprovat: els ${TIPUS_CATALEG[tipus].plural.toLowerCase()} estan bloquejats fins que es reobri`, "PUNT_BLOQUEJAT");
}

async function validaPuntIds(programaId: string, ids: unknown): Promise<string[] | undefined> {
  if (ids === undefined) return undefined;
  if (!Array.isArray(ids)) throw new ProgramaError("'puntIds' ha de ser una llista", "BAD_INPUT");
  const uniq = Array.from(new Set(ids.map(String))).slice(0, 50);
  if (!uniq.length) return [];
  const n = await prisma.programaPunt.count({ where: { programaId, id: { in: uniq } } });
  if (n !== uniq.length) throw new ProgramaError("Algun dels punts relacionats no pertany al programa", "BAD_INPUT");
  return uniq;
}

/** Comprova que l'actor pot llegir el contingut de Clio que vol vincular i en fa una fotografia. */
export async function snapshotVincle(actor: Actor, tipus: VincleTipusT, id: string): Promise<{ titol: string; data: string | null; extracte: string | null; url: string | null; mitja?: string | null }> {
  const permisos = await permisosClio(actor);
  const req = (key: string) => {
    if ((permisos[key] ?? "NONE") === "NONE") throw new ProgramaError("No tens accés al contingut que vols vincular", "FORBIDDEN");
  };
  const reqEspai = (key: string) => {
    if (!municipiLevelAtLeast(actor.permisos[key], "VIEW")) throw new ProgramaError("No tens accés al contingut del municipi que vols vincular", "FORBIDDEN");
  };
  const ext = (s: string | null | undefined) => (s ? s.slice(0, 1500) : null);
  const espaiId = actor.espai.id;
  switch (tipus) {
    case "noticia": {
      req("premsa");
      const n = await prisma.noticia.findUnique({ where: { id }, select: { titol: true, publicatAt: true, resumIA: true, resum: true, url: true, periodic: { select: { nom: true } } } });
      if (!n) break;
      return { titol: n.titol, data: n.publicatAt.toISOString(), extracte: ext(n.resumIA ?? n.resum), url: n.url, mitja: n.periodic?.nom ?? null };
    }
    // Contingut del mateix espai municipal (la URL la construeix la UI amb el basePath)
    case "municipi_decret": {
      reqEspai("decrets");
      const d = await prisma.municipiDecret.findFirst({ where: { id, espaiId }, select: { titol: true, numero: true, data: true, resum: true } });
      if (!d) break;
      return { titol: `${d.numero ? `Decret ${d.numero} · ` : ""}${d.titol}`, data: d.data.toISOString(), extracte: ext(d.resum), url: null };
    }
    case "municipi_ple": {
      reqEspai("plens");
      const pl = await prisma.municipiPle.findFirst({ where: { id, espaiId }, select: { titol: true, dataPle: true, descripcio: true } });
      if (!pl) break;
      return { titol: pl.titol ?? "Ple municipal", data: pl.dataPle?.toISOString() ?? null, extracte: ext(pl.descripcio), url: null };
    }
    case "municipi_junta": {
      reqEspai("juntes");
      const j = await prisma.municipiJunta.findFirst({ where: { id, espaiId }, select: { numero: true, data: true, resum: true } });
      if (!j) break;
      return { titol: `Junta de Govern${j.numero ? ` ${j.numero}` : ""}`, data: j.data.toISOString(), extracte: ext(j.resum), url: null };
    }
    case "municipi_compromis": {
      reqEspai("plens");
      const c = await prisma.municipiCompromis.findFirst({ where: { id, espaiId }, select: { numero: true, text: true, estat: true, createdAt: true } });
      if (!c) break;
      return { titol: `Compromís #${c.numero}`, data: c.createdAt.toISOString(), extracte: ext(c.text), url: null, mitja: c.estat };
    }
    case "intervencio": {
      req("intervencions");
      const i = await prisma.intervencio.findUnique({ where: { id }, select: { politic: true, data: true, resum: true, temesPrincipals: true } });
      if (!i) break;
      return { titol: `Intervenció de ${i.politic}${i.temesPrincipals[0] ? ` · ${i.temesPrincipals[0]}` : ""}`, data: i.data.toISOString(), extracte: ext(i.resum), url: `/intervencio/${id}` };
    }
    case "proposta_resolucio": {
      req("propostes-resolucio");
      const pr = await prisma.propostaResolucio.findUnique({ where: { id }, select: { titol: true, data: true, resum: true } });
      if (!pr) break;
      return { titol: pr.titol, data: pr.data.toISOString(), extracte: ext(pr.resum), url: `/propostes-resolucio/${id}` };
    }
    case "document_coneixement": {
      req("coneixement");
      const dc = await prisma.documentConeixement.findUnique({ where: { id }, select: { nom: true, createdAt: true, contingut: true } });
      if (!dc) break;
      return { titol: dc.nom, data: dc.createdAt.toISOString(), extracte: ext(dc.contingut), url: "/coneixement" };
    }
    case "post_social": {
      req("xarxes-socials");
      const ps = await prisma.postSocial.findUnique({ where: { id }, select: { dataPublicacio: true, textPost: true, compte: { select: { nom: true } } } });
      if (!ps) break;
      return { titol: `Post de ${ps.compte?.nom ?? "compte"}`, data: ps.dataPublicacio.toISOString(), extracte: ext(ps.textPost), url: "/xarxes-socials" };
    }
    case "drive_node": {
      req("drive");
      const dn = await prisma.driveNode.findUnique({ where: { id }, select: { nom: true, createdAt: true, ownerId: true } });
      if (!dn) break;
      if (dn.ownerId && dn.ownerId !== actor.userId && actor.role !== "ADMIN") {
        const share = await prisma.driveShare.findFirst({ where: { nodeId: id, OR: [{ userId: actor.userId }, { grup: { membres: { some: { userId: actor.userId } } } }] }, select: { id: true } }).catch(() => null);
        if (!share) throw new ProgramaError("No tens accés a aquest arxiu", "FORBIDDEN");
      }
      return { titol: dn.nom, data: dn.createdAt.toISOString(), extracte: null, url: "/arxius" };
    }
  }
  throw new ProgramaError("Contingut a vincular no trobat", "NOT_FOUND");
}

async function prepararElement(actor: Actor, acces: AccesPrograma, programaId: string, input: CrearElementInput) {
  const tipus = enumOpcional(input.tipus, TIPUS_ELEMENT, "tipus");
  if (!tipus) throw new ProgramaError("Cal indicar el tipus d'element", "BAD_INPUT");
  const spec = TIPUS_CATALEG[tipus];

  // Permís segons rol: col·laboradors només poden aportar idees i notes
  if (!acces.capacitats.editar) {
    if (!acces.capacitats.contribuir || !["IDEA", "NOTA"].includes(tipus)) exigeix(acces, "editar");
  }

  let puntId = input.puntId ?? null;
  if (puntId) {
    const pid = await programaDelPunt(puntId, actor);
    if (pid !== programaId) throw new ProgramaError("El punt no pertany a aquest programa", "BAD_INPUT");
  }
  if (spec.nivell === "PUNT" && !puntId) throw new ProgramaError(`Un element de tipus ${spec.label} ha d'anar dins d'un punt`, "BAD_INPUT");
  if (spec.nivell === "PROGRAMA" && puntId) {
    // Actes i entitats viuen al programa i es relacionen amb punts via puntIds
    input.puntIds = Array.from(new Set([...(input.puntIds ?? []), puntId]));
    puntId = null;
  }
  await comprovaBloqueig(puntId, tipus);

  const titol = textObligatori(input.titol, "titol", LIMITS.titol);
  const contingut = textOpcional(input.contingut, "contingut", tipus === "ACTA" ? 60_000 : LIMITS.contingut) ?? null;
  if (input.dades && JSON.stringify(input.dades).length > LIMITS.dadesBytes) throw new ProgramaError("'dades' és massa gran", "BAD_INPUT");
  const v = validaDades(tipus, input.dades ?? {});
  if (!v.ok) throw new ProgramaError(v.error, "BAD_INPUT");
  let dades = v.dades;

  const extern = actor.via !== "MANUAL";
  let estat: ElementEstatT = enumOpcional(input.estat, ELEMENT_ESTATS_V, "estat") ?? (extern ? spec.estatInicialExtern : spec.estatInicial);
  if (actor.via === "MCP" && spec.esCompromis && estat === "ACCEPTAT") estat = "PENDENT";
  if (actor.via === "IA" && spec.esCompromis) estat = "PENDENT";

  const puntIds = (await validaPuntIds(programaId, input.puntIds)) ?? [];
  let vincleTipus: string | null = null;
  let vincleId: string | null = null;
  if (input.vincle) {
    const snap = await snapshotVincle(actor, input.vincle.tipus, input.vincle.id);
    vincleTipus = input.vincle.tipus;
    vincleId = input.vincle.id;
    if (tipus === "NOTICIA") dades = { ...dades, url: dades.url ?? snap.url, mitja: dades.mitja ?? snap.mitja, resum: dades.resum ?? snap.extracte, dataPublicacio: dades.dataPublicacio ?? snap.data };
    else if (tipus === "POSICIO_RIVAL") dades = { ...dades, fontUrl: dades.fontUrl ?? snap.url, dataFont: dades.dataFont ?? snap.data };
    else dades = { ...dades, snapshot: { titol: snap.titol, data: snap.data, extracte: snap.extracte, url: snap.url } };
  }
  if (input.parentId) {
    const par = await prisma.programaElement.findFirst({ where: { id: input.parentId, programaId }, select: { id: true } });
    if (!par) throw new ProgramaError("Element d'origen no trobat", "BAD_INPUT");
  }
  const assignatId = await validaResponsable(programaId, input.assignatId);

  return {
    programaId, puntId, puntIds, tipus, titol, contingut, dades: dades as Prisma.InputJsonValue, estat,
    prioritat: enumOpcional(input.prioritat, PRIORITATS_V, "prioritat") ?? null,
    data: dataOpcional(input.data, "data") ?? null,
    assignatId: assignatId ?? null,
    dataLimit: dataOpcional(input.dataLimit, "dataLimit") ?? null,
    parentId: input.parentId ?? null,
    vincleTipus, vincleId,
    confidencial: !!input.confidencial,
    origen: (actor.via === "MANUAL" ? "MANUAL" : actor.via) as OrigenT,
    origenDetall: input.origenDetall ?? origenDetall(actor),
    clientRef: input.clientRef ? String(input.clientRef).slice(0, 100) : null,
    autorId: actor.userId,
    ...(input.fitxer ? { fitxerNom: input.fitxer.nom.slice(0, 255), fitxerMime: input.fitxer.mime, fitxerMida: input.fitxer.mida, rutaFisica: input.fitxer.rutaFisica } : {}),
  } satisfies Prisma.ProgramaElementUncheckedCreateInput;
}

export async function crearElement(actor: Actor, programaId: string, input: CrearElementInput): Promise<ElementDTO> {
  const acces = await resolAcces(actor, programaId);
  if (input.clientRef) {
    const ja = await prisma.programaElement.findUnique({ where: { programaId_clientRef: { programaId, clientRef: String(input.clientRef).slice(0, 100) } }, select: ELEMENT_SELECT });
    if (ja) return mapElement(ja, actor);
  }
  const data = await prepararElement(actor, acces, programaId, input);
  const max = await prisma.programaElement.aggregate({ where: { programaId, puntId: data.puntId, tipus: data.tipus }, _max: { ordre: true } });
  const e = await prisma.$transaction(async (tx) => {
    const el = await tx.programaElement.create({ data: { ...data, ordre: (max._max.ordre ?? -1) + 1 }, select: ELEMENT_SELECT });
    await registraActivitat(tx, actor, {
      programaId, puntId: data.puntId ?? data.puntIds[0] ?? null, elementId: el.id, accio: "ELEMENT_AFEGIT",
      detalls: { tipus: data.tipus, titol: data.titol.slice(0, 200) },
    });
    return el;
  });
  await auditPrograma(actor, data.fitxerNom ? "MUNICIPI_PROGRAMA_FITXER_UPLOAD" : "MUNICIPI_PROGRAMA_ELEMENT_CREATE", "ProgramaElement", e.id, { tipus: data.tipus, programaId });
  recalculaEnSegonPla([data.puntId, ...data.puntIds]);
  return mapElement(e, actor);
}

export async function crearElementsLot(actor: Actor, programaId: string, items: CrearElementInput[]): Promise<{ creats: ElementDTO[]; errors: { index: number; error: string }[] }> {
  if (!Array.isArray(items) || !items.length) throw new ProgramaError("Cal almenys un element", "BAD_INPUT");
  if (items.length > LIMITS.lot) throw new ProgramaError(`Màxim ${LIMITS.lot} elements per lot`, "BAD_INPUT");
  const creats: ElementDTO[] = [];
  const errors: { index: number; error: string }[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      creats.push(await crearElement(actor, programaId, items[i]));
    } catch (e) {
      errors.push({ index: i, error: e instanceof ProgramaError ? e.message : "Error inesperat" });
    }
  }
  return { creats, errors };
}

export interface ActualitzarElementInput {
  titol?: string;
  contingut?: string | null;
  /** Substitueix les dades (merge superficial si `mergeDades`) */
  dades?: Record<string, unknown> | null;
  mergeDades?: boolean;
  estat?: ElementEstatT;
  prioritat?: PrioritatT | null;
  data?: string | null;
  assignatId?: string | null;
  dataLimit?: string | null;
  puntId?: string | null;
  puntIds?: string[];
  ordre?: number;
  confidencial?: boolean;
}

export async function actualitzarElement(actor: Actor, elementId: string, input: ActualitzarElementInput): Promise<ElementDTO> {
  const programaId = await programaDeElement(elementId, actor);
  const acces = await resolAcces(actor, programaId);
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: { tipus: true, puntId: true, puntIds: true, autorId: true, dades: true, estat: true, titol: true } });
  if (!e) throw new ProgramaError("Element no trobat", "NOT_FOUND");
  const tipus = e.tipus as TipusElementT;
  const spec = TIPUS_CATALEG[tipus];
  // Col·laboradors: només les seves idees/notes
  if (!acces.capacitats.editar) {
    if (!(acces.capacitats.contribuir && ["IDEA", "NOTA"].includes(tipus) && e.autorId === actor.userId)) exigeix(acces, "editar");
  }
  await comprovaBloqueig(e.puntId, tipus);
  if (input.puntId !== undefined && input.puntId !== e.puntId) await comprovaBloqueig(input.puntId, tipus);

  const data: Prisma.ProgramaElementUncheckedUpdateInput = {};
  const camps: string[] = [];
  if (input.titol !== undefined) { data.titol = textObligatori(input.titol, "titol", LIMITS.titol); camps.push("titol"); }
  if (input.contingut !== undefined) { data.contingut = textOpcional(input.contingut, "contingut", tipus === "ACTA" ? 60_000 : LIMITS.contingut); camps.push("contingut"); }
  if (input.dades !== undefined) {
    const base = input.mergeDades ? { ...((e.dades as Record<string, unknown>) ?? {}), ...(input.dades ?? {}) } : input.dades ?? {};
    if (JSON.stringify(base).length > LIMITS.dadesBytes) throw new ProgramaError("'dades' és massa gran", "BAD_INPUT");
    const v = validaDades(tipus, base);
    if (!v.ok) throw new ProgramaError(v.error, "BAD_INPUT");
    data.dades = v.dades as Prisma.InputJsonValue;
    camps.push("dades");
  }
  if (input.estat !== undefined) {
    const estat = enumOpcional(input.estat, ELEMENT_ESTATS_V, "estat");
    if (estat === "ACCEPTAT" && actor.via === "MCP" && spec.esCompromis) {
      throw new ProgramaError(`Via MCP no es poden acceptar elements de tipus «${spec.label}»: els ha de validar l'equip a Clio`, "FORBIDDEN");
    }
    if (estat) { data.estat = estat; camps.push("estat"); }
  }
  if (input.prioritat !== undefined) { data.prioritat = input.prioritat === null ? null : enumOpcional(input.prioritat, PRIORITATS_V, "prioritat"); camps.push("prioritat"); }
  if (input.data !== undefined) { data.data = dataOpcional(input.data, "data"); camps.push("data"); }
  if (input.assignatId !== undefined) { data.assignatId = await validaResponsable(programaId, input.assignatId); camps.push("assignatId"); }
  if (input.dataLimit !== undefined) { data.dataLimit = dataOpcional(input.dataLimit, "dataLimit"); camps.push("dataLimit"); }
  if (input.puntId !== undefined) {
    if (input.puntId) {
      const pid = await programaDelPunt(input.puntId, actor);
      if (pid !== programaId) throw new ProgramaError("El punt no pertany a aquest programa", "BAD_INPUT");
    } else if (spec.nivell === "PUNT") throw new ProgramaError(`Un element de tipus ${spec.label} ha d'anar dins d'un punt`, "BAD_INPUT");
    data.puntId = input.puntId;
    camps.push("puntId");
  }
  if (input.puntIds !== undefined) { data.puntIds = await validaPuntIds(programaId, input.puntIds); camps.push("puntIds"); }
  if (input.ordre !== undefined) { data.ordre = Math.max(0, Math.floor(Number(input.ordre) || 0)); camps.push("ordre"); }
  if (input.confidencial !== undefined) { data.confidencial = !!input.confidencial; camps.push("confidencial"); }
  if (!camps.length) return obtenirElement(actor, elementId);

  const el = await prisma.programaElement.update({ where: { id: elementId }, data, select: ELEMENT_SELECT });
  if (!(camps.length === 1 && camps[0] === "ordre")) {
    await registraActivitat(prisma, actor, {
      programaId, puntId: el.puntId ?? e.puntId ?? e.puntIds[0] ?? null, elementId, accio: "ELEMENT_ACTUALITZAT",
      detalls: { tipus, titol: el.titol.slice(0, 200), camps, ...(data.estat ? { de: e.estat, a: data.estat } : {}) },
    });
    await auditPrograma(actor, "MUNICIPI_PROGRAMA_ELEMENT_UPDATE", "ProgramaElement", elementId, { tipus, camps: camps.join(",") });
  }
  recalculaEnSegonPla([e.puntId, el.puntId, ...e.puntIds, ...el.puntIds]);
  return mapElement(el, actor);
}

export async function eliminarElement(actor: Actor, elementId: string): Promise<{ rutaFisica: string | null }> {
  const programaId = await programaDeElement(elementId, actor);
  const acces = await resolAcces(actor, programaId);
  if (actor.via === "MCP") throw new ProgramaError("No es pot eliminar via MCP (pots descartar-lo amb estat DESCARTAT)", "FORBIDDEN");
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: { tipus: true, puntId: true, puntIds: true, autorId: true, titol: true, rutaFisica: true } });
  if (!e) throw new ProgramaError("Element no trobat", "NOT_FOUND");
  const tipus = e.tipus as TipusElementT;
  if (!acces.capacitats.editar && !(acces.capacitats.contribuir && e.autorId === actor.userId && ["IDEA", "NOTA"].includes(tipus))) exigeix(acces, "editar");
  await comprovaBloqueig(e.puntId, tipus);
  await prisma.programaElement.delete({ where: { id: elementId } });
  await registraActivitat(prisma, actor, { programaId, puntId: e.puntId ?? e.puntIds[0] ?? null, elementId, accio: "ELEMENT_ELIMINAT", detalls: { tipus, titol: e.titol.slice(0, 200) } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_ELEMENT_DELETE", "ProgramaElement", elementId, { tipus });
  recalculaEnSegonPla([e.puntId, ...e.puntIds]);
  return { rutaFisica: e.rutaFisica };
}

export async function votarIdea(actor: Actor, elementId: string): Promise<ElementDTO> {
  const programaId = await programaDeElement(elementId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "contribuir");
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: { tipus: true, votants: true } });
  if (e?.tipus !== "IDEA") throw new ProgramaError("Només es poden votar idees", "BAD_INPUT");
  const treu = e.votants.includes(actor.userId);
  const votants = treu ? e.votants.filter((v) => v !== actor.userId) : [...e.votants, actor.userId];
  const el = await prisma.programaElement.update({ where: { id: elementId }, data: { votants }, select: ELEMENT_SELECT });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_ELEMENT_UPDATE", "ProgramaElement", elementId, { programaId, vot: treu ? "RETIRAT" : "AFEGIT" });
  return mapElement(el, actor);
}

/** Converteix una IDEA o DEMANDA en MESURA (traçabilitat via parentId). */
export async function convertirAMesura(actor: Actor, elementId: string, input: { puntId?: string | null; titol?: string; contingut?: string | null } = {}): Promise<ElementDTO> {
  const programaId = await programaDeElement(elementId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: { tipus: true, titol: true, contingut: true, puntId: true, prioritat: true } });
  if (!e || !["IDEA", "DEMANDA"].includes(e.tipus)) throw new ProgramaError("Només es poden convertir idees o demandes", "BAD_INPUT");
  const puntId = input.puntId ?? e.puntId;
  if (!puntId) throw new ProgramaError("Indica a quin punt va la mesura", "BAD_INPUT");
  const mesura = await crearElement(actor, programaId, {
    tipus: "MESURA",
    puntId,
    titol: (input.titol ?? e.titol).slice(0, LIMITS.titol),
    contingut: input.contingut ?? e.contingut,
    prioritat: (e.prioritat as PrioritatT | null) ?? undefined,
    parentId: elementId,
  });
  await prisma.programaElement.update({ where: { id: elementId }, data: { estat: "ACCEPTAT", ...(e.puntId ? {} : { puntId }) } });
  await registraActivitat(prisma, actor, { programaId, puntId, elementId, accio: "CONVERTIT_A_MESURA", detalls: { tipus: e.tipus, titol: e.titol.slice(0, 200), mesuraId: mesura.id } });
  return mesura;
}

/** Fusiona idees duplicades dins la primera (suma vots, descarta les altres). */
export async function fusionarIdees(actor: Actor, elementId: string, ambIds: string[]): Promise<ElementDTO> {
  const programaId = await programaDeElement(elementId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "editar");
  const totes = await prisma.programaElement.findMany({ where: { id: { in: [elementId, ...ambIds] }, programaId, tipus: "IDEA" }, select: { id: true, votants: true, titol: true, contingut: true } });
  if (totes.length !== ambIds.length + 1) throw new ProgramaError("Totes les idees han de ser del mateix programa", "BAD_INPUT");
  const principal = totes.find((t) => t.id === elementId)!;
  const altres = totes.filter((t) => t.id !== elementId);
  const votants = Array.from(new Set(totes.flatMap((t) => t.votants)));
  const annex = altres.map((a) => `- ${a.titol}${a.contingut ? `: ${a.contingut}` : ""}`).join("\n");
  await prisma.$transaction([
    prisma.programaElement.update({
      where: { id: elementId },
      data: { votants, contingut: [principal.contingut, annex ? `**Idees fusionades:**\n${annex}` : ""].filter(Boolean).join("\n\n").slice(0, LIMITS.contingut) },
    }),
    ...altres.map((a) => prisma.programaElement.update({ where: { id: a.id }, data: { estat: "DESCARTAT", dades: { fusionadaAmb: elementId, motiuDescart: "Fusionada amb una idea similar" } } })),
  ]);
  await registraActivitat(prisma, actor, { programaId, elementId, accio: "IDEES_FUSIONADES", detalls: { n: altres.length, titol: principal.titol.slice(0, 200) } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_ELEMENT_UPDATE", "ProgramaElement", elementId, { op: "merge", n: altres.length });
  return obtenirElement(actor, elementId);
}

// ─── Comentaris ──────────────────────────────────────────────────────────────

const COMENTARI_SELECT = {
  id: true, puntId: true, elementId: true, text: true, esRevisio: true, resolt: true, resoltAt: true, origen: true, createdAt: true, updatedAt: true,
  autor: { select: { id: true, name: true } },
} satisfies Prisma.ProgramaComentariSelect;

function mapComentari(c: Prisma.ProgramaComentariGetPayload<{ select: typeof COMENTARI_SELECT }>): ComentariDTO {
  return { ...c, origen: c.origen as OrigenT, resoltAt: iso(c.resoltAt), createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString() };
}

export async function llistarComentaris(actor: Actor, puntId: string, opts: { elementId?: string } = {}): Promise<ComentariDTO[]> {
  const programaId = await programaDelPunt(puntId, actor);
  await resolAcces(actor, programaId);
  const c = await prisma.programaComentari.findMany({
    where: { puntId, ...(opts.elementId ? { elementId: opts.elementId } : {}) },
    orderBy: { createdAt: "asc" },
    select: COMENTARI_SELECT,
    take: 500,
  });
  return c.map(mapComentari);
}

export async function crearComentari(actor: Actor, puntId: string, input: { text: string; elementId?: string | null }): Promise<ComentariDTO> {
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "contribuir");
  const text = textObligatori(input.text, "text", LIMITS.comentari);
  if (input.elementId) {
    const e = await prisma.programaElement.findFirst({ where: { id: input.elementId, programaId }, select: { id: true } });
    if (!e) throw new ProgramaError("Element no trobat", "BAD_INPUT");
  }
  const c = await prisma.programaComentari.create({
    data: { puntId, elementId: input.elementId ?? null, autorId: actor.userId, text, origen: actor.via === "MANUAL" ? "MANUAL" : actor.via },
    select: COMENTARI_SELECT,
  });
  await registraActivitat(prisma, actor, { programaId, puntId, elementId: input.elementId ?? null, accio: "COMENTARI_AFEGIT", detalls: { extracte: text.slice(0, 200) } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_COMENTARI_CREATE", "ProgramaComentari", c.id, { puntId });
  return mapComentari(c);
}

export async function actualitzarComentari(actor: Actor, comentariId: string, input: { text?: string; resolt?: boolean }): Promise<ComentariDTO> {
  const c = await prisma.programaComentari.findUnique({ where: { id: comentariId }, select: { puntId: true, autorId: true } });
  if (!c) throw new ProgramaError("Comentari no trobat", "NOT_FOUND");
  const programaId = await programaDelPunt(c.puntId, actor);
  const acces = await resolAcces(actor, programaId);
  const esAutor = c.autorId === actor.userId;
  if (input.text !== undefined && !esAutor) throw new ProgramaError("Només l'autor pot editar el comentari", "FORBIDDEN");
  if (input.resolt !== undefined && !esAutor && !acces.capacitats.editar) exigeix(acces, "editar");
  const upd = await prisma.programaComentari.update({
    where: { id: comentariId },
    data: {
      ...(input.text !== undefined ? { text: textObligatori(input.text, "text", LIMITS.comentari) } : {}),
      ...(input.resolt !== undefined ? { resolt: input.resolt, resoltPer: input.resolt ? actor.nom : null, resoltAt: input.resolt ? new Date() : null } : {}),
    },
    select: COMENTARI_SELECT,
  });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_COMENTARI_UPDATE", "ProgramaComentari", comentariId, {
    programaId,
    puntId: c.puntId,
    ...(input.text !== undefined ? { textEditat: true } : {}),
    ...(input.resolt !== undefined ? { resolt: input.resolt } : {}),
  });
  return mapComentari(upd);
}

export async function eliminarComentari(actor: Actor, comentariId: string): Promise<void> {
  const c = await prisma.programaComentari.findUnique({ where: { id: comentariId }, select: { puntId: true, autorId: true } });
  if (!c) throw new ProgramaError("Comentari no trobat", "NOT_FOUND");
  const programaId = await programaDelPunt(c.puntId, actor);
  const acces = await resolAcces(actor, programaId);
  if (c.autorId !== actor.userId) exigeix(acces, "gestionar", "Només l'autor o la coordinació poden eliminar el comentari");
  await prisma.programaComentari.delete({ where: { id: comentariId } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_COMENTARI_DELETE", "ProgramaComentari", comentariId, { programaId, puntId: c.puntId, propi: c.autorId === actor.userId }, "WARN");
}

// ─── Activitat ───────────────────────────────────────────────────────────────

export async function llistarActivitat(actor: Actor, programaId: string, opts: { puntId?: string; cursor?: string; limit?: number } = {}): Promise<Paginat<ActivitatDTO>> {
  await resolAcces(actor, programaId);
  const limit = Math.min(opts.limit ?? 30, 100);
  const rows = await prisma.programaActivitat.findMany({
    where: { programaId, ...(opts.puntId ? { puntId: opts.puntId } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, -1) : rows;
  return {
    items: page.map((a) => ({
      id: a.id, puntId: a.puntId, elementId: a.elementId, accio: a.accio, detalls: (a.detalls as Record<string, unknown> | null) ?? null,
      via: a.via as OrigenT, usuariNom: a.usuariNom, clientNom: a.clientNom, createdAt: a.createdAt.toISOString(),
    })),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  };
}

// ─── Tauler ──────────────────────────────────────────────────────────────────

export async function tauler(actor: Actor, programaId: string): Promise<TaulerDTO> {
  const acces = await resolAcces(actor, programaId);
  const [punts, eixos, mesures, escoltaGrups, ideesGrups, pendents, tasquesMeves, activitat] = await Promise.all([
    prisma.programaPunt.findMany({ where: { programaId }, select: { id: true, titol: true, estat: true, eixId: true, completesa: true, responsableId: true, dataLimit: true, ambits: true } }),
    prisma.programaEix.findMany({ where: { programaId }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, color: true } }),
    prisma.programaElement.findMany({ where: { programaId, tipus: "MESURA", estat: { not: "DESCARTAT" } }, select: { estat: true, dades: true } }),
    prisma.programaElement.groupBy({ by: ["tipus", "estat"], where: { programaId, tipus: { in: ["ENTITAT", "ACTA", "DEMANDA"] } }, _count: { _all: true } }),
    prisma.programaElement.groupBy({ by: ["estat"], where: { programaId, tipus: "IDEA" }, _count: { _all: true } }),
    prisma.programaElement.groupBy({ by: ["origen"], where: { programaId, origen: { in: ["IA", "MCP"] }, estat: "PENDENT" }, _count: { _all: true } }),
    prisma.programaElement.findMany({
      where: { programaId, tipus: "TASCA", assignatId: actor.userId, estat: { in: ["PENDENT", "EN_CURS"] } },
      orderBy: [{ dataLimit: "asc" }], take: 15, select: { id: true, titol: true, puntId: true, dataLimit: true },
    }),
    llistarActivitat(actor, programaId, { limit: 15 }),
  ]);
  const safata = await prisma.programaElement.count({ where: { programaId, tipus: "IDEA", puntId: null, estat: { in: ["PENDENT", "EN_CURS"] } } });

  const perEstat = buitPerEstat();
  for (const p of punts) perEstat[p.estat as PuntEstatT]++;
  const actius = punts.filter((p) => p.estat !== "DESCARTAT");
  const completesaMitjana = actius.length ? Math.round(actius.reduce((a, p) => a + p.completesa, 0) / actius.length) : 0;

  const m: TaulerDTO["mesures"] = { total: mesures.length, acceptades: 0, destacades: 0, inversioMin: 0, inversioMax: 0, despesaAnualMin: 0, despesaAnualMax: 0, perAny: { "1": 0, "2": 0, "3": 0, "4": 0, sense: 0 }, senseCost: 0 };
  for (const x of mesures) {
    if (x.estat !== "ACCEPTAT") continue;
    m.acceptades++;
    const d = (x.dades ?? {}) as { destacada?: boolean; calendari?: { anyInici?: number }; cost?: unknown };
    if (d.destacada) m.destacades++;
    const any = d.calendari?.anyInici;
    m.perAny[any && any >= 1 && any <= 4 ? (String(any) as "1") : "sense"]++;
    const c = importMesura(x.dades);
    if (!c.tipus) m.senseCost++;
    if (c.tipus === "INVERSIO") { m.inversioMin += c.min; m.inversioMax += c.max; }
    if (c.tipus === "DESPESA_CORRENT") {
      const f = c.anual ? 1 : 0.25;
      m.despesaAnualMin += c.min * f; m.despesaAnualMax += c.max * f;
    }
  }

  const g = (tipus: string, estat?: string) => escoltaGrups.filter((x) => x.tipus === tipus && (!estat || x.estat === estat)).reduce((a, x) => a + x._count._all, 0);
  const ig = (estat?: string) => ideesGrups.filter((x) => !estat || x.estat === estat).reduce((a, x) => a + x._count._all, 0);
  const pr = (o: string) => pendents.find((x) => x.origen === o)?._count._all ?? 0;

  const perEix: TaulerDTO["perEix"] = [...eixos.map((e) => ({ eixId: e.id as string | null, nom: e.nom, color: e.color })), { eixId: null, nom: "Sense eix", color: null }]
    .map((e) => {
      const ps = actius.filter((p) => p.eixId === e.eixId);
      return { ...e, punts: ps.length, aprovats: ps.filter((p) => p.estat === "APROVAT").length, completesa: ps.length ? Math.round(ps.reduce((a, p) => a + p.completesa, 0) / ps.length) : 0 };
    })
    .filter((e) => e.eixId !== null || e.punts > 0);

  const cobertura = AMBITS_MUNICIPALS.map((a) => ({ ambit: a.key, label: a.label, punts: actius.filter((p) => p.ambits.includes(a.key)).length }));

  const properesDates: TaulerDTO["properesDates"] = [
    ...actius.filter((p) => p.dataLimit && p.estat !== "APROVAT").map((p) => ({ tipus: "punt" as const, id: p.id, puntId: p.id, titol: p.titol, dataLimit: p.dataLimit!.toISOString() })),
    ...tasquesMeves.filter((t) => t.dataLimit).map((t) => ({ tipus: "tasca" as const, id: t.id, puntId: t.puntId, titol: t.titol, dataLimit: t.dataLimit!.toISOString() })),
  ].sort((a, b) => a.dataLimit.localeCompare(b.dataLimit)).slice(0, 10);

  return {
    punts: { total: punts.length, perEstat, completesaMitjana },
    mesures: m,
    escolta: { entitats: g("ENTITAT"), entitatsReunides: g("ENTITAT", "ACCEPTAT"), actes: g("ACTA"), demandes: g("DEMANDA"), demandesIncorporades: g("DEMANDA", "ACCEPTAT") },
    idees: { total: ig(), safata, incorporades: ig("ACCEPTAT") },
    pendentsRevisio: { total: pr("IA") + pr("MCP"), ia: pr("IA"), mcp: pr("MCP") },
    perEix,
    pendentsPerMi: {
      punts: actius.filter((p) => p.responsableId === actor.userId && p.estat !== "APROVAT").map((p) => ({ id: p.id, titol: p.titol, estat: p.estat as PuntEstatT })),
      tasques: tasquesMeves.map((t) => ({ id: t.id, titol: t.titol, puntId: t.puntId, dataLimit: iso(t.dataLimit) })),
      revisions: acces.capacitats.aprovar ? actius.filter((p) => p.estat === "EN_REVISIO").map((p) => ({ id: p.id, titol: p.titol })) : [],
    },
    properesDates,
    cobertura,
    activitatRecent: activitat.items,
  };
}

// ─── Context per a documents / IA / MCP ──────────────────────────────────────

/**
 * Carrega tot el material d'un punt per generar documents o prompts.
 * Per defecte exclou elements confidencials.
 */
export async function carregarDossierPunt(actor: Actor, puntId: string, opts: { incloureConfidencial?: boolean } = {}) {
  const punt = await obtenirPunt(actor, puntId);
  const programaId = punt.programaId;
  const [elements, comentaris, versions, programa] = await Promise.all([
    prisma.programaElement.findMany({
      where: {
        programaId,
        OR: [{ puntId }, { puntId: null, puntIds: { has: puntId } }],
        ...(opts.incloureConfidencial ? {} : { confidencial: false }),
      },
      orderBy: [{ tipus: "asc" }, { ordre: "asc" }, { createdAt: "asc" }],
      select: ELEMENT_SELECT,
    }),
    llistarComentaris(actor, puntId),
    llistarVersions(actor, puntId),
    prisma.programaElectoral.findUnique({
      where: { id: programaId },
      select: { titol: true, eleccioAny: true, lema: true, capLlistaNom: true, configuracio: true, dadesMunicipi: true, espai: { select: { nom: true, slug: true } } },
    }),
  ]);
  return { punt, elements: elements.map((e) => ({ ...mapElement(e, actor), textExtret: e.textExtret })), comentaris, versions, programa };
}

export type DossierPunt = Awaited<ReturnType<typeof carregarDossierPunt>>;

export async function carregarDossierPrograma(actor: Actor, programaId: string, opts: { nomesAprovats?: boolean; incloureEnRevisio?: boolean } = {}) {
  const programa = await obtenirPrograma(actor, programaId);
  const estats: PuntEstatT[] = opts.nomesAprovats ? (opts.incloureEnRevisio ? ["APROVAT", "EN_REVISIO"] : ["APROVAT"]) : ["ESBORRANY", "EN_DESENVOLUPAMENT", "EN_REVISIO", "APROVAT"];
  const punts = (await llistarPunts(actor, programaId)).filter((p) => estats.includes(p.estat));
  const elements = await prisma.programaElement.findMany({
    where: { programaId, puntId: { in: punts.map((p) => p.id) }, confidencial: false, tipus: { in: ["OBJECTIU", "INDICADOR", "MESURA", "DADA", "MISSATGE", "ARGUMENT"] } },
    orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
    select: ELEMENT_SELECT,
  });
  const detalls = await prisma.programaPunt.findMany({
    where: { id: { in: punts.map((p) => p.id) } },
    select: { id: true, textDefinitiu: true, missatgeClau: true, diagnosi: true, versioDefinitiu: true, aprovatAt: true, aprovatPer: true },
  });
  const detallMap = new Map(detalls.map((d) => [d.id, d]));
  const participacio = await prisma.programaElement.groupBy({ by: ["tipus"], where: { programaId, estat: { not: "DESCARTAT" } }, _count: { _all: true } });
  return {
    programa,
    punts: punts.map((p) => ({ ...p, ...detallMap.get(p.id)!, aprovatAt: iso(detallMap.get(p.id)?.aprovatAt) })),
    elements: elements.map((e) => mapElement(e, actor)),
    participacio: Object.fromEntries(participacio.map((x) => [x.tipus, x._count._all])) as Partial<Record<TipusElementT, number>>,
  };
}

export type DossierPrograma = Awaited<ReturnType<typeof carregarDossierPrograma>>;

/** Registra una exportació (auditoria + activitat). */
export async function registrarExportacio(actor: Actor, programaId: string, a: { document: string; format: string; puntId?: string | null }): Promise<void> {
  await registraActivitat(prisma, actor, { programaId, puntId: a.puntId ?? null, accio: "DOCUMENT_EXPORTAT", detalls: { document: a.document, format: a.format } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_EXPORT", "ProgramaElectoral", programaId, { document: a.document, format: a.format });
}

/** Registra una execució de l'assistent IA (auditoria + activitat). */
export async function registrarIA(actor: Actor, programaId: string, a: { operacio: string; puntId?: string | null; resultat?: Record<string, unknown> }): Promise<void> {
  await registraActivitat(prisma, actor, { programaId, puntId: a.puntId ?? null, accio: "IA_EXECUTADA", detalls: { operacio: a.operacio, ...(a.resultat ?? {}) } });
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_IA_GENERATE", "ProgramaElectoral", programaId, { operacio: a.operacio, puntId: a.puntId ?? null });
}

/** Registra la descàrrega d'un adjunt. */
export async function registrarDescarregaFitxer(actor: Actor, elementId: string): Promise<void> {
  await auditPrograma(actor, "MUNICIPI_PROGRAMA_FITXER_DOWNLOAD", "ProgramaElement", elementId, {});
}

/** Desa resultats d'anàlisi IA d'un punt (merge per operació). */
export async function desarAnalisiPunt(puntId: string, clau: string, valor: unknown): Promise<void> {
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { analisiIA: true } });
  const prev = (p?.analisiIA as Record<string, unknown> | null) ?? {};
  await prisma.programaPunt.update({ where: { id: puntId }, data: { analisiIA: { ...prev, [clau]: { ...(valor as object), generatAt: new Date().toISOString() } } as Prisma.InputJsonValue } });
}

export async function desarAnalisiPrograma(programaId: string, valor: unknown): Promise<void> {
  await prisma.programaElectoral.update({ where: { id: programaId }, data: { analisiIA: valor as Prisma.InputJsonValue, analisiIAAt: new Date() } });
}

/** Desa el text extret d'un adjunt (procés asíncron d'extracció/OCR). */
export async function desarTextExtret(elementId: string, text: string | null): Promise<void> {
  await prisma.programaElement.update({ where: { id: elementId }, data: { textExtret: text ? text.slice(0, 200_000) : null } });
}

export { resolAcces, programaDelPunt, programaDeElement };
