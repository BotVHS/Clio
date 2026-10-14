import { describe, expect, it } from "vitest";
import {
  NOM_EMMASCARAT,
  empremta,
  fusionaDocument,
  generaDocument,
  idNodeCarrec,
  idNodeOrgan,
  marcaAtles,
  nivellInclos,
  protegeixNodesAtles,
  redactaNodesAtles,
  type AmbitFont,
  type DocOrganigrama,
  type OrganFont,
} from "@/lib/atles-organigrama";

const persona = (nom: string, cognoms: string | null = null) => ({ nom, cognoms, anonimitzada: false });

const executiuVic: OrganFont = {
  id: "o-vic",
  nom: "Comitè executiu local de Vic",
  ambitId: "M08298",
  ambitNom: "Vic",
  tipusNom: "Comitè executiu local",
  nivell: "LOCAL",
  estat: "CONSTITUIT",
  principal: true,
  carrecs: [
    { id: "c1", carrec: "President/a", persona: persona("Anna", "Puig"), lider: true },
    { id: "c2", carrec: "Secretari/ària", persona: null, lider: false },
    { id: "c3", carrec: "Regidor/a", persona: persona("Pere", "Serra"), lider: false, public: true },
  ],
};
const juntaVic: OrganFont = { ...executiuVic, id: "o-vic-junta", nom: "Junta local de Vic", tipusNom: "Junta", principal: false, carrecs: [] };
const govern: OrganFont = { ...executiuVic, id: "o-cat", nom: "Comitè de Govern", ambitId: "CAT", ambitNom: "Catalunya", nivell: "NACIONAL", carrecs: [{ id: "c9", carrec: "President/a", persona: persona("Joan"), lider: true }] };
const osona: OrganFont = { ...executiuVic, id: "o-osona", nom: "Comitè executiu comarcal d'Osona", ambitId: "D24", ambitNom: "Osona", nivell: "COMARCA", carrecs: [] };

const AMBITS: AmbitFont[] = [
  { id: "CAT", nom: "Catalunya", parentId: null },
  { id: "V02", nom: "Girona", parentId: "CAT" },
  { id: "D24", nom: "Osona", parentId: "V02" },
  { id: "M08298", nom: "Vic", parentId: "D24" },
  { id: "M08001", nom: "Abrera", parentId: "D24" },
];

describe("generació de l'organigrama a partir dels òrgans de l'Atles", () => {
  it("ORGAN: un node per a l'òrgan i un per càrrec, marcats com a de l'Atles", () => {
    const d = generaDocument({ abast: "ORGAN", organs: [executiuVic] });
    expect(d.nodes.map((n) => n.id)).toEqual([idNodeOrgan("o-vic"), idNodeCarrec("c1"), idNodeCarrec("c2"), idNodeCarrec("c3")]);
    expect(d.nodes.every((n) => marcaAtles(n)?.ambitId === "M08298")).toBe(true);
    const vacant = d.nodes.find((n) => n.id === idNodeCarrec("c2"))!;
    expect(vacant.data).toMatchObject({ nom: "Vacant", estat: "VACANT", carrec: "Secretari/ària" });
    expect(d.nodes[0].data.membres).toHaveLength(3);
    expect(d.edges).toHaveLength(3);
    expect(d.edges.every((e) => e.source === idNodeOrgan("o-vic") && e.data?.atles === true)).toBe(true);
    // Mai contactes
    expect(JSON.stringify(d)).not.toMatch(/email|telefon/);
  });

  it("AMBIT: els òrgans secundaris pengen del principal", () => {
    const d = generaDocument({ abast: "AMBIT", organs: [juntaVic, executiuVic] });
    expect(d.edges.find((e) => e.target === idNodeOrgan("o-vic-junta"))?.source).toBe(idNodeOrgan("o-vic"));
  });

  it("ARBRE: jerarquia nacional → comarca → local, saltant àmbits sense òrgan", () => {
    const d = generaDocument({ abast: "ARBRE", organs: [executiuVic, govern, osona], ambits: AMBITS });
    expect(d.nodes.filter((n) => n.type === "persona")).toHaveLength(0);
    const pare = (id: string) => d.edges.find((e) => e.target === idNodeOrgan(id))?.source;
    expect(pare("o-vic")).toBe(idNodeOrgan("o-osona"));
    // La vegueria no té òrgan: Osona penja del Comitè de Govern
    expect(pare("o-osona")).toBe(idNodeOrgan("o-cat"));
    expect(pare("o-cat")).toBeUndefined();
    // Disposició: cada nivell per sota del superior
    const y = (id: string) => d.nodes.find((n) => n.id === idNodeOrgan(id))!.position.y;
    expect(y("o-cat")).toBeLessThan(y("o-osona"));
    expect(y("o-osona")).toBeLessThan(y("o-vic"));
  });

  it("filtra per nivell orgànic", () => {
    expect(nivellInclos("LOCAL", "COMARCA")).toBe(false);
    expect(nivellInclos("COMARCA", "COMARCA")).toBe(true);
    expect(nivellInclos("NACIONAL", "LOCAL")).toBe(true);
    expect(nivellInclos("BARRI", null)).toBe(true);
  });
});

describe("sincronització (fusió)", () => {
  const gen0 = generaDocument({ abast: "ORGAN", organs: [executiuVic] });

  it("conserva els nodes propis, la posició i l'estil; actualitza, afegeix i elimina els de l'Atles", () => {
    const desat: DocOrganigrama = {
      ...gen0,
      viewport: { x: 1, y: 2, zoom: 1 },
      nodes: [
        ...gen0.nodes.map((n) => (n.id === idNodeCarrec("c1") ? { ...n, position: { x: 999, y: 888 }, data: { ...n.data, color: "vermell", nom: "Editat a mà" } } : n)),
        { id: "propi-1", type: "text", position: { x: 5, y: 5 }, data: { text: "Nota pròpia" } },
      ],
      edges: [...gen0.edges, { id: "e-propia", source: idNodeCarrec("c1"), target: "propi-1", data: { kind: "dependencia" } }, { id: "e-morta", source: idNodeCarrec("c3"), target: "propi-1", data: { kind: "dependencia" } }],
    };
    const nou: OrganFont = {
      ...executiuVic,
      carrecs: [
        { id: "c1", carrec: "President/a", persona: persona("Anna", "Puig i Vila"), lider: true },
        { id: "c2", carrec: "Secretari/ària", persona: persona("Marc"), lider: false },
        { id: "c4", carrec: "Tresorer/a", persona: persona("Laia"), lider: false },
      ],
    };
    const { doc, resum } = fusionaDocument(desat, generaDocument({ abast: "ORGAN", organs: [nou] }));
    expect(resum).toEqual({ afegits: 1, actualitzats: 3, eliminats: 1, propis: 1 });
    const c1 = doc.nodes.find((n) => n.id === idNodeCarrec("c1"))!;
    expect(c1.position).toEqual({ x: 999, y: 888 });
    expect(c1.data.color).toBe("vermell");
    expect(c1.data.nom).toBe("Anna Puig i Vila");
    expect(doc.nodes.some((n) => n.id === "propi-1")).toBe(true);
    expect(doc.nodes.some((n) => n.id === idNodeCarrec("c3"))).toBe(false);
    expect(doc.edges.some((e) => e.id === "e-propia")).toBe(true);
    expect(doc.edges.some((e) => e.id === "e-morta")).toBe(false);
    expect(doc.viewport).toEqual({ x: 1, y: 2, zoom: 1 });
  });

  it("sense document previ, el resultat és el generat", () => {
    const { doc, resum } = fusionaDocument(null, gen0);
    expect(doc.nodes).toHaveLength(gen0.nodes.length);
    expect(resum.afegits).toBe(gen0.nodes.length);
  });

  it("l'empremta només canvia quan canvia el contingut de l'Atles", () => {
    const moguda: DocOrganigrama = { ...gen0, nodes: gen0.nodes.map((n) => ({ ...n, position: { x: n.position.x + 50, y: 3 }, data: { ...n.data, color: "blau" } })) };
    expect(empremta(moguda)).toBe(empremta(gen0));
    const canviat = generaDocument({ abast: "ORGAN", organs: [{ ...executiuVic, carrecs: executiuVic.carrecs.slice(0, 2) }] });
    expect(empremta(canviat)).not.toBe(empremta(gen0));
    // Els nodes propis no hi compten
    expect(empremta({ ...gen0, nodes: [...gen0.nodes, { id: "x", type: "text", position: { x: 0, y: 0 }, data: { text: "hola" } }] })).toBe(empremta(gen0));
  });
});

describe("l'Atles mana i minimització", () => {
  const gen = generaDocument({ abast: "ORGAN", organs: [executiuVic] });

  it("els camps gestionats per l'Atles no es poden canviar des de l'editor", () => {
    const entrant: DocOrganigrama = {
      ...gen,
      nodes: [
        ...gen.nodes.map((n) => (n.id === idNodeCarrec("c1") ? { ...n, position: { x: 7, y: 7 }, data: { ...n.data, nom: NOM_EMMASCARAT, color: "verd" } } : n)),
        { id: "copia", type: "persona", position: { x: 0, y: 0 }, data: { nom: "Anna Puig", atles: { tipus: "carrec", ref: "c1", ambitId: "M08298" } } },
      ],
    };
    const p = protegeixNodesAtles(entrant, gen);
    const c1 = p.nodes.find((n) => n.id === idNodeCarrec("c1"))!;
    expect(c1.data.nom).toBe("Anna Puig");
    expect(c1.data.color).toBe("verd");
    expect(c1.position).toEqual({ x: 7, y: 7 });
    expect(marcaAtles(p.nodes.find((n) => n.id === "copia")!)).toBeNull();
  });

  it("amaga els noms dels àmbits sense permís, excepte els càrrecs públics i les vacants", () => {
    const r = redactaNodesAtles(gen, () => false);
    const nom = (id: string) => r.nodes.find((n) => n.id === id)!.data.nom;
    expect(nom(idNodeCarrec("c1"))).toBe(NOM_EMMASCARAT);
    expect(nom(idNodeCarrec("c2"))).toBe("Vacant");
    expect(nom(idNodeCarrec("c3"))).toBe("Pere Serra");
    const membres = r.nodes[0].data.membres as Array<{ nom: string }>;
    expect(membres.map((m) => m.nom)).toEqual([NOM_EMMASCARAT, "Vacant", NOM_EMMASCARAT]);
    expect(JSON.stringify(r)).not.toContain("Anna");
    // Amb permís, intacte
    expect(redactaNodesAtles(gen, () => true)).toBe(gen);
  });

  it("filtra per àmbit", () => {
    const d = generaDocument({ abast: "ARBRE", organs: [govern, { ...executiuVic, carrecs: executiuVic.carrecs }], ambits: AMBITS });
    const r = redactaNodesAtles(d, (ambitId) => ambitId === "CAT");
    const vic = r.nodes.find((n) => n.id === idNodeOrgan("o-vic"))!;
    expect((vic.data.membres as Array<{ nom: string }>)[0].nom).toBe(NOM_EMMASCARAT);
    const cat = r.nodes.find((n) => n.id === idNodeOrgan("o-cat"))!;
    expect((cat.data.membres as Array<{ nom: string }>)[0].nom).toBe("Joan");
  });
});
