/**
 * Creació de fitxers ofimàtics al Drive (documents en blanc i còpies en un altre
 * format) reutilitzant el flux de fitxers generats (quota, xifratge, IA, índex).
 * NOMÉS servidor.
 */

import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { OFFICE_MIME, type OfficeFormat } from "@/lib/drive-file-types";
import { saveGeneratedFile, safeFileName } from "@/lib/drive-save-generated";
import type { UploadTarget } from "@/lib/drive-upload-server";

/** Nom que no col·lideix amb cap germà viu de la mateixa carpeta («Informe (2).docx»). */
export async function nomLliure(target: UploadTarget, nom: string): Promise<string> {
  const dot = nom.lastIndexOf(".");
  const base = dot > 0 ? nom.slice(0, dot) : nom;
  const ext = dot > 0 ? nom.slice(dot) : "";
  const germans = await prisma.driveNode.findMany({
    where: {
      parentId: target.parentId,
      esCompartit: target.esCompartit,
      ...(target.parentId ? {} : { ownerId: target.ownerId }),
      eliminat: false,
      nom: { startsWith: base, mode: "insensitive" },
    },
    select: { nom: true },
    take: 500,
  });
  const usats = new Set(germans.map((g) => g.nom.toLocaleLowerCase("ca")));
  if (!usats.has(nom.toLocaleLowerCase("ca"))) return nom;
  for (let i = 2; i < 1000; i++) {
    const cand = `${base} (${i})${ext}`;
    if (!usats.has(cand.toLocaleLowerCase("ca"))) return cand;
  }
  return `${base} (${Date.now()})${ext}`;
}

export async function desaFitxerOffice(params: {
  user: Session["user"];
  target: UploadTarget;
  nomBase: string;
  format: OfficeFormat;
  buffer: Buffer;
}): Promise<{ id: string; nom: string; parentId: string | null }> {
  const nom = await nomLliure(params.target, safeFileName(params.nomBase, `.${params.format}`));
  return saveGeneratedFile({ user: params.user, target: params.target, nom, mimetype: OFFICE_MIME[params.format], buffer: params.buffer });
}
