import { describe, it, expect } from "vitest";
import { Document, Packer, Paragraph, TextRun, Header } from "docx";
import JSZip from "jszip";
import {
  redactText,
  redactDocxXml,
  isLocalOllamaHost,
  parseLlmNames,
  validateRevisio,
  anonymizedName,
  anonFormatOf,
  scrubCoreXml,
  toPdfSafeText,
  MARCA_DOCX,
} from "@/lib/drive-anonimitza-core";
import { redactDocxBuffer, buildSimplifiedPdf } from "@/lib/drive-anonimitza";
import { findPii } from "@/lib/pii-detector";
import { vi } from "vitest";

// drive-anonimitza importa mòduls de servidor (prisma, drive-ia…): només en fem
// servir les funcions de buffers, sense BD.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

describe("redactText", () => {
  it("substitueix totes les aparicions, el valor més llarg primer", () => {
    const r = redactText("Anna Puig i Anna. DNI 12345678Z, 12345678Z.", ["Anna", "Anna Puig", "12345678Z"]);
    expect(r.text).toBe("[ANONIMITZAT] i [ANONIMITZAT]. DNI [ANONIMITZAT], [ANONIMITZAT].");
    expect(r.count).toBe(4);
  });
  it("escapa caràcters especials", () => {
    expect(redactText("tel (+34) 612.345.678", ["612.345.678"]).text).toBe("tel (+34) [ANONIMITZAT]");
    expect(redactText("a.b", ["a*b"]).count).toBe(0);
  });
});

describe("redactDocxXml", () => {
  it("anonimitza valors partits entre runs i conserva la resta", () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>DNI: 1234</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>5678Z</w:t></w:r><w:r><w:t xml:space="preserve"> i prou &amp; més</w:t></w:r></w:p></w:body></w:document>';
    const r = redactDocxXml(xml, ["12345678Z"]);
    expect(r.count).toBe(1);
    expect(r.xml).toContain(`DNI: ${MARCA_DOCX}</w:t>`);
    expect(r.xml).not.toContain("5678Z");
    expect(r.xml).toContain("<w:b/>");
    expect(r.xml).toContain(" i prou &amp; més");
  });
  it("no creua paràgrafs", () => {
    const xml = "<w:p><w:r><w:t>Anna</w:t></w:r></w:p><w:p><w:r><w:t>Puig</w:t></w:r></w:p>";
    expect(redactDocxXml(xml, ["AnnaPuig"]).count).toBe(0);
  });
  it("també als codis de camp (mailto)", () => {
    const xml = '<w:p><w:r><w:instrText> HYPERLINK "mailto:anna@example.cat" </w:instrText></w:r><w:r><w:t>anna@example.cat</w:t></w:r></w:p>';
    const r = redactDocxXml(xml, ["anna@example.cat"]);
    expect(r.xml).not.toContain("anna@example.cat");
  });
});

describe("DOCX generat", () => {
  it("redactDocxBuffer elimina les dades del document, capçalera i metadades", async () => {
    const doc = new Document({
      creator: "Anna Puig",
      sections: [{
        headers: { default: new Header({ children: [new Paragraph("Fitxa de Anna Puig")] }) },
        children: [
          new Paragraph({ children: [new TextRun("La militant "), new TextRun({ text: "Anna ", bold: true }), new TextRun("Puig té DNI 12345678Z")] }),
          new Paragraph("Telèfon +34 612 34 56 78, correu anna.puig@example.cat"),
          new Paragraph("Text neutre que s'ha de mantenir."),
        ],
      }],
    });
    const buf = await Packer.toBuffer(doc);
    const originalText = (await (await JSZip.loadAsync(buf)).file("word/document.xml")!.async("string"));
    expect(originalText).toContain("12345678Z");

    const valors = ["Anna Puig", ...findPii("DNI 12345678Z tel +34 612 34 56 78 anna.puig@example.cat").map((m) => m.valor)];
    const r = await redactDocxBuffer(Buffer.from(buf), valors);
    expect(r.count).toBeGreaterThanOrEqual(5);

    const zip = await JSZip.loadAsync(r.buffer);
    const docXml = await zip.file("word/document.xml")!.async("string");
    for (const v of ["12345678Z", "612 34 56 78", "anna.puig@example.cat", "Puig"]) expect(docXml).not.toContain(v);
    expect(docXml).toContain(MARCA_DOCX);
    expect(docXml).toContain("Text neutre que s");
    const headerName = Object.keys(zip.files).find((n) => /^word\/header\d*\.xml$/.test(n))!;
    expect(await zip.file(headerName)!.async("string")).not.toContain("Anna Puig");
    expect(await zip.file("docProps/core.xml")!.async("string")).not.toContain("Anna Puig");

    // Continua sent un .docx llegible
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: r.buffer });
    expect(value).toContain("La militant █████ té DNI █████");
  });
});

describe("PDF simplificat", () => {
  it("genera un PDF vàlid amb l'avís", async () => {
    const pdf = await buildSimplifiedPdf("Línia 1 amb [ANONIMITZAT]\n\n" + "paraula ".repeat(2000), "doc (anonimitzat).pdf");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
  it("toPdfSafeText", () => {
    expect(toPdfSafeText("l’àvia — ok █ ç")).toBe("l'àvia - ok ? ç");
  });
});

describe("utilitats", () => {
  it("isLocalOllamaHost", () => {
    expect(isLocalOllamaHost(undefined)).toBe(true);
    expect(isLocalOllamaHost("http://localhost:11434")).toBe(true);
    expect(isLocalOllamaHost("http://127.0.0.1:11434")).toBe(true);
    expect(isLocalOllamaHost("http://ollama:11434")).toBe(true);
    expect(isLocalOllamaHost("http://192.168.1.20:11434")).toBe(true);
    expect(isLocalOllamaHost("http://172.20.0.5:11434")).toBe(true);
    expect(isLocalOllamaHost("http://gpu.internal:11434")).toBe(true);
    expect(isLocalOllamaHost("https://ollama.com")).toBe(false);
    expect(isLocalOllamaHost("https://api.example.org/ollama")).toBe(false);
    expect(isLocalOllamaHost("http://8.8.8.8:11434")).toBe(false);
    expect(isLocalOllamaHost("http://172.32.0.1")).toBe(false);
    expect(isLocalOllamaHost("no és una url")).toBe(false);
  });

  it("parseLlmNames filtra al·lucinacions", () => {
    const text = "Reunió amb Joan Garcia i Maria López.";
    expect(parseLlmNames('{"noms":["Joan Garcia","Pere Inventat","maria lópez","Maria López","X"]}', text)).toEqual(["Joan Garcia", "Maria López"]);
    expect(parseLlmNames("no json", text)).toEqual([]);
    expect(parseLlmNames(null, text)).toEqual([]);
  });

  it("validateRevisio", () => {
    expect(validateRevisio({ revisio: [{ tipus: "DNI", valor: "12345678Z", accio: "ocultar" }] }).ok).toBe(true);
    expect(validateRevisio({ revisio: [{ tipus: "DNI", valor: "12345678Z", accio: "mantenir" }] }).ok).toBe(false);
    expect(validateRevisio({ revisio: [{ tipus: "FOO", valor: "x", accio: "ocultar" }] }).ok).toBe(false);
    expect(validateRevisio({}).ok).toBe(false);
    expect(validateRevisio({ revisio: [{ tipus: "EMAIL", valor: "x".repeat(301), accio: "ocultar" }] }).ok).toBe(false);
  });

  it("noms i formats", () => {
    expect(anonymizedName("informe.docx")).toBe("informe (anonimitzat).docx");
    expect(anonymizedName("LLEGEIX")).toBe("LLEGEIX (anonimitzat)");
    expect(anonFormatOf("a.docx", null)).toBe("docx");
    expect(anonFormatOf("a.PDF", null)).toBe("pdf");
    expect(anonFormatOf("a.csv", "text/csv")).toBe("text");
    expect(anonFormatOf("a.xlsx", null)).toBeNull();
    expect(scrubCoreXml("<dc:creator>Anna</dc:creator><cp:lastModifiedBy>Pere</cp:lastModifiedBy>")).toBe("<dc:creator></dc:creator><cp:lastModifiedBy></cp:lastModifiedBy>");
  });
});
