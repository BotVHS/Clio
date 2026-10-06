/**
 * Cerca universal d'Institucions — part PURA (sense BD ni xarxa): forma dels
 * documents de l'índex Meilisearch `institucions_docs`, construcció de
 * documents a partir de les files de Prisma, trossejat de les actes, filtres
 * Meilisearch i deep links. Testejat a __tests__/institucions-cerca.test.ts.
 */

export const INDEX_INSTITUCIONS = "institucions_docs";
export const EMBEDDER_INSTITUCIONS = "institucions";

export const TIPUS_DOC = ["acta", "licitacio", "subvencio", "conveni", "retribucio", "agenda", "pressupost", "carrec", "alerta"] as const;
export type TipusDoc = (typeof TIPUS_DOC)[number];

export const TIPUS_DOC_INFO: Record<TipusDoc, { label: string; plural: string }> = {
  acta: { label: "Acta", plural: "Actes i ordres del dia" },
  licitacio: { label: "Contracte", plural: "Contractes i licitacions" },
  subvencio: { label: "Subvenció", plural: "Subvencions" },
  conveni: { label: "Conveni", plural: "Convenis" },
  retribucio: { label: "Retribució", plural: "Retribucions" },
  agenda: { label: "Agenda", plural: "Agenda" },
  pressupost: { label: "Partida", plural: "Pressupostos" },
  carrec: { label: "Càrrec", plural: "Composició" },
  alerta: { label: "Alerta", plural: "Alertes" },
};

export function esTipusDoc(v: unknown): v is TipusDoc {
  return typeof v === "string" && (TIPUS_DOC as readonly string[]).includes(v);
}

export interface DocInstitucio {
  id: string;
  tipus: TipusDoc;
  refId: string;
  diputacioId: string;
  institucio: string;
  institucioNom: string;
  tipusInstitucio: string;
  titol: string;
  text: string;
  /** Unix (segons) — per filtrar i ordenar */
  data: number | null;
  any: number | null;
  import: number | null;
  entitat: string | null;
  nif: string | null;
  persona: string | null;
  organ: string | null;
  procediment: string | null;
  categoria: string | null;
  ruta: string;
  urlFont: string | null;
  fragment: number | null;
  _vectors?: Record<string, number[] | null>;
}

export const ATRIBUTS_FILTRABLES = ["diputacioId", "institucio", "tipus", "tipusInstitucio", "data", "any", "import", "entitat", "nif", "persona", "organ", "procediment", "categoria"];
export const ATRIBUTS_CERCABLES = ["titol", "entitat", "persona", "nif", "organ", "categoria", "text"];
export const ATRIBUTS_ORDENABLES = ["data", "import"];
export const FACETES = ["tipus", "institucio", "tipusInstitucio", "any", "procediment", "entitat", "persona", "categoria"] as const;

export interface InstitucioRef {
  id: string;
  slug: string;
  nom: string;
  tipus: string;
}

const unix = (d: Date | null | undefined) => (d ? Math.floor(d.getTime() / 1000) : null);
const any = (d: Date | null | undefined) => (d ? d.getUTCFullYear() : null);
const num = (v: unknown) => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/** Ids de Meilisearch: només [A-Za-z0-9_-] */
export const idDoc = (...parts: string[]) => parts.join("_").replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 500);

export function rutaInstitucio(slug: string, seccio: string, extra = ""): string {
  return `/institucions/diputacions/${slug}/${seccio}${extra}`;
}

function base(inst: InstitucioRef, tipus: TipusDoc, refId: string): Pick<DocInstitucio, "tipus" | "refId" | "diputacioId" | "institucio" | "institucioNom" | "tipusInstitucio"> {
  return { tipus, refId, diputacioId: inst.id, institucio: inst.slug, institucioNom: inst.nom, tipusInstitucio: inst.tipus };
}

const buit = { entitat: null, nif: null, persona: null, organ: null, procediment: null, categoria: null, urlFont: null, fragment: null, import: null };

export interface LicitacioDoc {
  id: string; objecte: string; adjudicatari: string | null; nifAdjudicatari: string | null; expedient: string | null; organ: string | null;
  procediment: string | null; tipusContracte: string | null; estat: string | null; font: string; importAdjudicacio: unknown;
  dataAdjudicacio: Date | null; dataPublicacio: Date | null; url: string | null; codiCpv: string | null; ofertesRebudes: number | null;
}

export function docLicitacio(inst: InstitucioRef, l: LicitacioDoc): DocInstitucio {
  const d = l.dataAdjudicacio ?? l.dataPublicacio;
  return {
    ...buit,
    id: idDoc("lic", l.id),
    ...base(inst, "licitacio", l.id),
    titol: l.objecte.slice(0, 300),
    text: [l.objecte, l.adjudicatari && `Adjudicatari: ${l.adjudicatari}`, l.expedient && `Expedient ${l.expedient}`, l.procediment, l.tipusContracte, l.estat, l.organ, l.codiCpv && `CPV ${l.codiCpv}`, l.ofertesRebudes ? `${l.ofertesRebudes} ofertes` : null, l.font === "RPC" ? "Registre públic de contractes" : "Plataforma de contractació"]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 6000),
    data: unix(d),
    any: any(d),
    import: num(l.importAdjudicacio),
    entitat: l.adjudicatari,
    nif: l.nifAdjudicatari,
    organ: l.organ,
    procediment: l.procediment,
    categoria: l.tipusContracte,
    ruta: rutaInstitucio(inst.slug, "licitacions", `?id=${encodeURIComponent(l.id)}`),
    urlFont: l.url,
  };
}

export interface SubvencioDoc {
  id: string; convocatoria: string | null; objecte: string | null; beneficiari: string | null; nifBeneficiari: string | null; organ: string | null;
  finalitat: string | null; instrument: string | null; import: unknown; dataConcessio: Date | null; any: number | null; basesUrl: string | null;
}

export function docSubvencio(inst: InstitucioRef, s: SubvencioDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("sub", s.id),
    ...base(inst, "subvencio", s.id),
    titol: (s.convocatoria || s.objecte || "Subvenció").slice(0, 300),
    text: [s.convocatoria, s.objecte, s.beneficiari && `Beneficiari: ${s.beneficiari}`, s.finalitat, s.instrument, s.organ].filter(Boolean).join(" · ").slice(0, 6000),
    data: unix(s.dataConcessio),
    any: s.any ?? any(s.dataConcessio),
    import: num(s.import),
    entitat: s.beneficiari,
    nif: s.nifBeneficiari,
    organ: s.organ,
    categoria: s.finalitat,
    procediment: s.instrument,
    ruta: rutaInstitucio(inst.slug, "subvencions", `?id=${encodeURIComponent(s.id)}`),
    urlFont: s.basesUrl,
  };
}

export interface ConveniDoc {
  id: string; titol: string; objecte: string | null; materia: string | null; signants: string | null; dataSignatura: Date | null; aportacio: unknown; pdfUrl: string | null; vigent: boolean | null;
}

export function docConveni(inst: InstitucioRef, c: ConveniDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("conv", c.id),
    ...base(inst, "conveni", c.id),
    titol: c.titol.slice(0, 300),
    text: [c.titol, c.objecte, c.signants && `Signants: ${c.signants}`, c.materia, c.vigent === null ? null : c.vigent ? "Vigent" : "No vigent"].filter(Boolean).join(" · ").slice(0, 6000),
    data: unix(c.dataSignatura),
    any: any(c.dataSignatura),
    import: num(c.aportacio),
    entitat: c.signants?.slice(0, 300) ?? null,
    categoria: c.materia,
    ruta: rutaInstitucio(inst.slug, "convenis", `?id=${encodeURIComponent(c.id)}`),
    urlFont: c.pdfUrl,
  };
}

export interface RetribucioDoc {
  id: string; any: number; nom: string; carrec: string | null; grupPolitic: string | null; regimDedicacio: string | null; importAnualBrut: unknown; tipus: string; fontUrl: string | null;
}

export function docRetribucio(inst: InstitucioRef, r: RetribucioDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("ret", r.id),
    ...base(inst, "retribucio", r.id),
    titol: `${r.nom}${r.carrec ? ` — ${r.carrec}` : ""}`.slice(0, 300),
    text: [r.nom, r.carrec, r.grupPolitic, r.regimDedicacio, r.tipus === "EVENTUAL" ? "Personal eventual" : "Càrrec electe", `Retribucions ${r.any}`].filter(Boolean).join(" · "),
    data: unix(new Date(Date.UTC(r.any, 0, 1))),
    any: r.any,
    import: num(r.importAnualBrut),
    persona: r.nom,
    categoria: r.carrec,
    organ: r.grupPolitic,
    ruta: rutaInstitucio(inst.slug, "retribucions", `?any=${r.any}`),
    urlFont: r.fontUrl,
  };
}

export interface AgendaDoc {
  id: string; persona: string; activitat: string; data: Date; lloc: string | null; descripcio: string | null; url: string | null;
}

export function docAgenda(inst: InstitucioRef, a: AgendaDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("age", a.id),
    ...base(inst, "agenda", a.id),
    titol: a.activitat.slice(0, 300),
    text: [a.activitat, a.persona, a.lloc, a.descripcio].filter(Boolean).join(" · ").slice(0, 4000),
    data: unix(a.data),
    any: any(a.data),
    persona: a.persona,
    organ: a.lloc,
    ruta: rutaInstitucio(inst.slug, "agenda", `?data=${a.data.toISOString().slice(0, 10)}`),
    urlFont: a.url,
  };
}

export interface PressupostDoc {
  id: string; anyExercici: number; fase: string; tipusPartida: string; classificacioTipus: string; classificacioCodi: string | null; concepte: string | null; import: unknown; fontUrl: string | null;
}

export function docPressupost(inst: InstitucioRef, p: PressupostDoc): DocInstitucio {
  const tipus = p.tipusPartida === "I" ? "Ingressos" : "Despeses";
  return {
    ...buit,
    id: idDoc("pre", p.id),
    ...base(inst, "pressupost", p.id),
    titol: `${p.classificacioCodi ?? ""} ${p.concepte ?? ""} (${p.anyExercici}, ${p.fase === "LIQUIDAT" ? "liquidat" : "aprovat"})`.trim().slice(0, 300),
    text: [p.concepte, tipus, p.classificacioTipus === "funcional" ? "Classificació per programes" : "Classificació econòmica", p.fase === "LIQUIDAT" ? "Liquidació" : "Pressupost aprovat"].filter(Boolean).join(" · "),
    data: unix(new Date(Date.UTC(p.anyExercici, 0, 1))),
    any: p.anyExercici,
    import: num(p.import),
    categoria: tipus,
    procediment: p.fase,
    ruta: rutaInstitucio(inst.slug, "pressupostos", `?any=${p.anyExercici}`),
    urlFont: p.fontUrl,
  };
}

export interface CarrecDoc {
  id: string; nom: string; carrec: string | null; grupPolitic: string | null; areaDelegada: string | null; actiu: boolean;
}

export function docCarrec(inst: InstitucioRef, c: CarrecDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("car", c.id),
    ...base(inst, "carrec", c.id),
    titol: `${c.nom}${c.carrec ? ` — ${c.carrec}` : ""}`,
    text: [c.nom, c.carrec, c.grupPolitic, c.areaDelegada, c.actiu ? "Actiu" : "Antic"].filter(Boolean).join(" · "),
    data: null,
    any: null,
    persona: c.nom,
    organ: c.grupPolitic,
    categoria: c.carrec,
    ruta: rutaInstitucio(inst.slug, "composicio", `/${c.id}/editar`),
  };
}

export interface AlertaDoc {
  id: string; regla: string; severitat: string; titol: string; descripcio: string; redaccioIa: string | null; entitat: string | null; import: unknown; data: Date | null; estat: string;
}

export function docAlerta(inst: InstitucioRef, a: AlertaDoc): DocInstitucio {
  return {
    ...buit,
    id: idDoc("ale", a.id),
    ...base(inst, "alerta", a.id),
    titol: a.titol,
    text: [a.descripcio, a.redaccioIa].filter(Boolean).join("\n").slice(0, 6000),
    data: unix(a.data),
    any: any(a.data),
    import: num(a.import),
    entitat: a.entitat,
    procediment: a.severitat,
    categoria: a.regla,
    ruta: `/institucions/alertes?id=${encodeURIComponent(a.id)}`,
  };
}

/** Trossos de ~1.800 caràcters amb solapament, tallant per paràgraf/frase. */
export function trossejaText(text: string, mida = 1800, solapament = 200): string[] {
  const net = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!net) return [];
  if (net.length <= mida) return [net];
  const out: string[] = [];
  let i = 0;
  while (i < net.length) {
    let fi = Math.min(net.length, i + mida);
    if (fi < net.length) {
      const tall = Math.max(net.lastIndexOf("\n\n", fi - 2), net.lastIndexOf(". ", fi - 2));
      if (tall > i + mida * 0.5) fi = tall + 1;
    }
    out.push(net.slice(i, fi).trim());
    if (fi >= net.length) break;
    i = Math.max(fi - solapament, i + 1);
  }
  return out.filter(Boolean);
}

export interface ActaDoc {
  id: string; titol: string | null; organ: string; tipusDocument: string; data: Date; textExtret: string | null; resum: string | null; pdfUrl: string | null; iaAnalisi: unknown;
}

export const MAX_FRAGMENTS_ACTA = 400;

export function docsActa(inst: InstitucioRef, a: ActaDoc): DocInstitucio[] {
  const titol = a.titol || `${a.tipusDocument === "ORDRE_DIA" ? "Ordre del dia" : "Acta"} — ${a.organ}`;
  const comu = {
    ...buit,
    ...base(inst, "acta", a.id),
    titol,
    data: unix(a.data),
    any: any(a.data),
    organ: a.organ,
    categoria: a.tipusDocument === "ORDRE_DIA" ? "Ordre del dia" : "Acta",
    urlFont: a.pdfUrl,
  };
  const ia = a.iaAnalisi && typeof a.iaAnalisi === "object" ? (a.iaAnalisi as { resum?: string; acords?: Array<{ titol?: string; descripcio?: string }> }) : null;
  const capcalera = [a.resum || ia?.resum, ...(ia?.acords ?? []).map((x) => [x.titol, x.descripcio].filter(Boolean).join(": "))].filter(Boolean).join("\n");
  const docs: DocInstitucio[] = [
    { ...comu, id: idDoc("act", a.id, "0"), text: (capcalera || titol).slice(0, 8000), fragment: 0, ruta: rutaInstitucio(inst.slug, "actes", `/${a.id}`) },
  ];
  trossejaText(a.textExtret ?? "").slice(0, MAX_FRAGMENTS_ACTA).forEach((t, i) => {
    docs.push({ ...comu, id: idDoc("act", a.id, String(i + 1)), text: t, fragment: i + 1, ruta: rutaInstitucio(inst.slug, "actes", `/${a.id}?fragment=${i + 1}`) });
  });
  return docs;
}

// ─── Filtres ─────────────────────────────────────────────────────────────────

export interface FiltresCercaInstitucions {
  institucions?: string[];
  tipus?: TipusDoc[];
  tipusInstitucio?: string[];
  desDe?: string | null;
  finsA?: string | null;
  importMin?: number | null;
  importMax?: number | null;
  anys?: number[];
  entitat?: string | null;
  persona?: string | null;
  procediment?: string | null;
  categoria?: string | null;
}

const q = (v: string) => JSON.stringify(v);

function dataUnix(v: string | null | undefined, finalDia = false): number | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const d = new Date(`${v.slice(0, 10)}T${finalDia ? "23:59:59" : "00:00:00"}Z`);
  return Number.isNaN(d.getTime()) ? null : Math.floor(d.getTime() / 1000);
}

/** Expressió de filtre de Meilisearch (null si no n'hi ha cap). */
export function filtreMeiliInstitucions(f: FiltresCercaInstitucions): string | null {
  const parts: string[] = [];
  const llista = (camp: string, vals?: Array<string | number>) => {
    const v = (vals ?? []).filter((x) => x !== "" && x !== null && x !== undefined);
    if (v.length) parts.push(`${camp} IN [${v.map((x) => (typeof x === "number" ? String(x) : q(x))).join(", ")}]`);
  };
  llista("institucio", f.institucions);
  llista("tipus", f.tipus);
  llista("tipusInstitucio", f.tipusInstitucio);
  llista("any", f.anys);
  const des = dataUnix(f.desDe);
  const fins = dataUnix(f.finsA, true);
  if (des !== null) parts.push(`data >= ${des}`);
  if (fins !== null) parts.push(`data <= ${fins}`);
  if (typeof f.importMin === "number" && Number.isFinite(f.importMin)) parts.push(`import >= ${f.importMin}`);
  if (typeof f.importMax === "number" && Number.isFinite(f.importMax)) parts.push(`import <= ${f.importMax}`);
  if (f.entitat) parts.push(`entitat = ${q(f.entitat)}`);
  if (f.persona) parts.push(`persona = ${q(f.persona)}`);
  if (f.procediment) parts.push(`procediment = ${q(f.procediment)}`);
  if (f.categoria) parts.push(`categoria = ${q(f.categoria)}`);
  return parts.length ? parts.join(" AND ") : null;
}

/** Llegeix filtres d'URLSearchParams (API i pàgina). */
export function filtresDeParams(sp: URLSearchParams): FiltresCercaInstitucions {
  const llista = (k: string) => sp.getAll(k).flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  const numero = (k: string) => {
    const v = sp.get(k);
    if (v === null || v.trim() === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    institucions: llista("institucio"),
    tipus: llista("tipus").filter(esTipusDoc),
    tipusInstitucio: llista("tipusInstitucio"),
    anys: llista("any").map(Number).filter((n) => Number.isInteger(n) && n > 1900 && n < 2200),
    desDe: sp.get("desDe"),
    finsA: sp.get("finsA"),
    importMin: numero("importMin"),
    importMax: numero("importMax"),
    entitat: sp.get("entitat") || null,
    persona: sp.get("persona") || null,
    procediment: sp.get("procediment") || null,
    categoria: sp.get("categoria") || null,
  };
}

/** Text per a l'embedding d'un document (títol + text, retallat). */
export function textEmbeddingDoc(d: Pick<DocInstitucio, "titol" | "text" | "institucioNom">): string {
  return `${d.titol}\n${d.institucioNom}\n\n${d.text}`.slice(0, 4000);
}

/** Quins documents mereixen embedding (la resta només text): actes, convenis, alertes, i contractes/subvencions grans. */
export function mereixEmbedding(d: Pick<DocInstitucio, "tipus" | "import">): boolean {
  if (d.tipus === "acta" || d.tipus === "conveni" || d.tipus === "alerta") return true;
  if (d.tipus === "licitacio") return (d.import ?? 0) >= 15_000;
  if (d.tipus === "subvencio") return (d.import ?? 0) >= 6_000;
  return false;
}

/** Extracte de ~400 caràcters al voltant de la primera aparició de `q`. */
export function extracteAl(text: string, q: string, mida = 400): string {
  if (!text) return "";
  const net = text.replace(/\s+/g, " ");
  const i = q ? net.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return net.slice(0, mida) + (net.length > mida ? "…" : "");
  const ini = Math.max(0, i - Math.floor(mida / 2));
  return (ini > 0 ? "…" : "") + net.slice(ini, ini + mida) + (ini + mida < net.length ? "…" : "");
}

/** Document d'acta per al recurs Postgres (un sol resultat amb extracte). */
export function docActaFallback(
  inst: InstitucioRef,
  a: { id: string; titol: string | null; organ: string; tipusDocument: string; data: Date; resum: string | null; pdfUrl: string | null; textExtret: string | null },
  q: string
): DocInstitucio {
  return {
    ...buit,
    id: idDoc("act", a.id, "0"),
    ...base(inst, "acta", a.id),
    titol: a.titol || `Acta — ${a.organ}`,
    text: extracteAl(a.textExtret || a.resum || "", q),
    data: unix(a.data),
    any: any(a.data),
    organ: a.organ,
    categoria: a.tipusDocument === "ORDRE_DIA" ? "Ordre del dia" : "Acta",
    urlFont: a.pdfUrl,
    fragment: 0,
    ruta: rutaInstitucio(inst.slug, "actes", `/${a.id}`),
  };
}
