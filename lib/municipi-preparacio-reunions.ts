/**
 * Preparació del ple: afegir reunions com a documents. NOMÉS servidor.
 * Es copia un resum en text (lib/municipi-reunions-exportacio.ts): la
 * preparació no queda lligada a la reunió ni en llegeix les taules.
 */

import { prisma } from "./prisma";
import type { MunicipiAccess } from "./municipi-access";
import { afegirDocument } from "./municipi-preparacio-server";
import { exportarReunioPerPreparacio } from "./municipi-reunions-exportacio";
import type { DocumentPreparacio } from "./municipi-preparacio-api";

export async function afegirReunionsAPreparacio(opts: {
  access: MunicipiAccess;
  userId: string;
  preparacioId: string;
  reunioIds: string[];
  confidencial?: boolean;
}): Promise<{ documents: DocumentPreparacio[]; omesos: Array<{ id: string; motiu: string }>; confidencials: number }> {
  const espaiId = opts.access.espai.id;
  const existents = new Set(
    (await prisma.municipiPreparacioDocument.findMany({ where: { preparacioId: opts.preparacioId, espaiId, fase: "PREPARACIO" }, select: { nom: true } })).map((d) => d.nom)
  );
  const documents: DocumentPreparacio[] = [];
  const omesos: Array<{ id: string; motiu: string }> = [];
  let confidencials = 0;
  for (const id of Array.from(new Set(opts.reunioIds)).slice(0, 30)) {
    const e = await exportarReunioPerPreparacio(opts.access, opts.userId, id, { confidencial: opts.confidencial });
    if (!e) {
      omesos.push({ id, motiu: "Reunió no trobada" });
      continue;
    }
    if (existents.has(e.nom)) {
      omesos.push({ id, motiu: "Ja és als documents del projecte" });
      continue;
    }
    existents.add(e.nom);
    documents.push(await afegirDocument({ espaiId, preparacioId: opts.preparacioId, autorId: opts.userId, tipus: "INFORME", grupId: null, nom: e.nom, text: e.text }));
    if (e.confidencial) confidencials++;
  }
  return { documents, omesos, confidencials };
}
