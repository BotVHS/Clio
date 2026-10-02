/**
 * Cerca Global dels plens — contracte (part pura, client + servidor).
 *
 * Igual que /cerca-universal de Clio, amb dos modes:
 *  - Cerca ràpida: semàntica (embeddings dels fragments de transcripció, el
 *    mateix servei que les intervencions: lib/embeddings.ts) + coincidència
 *    literal, sense LLM.
 *  - Cerca IA: entén la consulta, recupera els fragments més rellevants i en
 *    redacta una resposta amb cites [REF:id] (streaming NDJSON).
 */

export type CercaHitTipus = "transcripcio" | "ple" | "decret" | "analisi" | "compromis";

export interface CercaHit {
  tipus: CercaHitTipus;
  /** Id únic del resultat (fragment, ple, decret...) — és el que citen les [REF:id] */
  id: string;
  /** Ple al qual pertany (si n'hi ha) */
  pleId: string | null;
  titol: string;
  /** Text del fragment o extracte */
  text: string;
  /** Segon del vídeo (transcripció, moments d'anàlisi) */
  inici: number | null;
  fi: number | null;
  /** Qui parla (transcripció), amb el grup que tenia el dia del ple */
  regidor: { id: string; nom: string; grupId: string | null; grupNom: string | null; color: string | null } | null;
  /** Nom de la veu sense regidor assignat ("Parlant 3") */
  parlant: string | null;
  /** Data de celebració (ISO) i període al qual correspon */
  dataPle: string | null;
  periodeAny: number | null;
  periodeMes: number | null;
  /** Ruta relativa dins l'espai (sense basePath): "/plens/{id}?t=123" o "/decrets/{id}" */
  ruta: string;
  /** 0..1 */
  score: number;
  /** semantica | literal | ambdues */
  coincidencia: "semantica" | "literal" | "ambdues";
}

/**
 * GET {apiBase}/plens/cerca?q=...&tipus=transcripcio,ple,decret&pleId=&regidorId=&grupId=&desde=YYYY-MM&fins=YYYY-MM
 *   (plens VIEW; els decrets només amb decrets VIEW)
 */
export interface CercaRapidaResponse {
  hits: CercaHit[];
  tookMs: number;
  /** Plens completats que encara no tenen índex de cerca (embeddings pendents) */
  plensSenseIndex: number;
  /** Si no s'ha pogut generar l'embedding de la consulta, només hi ha coincidències literals */
  mode: "hibrid" | "literal";
}

/**
 * POST {apiBase}/plens/cerca-ia  body { query: string, filtres?: { pleId?, regidorId?, grupId?, desde?, fins? } }
 * Resposta: NDJSON (una línia JSON per esdeveniment):
 *   { type: "step", step: "understanding" | "searching" | "interpreting", msg }
 *   { type: "understood", intent, topics: string[], searchQuery }
 *   { type: "hits", hits: CercaHit[] }               (abans de redactar, per mostrar-los de seguida)
 *   { type: "done", hits: CercaHit[], answer: string } (answer conté [REF:id] que apunten a hits[].id)
 *   { type: "error", msg }
 */
export type CercaIaEvent =
  | { type: "step"; step: "understanding" | "searching" | "interpreting"; msg: string }
  | { type: "understood"; intent: string; topics: string[]; searchQuery: string }
  | { type: "hits"; hits: CercaHit[] }
  | { type: "done"; hits: CercaHit[]; answer: string }
  | { type: "error"; msg: string };

/**
 * POST {apiBase}/plens/cerca/index  (plens EDIT) → { encuats: number }
 * Encua la generació de l'índex de cerca (fragments + embeddings) dels plens
 * completats que no en tenen o el tenen desfasat.
 */
export interface IndexarResponse {
  encuats: number;
}

/** Talla un text pel voltant de la primera coincidència d'algun terme (per als extractes). */
export function extracte(text: string, termes: string[], max = 320): string {
  const net = text.replace(/\s+/g, " ").trim();
  if (net.length <= max) return net;
  const baix = net.toLowerCase();
  let pos = -1;
  for (const t of termes) {
    const p = baix.indexOf(t.toLowerCase());
    if (p >= 0 && (pos < 0 || p < pos)) pos = p;
  }
  if (pos < 0) return `${net.slice(0, max)}…`;
  const ini = Math.max(0, pos - Math.floor(max / 3));
  const fi = Math.min(net.length, ini + max);
  return `${ini > 0 ? "…" : ""}${net.slice(ini, fi)}${fi < net.length ? "…" : ""}`;
}

/** Paraules significatives d'una consulta (per a la coincidència literal i el ressaltat). */
export function termesConsulta(q: string): string[] {
  const buides = new Set(["de", "la", "el", "els", "les", "i", "a", "en", "que", "per", "amb", "del", "dels", "un", "una", "es", "al", "o", "no", "ha", "hi"]);
  return Array.from(
    new Set(
      q
        .toLowerCase()
        .split(/[^a-z0-9à-öø-ÿ·'-]+/)
        .map((t) => t.replace(/^['-]+|['-]+$/g, ""))
        .filter((t) => t.length >= 3 && !buides.has(t))
    )
  ).slice(0, 12);
}
