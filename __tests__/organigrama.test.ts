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

// ─── Fase 2 ──────────────────────────────────────────────────────────────────
import { mindmapInfo, mindmapLayout } from "@/lib/organigrama/mindmap";
import { diffDocuments } from "@/lib/organigrama/diff";
import { newShareToken, sanitizeForPublic } from "@/lib/organigrama/share";
import { matchesFilter } from "@/components/organigrama/editor/focus";
import { forceLayout } from "@/lib/organigrama/force";
import { buildDirectory, normName } from "@/lib/organigrama/directori";

describe("Organigrama — mapa mental", () => {
  const nodes = ["root", "a", "b", "c", "d", "a1", "a2"].map((id) => node(id));
  const edges = [edge("root", "a"), edge("root", "b"), edge("root", "c"), edge("root", "d"), edge("a", "a1"), edge("a", "a2")];

  it("reparteix les branques a banda i banda de l'arrel", () => {
    const laid = mindmapLayout(nodes, edges, { levelGap: 80, siblingGap: 16 });
    const cx = (id: string) => laid.find((n) => n.id === id)!.position.x;
    const sides = ["a", "b", "c", "d"].map((id) => Math.sign(cx(id) - cx("root")));
    expect(sides).toContain(1);
    expect(sides).toContain(-1);
    // Els néts continuen cap enfora pel mateix costat que el seu pare
    const sideA = Math.sign(cx("a") - cx("root"));
    expect(Math.sign(cx("a1") - cx("a"))).toBe(sideA);
  });

  it("assigna profunditat i hereta el color de la branca", () => {
    const withColor = nodes.map((n) => (n.id === "a" ? { ...n, data: { ...n.data, color: "vermell" } } : n));
    const info = mindmapInfo(withColor, edges);
    expect(info.depth.get("root")).toBe(0);
    expect(info.depth.get("a2")).toBe(2);
    expect(info.color.get("a1")).toBe("vermell");
    expect(info.color.get("b")).not.toBe(info.color.get("c"));
  });
});

describe("Organigrama — comparació de versions", () => {
  it("detecta persones afegides, eliminades i canvis de càrrec o superior", () => {
    const before = { nodes: [node("a"), node("b", { carrec: "Vocal" }), node("c")], edges: [edge("a", "b"), edge("a", "c")] };
    const after = {
      nodes: [node("a"), node("b", { carrec: "Tresorer" }), node("d")],
      edges: [edge("a", "b"), edge("b", "d")],
    };
    const d = diffDocuments(before, after);
    expect(d.added.map((i) => i.id)).toEqual(["d"]);
    expect(d.removed.map((i) => i.id)).toEqual(["c"]);
    expect(d.changed[0].id).toBe("b");
    expect(d.changed[0].canvis[0]).toContain("Tresorer");
  });
});

describe("Organigrama — enllaç públic", () => {
  it("genera tokens llargs i únics", () => {
    const t = newShareToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newShareToken()).not.toBe(t);
  });

  it("treu contactes, notes i enllaços privats", () => {
    const doc = { versio: 1, nodes: [node("a", { email: "x@y.cat", telefon: "600", notes: "n", linkedDiagramId: "z", carrec: "C" })], edges: [] };
    const out = sanitizeForPublic(doc, true) as typeof doc;
    expect(out.nodes[0].data).toEqual({ nom: "a", carrec: "C" });
    const keep = sanitizeForPublic(doc, false) as typeof doc;
    expect(keep.nodes[0].data.email).toBe("x@y.cat");
    expect(keep.nodes[0].data.linkedDiagramId).toBeUndefined();
  });
});

describe("Organigrama — filtres", () => {
  it("filtra vacants, mandats per caducar i àmbit", () => {
    const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    expect(matchesFilter(node("v", { estat: "VACANT" }), { kind: "vacants" })).toBe(true);
    expect(matchesFilter(node("o"), { kind: "vacants" })).toBe(false);
    expect(matchesFilter(node("m", { fiMandat: soon }), { kind: "mandats" })).toBe(true);
    expect(matchesFilter(node("m", { fiMandat: "2099-01-01" }), { kind: "mandats" })).toBe(false);
    expect(matchesFilter(node("l", { ambit: "LOCAL" }), { kind: "ambit", ambit: "LOCAL" })).toBe(true);
  });
});

describe("Organigrama — layout de xarxa (forces)", () => {
  it("separa nodes que comencen superposats", () => {
    const nodes = ["a", "b", "c"].map((id) => ({ ...node(id), position: { x: 0, y: 0 } }));
    const edges = [edge("a", "b"), edge("a", "c")];
    const laid = forceLayout(nodes, edges, { linkDistance: 120, iterations: 100 });
    const dist = (i: string, j: string) => {
      const a = laid.find((n) => n.id === i)!.position;
      const b = laid.find((n) => n.id === j)!.position;
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    expect(dist("a", "b")).toBeGreaterThan(20);
    expect(dist("b", "c")).toBeGreaterThan(20);
  });

  it("no mou nodes bloquejats ni dins d'un grup", () => {
    const locked = { ...node("a", { locked: true }), position: { x: 5, y: 5 } };
    const nodes = [locked, node("b")];
    const laid = forceLayout(nodes, [edge("a", "b")], { linkDistance: 100, iterations: 50 });
    expect(laid.find((n) => n.id === "a")!.position).toEqual({ x: 5, y: 5 });
  });
});

describe("Organigrama — directori", () => {
  it("agrupa per userId per sobre del nom, i per nom normalitzat si no n'hi ha", () => {
    const docs = [
      { nodes: [node("a", { userId: "u1", carrec: "Secretari" })] },
      { nodes: [node("b", { userId: "u1", nom: "Anna Puig", carrec: "Vocal" })] },
      { nodes: [node("c", { nom: "Míriam Soler" })] },
      { nodes: [node("d", { nom: "MIRIAM SOLER", carrec: "Tresorera" })] },
    ];
    const dir = buildDirectory(docs);
    expect(dir).toHaveLength(2);
    const byUser = dir.find((d) => d.userId === "u1")!;
    expect(byUser.altresCarrecs).toContain("Vocal");
    const bySoler = dir.find((d) => normName(d.nom) === normName("Míriam Soler"))!;
    expect(bySoler.altresCarrecs).toContain("Tresorera");
  });

  it("ignora persones vacants", () => {
    expect(buildDirectory([{ nodes: [node("v", { estat: "VACANT" })] }])).toHaveLength(0);
  });
});
