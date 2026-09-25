import { describe, it, expect } from "vitest";
import {
  evaluateDriveAccess,
  buildDriveRuta,
  groupChains,
  mergeDriveRankings,
  stripHighlight,
  extractHighlightSnippet,
  driveHitSnippet,
  paginateText,
  type DriveChainRow,
} from "@/lib/drive-mcp-helpers";

function row(id: string, parentId: string | null, extra: Partial<DriveChainRow> = {}): DriveChainRow {
  return { id, parentId, nom: id.toUpperCase(), tipus: "CARPETA", ownerId: "u1", esCompartit: false, eliminat: false, ...extra };
}

const U1 = { id: "u1", role: "ASSESSOR" };
const U2 = { id: "u2", role: "ASSESSOR" };
const ADMIN = { id: "adm", role: "ADMIN" };

describe("evaluateDriveAccess", () => {
  const chain = [row("f", "b", { tipus: "FITXER" }), row("b", "a"), row("a", null)];

  it("cadena buida → NOT_FOUND", () => {
    expect(evaluateDriveAccess([], U1)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
  it("propietari té accés; un altre usuari no", () => {
    expect(evaluateDriveAccess(chain, U1)).toEqual({ ok: true, via: "owner" });
    expect(evaluateDriveAccess(chain, U2)).toEqual({ ok: false, reason: "FORBIDDEN" });
  });
  it("admin sempre té accés (excepte a la paperera)", () => {
    expect(evaluateDriveAccess(chain, ADMIN)).toEqual({ ok: true, via: "admin" });
    const dead = [chain[0], { ...chain[1], eliminat: true }, chain[2]];
    expect(evaluateDriveAccess(dead, ADMIN)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
  it("Espai Comú és accessible per a tothom", () => {
    const comu = chain.map((r) => ({ ...r, ownerId: null, esCompartit: true }));
    expect(evaluateDriveAccess(comu, U2)).toEqual({ ok: true, via: "espai_comu" });
  });
  it("un avantpassat a la paperera oculta el node fins i tot al propietari", () => {
    const dead = [chain[0], chain[1], { ...chain[2], eliminat: true }];
    expect(evaluateDriveAccess(dead, U1)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
  it("compartició USER/GRUP sobre el node o un avantpassat dona accés", () => {
    expect(evaluateDriveAccess(chain, U2, new Set(["f"]))).toEqual({ ok: true, via: "share" });
    expect(evaluateDriveAccess(chain, U2, new Set(["a"]))).toEqual({ ok: true, via: "share" });
    expect(evaluateDriveAccess(chain, U2, new Set(["altre"]))).toEqual({ ok: false, reason: "FORBIDDEN" });
  });
});

describe("buildDriveRuta", () => {
  it("construeix la ruta de carpetes sense el nom del node", () => {
    const chain = [row("f", "b"), row("b", "a"), row("a", null)];
    expect(buildDriveRuta(chain, "u1")).toBe("El meu Drive/A/B");
    expect(buildDriveRuta(chain, "u2")).toBe("Drive de tercers/A/B");
    expect(buildDriveRuta([row("a", null, { esCompartit: true })], "u2")).toBe("Espai Comú");
    expect(buildDriveRuta([])).toBe("");
  });
});

describe("groupChains", () => {
  it("agrupa per origen i ordena per profunditat", () => {
    const rows = [
      { ...row("a", null), origin: "f", depth: 1 },
      { ...row("f", "a"), origin: "f", depth: 0 },
      { ...row("g", null), origin: "g", depth: 0 },
    ];
    const m = groupChains(rows);
    expect(m.get("f")!.map((r) => r.id)).toEqual(["f", "a"]);
    expect(m.get("g")!.map((r) => r.id)).toEqual(["g"]);
    expect(m.get("f")![0]).not.toHaveProperty("origin");
  });
});

describe("mergeDriveRankings", () => {
  it("deduplica i premia els ids presents a les dues llistes", () => {
    const r = mergeDriveRankings(["x", "y", "x"], ["z", "y"]);
    expect(r.map((h) => h.id)).toEqual(["y", "x", "z"]);
    expect(r[0].sources).toEqual(["fulltext", "semantic"]);
    expect(new Set(r.map((h) => h.id)).size).toBe(3);
  });
  it("normalitza a 1 el cas ideal (primer a totes dues) i funciona amb llistes buides", () => {
    expect(mergeDriveRankings(["a"], ["a"])[0].score).toBeCloseTo(1);
    expect(mergeDriveRankings([], [])).toEqual([]);
    expect(mergeDriveRankings([], ["a"])[0].sources).toEqual(["semantic"]);
  });
  it("una coincidència literal al capdamunt supera la primera semàntica", () => {
    const r = mergeDriveRankings(["lit"], ["sem"]);
    expect(r[0].id).toBe("lit");
  });
});

describe("snippets ressaltats", () => {
  it("stripHighlight treu les etiquetes <mark>", () => {
    expect(stripHighlight("a <mark>b</mark>  c")).toBe("a b c");
  });
  it("extractHighlightSnippet retorna null sense coincidència", () => {
    expect(extractHighlightSnippet(null)).toBeNull();
    expect(extractHighlightSnippet("sense res")).toBeNull();
  });
  it("retalla al voltant de la coincidència i afegeix el·lipsis", () => {
    const long = "paraula ".repeat(100) + "<mark>expedient</mark> 2026/123 " + "final ".repeat(100);
    const s = extractHighlightSnippet(long, 80)!;
    expect(s).toContain("expedient");
    expect(s).not.toContain("<mark>");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(82);
  });
  it("text curt sense el·lipsis", () => {
    expect(extractHighlightSnippet("<mark>Acta</mark> del ple", 80)).toBe("Acta del ple");
  });
  it("driveHitSnippet prioritza textExtret, després resumIA i nom", () => {
    expect(driveHitSnippet({ textExtret: "x <mark>a</mark>", resumIA: "<mark>b</mark>" })).toBe("x a");
    expect(driveHitSnippet({ textExtret: "res", resumIA: "<mark>b</mark>" })).toBe("b");
    expect(driveHitSnippet({ nom: "<mark>Pla</mark>.pdf" })).toBe("Pla.pdf");
    expect(driveHitSnippet(undefined)).toBeNull();
  });
});

describe("paginateText", () => {
  it("text nul", () => {
    expect(paginateText(null)).toEqual({ text: null, offset: 0, totalChars: 0, nextOffset: null, truncated: false });
  });
  it("pagina amb offset i nextOffset", () => {
    const t = "abcdefghij";
    expect(paginateText(t, 0, 4)).toEqual({ text: "abcd", offset: 0, totalChars: 10, nextOffset: 4, truncated: true });
    expect(paginateText(t, 8, 4)).toEqual({ text: "ij", offset: 8, totalChars: 10, nextOffset: null, truncated: true });
    expect(paginateText(t, 0, 20)).toMatchObject({ text: t, nextOffset: null, truncated: false });
  });
  it("normalitza offsets fora de rang", () => {
    expect(paginateText("abc", -5, 2).offset).toBe(0);
    expect(paginateText("abc", 99, 2)).toMatchObject({ text: "", offset: 3, nextOffset: null });
    expect(paginateText("abc", NaN, 2).offset).toBe(0);
  });
});
