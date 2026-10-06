/**
 * Restricció d'edició per territori (opcional, activable per organigrama).
 *
 * Reutilitza el territori del responsable de Jovent (`JoventResponsable`) com
 * a "territori de treball" de l'usuari: si l'organigrama té
 * `restringitTerritori` activat, només hi pot editar un ADMIN, un assessor
 * general (sense territori assignat) o algú el territori del qual apareix
 * dins el text lliure `territori` de l'organigrama.
 */

import { esAdminOMaster } from "../roles";
import { getTerritoriFull } from "@/lib/jovent-data";
import { prisma } from "@/lib/prisma";
import type { Role } from "@prisma/client";

const norm = (s: string) => s.toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");

export async function potEditarPerTerritori(
  userId: string,
  role: Role,
  organigrama: { restringitTerritori: boolean; territori: string | null },
): Promise<boolean> {
  if (!organigrama.restringitTerritori || esAdminOMaster(role)) return true;

  const resp = await prisma.joventResponsable.findUnique({ where: { userId }, select: { territori: true } });
  if (!resp || !resp.territori) return true; // sense responsable Jovent o assessor general: no es restringeix
  if (!organigrama.territori) return true; // organigrama sense territori assignat: no hi ha res a comparar

  const nomTerritori = getTerritoriFull(resp.territori)?.nom;
  if (!nomTerritori) return true;
  return norm(organigrama.territori).includes(norm(nomTerritori));
}
