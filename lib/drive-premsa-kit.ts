/**
 * Dades de la portada pública d'un kit de premsa (app/share/[token]). NOMÉS servidor.
 *
 * Configuració opcional per entorn:
 *   PREMSA_KIT_NOM            nom de l'organització (per defecte "Clio")
 *   PREMSA_KIT_LOGO_URL       URL del logo (https:// o ruta interna /…)
 *   PREMSA_KIT_CONTACTE       nom del contacte de premsa (per defecte, el nom del propietari)
 *   PREMSA_KIT_CONTACTE_EMAIL correu del contacte de premsa (el del propietari no es publica mai)
 */

import { prisma } from "@/lib/prisma";
import { findKitComunicat } from "@/lib/drive-comunicat";
import type { PressKitInfo } from "@/app/share/[token]/PressKit";

function safeLogoUrl(v: string | undefined): string | null {
  if (!v) return null;
  if (v.startsWith("https://") || (v.startsWith("/") && !v.startsWith("//"))) return v.slice(0, 500);
  return null;
}

function safeEmail(v: string | undefined): string | null {
  return v && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) ? v.slice(0, 200) : null;
}

export async function loadPressKitInfo(rootId: string): Promise<PressKitInfo> {
  const [com, node] = await Promise.all([
    findKitComunicat(rootId),
    prisma.driveNode.findUnique({ where: { id: rootId }, select: { owner: { select: { name: true } } } }),
  ]);
  return {
    nomOrganitzacio: process.env.PREMSA_KIT_NOM?.slice(0, 120) || "Clio",
    logoUrl: safeLogoUrl(process.env.PREMSA_KIT_LOGO_URL),
    contacte: process.env.PREMSA_KIT_CONTACTE?.slice(0, 120) || node?.owner?.name || null,
    contacteEmail: safeEmail(process.env.PREMSA_KIT_CONTACTE_EMAIL),
    comunicat: com
      ? { nom: com.nom, text: com.text, publicatAt: com.publicatAt ? com.publicatAt.toISOString() : null }
      : null,
  };
}
