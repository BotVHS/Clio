/**
 * Importació de persones des d'un full de càlcul (CSV/Excel) → organigrama.
 *
 * Cada fila és una persona; la columna "superior" (nom o identificador d'una
 * altra fila) genera la connexió jeràrquica. Les files sense superior queden
 * com a arrels. Tot es fa al navegador: el fitxer no es puja al servidor.
 */

import { autoLayout, buildTree, wouldCreateCycle } from "./layout";
import { newId, type EstatCarrec, type OrgConfig, type OrgEdge, type OrgNode } from "./types";

export const IMPORT_FIELDS = [
  { key: "id", label: "Identificador", hints: ["id", "codi", "identificador", "num", "número"] },
  { key: "nom", label: "Nom", hints: ["nom", "nom i cognoms", "name", "persona"] },
  { key: "carrec", label: "Càrrec", hints: ["càrrec", "carrec", "rol", "funció", "funcio", "cargo"] },
  { key: "superior", label: "Superior", hints: ["superior", "depèn de", "depen de", "reporta a", "pare", "responsable"] },
  { key: "email", label: "Email", hints: ["email", "correu", "e-mail", "mail"] },
  { key: "telefon", label: "Telèfon", hints: ["telèfon", "telefon", "mòbil", "mobil", "phone", "tel"] },
  { key: "territori", label: "Territori", hints: ["territori", "comarca", "municipi", "localitat"] },
  { key: "estat", label: "Estat", hints: ["estat", "situació", "situacio"] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type ImportMapping = Partial<Record<ImportFieldKey, string>>;
export const MAX_IMPORT_ROWS = 2000;

export interface ImportIssue {
  row: number;
  message: string;
}

export interface ImportResult {
  nodes: OrgNode[];
  edges: OrgEdge[];
  issues: ImportIssue[];
}

const norm = (s: string) =>
  s.toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Proposa un mapatge columna → camp a partir dels noms de les capçaleres. */
export function guessMapping(headers: string[]): ImportMapping {
  const out: ImportMapping = {};
  for (const f of IMPORT_FIELDS) {
    const hit = headers.find((h) => f.hints.some((hint) => norm(h) === norm(hint)))
      ?? headers.find((h) => f.hints.some((hint) => norm(h).includes(norm(hint))));
    if (hit && !Object.values(out).includes(hit)) out[f.key] = hit;
  }
  return out;
}

/** Llegeix la primera fulla d'un CSV/XLSX com a files d'objectes. */
export async function readSheet(file: File): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", codepage: 65001 });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return { headers: [], rows: [] };
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return {
    headers,
    rows: rows.slice(0, MAX_IMPORT_ROWS).map((r) => {
      const o: Record<string, string> = {};
      for (const k of Object.keys(r)) o[k] = String(r[k] ?? "").trim();
      return o;
    }),
  };
}

function parseEstat(v: string): EstatCarrec {
  const n = norm(v);
  if (!n) return "OCUPAT";
  if (n.startsWith("vacan")) return "VACANT";
  if (n.startsWith("interi")) return "INTERI";
  if (n.includes("funcions")) return "EN_FUNCIONS";
  if (n.startsWith("propos")) return "PROPOSAT";
  return "OCUPAT";
}

export function buildFromRows(
  rows: Record<string, string>[],
  mapping: ImportMapping,
  config: Pick<OrgConfig, "direction" | "spacing">,
): ImportResult {
  const issues: ImportIssue[] = [];
  const nodes: OrgNode[] = [];
  const edges: OrgEdge[] = [];
  const get = (r: Record<string, string>, k: ImportFieldKey) => (mapping[k] ? (r[mapping[k]!] ?? "").trim() : "");
  const byKey = new Map<string, string>();
  const rowIds: (string | undefined)[] = [];

  rows.forEach((r, i) => {
    const nom = get(r, "nom");
    const carrec = get(r, "carrec");
    if (!nom && !carrec) {
      issues.push({ row: i + 2, message: "Fila sense nom ni càrrec (s'ignora)" });
      return;
    }
    const email = get(r, "email");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      issues.push({ row: i + 2, message: `Email no vàlid: ${email}` });
    }
    const estatRaw = get(r, "estat");
    const id = newId();
    nodes.push({
      id,
      type: "persona",
      position: { x: 0, y: 0 },
      data: {
        nom,
        carrec,
        email: email || undefined,
        telefon: get(r, "telefon") || undefined,
        territori: get(r, "territori") || undefined,
        estat: nom ? parseEstat(estatRaw) : "VACANT",
      },
    });
    const ext = get(r, "id");
    if (ext) byKey.set(norm(ext), id);
    if (nom && !byKey.has(norm(nom))) byKey.set(norm(nom), id);
    rowIds[i] = id;
  });

  rows.forEach((r, i) => {
    const id = rowIds[i];
    const sup = get(r, "superior");
    if (!id || !sup) return;
    const parent = byKey.get(norm(sup));
    if (!parent) {
      issues.push({ row: i + 2, message: `No es troba el superior «${sup}»` });
      return;
    }
    const tree = buildTree(nodes, edges);
    if (wouldCreateCycle(tree, parent, id)) {
      issues.push({ row: i + 2, message: `El superior «${sup}» crea un cicle (s'ignora)` });
      return;
    }
    edges.push({ id: newId("e"), source: parent, target: id, type: "org", data: { kind: "jerarquia" } });
  });

  const laid = autoLayout(nodes, edges, {
    direction: config.direction,
    rankSep: config.spacing.rank,
    nodeSep: config.spacing.node,
  });
  return { nodes: laid, edges, issues };
}
