/**
 * Dossier d'una sessió per a l'anàlisi IA (part pura). Es construeix a partir
 * de les dades del visor (lib/parlament-ple-visor-server.ts, que ja prioritza
 * la transcripció pròpia) i de les dades de la sessió (acords, iniciatives,
 * composició, compromisos anteriors). Servidor: lib/parlament-plens-dossier-server.ts.
 *
 * Prioritat de la font del text:
 *   1. Transcripció pròpia revisada amb Qwen (WHISPERX_QWEN)
 *   2. Transcripció pròpia crua (WHISPERX)
 *   3. Només si no n'hi ha cap de pròpia: la del Parlament («aparcada»:
 *      intervencions del Canal + DSPC / transcripció en brut), i es marca.
 */

import type { PleVisorDTO, VisorSegment } from "./parlament-ple-visor-contracte";
import { formatSegons, type ContextNormalitzacio, type MetriquesSessio, type RefsConegudes } from "./parlament-plens-ia";

export type FontDossier = "WHISPERX_QWEN" | "WHISPERX" | "OFICIAL" | "CAP";

export interface DossierPersona {
  /** Codi del diputat o «nom:<clau>» */
  id: string;
  nom: string;
  grupCodi: string | null;
  rol: "DIPUTAT" | "GOVERN" | "PRESIDENCIA" | "ALTRE";
  carrec: string | null;
  propi: boolean;
}

export interface DossierIntervencio {
  /** «S12» */
  id: string;
  font: string;
  t: number;
  fi: number;
  personaId: string | null;
  nom: string;
  grupCodi: string | null;
  rol: DossierPersona["rol"];
  /** Punt de l'ordre del dia («P3») */
  punt: string | null;
  text: string;
}

export interface DossierPunt {
  id: string;
  ordre: number | null;
  titol: string;
  numTrams: string[];
  tramit: string | null;
  proponents: string | null;
  resultat: string | null;
  vots: { favor: number | null; contra: number | null; abstencio: number | null } | null;
  votsGrups: Record<string, string[]> | null;
  inici: { t: number; font: string } | null;
}

export interface Dossier {
  versio: 1;
  sessio: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: string; dia: string; tipus: "PLE" | "COMISSIO" };
  font: { principal: FontDossier; avis: string | null };
  grupPropi: { codi: string; nom: string } | null;
  grups: Array<{ codi: string; nom: string; sigles: string | null; propi: boolean; govern: boolean }>;
  persones: DossierPersona[];
  fonts: Array<{ id: string; titol: string; dia: string; duradaSeg: number | null }>;
  punts: DossierPunt[];
  acords: Array<{ ordre: number; titol: string; numTram: string | null; resultat: string | null; text: string; votsGrups: Record<string, string[]> | null }>;
  iniciatives: Array<{ numTram: string; titol: string; tipus: string | null; proponents: string | null; estat: string | null; propia: boolean }>;
  compromisosPrevis: Array<{ id: string; numero: number; text: string; autor: string | null; estat: string; dataPrevista: string | null; data: string | null }>;
  intervencions: DossierIntervencio[];
  metriques: MetriquesSessio;
}

export interface ExtresDossier {
  grups: Array<{ codi: string; nom: string; sigles: string | null; propi: boolean; govern: boolean }>;
  acords: Array<{ ordre: number; titol: string; numTram: string | null; text: string; resultat: string | null; votsGrups: unknown }>;
  iniciatives: Array<{ numTram: string; titol: string; tipologiaNom: string | null; proponents: string | null; estat: string | null; propia?: boolean }>;
  compromisosPrevis: Dossier["compromisosPrevis"];
}

/** Font que fan servir els segments (la pròpia sempre que n'hi hagi). */
export function triaFontDossier(segments: Array<Pick<VisorSegment, "font" | "text">>): FontDossier {
  const ia = segments.filter((s) => s.font === "WHISPERX" || s.font === "WHISPERX_QWEN");
  if (ia.length) return ia.some((s) => s.font === "WHISPERX_QWEN") ? "WHISPERX_QWEN" : "WHISPERX";
  if (segments.some((s) => s.text)) return "OFICIAL";
  return "CAP";
}

function votsGrupsDe(v: unknown): Record<string, string[]> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, string[]> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (Array.isArray(x)) out[k] = x.filter((y): y is string => typeof y === "string");
  return Object.keys(out).length ? out : null;
}

/** Construeix el dossier a partir del visor (font per defecte: la pròpia) i les dades extres. */
export function construeixDossier(v: PleVisorDTO, extres: ExtresDossier): Dossier {
  const font = triaFontDossier(v.segments);
  const propis = font === "WHISPERX" || font === "WHISPERX_QWEN";
  // Segments: si n'hi ha de propis, només els propis (la transcripció oficial queda aparcada)
  const segs = v.segments
    .filter((s) => (propis ? s.font === "WHISPERX" || s.font === "WHISPERX_QWEN" : true))
    .filter((s) => !!s.text?.trim())
    .slice()
    .sort((a, b) => (a.fontId === b.fontId ? a.iniciSeg - b.iniciSeg : v.fonts.findIndex((f) => f.id === a.fontId) - v.fonts.findIndex((f) => f.id === b.fontId)));
  const fontsAmbIa = new Set(v.segments.filter((s) => s.font === "WHISPERX" || s.font === "WHISPERX_QWEN").map((s) => s.fontId));
  const fontsSenseIa = v.fonts.filter((f) => !fontsAmbIa.has(f.id) && v.segments.some((s) => s.fontId === f.id));
  let avis: string | null = null;
  if (font === "OFICIAL") avis = "No hi ha transcripció pròpia (WhisperX) d'aquesta sessió: s'ha fet servir la del Parlament («aparcada»: intervencions del Canal + DSPC o transcripció en brut). Pot ser incompleta i els temps poden ser aproximats.";
  else if (font === "CAP") avis = "La sessió no té cap transcripció amb text.";
  else if (fontsSenseIa.length) avis = `${fontsSenseIa.length === 1 ? "Un vídeo" : `${fontsSenseIa.length} vídeos`} de la sessió encara no té transcripció pròpia: no s'inclou a l'anàlisi.`;

  const grupPropi = extres.grups.find((g) => g.propi) ?? null;

  // Persones
  const persones = new Map<string, DossierPersona>();
  const personaDe = new Map<string, DossierPersona | null>();
  for (const o of v.oradors) {
    const ident = !!o.diputatCodi || o.rol === "GOVERN" || o.rol === "PRESIDENCIA" || !o.clau.startsWith("ia:");
    if (!ident) {
      personaDe.set(o.clau, null);
      continue;
    }
    const pid = o.diputatCodi ?? `nom:${o.clau}`;
    const p: DossierPersona = { id: pid, nom: o.nom, grupCodi: o.grup?.codi ?? null, rol: o.rol, carrec: o.carrec, propi: o.propi || !!o.grup?.propi };
    persones.set(pid, p);
    personaDe.set(o.clau, p);
  }
  const nomOrador = new Map(v.oradors.map((o) => [o.clau, o.nom]));

  // Punts
  const punts: DossierPunt[] = v.punts.map((p, i) => ({
    id: `P${i + 1}`,
    ordre: p.ordre,
    titol: p.titol,
    numTrams: p.numTrams,
    tramit: p.tramit,
    proponents: p.proponents,
    resultat: p.resultat,
    vots: p.vots,
    votsGrups: null,
    inici: p.fontId && p.iniciSeg !== null ? { t: Math.floor(p.iniciSeg), font: p.fontId } : null,
  }));
  const acords = extres.acords.map((a) => ({ ordre: a.ordre, titol: a.titol, numTram: a.numTram, resultat: a.resultat, text: a.text.slice(0, 1500), votsGrups: votsGrupsDe(a.votsGrups) }));
  for (const p of punts) {
    const a = acords.find((x) => x.numTram && p.numTrams.includes(x.numTram));
    if (a?.votsGrups) p.votsGrups = a.votsGrups;
  }
  const puntPerIndex = new Map(v.punts.map((p, i) => [p.index, `P${i + 1}`]));

  const intervencions: DossierIntervencio[] = segs.map((s, i) => {
    const p = personaDe.get(s.orador) ?? null;
    return {
      id: `S${i + 1}`,
      font: s.fontId,
      t: Math.floor(s.iniciSeg),
      fi: Math.ceil(s.fiSeg),
      personaId: p?.id ?? null,
      nom: p?.nom ?? nomOrador.get(s.orador) ?? "Parlant sense identificar",
      grupCodi: p?.grupCodi ?? null,
      rol: p?.rol ?? "ALTRE",
      punt: s.punt !== null ? puntPerIndex.get(s.punt) ?? null : null,
      text: (s.text ?? "").replace(/\s+\n/g, "\n").trim(),
    };
  });

  return {
    versio: 1,
    sessio: {
      id: v.sessio.id, organCodi: v.sessio.organCodi, organNom: v.sessio.organNom, numSessio: v.sessio.numSessio, data: v.sessio.data, dia: v.sessio.dia,
      tipus: v.sessio.organCodi === "46" ? "PLE" : "COMISSIO",
    },
    font: { principal: font, avis },
    grupPropi: grupPropi ? { codi: grupPropi.codi, nom: grupPropi.nom } : null,
    grups: extres.grups,
    persones: Array.from(persones.values()),
    fonts: v.fonts.filter((f) => intervencions.some((x) => x.font === f.id) || !intervencions.length).map((f) => ({ id: f.id, titol: f.titol, dia: f.dia, duradaSeg: f.duradaSeg })),
    punts,
    acords,
    iniciatives: extres.iniciatives.map((i) => ({ numTram: i.numTram, titol: i.titol, tipus: i.tipologiaNom, proponents: i.proponents, estat: i.estat, propia: !!i.propia })),
    compromisosPrevis: extres.compromisosPrevis,
    intervencions,
    metriques: calculaMetriques(intervencions, extres.grups),
  };
}

/** Temps de paraula per grup, persona, Govern i presidència (segons). */
export function calculaMetriques(ints: DossierIntervencio[], grups: Array<{ codi: string; nom: string; sigles: string | null }>): MetriquesSessio {
  const perGrup = new Map<string, { segons: number; intervencions: number }>();
  const perPersona = new Map<string, { nom: string; grupCodi: string | null; rol: string; segons: number; intervencions: number }>();
  let total = 0;
  let govern = 0;
  let presidencia = 0;
  for (const x of ints) {
    const d = Math.max(0, x.fi - x.t);
    total += d;
    if (x.rol === "GOVERN") govern += d;
    if (x.rol === "PRESIDENCIA") presidencia += d;
    if (x.grupCodi && x.rol !== "PRESIDENCIA") {
      const g = perGrup.get(x.grupCodi) ?? { segons: 0, intervencions: 0 };
      g.segons += d;
      g.intervencions++;
      perGrup.set(x.grupCodi, g);
    }
    if (x.personaId) {
      const p = perPersona.get(x.personaId) ?? { nom: x.nom, grupCodi: x.grupCodi, rol: x.rol, segons: 0, intervencions: 0 };
      p.segons += d;
      p.intervencions++;
      perPersona.set(x.personaId, p);
    }
  }
  const nomGrup = new Map(grups.map((g) => [g.codi, g.sigles ?? g.nom]));
  return {
    total: Math.round(total),
    govern: Math.round(govern),
    presidencia: Math.round(presidencia),
    perGrup: Array.from(perGrup.entries())
      .map(([grupCodi, g]) => ({ grupCodi, nom: nomGrup.get(grupCodi) ?? grupCodi, segons: Math.round(g.segons), intervencions: g.intervencions }))
      .sort((a, b) => b.segons - a.segons),
    perPersona: Array.from(perPersona.entries())
      .map(([personaId, p]) => ({ personaId, ...p, segons: Math.round(p.segons) }))
      .sort((a, b) => b.segons - a.segons),
  };
}

/** Context per al normalitzador (S12 → t + font). */
export function contextDossier(d: Dossier): ContextNormalitzacio {
  return {
    segments: new Map(d.intervencions.map((x) => [x.id, { t: x.t, font: x.font }])),
    fontPerDefecte: d.fonts.length === 1 ? d.fonts[0].id : null,
  };
}

/** Referències conegudes del dossier (per avisar de les inventades). */
export function refsDossier(d: Dossier, extra: { compromisos?: string[]; sessions?: string[] } = {}): RefsConegudes {
  return {
    grups: new Set(d.grups.map((g) => g.codi)),
    persones: new Set(d.persones.map((p) => p.id)),
    punts: new Set(d.punts.map((p) => p.id)),
    segments: new Set(d.intervencions.map((x) => x.id)),
    fonts: new Set(d.fonts.map((f) => f.id)),
    sessions: new Set([d.sessio.id, ...(extra.sessions ?? [])]),
    compromisos: new Set([...d.compromisosPrevis.map((c) => c.id), ...(extra.compromisos ?? [])]),
  };
}

// ─── Text per al model ────────────────────────────────────────────────────────

const ROL_TXT: Record<DossierPersona["rol"], string> = { DIPUTAT: "diputat/da", GOVERN: "Govern", PRESIDENCIA: "presidència", ALTRE: "altre" };

/** Capçalera del dossier (sense la transcripció). */
export function capcaleraDossier(d: Dossier): string {
  const s = d.sessio;
  const l: string[] = [];
  l.push(`SESSIÓ: ${s.organNom}${s.numSessio ? ` — sessió núm. ${s.numSessio}` : ""} — ${s.dia} (id ${s.id})`);
  l.push(`FONT DE LA TRANSCRIPCIÓ: ${d.font.principal}${d.font.avis ? ` — AVÍS: ${d.font.avis}` : ""}`);
  l.push(`GRUP PROPI («el nostre grup»): ${d.grupPropi ? `${d.grupPropi.nom} [${d.grupPropi.codi}]` : "no definit"}`);
  l.push("", "GRUPS PARLAMENTARIS (grupCodi | sigles | nom):");
  for (const g of d.grups) l.push(`- ${g.codi} | ${g.sigles ?? ""} | ${g.nom}${g.govern ? " (dona suport al Govern)" : ""}${g.propi ? " (GRUP PROPI)" : ""}`);
  l.push("", "PERSONES QUE INTERVENEN (personaId | nom | grup | rol/càrrec):");
  for (const p of d.persones) l.push(`- ${p.id} | ${p.nom} | ${p.grupCodi ?? "-"} | ${ROL_TXT[p.rol]}${p.carrec ? ` · ${p.carrec}` : ""}${p.propi ? " ★" : ""}`);
  if (d.fonts.length > 1) {
    l.push("", "FONTS DE VÍDEO (cada intervenció indica la seva):");
    for (const f of d.fonts) l.push(`- ${f.id} | ${f.dia} | ${f.titol}`);
  }
  l.push("", "ORDRE DEL DIA (puntId):");
  for (const p of d.punts) {
    const vots = p.vots ? ` (a favor ${p.vots.favor ?? "?"}, en contra ${p.vots.contra ?? "?"}, abstencions ${p.vots.abstencio ?? "?"})` : "";
    const vg = p.votsGrups ? ` vots per grup: ${Object.entries(p.votsGrups).map(([k, gs]) => `${k}: ${gs.join(", ")}`).join("; ")}` : "";
    l.push(`- ${p.id}${p.ordre !== null ? ` [punt ${p.ordre}]` : ""} ${p.titol}${p.numTrams.length ? ` (${p.numTrams.join(", ")})` : ""}${p.tramit ? ` — ${p.tramit}` : ""}${p.proponents ? ` — proposa: ${p.proponents}` : ""}${p.resultat ? ` — RESULTAT PUBLICAT: ${p.resultat}${vots}${vg}` : ""}${p.inici ? ` — comença a ${formatSegons(p.inici.t)} (${p.inici.font})` : ""}`);
  }
  if (d.acords.length) {
    l.push("", "ACORDS PUBLICATS PEL PARLAMENT (font oficial dels resultats):");
    for (const a of d.acords) l.push(`- ${a.ordre}. ${a.titol}${a.numTram ? ` (${a.numTram})` : ""}: ${a.resultat ?? "?"}${a.votsGrups ? ` — ${Object.entries(a.votsGrups).map(([k, gs]) => `${k}: ${gs.join(", ")}`).join("; ")}` : ""}`);
  }
  if (d.iniciatives.length) {
    l.push("", "INICIATIVES DE L'ORDRE DEL DIA:");
    for (const i of d.iniciatives.slice(0, 80)) l.push(`- ${i.numTram} ${i.tipus ? `[${i.tipus}] ` : ""}${i.titol}${i.proponents ? ` — ${i.proponents}` : ""}${i.propia ? " (PRÒPIA)" : ""}`);
  }
  if (d.compromisosPrevis.length) {
    l.push("", "COMPROMISOS ANTERIORS DEL GOVERN ENCARA PENDENTS (compromisId):");
    for (const c of d.compromisosPrevis.slice(0, 60)) l.push(`- ${c.id} #${String(c.numero).padStart(3, "0")} ${c.text}${c.autor ? ` — ${c.autor}` : ""}${c.dataPrevista ? ` — termini ${c.dataPrevista}` : ""}`);
  }
  const m = d.metriques;
  if (m.total > 0) {
    l.push("", `TEMPS DE PARAULA (calculat per Clio): total ${formatSegons(m.total)}; Govern ${formatSegons(m.govern)}; ${m.perGrup.map((g) => `${g.nom} ${formatSegons(g.segons)}`).join("; ")}`);
  }
  return l.join("\n");
}

function liniaIntervencio(d: Dossier, x: DossierIntervencio): string {
  const multi = d.fonts.length > 1;
  const g = x.grupCodi ? ` (${d.grups.find((y) => y.codi === x.grupCodi)?.sigles ?? x.grupCodi})` : x.rol === "GOVERN" ? " (Govern)" : "";
  return `${x.id} [${formatSegons(x.t)}${multi ? ` ${x.font}` : ""}]${x.punt ? ` ${x.punt}` : ""} ${x.nom}${g}${x.personaId ? ` {${x.personaId}}` : ""}: ${x.text}`;
}

/**
 * Parteix la transcripció en trossos que caben al pressupost de caràcters
 * (cada tros porta la capçalera sencera). Un tros si hi cap tot.
 */
export function partsDossier(d: Dossier, maxCaracters: number): string[] {
  const cap = capcaleraDossier(d);
  const pressupost = Math.max(4000, maxCaracters - cap.length - 200);
  const parts: string[][] = [[]];
  let mida = 0;
  for (const x of d.intervencions) {
    const l = liniaIntervencio(d, x);
    const linia = l.length > pressupost ? `${l.slice(0, pressupost - 1)}…` : l;
    if (mida + linia.length + 1 > pressupost && parts[parts.length - 1].length) {
      parts.push([]);
      mida = 0;
    }
    parts[parts.length - 1].push(linia);
    mida += linia.length + 1;
  }
  const n = parts.length;
  return parts.map((p, i) =>
    [cap, "", `TRANSCRIPCIÓ${n > 1 ? ` (PART ${i + 1} DE ${n})` : ""} — una línia per intervenció: S<n> [minut${d.fonts.length > 1 ? " font" : ""}] puntId Nom (grup) {personaId}: text`, ...p].join("\n")
  );
}

/** Dossier per a l'MCP: les intervencions paginades per caràcters. */
export function paginaDossier(d: Dossier, pagina: number, caractersPagina: number): { dossier: Omit<Dossier, "intervencions"> & { intervencions: DossierIntervencio[] }; pagina: number; pagines: number } {
  const pagines: DossierIntervencio[][] = [[]];
  let mida = 0;
  for (const x of d.intervencions) {
    const l = x.text.length + 120;
    if (mida + l > caractersPagina && pagines[pagines.length - 1].length) {
      pagines.push([]);
      mida = 0;
    }
    pagines[pagines.length - 1].push(x);
    mida += l;
  }
  const p = Math.min(Math.max(1, pagina), pagines.length);
  return { dossier: { ...d, intervencions: pagines[p - 1] }, pagina: p, pagines: pagines.length };
}

/**
 * Completa els noms (i el càrrec dels compromisos) a partir de `personaId`,
 * perquè l'anàlisi es llegeixi sense el dossier. Modifica i retorna `raw`.
 */
export function enriqueixAmbDossier<T>(raw: T, d: Pick<Dossier, "persones">): T {
  const perId = new Map(d.persones.map((p) => [p.id, p]));
  const visita = (v: unknown, llista: string) => {
    if (Array.isArray(v)) return v.forEach((x) => visita(x, llista));
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const p = typeof o.personaId === "string" ? perId.get(o.personaId) : undefined;
    if (p && typeof o.nom !== "string" && (llista === "compromisos" || llista === "intervencionsClau")) o.nom = p.nom;
    if (p && llista === "compromisos" && typeof o.carrec !== "string" && p.carrec) o.carrec = p.carrec;
    const de = typeof o.dePersonaId === "string" ? perId.get(o.dePersonaId) : undefined;
    if (de && typeof o.deNom !== "string") o.deNom = de.nom;
    for (const [k, x] of Object.entries(o)) if (x && typeof x === "object") visita(x, Array.isArray(x) ? k : llista);
  };
  visita(raw, "");
  return raw;
}
