/**
 * Model del document d'un organigrama (el JSON desat a Organigrama.dades).
 *
 * Els nodes i connexions segueixen el format de React Flow (@xyflow/react):
 * { id, type, position, data, parentId?, width?, height? }. Els camps de `data`
 * són opcionals perquè un mateix formulari (inspector) serveix per a tots els
 * tipus; cada tipus de node en fa servir un subconjunt.
 */

import type { Edge, Node, Viewport } from "@xyflow/react";

export const ORG_DOC_VERSION = 1;

export type OrgNodeKind = "persona" | "organ" | "secretaria" | "empresa" | "grup" | "text" | "forma";
export type OrgEdgeKind = "jerarquia" | "dependencia" | "coordinacio";
export type Ambit = "NACIONAL" | "VEGUERIA" | "COMARCAL" | "LOCAL" | "SECTORIAL" | "ALTRE";
export type EstatCarrec = "OCUPAT" | "VACANT" | "INTERI" | "EN_FUNCIONS" | "PROPOSAT";
export type FormaShape = "rect" | "rounded" | "ellipse" | "diamond" | "hexagon" | "pill";
export type TextPreset = "titol" | "subtitol" | "cos" | "nota";

export interface MembreOrgan {
  id: string;
  nom: string;
  carrec?: string;
  vacant?: boolean;
  /** Presidència / coordinació de l'òrgan: es mostra la primera amb una estrella */
  lider?: boolean;
}

export interface OrgNodeData extends Record<string, unknown> {
  /** Nom de la persona, de l'òrgan, de la secretaria o títol del grup/forma */
  nom?: string;
  carrec?: string;
  estat?: EstatCarrec;
  email?: string;
  telefon?: string;
  /** URL d'imatge (data URL o ruta interna) */
  fotoUrl?: string;
  ambit?: Ambit;
  /** Territori lliure: comarca, municipi, vegueria... */
  territori?: string;
  iniciMandat?: string;
  fiMandat?: string;
  notes?: string;
  etiquetes?: string[];
  // Òrgan
  tipusOrgan?: "EXECUTIU" | "DELIBERATIU" | "CONSULTIU" | "GARANTIES" | "ALTRE";
  membres?: MembreOrgan[];
  membresPrevistos?: number;
  // Secretaria / entitat genèrica
  categoria?: CategoriaId;
  codi?: string;
  icona?: string;
  descripcio?: string;
  responsable?: string;
  // Empresa (mapes de vinculacions societàries; vegeu el mòdul Investigació)
  cif?: string;
  formaJuridica?: string;
  capitalSocial?: string;
  /** Slug de datoscif.es de l'empresa o persona */
  datoscifSlug?: string;
  /** Empresa extingida o relació finalitzada */
  inactiu?: boolean;
  // Text / forma
  text?: string;
  preset?: TextPreset;
  align?: "left" | "center" | "right";
  shape?: FormaShape;
  // Estil
  /** id de la paleta (ACCENTS) o color hex */
  color?: string;
  fons?: "tint" | "blanc" | "solid";
  vora?: "solid" | "dashed" | "dotted" | "none";
  mida?: "S" | "M" | "L";
  // Estat d'edició
  collapsed?: boolean;
  locked?: boolean;
  /** Organigrama enllaçat (drill-down: p.ex. un comitè comarcal → el seu organigrama) */
  linkedDiagramId?: string;
  /** Posició del node a l'altra vista (organigrama ↔ mapa mental) */
  altPos?: { x: number; y: number };
  /** Vincle amb un usuari de Clio (User.id): manté nom/email/estat sincronitzats */
  userId?: string;
  /** Identificador estable de la persona/entitat, per reconèixer-la al directori encara que es dupliqui el node */
  personId?: string;
  layerId?: string;
  customFields?: Record<string, string | number | boolean | null>;
}

export type OrgNode = Node<OrgNodeData, OrgNodeKind>;

export interface OrgEdgeData extends Record<string, unknown> {
  kind: OrgEdgeKind;
  label?: string;
  routing?: "smoothstep" | "step" | "bezier" | "straight";
  color?: string;
  width?: number;
  arrow?: "none" | "end" | "both";
  animated?: boolean;
}

export type OrgEdge = Edge<OrgEdgeData>;

export type ThemeId = "institucional" | "minimal" | "fosc" | "colorit" | "bn";
export type ViewMode = "organigrama" | "mindmap";
export type BackgroundKind = "dots" | "lines" | "cross" | "none";
export type LayoutDirection = "TB" | "LR" | "BT" | "RL";

export interface Layer {
  id: string;
  nom: string;
  visible: boolean;
}

export type CustomFieldType = "text" | "number" | "date" | "bool" | "select";

export interface CustomFieldDef {
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  /** Tipus de node on apareix (per defecte, persona) */
  appliesTo?: OrgNodeKind[];
}

export interface CardFields {
  foto: boolean;
  carrec: boolean;
  territori: boolean;
  email: boolean;
  telefon: boolean;
  mandat: boolean;
  etiquetes: boolean;
}

export interface OrgConfig {
  /** Vista: organigrama jeràrquic o mapa mental radial amb nodes lliures */
  view: ViewMode;
  theme: ThemeId;
  background: BackgroundKind;
  /** Guies d'alineació en arrossegar */
  smartGuides: boolean;
  direction: LayoutDirection;
  spacing: { rank: number; node: number };
  grid: { show: boolean; snap: boolean; size: number };
  /** auto: es reorganitza després de cada canvi estructural; manual: es respecten les posicions */
  layoutMode: "auto" | "manual";
  cardFields: CardFields;
  defaultEdgeRouting: "smoothstep" | "step" | "bezier" | "straight";
  showLegend: boolean;
  showMinimap: boolean;
  /** Estil dels nodes de persona/entitat: targeta (per defecte) o bombolla circular amb etiqueta a sota */
  cardStyle: "targeta" | "cercle";
  layers: Layer[];
  customFieldDefs: CustomFieldDef[];
  /** Només ADMIN o responsables del territori de l'organigrama poden editar-lo */
  restringitTerritori?: boolean;
}

export interface OrgDocument {
  versio: number;
  nodes: OrgNode[];
  edges: OrgEdge[];
  viewport?: Viewport;
  config: OrgConfig;
}

export const DEFAULT_CONFIG: OrgConfig = {
  view: "organigrama",
  theme: "institucional",
  background: "dots",
  smartGuides: true,
  direction: "TB",
  spacing: { rank: 80, node: 40 },
  grid: { show: true, snap: true, size: 8 },
  layoutMode: "auto",
  cardFields: { foto: true, carrec: true, territori: true, email: false, telefon: false, mandat: false, etiquetes: false },
  defaultEdgeRouting: "smoothstep",
  showLegend: false,
  showMinimap: true,
  cardStyle: "targeta",
  layers: [{ id: "default", nom: "General", visible: true }],
  customFieldDefs: [],
};

/** Completa un document desat (possiblement antic o parcial) amb els valors per defecte. */
export function normalizeDocument(raw: unknown): OrgDocument {
  const d = (raw && typeof raw === "object" ? raw : {}) as Partial<OrgDocument>;
  const cfg = (d.config ?? {}) as Partial<OrgConfig>;
  return {
    versio: ORG_DOC_VERSION,
    nodes: Array.isArray(d.nodes) ? d.nodes : [],
    edges: Array.isArray(d.edges)
      ? d.edges.map((e) => ({ ...e, type: "org", data: { kind: "jerarquia", ...(e.data ?? {}) } as OrgEdgeData }))
      : [],
    viewport: d.viewport,
    config: {
      ...DEFAULT_CONFIG,
      ...cfg,
      spacing: { ...DEFAULT_CONFIG.spacing, ...(cfg.spacing ?? {}) },
      grid: { ...DEFAULT_CONFIG.grid, ...(cfg.grid ?? {}) },
      cardFields: { ...DEFAULT_CONFIG.cardFields, ...(cfg.cardFields ?? {}) },
      layers: Array.isArray(cfg.layers) && cfg.layers.length ? cfg.layers : DEFAULT_CONFIG.layers,
      customFieldDefs: Array.isArray(cfg.customFieldDefs) ? cfg.customFieldDefs : [],
    },
  };
}

// ─── Colors ───────────────────────────────────────────────────────────────────

export interface Accent {
  id: string;
  nom: string;
  base: string;
  tint: string;
  strong: string;
}

export const ACCENTS: Accent[] = [
  { id: "blau", nom: "Blau institucional", base: "#0F4C81", tint: "#E8F0F9", strong: "#0A3A63" },
  { id: "cel", nom: "Cel", base: "#0284C7", tint: "#E0F2FE", strong: "#075985" },
  { id: "turquesa", nom: "Turquesa", base: "#0D9488", tint: "#DDF5F2", strong: "#115E59" },
  { id: "verd", nom: "Verd", base: "#16A34A", tint: "#E3F6EA", strong: "#166534" },
  { id: "oliva", nom: "Oliva", base: "#65A30D", tint: "#EEF6DD", strong: "#3F6212" },
  { id: "ambre", nom: "Ambre", base: "#D97706", tint: "#FEF3E2", strong: "#92400E" },
  { id: "vermell", nom: "Vermell", base: "#B0001A", tint: "#FDEDEF", strong: "#8A0014" },
  { id: "rosa", nom: "Rosa", base: "#DB2777", tint: "#FCE7F1", strong: "#9D174D" },
  { id: "violeta", nom: "Violeta", base: "#7C3AED", tint: "#F1EAFE", strong: "#5B21B6" },
  { id: "pissarra", nom: "Pissarra", base: "#475569", tint: "#EEF1F5", strong: "#1E293B" },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function mix(hex: string, other: string, weight: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (v: number, s: number) => (v >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) * weight + ch(b, s) * (1 - weight));
  return "#" + [16, 8, 0].map((s) => m(s).toString(16).padStart(2, "0")).join("");
}

/** Resol un color (id de paleta o hex) a les seves tres variants. */
export function resolveAccent(color: string | undefined, fallback = "blau"): Accent {
  const byId = ACCENTS.find((a) => a.id === (color ?? fallback));
  if (byId) return byId;
  if (color && HEX_RE.test(color)) {
    return { id: color, nom: color, base: color, tint: mix(color, "#FFFFFF", 0.1), strong: mix(color, "#000000", 0.7) };
  }
  return ACCENTS[0];
}

export interface Theme {
  id: ThemeId;
  nom: string;
  vars: Record<string, string>;
  /** Color per defecte de nodes sense color propi */
  accent: string;
  shadow: boolean;
  grid: boolean;
  mono?: boolean;
}

export const THEMES: Theme[] = [
  {
    id: "institucional", nom: "Institucional", accent: "blau", shadow: true, grid: true,
    vars: { canvas: "#F5F7FA", grid: "#C9D3DE", nodeBg: "#FFFFFF", nodeBorder: "#E8EDF3", text: "#0D1B2A", text2: "#6B7A8D", edge: "#9AAABB", radius: "12px" },
  },
  {
    id: "minimal", nom: "Minimal", accent: "pissarra", shadow: false, grid: true,
    vars: { canvas: "#FFFFFF", grid: "#E5E7EB", nodeBg: "#FFFFFF", nodeBorder: "#D4D4D8", text: "#18181B", text2: "#71717A", edge: "#A1A1AA", radius: "6px" },
  },
  {
    id: "fosc", nom: "Fosc", accent: "cel", shadow: false, grid: true,
    vars: { canvas: "#0B1420", grid: "#243244", nodeBg: "#142131", nodeBorder: "#26374B", text: "#E6EDF5", text2: "#93A4B8", edge: "#4B607A", radius: "12px" },
  },
  {
    id: "colorit", nom: "Colorit", accent: "violeta", shadow: true, grid: true,
    vars: { canvas: "#FBFAF7", grid: "#E2DCCF", nodeBg: "#FFFFFF", nodeBorder: "#EDE7DA", text: "#1F2937", text2: "#6B7280", edge: "#94A3B8", radius: "16px" },
  },
  {
    id: "bn", nom: "Impressió B/N", accent: "#000000", shadow: false, grid: false, mono: true,
    vars: { canvas: "#FFFFFF", grid: "#FFFFFF", nodeBg: "#FFFFFF", nodeBorder: "#000000", text: "#000000", text2: "#333333", edge: "#000000", radius: "4px" },
  },
];

export function getTheme(id: ThemeId | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** Accent efectiu d'un node segons el tema (el tema B/N ho força tot a negre). */
export function nodeAccent(color: string | undefined, theme: Theme): Accent {
  if (theme.mono) return { id: "mono", nom: "Negre", base: "#000000", tint: "#FFFFFF", strong: "#000000" };
  return resolveAccent(color, theme.accent);
}

// ─── Etiquetes ────────────────────────────────────────────────────────────────

export const AMBIT_LABELS: Record<Ambit, string> = {
  NACIONAL: "Nacional",
  VEGUERIA: "Vegueria",
  COMARCAL: "Comarcal",
  LOCAL: "Local",
  SECTORIAL: "Sectorial",
  ALTRE: "Altre",
};

export const AMBIT_BADGE: Record<Ambit, { bg: string; fg: string }> = {
  NACIONAL: { bg: "#E8F0F9", fg: "#0F4C81" },
  VEGUERIA: { bg: "#E0F2FE", fg: "#075985" },
  COMARCAL: { bg: "#E6F6F1", fg: "#0B7A5B" },
  LOCAL: { bg: "#FEF3E2", fg: "#B45309" },
  SECTORIAL: { bg: "#F3EEFD", fg: "#6D28D9" },
  ALTRE: { bg: "#EEF1F5", fg: "#475569" },
};

export const ESTAT_LABELS: Record<EstatCarrec, string> = {
  OCUPAT: "Ocupat",
  VACANT: "Vacant",
  INTERI: "Interí",
  EN_FUNCIONS: "En funcions",
  PROPOSAT: "Proposat",
};

export const EDGE_KIND_LABELS: Record<OrgEdgeKind, string> = {
  jerarquia: "Jerarquia",
  dependencia: "Dependència funcional",
  coordinacio: "Coordinació",
};

export type CategoriaId = "secretaria" | "empresa" | "entitat" | "institucio" | "associacio" | "administracio" | "altre";

export interface CategoriaDef {
  id: CategoriaId;
  nom: string;
  icona: string;
  color: string;
}

export const CATEGORIES: CategoriaDef[] = [
  { id: "secretaria", nom: "Secretaria", icona: "Briefcase", color: "blau" },
  { id: "empresa", nom: "Empresa", icona: "Building2", color: "ambre" },
  { id: "entitat", nom: "Entitat", icona: "Users", color: "violeta" },
  { id: "institucio", nom: "Institució", icona: "Landmark", color: "pissarra" },
  { id: "associacio", nom: "Associació", icona: "Handshake", color: "turquesa" },
  { id: "administracio", nom: "Administració", icona: "Landmark", color: "cel" },
  { id: "altre", nom: "Altre", icona: "Shapes", color: "rosa" },
];

export function getCategoria(id: CategoriaId | undefined): CategoriaDef {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}

export const NODE_KIND_LABELS: Record<OrgNodeKind, string> = {
  persona: "Persona",
  organ: "Òrgan",
  secretaria: "Secretaria",
  empresa: "Empresa",
  grup: "Grup",
  text: "Text",
  forma: "Forma",
};

/** Mida per defecte (abans que React Flow mesuri el node) per a l'auto-layout. */
export function defaultNodeSize(node: Pick<OrgNode, "type" | "data">): { width: number; height: number } {
  switch (node.type) {
    case "persona":
      return node.data.mida === "L" ? { width: 200, height: 150 } : { width: 240, height: 76 };
    case "organ":
      return { width: 280, height: 56 + Math.min(node.data.membres?.length ?? 0, 12) * 36 };
    case "secretaria":
    case "empresa":
      return { width: 260, height: 68 };
    case "grup":
      return { width: 560, height: 320 };
    case "text":
      return { width: 200, height: 32 };
    case "forma":
      return { width: 160, height: 80 };
    default:
      return { width: 200, height: 60 };
  }
}

let idCounter = 0;
/** Identificador curt i únic dins del document. */
export function newId(prefix = "n"): string {
  idCounter = (idCounter + 1) % 1296;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Inicials per a l'avatar (màxim 2 lletres). */
export function initials(nom: string | undefined): string {
  if (!nom) return "";
  const parts = nom.trim().split(/\s+/).filter((p) => p.length > 0 && p[0] === p[0].toUpperCase());
  const src = parts.length ? parts : nom.trim().split(/\s+/);
  return src.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}
