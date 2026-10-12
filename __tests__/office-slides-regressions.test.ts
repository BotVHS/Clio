import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { readPresentation, writePresentation, blankPresentation } from "@/lib/office/slides/server";
import type { DeckModel, Fill, ImageElement, SlideElement, TableElement, TextElement, UnsupportedElement } from "@/lib/office/slides/model";
import { safeUrl, safeImageSrc } from "@/lib/office/slides/model";
import { parseChartXml, chartToSvg } from "@/lib/office/slides/chart-preview";
import { parseXml } from "@/lib/office/slides/xml";
import { createTable, tableDeleteRows, tableInsertRow, tableMerge, tableDeleteCols, foreignSafeElements } from "@/lib/office/slides/ops";
import { deleteRange, insertText, splitParagraph, paraText } from "@/lib/office/slides/text-ops";
import { blankDeck, newSlide } from "@/lib/office/slides/templates";
import { sniffImage } from "@/lib/office/slides/pptx-writer";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==";

/** Com fa el client en desar: les imatges originals sense canvis s'envien buides */
function forSave(deck: DeckModel): DeckModel {
  const ff = (f: Fill | undefined): Fill | undefined => (f && f.type === "image" && f.mediaRef ? { ...f, src: "" } : f);
  return JSON.parse(JSON.stringify({
    ...deck,
    slides: deck.slides.map((s) => ({
      ...s, background: ff(s.background),
      elements: s.elements.map((e) => (e.type === "image" && e.mediaRef ? { ...e, src: "" } : (e.type === "shape" || e.type === "text") ? { ...e, fill: ff(e.fill) } : e)),
    })),
  }));
}

async function deckWithImage(): Promise<Buffer> {
  const P = (await import("pptxgenjs")).default;
  const p = new P();
  const s = p.addSlide();
  s.background = { data: "image/png;base64," + PNG };
  s.addImage({ data: "image/png;base64," + PNG, x: 1, y: 1, w: 1, h: 1 });
  s.addText("Hola", { x: 3, y: 1, w: 3, h: 1 });
  return (await p.write({ outputType: "nodebuffer" })) as Buffer;
}

async function injectIntoBlank(spXml: string, rels: string, files: Record<string, Uint8Array | string> = {}): Promise<Buffer> {
  const z = await JSZip.loadAsync(await blankPresentation());
  const s = await z.file("ppt/slides/slide1.xml")!.async("string");
  z.file("ppt/slides/slide1.xml", s.replace("</p:spTree>", spXml + "</p:spTree>"));
  const r = await z.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
  z.file("ppt/slides/_rels/slide1.xml.rels", r.replace("</Relationships>", rels + "</Relationships>"));
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return z.generateAsync({ type: "nodebuffer" });
}

describe("desats successius", () => {
  it("les imatges originals sobreviuen a diversos desats seguits", async () => {
    let cur = await deckWithImage();
    let deck = (await readPresentation(cur, "pptx", { mode: "edit" })).deck;
    for (let k = 0; k < 3; k++) {
      cur = await writePresentation(forSave(deck), cur);
      deck = (await readPresentation(cur, "pptx", { mode: "edit" })).deck;
      const img = deck.slides[0].elements.find((e) => e.type === "image") as ImageElement;
      expect(img.src.startsWith("data:image/png")).toBe(true);
      expect(deck.slides[0].background?.type).toBe("image");
      expect((deck.slides[0].background as { src: string }).src.startsWith("data:image")).toBe(true);
    }
    const names = Object.keys((await JSZip.loadAsync(cur)).files).filter((f) => f.startsWith("ppt/media/") && !f.endsWith("/"));
    expect(names.length).toBeLessThanOrEqual(2);
  });

  it("si falta una imatge original, el desat falla (no es perd en silenci)", async () => {
    const deck = (await readPresentation(await deckWithImage(), "pptx", { mode: "edit" })).deck;
    await expect(writePresentation(forSave(deck))).rejects.toThrow(/MEDIA_MISSING/);
    // Reenviant les dades (com fa el client en reintentar) sí que es desa
    const ok = await writePresentation(deck);
    const back = (await readPresentation(ok, "pptx", { mode: "edit" })).deck;
    expect((back.slides[0].elements.find((e) => e.type === "image") as ImageElement).src).toMatch(/^data:image/);
  });

  it("un original il·legible amb referències fa fallar el desat", async () => {
    const deck = (await readPresentation(await deckWithImage(), "pptx", { mode: "edit" })).deck;
    await expect(writePresentation(forSave(deck), Buffer.from("no és un zip"))).rejects.toThrow();
  });

  it("conserva marcadors, disseny, elements heretats, títol i nom del tema", async () => {
    const d = blankDeck("nit");
    d.slides.push(newSlide(d, "comparison"));
    d.title = "Pressupost";
    d.slides[1].elements.push({ type: "text", id: "n", x: 600, y: 360, w: 80, h: 20, geometry: "rect", placeholder: "sldNum", text: { paragraphs: [{ runs: [{ text: "2", field: "slidenum" }] }] } });
    const out = await writePresentation(d);
    const back = (await readPresentation(out, "pptx", { mode: "edit" })).deck;
    expect(back.title).toBe("Pressupost");
    expect(back.theme?.name).toBe("Nit");
    expect(back.theme?.id).toBe("nit");
    expect(back.slides[0].elements.some((e) => e.placeholder === "subTitle")).toBe(true);
    expect(back.slides[1].layout).toBe("comparison");
    expect(back.slides[1].elements.some((e) => e.placeholder === "sldNum")).toBe(true);
    expect(back.slides[1].elements.filter((e) => e.placeholder === "body").length).toBe(4);
    const decor = d.slides[1].elements.filter((e) => e.locked).length;
    expect(back.slides[1].elements.filter((e) => e.locked).length).toBe(decor);
    const z = await JSZip.loadAsync(out);
    const core = await z.file("docProps/core.xml")!.async("string");
    expect(core).not.toMatch(/PptxGenJS/);
    const ct = await z.file("[Content_Types].xml")!.async("string");
    for (const m of ct.matchAll(/PartName="\/([^"]+)"/g)) expect(z.file(m[1])).toBeTruthy();
    expect(back.slides.some((s) => s.section)).toBe(false);
  });

  it("conserva vídeos i equacions (XML original) en desar", async () => {
    const video = `<p:pic><p:nvPicPr><p:cNvPr id="20" name="v.mp4"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId31"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="rId30"/></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId32"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="3657600" cy="2743200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    const math = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main"><mc:Choice Requires="a14"><p:sp><p:nvSpPr><p:cNvPr id="21" name="Eq"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="100000" y="4000000"/><a:ext cx="2000000" cy="500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:p><a14:m><m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:oMath><m:r><m:t>x²</m:t></m:r></m:oMath></m:oMathPara></a14:m></a:p></p:txBody></p:sp></mc:Choice><mc:Fallback><p:sp><p:nvSpPr><p:cNvPr id="21" name="Eq"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="100000" y="4000000"/><a:ext cx="2000000" cy="500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:t>x2</a:t></a:r></a:p></p:txBody></p:sp></mc:Fallback></mc:AlternateContent>`;
    const rels = `<Relationship Id="rId30" Type="http://schemas.microsoft.com/office/2007/relationships/media" Target="../media/media1.mp4"/><Relationship Id="rId31" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/video" Target="../media/media1.mp4"/><Relationship Id="rId32" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/poster.png"/>`;
    const types = (await (await JSZip.loadAsync(await blankPresentation())).file("[Content_Types].xml")!.async("string"));
    const orig = await injectIntoBlank(video + math, rels, {
      "ppt/media/media1.mp4": new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]),
      "ppt/media/poster.png": Buffer.from(PNG, "base64"),
      "[Content_Types].xml": types.includes('Extension="mp4"') ? types : types.replace("</Types>", '<Default Extension="mp4" ContentType="video/mp4"/></Types>'),
    });
    const r1 = (await readPresentation(orig, "pptx", { mode: "edit" })).deck;
    const vid = r1.slides[0].elements.find((e) => e.type === "unsupported" && e.kind === "video") as UnsupportedElement;
    const eq = r1.slides[0].elements.find((e) => e.type === "unsupported" && e.kind === "math") as UnsupportedElement;
    expect(vid?.raw).toBeTruthy();
    expect(vid.previewSrc).toMatch(/^data:image/);
    expect(eq?.raw).toBeTruthy();
    expect(eq.preview?.length).toBe(1);
    vid.x += 20;
    const out = await writePresentation(forSave(r1), orig);
    const z = await JSZip.loadAsync(out);
    expect(z.file("ppt/media/media1.mp4")).toBeTruthy();
    const xml = await z.file("ppt/slides/slide1.xml")!.async("string");
    expect(xml).toContain("a:videoFile");
    expect(xml).toContain("a14:m");
    const r2 = (await readPresentation(out, "pptx", { mode: "edit" })).deck;
    const vid2 = r2.slides[0].elements.find((e) => e.type === "unsupported" && e.kind === "video")!;
    expect(vid2.x).toBeCloseTo(vid.x, 1);
    // Cap r:id sense relació a la diapositiva
    const rels2 = await z.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
    for (const m of xml.matchAll(/r:(?:id|embed|link)="([^"]+)"/g)) expect(rels2).toContain(`Id="${m[1]}"`);
  });

  it("imatges SVG: es conserven la còpia SVG i la PNG en tornar a desar", async () => {
    const d = blankDeck();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="red"/></svg>';
    d.slides[0].elements.push({ type: "image", id: "i", x: 10, y: 10, w: 64, h: 64, src: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"), svg: true });
    const a = await writePresentation(d);
    const r = (await readPresentation(a, "pptx", { mode: "edit" })).deck;
    const im = r.slides[0].elements.find((e) => e.type === "image") as ImageElement;
    expect(im.svgRef).toMatch(/\.svg$/);
    const b = await writePresentation(forSave(r), a);
    expect(await (await JSZip.loadAsync(b)).file("ppt/slides/slide1.xml")!.async("string")).toContain("svgBlip");
  });

  it("enllaça imatges externes (r:link) en lloc de perdre-les", async () => {
    const orig = await injectIntoBlank(
      `<p:pic><p:nvPicPr><p:cNvPr id="30" name="ext"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:link="rId40"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
      `<Relationship Id="rId40" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/a.png" TargetMode="External"/>`,
    );
    const r = (await readPresentation(orig, "pptx", { mode: "edit" })).deck;
    expect((r.slides[0].elements.find((e) => e.type === "image") as ImageElement).src).toBe("https://example.com/a.png");
    const out = await writePresentation(forSave(r), orig);
    const rels = await (await JSZip.loadAsync(out)).file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
    expect(rels).toContain('Target="https://example.com/a.png" TargetMode="External"');
  });
});

describe("seguretat", () => {
  it("un índex de punt enorme a un gràfic no reserva memòria", () => {
    const xml = `<c:chartSpace xmlns:c="c"><c:chart><c:plotArea><c:barChart><c:ser><c:val><c:numRef><c:numCache><c:pt idx="4294967294"><c:v>1</c:v></c:pt><c:pt idx="2"><c:v>5</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`;
    const d = parseChartXml(parseXml(xml))!;
    expect(d.series[0].values).toEqual([0, 0, 5]);
    expect(chartToSvg({ ...d, series: [{ name: "x", values: [1e300, 1e300] }] }, 1e9, 300).length).toBeLessThan(10000);
  });

  it("descarta enllaços javascript: en llegir, mostrar i escriure", async () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl(" JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(safeUrl("java\tscript:x")).toBeUndefined();
    expect(safeUrl("data:text/html,x")).toBeUndefined();
    expect(safeUrl("https://ok.cat/a")).toBe("https://ok.cat/a");
    expect(safeUrl("mailto:a@b.cat")).toBe("mailto:a@b.cat");
    expect(safeImageSrc('https://x/"onerror')).toBe("");
    const z = await JSZip.loadAsync(await blankPresentation());
    let s = await z.file("ppt/slides/slide1.xml")!.async("string");
    s = s.replace(/<a:endParaRPr/, `<a:r><a:rPr lang="ca-ES"><a:hlinkClick r:id="rId9"/></a:rPr><a:t>Clic</a:t></a:r><a:endParaRPr`);
    z.file("ppt/slides/slide1.xml", s);
    const r = await z.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
    z.file("ppt/slides/_rels/slide1.xml.rels", r.replace("</Relationships>", `<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/></Relationships>`));
    const { deck } = await readPresentation(await z.generateAsync({ type: "nodebuffer" }), "pptx", { mode: "preview" });
    expect(JSON.stringify(deck)).not.toContain("javascript:");
    // Model maliciós enviat pel client
    const d = blankDeck();
    const t = d.slides[0].elements[0] as TextElement;
    t.link = "javascript:alert(2)";
    t.text!.paragraphs[0].runs = [{ text: "x", link: "javascript:alert(3)" }];
    const out = await JSZip.loadAsync(await writePresentation(d));
    expect(await out.file("ppt/slides/_rels/slide1.xml.rels")!.async("string")).not.toContain("javascript:");
  });

  it("no permet injecció XML des del model del client", async () => {
    const d = blankDeck();
    const el = d.slides[0].elements[0] as TextElement;
    el.line = { color: '#000000"/><EVIL/>', width: 1, dash: 'dash"/><EVIL/><a:prstDash val="solid' as never, tail: 'x"/><EVIL/>' as never };
    el.text!.paragraphs[0] = { runs: [{ text: "a", color: '"/><EVIL/>' }], bullet: "number", bulletScheme: 'x"/><EVIL/>' as never, bulletStart: '2"/><EVIL/>' as never, level: '1"><EVIL/>' as never };
    el.text!.vert = 'vert"/><EVIL/>' as never;
    el.text!.columns = '2"/><EVIL/>' as never;
    d.slides[0].transition = { type: "push", durationMs: 500, dir: 'l"/><EVIL/>' as never };
    const out = await JSZip.loadAsync(await writePresentation(d));
    expect(await out.file("ppt/slides/slide1.xml")!.async("string")).not.toContain("EVIL");
  });

  it("detecta el tipus real de les imatges i ignora formats no admesos", () => {
    expect(sniffImage(Buffer.from(PNG, "base64"))).toBe("png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffImage(Buffer.from("VCLMTF SVM"))).toBeNull();
  });
});

describe("operacions", () => {
  it("eliminar o inserir files i columnes manté les combinacions", () => {
    let t: TableElement = createTable(blankDeck(), 4, 3);
    t = tableMerge(t, 0, 0, 2, 0);
    const del = tableDeleteRows(t, 3, 3)!;
    expect(del.rows[0].cells[0].rowSpan).toBe(3);
    expect(del.rows[1].cells[0].merged).toBe(true);
    const mid = tableDeleteRows(t, 1, 1)!;
    expect(mid.rows[0].cells[0].rowSpan).toBe(2);
    expect(mid.rows[1].cells[0].merged).toBe(true);
    expect(mid.rows[2].cells[0].merged).toBeUndefined();
    const top = tableDeleteRows(t, 0, 0)!;
    expect(top.rows[0].cells[0].rowSpan).toBe(2);
    expect(top.rows[0].cells[0].merged).toBeUndefined();
    const ins = tableInsertRow(t, 1);
    expect(ins.rows[0].cells[0].rowSpan).toBe(4);
    expect(ins.rows[1].cells[0].merged).toBe(true);
    expect(ins.rows[1].cells[1].merged).toBeUndefined();
    let h = createTable(blankDeck(), 2, 4);
    h = tableMerge(h, 0, 1, 0, 3);
    expect(tableDeleteCols(h, 2, 2)!.rows[0].cells[1].gridSpan).toBe(2);
  });

  it("els camps dinàmics són atòmics", () => {
    const paras = [{ runs: [{ text: "Data: " }, { text: "12/10/2026", field: "datetime" as const }, { text: " fi" }] }];
    expect(paraText(deleteRange(paras, { start: { p: 0, o: 8 }, end: { p: 0, o: 9 } }).paras[0])).toBe("Data:  fi");
    const sp = splitParagraph(paras, { p: 0, o: 10 }).paras;
    expect(sp[0].runs.some((r) => r.field)).toBe(true);
    const ins = insertText(paras, { start: { p: 0, o: 10 }, end: { p: 0, o: 10 } }, "X").paras[0];
    expect(ins.runs.find((r) => r.field)?.text).toBe("12/10/2026");
    expect(paraText(ins)).toBe("Data: 12/10/2026X fi");
  });

  it("enganxar d'una altra presentació treu les referències a l'original", () => {
    const els: SlideElement[] = [
      { type: "image", id: "a", x: 0, y: 0, w: 1, h: 1, src: "data:image/png;base64,x", mediaRef: "ppt/media/image1.png" },
      { type: "shape", id: "b", x: 0, y: 0, w: 1, h: 1, geometry: "rect", fill: { type: "image", src: "", mediaRef: "ppt/media/image2.png" } },
      { type: "unsupported", id: "c", x: 0, y: 0, w: 1, h: 1, kind: "chart", label: "Gràfic", raw: "<p:graphicFrame/>", rawRels: [{ id: "rId2", target: "ppt/charts/chart1.xml", type: "chart" }], previewSrc: "data:image/svg+xml,x" },
    ];
    const out = foreignSafeElements(els);
    expect(JSON.stringify(out)).not.toMatch(/mediaRef|rawRels|"raw"/);
    expect(out[2].type).toBe("image");
  });
});

describe("ODP", () => {
  it("les imatges del patró tenen dades a totes les diapositives i els objectes no es llegeixen com a imatge", async () => {
    const z = new JSZip();
    const ON = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
    z.file("Pictures/logo.png", Buffer.from(PNG, "base64"));
    z.file("ObjectReplacements/Object 1", "VCLMTF fake svm");
    z.file("styles.xml", `<office:document-styles ${ON}><office:master-styles><style:master-page style:name="M"><draw:frame svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm"><draw:image xlink:href="Pictures/logo.png"/></draw:frame></style:master-page></office:master-styles></office:document-styles>`);
    z.file("content.xml", `<office:document-content ${ON}><office:body><office:presentation>
      <draw:page draw:master-page-name="M"><draw:frame svg:x="5cm" svg:y="5cm" svg:width="6cm" svg:height="4cm"><draw:object xlink:href="./Object 1"/><draw:image xlink:href="./ObjectReplacements/Object 1"/></draw:frame></draw:page>
      <draw:page draw:master-page-name="M"/>
    </office:presentation></office:body></office:document-content>`);
    const buf = await z.generateAsync({ type: "nodebuffer" });
    const { deck } = await readPresentation(buf, "odp", { mode: "edit" });
    for (const s of deck.slides) {
      const logo = s.elements.find((e) => e.type === "image") as ImageElement;
      expect(logo.inherited).toBe(true);
      expect(logo.src).toMatch(/^data:image\/png/);
    }
    expect(deck.slides[0].elements.some((e) => e.type === "unsupported")).toBe(true);
    // En desar com a PPTX, la imatge del patró es copia i l'SVM s'omet
    const out = await JSZip.loadAsync(await writePresentation(forSave(deck), buf));
    const media = Object.keys(out.files).filter((f) => f.startsWith("ppt/media/") && !f.endsWith("/"));
    expect(media.every((m) => m.endsWith(".png"))).toBe(true);
    expect(media.length).toBe(1);
  });
});
