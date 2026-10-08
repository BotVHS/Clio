/**
 * Programa electoral — control d'accés. NOMÉS servidor.
 *
 * El programa pertany a un espai municipal (EspaiMunicipal): hi accedeixen els
 * membres de l'espai segons els permisos `programa*` del seu rol
 * (lib/municipi-permissions.ts). L'Actor es construeix a partir de
 * requireMunicipiApi() (web) o de getMunicipiAccess() (MCP), de manera que
 * aquí només cal comprovar que cada programa, punt o element és del mateix
 * espai i traduir els permisos a capacitats.
 *
 * Un recurs d'un altre espai respon NOT_FOUND (no revelem que existeix).
 */

import type { Role } from "@prisma/client";
import { prisma } from "../prisma";
import { getEffectivePermissions } from "../permissions";
import { municipiLevelAtLeast, type MunicipiPermisos } from "../municipi-permissions";
import type { PermLevel } from "../permissions-catalog";
import type { OrigenT } from "./constants";
import type { Capacitats, ProgramaConfiguracio } from "./types";

export interface Actor {
  userId: string;
  email: string;
  nom: string;
  role: Role;
  /** Canal de l'acció: MANUAL (web), MCP o IA */
  via: Extract<OrigenT, "MANUAL" | "MCP" | "IA">;
  /** Espai municipal on actua (el resol requireMunicipiApi / getMunicipiAccess) */
  espai: { id: string; slug: string; nom: string };
  /** Permisos efectius dins l'espai */
  permisos: MunicipiPermisos;
  /** Compte exclusiu de municipi: sense accés al corpus ni al contingut de Clio */
  municipiOnly: boolean;
  /** Nom del client MCP / clau (traçabilitat) */
  clientNom?: string | null;
  apiKeyId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type ProgramaErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "BAD_INPUT"
  | "CONFLICTE"
  | "PUNT_BLOQUEJAT"
  | "TRANSICIO_INVALIDA";

const STATUS: Record<ProgramaErrorCode, number> = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  BAD_INPUT: 400,
  CONFLICTE: 409,
  PUNT_BLOQUEJAT: 409,
  TRANSICIO_INVALIDA: 409,
};

export class ProgramaError extends Error {
  constructor(message: string, public code: ProgramaErrorCode, public extra?: Record<string, unknown>) {
    super(message);
  }
  get status(): number {
    return STATUS[this.code];
  }
}

export interface AccesPrograma {
  programaId: string;
  capacitats: Capacitats;
}

function pot(actor: Actor, key: string, min: PermLevel = "EDIT"): boolean {
  return municipiLevelAtLeast(actor.permisos[key], min);
}

/** Capacitats al mòdul a partir dels permisos de l'espai. */
export function calculaCapacitats(actor: Actor, opts: { configuracio?: ProgramaConfiguracio | null; programaTancat?: boolean } = {}): Capacitats {
  const editar = pot(actor, "programa");
  const gestionar = editar && pot(actor, "programa.gestionar");
  const aprovar = editar && (pot(actor, "programa.aprovar") || (gestionar && !!opts.configuracio?.coordinadorPotAprovar));
  const caps: Capacitats = {
    veure: pot(actor, "programa", "VIEW"),
    contribuir: editar,
    editar,
    gestionar,
    revisar: gestionar || aprovar,
    aprovar,
    eliminar: editar && pot(actor, "programa.eliminar"),
    ia: editar && pot(actor, "programa.ia"),
    exportar: pot(actor, "programa", "VIEW"),
  };
  // Programa publicat o arxivat: només lectura (la coordinació en pot canviar l'estat)
  if (opts.programaTancat) {
    caps.contribuir = false;
    caps.editar = false;
    caps.ia = false;
    caps.eliminar = false;
    caps.aprovar = false;
    caps.revisar = false;
  }
  return caps;
}

/** Comprova l'accés de l'actor al mòdul (sense programa concret). */
export function exigeixModul(actor: Actor): void {
  if (!pot(actor, "programa", "VIEW")) throw new ProgramaError("No tens accés al programa electoral d'aquest municipi", "FORBIDDEN");
}

/**
 * Resol l'accés de l'actor a un programa. Llença NOT_FOUND si el programa no
 * existeix o és d'un altre espai.
 */
export async function resolAcces(actor: Actor, programaId: string): Promise<AccesPrograma> {
  exigeixModul(actor);
  const programa = await prisma.programaElectoral.findUnique({
    where: { id: programaId },
    select: { id: true, espaiId: true, estat: true, configuracio: true },
  });
  if (!programa || programa.espaiId !== actor.espai.id) throw new ProgramaError("Programa no trobat", "NOT_FOUND");
  const capacitats = calculaCapacitats(actor, {
    configuracio: programa.configuracio as ProgramaConfiguracio | null,
    programaTancat: programa.estat === "PUBLICAT" || programa.estat === "ARXIVAT",
  });
  return { programaId, capacitats };
}

export function exigeix(acces: AccesPrograma, cap: keyof Capacitats, missatge?: string): void {
  if (!acces.capacitats[cap]) {
    const defecte: Record<keyof Capacitats, string> = {
      veure: "No tens accés a aquest programa",
      contribuir: "El teu rol no permet fer aportacions al programa",
      editar: "El teu rol no permet editar el programa",
      gestionar: "Cal el permís «Coordinar el programa»",
      revisar: "Cal el permís «Coordinar el programa» o «Aprovar (cap de llista)»",
      aprovar: "Només el cap de llista (permís «Aprovar») pot aprovar",
      eliminar: "No tens permís per eliminar",
      ia: "No tens accés a l'assistent IA del programa",
      exportar: "No tens permís per exportar documents del programa",
    };
    throw new ProgramaError(missatge ?? defecte[cap], "FORBIDDEN");
  }
}

/** Pot crear programes (coordinació). */
export function potCrearPrograma(actor: Actor): boolean {
  return pot(actor, "programa") && pot(actor, "programa.gestionar");
}

/**
 * Permisos globals de Clio de l'actor (per vincular contingut de Clio: premsa,
 * intervencions...). Buit per als comptes exclusius de municipi.
 */
const permCache = new WeakMap<Actor, Promise<Record<string, PermLevel>>>();
export function permisosClio(actor: Actor): Promise<Record<string, PermLevel>> {
  if (actor.municipiOnly) return Promise.resolve({});
  let p = permCache.get(actor);
  if (!p) {
    p = getEffectivePermissions(actor.userId, actor.role);
    permCache.set(actor, p);
  }
  return p;
}

/** Resol el programaId d'un punt de l'espai de l'actor (NOT_FOUND si no existeix o és d'un altre espai). */
export async function programaDelPunt(puntId: string, actor?: Actor): Promise<string> {
  const p = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { programaId: true, programa: { select: { espaiId: true } } } });
  if (!p || (actor && p.programa.espaiId !== actor.espai.id)) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  return p.programaId;
}

export async function programaDeElement(elementId: string, actor?: Actor): Promise<string> {
  const e = await prisma.programaElement.findUnique({ where: { id: elementId }, select: { programaId: true, programa: { select: { espaiId: true } } } });
  if (!e || (actor && e.programa.espaiId !== actor.espai.id)) throw new ProgramaError("Element no trobat", "NOT_FOUND");
  return e.programaId;
}
