/**
 * Informe DOCX de "Compromisos i coherència". NOMÉS servidor.
 * (htmlToDocx de lib/drive-ia aplana tot l'HTML en un sol paràgraf; aquí cal
 * estructura — títols, veredictes en color, fonts citades — i es fa amb `docx`.)
 */
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import {
  ETIQUETA_TIPUS,
  ETIQUETA_VEREDICTE,
  VEREDICTES,
  agrupaPerTipus,
  type CompromisosResultat,
  type Veredicte,
} from "./drive-compromisos-core";

const COLOR: Record<Veredicte, string> = {
  CONSISTENT: "15803D",
  CONTRADICCIO: "B91C1C",
  MATISACIO: "B45309",
  NOVA: "1D4ED8",
  NO_VERIFICABLE: "6B7280",
};

const ETIQUETA_FONT = { intervencio: "Intervenció", coneixement: "Base de coneixement", drive: "Document Drive" } as const;

export async function buildInformeCompromisosDocx(r: CompromisosResultat, origen: string): Promise<Buffer> {
  const children: Paragraph[] = [];
  const data = new Date(r.generatAt).toLocaleString("ca-ES", { dateStyle: "long", timeStyle: "short" });

  children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("Compromisos i coherència")] }));
  children.push(new Paragraph({ children: [new TextRun({ text: "Document: ", bold: true }), new TextRun(r.node.nom)] }));
  children.push(new Paragraph({ children: [new TextRun({ text: "Generat: ", bold: true }), new TextRun(`${data} · ${r.models.extraccio} / ${r.models.classificacio}`)] }));
  children.push(new Paragraph({ children: [new TextRun({ text: "Enllaç: ", bold: true }), new TextRun(`${origen}/arxius?obrir=${r.node.id}`)] }));
  children.push(
    new Paragraph({
      spacing: { before: 200, after: 200 },
      children: [
        new TextRun({
          text: "ANÀLISI AUTOMÀTICA — REQUEREIX REVISIÓ HUMANA. Els veredictes els genera un model d'IA a partir de les fonts citades; comproveu cada cita abans d'usar-la.",
          bold: true,
          color: "B45309",
        }),
      ],
    })
  );

  children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Resum")] }));
  children.push(new Paragraph({ text: `${r.afirmacions.length} afirmacions analitzades.` }));
  for (const v of VEREDICTES) {
    if (!r.totals[v]) continue;
    children.push(
      new Paragraph({
        bullet: { level: 0 },
        children: [new TextRun({ text: `${ETIQUETA_VEREDICTE[v]}: `, bold: true, color: COLOR[v] }), new TextRun(String(r.totals[v]))],
      })
    );
  }
  for (const a of r.avisos) children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: a, italics: true })] }));

  for (const g of agrupaPerTipus(r.afirmacions)) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(ETIQUETA_TIPUS[g.tipus])] }));
    for (const a of g.items) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [new TextRun({ text: `[${ETIQUETA_VEREDICTE[a.veredicte]}] `, color: COLOR[a.veredicte], bold: true }), new TextRun(a.text)],
        })
      );
      children.push(new Paragraph({ children: [new TextRun({ text: "Cita del document: ", bold: true }), new TextRun({ text: `«${a.cita}»`, italics: true })] }));
      if (a.explicacio) children.push(new Paragraph({ children: [new TextRun({ text: "Explicació: ", bold: true }), new TextRun(a.explicacio)] }));
      for (const f of a.fonts) {
        const titol = `${ETIQUETA_FONT[f.tipus]} — ${f.titol}${f.data ? ` (${f.data.slice(0, 10)})` : ""}`;
        children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: titol, bold: true })] }));
        children.push(new Paragraph({ bullet: { level: 1 }, children: [new TextRun({ text: `«${f.fragment}»`, italics: true })] }));
        children.push(new Paragraph({ bullet: { level: 1 }, children: [new TextRun({ text: `${origen}${f.url}`, color: "1D4ED8" })] }));
      }
      children.push(new Paragraph({ children: [new TextRun({ text: "Requereix revisió humana.", italics: true, color: "6B7280", size: 18 })] }));
    }
  }

  const doc = new Document({
    creator: "Clio",
    title: `Compromisos i coherència — ${r.node.nom}`,
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}
