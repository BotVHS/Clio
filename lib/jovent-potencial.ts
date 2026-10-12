/**
 * Potencial polític (valoració del rendiment) dels militants del Jovent: camp
 * reservat als administradors de Clio. Part pura (servidor i client).
 *
 * Els responsables (assessors i caps territorials) no el veuen, no el poden
 * filtrar ni modificar: les rutes i pàgines el treuen de les dades abans
 * d'enviar-les i ignoren qualsevol canvi que n'arribi.
 */

import { esAdminOMaster } from "./roles";

export const CAMP_POTENCIAL = "potencial";

/** Pot veure i editar el potencial polític? Només ADMIN (o MASTER). */
export function veuPotencial(role: string | null | undefined): boolean {
  return esAdminOMaster(role);
}

/** Treu el potencial d'una fitxa si l'usuari no el pot veure. */
export function filtraPotencial<T extends { potencial?: unknown }>(m: T, visible: boolean): T {
  if (visible) return m;
  const { potencial: _ocult, ...resta } = m;
  return resta as T;
}

/** Treu de l'historial els canvis de potencial si l'usuari no el pot veure. */
export function filtraHistorialPotencial<T extends { camp?: string | null }>(historial: T[], visible: boolean): T[] {
  return visible ? historial : historial.filter((h) => h.camp !== CAMP_POTENCIAL);
}
