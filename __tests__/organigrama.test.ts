import { describe, it, expect } from "vitest";
import { autoLayout, buildTree, computeStats, descendants, hiddenByCollapse, wouldCreateCycle } from "@/lib/organigrama/layout";
import { TEMPLATES } from "@/lib/organigrama/templates";
import { buildFromRows, guessMapping } from "@/lib/organigrama/import";
import { createSchema, dadesSchema, updateSchema } from "@/lib/organigrama/schema";
import { DEFAULT_CONFIG, normalizeDocument, resolveAccent, type OrgEdge, type OrgNode } from "@/lib/organigrama/types";

const node = (id: string, extra: Partial<OrgNode["data"]> = {}): OrgNode => ({
  id, type: "persona", position: { x: 0, y: 0 }, data: { nom: id, ...extra },
});
const edge = (source: string, target: string, kind: "jerarquia" | "coordinacio" = "jerarquia"): OrgEdge => ({
  id: `${source}-${target}`, source, target, type: "org", data: { kind },
});

describe("Organigrama — arbre jeràrquic", () => {
  const nodes = ["a", "b", "c", "d"].map((id) => node(id));
  const edges = [edge("a", "b"), edge("b", "c"), edge("a", "d"), edge("c", "d", "coordinacio")];

  it("només les connexions de jerarquia defineixen l'arbre", () => {
    const t = buildTree(nodes, edges);
    expect(t.parentOf.get("d")).toBe("a");
    expect(descendants(t, "a").sort()).toEqual(["b", "c", "d"]);
  });

  it("detecta cicles", () => {
    const t = buildTree(nodes, edges);
    expect(wouldCreateCycle(t, "c", "a")).toBe(true);
    expect(wouldCreateCycle(t, "d", "c")).toBe(false);
  });

  it("amaga els descendents d'una branca plegada", () => {
    const ns = nodes.map((n) => (n.id === "b" ? { ...n, data: { ...n.data, collapsed: true } } : n));
    const hidden = hiddenByCollapse(ns, buildTree(ns, edges));
    expect(Array.from(hidden)).toEqual(["c"]);
  });

  it("l'auto-layout posa els subordinats per sota del superior (TB)", () => {
    const laid = autoLayout(nodes, edges, { direction: "TB", rankSep: 80, nodeSep: 40 });
    const y = (id: string) => laid.find((n) => n.id === id)!.position.y;
    expect(y("b")).toBeGreaterThan(y("a"));
    expect(y("c")).toBeGreaterThan(y("b"));
  });

  it("compta persones i vacants (incloent membres d'òrgans)", () => {
    const s = computeStats(
      [
        node("p1"),
        node("p2", { estat: "VACANT" }),
        { id: "o", type: "organ", position: { x: 0, y: 0 }, data: { nom: "CEN", membres: [{ id: "m", nom: "", vacant: true }] } },
      ],
      [edge("o", "p1"), edge("o", "p2")],
    );
    expect(s).toMatchObject({ persones: 3, vacants: 2, organs: 1 });
    expect(s.perOrgan[0]).toMatchObject({ id: "o", persones: 3, vacants: 2 });
  });
});

describe("Organigrama — plantilles", () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))("%s genera un document vàlid", (_id, t) => {
    const doc = t.build({ territori: "Osona" });
    expect(dadesSchema.safeParse(doc).success).toBe(true);
    const ids = new Set(doc.nodes.map((n) => n.id));
    expect(ids.size).toBe(doc.nodes.length);
    for (const e of doc.edges) {
      expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    }
  });

  it("el comitè comarcal inclou els comitès locals de la comarca", () => {
    const doc = TEMPLATES.find((t) => t.id === "comarcal")!.build({ territori: "Osona" });
    expect(doc.nodes.some((n) => n.data.nom === "Comitè Local de Vic")).toBe(true);
  });
});

describe("Organigrama — importació de full de càlcul", () => {
  it("endevina les columnes i crea la jerarquia a partir del superior", () => {
    const headers = ["Nom i cognoms", "Càrrec", "Depèn de", "Correu"];
    const mapping = guessMapping(headers);
    expect(mapping).toMatchObject({ nom: "Nom i cognoms", carrec: "Càrrec", superior: "Depèn de", email: "Correu" });
    const rows = [
      { "Nom i cognoms": "Anna", "Càrrec": "Presidenta", "Depèn de": "", Correu: "anna@exemple.cat" },
      { "Nom i cognoms": "Pere", "Càrrec": "Secretari", "Depèn de": "Anna", Correu: "no-valid" },
      { "Nom i cognoms": "Laia", "Càrrec": "Tresorera", "Depèn de": "Desconegut", Correu: "" },
    ];
    const res = buildFromRows(rows, mapping, DEFAULT_CONFIG);
    expect(res.nodes).toHaveLength(3);
    expect(res.edges).toHaveLength(1);
    expect(res.issues.map((i) => i.row)).toEqual([3, 4]);
  });
});

describe("Organigrama — validació de l'API", () => {
  it("rebutja noms buits i miniatures que no són imatges", () => {
    expect(createSchema.safeParse({ nom: "  " }).success).toBe(false);
    expect(updateSchema.safeParse({ miniatura: "javascript:alert(1)" }).success).toBe(false);
    expect(updateSchema.safeParse({ miniatura: "data:image/jpeg;base64,AAAA" }).success).toBe(true);
  });

  it("rebutja posicions no finites", () => {
    const bad = { versio: 1, nodes: [{ id: "a", type: "persona", position: { x: Infinity, y: 0 }, data: {} }], edges: [] };
    expect(dadesSchema.safeParse(bad).success).toBe(false);
  });
});

describe("Organigrama — utilitats", () => {
  it("normalitza documents antics o parcials", () => {
    const doc = normalizeDocument({ nodes: [], edges: [{ id: "e", source: "a", target: "b" }], config: { theme: "fosc" } });
    expect(doc.config.theme).toBe("fosc");
    expect(doc.config.cardFields.foto).toBe(true);
    expect(doc.edges[0].data?.kind).toBe("jerarquia");
  });

  it("resol colors de la paleta i colors hex personalitzats", () => {
    expect(resolveAccent("verd").base).toBe("#16A34A");
    const c = resolveAccent("#123456");
    expect(c.base).toBe("#123456");
    expect(c.tint).toMatch(/^#[0-9a-f]{6}$/);
  });
});
