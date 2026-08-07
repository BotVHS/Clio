/**
 * Client per als datasets oberts compartits per tots els ens locals catalans,
 * publicats pel Consorci AOC a dadesobertes.seu-e.cat (CKAN). Un sol dataset
 * cobreix les 4 diputacions — es filtra pel seu codi_ens (pressupostos) o pel
 * nom de l'òrgan contractant (licitacions/PSCP).
 *
 * Verificat manualment (2026-08): els dos resource_id i els noms de camp són
 * reals, consultats en viu contra l'API pública.
 */

const CKAN_BASE = "https://dadesobertes.seu-e.cat/api/action";

// "Pressupost (econòmic i per programes)" — cobreix totes les diputacions/ens locals
const RESOURCE_PRESSUPOSTOS = "595f8620-7a3c-4e38-8be2-7cffa744cd44";
// "Contractes publicats en el Perfil de Contractant (servei AOC - històric)"
const RESOURCE_LICITACIONS = "7448c675-8880-464e-9980-1b92119e59c8";

const PAGE_SIZE = 1000;
const MAX_PAGES = 50; // límit de seguretat (50.000 files per crida de sync)

interface CkanSearchResult<T> {
  success: boolean;
  result?: { records: T[]; total: number };
  error?: { message?: string };
}

async function ckanSearch<T>(resourceId: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${CKAN_BASE}/datastore_search`);
    url.searchParams.set("resource_id", resourceId);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(offset));
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`CKAN ${resourceId}: HTTP ${res.status}`);
    const json = (await res.json()) as CkanSearchResult<T>;
    if (!json.success || !json.result) {
      throw new Error(`CKAN ${resourceId}: ${json.error?.message || "resposta invàlida"}`);
    }
    out.push(...json.result.records);
    if (json.result.records.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return out;
}

// ─── Pressupostos ───────────────────────────────────────────────────────────

export interface AocPressupostRecord {
  any_exercici: number | string;
  tipus_partida: string;
  tipus_classif: string; // "Econòmica" | "Funcional" | "Orgànica"
  codi_pantalla?: string;
  descripció?: string;
  import: number | string;
  codi_ens: number | string;
  nom_complert: string;
}

/** Pressupost de despeses d'una diputació (per codi_ens), tots els anys disponibles. */
export async function fetchPressupostosEns(codiEns: string): Promise<AocPressupostRecord[]> {
  // El filtre exacte per "filters" JSON ha donat errors intermitents (409) contra
  // aquest CKAN; fem servir cerca de text lliure pel codi_ens i verifiquem
  // estrictament el camp resultant abans de retornar cap fila.
  const raw = await ckanSearch<AocPressupostRecord>(RESOURCE_PRESSUPOSTOS, { q: codiEns });
  return raw.filter((r) => String(r.codi_ens).trim() === codiEns.trim());
}

// ─── Licitacions / contractes (PSCP) ────────────────────────────────────────

export interface AocContracteRecord {
  CODI_ORGAN?: string;
  NOM_ORGAN: string;
  CODI_EXPEDIENT?: string;
  DENOMINACIO?: string;
  OBJECTE_CONTRACTE?: string;
  DENOMINACIO_ADJUDICATARI?: string;
  IMPORT_ADJUDICACIO_AMB_IVA?: number | string;
  IMPORT_ADJUDICACIO_SENSE_IVA?: number | string;
  DATA_PUBLICACIO_ANUNCI?: string;
  DATA_ADJUDICACIO_CONTRACTE?: string;
  RESULTAT?: string;
  ENLLAC_PUBLICACIO?: string;
  URL_JSON_ADJUDICACIO?: string;
}

// Treu diacrítics (NFD + descartar marques combinants U+0300–U+036F) per
// comparar noms d'ens sense dependre d'accents exactes.
function normalitza(s: string): string {
  return Array.from(s.normalize("NFD"))
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x0300 || code > 0x036f;
    })
    .join("")
    .toLowerCase()
    .trim();
}

/** Contractes adjudicats d'una diputació, cercant pel nom exacte de l'òrgan. */
export async function fetchLicitacionsEns(nomDiputacio: string): Promise<AocContracteRecord[]> {
  const raw = await ckanSearch<AocContracteRecord>(RESOURCE_LICITACIONS, { q: nomDiputacio });
  const target = normalitza(nomDiputacio);
  return raw.filter((r) => r.NOM_ORGAN && normalitza(r.NOM_ORGAN) === target);
}
