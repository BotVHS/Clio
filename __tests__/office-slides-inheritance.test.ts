import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { readPresentation } from "@/lib/office/slides/server";
import type { ShapeElement, TextElement } from "@/lib/office/slides/model";
import { parseXml, textContent, find } from "@/lib/office/slides/xml";
import { presetPaths } from "@/lib/office/slides/geometry";
import { computeNumbering, resizeDeck } from "@/lib/office/slides/model";
import { applyTheme, blankDeck, THEMES, newSlide } from "@/lib/office/slides/templates";

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (items: [string, string, string][]) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, t, tg]) => `<Relationship Id="${id}" Type="${REL}/${t}" Target="${tg}"/>`).join("")}</Relationships>`;
const tree = (inner: string) => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld>`;

async function handcrafted(): Promise<Buffer> {
  const z = new JSZip();
  z.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  z.file("_rels/.rels", rels([["rId1", "officeDocument", "ppt/presentation.xml"]]));
  z.file("ppt/presentation.xml", `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`);
  z.file("ppt/_rels/presentation.xml.rels", rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "slide", "slides/slide1.xml"]]));
  z.file("ppt/theme/theme1.xml", `<a:theme ${NS} name="Prova"><a:themeElements><a:clrScheme name="P"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="EEEEEE"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="FF0000"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="F"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme><a:fmtScheme name="S"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  z.file("ppt/slideMasters/slideMaster1.xml", `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title Placeholder"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1270000" cy="1270000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr anchor="b"/><a:p/></p:txBody></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="3" name="Logo"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="127000" y="127000"/><a:ext cx="254000" cy="254000"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:solidFill></p:spPr></p:sp>
  </p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
    <p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4000" b="1"><a:solidFill><a:schemeClr val="accent2"><a:lumMod val="75000"/></a:schemeClr></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle>
    <p:bodyStyle><a:lvl1pPr marL="228600" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr><a:lvl2pPr marL="685800" indent="-228600"><a:buChar char="–"/><a:defRPr sz="2400"/></a:lvl2pPr></p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>`);
  z.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]]));
  z.file("ppt/slideLayouts/slideLayout1.xml", `<p:sldLayout ${NS} type="obj">${tree(`
    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="365125"/><a:ext cx="10515600" cy="1325563"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr i="1"/></a:lvl1pPr></a:lstStyle><a:p/></p:txBody></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="3" name="Content 2"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="838200" y="1825625"/><a:ext cx="10515600" cy="4351338"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p/></p:txBody></p:sp>`)}</p:sldLayout>`);
  z.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]));
  z.file("ppt/slides/slide1.xml", `<p:sld ${NS}>${tree(`
    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ca-ES"/><a:t>Títol</a:t></a:r></a:p></p:txBody></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="3" name="Content 2"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>U</a:t></a:r></a:p><a:p><a:pPr lvl="1"/><a:r><a:t>Dos</a:t></a:r></a:p></p:txBody></p:sp>
    <p:grpSp><p:nvGrpSpPr><p:cNvPr id="4" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="1270000" y="1270000"/><a:ext cx="2540000" cy="1270000"/><a:chOff x="0" y="0"/><a:chExt cx="1270000" cy="635000"/></a:xfrm></p:grpSpPr>
      <p:sp><p:nvSpPr><p:cNvPr id="5" name="R"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="635000" y="0"/><a:ext cx="635000" cy="635000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:style><a:lnRef idx="1"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent6"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style></p:sp>
    </p:grpSp>`)}<p:transition spd="slow"><p:wipe dir="d"/></p:transition></p:sld>`);
  z.file("ppt/slides/_rels/slide1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"]]));
  return z.generateAsync({ type: "nodebuffer" });
}

describe("herència de patró i disseny", () => {
  it("resol posició, estils de text, colors del tema, fons, grups i formes del patró", async () => {
    const { deck } = await readPresentation(await handcrafted(), "pptx", { mode: "edit" });
    expect(deck.widthPt).toBe(960);
    expect(deck.theme?.fonts).toEqual({ heading: "Georgia", body: "Verdana" });
    const s = deck.slides[0];
    expect(s.background).toEqual({ type: "solid", color: "#EEEEEE" });
    expect(s.transition).toMatchObject({ type: "wipe", dir: "d", durationMs: 1000 });
    // Forma decorativa del patró: heretada i bloquejada; lumMod 50% sobre #4472C4
    const logo = s.elements.find((e) => e.name === "Logo") as ShapeElement;
    expect(logo.inherited).toBe(true);
    expect(logo.locked).toBe(true);
    expect(logo.fill).toEqual({ type: "solid", color: "#203864" });
    // El marcador del patró sense text no apareix
    expect(s.elements.filter((e) => e.placeholder === "title")).toHaveLength(1);
    const title = s.elements.find((e) => e.placeholder === "title") as TextElement;
    expect(title.x).toBeCloseTo(66, 0);
    expect(title.y).toBeCloseTo(28.75, 1);
    expect(title.text!.vAlign).toBe("bottom");
    const run = title.text!.paragraphs[0].runs[0];
    expect(run).toMatchObject({ text: "Títol", size: 40, bold: true, italic: true, font: "Georgia", color: "#BF0000" });
    expect(title.text!.paragraphs[0].align).toBe("center");
    const body = s.elements.find((e) => e.placeholder === "obj") as TextElement;
    expect(body.y).toBeCloseTo(143.75, 1);
    expect(body.text!.paragraphs[0]).toMatchObject({ bullet: "bullet", bulletChar: "•", marginLeft: 18 });
    expect(body.text!.paragraphs[0].runs[0]).toMatchObject({ size: 28, font: "Verdana", color: "#000000" });
    expect(body.text!.paragraphs[1]).toMatchObject({ level: 1, bulletChar: "–" });
    expect(body.text!.paragraphs[1].runs[0].size).toBe(24);
    // Grup: escala ×2 i desplaçament; estil de forma (fillRef/fontRef)
    const r = s.elements.find((e) => e.name === "R") as ShapeElement;
    expect(r.groupId).toBeTruthy();
    expect(r.x).toBeCloseTo(200, 1);
    expect(r.y).toBeCloseTo(100, 1);
    expect(r.w).toBeCloseTo(100, 1);
    expect(r.fill).toEqual({ type: "solid", color: "#70AD47" });
    expect(r.line?.color).toBe("#4472C4");
  });
});

describe("lector ODP", () => {
  it("llegeix una presentació ODP mínima", async () => {
    const z = new JSZip();
    z.file("mimetype", "application/vnd.oasis.opendocument.presentation");
    const ON = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
    z.file("styles.xml", `<office:document-styles ${ON}><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1"/></office:master-styles></office:document-styles>`);
    z.file("content.xml", `<office:document-content ${ON}><office:automatic-styles>
      <style:style style:name="dp1" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#112233"/></style:style>
      <style:style style:name="gr1" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#ff0000" draw:stroke="none"/></style:style>
      <style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold" fo:font-size="24pt" fo:color="#00ff00"/></style:style>
      <style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/></style:style>
    </office:automatic-styles><office:body><office:presentation>
      <draw:page draw:name="page1" draw:style-name="dp1" draw:master-page-name="Default">
        <draw:frame presentation:class="title" svg:x="2cm" svg:y="1cm" svg:width="24cm" svg:height="3cm"><draw:text-box><text:p text:style-name="P1">Hola <text:span text:style-name="T1">ODP</text:span></text:p></draw:text-box></draw:frame>
        <draw:custom-shape draw:style-name="gr1" svg:x="1in" svg:y="2in" svg:width="1in" svg:height="1in"><draw:enhanced-geometry draw:type="ellipse"/></draw:custom-shape>
        <draw:frame svg:x="10cm" svg:y="8cm" svg:width="5cm" svg:height="4cm"><draw:text-box><text:list><text:list-item><text:p>Punt</text:p></text:list-item></text:list></draw:text-box></draw:frame>
        <presentation:notes><draw:frame presentation:class="notes"><draw:text-box><text:p>Nota ODP</text:p></draw:text-box></draw:frame></presentation:notes>
      </draw:page>
    </office:presentation></office:body></office:document-content>`);
    const buf = await z.generateAsync({ type: "nodebuffer" });
    const { deck } = await readPresentation(buf, "odp", { mode: "preview" });
    expect(deck.widthPt).toBeCloseTo(793.7, 0);
    expect(deck.heightPt).toBeCloseTo(446.46, 0);
    const s = deck.slides[0];
    expect(s.background).toEqual({ type: "solid", color: "#112233" });
    expect(s.notes).toBe("Nota ODP");
    const title = s.elements[0] as TextElement;
    expect(title.placeholder).toBe("title");
    expect(title.x).toBeCloseTo(56.69, 1);
    expect(title.text!.paragraphs[0].align).toBe("center");
    const odp = title.text!.paragraphs[0].runs.find((r) => r.text === "ODP")!;
    expect(odp).toMatchObject({ bold: true, size: 24, color: "#00FF00" });
    const ell = s.elements[1] as ShapeElement;
    expect(ell).toMatchObject({ geometry: "ellipse", x: 72, y: 144, w: 72, fill: { type: "solid", color: "#FF0000" } });
    const list = s.elements[2] as TextElement;
    expect(list.text!.paragraphs[0].bullet).toBe("bullet");
  });
});

describe("utilitats", () => {
  it("analitza XML amb entitats i CDATA", () => {
    const x = parseXml('<?xml version="1.0"?><a:r><a:t>A &amp; B &#233; &#x1F600;</a:t><b><![CDATA[<x>]]></b></a:r>');
    expect(textContent(find(x, "a:t"))).toBe("A & B é 😀");
    expect(textContent(find(x, "b"))).toBe("<x>");
  });
  it("genera camins per a les geometries", () => {
    for (const g of ["rect", "roundRect", "star5", "rightArrow", "wedgeRectCallout", "can", "heart", "desconeguda"]) {
      const p = presetPaths(g, 100, 50);
      expect(p.length).toBeGreaterThan(0);
      expect(p[0].d).not.toMatch(/NaN/);
    }
  });
  it("numera paràgrafs i redimensiona la presentació", () => {
    const labels = computeNumbering([
      { bullet: "number", runs: [{ text: "a" }] },
      { bullet: "number", runs: [{ text: "b" }] },
      { bullet: "number", level: 1, bulletScheme: "alphaLcParenR", runs: [{ text: "c" }] },
      { bullet: "number", runs: [{ text: "d" }] },
    ]);
    expect(labels).toEqual(["1.", "2.", "a)", "3."]);
    const d = blankDeck();
    const r = resizeDeck(d, 720, 540, "fit");
    expect(r.heightPt).toBe(540);
    expect(r.slides[0].elements[0].y).toBeGreaterThan(d.slides[0].elements[0].y);
  });
  it("aplica temes amb fons i decoració", () => {
    let d = blankDeck();
    d.slides.push(newSlide(d, "titleContent"));
    d = applyTheme(d, THEMES.find((t) => t.id === "mari")!);
    expect(d.theme?.id).toBe("mari");
    expect(d.slides[0].background?.type).toBe("gradient");
    const title = d.slides[1].elements.find((e) => e.placeholder === "title") as TextElement;
    expect(title.text!.paragraphs[0].defaults?.font).toBe("Georgia");
  });
});
