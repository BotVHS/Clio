import { describe, it, expect } from "vitest";
import { buildAskPrompt, extractCitations, liveFileIdsInSubtree, type AskTreeRow } from "@/lib/drive-ask";

const row = (id: string, parentId: string | null, tipus: "FITXER" | "CARPETA", eliminat = false): AskTreeRow => ({
  id, parentId, tipus, eliminat,
});

describe("liveFileIdsInSubtree", () => {
  const rows = [
    row("root", null, "CARPETA"),
    row("f1", "root", "FITXER"),
    row("f2", "root", "FITXER", true), // a la paperera
    row("sub", "root", "CARPETA"),
    row("f3", "sub", "FITXER"),
    row("trashSub", "root", "CARPETA", true),
    row("f4", "trashSub", "FITXER"), // viu però dins una carpeta eliminada
  ];

  it("inclou fitxers vius i exclou la paperera (també per herència)", () => {
    expect(liveFileIdsInSubtree(rows, ["root"]).sort()).toEqual(["f1", "f3"]);
  });

  it("accepta fitxers com a arrels", () => {
    expect(liveFileIdsInSubtree(rows, ["f1", "f2"])).toEqual(["f1"]);
  });

  it("arrels inexistents → buit", () => {
    expect(liveFileIdsInSubtree(rows, ["nope"])).toEqual([]);
  });
});

describe("buildAskPrompt", () => {
  it("numera els fragments i inclou la pregunta", () => {
    const p = buildAskPrompt("Quin pressupost?", [
      { n: 1, nom: "a.pdf", text: "El pressupost és de 10 €." },
      { n: 2, nom: "b.docx", text: "Altres coses." },
    ]);
    expect(p).toContain("[1] (a.pdf)\nEl pressupost és de 10 €.");
    expect(p).toContain("[2] (b.docx)");
    expect(p).toContain("PREGUNTA: Quin pressupost?");
    expect(p).toMatch(/\[1\]/);
  });

  it("trunca fragments llargs", () => {
    const p = buildAskPrompt("?", [{ n: 1, nom: "x", text: "a".repeat(5000) }], 100);
    expect(p).not.toContain("a".repeat(101));
  });
});

describe("extractCitations", () => {
  it("extreu cites úniques dins el rang", () => {
    expect(extractCitations("Sí [2]. També [1][2] i [9].", 3)).toEqual([2, 1]);
  });
});
