/**
 * Control d'accés als espais municipals — part amb BD. NOMÉS servidor.
 *
 * Regla general: ningú no té accés a un municipi si no n'és membre
 * (MunicipiMembre). El nivell de cada funcionalitat el dona el rol del membre.
 *
 * Excepció acotada: els administradors de Clio (rol ADMIN, compte no exclusiu)
 * poden GESTIONAR qualsevol espai (usuaris, rols i permisos) des de /admin,
 * però no en veuen el contingut (decrets) si no s'hi afegeixen com a membres.
 * Els MASTER (vegeu lib/roles.ts) hi tenen accés complet sense ser-ne membres.
 */

import type { Session } from "next-auth";
import type { EspaiMunicipal, Prisma, Role } from "@prisma/client";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { audit } from "./audit-logger";
import { hasPermission } from "./permissions";
import { rolPermisos } from "./municipi-db";
import { esAdminOMaster, esMaster } from "./roles";
import {
  emptyMunicipiPermisos,
  fullMunicipiPermisos,
  municipiLevelAtLeast,
  municipiSlugFromHost,
  parseMunicipiBaseHosts,
  type MunicipiPermisos,
  type PermLevel,
} from "./municipi-permissions";

export { rolPermisos, listUserEspais, espaisAmbPermis, createEspaiMunicipal } from "./municipi-db";

export interface MunicipiUserLike {
  id: string;
  role: Role;
  municipiOnly?: boolean | null;
}

export interface MunicipiAccess {
  espai: EspaiMunicipal;
  membre: { id: string; rolId: string; rolNom: string; rolSistema: boolean } | null;
  /** Permisos efectius dins l'espai */
  permisos: MunicipiPermisos;
  /** Administrador de Clio: pot gestionar usuaris/rols encara que no sigui membre */
  clioAdmin: boolean;
}

/** Administrador de Clio de ple dret (mai un compte exclusiu de municipi). */
export function isClioAdmin(user: MunicipiUserLike): boolean {
  return esAdminOMaster(user.role) && !user.municipiOnly;
}

/** MASTER (compte no exclusiu): accés complet a tots els espais, encara que no en sigui membre. */
export function isMasterMunicipi(user: MunicipiUserLike): boolean {
  return esMaster(user.role) && !user.municipiOnly;
}

/**
 * Resol l'accés d'un usuari a l'espai `slug`. Retorna null si l'espai no existeix.
 * Un espai desactivat no dona accés a ningú (excepte la gestió dels admins de Clio).
 */
export async function getMunicipiAccess(user: MunicipiUserLike, slug: string): Promise<MunicipiAccess | null> {
  const espai = await prisma.espaiMunicipal.findUnique({ where: { slug } });
  if (!espai) return null;

  const membre = await prisma.municipiMembre.findUnique({
    where: { espaiId_userId: { espaiId: espai.id, userId: user.id } },
    select: { id: true, rolId: true, rol: { select: { nom: true, sistema: true, permisos: true } } },
  });

  const clioAdmin = isClioAdmin(user);
  let permisos: MunicipiPermisos = membre && espai.actiu ? rolPermisos(membre.rol) : emptyMunicipiPermisos();
  if (clioAdmin) {
    // Gestió sempre; el contingut només si n'és membre
    permisos = { ...permisos, membres: "EDIT", permisos: "EDIT", auditoria: "VIEW" };
  }
  // MASTER: tot, al nivell màxim (també el contingut, sense ser-ne membre)
  if (isMasterMunicipi(user)) permisos = fullMunicipiPermisos();

  return {
    espai,
    membre: membre
      ? { id: membre.id, rolId: membre.rolId, rolNom: membre.rol.nom, rolSistema: membre.rol.sistema }
      : null,
    permisos,
    clioAdmin,
  };
}

export function canMunicipi(access: MunicipiAccess, key: string, min: PermLevel = "VIEW"): boolean {
  return municipiLevelAtLeast(access.permisos[key], min);
}

/** Cert si l'usuari pot entrar a l'espai (membre d'un espai actiu, o admin de Clio per gestionar-lo). */
export function canEnterMunicipi(access: MunicipiAccess): boolean {
  return (!!access.membre && access.espai.actiu) || access.clioAdmin;
}

type MunicipiApiResult =
  | { ok: true; session: Session; access: MunicipiAccess }
  | { ok: false; response: Response };

/**
 * Guard per a les rutes /api/municipi/[slug]/...
 *
 *   const r = await requireMunicipiApi(params.slug, "decrets", "VIEW");
 *   if (!r.ok) return r.response;
 *
 * Respon 404 (i no 403) quan l'usuari no és membre, per no revelar quins
 * municipis existeixen a qui no hi té accés.
 */
export async function requireMunicipiApi(
  slug: string,
  /** Funcionalitat requerida, o llista d'alternatives [clau, nivell] (n'hi ha prou amb una) */
  key: string | Array<[string, PermLevel]>,
  min: PermLevel = "VIEW"
): Promise<MunicipiApiResult> {
  const checks: Array<[string, PermLevel]> = typeof key === "string" ? [[key, min]] : key;
  const session = await auth();
  if (!session?.user) {
    return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  }
  const user = await currentMunicipiUser(session);
  const access = await getMunicipiAccess(user, slug);

  if (!access || !canEnterMunicipi(access)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MUNICIPI_ACCESS_DENIED",
      resource: "EspaiMunicipal",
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
    return { ok: false, response: errorResponse("Municipi no trobat", "NOT_FOUND", 404) };
  }

  if (!checks.some(([k, m]) => canMunicipi(access, k, m))) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MUNICIPI_ACCESS_DENIED",
      resource: "EspaiMunicipal",
      resourceId: access.espai.id,
      details: { checks: descriuChecks(checks), reason: "PERMISSION", espaiId: access.espai.id, slug },
      ...(await metaPeticio()),
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return {
      ok: false,
      response: errorResponse(
        checks.every(([, m]) => m === "EDIT") ? "No tens permís d'edició per a aquesta funcionalitat del municipi" : "No tens accés a aquesta funcionalitat del municipi",
        "FORBIDDEN",
        403
      ),
    };
  }

  return { ok: true, session, access };
}

/** "plens:EDIT|decrets:VIEW" — audit() redueix les llistes a la longitud i es perdria el permís demanat. */
function descriuChecks(checks: Array<[string, PermLevel]>): string {
  return checks.map(([k, m]) => `${k}:${m}`).join("|");
}

/** IP i User-Agent de la petició en curs (rutes de l'API), sense dependre del NextRequest. */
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

/**
 * Usuari de la sessió amb el flag municipiOnly llegit de la BD (el del JWT es
 * revalida cada 60 s; aquí la decisió és de seguretat i es vol a l'instant).
 */
export async function currentMunicipiUser(session: Session): Promise<MunicipiUserLike> {
  const u = await prisma.user
    .findUnique({ where: { id: session.user.id }, select: { role: true, municipiOnly: true } })
    .catch(() => null);
  return {
    id: session.user.id,
    role: u?.role ?? session.user.role,
    municipiOnly: u?.municipiOnly ?? session.user.municipiOnly ?? false,
  };
}

/**
 * Pot `access` assignar (o treure) el rol amb aquests permisos? Qui gestiona
 * rols i permisos (o un admin de Clio) sí; qui només gestiona usuaris, només
 * rols que no superin els seus propis permisos (evita autoescalades).
 */
export function canAssignRol(access: MunicipiAccess, rol: { sistema: boolean; permisos: Prisma.JsonValue }): boolean {
  if (access.clioAdmin || canMunicipi(access, "permisos", "EDIT")) return true;
  const target = rolPermisos(rol);
  return Object.keys(target).every((k) => municipiLevelAtLeast(access.permisos[k], target[k]));
}

type AdminResult = { ok: true; session: Session } | { ok: false; response: Response };

/** Gestió global d'espais municipals (/admin → Municipis): només administradors de Clio. */
export async function requireClioAdminApi(): Promise<AdminResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  const user = await currentMunicipiUser(session);
  if (!isClioAdmin(user)) {
    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "PERMISSION_DENIED", resource: "EspaiMunicipal",
      details: { reason: "NOT_CLIO_ADMIN" }, outcome: "FAILURE", severity: "WARN",
    }).catch(() => null);
    return { ok: false, response: errorResponse("No autoritzat", "FORBIDDEN", 403) };
  }
  return { ok: true, session };
}

/**
 * Prefix de les rutes de pàgina d'un espai per a la petició actual: "" si
 * s'hi accedeix pel subdomini del municipi, "/municipi/{slug}" si no.
 */
export async function municipiBasePath(slug: string): Promise<string> {
  const { headers } = await import("next/headers");
  const h = headers();
  const hostSlug = municipiSlugFromHost(
    h.get("x-forwarded-host") ?? h.get("host"),
    parseMunicipiBaseHosts(process.env.MUNICIPI_BASE_HOSTS)
  );
  return hostSlug === slug ? "" : `/municipi/${slug}`;
}

/**
 * L'"Analista del partit" creua els decrets amb el corpus intern de Clio
 * (intervencions i propostes). Només hi té accés qui pot veure aquest corpus a
 * Clio: mai un compte exclusiu de municipi, per molts permisos que tingui dins
 * de l'espai.
 */
export async function potVeureCorpusClio(user: MunicipiUserLike): Promise<boolean> {
  if (user.municipiOnly) return false;
  const [intervencions, propostes] = await Promise.all([
    hasPermission(user.id, user.role, "intervencions", "VIEW"),
    hasPermission(user.id, user.role, "propostes-resolucio", "VIEW"),
  ]);
  return intervencions && propostes;
}

/** Treu d'una anàlisi desada la part que prové del corpus de Clio (síntesi i cites). */
export function analisiSenseCorpus<T>(analisi: T): T {
  if (!analisi || typeof analisi !== "object" || !("preguntes" in analisi)) return analisi;
  const a = analisi as unknown as { preguntes?: unknown };
  if (!Array.isArray(a.preguntes)) return analisi;
  return {
    ...(analisi as object),
    preguntes: a.preguntes.map((p) =>
      p && typeof p === "object" ? { ...(p as object), respostaPartit: null, cites: [] } : p
    ),
    corpusOcult: true,
  } as T;
}
