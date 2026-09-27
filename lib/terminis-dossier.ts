/**
 * "Dossier de sessió": ZIP amb un índex (index.docx) i els fitxers del Drive
 * vinculats a un termini. NOMÉS servidor.
 *
 *  - index.docx: títol, data, tipus, comissió, descripció, llista de documents
 *    (amb el resum IA) i, si l'usuari té accés a "intervencions", les 5
 *    intervencions més recents de la mateixa comissió.
 *  - Fitxers: només els que l'usuari pot veure (getNodesAccess) i només si té
 *    "drive.exportar". Els xifrats en repòs es desxifren (readFileContent).
 *
 * Els vincles Drive ↔ notícia (DriveEnllacTipus NOTICIA, "Desa a Drive" de
 * premsa) encara no s'inclouen al dossier.
 */

import fs from "fs/promises";
import { prisma } from "./prisma";
import { getNodesAccess } from "./drive-access";
import { hasPermission } from "./permissions";
import { resolvePhysicalPath } from "./drive-storage";
import { readFileContent } from "./drive-preview";
import { createZipStream } from "./drive-zip";
import { logger } from "./logger";
import {
  dossierFilename,
  formatTerminiDate,
  formatTerminiDateTime,
  TERMINI_TIPUS_INFO,
  type TerminiTipusKey,
} from "./terminis-core";
import type { TerminiViewer } from "./terminis";

/** Límit de bytes en memòria (els xifrats s'han de desxifrar sencers). */
const MAX_DOSSIER_BYTES = (Number(process.env.TERMINI_DOSSIER_MAX_MB) || 300) * 1024 * 1024;

export interface DossierIndex {
  titol: string;
  tipus: TerminiTipusKey;
  data: Date;
  comissio: string | null;
  numTram: string | null;
  descripcio: string | null;
  documents: { nom: string; resumIA: string | null; inclos: boolean }[];
  intervencions: { data: Date; politic: string; tipus: string; resum: string | null }[];
}

/** Genera l'índex en DOCX (docx) amb encapçalaments i llistes. */
export async function buildDossierDocx(idx: DossierIndex): Promise<Buffer> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import("docx");
  const children: InstanceType<typeof Paragraph>[] = [];
  const p = (text: string, opts: { bold?: boolean; italics?: boolean } = {}) =>
    new Paragraph({ children: [new TextRun({ text, ...opts })] });
  const bullet = (runs: InstanceType<typeof TextRun>[]) => new Paragraph({ children: runs, bullet: { level: 0 } });

  children.push(new Paragraph({ text: `Dossier de sessió: ${idx.titol}`, heading: HeadingLevel.TITLE }));
  children.push(p(`Data: ${formatTerminiDateTime(idx.data)}`, { bold: true }));
  children.push(p(`Tipus: ${TERMINI_TIPUS_INFO[idx.tipus]?.label ?? idx.tipus}`));
  if (idx.comissio) children.push(p(`Comissió: ${idx.comissio}`));
  if (idx.numTram) children.push(p(`Núm. de tramitació: ${idx.numTram}`));
  if (idx.descripcio) {
    children.push(new Paragraph({ text: "Descripció", heading: HeadingLevel.HEADING_2 }));
    for (const line of idx.descripcio.split(/\r?\n/)) children.push(p(line));
  }

  children.push(new Paragraph({ text: "Documents", heading: HeadingLevel.HEADING_1 }));
  if (!idx.documents.length) children.push(p("Cap document vinculat.", { italics: true }));
  for (const d of idx.documents) {
    const runs = [new TextRun({ text: d.nom, bold: true })];
    if (!d.inclos) runs.push(new TextRun({ text: " (no inclòs al ZIP)", italics: true }));
    children.push(bullet(runs));
    if (d.resumIA) children.push(new Paragraph({ children: [new TextRun({ text: d.resumIA })], indent: { left: 720 } }));
  }

  if (idx.intervencions.length) {
    children.push(new Paragraph({ text: "Intervencions recents de la comissió", heading: HeadingLevel.HEADING_1 }));
    for (const iv of idx.intervencions) {
      children.push(bullet([
        new TextRun({ text: `${formatTerminiDate(iv.data)} — ${iv.politic}`, bold: true }),
        new TextRun({ text: ` (${iv.tipus})` }),
      ]));
      if (iv.resum) children.push(new Paragraph({ children: [new TextRun({ text: iv.resum })], indent: { left: 720 } }));
    }
  }

  children.push(p(`Generat per Clio el ${formatTerminiDateTime(new Date())}.`, { italics: true }));
  const doc = new Document({ sections: [{ properties: {}, children }] });
  return Packer.toBuffer(doc);
}

export type DossierResult =
  | { ok: true; response: Response; files: number; nodeIds: string[] }
  | { ok: false; status: 404 | 413; error: string };

export async function buildDossier(viewer: TerminiViewer, terminiId: string): Promise<DossierResult> {
  const t = await prisma.terminiParlamentari.findUnique({
    where: { id: terminiId },
    select: {
      id: true, titol: true, tipus: true, data: true, numTram: true, descripcio: true, comissioId: true,
      comissio: { select: { nom: true } },
      documents: {
        orderBy: { createdAt: "asc" },
        select: {
          node: {
            select: {
              id: true, nom: true, tipus: true, eliminat: true, resumIA: true, rutaFisica: true, mida: true,
              encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
            },
          },
        },
      },
    },
  });
  if (!t) return { ok: false, status: 404, error: "Termini no trobat" };

  const [canExport, canIntervencions] = await Promise.all([
    hasPermission(viewer.id, viewer.role, "drive.exportar", "VIEW"),
    hasPermission(viewer.id, viewer.role, "intervencions", "VIEW"),
  ]);

  const nodes = t.documents.map((d) => d.node).filter((n) => n.tipus === "FITXER" && !n.eliminat);
  const access = nodes.length ? await getNodesAccess(viewer, nodes.map((n) => n.id)) : new Map();
  const viewable = nodes.filter((n) => access.get(n.id)?.canView);

  const files: { path: string; data: Uint8Array }[] = [];
  const included = new Set<string>();
  let total = 0;
  if (canExport) {
    for (const n of viewable) {
      if (!n.rutaFisica) continue;
      const size = Number(n.mida ?? 0);
      if (total + size > MAX_DOSSIER_BYTES) {
        return { ok: false, status: 413, error: "El dossier és massa gran. Descarrega els fitxers per separat." };
      }
      try {
        const abs = resolvePhysicalPath(n.rutaFisica);
        await fs.access(abs);
        const data = await readFileContent(abs, n, `termini-dossier:${n.id}`);
        total += data.length;
        if (total > MAX_DOSSIER_BYTES) {
          return { ok: false, status: 413, error: "El dossier és massa gran. Descarrega els fitxers per separat." };
        }
        files.push({ path: `documents/${n.nom}`, data });
        included.add(n.id);
      } catch (err) {
        logger.warn({ err: String(err), nodeId: n.id }, "[terminis] Fitxer no disponible per al dossier");
      }
    }
  }

  const intervencions = canIntervencions && t.comissioId
    ? await prisma.intervencio.findMany({
        where: { comissioId: t.comissioId },
        orderBy: { data: "desc" },
        take: 5,
        select: { data: true, politic: true, tipusIntervencio: true, resum: true },
      })
    : [];

  const docx = await buildDossierDocx({
    titol: t.titol,
    tipus: t.tipus as TerminiTipusKey,
    data: t.data,
    comissio: t.comissio?.nom ?? null,
    numTram: t.numTram,
    descripcio: t.descripcio,
    documents: viewable.map((n) => ({ nom: n.nom, resumIA: n.resumIA, inclos: included.has(n.id) })),
    intervencions: intervencions.map((iv) => ({
      data: iv.data, politic: iv.politic, tipus: String(iv.tipusIntervencio), resum: iv.resum,
    })),
  });

  const stream = await createZipStream([{ path: "index.docx", data: docx }, ...files]);
  const name = dossierFilename(t.titol, t.data);
  return {
    ok: true,
    files: files.length,
    nodeIds: Array.from(included),
    response: new Response(stream, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
      },
    }),
  };
}
