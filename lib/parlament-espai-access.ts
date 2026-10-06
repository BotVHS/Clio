/**
 * Control d'accés als espais parlamentaris — part amb BD. NOMÉS servidor.
 *
 * Regla general: ningú no té accés a un espai si no n'és membre vigent i no
 * suspès (ParlamentMembre). Els permisos (v2, per acció i amb àmbits) els
 * calcula el motor pur lib/parlament-permisos-motor.ts a partir dels rols
 * assignats (ParlamentMembreRol), les excepcions (ParlamentPermisOverride),
 * l'àmbit i la vigència. Catàleg i tipus: lib/parlament-permisos-contracte.ts.
 * Els administradors de Clio poden GESTIONAR qualsevol espai (membres, rols,
 * configuració, auditoria i sincronització), però no en veuen el contingut si
 * no s'hi afegeixen; MASTER ho pot tot.
 *
 * Rutes: requireParlamentApi(slug, "accio") / potParlament(access, "accio", { organ })
 * / denegaForaAmbit(...). La forma antiga (clau, nivell) es tradueix a accions.
 *
 * Independent del mòdul Municipi: el Parlament viu dins de Clio i només hi
 * entren usuaris de Clio (mai comptes exclusius de municipi ni "només MCP").
 */

import type { Session } from "next-auth";
import type { EspaiParlamentari, Role } from "@prisma/client";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { audit } from "./audit-logger";
import { hasPermission } from "./permissions";
import { esAdminOMaster, esMaster } from "./roles";
import type { PermLevel, ParlamentPermisos } from "./parlament-espai-permissions";
import { ACCIO_PER_CLAU, type AmbitEfectiu, type ContextPermis } from "./parlament-permisos-contracte";
import {
  accioDeLegacy,
  avaluaAccio,
  calculaEfectius,
  efectiusADTO,
  explicaAccio,
  legacyDesDeEfectius,
  potAtorgarRol,
  type Actor,
  type EntradaMotor,
  type PermisosEfectius,
} from "./parlament-permisos-motor";
import { carregaMembreMotor, membreMotorDesDeFila } from "./parlament-permisos-db";

export { rolPermisos, listUserEspaisParlament, createEspaiParlamentari } from "./parlament-espai-db";

export interface ParlamentUserLike {
  id: string;
  role: Role;
  municipiOnly?: boolean | null;
  mcpOnly?: boolean | null;
}

export interface ParlamentAccess {
  espai: EspaiParlamentari;
  membre: {
    id: string;
    /** Rol principal (el de més prioritat) */
    rolId: string;
    rolNom: string;
    rolSistema: boolean;
    carrec: string;
    /** Noms de tots els rols vigents */
    rols: string[];
    suspes: boolean;
  } | null;
  /** Compatibilitat: mapa antic clau → NONE|VIEW|EDIT derivat de les accions */
  permisos: ParlamentPermisos;
  /** Administrador de Clio: pot gestionar l'espai encara que no en sigui membre */
  clioAdmin: boolean;
  master: boolean;
  /** Entrada del motor (per avaluar amb context i explicar) */
  motor: EntradaMotor;
  /** Permisos efectius v2 (accions permeses i àmbits) */
  efectius: PermisosEfectius;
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
  const row = esUsuariClio(user) ? await carregaMembreMotor(espai.id, user.id) : null;

  const clioAdmin = isClioAdminParlament(user);
  const master = esMaster(user.role) && clioAdmin;
  const ara = new Date();
  const motor: EntradaMotor = { master, clioAdmin, espaiActiu: espai.actiu, membre: row ? membreMotorDesDeFila(row) : null, ara };
  const efectius = calculaEfectius(motor);
  return {
    espai,
    membre: row
      ? {
          id: row.id,
          rolId: row.rolId,
          rolNom: row.rol.nom,
          rolSistema: row.rol.sistema,
          carrec: row.carrec,
          rols: Array.from(new Set([row.rol.nom, ...row.rols.map((a) => a.rol.nom)])),
          suspes: row.suspes,
        }
      : null,
    permisos: legacyDesDeEfectius(efectius.permeses) as ParlamentPermisos,
    clioAdmin,
    master,
    motor,
    efectius,
  };
}

// ─── Comprovacions ───────────────────────────────────────────────────────────

type AccessPerms = Pick<ParlamentAccess, "efectius" | "motor">;

/**
 * Pot fer `accio` ("iniciatives.seguir")? Amb `ctx` (òrgan/tipologia de
 * l'objecte) es comprova també l'àmbit; sense, n'hi ha prou que sigui permesa
 * en algun àmbit (per filtrar, `ambitParlament`).
 */
export function potParlament(access: AccessPerms, accio: string, ctx?: ContextPermis): boolean {
  if (!access.efectius.permeses.has(accio)) return false;
  if (!ctx || !access.efectius.ambits[accio]) return true;
  return avaluaAccio(access.motor, accio, ctx).permes;
}

/** Àmbit efectiu d'una acció permesa (null = sense restricció). */
export function ambitParlament(access: AccessPerms, accio: string): AmbitEfectiu | null {
  return access.efectius.ambits[accio] ?? null;
}

/** Pot fer alguna de les accions sobre un objecte d'aquest òrgan (claus: codi, sigla...)? */
export function potSobreOrgan(access: AccessPerms, accions: string[], organ: Array<string | null | undefined>, tipologia?: string | null): boolean {
  const claus = organ.filter((x): x is string => !!x);
  return accions.some((a) => potParlament(access, a, { organ: claus, ...(tipologia ? { tipologia } : {}) }));
}

/**
 * Comprovació d'àmbit sobre un objecte concret, un cop passat el guard de la
 * ruta. Retorna null si és permès o la resposta 403 (auditada) si no.
 */
export async function denegaForaAmbit(
  perm: { session: Session; access: ParlamentAccess },
  accions: string | string[],
  ctx: ContextPermis
): Promise<Response | null> {
  const llista = typeof accions === "string" ? [accions] : accions;
  if (llista.some((a) => potParlament(perm.access, a, ctx))) return null;
  await audit({
    userId: perm.session.user.id,
    userEmail: perm.session.user.email,
    action: "PARLAMENT_ACCESS_DENIED",
    resource: "EspaiParlamentari",
    resourceId: perm.access.espai.id,
    details: {
      checks: llista.join("|"),
      reason: "AMBIT",
      ...(ctx.organ ? { organ: (Array.isArray(ctx.organ) ? ctx.organ.join(",") : String(ctx.organ)).slice(0, 60) } : {}),
      ...(ctx.tipologia ? { tipologia: String(ctx.tipologia).slice(0, 20) } : {}),
      espaiId: perm.access.espai.id,
      slug: perm.access.espai.slug,
    },
    espaiId: perm.access.espai.id,
    ...(await metaPeticio()),
    outcome: "FAILURE",
    severity: "WARN",
  }).catch(() => null);
  return errorResponse("Aquest contingut és fora del teu àmbit dins de l'espai", "FORBIDDEN", 403);
}

/** Compatibilitat: comprovació antiga (clau, nivell) traduïda a l'acció equivalent. */
export function canParlament(access: AccessPerms, key: string, min: PermLevel = "VIEW"): boolean {
  const accio = accioDeLegacy(key, min);
  return !!accio && potParlament(access, accio);
}

/** Cert si l'usuari pot entrar a l'espai (membre vigent i no suspès d'un espai actiu, o admin de Clio). */
export function canEnterParlament(access: Pick<ParlamentAccess, "efectius">): boolean {
  return access.efectius.entrar;
}

/** Actor per a la guarda d'escalada. */
export function actorDe(access: Pick<ParlamentAccess, "master" | "clioAdmin" | "efectius">): Actor {
  return { master: access.master, clioAdmin: access.clioAdmin, efectius: access.efectius };
}

/** Compatibilitat: pot assignar aquest rol (no dona res que no tingui)? */
export function canAssignRol(access: ParlamentAccess, rol: { sistema: boolean; permisos: unknown }): boolean {
  return potAtorgarRol(actorDe(access), rol);
}

export function efectiusDTO(access: Pick<ParlamentAccess, "efectius">) {
  return efectiusADTO(access.efectius);
}

export { explicaAccio };

// ─── Guard de les rutes ──────────────────────────────────────────────────────

type ParlamentApiResult =
  | { ok: true; session: Session; access: ParlamentAccess }
  | { ok: false; response: Response };

/** Una acció ("tauler.moure") o, per compatibilitat, una clau antiga amb nivell. */
export type ParlamentCheck = string | [string, PermLevel];

function resolCheck(c: ParlamentCheck, minDefecte: PermLevel): string | null {
  const [k, m] = typeof c === "string" ? [c, minDefecte] : c;
  return accioDeLegacy(k, m);
}

/**
 * Guard per a les rutes /api/parlament/espais/[slug]/...
 *
 *   const r = await requireParlamentApi(params.slug, "tauler.moure");
 *   const r = await requireParlamentApi(params.slug, ["plens.veure", "agenda.veure"]); // n'hi ha prou amb una
 *   const r = await requireParlamentApi(params.slug, "comissions.veure", { organ: codi }); // amb àmbit
 *   if (!r.ok) return r.response;
 *
 * Compatibilitat: també accepta la forma antiga (clau, nivell) o [[clau, nivell], ...].
 * Respon 404 (i no 403) quan l'usuari no és membre, per no revelar quins espais existeixen.
 */
export async function requireParlamentApi(
  slug: string,
  checks: ParlamentCheck | ParlamentCheck[],
  minOrCtx: PermLevel | ContextPermis = "VIEW"
): Promise<ParlamentApiResult> {
  const min: PermLevel = typeof minOrCtx === "string" ? minOrCtx : "VIEW";
  const ctx: ContextPermis | undefined = typeof minOrCtx === "object" ? minOrCtx : undefined;
  const llista: ParlamentCheck[] = typeof checks === "string" || (Array.isArray(checks) && checks.length === 2 && typeof checks[0] === "string" && typeof checks[1] === "string" && !(checks[1] as string).includes(".") && ["NONE", "VIEW", "EDIT"].includes(checks[1] as string))
    ? [checks as ParlamentCheck]
    : (checks as ParlamentCheck[]);
  const accions = llista.map((c) => resolCheck(c, min));
  const valides = accions.filter((a): a is string => !!a && a in ACCIO_PER_CLAU);
  if (valides.length !== accions.length) {
    console.error("[parlament] requireParlamentApi: comprovació desconeguda", llista);
  }

  const session = await auth();
  if (!session?.user) {
    return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  }
  const user = await currentParlamentUser(session);
  const access = await getParlamentAccess(user, slug);

  if (!access || !canEnterParlament(access)) {
    const reason = !access ? "NOT_FOUND" : !access.membre ? "NOT_MEMBER" : access.membre.suspes ? "SUSPES" : !access.espai.actiu ? "ESPAI_INACTIU" : "FORA_DE_VIGENCIA";
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PARLAMENT_ACCESS_DENIED",
      resource: "EspaiParlamentari",
      resourceId: access?.espai.id ?? slug,
      details: { checks: valides.join("|"), reason, slug, ...(access ? { espaiId: access.espai.id } : {}) },
      ...(access ? { espaiId: access.espai.id } : {}),
      ...(await metaPeticio()),
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return { ok: false, response: errorResponse("Espai parlamentari no trobat", "NOT_FOUND", 404) };
  }

  // Llista buida: n'hi ha prou amb poder entrar a l'espai (requireParlamentEntrada)
  if (llista.length > 0 && !valides.some((a) => potParlament(access, a, ctx))) {
    const motiu = valides[0] ? explicaAccio(access.motor, valides[0], ctx) : null;
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PARLAMENT_ACCESS_DENIED",
      resource: "EspaiParlamentari",
      resourceId: access.espai.id,
      details: {
        checks: valides.join("|") || "desconeguda",
        reason: ctx && valides.some((a) => potParlament(access, a)) ? "AMBIT" : "PERMISSION",
        ...(ctx?.organ ? { organ: String(ctx.organ).slice(0, 60) } : {}),
        ...(ctx?.tipologia ? { tipologia: String(ctx.tipologia).slice(0, 20) } : {}),
        ...(motiu ? { motiu: motiu.passos[motiu.passos.length - 1]?.tipus ?? null } : {}),
        espaiId: access.espai.id,
        slug,
      },
      espaiId: access.espai.id,
      ...(await metaPeticio()),
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    const nomesLectura = valides.every((a) => ACCIO_PER_CLAU[a].nivellMinim !== "VEURE");
    return {
      ok: false,
      response: errorResponse(
        ctx && valides.some((a) => potParlament(access, a))
          ? "Aquest contingut és fora del teu àmbit dins de l'espai"
          : nomesLectura
            ? "No tens permís per fer aquesta acció en aquest espai"
            : "No tens accés a aquesta funcionalitat de l'espai",
        "FORBIDDEN",
        403
      ),
    };
  }

  return { ok: true, session, access };
}

/** Guard per a rutes que només demanen poder entrar a l'espai (catàleg, permisos propis). */
export async function requireParlamentEntrada(slug: string): Promise<ParlamentApiResult> {
  return requireParlamentApi(slug, []);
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
