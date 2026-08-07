/**
 * Importador de l'agenda dels càrrecs electes de la Diputació de Barcelona —
 * l'única de les 4 amb una exportació de dades obertes real i verificada
 * (2026-08): https://do.diba.cat/api/dataset/actesdiba_ca/format/json
 */

const AGENDA_API_URL = "https://do.diba.cat/api/dataset/actesdiba_ca/format/json";

interface DibaAgendaRecord {
  acte_id: string;
  titol: string;
  data_inici: string;
  descripcio?: string;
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
}

function inferPersona(record: DibaAgendaRecord): string {
  const primerTag = record.tags?.[0];
  if (primerTag?.includes(",")) {
    const [cognom, nom] = primerTag.split(",").map((s) => s.trim());
    if (nom && cognom) return `${nom} ${cognom}`;
  }
  return primerTag || "Diputació de Barcelona";
}

function parseDataInici(v: string): { data: Date; hora: string | null } | null {
  // Format observat: "2025-05-14 09:00:00"
  const m = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (!m) return null;
  return { data: new Date(`${m[1]}T00:00:00.000Z`), hora: m[2] };
}

/** Descarrega les properes N entrades de l'agenda de càrrecs electes de Barcelona. */
export async function fetchAgendaBarcelona(rows = 200): Promise<AgendaBarcelonaRow[]> {
  const res = await fetch(`${AGENDA_API_URL}?rows=${rows}`, {
    signal: AbortSignal.timeout(30_000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; ClioBot/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} a ${AGENDA_API_URL}`);
  const json = await res.json();

  // L'API de do.diba.cat pot embolcallar els resultats sota "elements"/"results"
  // segons l'endpoint — provem les formes més habituals.
  const records: DibaAgendaRecord[] = Array.isArray(json)
    ? json
    : json.elements ?? json.results ?? json.records ?? [];

  const out: AgendaBarcelonaRow[] = [];
  for (const r of records) {
    if (!r.titol || !r.data_inici) continue;
    const parsed = parseDataInici(r.data_inici);
    if (!parsed) continue;
    out.push({
      externalId: r.acte_id,
      persona: inferPersona(r),
      activitat: r.titol,
      data: parsed.data,
      horaInici: parsed.hora,
      lloc: r.grup_adreca?.adreca_nom || r.grup_adreca?.adreca || r.grup_adreca?.municipi_nom || null,
    });
  }
  return out;
}
