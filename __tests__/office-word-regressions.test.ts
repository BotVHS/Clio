import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun, FootnoteReferenceRun } from "docx";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  docxToEditorDoc, editorDocToDocx, editorDocToOdt, odtToEditorDoc, DocumentTooComplexError,
} from "@/lib/office/docx";
import { readDocx } from "@/lib/office/docx/docx-read";
import { readOdt } from "@/lib/office/docx/odt-read";
import { parseHtml, sanitizeHtml } from "@/lib/office/docx/html";
import { renderPreviewHtml, buildPrintHtml } from "@/lib/office/docx/preview";
import { findAll, expandReplacement } from "@/components/office/word/extensions";

const WNS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
async function rawDocx(body: string): Promise<Buffer> {
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  z.file("word/document.xml", `<?xml version="1.0"?><w:document ${WNS}><w:body>${body}</w:body></w:document>`);
  return z.generateAsync({ type: "nodebuffer" });
}
const ODT_NS = `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"`;
async function rawOdt(body: string): Promise<Buffer> {
  const z = new JSZip();
  z.file("mimetype", "application/vnd.oasis.opendocument.text");
  z.file("content.xml", `<?xml version="1.0"?><office:document-content ${ODT_NS}><office:body><office:text>${body}</office:text></office:body></office:document-content>`);
  return z.generateAsync({ type: "nodebuffer" });
}

describe("regressions QA", () => {
  it("#1 les taules de la capçalera es conserven en DOCX", async () => {
    const d = await docxToEditorDoc(await editorDocToDocx({ html: "<p>x</p>", headerHtml: "<table><tbody><tr><td><p>Logo</p></td><td><p>Ajuntament</p></td></tr></tbody></table>" }));
    expect(d.headerHtml).toMatch(/<table[\s\S]*Logo[\s\S]*Ajuntament[\s\S]*<\/table>/);
  });

  it("#2 títols numerats continuen sent títols i les llistes amb startOverride reinicien", async () => {
    const doc = new Document({
      numbering: { config: [
        { reference: "h", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT }] },
        { reference: "n", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT }] },
      ] },
      sections: [{ children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, numbering: { reference: "h", level: 0 }, children: [new TextRun("Introducció")] }),
        new Paragraph({ heading: HeadingLevel.HEADING_1, numbering: { reference: "h", level: 0 }, children: [new TextRun("Mètode")] }),
        new Paragraph({ numbering: { reference: "n", level: 0, instance: 1 }, children: [new TextRun("A1")] }),
        new Paragraph({ numbering: { reference: "n", level: 0, instance: 1 }, children: [new TextRun("A2")] }),
        new Paragraph({ numbering: { reference: "n", level: 0, instance: 2 }, children: [new TextRun("B1")] }),
      ] }],
    });
    const d = await docxToEditorDoc(await Packer.toBuffer(doc));
    expect(d.html).toContain("<h1>1. Introducció</h1>");
    expect(d.html).toContain("<h1>2. Mètode</h1>");
    expect(d.html).toMatch(/<ol><li><p>A1<\/p><\/li><li><p>A2<\/p><\/li><\/ol><ol><li><p>B1<\/p><\/li><\/ol>/);
  });

  it("#3 caràcters de control no generen XML corrupte", async () => {
    const html = `<p>vt\u000bchar ctl\u0001x ffff￿</p><p>fn<sup data-type="footnote" data-text="note\u0002x"></sup></p><p><a href="https://e.com/\u0003">l</a></p>`;
    const buf = await editorDocToDocx({ html, title: "t\u0001" });
    const zip = await JSZip.loadAsync(buf);
    for (const f of ["word/document.xml", "word/footnotes.xml", "docProps/core.xml", "word/_rels/document.xml.rels"]) {
      const xml = await zip.file(f)!.async("string");
      expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(xml)).toBe(false);
    }
    const d = await readDocx(zip);
    expect(d.html).toContain("vt");
    const odt = await JSZip.loadAsync(await editorDocToOdt({ html }));
    expect(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(await odt.file("content.xml")!.async("string"))).toBe(false);
  });

  it("#4 els espais múltiples es conserven (no es col·lapsen)", async () => {
    const d = await docxToEditorDoc(await editorDocToDocx({ html: "<p>Signat:     x</p><p> inici</p>" }));
    const texts = parseHtml(d.html).children.map((n) => (n.type === "el" ? n.children.map((c) => (c.type === "text" ? c.text : "")).join("") : ""));
    expect(texts[0].replace(/ /g, " ")).toBe("Signat:     x");
    expect(texts[0]).toMatch(/ /);
    expect(texts[1].startsWith(" ")).toBe(true);
  });

  it("#5 l'estil Normal de l'ODT es dedueix només dels paràgrafs del cos", async () => {
    const cells = Array.from({ length: 30 }, (_, i) => `<td><p>c${i}</p></td>`).join("");
    const buf = await editorDocToOdt({ html: `<p>a</p><p>b</p><table><tbody><tr>${cells}</tr></tbody></table>`, styles: { normal: { fontFamily: "Arial", fontSizePt: 12, spaceAfterPt: 9 } } });
    const d = await odtToEditorDoc(buf);
    expect(d.styles?.normal).toMatchObject({ fontFamily: "Arial", fontSizePt: 12, spaceAfterPt: 9 });
  });

  it("#6 reemplaçar amb regex usa el context del paràgraf (lookahead/lookbehind i grups)", () => {
    const schema = getSchema([StarterKit]);
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "foobar foo 2024-10" }] }] });
    const { results } = findAll(doc, { term: "foo(?=bar)", regex: true });
    expect(results.length).toBe(1);
    expect(expandReplacement("X$&", results[0])).toBe("Xfoo");
    const r2 = findAll(doc, { term: "(?<=foo )(\\d+)-(?<m>\\d+)", regex: true }).results;
    expect(expandReplacement("$<m>/$1 $$", r2[0])).toBe("10/2024 $");
  });

  it("#8 la capçalera conserva títols, línies, llistes i cites", async () => {
    const d = await docxToEditorDoc(await editorDocToDocx({ html: "<p>body</p>", headerHtml: "<h2>Ajuntament de Prova</h2><hr><ul><li><p>item</p></li></ul><blockquote><p>q</p></blockquote>" }));
    expect(d.headerHtml).toContain("<h2>Ajuntament de Prova</h2>");
    expect(d.headerHtml).toContain("<hr>");
    // Les llistes de la capçalera s'escriuen amb la vinyeta com a text (la numeració de Word no s'hi registra)
    expect(d.headerHtml).toMatch(/•<span data-type="tab"><\/span>item/);
    expect(d.headerHtml).toContain("<blockquote><p>q</p></blockquote>");
  });

  it("#10 el format de les llistes niades es manté (com el CSS de l'editor)", async () => {
    const d = await docxToEditorDoc(await editorDocToDocx({ html: "<ol><li><p>a</p><ol><li><p>b</p></li></ol></li></ol><ul><li><p>u</p><ol><li><p>n</p></li></ol></li></ul>" }));
    expect(d.html).toContain('<ol><li><p>a</p><ol style="list-style-type: lower-alpha"><li><p>b</p></li></ol></li></ol>');
    expect(d.html).toContain('<ul><li><p>u</p><ol style="list-style-type: decimal"><li><p>n</p></li></ol></li></ul>');
    const o = await odtToEditorDoc(await editorDocToOdt({ html: "<ol><li><p>a</p><ol><li><p>b</p></li></ol></li></ol>" }));
    expect(o.html).toMatch(/<ol><li><p>a<\/p><ol style="list-style-type: lower-alpha">/);
  });

  it("#11 els enllaços relatius es conserven", async () => {
    const d = await docxToEditorDoc(await editorDocToDocx({ html: '<p><a href="/arxius/123">rel</a></p>' }));
    expect(d.html).toMatch(/<a href="\/arxius\/123"[^>]*>rel<\/a>/);
  });

  it("#12 avís si les notes al peu tenien format", async () => {
    const doc = new Document({
      footnotes: { 1: { children: [new Paragraph({ children: [new TextRun({ text: "negreta", bold: true })] })] } },
      sections: [{ children: [new Paragraph({ children: [new TextRun("x"), new FootnoteReferenceRun(1)] })] }],
    });
    const d = await docxToEditorDoc(await Packer.toBuffer(doc));
    expect(d.warnings?.join(" ")).toMatch(/notes al peu/);
  });

  it("#13 l'ODT conserva els espais no separables", async () => {
    const buf = await editorDocToOdt({ html: "<p>10 €</p>" });
    const xml = await (await JSZip.loadAsync(buf)).file("content.xml")!.async("string");
    expect(xml).toContain("10 €");
    expect((await odtToEditorDoc(buf)).html).toContain("10 €");
  });
});

describe("seguretat", () => {
  it("gridSpan enorme es limita i és ràpid", async () => {
    const t = Date.now();
    const d = await docxToEditorDoc(await rawDocx(`<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="10000000"/></w:tcPr><w:p><w:r><w:t>x</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`));
    expect(Date.now() - t).toBeLessThan(3000);
    expect(d.html.length).toBeLessThan(5000);
  });

  it("files i cel·les repetides i niades a l'ODT no s'amplifiquen", async () => {
    let inner = "<text:p>x</text:p>";
    for (let i = 0; i < 3; i++) inner = `<table:table><table:table-row table:number-rows-repeated="200"><table:table-cell table:number-columns-repeated="64">${inner}</table:table-cell></table:table-row></table:table>`;
    const t = Date.now();
    await expect(readOdt(await JSZip.loadAsync(await rawOdt(inner)))).rejects.toBeInstanceOf(DocumentTooComplexError);
    expect(Date.now() - t).toBeLessThan(5000);
    const span = await readOdt(await JSZip.loadAsync(await rawOdt(`<table:table><table:table-row><table:table-cell table:number-columns-spanned="10000000"><text:p>x</text:p></table:table-cell></table:table-row></table:table>`)));
    expect(span.html.length).toBeLessThan(5000);
  });

  it("taules desmesurades en desar es rebutgen", async () => {
    const html = `<table><tbody><tr>${'<td colspan="64"><p>x</p></td>'.repeat(40)}</tr></tbody></table>`;
    await expect(editorDocToDocx({ html })).rejects.toBeInstanceOf(DocumentTooComplexError);
    await expect(editorDocToOdt({ html })).rejects.toBeInstanceOf(DocumentTooComplexError);
  });

  it("l'analitzador HTML no té retrocés exponencial", () => {
    const t = Date.now();
    sanitizeHtml("<p" + ' a="1"'.repeat(40));
    parseHtml("<p>hi</p><p" + ' a="1"'.repeat(40) + '"');
    parseHtml("<!".repeat(30000) + "<![CDATA[".repeat(10000));
    expect(Date.now() - t).toBeLessThan(1000);
  });

  it("l'ODT no escriu enllaços javascript: i l'idioma s'escapa a la previsualització", async () => {
    const xml = await (await JSZip.loadAsync(await editorDocToOdt({ html: '<p><a href="javascript:alert(1)">x</a><a href="https://ok.cat">y</a></p>' }))).file("content.xml")!.async("string");
    expect(xml).not.toContain("javascript:");
    expect(xml).toContain("https://ok.cat");
    const evil = { html: "<p>x</p>", lang: '"><script>alert(1)</script>' };
    expect(renderPreviewHtml(evil)).not.toContain("<script>");
    expect(buildPrintHtml(evil)).not.toContain("<script>");
  });
});
