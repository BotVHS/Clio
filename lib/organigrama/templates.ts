/**
 * Plantilles incorporades d'organigrama. Cada plantilla genera un document
 * nou (amb ids propis) i s'hi aplica l'auto-layout en crear-lo.
 */

import { MUNICIPIS_BY_COMARCA, TERRITORIS } from "@/lib/jovent-data";
import { autoLayout } from "./layout";
import {
  DEFAULT_CONFIG,
  ORG_DOC_VERSION,
  newId,
  type Ambit,
  type MembreOrgan,
  type OrgDocument,
  type OrgEdge,
  type OrgEdgeKind,
  type OrgNode,
  type OrgNodeData,
  type OrgNodeKind,
} from "./types";

export interface TemplateParams {
  /** Comarca, municipi o nom de secretaria segons la plantilla */
  territori?: string;
}

export interface TemplateDef {
  id: string;
  nom: string;
  descripcio: string;
  ambit: Ambit;
  build: (p: TemplateParams) => OrgDocument;
}

class Builder {
  nodes: OrgNode[] = [];
  edges: OrgEdge[] = [];

  add(type: OrgNodeKind, data: OrgNodeData, parent?: string, kind: OrgEdgeKind = "jerarquia"): string {
    const id = newId();
    this.nodes.push({ id, type, position: { x: 0, y: 0 }, data });
    if (parent) this.link(parent, id, kind);
    return id;
  }

  persona(nom: string | null, carrec: string, parent?: string, extra: Partial<OrgNodeData> = {}): string {
    return this.add(
      "persona",
      { nom: nom ?? "", carrec, estat: nom ? "OCUPAT" : "VACANT", ...extra },
      parent,
    );
  }

  link(source: string, target: string, kind: OrgEdgeKind = "jerarquia", label?: string) {
    this.edges.push({ id: newId("e"), source, target, type: "org", data: { kind, label } });
  }

  doc(opts: { direction?: "TB" | "LR" } = {}): OrgDocument {
    const config = { ...DEFAULT_CONFIG, direction: opts.direction ?? DEFAULT_CONFIG.direction };
    const nodes = autoLayout(this.nodes, this.edges, {
      direction: config.direction,
      rankSep: config.spacing.rank,
      nodeSep: config.spacing.node,
    });
    return { versio: ORG_DOC_VERSION, nodes, edges: this.edges, config };
  }
}

const membres = (list: [string, boolean?][]): MembreOrgan[] =>
  list.map(([carrec, lider]) => ({ id: newId("m"), nom: "", carrec, vacant: true, lider: !!lider }));

const SECRETARIES: { nom: string; codi: string; color: string; icona: string; arees: string[] }[] = [
  { nom: "Organització", codi: "ORG", color: "blau", icona: "Network", arees: ["Afiliació", "Logística i actes", "Formació interna"] },
  { nom: "Comunicació", codi: "COM", color: "vermell", icona: "Megaphone", arees: ["Premsa", "Xarxes socials", "Disseny i audiovisual"] },
  { nom: "Finances", codi: "FIN", color: "verd", icona: "Wallet", arees: ["Tresoreria", "Compliment i transparència", "Captació de fons"] },
  { nom: "Territori", codi: "TER", color: "ambre", icona: "MapPin", arees: ["Expansió", "Seguiment comarcal", "Campanyes locals"] },
  { nom: "Jovent", codi: "JOV", color: "cel", icona: "Sparkles", arees: ["Organització jove", "Universitats", "Activitats"] },
  { nom: "Acció Institucional", codi: "INS", color: "violeta", icona: "Landmark", arees: ["Grup parlamentari", "Municipalisme", "Relacions institucionals"] },
  { nom: "Programa i Formació", codi: "PRO", color: "turquesa", icona: "BookOpen", arees: ["Programa", "Estudis", "Escola de formació"] },
];

function cen(): OrgDocument {
  const b = new Builder();
  const consell = b.add("organ", {
    nom: "Consell Nacional", tipusOrgan: "DELIBERATIU", ambit: "NACIONAL", color: "pissarra",
  });
  const comite = b.add("organ", {
    nom: "Comitè Executiu Nacional", tipusOrgan: "EXECUTIU", ambit: "NACIONAL", color: "blau", membresPrevistos: 11,
    membres: membres([["President/a", true], ["Secretari/ària general"], ["Portaveu"]]),
  }, consell);
  b.add("organ", { nom: "Comissió de Garanties", tipusOrgan: "GARANTIES", ambit: "NACIONAL", color: "pissarra" }, consell);
  const pres = b.persona(null, "President/a", comite, { ambit: "NACIONAL" });
  const portaveu = b.persona(null, "Portaveu", pres, { ambit: "NACIONAL" });
  const sg = b.persona(null, "Secretari/ària general", pres, { ambit: "NACIONAL" });
  for (const s of SECRETARIES) {
    const sec = b.add("secretaria", { nom: `Secretaria de ${s.nom}`, codi: s.codi, color: s.color, icona: s.icona }, sg);
    const resp = b.persona(null, `Secretari/ària de ${s.nom}`, sec, { color: s.color, ambit: "NACIONAL" });
    if (s.codi === "COM") b.link(portaveu, resp, "coordinacio");
  }
  return b.doc();
}

function territorial(): OrgDocument {
  const b = new Builder();
  const root = b.add("secretaria", { nom: "Secretaria de Territori", codi: "TER", color: "ambre", icona: "MapPin" });
  for (const t of TERRITORIS) {
    const coord = b.persona(null, `Coordinador/a territorial · ${t.nom}`, root, { ambit: "VEGUERIA", territori: t.nom, color: "ambre" });
    for (const c of t.comarques) {
      b.add("organ", {
        nom: `Comitè Executiu Comarcal ${c}`, tipusOrgan: "EXECUTIU", ambit: "COMARCAL", territori: c,
        color: "turquesa", collapsed: false,
      }, coord);
    }
  }
  return b.doc({ direction: "LR" });
}

function comarcal({ territori }: TemplateParams): OrgDocument {
  const comarca = territori?.trim() || "(comarca)";
  const b = new Builder();
  const comite = b.add("organ", {
    nom: `Comitè Executiu Comarcal ${comarca}`, tipusOrgan: "EXECUTIU", ambit: "COMARCAL", territori: comarca, color: "turquesa",
    membres: membres([["Coordinador/a comarcal", true], ["Secretari/ària d'organització"], ["Tresorer/a"], ["Responsable de comunicació"], ["Responsable de jovent"]]),
    membresPrevistos: 5,
  });
  const coord = b.persona(null, "Coordinador/a comarcal", comite, { ambit: "COMARCAL", territori: comarca });
  for (const carrec of [
    "Secretari/ària comarcal d'Organització",
    "Responsable comarcal de Comunicació",
    "Tresorer/a comarcal",
    "Responsable comarcal de Jovent",
    "Responsable de relació amb els locals",
  ]) {
    b.persona(null, carrec, coord, { ambit: "COMARCAL", territori: comarca });
  }
  const municipis = MUNICIPIS_BY_COMARCA[comarca] ?? [];
  for (const m of municipis.length ? municipis : ["Municipi 1", "Municipi 2"]) {
    b.add("organ", { nom: `Comitè Local de ${m}`, tipusOrgan: "EXECUTIU", ambit: "LOCAL", territori: m, color: "ambre" }, coord);
  }
  return b.doc();
}

function local({ territori }: TemplateParams): OrgDocument {
  const municipi = territori?.trim() || "(municipi)";
  const b = new Builder();
  const comite = b.add("organ", {
    nom: `Comitè Local de ${municipi}`, tipusOrgan: "EXECUTIU", ambit: "LOCAL", territori: municipi, color: "ambre",
    membresPrevistos: 5,
  });
  const coord = b.persona(null, "Coordinador/a local", comite, { ambit: "LOCAL", territori: municipi });
  for (const carrec of ["Secretari/ària local", "Tresorer/a local", "Responsable de comunicació", "Responsable d'afiliació i voluntariat"]) {
    b.persona(null, carrec, coord, { ambit: "LOCAL", territori: municipi });
  }
  const grup = b.add("organ", {
    nom: "Grup municipal", tipusOrgan: "ALTRE", ambit: "LOCAL", territori: municipi, color: "violeta",
    membres: membres([["Portaveu municipal", true], ["Regidor/a"]]),
  });
  b.link(grup, coord, "coordinacio");
  return b.doc();
}

function secretaria({ territori }: TemplateParams): OrgDocument {
  const nomSec = territori?.trim() || "Comunicació";
  const def = SECRETARIES.find((s) => s.nom.toLowerCase() === nomSec.toLowerCase());
  const color = def?.color ?? "blau";
  const b = new Builder();
  const sec = b.add("secretaria", { nom: `Secretaria de ${def?.nom ?? nomSec}`, codi: def?.codi, color, icona: def?.icona ?? "Briefcase" });
  const titular = b.persona(null, `Secretari/ària de ${def?.nom ?? nomSec}`, sec, { color });
  const adjunt = b.persona(null, "Adjunt/a", titular, { color });
  b.link(adjunt, titular, "coordinacio");
  for (const area of def?.arees ?? ["Àrea 1", "Àrea 2", "Àrea 3"]) {
    const resp = b.persona(null, `Responsable de ${area}`, titular, { color });
    b.persona(null, "Tècnic/a", resp, { color, mida: "S" });
    b.persona(null, "Tècnic/a", resp, { color, mida: "S" });
  }
  return b.doc();
}

function blank(): OrgDocument {
  return { versio: ORG_DOC_VERSION, nodes: [], edges: [], config: { ...DEFAULT_CONFIG } };
}

export const TEMPLATES: TemplateDef[] = [
  { id: "buit", nom: "En blanc", descripcio: "Comença des de zero amb el llenç buit", ambit: "NACIONAL", build: blank },
  {
    id: "cen", nom: "Comitè Executiu Nacional",
    descripcio: "Consell Nacional, CEN, presidència, secretaria general i les 7 secretaries",
    ambit: "NACIONAL", build: cen,
  },
  {
    id: "territorial", nom: "Estructura territorial",
    descripcio: "Secretaria de Territori → 7 vegueries → comitès comarcals",
    ambit: "NACIONAL", build: territorial,
  },
  {
    id: "comarcal", nom: "Comitè comarcal",
    descripcio: "Comitè executiu comarcal amb responsables i comitès locals de la comarca",
    ambit: "COMARCAL", build: comarcal,
  },
  {
    id: "local", nom: "Comitè local",
    descripcio: "Coordinació local, secretaria, tresoreria, comunicació i grup municipal",
    ambit: "LOCAL", build: local,
  },
  {
    id: "secretaria", nom: "Secretaria amb àrees",
    descripcio: "Una secretaria amb titular, adjunt i àrees amb responsables i tècnics",
    ambit: "SECTORIAL", build: secretaria,
  },
];

export function getTemplate(id: string): TemplateDef {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}
