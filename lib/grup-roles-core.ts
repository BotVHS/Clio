/**
 * Rols dins d'un grup d'usuaris (part pura, apta per al client). Vegeu
 * lib/grup-roles.ts per a les consultes a la BD.
 *
 * El rol de grup és independent del rol global (ADMIN/ASSESSOR/COLLABORADOR):
 * ADMIN_GRUP pot gestionar els membres del seu grup; la resta de rols són
 * etiquetes funcionals (tècnic, portaveu, secretaria) per filtrar destinataris.
 */

export const ROLS_GRUP = ["MEMBRE", "ADMIN_GRUP", "TECNIC", "PORTAVEU", "SECRETARIA"] as const;
export type RolGrupValue = (typeof ROLS_GRUP)[number];

export const ROL_GRUP_LABELS: Record<RolGrupValue, string> = {
  MEMBRE: "Membre",
  ADMIN_GRUP: "Admin del grup",
  TECNIC: "Tècnic/a",
  PORTAVEU: "Portaveu",
  SECRETARIA: "Secretaria",
};

export function parseRolGrup(v: unknown): RolGrupValue | null {
  return typeof v === "string" && (ROLS_GRUP as readonly string[]).includes(v) ? (v as RolGrupValue) : null;
}

/**
 * Pot `actor` gestionar els membres del grup? Admin global o qui tingui el
 * permís admin.grups EDIT → sí; altrament només si és ADMIN_GRUP del grup.
 */
export function canManageGrupMembers(opts: { globalAdmin: boolean; rolAlGrup: RolGrupValue | null }): boolean {
  return opts.globalAdmin || opts.rolAlGrup === "ADMIN_GRUP";
}

/**
 * Un ADMIN_GRUP (sense permís global) no es pot treure a si mateix ni treure's
 * el rol d'admin si és l'únic: el grup quedaria sense ningú que el gestioni.
 */
export function wouldLeaveGrupWithoutAdmin(
  admins: readonly string[],
  targetUserId: string,
  change: { remove?: boolean; newRol?: RolGrupValue | null }
): boolean {
  if (!admins.includes(targetUserId)) return false;
  const losesAdmin = change.remove || (change.newRol != null && change.newRol !== "ADMIN_GRUP");
  return !!losesAdmin && admins.length <= 1;
}
