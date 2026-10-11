"use client";

/**
 * Entrada a Altaveu des del Drive (docs/altaveu/v2-pla.md §11.4): «Obre a
 * Altaveu» (projecte nou amb el fitxer) i «Afegeix als mitjans d'Altaveu».
 * Només per a vídeos, àudios i imatges, i si l'usuari pot editar a Altaveu i
 * exportar del Drive (el servidor ho torna a comprovar).
 */

import { useMyPermissions } from "@/lib/hooks";
import type { CrearProjecteResponse, CrearRecursResponse } from "@/lib/altaveu/api";
import { altaveuFetch } from "../useAltaveu";

export function esMitjaAltaveu(node: { tipus: string; mimetype?: string | null }): boolean {
  return node.tipus === "FITXER" && /^(video|audio|image)\//.test(node.mimetype ?? "");
}

/** L'usuari pot importar del Drive a Altaveu (permisos efectius al client). */
export function usePotAltaveuDrive(): boolean {
  const { data } = useMyPermissions();
  const e = data?.effective ?? {};
  return e.altaveu === "EDIT" && (e["drive.exportar"] === "VIEW" || e["drive.exportar"] === "EDIT");
}

export async function afegeixDriveAMitjans(nodeId: string): Promise<CrearRecursResponse> {
  return altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", { method: "POST", body: JSON.stringify({ origen: { tipus: "DRIVE", nodeId } }) });
}

/** Crea un projecte amb el fitxer i retorna la ruta de l'editor. */
export async function obreDriveAAltaveu(nodeId: string, nom: string): Promise<string> {
  const { recurs } = await afegeixDriveAMitjans(nodeId);
  const { projecte } = await altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", {
    method: "POST",
    body: JSON.stringify({ titol: nom.replace(/\.[A-Za-z0-9]{1,5}$/, "").slice(0, 200), des: { recursos: [recurs.id] } }),
  });
  return `/altaveu/p/${projecte.id}`;
}
