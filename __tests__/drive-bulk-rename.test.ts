import { describe, it, expect } from "vitest";
import {
  applyPattern,
  buildReplacer,
  computeBulkRename,
  formatPatternDate,
  splitExt,
  unsafeRegexReason,
  validateRenameOptions,
  type BulkRenameItem,
} from "@/lib/drive-bulk-rename";

const f = (id: string, nom: string, extra: Partial<BulkRenameItem> = {}): BulkRenameItem => ({
  id, nom, tipus: "FITXER", parentId: "p", data: new Date(2026, 8, 5, 14, 7), ...extra,
});

describe("splitExt", () => {
  it("separa l'extensió dels fitxers", () => {
    expect(splitExt("informe.final.pdf", "FITXER")).toEqual({ base: "informe.final", ext: ".pdf" });
    expect(splitExt("README", "FITXER")).toEqual({ base: "README", ext: "" });
    expect(splitExt(".env", "FITXER")).toEqual({ base: ".env", ext: "" });
  });
  it("les carpetes no tenen extensió", () => {
    expect(splitExt("v1.2", "CARPETA")).toEqual({ base: "v1.2", ext: "" });
  });
});

describe("applyPattern", () => {
  it("fitxes {nom} {n} {n:03} {ext} {data}", () => {
    const it0 = f("a", "foto.JPG");
    expect(applyPattern("{nom}-{n}", it0, 0).nom).toBe("foto-1");
    expect(applyPattern("{n:03}_{nom}", it0, 4).nom).toBe("005_foto");
    expect(applyPattern("{n}", it0, 0, 10).nom).toBe("10");
    expect(applyPattern("{data:YYYY-MM-DD} {nom}.{ext}", it0, 0)).toEqual({ nom: "2026-09-05 foto.JPG", usaExt: true });
    expect(applyPattern("{data}", it0, 0).nom).toBe("2026-09-05");
    expect(applyPattern("{data:DD.MM.YY HHhmm}", it0, 0).nom).toBe("05.09.26 14h07");
  });
  it("fitxes desconegudes es deixen tal qual", () => {
    expect(applyPattern("{foo}{nom}", f("a", "x.txt"), 0).nom).toBe("{foo}x");
  });
  it("sense extensió, '.{ext}' no deixa un punt final", () => {
    expect(applyPattern("{nom}.{ext}", f("a", "LLEGEIX"), 0).nom).toBe("LLEGEIX");
  });
  it("formatPatternDate amb data invàlida", () => {
    expect(formatPatternDate(new Date("x"), "YYYY")).toBe("");
  });
});

describe("buildReplacer", () => {
  it("literal, sense distingir majúscules per defecte", () => {
    const r = buildReplacer({ cerca: "ESB.", substitueix: "$1" });
    expect("error" in r).toBe(false);
    if (!("error" in r)) expect(r.fn("esb. esb.x")).toBe("$1 $1x");
  });
  it("regex amb grups", () => {
    const r = buildReplacer({ cerca: "(\\d{4})-(\\d{2})", substitueix: "$2-$1", regex: true });
    if ("error" in r) throw new Error(r.error);
    expect(r.fn("acta 2026-09")).toBe("acta 09-2026");
  });
  it("regex no vàlida o perillosa", () => {
    expect(buildReplacer({ cerca: "(", regex: true })).toEqual({ error: "Expressió regular no vàlida" });
    expect(unsafeRegexReason("(a+)+$")).not.toBeNull();
    expect(unsafeRegexReason("(a|aa)*")).not.toBeNull();
    expect(unsafeRegexReason("(x)\\1")).not.toBeNull();
    expect(unsafeRegexReason("^(\\d{4})-(\\d{2})")).toBeNull();
  });
  it("majúscules", () => {
    const r = buildReplacer({ cerca: "a", substitueix: "o", majuscules: true });
    if ("error" in r) throw new Error(r.error);
    expect(r.fn("Aa")).toBe("Ao");
  });
});

describe("validateRenameOptions", () => {
  it("rebutja valors invàlids", () => {
    expect(validateRenameOptions({ inici: -1 })).not.toBeNull();
    expect(validateRenameOptions({ patro: "x".repeat(300) })).not.toBeNull();
    expect(validateRenameOptions({ patro: "{nom}" })).toBeNull();
  });
});

describe("computeBulkRename", () => {
  it("conserva l'extensió si el patró no la fa servir", () => {
    const out = computeBulkRename([f("a", "acta.pdf"), f("b", "b.docx")], { patro: "Ple {n:02}" });
    expect(out.map((r) => r.nou)).toEqual(["Ple 01.pdf", "Ple 02.docx"]);
    expect(out.every((r) => r.canvia)).toBe(true);
  });

  it("cerca/substitueix només sobre el nom sense extensió", () => {
    const out = computeBulkRename([f("a", "pdf-esborrany.pdf")], { cerca: "pdf", substitueix: "doc" });
    expect(out[0].nou).toBe("doc-esborrany.pdf");
  });

  it("marca els que no canvien", () => {
    const out = computeBulkRename([f("a", "x.txt")], {});
    expect(out[0]).toMatchObject({ nou: "x.txt", canvia: false });
  });

  it("resol col·lisions dins del lot i amb germans existents", () => {
    const siblings = new Map([["p", ["Acta.pdf"]]]);
    const out = computeBulkRename([f("a", "u.pdf"), f("b", "v.pdf")], { patro: "acta" }, siblings);
    expect(out.map((r) => r.nou)).toEqual(["acta (2).pdf", "acta (3).pdf"]);
    expect(out.every((r) => r.colisio)).toBe(true);
  });

  it("germans de carpetes diferents no col·lideixen", () => {
    const out = computeBulkRename([f("a", "u.pdf", { parentId: "p1" }), f("b", "v.pdf", { parentId: "p2" })], { patro: "acta" });
    expect(out.map((r) => r.nou)).toEqual(["acta.pdf", "acta.pdf"]);
  });

  it("un element que no canvia reserva el seu nom", () => {
    const out = computeBulkRename([f("a", "u.pdf"), f("b", "acta.pdf")], { cerca: "u", substitueix: "acta" });
    expect(out[1]).toMatchObject({ nou: "acta.pdf", canvia: false });
    expect(out[0].nou).toBe("acta (2).pdf");
  });

  it("canviar només les majúscules no és col·lisió", () => {
    const out = computeBulkRename([f("a", "acta.pdf")], { cerca: "acta", substitueix: "ACTA", majuscules: true });
    expect(out[0]).toMatchObject({ nou: "ACTA.pdf", canvia: true });
    expect(out[0].colisio).toBeUndefined();
  });

  it("valida els noms resultants (extensions bloquejades, separadors, buit)", () => {
    const out = computeBulkRename(
      [f("a", "script.txt"), f("b", "b.txt"), f("c", "c.txt")],
      { patro: "{nom}", cerca: "^(script|b|c)$", substitueix: "", regex: true }
    );
    expect(out.every((r) => r.error)).toBe(true);
    const exe = computeBulkRename([f("a", "a.txt")], { patro: "virus.exe.{ext}" });
    expect(exe[0].nou).toBe("virus.exe.txt");
    const exe2 = computeBulkRename([f("a", "a.txt")], { patro: "{nom}.exe", cerca: "", substitueix: "" });
    expect(exe2[0].nou).toBe("a.exe.txt");
    const blocked = computeBulkRename([f("a", "a.txt")], { patro: "{nom}.exe{ext}", cerca: "\\.txt$", regex: true });
    // {ext} → "txt" (sense punt): "a.exetxt" no té extensió bloquejada
    expect(blocked[0].error).toBeUndefined();
    const realBlocked = computeBulkRename([f("a", "a.txt")], { patro: "{nom}.exe" , cerca: "" }).map((r) => r.nou);
    expect(realBlocked).toEqual(["a.exe.txt"]);
    const direct = computeBulkRename([f("a", "a.txt")], { patro: "x.{ext}", cerca: "txt", substitueix: "sh" });
    expect(direct[0].error).toMatch(/no permesa/);
    const slash = computeBulkRename([f("a", "a.txt")], { patro: "a/b" });
    expect(slash[0].error).toBeDefined();
  });

  it("opcions invàlides → error a tots els elements", () => {
    const out = computeBulkRename([f("a", "a.txt")], { cerca: "(a+)+", regex: true });
    expect(out[0].error).toMatch(/complexa/);
    expect(out[0].nou).toBeNull();
  });

  it("carpetes: el patró s'aplica al nom sencer", () => {
    const out = computeBulkRename([f("a", "v1.2", { tipus: "CARPETA" })], { patro: "{nom} arxiu" });
    expect(out[0].nou).toBe("v1.2 arxiu");
  });
});
