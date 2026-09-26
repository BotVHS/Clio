/**
 * Extracció de referències parlamentàries d'un text (part pura, sense BD).
 * Testejat a __tests__/parlament-refs.test.ts.
 *
 *  - Números de tram (expedient): "tram. 250-00123/15" → "250-00123/15".
 *    S'accepten números curts ("255-8/15") i es normalitzen a 5 xifres.
 *  - BOPC: "BOPC 123", "BOPC núm. 123, p. 45",
 *    "Butlletí Oficial del Parlament de Catalunya núm. 123".
 *  - DSPC: "DSPC-P 45", "DSPC-C 123", "DSPC P núm. 12".
 *  - Registres d'entrada: "Reg. 12345", "núm. de registre 12345",
 *    "Registre d'entrada núm. 12345" i codis de referència tipus
 *    "250SOS18062500001" (camp `referencia` de les propostes de resolució).
 */

export interface BopcRef {
  num: string;
  pagina: number | null;
}

export interface DspcRef {
  /** "P" (Ple), "C" (Comissió) o null si no s'indica */
  serie: "P" | "C" | null;
  num: string;
}

export interface ParlamentRefs {
  trams: string[];
  bopc: BopcRef[];
  dspc: DspcRef[];
  registres: string[];
}

const TRAM_RE = /(?<![\d-])(\d{3})\s*-\s*(\d{1,5})\s*\/\s*(\d{2})(?!\d)/g;
const BOPC_RE =
  /\b(?:BOPC|Butllet[ií]\s+Oficial\s+del\s+Parlament\s+de\s+Catalunya)[\s,]*(?:n[úu]m(?:ero)?\.?|n\.?\s?º)?\s*(\d{1,4})\b(?:\s*,?\s*(?:p(?:[àa]g(?:ina)?)?\.?|pàgina)\s*(\d{1,4})\b)?/gi;
const DSPC_RE = /\bDSPC(?:\s*-\s*|\s+)?([PC])?\b[\s,]*(?:n[úu]m\.?\s*)?(\d{1,4})\b/gi;
const REG_RE =
  /\b(?:Reg\.|N[úu]m(?:ero)?\.?\s+de\s+registre|Registre(?:\s+d['’]entrada)?(?:\s+n[úu]m\.?)?)\s*:?\s*(\d{3,7})\b/gi;
const CODI_REF_RE = /\b(\d{3}[A-Z]{2,4}\d{8,14})\b/g;

/** "255-8/15" → "255-00008/15"; null si no és un número de tram. */
export function normalizeTram(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.match(/(\d{3})\s*-\s*(\d{1,5})\s*\/\s*(\d{2})(?!\d)/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(5, "0")}/${m[3]}`;
}

/** Codi de registre normalitzat (sense espais, majúscules); null si buit. */
export function normalizeRegistre(raw: string | null | undefined): string | null {
  const s = (raw ?? "").replace(/\s+/g, "").toUpperCase();
  return s ? s : null;
}

export function formatDspc(r: DspcRef): string {
  return r.serie ? `DSPC-${r.serie} ${r.num}` : `DSPC ${r.num}`;
}

export function formatBopc(r: BopcRef): string {
  return r.pagina != null ? `BOPC ${r.num}, p. ${r.pagina}` : `BOPC ${r.num}`;
}

function uniq<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = key(i);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Màxim de caràcters analitzats (els textos extrets poden ser molt llargs). */
export const MAX_REFS_TEXT = 500_000;

export function extractParlamentRefs(text: string | null | undefined): ParlamentRefs {
  const t = (text ?? "").slice(0, MAX_REFS_TEXT);
  const trams: string[] = [];
  const bopc: BopcRef[] = [];
  const dspc: DspcRef[] = [];
  const registres: string[] = [];
  if (!t) return { trams, bopc, dspc, registres };

  for (const m of Array.from(t.matchAll(TRAM_RE))) {
    trams.push(`${m[1]}-${m[2].padStart(5, "0")}/${m[3]}`);
  }
  for (const m of Array.from(t.matchAll(BOPC_RE))) {
    bopc.push({ num: String(Number(m[1])), pagina: m[2] ? Number(m[2]) : null });
  }
  for (const m of Array.from(t.matchAll(DSPC_RE))) {
    const serie = m[1] ? (m[1].toUpperCase() as "P" | "C") : null;
    dspc.push({ serie, num: String(Number(m[2])) });
  }
  for (const m of Array.from(t.matchAll(REG_RE))) registres.push(String(Number(m[1])));
  for (const m of Array.from(t.matchAll(CODI_REF_RE))) registres.push(m[1]);

  return {
    trams: uniq(trams, (x) => x),
    bopc: uniq(bopc, formatBopc),
    dspc: uniq(dspc, formatDspc),
    registres: uniq(registres, (x) => x),
  };
}

export function hasRefs(r: ParlamentRefs): boolean {
  return r.trams.length + r.bopc.length + r.dspc.length + r.registres.length > 0;
}
