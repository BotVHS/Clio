/**
 * Cercador del Parlament — construcció dels fragments indexables a partir de
 * les files de la BD (part pura: rep objectes plans, sense Prisma).
 *
 * Cada objecte d'origen produeix un o més ChunkNou amb un `origen` estable
 * ("iniciativa:<id>", "document:<id>"...), l'àrea de permisos (INICIATIVES,
 * PLENS, COMISSIONS, COMPOSICIO), l'òrgan i la tipologia per als àmbits, les
 * dates i codis per als filtres i l'enllaç profund (ruta relativa a l'espai:
 * fitxa de la iniciativa, visor de la sessió amb ?t=segons, document amb #page=N).
 */

import { fragmentaPagines, trossejaText, type AreaChunk, type ChunkNou, type TipusChunk } from "./parlament-cerca-core";

/** Codi de l'òrgan del Ple a parlament.cat */
export const CODI_PLE = "46";

const tramSlug = (t: string) => t.replace("/", "-");
const net = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const linies = (parts: Array<string | null | undefined | false>) => parts.filter((x): x is string => !!x && !!x.trim()).join("\n");

function base(
  origen: string,
  tipus: TipusChunk,
  area: AreaChunk,
  titol: string,
  extra: Partial<ChunkNou>
): Omit<ChunkNou, "ordre" | "text"> {
  return {
    origen, tipus, area, titol: titol.slice(0, 500),
    legislatura: null, data: null, organ: null, tipologia: null, numTram: null, grupCodi: null, diputatCodi: null, ruta: null, url: null, meta: null,
    ...extra,
  };
}

function trossos(b: Omit<ChunkNou, "ordre" | "text">, text: string, primerOrdre = 0): ChunkNou[] {
  return trossejaText(text).map((t, i) => ({ ...b, ordre: primerOrdre + i, text: t }));
}

/** Àrea i òrgan d'una sessió segons l'òrgan (el Ple → PLENS; la resta → COMISSIONS amb àmbit d'òrgan). */
export function areaSessio(organCodi: string | null | undefined, organTipus?: string | null): { area: AreaChunk; organ: string | null } {
  if (organCodi === CODI_PLE || organTipus === "PLE") return { area: "PLENS", organ: organCodi ?? CODI_PLE };
  return { area: "COMISSIONS", organ: organCodi ?? null };
}

export function rutaSessio(s: { id: string; organCodi: string }, extra = ""): string {
  return s.organCodi === CODI_PLE ? `/plens/${s.id}${extra}` : `/comissions/${s.organCodi}/${s.id}${extra}`;
}

// ─── Iniciatives ─────────────────────────────────────────────────────────────

export interface IniciativaFont {
  id: string;
  legislatura: string;
  numTram: string;
  tipologia: string;
  tipologiaNom: string | null;
  titol: string;
  titolDefinitiu: string | null;
  numDefinitiu: string | null;
  dataObertura: Date | null;
  proponents: string | null;
  proponentsGrups: string[];
  proponentsDiputats: string[];
  organ: string | null;
  organNom: string | null;
  situacio: string | null;
  cloenda: string | null;
  procediment: string | null;
  estat: string;
  descriptors: string[];
  url: string | null;
  tramits: Array<{ id: string; ordre: number; data: Date | null; descripcio: string; observacions: string | null; organ: string | null; publicacio: string | null }>;
}

export function chunksIniciativa(i: IniciativaFont): ChunkNou[] {
  const comu: Partial<ChunkNou> = {
    legislatura: i.legislatura, data: i.dataObertura, organ: i.organ, tipologia: i.tipologia, numTram: i.numTram,
    grupCodi: i.proponentsGrups[0] ?? null, diputatCodi: i.proponentsDiputats[0] ?? null,
    ruta: `/iniciatives/${tramSlug(i.numTram)}`, url: i.url,
  };
  const titol = `${i.numTram} · ${i.titol}`;
  const fitxa = linies([
    i.titol,
    i.titolDefinitiu && i.titolDefinitiu !== i.titol && `Títol definitiu: ${i.titolDefinitiu}`,
    `${i.tipologiaNom ?? "Iniciativa"} ${i.numTram}${i.numDefinitiu ? ` (${i.numDefinitiu})` : ""}`,
    i.proponents && `Proponents: ${i.proponents}`,
    (i.organNom || i.organ) && `Òrgan: ${i.organNom ?? i.organ}`,
    i.situacio && `Situació: ${i.situacio}`,
    i.cloenda && `Cloenda: ${i.cloenda}`,
    i.procediment && `Procediment: ${i.procediment}`,
    i.descriptors.length > 0 && `Descriptors: ${i.descriptors.join(", ")}`,
  ]);
  const out = trossos(
    base(`iniciativa:${i.id}`, "INICIATIVA", "INICIATIVES", titol, { ...comu, meta: { iniciativaId: i.id, estat: i.estat, organNom: i.organNom } }),
    fitxa
  );
  if (i.tramits.length) {
    const txt = [...i.tramits]
      .sort((a, b) => a.ordre - b.ordre)
      .map((t) => linies([`${t.data ? t.data.toISOString().slice(0, 10) : "s.d."} — ${net(t.descripcio)}${t.organ ? ` (${t.organ})` : ""}${t.publicacio ? ` [${t.publicacio}]` : ""}`, t.observacions && net(t.observacions)]))
      .join("\n");
    out.push(
      ...trossos(base(`tramits:${i.id}`, "TRAMIT", "INICIATIVES", `Tramitació · ${titol}`, { ...comu, meta: { iniciativaId: i.id, organNom: i.organNom } }), `Tramitació de ${i.numTram}:\n${txt}`)
    );
  }
  return out;
}

// ─── Documents ───────────────────────────────────────────────────────────────

export interface DocumentFont {
  id: string;
  tipus: string;
  serie: string | null;
  numero: string | null;
  titol: string | null;
  data: Date | null;
  url: string;
  legislatura: string | null;
  textPagines: unknown;
  refs: unknown;
}

export interface ContextDocument {
  /** Iniciatives per id (per heretar òrgan/tipologia) */
  iniciatives: Map<string, { numTram: string; organ: string | null; tipologia: string }>;
  /** Iniciatives per numTram */
  perTram: Map<string, { numTram: string; organ: string | null; tipologia: string }>;
  /** Sessions per id */
  sessions: Map<string, { id: string; organCodi: string; organTipus: string | null }>;
  /** Sessió de cada punt de l'ordre del dia */
  puntSessio: Map<string, string>;
}

/** Valor comú a totes les referències (o null si n'hi ha de diferents). */
function unic<T>(vs: T[]): T | null {
  const s = Array.from(new Set(vs));
  return s.length === 1 ? s[0] : null;
}

/**
 * Fragments d'un document. Àmbit estricte: l'òrgan i la tipologia només
 * s'assignen si totes les referències coincideixen (un BOPC que publica
 * iniciatives de diverses comissions només el veu qui no té restricció d'òrgan).
 */
export function chunksDocument(d: DocumentFont, ctx: ContextDocument): ChunkNou[] {
  const pagines = Array.isArray(d.textPagines) ? (d.textPagines as unknown[]).map((p) => (typeof p === "string" ? p : "")) : [];
  if (!pagines.some((p) => p.trim())) return [];
  const refs = Array.isArray(d.refs) ? (d.refs as Array<{ tipus?: string; id?: string; numTram?: string | null; pagina?: number | null }>) : [];

  const sessioIds = refs.flatMap((r) => (r.tipus === "sessio" && r.id ? [r.id] : r.tipus === "punt" && r.id && ctx.puntSessio.get(r.id) ? [ctx.puntSessio.get(r.id)!] : []));
  const sessions = sessioIds.map((id) => ctx.sessions.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
  const inis = refs
    .map((r) => (r.tipus === "iniciativa" && r.id ? ctx.iniciatives.get(r.id) : r.numTram ? ctx.perTram.get(r.numTram) : undefined))
    .filter((x): x is NonNullable<typeof x> => !!x);

  let area: AreaChunk;
  let organ: string | null = null;
  let tipologia: string | null = null;
  let numTram: string | null = null;
  let ruta: string | null = null;
  if ((d.tipus === "DSPC" || d.tipus === "TRANSCRIPCIO") && sessions.length) {
    const s0 = sessions[0];
    const a = areaSessio(unic(sessions.map((s) => s.organCodi)) ?? s0.organCodi, s0.organTipus);
    area = a.area;
    organ = unic(sessions.map((s) => s.organCodi));
    ruta = rutaSessio(s0);
  } else if (inis.length) {
    area = "INICIATIVES";
    organ = unic(inis.map((i) => i.organ ?? ""));
    tipologia = unic(inis.map((i) => i.tipologia));
    numTram = unic(inis.map((i) => i.numTram));
    if (organ === "") organ = null;
    ruta = numTram ? `/iniciatives/${tramSlug(numTram)}` : null;
  } else if (sessions.length) {
    const a = areaSessio(sessions[0].organCodi, sessions[0].organTipus);
    area = a.area;
    organ = unic(sessions.map((s) => s.organCodi));
    ruta = rutaSessio(sessions[0]);
  } else {
    // Sense referències resolubles: només qui veu les iniciatives sense restricció
    area = "INICIATIVES";
  }
  const nom = d.titol ?? `${d.serie ?? d.tipus}${d.numero ? ` ${d.numero}` : ""}`;
  return fragmentaPagines(pagines).map((f, i) => ({
    ...base(`document:${d.id}`, "DOCUMENT", area, nom, {
      legislatura: d.legislatura, data: d.data, organ, tipologia, numTram, ruta,
      url: `${d.url}#page=${f.pagina}`,
      meta: { documentId: d.id, tipusDocument: d.tipus, serie: d.serie, numero: d.numero, pagina: f.pagina },
    }),
    ordre: i,
    text: f.text,
  }));
}

// ─── Sessions, punts, acords, torns, vídeos ─────────────────────────────────

export interface SessioFont {
  id: string;
  legislatura: string;
  organCodi: string;
  organNom: string;
  organTipus: string | null;
  numSessio: string | null;
  data: Date;
  hora: string | null;
  caracter: string | null;
  lloc: string | null;
  estat: string;
  punts: Array<{ id: string; ordre: number; titol: string; numTrams: string[]; proponents: string | null; tramit: string | null; nota: string | null }>;
  acords: Array<{ id: string; ordre: number; titol: string; numTram: string | null; text: string; resultat: string | null }>;
}

export function chunksSessio(s: SessioFont, tipologiaDeTram: (t: string) => string | null): ChunkNou[] {
  const { area, organ } = areaSessio(s.organCodi, s.organTipus);
  const nom = `${s.organNom}${s.numSessio ? ` · sessió ${s.numSessio}` : ""} · ${s.data.toISOString().slice(0, 10)}`;
  const comu: Partial<ChunkNou> = { legislatura: s.legislatura, data: s.data, organ, ruta: rutaSessio(s), meta: { sessioId: s.id, organNom: s.organNom } };
  const out: ChunkNou[] = trossos(
    base(`sessio:${s.id}`, "SESSIO", area, nom, comu),
    linies([
      nom,
      s.caracter && `Caràcter: ${s.caracter}`,
      s.hora && `Hora: ${s.hora}`,
      s.lloc && `Lloc: ${s.lloc}`,
      `Estat: ${s.estat}`,
      s.punts.length > 0 && `Ordre del dia:\n${[...s.punts].sort((a, b) => a.ordre - b.ordre).map((p) => `${p.ordre}. ${net(p.titol)}`).join("\n")}`,
    ])
  );
  for (const p of s.punts) {
    const tram = p.numTrams[0] ?? null;
    out.push(
      ...trossos(
        base(`punt:${p.id}`, "PUNT", area, `${nom} · punt ${p.ordre}`, {
          ...comu, numTram: tram, tipologia: tram ? tipologiaDeTram(tram) : null,
          ruta: rutaSessio(s, `?punt=${p.ordre}`), meta: { sessioId: s.id, puntId: p.id, organNom: s.organNom, ordre: p.ordre },
        }),
        linies([net(p.titol), p.numTrams.length > 0 && `Tramitació: ${p.numTrams.join(", ")}`, p.proponents && `Proponents: ${p.proponents}`, p.tramit && `Tràmit: ${p.tramit}`, p.nota])
      )
    );
  }
  for (const a of s.acords) {
    out.push(
      ...trossos(
        base(`acord:${a.id}`, "ACORD", area, `${nom} · acord ${a.ordre}`, {
          ...comu, numTram: a.numTram, tipologia: a.numTram ? tipologiaDeTram(a.numTram) : null, meta: { sessioId: s.id, acordId: a.id, organNom: s.organNom, resultat: a.resultat },
        }),
        linies([net(a.titol), a.numTram && `Tramitació: ${a.numTram}`, a.resultat && `Resultat: ${a.resultat}`, a.text])
      )
    );
  }
  return out;
}

export interface TornFont {
  id: string;
  ordre: number;
  orador: string;
  nom: string | null;
  carrec: string | null;
  diputatCodi: string | null;
  text: string;
  pagina: number | null;
  font: string;
  document: string;
}

/** Torns de paraula d'una sessió (DSPC o transcripció). `grupDe` resol el grup del diputat. */
export function chunksTorns(s: Pick<SessioFont, "id" | "legislatura" | "organCodi" | "organNom" | "organTipus" | "numSessio" | "data">, torns: TornFont[], grupDe: (codi: string) => { codi: string; nom: string } | null): ChunkNou[] {
  const { area, organ } = areaSessio(s.organCodi, s.organTipus);
  const nomSessio = `${s.organNom}${s.numSessio ? ` · sessió ${s.numSessio}` : ""} · ${s.data.toISOString().slice(0, 10)}`;
  const out: ChunkNou[] = [];
  for (const t of torns) {
    const grup = t.diputatCodi ? grupDe(t.diputatCodi) : null;
    const orador = t.nom ?? t.orador;
    out.push(
      ...trossos(
        base(`torn:${t.id}`, "TORN", area, `${orador} · ${nomSessio}`, {
          legislatura: s.legislatura, data: s.data, organ, diputatCodi: t.diputatCodi, grupCodi: grup?.codi ?? null,
          ruta: rutaSessio(s), url: t.pagina ? `${t.document}#page=${t.pagina}` : t.document,
          meta: { sessioId: s.id, tornId: t.id, orador, carrec: t.carrec, grupNom: grup?.nom ?? null, organNom: s.organNom, pagina: t.pagina, font: t.font },
        }),
        `${orador}${t.carrec ? ` (${t.carrec})` : ""}: ${t.text}`
      )
    );
  }
  return out;
}

export interface VideoFont {
  id: string;
  videoId: string;
  titol: string;
  descripcio: string | null;
  organNom: string | null;
  data: Date;
  duradaSeg: number | null;
  urlHls: string | null;
  puntsVideo: unknown;
  sessio: { id: string; legislatura: string; organCodi: string; organTipus: string | null } | null;
  intervencions: Array<{ id: string; ordre: number; offsetSeg: number; tipus: string | null; orador: string; grup: string | null; diputatCodi: string | null; grupCodi: string | null; inici: string | null }>;
}

export function chunksVideo(v: VideoFont): ChunkNou[] {
  const { area, organ } = v.sessio ? areaSessio(v.sessio.organCodi, v.sessio.organTipus) : { area: "PLENS" as AreaChunk, organ: null };
  const ruta = (seg?: number) => (v.sessio ? rutaSessio({ id: v.sessio.id, organCodi: v.sessio.organCodi }, seg !== undefined ? `?t=${seg}&v=${encodeURIComponent(v.videoId)}` : "") : null);
  const comu: Partial<ChunkNou> = { legislatura: v.sessio?.legislatura ?? null, data: v.data, organ, url: v.urlHls };
  const punts = Array.isArray(v.puntsVideo) ? (v.puntsVideo as Array<{ titol?: string; numTram?: string | null }>) : [];
  const out = trossos(
    base(`video:${v.id}`, "VIDEO", area, v.titol, { ...comu, ruta: ruta(), meta: { videoId: v.videoId, organNom: v.organNom, sessioId: v.sessio?.id ?? null } }),
    linies([v.titol, v.descripcio, v.organNom, punts.length > 0 && `Punts:\n${punts.map((p) => `- ${net(p.titol)}${p.numTram ? ` (${p.numTram})` : ""}`).join("\n")}`])
  );
  for (const i of v.intervencions) {
    out.push({
      ...base(`intervideo:${i.id}`, "INTERVENCIO_VIDEO", area, `${i.orador} · ${v.titol}`, {
        ...comu, diputatCodi: i.diputatCodi, grupCodi: i.grupCodi, ruta: ruta(i.offsetSeg),
        meta: { videoId: v.videoId, intervencioId: i.id, orador: i.orador, grupNom: i.grup, organNom: v.organNom, segons: i.offsetSeg, sessioId: v.sessio?.id ?? null },
      }),
      ordre: 0,
      text: linies([`${i.orador}${i.grup ? ` (${i.grup})` : ""}${i.tipus ? ` — ${i.tipus}` : ""}`, i.inici && `Hora: ${i.inici}`, v.titol]),
    });
  }
  return out;
}

/** Intervenció de la transcripció amb IA d'un vídeo (WhisperX, lib/parlament-transcripcio-ia.ts), ja amb l'orador resolt. */
export interface IntervencioIaFont {
  /** Segon d'inici dins de l'HLS del vídeo */
  iniciSeg: number;
  orador: string;
  diputatCodi: string | null;
  confianca: number;
  text: string;
}

/** Fragments de la transcripció amb IA d'un vídeo: un (o més, si és llarga) per intervenció. */
export function chunksTranscripcioIa(
  t: { id: string; font?: "WHISPERX" | "WHISPERX_QWEN"; video: Pick<VideoFont, "videoId" | "titol" | "organNom" | "data" | "urlHls" | "sessio"> },
  intervencions: IntervencioIaFont[]
): ChunkNou[] {
  const v = t.video;
  const { area, organ } = v.sessio ? areaSessio(v.sessio.organCodi, v.sessio.organTipus) : { area: "PLENS" as AreaChunk, organ: null };
  const out: ChunkNou[] = [];
  for (const i of intervencions) {
    const seg = Math.floor(i.iniciSeg);
    out.push(
      ...trossos(
        base(`videoia:${t.id}`, "INTERVENCIO_VIDEO", area, `${i.orador} · ${v.titol}`, {
          legislatura: v.sessio?.legislatura ?? null, data: v.data, organ, diputatCodi: i.diputatCodi, url: v.urlHls,
          ruta: v.sessio ? rutaSessio({ id: v.sessio.id, organCodi: v.sessio.organCodi }, `?t=${seg}&v=${encodeURIComponent(v.videoId)}`) : null,
          meta: { videoId: v.videoId, transcripcioId: t.id, orador: i.orador, organNom: v.organNom, segons: seg, sessioId: v.sessio?.id ?? null, font: t.font ?? "WHISPERX", confianca: i.confianca },
        }),
        `${i.orador}: ${i.text}`,
        out.length
      )
    );
  }
  return out;
}

export interface IntervencioGovernFont {
  id: string;
  legislatura: string;
  nom: string;
  carrec: string | null;
  departament: string | null;
  data: Date | null;
  sessioPlenaria: string | null;
  tipus: string | null;
  descripcio: string | null;
  numTram: string | null;
  urlTranscripcio: string | null;
  urlVideo: string | null;
}

export function chunksIntervencioGovern(g: IntervencioGovernFont, tipologiaDeTram: (t: string) => string | null): ChunkNou[] {
  return trossos(
    base(`govern:${g.id}`, "INTERVENCIO_GOVERN", "PLENS", `${g.nom}${g.carrec ? ` (${g.carrec})` : ""}${g.tipus ? ` · ${g.tipus}` : ""}`, {
      legislatura: g.legislatura, data: g.data, organ: CODI_PLE, numTram: g.numTram, tipologia: g.numTram ? tipologiaDeTram(g.numTram) : null,
      ruta: g.numTram ? `/iniciatives/${tramSlug(g.numTram)}` : null, url: g.urlVideo ?? g.urlTranscripcio,
      meta: { orador: g.nom, departament: g.departament },
    }),
    linies([`${g.nom}${g.carrec ? `, ${g.carrec}` : ""}${g.departament ? ` (${g.departament})` : ""}`, g.tipus && `Tipus: ${g.tipus}`, g.sessioPlenaria && `Sessió: ${g.sessioPlenaria}`, g.numTram && `Tramitació: ${g.numTram}`, g.descripcio])
  );
}

// ─── Composició i òrgans ─────────────────────────────────────────────────────

export interface DiputatFont {
  id: string;
  legislatura: string;
  codi: string;
  nomComplet: string;
  grup: { codi: string; nom: string; sigles: string | null } | null;
  circumscripcio: string | null;
  partit: string | null;
  carrecGrup: string | null;
  carrecs: unknown;
  actiu: boolean;
  biografia: string | null;
  url: string | null;
}

export function chunksDiputat(d: DiputatFont): ChunkNou[] {
  const carrecs = Array.isArray(d.carrecs) ? (d.carrecs as Array<{ organ?: string; carrec?: string }>).map((c) => [c.carrec, c.organ].filter(Boolean).join(" — ")).filter(Boolean) : [];
  return trossos(
    base(`diputat:${d.id}`, "DIPUTAT", "COMPOSICIO", d.nomComplet, {
      legislatura: d.legislatura, diputatCodi: d.codi, grupCodi: d.grup?.codi ?? null, ruta: `/composicio?diputat=${encodeURIComponent(d.codi)}`, url: d.url,
      meta: { grupNom: d.grup ? d.grup.sigles ?? d.grup.nom : null },
    }),
    linies([
      `${d.nomComplet}${d.actiu ? "" : " (baixa)"}`,
      d.grup && `Grup: ${d.grup.nom}`,
      d.carrecGrup && `Càrrec al grup: ${d.carrecGrup}`,
      d.partit && `Partit: ${d.partit}`,
      d.circumscripcio && `Circumscripció: ${d.circumscripcio}`,
      carrecs.length > 0 && `Càrrecs: ${carrecs.join("; ")}`,
      d.biografia,
    ])
  );
}

export interface GrupFont {
  id: string;
  legislatura: string;
  codi: string;
  nom: string;
  sigles: string | null;
  tipus: string;
  govern: boolean;
  nDiputats: number | null;
  url: string | null;
  diputats: string[];
}

export function chunksGrup(g: GrupFont): ChunkNou[] {
  return trossos(
    base(`grup:${g.id}`, "GRUP", "COMPOSICIO", g.nom, { legislatura: g.legislatura, grupCodi: g.codi, ruta: "/composicio", url: g.url, meta: { grupNom: g.sigles ?? g.nom } }),
    linies([`${g.nom}${g.sigles ? ` (${g.sigles})` : ""}`, g.govern && "Dona suport al Govern", g.nDiputats ? `${g.nDiputats} diputats` : null, g.diputats.length > 0 && `Diputats: ${g.diputats.join(", ")}`])
  );
}

export interface OrganFont {
  id: string;
  legislatura: string;
  codi: string;
  nom: string;
  sigla: string | null;
  tipus: string;
  ambits: string | null;
  url: string | null;
  membres: Array<{ nom: string; grupNom: string | null; carrecText: string | null; carrec: string; actiu: boolean }>;
}

export function chunksOrgan(o: OrganFont): ChunkNou[] {
  const { area, organ } = areaSessio(o.codi, o.tipus);
  return trossos(
    base(`organ:${o.id}`, "ORGAN", area, o.nom, {
      legislatura: o.legislatura, organ, ruta: area === "PLENS" ? "/plens" : `/comissions/${o.codi}`, url: o.url, meta: { organNom: o.nom },
    }),
    linies([
      `${o.nom}${o.sigla ? ` (${o.sigla})` : ""}`,
      o.ambits && `Àmbits: ${o.ambits}`,
      o.membres.length > 0 &&
        `Membres: ${o.membres.filter((m) => m.actiu).map((m) => `${m.nom}${m.grupNom ? ` (${m.grupNom})` : ""}${m.carrec !== "MEMBRE" ? ` — ${m.carrecText ?? m.carrec}` : ""}`).join("; ")}`,
    ])
  );
}

// ─── Anàlisi IA de les sessions (acceptada) i compromisos del Govern ─────────

export interface AnalisiFont {
  sessio: { id: string; legislatura: string; organCodi: string; organNom: string; organTipus: string | null; numSessio: string | null; data: Date };
  propostaId: string;
  analisi: {
    titular?: string;
    resum: string;
    punts: Array<{ titol: string; resum?: string; decisio?: string; resultat?: string; numTrams: string[] }>;
    intervencionsClau: Array<{ personaId?: string; nom?: string; grupCodi?: string; tema?: string; resum: string; cita?: string; t?: number; font?: string }>;
    temes: Array<{ titol: string; resum?: string }>;
    atacs: Array<{ tipus: string; deNom?: string; deGrupCodi?: string; descripcio: string; cita?: string; t?: number; font?: string }>;
    oportunitats: Array<{ titol: string; tipus: string; descripcio: string }>;
  };
  compromisos: Array<{ id: string; numero: number; text: string; autorNom: string | null; carrec: string | null; estat: string; inici: number | null; fontId: string | null; cita: string | null }>;
}

/** Fragments de l'anàlisi IA acceptada d'una sessió: resum, punts, intervencions clau, atacs, oportunitats i compromisos. */
export function chunksAnalisi(a: AnalisiFont): ChunkNou[] {
  const s = a.sessio;
  const { area, organ } = areaSessio(s.organCodi, s.organTipus);
  const nomSessio = `${s.organNom}${s.numSessio ? ` · sessió ${s.numSessio}` : ""} (${s.data.toISOString().slice(0, 10)})`;
  const moment = (t?: number | null, font?: string | null) => rutaSessio(s, typeof t === "number" ? `?t=${Math.floor(t)}${font ? `&v=${encodeURIComponent(font)}` : ""}` : "");
  const comu: Partial<ChunkNou> = { legislatura: s.legislatura, data: s.data, organ, ruta: rutaSessio(s) };
  const meta = (subtipus: string, extra: Record<string, unknown> = {}) => ({ sessioId: s.id, propostaId: a.propostaId, organNom: s.organNom, subtipus, ...extra });
  const x = a.analisi;
  const out: ChunkNou[] = [
    ...trossos(
      base(`analisi:${s.id}`, "ANALISI", area, `Anàlisi IA · ${nomSessio}`, { ...comu, meta: meta("RESUM") }),
      linies([x.titular, x.resum, x.temes.length > 0 && `Temes: ${x.temes.map((t) => t.titol).join("; ")}`])
    ),
  ];
  for (const p of x.punts) {
    out.push(
      ...trossos(
        base(`analisi:${s.id}`, "ANALISI", area, `${net(p.titol)} · anàlisi IA`, { ...comu, numTram: p.numTrams[0] ?? null, meta: meta("PUNT") }),
        linies([p.titol, p.resum, p.decisio && `Decisió: ${p.decisio}`, p.resultat && `Resultat: ${p.resultat}`]),
        out.length
      )
    );
  }
  for (const i of x.intervencionsClau) {
    const codi = i.personaId && !i.personaId.startsWith("nom:") ? i.personaId : null;
    out.push(
      ...trossos(
        base(`analisi:${s.id}`, "ANALISI", area, `${i.nom ?? "Intervenció clau"} · ${nomSessio}`, {
          ...comu, diputatCodi: codi, grupCodi: i.grupCodi ?? null, ruta: moment(i.t, i.font), meta: meta("INTERVENCIO", { segons: typeof i.t === "number" ? Math.floor(i.t) : null }),
        }),
        linies([`${i.nom ?? ""}${i.tema ? ` — ${i.tema}` : ""}`, i.resum, i.cita && `«${i.cita}»`]),
        out.length
      )
    );
  }
  for (const k of x.atacs) {
    out.push(
      ...trossos(
        base(`analisi:${s.id}`, "ANALISI", area, `${k.tipus === "ELOGI" ? "Elogi" : "Atac / al·lusió"} al grup propi · ${nomSessio}`, {
          ...comu, grupCodi: k.deGrupCodi ?? null, ruta: moment(k.t, k.font), meta: meta("ATAC", { segons: typeof k.t === "number" ? Math.floor(k.t) : null }),
        }),
        linies([k.deNom, k.descripcio, k.cita && `«${k.cita}»`]),
        out.length
      )
    );
  }
  if (x.oportunitats.length) {
    out.push(
      ...trossos(
        base(`analisi:${s.id}`, "ANALISI", area, `Oportunitats · ${nomSessio}`, { ...comu, meta: meta("OPORTUNITATS") }),
        x.oportunitats.map((o) => `- [${o.tipus}] ${o.titol}: ${o.descripcio}`).join("\n"),
        out.length
      )
    );
  }
  for (const c of a.compromisos) {
    out.push(
      ...trossos(
        base(`analisi:${s.id}`, "ANALISI", area, `Compromís #${String(c.numero).padStart(3, "0")} · ${nomSessio}`, {
          ...comu, ruta: moment(c.inici, c.fontId), meta: meta("COMPROMIS", { compromisId: c.id, estat: c.estat, segons: typeof c.inici === "number" ? Math.floor(c.inici) : null }),
        }),
        linies([c.text, [c.autorNom, c.carrec].filter(Boolean).join(", "), `Estat: ${c.estat}`, c.cita && `«${c.cita}»`]),
        out.length
      )
    );
  }
  return out;
}
