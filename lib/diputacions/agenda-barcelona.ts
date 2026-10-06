/**
 * Agenda dels càrrecs electes de la Diputació de Barcelona (dades obertes
 * do.diba.cat, dataset actesdiba_ca, ~15.000 actes des del 2016).
 *
 * Verificat en viu (2026-10): el paràmetre `?rows=` s'ignora (sempre torna els
 * 1.000 primers sense ordre); la paginació real és
 * /pag-ini/{n}/pag-fi/{m}/ord-data_inici/desc. Hi ha dates absurdes (9202,
 * 2193…) que es descarten. Fixture: __tests__/fixtures/institucions/agenda-diba.json
 */

import { fetchJson } from "./http";

const BASE = "https://do.diba.cat/api/dataset/actesdiba_ca/format/json";
const PAGINA = 1000;

interface DibaAgendaRecord {
  acte_id: string;
  titol: string;
  data_inici: string;
  descripcio?: string;
  acte_url?: string;
  grup_adreca?: { adreca_nom?: string; adreca?: string; municipi_nom?: string };
  tags?: string[];
}

export interface AgendaBarcelonaRow {
  externalId: string;
  persona: string;
  activitat: string;
  data: Date;
  horaInici: string | null;
  lloc: string | null;
  url: string | null;
  descripcio: string | null;
}

export function inferPersona(tags: string[] | undefined): string {
  const primerTag = tags?.find((t) => /^[^,]+,\s*[^,]+$/.test(t));
  if (primerTag) {
    const [cognom, nom] = primerTag.split(",").map((s) => s.trim());
    if (nom && cognom) return `${nom} ${cognom}`;
  }
  return "Diputació de Barcelona";
}

export function parseDataInici(v: string): { data: Date; hora: string | null } | null {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (!m) return null;
  const any = Number(m[1]);
  const maxAny = new Date().getUTCFullYear() + 2;
  if (any < 2000 || any > maxAny) return null;
  const hora = m[4] === "00:00" ? null : m[4];
  return { data: new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z`), hora };
}

function textPla(html: string | undefined): string | null {
  if (!html) return null;
  const t = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 2000) : null;
}

export function mapejaAgenda(records: DibaAgendaRecord[]): AgendaBarcelonaRow[] {
  const out: AgendaBarcelonaRow[] = [];
  for (const r of records) {
    if (!r.acte_id || !r.titol || !r.data_inici) continue;
    const parsed = parseDataInici(r.data_inici);
    if (!parsed) continue;
    const persona = inferPersona(r.tags);
    out.push({
      externalId: r.acte_id,
      persona,
      // «Entrevista Ràdio Rubí - agenda Josep Pena Sant» → «Entrevista Ràdio Rubí»
      activitat: (r.titol.replace(/\s+-\s+agenda\s.*$/i, "") || r.titol).slice(0, 500),
      data: parsed.data,
      horaInici: parsed.hora,
      lloc: r.grup_adreca?.adreca_nom || r.grup_adreca?.adreca || r.grup_adreca?.municipi_nom || null,
      url: r.acte_url || null,
      descripcio: textPla(r.descripcio),
    });
  }
  return out;
}

/**
 * Descarrega l'agenda (de més nova a més antiga). Incremental: s'atura quan la
 * pàgina ja és tota anterior a `finsA`. Complet: totes les pàgines.
 */
export async function fetchAgendaBarcelona(opts: { complet: boolean; finsA?: Date } = { complet: false }): Promise<AgendaBarcelonaRow[]> {
  const out: AgendaBarcelonaRow[] = [];
  const limit = opts.finsA ?? new Date(Date.now() - 60 * 86400_000);
  for (let p = 0; p < 40; p++) {
    const json = await fetchJson<{ elements?: DibaAgendaRecord[] }>(
      `${BASE}/pag-ini/${p * PAGINA + 1}/pag-fi/${(p + 1) * PAGINA}/ord-data_inici/desc`,
      { timeoutMs: 90_000 }
    );
    const elements = json.elements ?? [];
    const files = mapejaAgenda(elements);
    out.push(...files);
    if (elements.length < PAGINA) break;
    if (!opts.complet && files.length && files.every((f) => f.data < limit)) break;
  }
  return out;
}
