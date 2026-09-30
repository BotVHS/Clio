/**
 * Espais municipals — consultes de BD sense dependència de la sessió
 * (reutilitzables des de la cerca universal, workers, etc.). NOMÉS servidor.
 * El control d'accés de les rutes és a lib/municipi-access.ts.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  DEFAULT_MUNICIPI_ROLS,
  fullMunicipiPermisos,
  municipiLevelAtLeast,
  normalizeMunicipiPermisos,
  type MunicipiPermisos,
  type PermLevel,
} from "./municipi-permissions";

/**
 * Cert si l'error és una violació de clau única (P2002): dues peticions
 * simultànies (doble clic) han passat la comprovació prèvia i la BD ha
 * rebutjat la segona. Les rutes ho tornen com a 409 en lloc d'un 500.
 */
export function esConflicteUnic(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "P2002";
}

/** Permisos efectius d'un rol guardat. */
export function rolPermisos(rol: { sistema: boolean; permisos: Prisma.JsonValue }): MunicipiPermisos {
  return rol.sistema ? fullMunicipiPermisos() : normalizeMunicipiPermisos(rol.permisos);
}

/** Espais actius dels quals l'usuari és membre, amb el nom del seu rol. */
export async function listUserEspais(userId: string) {
  const rows = await prisma.municipiMembre.findMany({
    where: { userId, espai: { actiu: true } },
    select: {
      espai: { select: { id: true, slug: true, nom: true, descripcio: true } },
      rol: { select: { nom: true } },
    },
    orderBy: { espai: { nom: "asc" } },
  });
  return rows.map((r) => ({ ...r.espai, rolNom: r.rol.nom }));
}

/** Ids dels espais actius on l'usuari té com a mínim `min` sobre `key` (p. ex. per a la cerca universal). */
export async function espaisAmbPermis(userId: string, key: string, min: PermLevel = "VIEW"): Promise<Array<{ id: string; slug: string }>> {
  const rows = await prisma.municipiMembre.findMany({
    where: { userId, espai: { actiu: true } },
    select: { espai: { select: { id: true, slug: true } }, rol: { select: { sistema: true, permisos: true } } },
  });
  return rows.filter((r) => municipiLevelAtLeast(rolPermisos(r.rol)[key], min)).map((r) => r.espai);
}

/** Crea un espai amb els rols per defecte (Administrador, Assessor, Consulta). */
export async function createEspaiMunicipal(data: { slug: string; nom: string; descripcio?: string | null }) {
  return prisma.espaiMunicipal.create({
    data: {
      slug: data.slug,
      nom: data.nom,
      descripcio: data.descripcio ?? null,
      rols: {
        create: DEFAULT_MUNICIPI_ROLS.map((r) => ({
          nom: r.nom,
          descripcio: r.descripcio,
          sistema: r.sistema,
          permisos: r.permisos as Prisma.InputJsonValue,
        })),
      },
    },
  });
}
