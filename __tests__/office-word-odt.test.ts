import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { editorDocToOdt, odtToEditorDoc, odtToPreviewHtml, blankOdt } from "@/lib/office/docx";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

describe("ODT", () => {
  it("genera un paquet ODT vàlid (mimetype primer i sense comprimir)", async () => {
    const buf = await editorDocToOdt({ html: `<p>Hola <img src="data:image/png;base64,${PNG}" width="10" height="10" alt=""></p>` });
    expect(buf.subarray(30, 38).toString()).toBe("mimetype");
    expect(buf.readUInt16LE(8)).toBe(0); // STORE
    expect(buf.subarray(38, 38 + 39).toString()).toBe("application/vnd.oasis.opendocument.text");
    const zip = await JSZip.loadAsync(buf);
    const manifest = await zip.file("META-INF/manifest.xml")!.async("string");
    expect(manifest).toContain("Pictures/img1.png");
    expect(zip.file("content.xml")).toBeTruthy();
    expect(zip.file("styles.xml")).toBeTruthy();
    expect(zip.file("meta.xml")).toBeTruthy();
  });

  it("round-trip HTML → ODT → HTML conserva el format", async () => {
    const html =
      `<h1 id="a">Títol u</h1><h3>Tres</h3><p data-style="Title">Gran</p>` +
      `<p style="text-align: right; margin-left: 36pt; margin-top: 12pt; line-height: 1.5">Dreta <strong>negre</strong> <em>cur</em> <u>sub</u> <s>rat</s> <sup>2</sup>` +
      ` <span style="color: #C00000; font-family: Georgia; font-size: 14pt">vermell</span> <mark data-color="#FFFF00">groc</mark> <a href="https://clio.cat">web</a>` +
      `<span data-type="tab"></span>x<br>y<sup data-type="footnote" data-text="La nota"></sup></p>` +
      `<blockquote><p>Cita</p></blockquote><pre><code>codi 1\ncodi 2</code></pre><hr>` +
      `<ol style="list-style-type: lower-alpha"><li><p>a</p><ol><li><p>niat</p></li></ol></li><li><p>b</p></li></ol><ul style="list-style-type: square"><li><p>q</p></li></ul>` +
      `<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Fet</p></li></ul>` +
      `<table><tbody><tr><th colspan="2" rowspan="1" colwidth="150,150"><p>H</p></th></tr><tr><td colspan="1" rowspan="2" colwidth="150" data-background="#FFFF00"><p>R</p></td><td colspan="1" rowspan="1" colwidth="150"><p>1</p></td></tr><tr><td colspan="1" rowspan="1" colwidth="150"><p>2</p></td></tr></tbody></table>` +
      `<div data-type="page-break"></div><p>Final <img src="data:image/png;base64,${PNG}" width="30" height="20" alt="logo"></p>`;
    const buf = await editorDocToOdt({
      html, headerHtml: '<p style="text-align: center">Capçalera</p>', footerHtml: '<p>Pàgina <span data-type="page-number"></span></p>',
      page: { widthMm: 210, heightMm: 297, marginTopMm: 30, marginBottomMm: 25, marginLeftMm: 20, marginRightMm: 20, orientation: "portrait", headerMm: 12.5, footerMm: 12.5 },
      watermark: "ESBORRANY", pageColor: "#F0F0F0", title: "Doc", author: "Anna", lang: "ca",
      styles: { normal: { fontFamily: "Arial", fontSizePt: 12 }, h1: { color: "#38761D", fontSizePt: 18 } },
    });
    const d = await odtToEditorDoc(buf);
    const h = d.html;
    expect(h).toContain('<h1 id="a">Títol u</h1>');
    expect(h).toContain("<h3>Tres</h3>");
    expect(h).toContain('<p data-style="Title">Gran</p>');
    expect(h).toMatch(/<p style="text-align: right; margin-left: 36pt; margin-top: 12pt; line-height: 1.5">/);
    expect(h).toContain("<strong>negre</strong>");
    expect(h).toContain("<em>cur</em>");
    expect(h).toContain("<u>sub</u>");
    expect(h).toContain("<s>rat</s>");
    expect(h).toContain("<sup>2</sup>");
    expect(h).toContain('<span style="color: #C00000; font-family: Georgia; font-size: 14pt">vermell</span>');
    expect(h).toMatch(/<mark data-color="#FFFF00"[^>]*>groc<\/mark>/);
    expect(h).toMatch(/<a href="https:\/\/clio.cat"[^>]*>web<\/a>/);
    expect(h).toContain('<span data-type="tab"></span>x<br>y<sup data-type="footnote" data-text="La nota"></sup>');
    expect(h).toContain("<blockquote><p>Cita</p></blockquote>");
    expect(h).toContain("<pre><code>codi 1\ncodi 2</code></pre>");
    expect(h).toContain("<hr>");
    expect(h).toMatch(/<ol style="list-style-type: lower-alpha"><li><p>a<\/p><ol[^>]*><li><p>niat<\/p><\/li><\/ol><\/li><li><p>b<\/p><\/li><\/ol>/);
    expect(h).toMatch(/<ul style="list-style-type: square"><li><p>q<\/p><\/li><\/ul>/);
    expect(h).toContain('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Fet</p></li></ul>');
    expect(h).toMatch(/<th colspan="2" rowspan="1" colwidth="150,150"><p>H<\/p><\/th>/);
    expect(h).toMatch(/<td colspan="1" rowspan="2" colwidth="150" data-background="#FFFF00"[^>]*><p>R<\/p><\/td>/);
    expect(h).toMatch(/<div data-type="page-break"><\/div><p>Final <img src="data:image\/png;base64,[^"]+" width="30" height="20" alt="logo"><\/p>/);
    expect(d.headerHtml).toMatch(/Capçalera/);
    expect(d.footerHtml).toContain('<span data-type="page-number"></span>');
    expect(d.page).toMatchObject({ widthMm: 210, heightMm: 297, marginTopMm: 30, marginLeftMm: 20, headerMm: 12.5 });
    expect(d.watermark).toBe("ESBORRANY");
    expect(d.pageColor).toBe("#F0F0F0");
    expect(d.title).toBe("Doc");
    expect(d.author).toBe("Anna");
    expect(d.lang).toBe("ca");
    expect(d.styles?.normal).toMatchObject({ fontFamily: "Arial", fontSizePt: 12 });
    expect(d.styles?.h1).toMatchObject({ color: "#38761D", fontSizePt: 18 });
  });

  it("previsualització i document en blanc", async () => {
    const prev = await odtToPreviewHtml(await editorDocToOdt({ html: '<p>a</p><div data-type="page-break"></div><p>b</p>' }));
    expect((prev.match(/class="clio-sheet"/g) ?? []).length).toBe(2);
    const blank = await odtToEditorDoc(await blankOdt());
    expect(blank.html).toBe("<p></p>");
    expect(blank.page).toMatchObject({ widthMm: 210, marginLeftMm: 25 });
  });
});
