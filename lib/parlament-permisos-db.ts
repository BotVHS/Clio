/**
 * Permisos v2 dels espais parlamentaris — consultes de BD i DTO. NOMÉS servidor.
 *
 * Carrega membres (rols assignats, overrides, àmbit, vigència, suspensió) en la
 * forma que espera el motor pur (lib/parlament-permisos-motor.ts) i construeix
 * els DTO del contracte (lib/parlament-permisos-contracte.ts).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  COLORS_ROL,
  esNivellPermis,
  type Ambit,
  type AssignacioRolDTO,
  type ColorRol,
  type MembreDTO,
  type OverrideDTO,
  type RolDTO,
} from "./parlament-permisos-contracte";
import {
  accionsDeRol,
  calculaEfectius,
  dinsVigencia,
  normalitzaAmbit,
  permisosDeRol,
  potAtorgarRol,
  potEditarRol,
  potEsborrarRol,
  potGestionarMembre,
  type Actor,
  type EntradaMotor,
  type MembreMotor,
} from "./parlament-permisos-motor";

const ROL_MOTOR_SELECT = { id: true, nom: true, sistema: true, prioritat: true, permisos: true, color: true } as const;

export const MEMBRE_MOTOR_SELECT = {
  id: true,
  userId: true,
  rolId: true,
  carrec: true,
  suspes: true,
  suspesMotiu: true,
  suspesAt: true,
  validDesde: true,
  validFins: true,
  ambit: true,
  createdAt: true,
  rol: { select: ROL_MOTOR_SELECT },
  rols: {
    select: { id: true, rolId: true, ambit: true, validDesde: true, validFins: true, rol: { select: ROL_MOTOR_SELECT } },
    orderBy: { createdAt: "asc" },
  },
  overrides: {
    select: {
      id: true, clau: true, efecte: true, nivell: true, ambit: true, validDesde: true, validFins: true, motiu: true,
      creatPerId: true, createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.ParlamentMembreSelect;

export type MembreMotorRow = Prisma.ParlamentMembreGetPayload<{ select: typeof MEMBRE_MOTOR_SELECT }>;

/**
 * Forma del motor a partir d'una fila. El rol principal (`rolId`) sempre hi
 * compta encara que no tingui fila a ParlamentMembreRol (dades anteriors a v2).
 */
export function membreMotorDesDeFila(row: MembreMotorRow): MembreMotor {
  const assignacions: MembreMotor["assignacions"] = row.rols.map((a) => ({
    id: a.id,
    rol: a.rol,
    ambit: a.ambit,
    validDesde: a.validDesde,
    validFins: a.validFins,
  }));
  if (!row.rols.some((a) => a.rolId === row.rolId)) assignacions.unshift({ id: null, rol: row.rol });
  return {
    id: row.id,
    suspes: row.suspes,
    ambit: row.ambit,
    validDesde: row.validDesde,
    validFins: row.validFins,
    assignacions,
    overrides: row.overrides,
  };
}

export async function carregaMembreMotor(espaiId: string, userId: string): Promise<MembreMotorRow | null> {
  return prisma.parlamentMembre.findUnique({ where: { espaiId_userId: { espaiId, userId } }, select: MEMBRE_MOTOR_SELECT });
}

export function entradaMotorMembre(row: MembreMotorRow | null, espaiActiu: boolean, ara: Date = new Date()): EntradaMotor {
  return { master: false, clioAdmin: false, espaiActiu, membre: row ? membreMotorDesDeFila(row) : null, ara };
}

// ─── DTO ──────────────────────────────────────────────────────────────────────

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

export function colorRol(v: unknown): ColorRol | null {
  return typeof v === "string" && (COLORS_ROL as readonly string[]).includes(v) ? (v as ColorRol) : null;
}

export function rolADTO(
  rol: {
    id: string; nom: string; descripcio: string | null; sistema: boolean; prioritat: number; color: string | null;
    plantilla: string | null; permisos: unknown; createdAt: Date; updatedAt: Date;
  },
  numMembres: number,
  actor: Actor
): RolDTO {
  return {
    id: rol.id,
    nom: rol.nom,
    descripcio: rol.descripcio,
    color: colorRol(rol.color),
    prioritat: rol.prioritat,
    sistema: rol.sistema,
    plantilla: rol.plantilla,
    permisos: permisosDeRol(rol),
    accionsPermeses: accionsDeRol(rol),
    numMembres,
    potEditar: potEditarRol(actor, rol),
    potEsborrar: potEsborrarRol(actor, rol),
    potAssignar: potAtorgarRol(actor, rol),
    createdAt: rol.createdAt.toISOString(),
    updatedAt: rol.updatedAt.toISOString(),
  };
}

export function overrideADTO(
  o: MembreMotorRow["overrides"][number],
  noms: Map<string, string | null>,
  ara: Date = new Date()
): OverrideDTO {
  return {
    id: o.id,
    clau: o.clau,
    efecte: o.efecte === "DENEGA" ? "DENEGA" : "PERMET",
    nivell: esNivellPermis(o.nivell) ? o.nivell : null,
    ambit: normalitzaAmbit(o.ambit),
    validDesde: iso(o.validDesde),
    validFins: iso(o.validFins),
    motiu: o.motiu,
    vigent: dinsVigencia(o.validDesde, o.validFins, ara),
    creatPer: o.creatPerId ? { id: o.creatPerId, nom: noms.get(o.creatPerId) ?? null } : null,
    createdAt: o.createdAt.toISOString(),
  };
}

export function assignacionsADTO(row: MembreMotorRow, ara: Date = new Date()): AssignacioRolDTO[] {
  const out: AssignacioRolDTO[] = row.rols.map((a) => ({
    id: a.id,
    rolId: a.rolId,
    rolNom: a.rol.nom,
    rolColor: colorRol(a.rol.color),
    ambit: normalitzaAmbit(a.ambit),
    validDesde: iso(a.validDesde),
    validFins: iso(a.validFins),
    vigent: dinsVigencia(a.validDesde, a.validFins, ara),
  }));
  if (!row.rols.some((a) => a.rolId === row.rolId)) {
    out.unshift({ id: null, rolId: row.rolId, rolNom: row.rol.nom, rolColor: colorRol(row.rol.color), ambit: null, validDesde: null, validFins: null, vigent: true });
  }
  return out;
}

/** Accions que té un membre (per a la guarda d'escalada en gestionar-lo). */
export function accionsDeMembre(row: MembreMotorRow, espaiActiu: boolean): Set<string> {
  // La guarda compara el que el membre podria tenir: ignora suspensió i vigència
  const ent = entradaMotorMembre({ ...row, suspes: false, validDesde: null, validFins: null }, espaiActiu);
  return calculaEfectius(ent).permeses;
}

export function membreADTO(
  row: MembreMotorRow & { user: { id: string; name: string | null; email: string | null } },
  opts: { espaiActiu: boolean; veuContacte: boolean; actor: Actor; ara?: Date }
): MembreDTO {
  const ara = opts.ara ?? new Date();
  const actiu = opts.espaiActiu && !row.suspes && dinsVigencia(row.validDesde, row.validFins, ara);
  return {
    id: row.id,
    user: { id: row.user.id, nom: row.user.name, email: opts.veuContacte ? row.user.email : null },
    carrec: row.carrec,
    rolId: row.rolId,
    rolNom: row.rol.nom,
    rols: assignacionsADTO(row, ara),
    ambit: normalitzaAmbit(row.ambit),
    validDesde: iso(row.validDesde),
    validFins: iso(row.validFins),
    suspes: row.suspes,
    suspesMotiu: row.suspesMotiu,
    suspesAt: iso(row.suspesAt),
    actiu,
    numOverrides: row.overrides.length,
    createdAt: row.createdAt.toISOString(),
    potEditar: potGestionarMembre(opts.actor, accionsDeMembre(row, opts.espaiActiu)),
  };
}

/** Rol principal d'una llista d'assignacions: el de més prioritat (empat: el primer). */
export function rolPrincipal<T extends { rolId: string; prioritat: number }>(llista: T[]): T | null {
  let best: T | null = null;
  for (const a of llista) if (!best || a.prioritat > best.prioritat) best = a;
  return best;
}

/** Àmbit per desar a la BD (Prisma.DbNull si no n'hi ha). */
export function ambitPerDesar(a: Ambit | null | undefined): Prisma.InputJsonValue | typeof Prisma.DbNull {
  const n = normalitzaAmbit(a);
  return n ? (n as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
}

/** Noms d'usuari per a ids (creadors d'overrides). */
export async function nomsUsuaris(ids: string[]): Promise<Map<string, string | null>> {
  const unics = Array.from(new Set(ids.filter(Boolean)));
  if (!unics.length) return new Map();
  const us = await prisma.user.findMany({ where: { id: { in: unics } }, select: { id: true, name: true } });
  return new Map(us.map((u) => [u.id, u.name]));
}

/** Nombre de membres de cada rol (rol principal o assignació addicional). */
export async function membresPerRol(espaiId: string): Promise<Map<string, number>> {
  const ms = await prisma.parlamentMembre.findMany({ where: { espaiId }, select: { rolId: true, rols: { select: { rolId: true } } } });
  const out = new Map<string, number>();
  for (const m of ms) {
    new Set([m.rolId, ...m.rols.map((r) => r.rolId)]).forEach((id) => out.set(id, (out.get(id) ?? 0) + 1));
  }
  return out;
}


/**
 * Entrada del motor per a un membre concret de l'espai (efectius d'altri,
 * explicador). Té en compte si l'usuari és administrador de Clio o MASTER.
 */
export async function entradaMotorDeMembre(
  espai: { id: string; actiu: boolean },
  membreId: string
): Promise<{ row: MembreMotorRow & { user: { id: string; name: string | null; email: string | null; role: import("@prisma/client").Role; municipiOnly: boolean; mcpOnly: boolean } }; entrada: EntradaMotor } | null> {
  const row = await prisma.parlamentMembre.findFirst({
    where: { id: membreId, espaiId: espai.id },
    select: { ...MEMBRE_MOTOR_SELECT, user: { select: { id: true, name: true, email: true, role: true, municipiOnly: true, mcpOnly: true } } },
  });
  if (!row) return null;
  const usuariClio = !row.user.municipiOnly && !row.user.mcpOnly;
  const clioAdmin = usuariClio && (row.user.role === "ADMIN" || row.user.role === "MASTER");
  return {
    row,
    entrada: {
      master: clioAdmin && row.user.role === "MASTER",
      clioAdmin,
      espaiActiu: espai.actiu,
      membre: usuariClio ? membreMotorDesDeFila(row) : null,
      ara: new Date(),
    },
  };
}

// ─── Àmbits → consultes ──────────────────────────────────────────────────────

/** Claus equivalents d'un òrgan (codi i sigla) per comprovar àmbits. */
export async function clausOrgan(espaiId: string, valor: string | null | undefined): Promise<string[]> {
  if (!valor) return [];
  const os = await prisma.parlamentOrgan.findMany({
    where: { espaiId, OR: [{ codi: valor }, { sigla: valor }, { nom: valor }] },
    select: { codi: true, sigla: true },
  });
  return Array.from(new Set([valor, ...os.flatMap((o) => [o.codi, o.sigla ?? ""])].filter(Boolean)));
}

/** Codis + sigles dels òrgans d'una llista de codis (els àmbits guarden codis). */
async function siglesDeCodis(espaiId: string, codis: string[]): Promise<string[]> {
  if (!codis.length) return [];
  const os = await prisma.parlamentOrgan.findMany({ where: { espaiId, codi: { in: codis } }, select: { codi: true, sigla: true } });
  return Array.from(new Set([...codis, ...os.map((o) => o.sigla ?? "").filter(Boolean)]));
}

function whereTipologia(prefixos: string[]): Prisma.ParlamentIniciativaWhereInput[] {
  return prefixos.map((p) => (p.length >= 3 ? { tipologia: p } : { tipologia: { startsWith: p } }));
}

/**
 * Restricció Prisma de les iniciatives segons l'àmbit efectiu d'una acció
 * (null = sense restricció). Les iniciatives sense òrgan queden fora si hi ha
 * restricció per òrgans.
 */
export async function whereIniciativesAmbit(
  espaiId: string,
  ambit: import("./parlament-permisos-contracte").AmbitEfectiu | null
): Promise<Prisma.ParlamentIniciativaWhereInput | null> {
  if (!ambit) return null;
  const and: Prisma.ParlamentIniciativaWhereInput[] = [];
  if (ambit.organs !== null) and.push({ organ: { in: await siglesDeCodis(espaiId, ambit.organs) } });
  if (ambit.tipologies !== null) and.push({ OR: whereTipologia(ambit.tipologies) });
  if (ambit.organsExclosos.length) and.push({ NOT: { organ: { in: await siglesDeCodis(espaiId, ambit.organsExclosos) } } });
  if (ambit.tipologiesExcloses.length) and.push({ NOT: { OR: whereTipologia(ambit.tipologiesExcloses) } });
  return and.length ? { AND: and } : null;
}
