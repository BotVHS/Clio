/**
 * Atles — accés: permisos granulars (catàleg "atles*") + abast territorial (servidor).
 *
 * L'abast d'un usuari surt d'AtlesAmbitUsuari (sense cap fila = tot Catalunya; els
 * administradors sempre tot). L'arbre d'àmbits es llegeix de la BD i es guarda en
 * memòria (són ~1.100 files gairebé immutables); si la taula és buida (BD encara no
 * sembrada) s'usa l'arbre oficial calculat del fitxer de territori.
 */

import type { Role } from "@prisma/client";
import { prisma } from "./prisma";
import { getEffectivePermissions } from "./permissions";
import { esAdminOMaster } from "./roles";
import { calculaAbast, construeixArbre, type AbastAtles, type AmbitNode, type ArbreAmbits } from "./atles-ambits";
import { ambitsOficials } from "./atles-territori";
import type { PermisosAtlesEfectius, Nivell } from "./atles-privacitat";
import type { AtlesPermisos } from "./atles-contracte";

const TTL_ARBRE = 5 * 60 * 1000;
let arbreCache: { t: number; ambits: AmbitNode[]; arbre: ArbreAmbits } | null = null;

export function invalidaArbre(): void {
  arbreCache = null;
}

/** Àmbits (BD o, si encara no s'han sembrat, els oficials) i l'arbre. */
export async function arbreAtles(): Promise<{ ambits: AmbitNode[]; arbre: ArbreAmbits }> {
  if (arbreCache && Date.now() - arbreCache.t < TTL_ARBRE) return arbreCache;
  let ambits: AmbitNode[];
  try {
    const files = await prisma.atlesAmbit.findMany({
      select: { id: true, tipus: true, codi: true, nom: true, parentId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true, poblacio: true, actiu: true },
      orderBy: [{ tipus: "asc" }, { ordre: "asc" }, { nom: "asc" }],
    });
    ambits = files.length ? files : ambitsOficials();
  } catch {
    ambits = ambitsOficials();
  }
  arbreCache = { t: Date.now(), ambits, arbre: construeixArbre(ambits) };
  return arbreCache;
}

const nivell = (v: string | undefined): Nivell => (v === "EDIT" || v === "VIEW" ? v : "NONE");

export async function permisosAtles(userId: string, role: Role): Promise<PermisosAtlesEfectius> {
  const p = await getEffectivePermissions(userId, role);
  return {
    atles: nivell(p["atles"]),
    organs: nivell(p["atles.organs"]),
    candidatures: nivell(p["atles.candidatures"]),
    persones: nivell(p["atles.persones"]),
    importar: p["atles.importar"] === "EDIT",
    exportar: p["atles.exportar"] === "EDIT",
    configuracio: p["atles.configuracio"] === "EDIT",
  };
}

export async function abastAtles(userId: string, role: Role): Promise<AbastAtles> {
  const { arbre } = await arbreAtles();
  if (esAdminOMaster(role)) return calculaAbast(arbre, [], { admin: true });
  let assignacions: Array<{ ambitId: string; edicio: boolean }> = [];
  try {
    assignacions = await prisma.atlesAmbitUsuari.findMany({ where: { userId }, select: { ambitId: true, edicio: true } });
  } catch {
    assignacions = [];
  }
  return calculaAbast(arbre, assignacions);
}

/** Permisos per a la UI (contracte). */
export async function permisosUi(perm: PermisosAtlesEfectius, abast: AbastAtles): Promise<AtlesPermisos> {
  let abastUi: AtlesPermisos["abast"] = null;
  if (!abast.total) {
    const { arbre } = await arbreAtles();
    const editables = abast.editables;
    abastUi = abast.arrels.map((id) => ({ ambitId: id, nom: arbre.nodes.get(id)?.nom ?? id, edicio: editables.has(id) }));
  }
  return { ...perm, abast: abastUi };
}
