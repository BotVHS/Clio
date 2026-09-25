/**
 * Parser CSV (RFC 4180) per a la previsualització: camps entre cometes amb
 * salts de línia, cometes escapades ("") i detecció automàtica del delimitador
 * (coma, punt i coma — habitual en exportacions d'Excel en català/castellà —,
 * tabulador o barra vertical). Limitat a `maxRows` per no bloquejar el navegador.
 */

export type CsvDelimiter = "," | ";" | "\t" | "|";

/** Detecta el delimitador comptant aparicions fora de cometes a les primeres línies */
export function detectDelimiter(text: string, filename?: string): CsvDelimiter {
  if (filename?.toLowerCase().endsWith(".tsv")) return "\t";
  const candidates: CsvDelimiter[] = [",", ";", "\t", "|"];
  const sample = text.slice(0, 64 * 1024);
  const lines: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < sample.length && lines.length < 20; i++) {
    const ch = sample[i];
    if (ch === '"') inQ = !inQ;
    if ((ch === "\n" || ch === "\r") && !inQ) {
      if (cur.trim()) lines.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() && lines.length < 20) lines.push(cur);
  if (!lines.length) return ",";

  let best: CsvDelimiter = ",";
  let bestScore = -1;
  for (const d of candidates) {
    const counts = lines.map((l) => countOutsideQuotes(l, d));
    const first = counts[0];
    if (first === 0) continue;
    // Consistència: quantes línies tenen el mateix nombre de delimitadors que la primera
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 1000 + first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function countOutsideQuotes(line: string, d: string): number {
  let n = 0;
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQ = !inQ;
    else if (ch === d && !inQ) n++;
  }
  return n;
}

export interface CsvParseResult {
  rows: string[][];
  /** true si s'ha aturat abans d'arribar al final per `maxRows` */
  truncated: boolean;
  delimiter: CsvDelimiter;
}

export function parseCsv(raw: string, opts: { delimiter?: CsvDelimiter; maxRows?: number; filename?: string } = {}): CsvParseResult {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const delimiter = opts.delimiter ?? detectDelimiter(text, opts.filename);
  const maxRows = opts.maxRows ?? Infinity;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === "") { inQuotes = true; i++; continue; }
    if (ch === delimiter) { row.push(field); field = ""; i++; continue; }
    if (ch === "\r" || ch === "\n") {
      row.push(field); field = "";
      if (!(row.length === 1 && row[0] === "")) rows.push(row);
      row = [];
      if (ch === "\r" && text[i + 1] === "\n") i++;
      i++;
      if (rows.length >= maxRows) {
        return { rows, truncated: i < len, delimiter };
      }
      continue;
    }
    field += ch; i++;
  }
  row.push(field);
  if (!(row.length === 1 && row[0] === "")) rows.push(row);
  return { rows, truncated: false, delimiter };
}

/** Etiqueta de columna estil full de càlcul: A…Z, AA, AB… */
export function colLabel(index: number): string {
  let label = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}
