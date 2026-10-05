/**
 * Espais parlamentaris — consultes de BD sense dependència de la sessió.
 * NOMÉS servidor. El control d'accés de les rutes és a lib/parlament-espai-access.ts.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { esPreferenciaIA, type PreferenciaIA } from "./runpod-llm";
import {
  DEFAULT_PARLAMENT_ROLS,
  parlamentLevelAtLeast,
  rolPermisosParlament,
  type ParlamentPermisos,
  type PermLevel,
} from "./parlament-espai-permissions";

/** Violació de clau única (P2002): doble clic o carrera; les rutes ho tornen com a 409. */
export function esConflicteUnic(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "P2002";
}

/** Permisos efectius d'un rol guardat. */
export function rolPermisos(rol: { sistema: boolean; permisos: Prisma.JsonValue }): ParlamentPermisos {
  return rolPermisosParlament(rol);
}

/** Espais actius dels quals l'usuari és membre, amb el seu rol i càrrec. */
export async function listUserEspaisParlament(userId: string) {
  const rows = await prisma.parlamentMembre.findMany({
    where: { userId, espai: { actiu: true } },
    select: {
      carrec: true,
      espai: { select: { id: true, slug: true, nom: true, legislatura: true, descripcio: true, grupPropi: true } },
      rol: { select: { nom: true } },
    },
    orderBy: { espai: { nom: "asc" } },
  });
  return rows.map((r) => ({ ...r.espai, rolNom: r.rol.nom, carrec: r.carrec }));
}

/** Tots els espais (per als administradors), amb recomptes. */
export async function listTotsEspaisParlament() {
  return prisma.espaiParlamentari.findMany({
    orderBy: { nom: "asc" },
    select: {
      id: true, slug: true, nom: true, legislatura: true, descripcio: true, grupPropi: true, actiu: true, createdAt: true,
      _count: { select: { membres: true, tasques: true } },
    },
  });
}

/** Espais actius on l'usuari té com a mínim `min` sobre `key`. */
export async function espaisParlamentAmbPermis(userId: string, key: string, min: PermLevel = "VIEW"): Promise<Array<{ id: string; slug: string }>> {
  const rows = await prisma.parlamentMembre.findMany({
    where: { userId, espai: { actiu: true } },
    select: { espai: { select: { id: true, slug: true } }, rol: { select: { sistema: true, permisos: true } } },
  });
  return rows.filter((r) => parlamentLevelAtLeast(rolPermisos(r.rol)[key], min)).map((r) => r.espai);
}

/**
 * Crea un espai amb els rols per defecte. Si s'indica `creadorId`, el creador
 * n'esdevé membre amb el rol Administrador (si no, ningú no hi podria entrar).
 */
export async function createEspaiParlamentari(data: {
  slug: string;
  nom: string;
  legislatura?: string | null;
  descripcio?: string | null;
  grupPropi?: string | null;
  creadorId?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const espai = await tx.espaiParlamentari.create({
      data: {
        slug: data.slug,
        nom: data.nom,
        legislatura: data.legislatura ?? null,
        descripcio: data.descripcio ?? null,
        grupPropi: data.grupPropi ?? null,
        rols: {
          create: DEFAULT_PARLAMENT_ROLS.map((r) => ({
            nom: r.nom,
            descripcio: r.descripcio,
            sistema: r.sistema,
            permisos: r.permisos as Prisma.InputJsonValue,
          })),
        },
      },
    });
    if (data.creadorId) {
      const admin = await tx.parlamentRol.findFirst({ where: { espaiId: espai.id, sistema: true }, select: { id: true } });
      if (admin) {
        await tx.parlamentMembre.create({
          data: { espaiId: espai.id, userId: data.creadorId, rolId: admin.id, carrec: "COORDINACIO" },
        });
      }
    }
    return espai;
  });
}

// ─── Model d'IA de l'espai ───────────────────────────────────────────────────

/** Usos d'IA configurables en un espai parlamentari. */
export type UsIAParlament = "ANALISI" | "PREPARACIO";

export async function preferenciesIaParlament(espaiId: string): Promise<Record<UsIAParlament, PreferenciaIA>> {
  const e = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { iaProveidor: true, iaProveidorPreparacio: true } });
  return {
    ANALISI: esPreferenciaIA(e?.iaProveidor) ? e!.iaProveidor : "AUTO",
    PREPARACIO: esPreferenciaIA(e?.iaProveidorPreparacio) ? e!.iaProveidorPreparacio : "AUTO",
  } as Record<UsIAParlament, PreferenciaIA>;
}
