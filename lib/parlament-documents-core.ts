/**
 * Documents del Parlament (BOPC, DSPC, transcripcions...) referenciats per les
 * iniciatives i les sessions d'un espai — part pura.
 *
 * `referenciesDocuments` recull, de les dades ja sincronitzades, cada document
 * descarregable amb qui el cita (i la pàgina, si se sap). El servidor
 * (lib/parlament-documents.ts) els desa a ParlamentDocument, en descarrega el
 * PDF (o el reutilitza de l'arxiu en brut) i n'extreu el text per pàgina.
 */

export type TipusDocument = "BOPC" | "DSPC" | "TRANSCRIPCIO" | "DOGC" | "ALTRE";

export interface RefDocument {
  tipus: "iniciativa" | "tramit" | "sessio" | "punt";
  id: string;
  numTram?: string | null;
  pagina?: number | null;
  text?: string | null;
}

export interface DocumentReferenciat {
  /** URL normalitzada (sense #page) */
  url: string;
  tipus: TipusDocument;
  serie: string | null;
  numero: string | null;
  titol: string | null;
  data: string | null;
  idDocument: string | null;
  refs: RefDocument[];
}

/** URL sense fragment ni espais; null si no és de parlament.cat (només se'n descarreguen d'allà). */
export function normalitzaUrlDocument(url: string | null | undefined): string | null {
  if (!url) return null;
  const u = url.trim().split("#")[0];
  if (!/^https:\/\/(www\.)?parlament\.cat\//i.test(u)) return null;
  return u.replace(/^https:\/\/parlament\.cat\//i, "https://www.parlament.cat/");
}

/** Pàgina indicada a l'URL (#page=12) o al text ("BOPC, 272, 8" → 8). */
export function paginaDe(url: string | null | undefined, text?: string | null): number | null {
  const m = url?.match(/#page=(\d+)/i)?.[1];
  if (m) return parseInt(m, 10);
  const t = text?.match(/^\s*(?:BOPC|DSPC[-\w]*)\s*,?\s*\d+\s*,\s*(\d+)/i)?.[1];
  return t ? parseInt(t, 10) : null;
}

/**
 * Tipus, sèrie i número a partir del text de la publicació:
 * "BOPC 590 T" → BOPC/590 · "DSPC-P 049" → DSPC/DSPC-P/049 · "DOGC 9467,1" → DOGC/9467 ·
 * "BOPC, 272, 8" → BOPC/272.
 */
export function classificaPublicacio(text: string | null | undefined): { tipus: TipusDocument; serie: string | null; numero: string | null } {
  const t = (text ?? "").trim();
  let m = t.match(/^BOPC\s*,?\s*(\d+)/i);
  if (m) return { tipus: "BOPC", serie: null, numero: m[1] };
  m = t.match(/^(DSPC(?:-[A-Z]+)?)\s*,?\s*(\d+)/i);
  if (m) return { tipus: "DSPC", serie: m[1].toUpperCase(), numero: m[2] };
  m = t.match(/^DOGC\s*,?\s*(\d+)/i);
  if (m) return { tipus: "DOGC", serie: null, numero: m[1] };
  if (/transcripci/i.test(t)) return { tipus: "TRANSCRIPCIO", serie: null, numero: null };
  return { tipus: "ALTRE", serie: null, numero: null };
}

export interface FontIniciativa {
  id: string;
  numTram: string;
  publicacions: unknown;
  tramits: Array<{ id: string; publicacio: string | null; documentUrl: string | null; data: Date | string | null }>;
}

export interface FontSessio {
  id: string;
  organNom: string;
  numSessio: string | null;
  data: Date | string;
  dspc: unknown;
  transcripcions: unknown;
  punts: Array<{ id: string; numTrams: string[]; refs: unknown }>;
}

function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10) || null;
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function arr(v: unknown): Array<Record<string, unknown>> {
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Array<Record<string, unknown>>) : [];
}

const s = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

/** Recull els documents (deduplicats per URL) que citen les iniciatives i les sessions. */
export function referenciesDocuments(iniciatives: FontIniciativa[], sessions: FontSessio[]): DocumentReferenciat[] {
  const perUrl = new Map<string, DocumentReferenciat>();
  const afegeix = (
    urlBrut: string | null | undefined,
    base: { tipus: TipusDocument; serie: string | null; numero: string | null; titol: string | null; data: string | null },
    ref: RefDocument
  ) => {
    const url = normalitzaUrlDocument(urlBrut);
    if (!url) return;
    const pagina = ref.pagina ?? paginaDe(urlBrut, ref.text);
    const r: RefDocument = { ...ref, ...(pagina ? { pagina } : {}) };
    const e = perUrl.get(url);
    if (!e) {
      perUrl.set(url, { url, ...base, idDocument: url.match(/id_document=(\d+)/)?.[1] ?? null, refs: [r] });
      return;
    }
    // Completa les dades que falten i acumula les referències (sense duplicar)
    if (e.tipus === "ALTRE" && base.tipus !== "ALTRE") Object.assign(e, { tipus: base.tipus, serie: base.serie, numero: base.numero });
    e.titol ??= base.titol;
    e.data ??= base.data;
    if (!e.refs.some((x) => x.tipus === r.tipus && x.id === r.id && (x.pagina ?? null) === (r.pagina ?? null))) e.refs.push(r);
  };

  for (const ini of iniciatives) {
    for (const p of arr(ini.publicacions)) {
      const text = s(p.text);
      afegeix(s(p.url), { ...classificaPublicacio(text), titol: text, data: s(p.data) }, { tipus: "iniciativa", id: ini.id, numTram: ini.numTram, text });
    }
    for (const t of ini.tramits) {
      if (!t.documentUrl) continue;
      afegeix(t.documentUrl, { ...classificaPublicacio(t.publicacio), titol: t.publicacio, data: iso(t.data) }, { tipus: "tramit", id: t.id, numTram: ini.numTram, text: t.publicacio });
    }
  }

  for (const se of sessions) {
    const nomSessio = `${se.organNom}${se.numSessio ? `, sessió ${se.numSessio}` : ""}`;
    for (const d of arr(se.dspc)) {
      const serie = s(d.serie);
      const numero = s(d.numero);
      const serieText = serie ? (/^DSPC/i.test(serie) ? serie.toUpperCase() : `DSPC-${serie.toUpperCase()}`) : "DSPC";
      afegeix(
        s(d.url),
        { tipus: "DSPC", serie: serieText, numero, titol: s(d.titol) ?? `${serieText}${numero ? ` ${numero}` : ""} — ${nomSessio}`, data: s(d.data) ?? iso(se.data) },
        { tipus: "sessio", id: se.id }
      );
    }
    for (const t of arr(se.transcripcions)) {
      afegeix(
        s(t.url),
        { tipus: "TRANSCRIPCIO", serie: null, numero: s(t.part), titol: s(t.titol) ?? `Transcripció — ${nomSessio}`, data: s(t.data) ?? iso(se.data) },
        { tipus: "sessio", id: se.id }
      );
    }
    for (const p of se.punts) {
      for (const r of arr(p.refs)) {
        const text = s(r.text);
        afegeix(s(r.url), { ...classificaPublicacio(text), titol: [s(r.etiqueta), text].filter(Boolean).join(" · ") || null, data: null }, {
          tipus: "punt",
          id: p.id,
          numTram: p.numTrams[0] ?? null,
          text,
        });
      }
    }
  }
  return Array.from(perUrl.values());
}

/** Fusiona referències noves amb les ja desades (sense duplicar). */
export function fusionaRefs(actuals: unknown, noves: RefDocument[]): RefDocument[] {
  const out = arr(actuals) as unknown as RefDocument[];
  for (const r of noves) {
    if (!out.some((x) => x.tipus === r.tipus && x.id === r.id && (x.pagina ?? null) === (r.pagina ?? null))) out.push(r);
  }
  return out;
}

/** Prioritat de descàrrega: primer DSPC i transcripcions (text de debat), després BOPC. */
export function prioritatDocument(tipus: string): number {
  return ({ DSPC: 0, TRANSCRIPCIO: 1, BOPC: 2, DOGC: 3 } as Record<string, number>)[tipus] ?? 4;
}
