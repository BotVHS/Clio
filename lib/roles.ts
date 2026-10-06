/**
 * Rols globals de Clio — part pura (sense BD), usable a l'Edge (middleware),
 * al servidor i als tests.
 *
 * Jerarquia: MASTER ⊇ ADMIN ⊇ (ASSESSOR | COLLABORADOR)
 *
 *  - MASTER: categoria per sobre d'ADMIN. Té accés a TOT (mòduls, administració,
 *    tots els espais municipals i parlamentaris encara que no en sigui membre,
 *    MCP) i és l'únic que pot impersonar usuaris i concedir/retirar MASTER.
 *  - ADMIN: administrador de Clio.
 *
 * Disseny: a la SESSIÓ (JWT → session.user.role) un MASTER es presenta amb el rol
 * "ADMIN" i el flag `session.user.master = true` (vegeu rolDeSessio). Així totes
 * les comprovacions existents `session.user.role === "ADMIN"` (centenars, incloses
 * les de components que no es poden tocar) el deixen passar sense canvis, i el
 * codi nou que necessiti distingir-lo fa servir `session.user.master`.
 *
 * Quan el rol ve directament de la BD (User.role pot valer "MASTER": MCP,
 * comprovacions sobre un usuari destí, consultes...) cal usar esAdminOMaster().
 */

/** Rols coneguts (string per no dependre del client de Prisma generat). */
export const ROLS = ["MASTER", "ADMIN", "ASSESSOR", "COLLABORADOR"] as const;
export type RolClio = (typeof ROLS)[number];

type RolLike = string | null | undefined;

/** Cert si el rol és MASTER. */
export function esMaster(role: RolLike): boolean {
  return role === "MASTER";
}

/** Cert si el rol té privilegis d'administrador (ADMIN o MASTER). */
export function esAdminOMaster(role: RolLike): boolean {
  return role === "ADMIN" || role === "MASTER";
}

/** Rols amb privilegis d'administració, per a consultes Prisma (`role: { in: ROLS_ADMIN }`). */
export const ROLS_ADMIN = ["ADMIN", "MASTER"] as const;

/**
 * Rol que es posa a la sessió: MASTER es normalitza a ADMIN (superconjunt), de
 * manera que tota comprovació d'admin existent el deixa passar.
 */
export function rolDeSessio<R extends string>(role: R): R | "ADMIN" {
  return role === "MASTER" ? "ADMIN" : role;
}

/** Nivell jeràrquic (per comparar privilegis). */
export function nivellRol(role: RolLike): number {
  switch (role) {
    case "MASTER": return 3;
    case "ADMIN": return 2;
    case "ASSESSOR": return 1;
    case "COLLABORADOR": return 1;
    default: return 0;
  }
}

/** Etiqueta en català d'un rol. */
export function etiquetaRol(role: RolLike): string {
  switch (role) {
    case "MASTER": return "Master";
    case "ADMIN": return "Administrador";
    case "ASSESSOR": return "Assessor";
    case "COLLABORADOR": return "Col·laborador";
    default: return "—";
  }
}

/**
 * Etiqueta de l'accés d'un usuari de Clio a un espai (municipal o parlamentari)
 * del qual no és membre: «Master · accés total» per als MASTER (sessió amb
 * `master = true`) i «Administrador de Clio» per als ADMIN.
 */
export function etiquetaAccesGlobal(master: boolean | null | undefined): string {
  return master ? "Master · accés total" : "Administrador de Clio";
}

/**
 * Rol d'un altre usuari tal com el pot veure `viewerEsMaster`: als no-MASTER
 * se'ls mostra un MASTER com a ADMIN (no poden veure ni editar la categoria).
 */
export function rolVisiblePer<R extends string>(role: R, viewerEsMaster: boolean): R | "ADMIN" {
  return viewerEsMaster ? role : rolDeSessio(role);
}

/**
 * Pot l'actor modificar el compte destí (rol, contrasenya, estat, eliminació)?
 * Un compte MASTER només el pot tocar un altre MASTER.
 */
export function potGestionarCompte(actorEsMaster: boolean, targetRole: RolLike): boolean {
  return !esMaster(targetRole) || actorEsMaster;
}

/**
 * Pot l'actor assignar `rolNou`? Només un MASTER pot concedir MASTER; els
 * altres rols segueixen les regles existents de cada ruta.
 */
export function potAssignarRol(actorEsMaster: boolean, rolNou: RolLike): boolean {
  if (rolNou === "MASTER") return actorEsMaster;
  return ROLS.includes(rolNou as RolClio);
}

/**
 * Llista d'emails MASTER d'arrencada (variable d'entorn MASTER_EMAILS, separats
 * per comes, espais o punts i coma). En minúscules i sense duplicats.
 */
export function parseMasterEmails(env: string | null | undefined): string[] {
  if (!env) return [];
  const out = new Set<string>();
  for (const raw of env.split(/[,;\s]+/)) {
    const e = raw.trim().toLowerCase();
    if (e && e.includes("@")) out.add(e);
  }
  return Array.from(out);
}

/** Cert si l'email és a la llista d'arrencada de MASTER. */
export function esEmailMasterBootstrap(email: string | null | undefined, env: string | null | undefined): boolean {
  if (!email) return false;
  return parseMasterEmails(env).includes(email.trim().toLowerCase());
}
