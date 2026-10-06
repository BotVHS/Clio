/**
 * Control d'accés als espais parlamentaris — part amb BD. NOMÉS servidor.
 *
 * Regla general: ningú no té accés a un espai si no n'és membre
 * (ParlamentMembre). El nivell de cada funcionalitat el dona el rol del membre.
 * Els administradors de Clio poden GESTIONAR qualsevol espai (membres, rols,
 * configuració i auditoria), però no en veuen el contingut si no s'hi afegeixen.
 *
 * Independent del mòdul Municipi: no hi ha subdominis ni login propi; el
 * Parlament viu dins de Clio i només hi entren usuaris de Clio (mai comptes
 * exclusius de municipi ni comptes "només MCP").
 */

import type { Session } from "next-auth";
import type { EspaiParlamentari, Role } from "@prisma/client";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { audit } from "./audit-logger";
import { hasPermission } from "./permissions";
import { esAdminOMaster, esMaster } from "./roles";
import {
  canEnterParlament,
  canParlament,
  permisosEfectiusParlament,
  type ParlamentPermisos,
  type PermLevel,
  fullParlamentPermisos,
} from "./parlament-espai-permissions";

export { canParlament, canEnterParlament, canAssignRolParlament as canAssignRol } from "./parlament-espai-permissions";
export { rolPermisos, listUserEspaisParlament, createEspaiParlamentari } from "./parlament-espai-db";

export interface ParlamentUserLike {
  id: string;
  role: Role;
  municipiOnly?: boolean | null;
  mcpOnly?: boolean | null;
}

export interface ParlamentAccess {
  espai: EspaiParlamentari;
  membre: { id: string; rolId: string; rolNom: string; rolSistema: boolean; carrec: string } | null;
  /** Permisos efectius dins l'espai */
  permisos: ParlamentPermisos;
  /** Administrador de Clio: pot gestionar l'espai encara que no en sigui membre */
  clioAdmin: boolean;
}

/** Compte que pot fer servir el mòdul (usuari normal de Clio). */
export function esUsuariClio(user: ParlamentUserLike): boolean {
  return !user.municipiOnly && !user.mcpOnly;
}

/** Administrador de Clio de ple dret. */
export function isClioAdminParlament(user: ParlamentUserLike): boolean {
  return esAdminOMaster(user.role) && esUsuariClio(user);
}

/** Pot crear espais parlamentaris: admins de Clio o qui té el permís global «parlament» (EDIT). */
export async function potCrearEspaisParlament(user: ParlamentUserLike): Promise<boolean> {
  if (!esUsuariClio(user)) return false;
  if (isClioAdminParlament(user)) return true;
  return hasPermission(user.id, user.role, "parlament", "EDIT");
}

/** Usuari de la sessió amb els flags de restricció llegits de la BD (decisió de seguretat). */
export async function currentParlamentUser(session: Session): Promise<ParlamentUserLike> {
  const u = await prisma.user
    .findUnique({ where: { id: session.user.id }, select: { role: true, municipiOnly: true, mcpOnly: true } })
    .catch(() => null);
  return {
    id: session.user.id,
    role: u?.role ?? session.user.role,
    municipiOnly: u?.municipiOnly ?? session.user.municipiOnly ?? false,
    mcpOnly: u?.mcpOnly ?? session.user.mcpOnly ?? false,
  };
}

/** Resol l'accés d'un usuari a l'espai `slug`. Retorna null si l'espai no existeix. */
export async function getParlamentAccess(user: ParlamentUserLike, slug: string): Promise<ParlamentAccess | null> {
  const espai = await prisma.espaiParlamentari.findUnique({ where: { slug } });
  if (!espai) return null;

  // Comptes restringits (municipi, MCP): mai, encara que hi constin com a membres
  const membre = esUsuariClio(user)
    ? await prisma.parlamentMembre.findUnique({
        where: { espaiId_userId: { espaiId: espai.id, userId: user.id } },
        select: { id: true, rolId: true, carrec: true, rol: { select: { nom: true, sistema: true, permisos: true } } },
      })
    : null;

  const clioAdmin = isClioAdminParlament(user);
  return {
    espai,
    membre: membre
      ? { id: membre.id, rolId: membre.rolId, rolNom: membre.rol.nom, rolSistema: membre.rol.sistema, carrec: membre.carrec }
      : null,
    // MASTER: tot, al nivell màxim (també el contingut, sense ser-ne membre)
    permisos: esMaster(user.role) && clioAdmin
      ? fullParlamentPermisos()
      : permisosEfectiusParlament({ rol: membre?.rol ?? null, espaiActiu: espai.actiu, clioAdmin }),
    clioAdmin,
  };
}

type ParlamentApiResult =
  | { ok: true; session: Session; access: ParlamentAccess }
  | { ok: false; response: Response };

/**
 * Guard per a les rutes /api/parlament/espais/[slug]/...
 *
 *   const r = await requireParlamentApi(params.slug, "tauler", "VIEW");
 *   if (!r.ok) return r.response;
 *
 * Respon 404 (i no 403) quan l'usuari no és membre, per no revelar quins espais existeixen.
 */
export async function requireParlamentApi(
  slug: string,
  /** Funcionalitat requerida, o llista d'alternatives [clau, nivell] (n'hi ha prou amb una) */
  key: string | Array<[string, PermLevel]>,
  min: PermLevel = "VIEW"
): Promise<ParlamentApiResult> {
  const checks: Array<[string, PermLevel]> = typeof key === "string" ? [[key, min]] : key;
  const session = await auth();
  if (!session?.user) {
    return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  }
  const user = await currentParlamentUser(session);
  const access = await getParlamentAccess(user, slug);

  if (!access || !canEnterParlament(access)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PARLAMENT_ACCESS_DENIED",
      resource: "EspaiParlamentari",
      resourceId: access?.espai.id ?? slug,
      details: {
        checks: descriuChecks(checks),
        reason: access ? "NOT_MEMBER" : "NOT_FOUND",
        slug,
        ...(access ? { espaiId: access.espai.id } : {}),
      },
      ...(await metaPeticio()),
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return { ok: false, response: errorResponse("Espai parlamentari no trobat", "NOT_FOUND", 404) };
  }

  if (!checks.some(([k, m]) => canParlament(access, k, m))) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PARLAMENT_ACCESS_DENIED",
      resource: "EspaiParlamentari",
      resourceId: access.espai.id,
      details: { checks: descriuChecks(checks), reason: "PERMISSION", espaiId: access.espai.id, slug },
      ...(await metaPeticio()),
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return {
      ok: false,
      response: errorResponse(
        checks.every(([, m]) => m === "EDIT") ? "No tens permís d'edició per a aquesta funcionalitat de l'espai" : "No tens accés a aquesta funcionalitat de l'espai",
        "FORBIDDEN",
        403
      ),
    };
  }

  return { ok: true, session, access };
}

function descriuChecks(checks: Array<[string, PermLevel]>): string {
  return checks.map(([k, m]) => `${k}:${m}`).join("|");
}

async function metaPeticio(): Promise<{ ipAddress: string | null; userAgent: string | null }> {
  try {
    const { headers } = await import("next/headers");
    const h = headers();
    const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    return { ipAddress: ip, userAgent: h.get("user-agent")?.slice(0, 512) ?? null };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

/** Ruta base de les pàgines d'un espai. */
export function parlamentBasePath(slug: string): string {
  return `/parlament/${slug}`;
}
