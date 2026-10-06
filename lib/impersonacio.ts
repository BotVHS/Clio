/**
 * Impersonació (MASTER veu Clio com un altre usuari) — part pura, sense BD.
 * S'usa al middleware (Edge), al callback de sessió (auth.config.ts), al
 * servidor (lib/impersonacio-server.ts) i als tests.
 *
 * Model de seguretat (vegeu també lib/auth.ts):
 *  - L'estat autoritatiu és a la BD, a la UserSession del login del MASTER
 *    (impersonantUserId + impersonacioExpiraAt). El JWT en porta una còpia
 *    (`token.imp`) que el callback jwt() revalida contra la BD: si no coincideix,
 *    ha caducat o el MASTER ja no ho és, s'esborra.
 *  - La impersonació només s'aplica si la cookie I la BD hi coincideixen: una
 *    cookie antiga sense `imp` mai veu l'usuari impersonat, de manera que el
 *    middleware (que només veu la cookie) sempre sap si s'està impersonant i hi
 *    pot bloquejar les accions sensibles de forma centralitzada.
 *  - Tota comprovació de permisos usa l'usuari EFECTIU: el callback de sessió
 *    posa a session.user l'id, rol i restriccions de l'usuari impersonat, i
 *    `session.user.impersonador` identifica el MASTER real.
 */

import { esMaster } from "./roles";

/** Durada màxima d'una impersonació (60 min). */
export const IMPERSONACIO_DURADA_MS = 60 * 60 * 1000;

/** Endpoint d'inici (POST) i fi (DELETE) de la impersonació. */
export const RUTA_IMPERSONACIO = "/api/master/impersonacio";

/** Còpia de la impersonació activa que viatja dins el JWT. */
export interface ImpersonacioToken {
  targetId: string;
  targetName: string;
  targetEmail: string;
  targetRole: string;
  targetMcpOnly: boolean;
  targetMunicipiOnly: boolean;
  /** ms epoch */
  iniciAt: number;
  /** ms epoch */
  expiraAt: number;
}

/** Cert si `imp` és una impersonació ben formada i no caducada a `now`. */
export function impersonacioVigent(imp: unknown, now: number = Date.now()): imp is ImpersonacioToken {
  if (!imp || typeof imp !== "object") return false;
  const i = imp as Partial<ImpersonacioToken>;
  return (
    typeof i.targetId === "string" &&
    i.targetId.length > 0 &&
    typeof i.expiraAt === "number" &&
    i.expiraAt > now &&
    // Mai un MASTER com a destí (defensa en profunditat)
    !esMaster(i.targetRole)
  );
}

/** Data de caducitat d'una impersonació iniciada a `now` (ms). */
export function caducitatImpersonacio(now: number = Date.now()): number {
  return now + IMPERSONACIO_DURADA_MS;
}

/** Minuts (arrodonits amunt) que queden d'impersonació. */
export function minutsRestants(expiraAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((expiraAt - now) / 60_000));
}

export type MotiuRebuigImpersonacio =
  | "NO_MASTER"
  | "JA_IMPERSONANT"
  | "MATEIX_USUARI"
  | "DESTI_NO_TROBAT"
  | "DESTI_INACTIU"
  | "DESTI_MASTER";

export const MISSATGES_REBUIG: Record<MotiuRebuigImpersonacio, string> = {
  NO_MASTER: "Només un usuari MASTER pot impersonar",
  JA_IMPERSONANT: "Ja estàs impersonant un usuari: surt-ne abans d'iniciar-ne una altra",
  MATEIX_USUARI: "No et pots impersonar a tu mateix",
  DESTI_NO_TROBAT: "Usuari no trobat",
  DESTI_INACTIU: "No es pot impersonar un compte desactivat",
  DESTI_MASTER: "No es pot impersonar un altre MASTER",
};

/**
 * Guarda d'inici d'impersonació. `actor` és l'usuari REAL (rol de la BD, no el
 * de la sessió) i `target` l'usuari destí llegit de la BD.
 */
export function validaIniciImpersonacio(
  actor: { id: string; role: string | null | undefined; impersonant: boolean },
  target: { id: string; role: string; active: boolean } | null
): { ok: true } | { ok: false; motiu: MotiuRebuigImpersonacio } {
  if (!esMaster(actor.role)) return { ok: false, motiu: "NO_MASTER" };
  if (actor.impersonant) return { ok: false, motiu: "JA_IMPERSONANT" };
  if (!target) return { ok: false, motiu: "DESTI_NO_TROBAT" };
  if (target.id === actor.id) return { ok: false, motiu: "MATEIX_USUARI" };
  if (esMaster(target.role)) return { ok: false, motiu: "DESTI_MASTER" };
  if (!target.active) return { ok: false, motiu: "DESTI_INACTIU" };
  return { ok: true };
}

/**
 * Accions sensibles bloquejades mentre s'impersona (mètodes de canvi d'estat):
 * credencials (contrasenya, 2FA, passkeys, sessions), claus i grants MCP,
 * rols i permisos (globals i dels espais), alta d'usuaris i tornar a impersonar.
 */
const PATRONS_BLOQUEJATS: RegExp[] = [
  /^\/api\/me(\/|$)/,                                   // contrasenya, 2FA, claus MCP, grants OAuth, sessions, perfil
  /^\/api\/mcp\/oauth\/(consent|authorize)(\/|$)/,      // concedir accés OAuth MCP en nom de l'usuari
  /^\/api\/admin\/mcp-keys(\/|$)/,
  /^\/api\/register(\/|$)/,
  /^\/api\/users(\/|$)/,                                // rols, contrasenyes, permisos, eliminació
  /^\/api\/admin\/espais-municipals(\/|$)/,
  /^\/api\/municipi\/[^/]+\/(membres|rols)(\/|$)/,      // membres (incl. restabliment de contrasenya) i rols
  /^\/api\/parlament\/espais\/[^/]+\/(membres|rols)(\/|$)/,
  /^\/api\/jovent\/permisos(\/|$)/,
  /^\/api\/admin\/grups\/[^/]+\/membres(\/|$)/,
  /^\/api\/master(\/|$)/,                               // tornar a impersonar, accions de consola
];

const METODES_CANVI = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Cert si la petició és una acció sensible prohibida durant la impersonació. */
export function accioBloquejadaEnImpersonacio(method: string, pathname: string): boolean {
  if (!METODES_CANVI.has(method.toUpperCase())) return false;
  // Sortir de la impersonació sempre és possible
  if (pathname === RUTA_IMPERSONACIO && method.toUpperCase() === "DELETE") return false;
  return PATRONS_BLOQUEJATS.some((re) => re.test(pathname));
}

/** Camps de session.user per a l'usuari efectiu. */
export interface UsuariSessioEfectiu {
  id: string;
  name: string;
  email: string;
  role: string;
  mcpOnly: boolean;
  municipiOnly: boolean;
  master: boolean;
  twoFactorEnabled?: boolean;
  impersonador: { id: string; name: string; email: string; expiraAt: number } | null;
}

/**
 * Calcula l'usuari efectiu de la sessió a partir del token. Sense impersonació
 * vigent és l'usuari real (MASTER normalitzat a ADMIN + flag master). Amb
 * impersonació, és l'usuari destí i `impersonador` és el MASTER real.
 */
export function usuariEfectiu(
  token: {
    id?: unknown;
    name?: unknown;
    email?: unknown;
    role?: unknown;
    mcpOnly?: unknown;
    municipiOnly?: unknown;
    twoFactorEnabled?: unknown;
    imp?: unknown;
  },
  now: number = Date.now()
): UsuariSessioEfectiu {
  const realRole = typeof token.role === "string" ? token.role : "";
  const real = {
    id: String(token.id ?? ""),
    name: typeof token.name === "string" ? token.name : "",
    email: typeof token.email === "string" ? token.email : "",
  };

  if (esMaster(realRole) && impersonacioVigent(token.imp, now)) {
    const imp = token.imp;
    return {
      id: imp.targetId,
      name: imp.targetName,
      email: imp.targetEmail,
      role: imp.targetRole,
      mcpOnly: !!imp.targetMcpOnly,
      municipiOnly: !!imp.targetMunicipiOnly,
      master: false,
      // El gate de 2FA obligatori no s'ha de mostrar en nom d'un altre
      twoFactorEnabled: true,
      impersonador: { ...real, expiraAt: imp.expiraAt },
    };
  }

  const master = esMaster(realRole);
  return {
    ...real,
    role: master ? "ADMIN" : realRole,
    // Un MASTER té accés a tot: mai restringit a MCP o a municipis
    mcpOnly: !master && !!token.mcpOnly,
    municipiOnly: !master && !!token.municipiOnly,
    master,
    twoFactorEnabled: typeof token.twoFactorEnabled === "boolean" ? token.twoFactorEnabled : undefined,
    impersonador: null,
  };
}

/**
 * Sincronitza la impersonació del token amb l'estat de la BD:
 *  - `adopta` (refresc explícit, trigger "update" del jwt): el token pren l'estat de la BD.
 *  - Altrament només es conserva si el token ja la portava i coincideix amb la
 *    BD (mateix destí); una cookie sense `imp` mai passa a impersonar, i una
 *    impersonació tancada o caducada a la BD desapareix del token.
 */
export function sincronitzaImpersonacio(
  tokenImp: unknown,
  dbImp: ImpersonacioToken | null,
  adopta: boolean,
  now: number = Date.now()
): ImpersonacioToken | null {
  if (!dbImp || !impersonacioVigent(dbImp, now)) return null;
  if (adopta) return dbImp;
  if (!tokenImp || typeof tokenImp !== "object") return null;
  return (tokenImp as Partial<ImpersonacioToken>).targetId === dbImp.targetId ? dbImp : null;
}
