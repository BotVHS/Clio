import { describe, it, expect } from "vitest";
import { Document, Packer, Paragraph, TextRun, Header } from "docx";
import JSZip from "jszip";
import {
  docxPlainText,
  findPlaceholders,
  formatDataLlargaCa,
  nomFitxerNou,
  plantillaKind,
  replacePlaceholdersDocx,
  replacePlaceholdersText,
  replacePlaceholdersWordXml,
} from "@/lib/drive-plantilles-core";

describe("formatDataLlargaCa", () => {
  it("formats amb elisió", () => {
    expect(formatDataLlargaCa(new Date("2026-09-25T10:00:00Z"))).toBe("25 de setembre de 2026");
    expect(formatDataLlargaCa(new Date("2026-04-03T10:00:00Z"))).toBe("3 d'abril de 2026");
    expect(formatDataLlargaCa(new Date("2026-08-01T10:00:00Z"))).toBe("1 d'agost de 2026");
    expect(formatDataLlargaCa(new Date("2026-10-12T10:00:00Z"))).toBe("12 d'octubre de 2026");
    expect(formatDataLlargaCa(new Date("2026-03-31T10:00:00Z"))).toBe("31 de març de 2026");
  });
  it("usa la zona horària de Madrid", () => {
    // 23:30 UTC del 31/12 → ja és 1 de gener a Barcelona
    expect(formatDataLlargaCa(new Date("2025-12-31T23:30:00Z"))).toBe("1 de gener de 2026");
  });
});

describe("text pla", () => {
  it("substitueix coneguts i deixa desconeguts o sense valor", () => {
    const t = "Hola {{ diputat }}, {{num}} — {{desconegut}} {{grup}}";
    expect(replacePlaceholdersText(t, { diputat: "Anna", num: "7" })).toBe("Hola Anna, 7 — {{desconegut}} {{grup}}");
    expect(findPlaceholders(t).sort()).toEqual(["diputat", "grup", "num"]);
  });
});

describe("XML de Word", () => {
  it("marcador partit en diverses runs conserva el format de la primera", () => {
    const xml =
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Diputat: {{dipu</w:t></w:r><w:r><w:t>tat</w:t></w:r><w:r><w:t xml:space="preserve">}} fi</w:t></w:r></w:p>';
    const out = replacePlaceholdersWordXml(xml, { diputat: "Joan & Maria <x>" });
    expect(out).toBe(
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Diputat: Joan &amp; Maria &lt;x&gt;</w:t></w:r><w:r><w:t xml:space="preserve"></w:t></w:r><w:r><w:t xml:space="preserve"> fi</w:t></w:r></w:p>'
    );
  });
  it("no creua paràgrafs i respecta entitats existents", () => {
    const xml = "<w:p><w:r><w:t>A &amp; {{</w:t></w:r></w:p><w:p><w:r><w:t>titol}}</w:t></w:r></w:p>";
    expect(replacePlaceholdersWordXml(xml, { titol: "X" })).toBe(xml);
    const xml2 = "<w:p><w:r><w:t>A &amp; {{titol}}</w:t></w:r></w:p>";
    expect(replacePlaceholdersWordXml(xml2, { titol: "B" })).toBe('<w:p><w:r><w:t xml:space="preserve">A &amp; B</w:t></w:r></w:p>');
  });
  it("diversos marcadors al mateix paràgraf", () => {
    const xml = "<w:p><w:r><w:t>{{num}}/{{leg</w:t></w:r><w:r><w:t>islatura}} {{titol}}</w:t></w:r></w:p>";
    const out = replacePlaceholdersWordXml(xml, { num: "12", legislatura: "15", titol: "T" });
    expect(out).toContain(">12/15</w:t>");
    expect(out).toContain("> T</w:t>");
  });
});

describe(".docx generat amb la llibreria docx", () => {
  it("substitueix marcadors partits en runs, capçalera inclosa", async () => {
    const doc = new Document({
      sections: [{
        headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun("Legislatura {{legisla"), new TextRun({ text: "tura}}", italics: true })] })] }) },
        children: [
          new Paragraph({ children: [new TextRun({ text: "Proposta núm. {{", bold: true }), new TextRun("num"), new TextRun({ text: "}}", bold: true })] }),
          new Paragraph({ children: [new TextRun("{{diputat}}, de la {{comissio}}, a {{data_llarga_ca}}.")] }),
          new Paragraph({ children: [new TextRun("Sense canvis {{altre}}")] }),
        ],
      }],
    });
    const buf = await Packer.toBuffer(doc);
    const before = await docxPlainText(buf);
    expect(findPlaceholders(before).sort()).toEqual(["comissio", "data_llarga_ca", "diputat", "legislatura", "num"]);

    const out = await replacePlaceholdersDocx(buf, {
      num: "42", diputat: "Anna Puig", comissio: "Comissió d'Educació", data_llarga_ca: "25 de setembre de 2026", legislatura: "15",
    });
    const text = await docxPlainText(out);
    expect(text).toContain("Proposta núm. 42");
    expect(text).toContain("Anna Puig, de la Comissió d'Educació, a 25 de setembre de 2026.");
    expect(text).toContain("Legislatura 15");
    expect(text).toContain("Sense canvis {{altre}}");
    expect(text).not.toMatch(/\{\{(num|diputat|legislatura)/);

    // El format de la primera run (negreta) es conserva
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toMatch(/<w:b\/>[\s\S]*?<w:t xml:space="preserve">Proposta núm\. 42<\/w:t>/);
  });
});

describe("utilitats", () => {
  it("plantillaKind", () => {
    expect(plantillaKind("a.DOCX")).toBe("docx");
    expect(plantillaKind("a.md")).toBe("text");
    expect(plantillaKind("a.txt")).toBe("text");
    expect(plantillaKind("a.pdf")).toBeNull();
  });
  it("nomFitxerNou", () => {
    expect(nomFitxerNou("Plantilla moció.docx", "Moció sobre / habitatge", 7)).toBe("7 - Moció sobre habitatge.docx");
    expect(nomFitxerNou("Moció (plantilla).md", "", null)).toBe("Moció.md");
  });
});
