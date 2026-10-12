import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import {
  AlignmentType, Document, HeadingLevel, ImageRun, LevelFormat, Packer, PageBreak, Paragraph, Table, TableCell,
  TableRow, TextRun, ExternalHyperlink, Header, Footer, PageNumber, WidthType, ShadingType, PageOrientation,
} from "docx";
import { docxToEditorDoc, editorDocToDocx, docxToPreviewHtml, blankDocx } from "@/lib/office/docx";
import { PREVIEW_MARKER } from "@/lib/office/docx/preview";
import { sanitizeHtml } from "@/lib/office/docx/html";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");

async function sampleDocx(): Promise<Buffer> {
  const doc = new Document({
    numbering: {
      config: [{
        reference: "num", levels: [
          { level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT },
          { level: 1, format: LevelFormat.LOWER_LETTER, text: "%2)", alignment: AlignmentType.LEFT },
        ],
      }, {
        reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "▪", alignment: AlignmentType.LEFT }],
      }],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT }, margin: { top: 1417, bottom: 1417, left: 1701, right: 1701 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun("Capçalera")] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ["Pàgina ", PageNumber.CURRENT] })] })] }) },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Informe anual")] }),
        new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Resum")] }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { left: 720, firstLine: 360 },
          spacing: { before: 240, after: 120, line: 360 },
          children: [
            new TextRun({ text: "Negreta", bold: true }), new TextRun(" i "),
            new TextRun({ text: "vermell", color: "FF0000", size: 28, font: "Georgia" }), new TextRun(" i "),
            new TextRun({ text: "cursiva subratllada", italics: true, underline: {} }), new TextRun(" "),
            new TextRun({ text: "ratllat", strike: true }), new TextRun({ text: "2", superScript: true }),
            new TextRun({ text: "ressaltat", highlight: "yellow" }), new TextRun(" "),
            new ExternalHyperlink({ link: "https://example.cat", children: [new TextRun({ text: "enllaç", style: "Hyperlink" })] }),
          ],
        }),
        new Paragraph({ numbering: { reference: "num", level: 0 }, children: [new TextRun("Primer")] }),
        new Paragraph({ numbering: { reference: "num", level: 1 }, children: [new TextRun("Subpunt")] }),
        new Paragraph({ numbering: { reference: "num", level: 0 }, children: [new TextRun("Segon")] }),
        new Paragraph({ numbering: { reference: "bul", level: 0 }, children: [new TextRun("Vinyeta")] }),
        new Table({
          width: { size: 9000, type: WidthType.DXA },
          columnWidths: [3000, 3000, 3000],
          rows: [
            new TableRow({ tableHeader: true, children: [new TableCell({ columnSpan: 2, children: [new Paragraph("AB")] }), new TableCell({ children: [new Paragraph("C")] })] }),
            new TableRow({ children: [
              new TableCell({ rowSpan: 2, shading: { type: ShadingType.CLEAR, fill: "FFFF00", color: "auto" }, children: [new Paragraph("R")] }),
              new TableCell({ children: [new Paragraph("1")] }), new TableCell({ children: [new Paragraph("2")] }),
            ] }),
            new TableRow({ children: [new TableCell({ children: [new Paragraph("3")] }), new TableCell({ children: [new Paragraph("4")] })] }),
          ],
        }),
        new Paragraph({ children: [new ImageRun({ type: "png", data: PNG, transformation: { width: 120, height: 80 }, altText: { name: "logo", description: "Logotip", title: "Logotip" } })] }),
        new Paragraph({ children: [new TextRun("Abans"), new PageBreak()] }),
        new Paragraph({ children: [new TextRun("Després")] }),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}

describe("docxToEditorDoc", () => {
  it("converteix títols, format, llistes, taules, imatges i salts de pàgina", async () => {
    const d = await docxToEditorDoc(await sampleDocx());
    const h = d.html;
    expect(h).toMatch(/<h1[^>]*>Informe anual<\/h1>/);
    expect(h).toMatch(/<h2[^>]*>Resum<\/h2>/);
    expect(h).toContain("<strong>Negreta</strong>");
    expect(h).toMatch(/<span style="color: #FF0000; font-family: Georgia; font-size: 14pt">vermell<\/span>/);
    expect(h).toContain("<em><u>cursiva subratllada</u></em>");
    expect(h).toContain("<s>ratllat</s>");
    expect(h).toContain("<sup>2</sup>");
    expect(h).toMatch(/<mark data-color="#FFFF00"[^>]*>ressaltat<\/mark>/);
    expect(h).toMatch(/<a href="https:\/\/example.cat"[^>]*>enllaç<\/a>/);
    expect(h).toMatch(/text-align: justify/);
    expect(h).toMatch(/margin-left: 36pt/);
    expect(h).toMatch(/text-indent: 18pt/);
    expect(h).toMatch(/line-height: 1.5/);
    // Llista numerada niada, continuació de la numeració i vinyetes quadrades
    expect(h).toMatch(/<ol><li><p>Primer<\/p><ol[^>]*><li><p>Subpunt<\/p><\/li><\/ol><\/li><li><p>Segon<\/p><\/li><\/ol>/);
    expect(h).toMatch(/<ul style="list-style-type: square"><li><p>Vinyeta<\/p><\/li><\/ul>/);
    // Taula amb combinacions
    expect(h).toMatch(/<th colspan="2" rowspan="1"[^>]*><p>AB<\/p><\/th>/);
    expect(h).toMatch(/<td colspan="1" rowspan="2"[^>]*data-background="#FFFF00"[^>]*><p>R<\/p><\/td>/);
    expect(h).toContain("<p>4</p>");
    // Imatge
    expect(h).toMatch(/<img src="data:image\/png;base64,[^"]+" width="120" height="80" alt="Logotip">/);
    // Salt de pàgina
    expect(h).toMatch(/<p>Abans<\/p><div data-type="page-break"><\/div><p>Després<\/p>/);
    // Pàgina, capçalera i peu
    expect(d.page?.widthMm).toBeCloseTo(210, 0);
    expect(d.page?.marginLeftMm).toBeCloseTo(30, 0);
    expect(d.headerHtml).toMatch(/text-align: right[^>]*>Capçalera/);
    expect(d.footerHtml).toContain('<span data-type="page-number"></span>');
    expect(d.styles?.h1?.fontSizePt).toBeGreaterThan(11);
  });

  it("round-trip HTML → DOCX → HTML conserva el format", async () => {
    const html =
      `<h1 id="intro">Introducció</h1><p data-style="Title">Títol</p><p data-style="Subtitle">Sub</p>` +
      `<p style="text-align: center; margin-top: 12pt; margin-bottom: 6pt; line-height: 2">Centrat <strong>negre</strong> <em>curs</em> <u>sub</u> <s>rat</s> <sub>2</sub>` +
      `<span style="color: #0070C0; font-family: Arial; font-size: 16pt">blau</span> <mark data-color="#00FF00" style="background-color: #00FF00">verd</mark> <mark data-color="#FFC000">taronja</mark>` +
      ` <a href="https://clio.cat">web</a> <a href="#intro">intern</a><span data-type="tab"></span>tab<br>línia<sup data-type="footnote" data-text="Nota 1"></sup></p>` +
      `<blockquote><p>Una cita</p></blockquote><blockquote data-variant="intense"><p>Destacada</p></blockquote>` +
      `<pre><code>const a = 1;\nconst b = 2;</code></pre><hr>` +
      `<ol start="3" style="list-style-type: upper-roman"><li><p>III</p><ul><li><p>niat</p></li></ul></li><li><p>IV</p></li></ol>` +
      `<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Fet</p></li><li data-type="taskItem" data-checked="false"><p>Pendent</p></li></ul>` +
      `<table data-borders="none"><tbody><tr><th colspan="1" rowspan="1" colwidth="200"><p>Cap</p></th><th colspan="1" rowspan="1" colwidth="100"><p>Cap2</p></th></tr>` +
      `<tr><td colspan="2" rowspan="1" colwidth="200,100" data-background="#DEEAF6" data-valign="middle"><p>Combinada</p></td></tr></tbody></table>` +
      `<div data-type="page-break"></div><p>Pàgina 2 <img src="data:image/png;base64,${PNG.toString("base64")}" width="40" height="40" alt="x" data-align="float-right"></p>`;
    const buf = await editorDocToDocx({
      html, headerHtml: "<p>Cap</p>", footerHtml: '<p style="text-align: center">Pàg. <span data-type="page-number"></span> de <span data-type="page-count"></span></p>',
      page: { widthMm: 297, heightMm: 210, marginTopMm: 20, marginBottomMm: 20, marginLeftMm: 15, marginRightMm: 15, orientation: "landscape" },
      watermark: "CONFIDENCIAL", pageColor: "#FFF8E1", lang: "ca", title: "Prova",
      styles: { h1: { fontFamily: "Georgia", fontSizePt: 20, color: "#A61C3C", bold: true } },
    });
    const d = await docxToEditorDoc(buf);
    const h = d.html;
    expect(h).toContain('<h1 id="intro">Introducció</h1>');
    expect(h).toContain('<p data-style="Title">Títol</p>');
    expect(h).toContain('<p data-style="Subtitle">Sub</p>');
    expect(h).toMatch(/<p style="text-align: center; margin-top: 12pt; margin-bottom: 6pt; line-height: 2">/);
    expect(h).toContain("<strong>negre</strong>");
    expect(h).toContain("<em>curs</em>");
    expect(h).toContain("<u>sub</u>");
    expect(h).toContain("<s>rat</s>");
    expect(h).toContain("<sub>2</sub>");
    expect(h).toContain('<span style="color: #0070C0; font-family: Arial; font-size: 16pt">blau</span>');
    expect(h).toMatch(/<mark data-color="#00FF00"[^>]*>verd<\/mark>/);
    expect(h).toMatch(/<mark data-color="#FFC000"[^>]*>taronja<\/mark>/);
    expect(h).toMatch(/<a href="https:\/\/clio.cat"[^>]*>web<\/a>/);
    expect(h).toMatch(/<a href="#intro">intern<\/a>/);
    expect(h).toContain('<span data-type="tab"></span>tab<br>línia');
    expect(h).toContain('<sup data-type="footnote" data-text="Nota 1"></sup>');
    expect(h).toContain("<blockquote><p>Una cita</p></blockquote>");
    expect(h).toContain('<blockquote data-variant="intense"><p>Destacada</p></blockquote>');
    expect(h).toContain("<pre><code>const a = 1;\nconst b = 2;</code></pre>");
    expect(h).toContain("<hr>");
    expect(h).toMatch(/<ol start="3" style="list-style-type: upper-roman"><li><p>III<\/p><ul[^>]*><li><p>niat<\/p><\/li><\/ul><\/li><li><p>IV<\/p><\/li><\/ol>/);
    expect(h).toContain('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Fet</p></li><li data-type="taskItem" data-checked="false"><p>Pendent</p></li></ul>');
    expect(h).toMatch(/<table data-borders="none">/);
    expect(h).toMatch(/<th colspan="1" rowspan="1" colwidth="200"><p>Cap<\/p><\/th>/);
    expect(h).toMatch(/<td colspan="2" rowspan="1" colwidth="200,100" data-background="#DEEAF6" data-valign="middle"[^>]*><p>Combinada<\/p><\/td>/);
    expect(h).toMatch(/<div data-type="page-break"><\/div><p>Pàgina 2 <img [^>]*width="40" height="40" alt="x" data-align="float-right"><\/p>/);
    expect(d.headerHtml).toBe("<p>Cap</p>");
    expect(d.footerHtml).toContain('Pàg. <span data-type="page-number"></span> de <span data-type="page-count"></span>');
    expect(d.page).toMatchObject({ orientation: "landscape", widthMm: 297, heightMm: 210, marginLeftMm: 15 });
    expect(d.watermark).toBe("CONFIDENCIAL");
    expect(d.pageColor).toBe("#FFF8E1");
    expect(d.lang).toBe("ca");
    expect(d.title).toBe("Prova");
    expect(d.styles?.h1).toMatchObject({ fontFamily: "Georgia", fontSizePt: 20, color: "#A61C3C", bold: true });
    expect(d.warnings).toBeUndefined();
  });

  it("genera un DOCX vàlid amb estils de títol reals", async () => {
    const buf = await editorDocToDocx({ html: "<h2>Hola</h2><p>Text</p>" });
    const zip = await JSZip.loadAsync(buf);
    const doc = await zip.file("word/document.xml")!.async("string");
    const styles = await zip.file("word/styles.xml")!.async("string");
    expect(doc).toContain('w:val="Heading2"');
    expect(styles).toMatch(/w:styleId="Heading2"/);
  });

  it("previsualització amb fulls de pàgina, capçalera i peu", async () => {
    const html = await docxToPreviewHtml(await sampleDocx());
    expect(html.startsWith(PREVIEW_MARKER)).toBe(true);
    expect(html).toContain('class="clio-sheet"');
    expect((html.match(/class="clio-sheet"/g) ?? []).length).toBe(2);
    expect(html).toContain("width:210mm");
    expect(html).toContain('<span data-type="page-number">1</span>');
    expect(html).toContain('<span data-type="page-number">2</span>');
    expect(html).toContain("Capçalera");
  });

  it("document en blanc", async () => {
    const d = await docxToEditorDoc(await blankDocx());
    expect(d.html).toBe("<p></p>");
    expect(d.page).toMatchObject({ widthMm: 210, heightMm: 297, marginLeftMm: 25 });
    expect(d.styles?.normal).toMatchObject({ fontFamily: "Calibri", fontSizePt: 11 });
  });

  it("sanititza scripts, gestors i URLs perilloses", () => {
    const out = sanitizeHtml(`<p onclick="x()">a<script>alert(1)</script><a href="javascript:alert(1)">b</a><img src="javascript:x"><iframe src="x"></iframe></p>`);
    expect(out).not.toMatch(/script|onclick|javascript|iframe/i);
    expect(out).toContain("<p>a<a");
  });
});
