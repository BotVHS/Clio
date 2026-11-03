/**
 * «Corregir i identificar parlants amb Qwen» — part pura (sense BD ni xarxa).
 *
 * La transcripció pròpia (WhisperX + diarització, lib/parlament-transcripcio-ia.ts)
 * es revisa amb el model de llenguatge propi (Qwen a RunPod, lib/runpod-llm.ts)
 * per trossos de la sessió amb solapament:
 *
 *   trossosRevisio → promptRevisio (context: composició, presidència, ordre del
 *   dia, oradors del Canal, atribució automàtica i el text oficial com a pista)
 *   → parseRespostaRevisio (JSON del model, tolerant) → fusionaRevisio (només els
 *   segments propis de cada tros; correccions validades contra l'original;
 *   vots per parlant ponderats amb la durada) → PropostaRevisio.
 *
 * La proposta es previsualitza (canvis abans/després amb diff per paraules) i,
 * en aplicar-la (aplicaProposta), en surt una versió nova (RevisioAplicada):
 * la transcripció crua de WhisperX no es modifica mai i les versions anteriors
 * queden a l'historial (com les correccions dels plens municipals,
 * lib/municipi-plens-correccions.ts).
 *
 * També hi ha la prioritat de fonts del visor i del cercador (fontPrincipalVideo,
 * entradaTranscripcio): la transcripció pròpia mana; l'oficial del Parlament
 * queda «aparcada» (només amb «Mostra la transcripció oficial»).
 *
 * Testejat a __tests__/parlament-transcripcio-revisio.test.ts.
 */

import { semblanca } from "./municipi-plens-correccions";
import {
  CLAU_PRESIDENCIA,
  CONFIANCA_MINIMA,
  resolNom,
  type AtribucioDesada,
  type ParlantAtribuit,
  type PersonaRef,
  type SegmentIa,
  type TranscripcioIa,
} from "./parlament-transcripcio-ia-core";

// ─── Estats ───────────────────────────────────────────────────────────────────

export const REVISIO_ESTATS = ["PENDENT", "EN_CURS", "PROPOSTA", "APLICADA", "ERROR", "CANCELLAT"] as const;
export type RevisioEstat = (typeof REVISIO_ESTATS)[number];

export const REVISIO_ESTAT_LABEL: Record<RevisioEstat, string> = {
  PENDENT: "Revisió a la cua",
  EN_CURS: "Revisant amb Qwen",
  PROPOSTA: "Proposta per revisar",
  APLICADA: "Revisada amb Qwen",
  ERROR: "Error de la revisió",
  CANCELLAT: "Revisió cancel·lada",
};

export function esRevisioActiva(e: string | null | undefined): boolean {
  return e === "PENDENT" || e === "EN_CURS";
}

// ─── Configuració ─────────────────────────────────────────────────────────────

export interface ConfigRevisio {
  /** Caràcters de transcripció per tros (PARLAMENT_REVISIO_MAX_CARACTERS, 12000) */
  maxCaracters: number;
  /** Segments de context repetits del tros anterior (PARLAMENT_REVISIO_SOLAPAMENT, 4) */
  solapament: number;
  /** Tokens màxims de resposta per tros (PARLAMENT_REVISIO_MAX_TOKENS, 6000) */
  maxTokens: number;
  /** Revisions en paral·lel (PARLAMENT_REVISIO_CONCURRENCIA, 1) */
  concurrencia: number;
  /**
   * Endpoint de Qwen: RUNPOD (RUNPOD_DECRETS_ENDPOINT_ID), RUNPOD_QUALITAT (RUNPOD_PERFILS_ENDPOINT_ID)
   * o LOCAL (servidor local de GPU) — PARLAMENT_REVISIO_ENDPOINT; Admin → Sistema el pot canviar
   */
  endpoint: EndpointRevisio;
  /** Espera màxima per tros, minuts (PARLAMENT_REVISIO_TIMEOUT_MIN, 20) */
  timeoutMin: number;
}

function intEnv(v: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

export const ENDPOINTS_REVISIO = ["RUNPOD", "RUNPOD_QUALITAT", "LOCAL"] as const;
export type EndpointRevisio = (typeof ENDPOINTS_REVISIO)[number];
export const esEndpointRevisio = (v: unknown): v is EndpointRevisio => typeof v === "string" && (ENDPOINTS_REVISIO as readonly string[]).includes(v);

export function configRevisio(env: Record<string, string | undefined> = process.env): ConfigRevisio {
  return {
    maxCaracters: intEnv(env.PARLAMENT_REVISIO_MAX_CARACTERS, 12_000, 2_000, 200_000),
    solapament: intEnv(env.PARLAMENT_REVISIO_SOLAPAMENT, 4, 0, 50),
    maxTokens: intEnv(env.PARLAMENT_REVISIO_MAX_TOKENS, 6_000, 512, 32_000),
    concurrencia: intEnv(env.PARLAMENT_REVISIO_CONCURRENCIA, 1, 1, 4),
    endpoint: esEndpointRevisio((env.PARLAMENT_REVISIO_ENDPOINT ?? "").trim().toUpperCase()) ? ((env.PARLAMENT_REVISIO_ENDPOINT ?? "").trim().toUpperCase() as EndpointRevisio) : "RUNPOD",
    timeoutMin: intEnv(env.PARLAMENT_REVISIO_TIMEOUT_MIN, 20, 2, 120),
  };
}

// ─── Trossos amb solapament ───────────────────────────────────────────────────

export interface TrosRevisio {
  index: number;
  /** Primer segment del tros (inclou el context de solapament) */
  desde: number;
  /** Primer segment propi: només aquests es poden corregir des d'aquest tros */
  propiDesde: number;
  /** Final exclusiu */
  fins: number;
}

/** Cost aproximat d'un segment dins del prompt (text + capçalera de la línia). */
const costSegment = (s: { text: string }) => s.text.length + 48;

/**
 * Talla la sessió en trossos de ~maxCaracters. Cada tros (excepte el primer)
 * comença amb `solapament` segments del tros anterior com a context; els
 * segments propis no se solapen mai, de manera que cada segment el corregeix
 * un sol tros.
 */
export function trossosRevisio(segments: Array<{ text: string }>, maxCaracters = 12_000, solapament = 4): TrosRevisio[] {
  const out: TrosRevisio[] = [];
  let i = 0;
  while (i < segments.length) {
    const desde = Math.max(0, i - solapament);
    let mida = 0;
    for (let k = desde; k < i; k++) mida += costSegment(segments[k]);
    let j = i;
    while (j < segments.length && (j === i || mida + costSegment(segments[j]) <= maxCaracters)) {
      mida += costSegment(segments[j]);
      j++;
    }
    out.push({ index: out.length, desde, propiDesde: i, fins: j });
    i = j;
  }
  return out;
}

// ─── Prompt ───────────────────────────────────────────────────────────────────

export interface PersonaContext {
  codi: string;
  nom: string;
  grup?: string | null;
  carrec?: string | null;
}

export interface ContextRevisio {
  /** «Ple del Parlament», «Comissió d'Educació»... */
  organ: string;
  /** AAAA-MM-DD */
  data: string;
  presidencia: PersonaRef | null;
  /** Composició: diputats, Govern i membres de l'òrgan */
  persones: PersonaContext[];
  /** Títols dels punts de l'ordre del dia */
  ordreDia: string[];
  /** Atribució automàtica actual (per parlant) */
  atribucio: AtribucioDesada | null;
  /** Text oficial (DSPC/transcripció) per id de torn: només com a pista */
  tornsOficials?: Map<string, { orador: string; text: string }>;
}

function hhmmss(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}

export const SYSTEM_REVISIO = [
  "Ets un corrector expert de transcripcions automàtiques (WhisperX) de sessions del Parlament de Catalunya.",
  "Rebràs un tros de la transcripció, segment a segment (#número [hora] ETIQUETA_DE_VEU: text), amb el context de la sessió.",
  "Tasques:",
  "1) Corregeix NOMÉS errors de reconeixement: noms i cognoms de diputats, consellers i càrrecs (fes servir la llista de la composició), noms de grups i partits, topònims, termes parlamentaris («moció», «interpel·lació», «proposició no de llei», «Mesa», «DSPC»...), sigles i paraules mal sentides. No resumeixis, no reformulis, no tradueixis (hi ha intervencions en català i en castellà: respecta la llengua de cada una) i no afegeixis ni treguis contingut.",
  "2) Identifica qui parla a cada etiqueta de veu (SPEAKER_NN) amb el context: qui dona la paraula («té la paraula la diputada...»), qui respon, la presidència que ordena el debat, l'ordre del dia, els oradors del Canal Parlament i el text oficial (que pot ser incomplet o dolent: només és una pista).",
  "3) Si un segment concret és d'una persona diferent de la resta de la seva etiqueta de veu, indica-ho a segmentsParlant.",
  "Respon NOMÉS amb un objecte JSON (sense cap text fora) amb aquest format:",
  '{"segments":[{"i":12,"text":"text corregit sencer del segment"}],"parlants":[{"speaker":"SPEAKER_03","codi":"1234","nom":"Nom Cognom","confianca":0.9,"motiu":"breu"}],"segmentsParlant":[{"i":15,"codi":"1234","nom":"Nom Cognom"}]}',
  "Regles: a «segments» posa-hi només els segments que canvien (amb el text sencer corregit). «codi» ha de ser un dels codis de la composició (o null si la persona no hi és, p. ex. un compareixent: llavors posa el nom). «confianca» entre 0 i 1. Si no saps qui és una veu, no la posis. No corregeixis els segments marcats com a context.",
].join("\n");

/** Prompt d'usuari d'un tros. */
export function promptRevisio(ctx: ContextRevisio, segments: SegmentIa[], tros: TrosRevisio): string {
  const atr = ctx.atribucio;
  const linies: string[] = [];
  linies.push(`SESSIÓ: ${ctx.organ} · ${ctx.data}`);
  if (ctx.presidencia) linies.push(`PRESIDÈNCIA: ${ctx.presidencia.nomComplet} (codi ${ctx.presidencia.codi})`);
  if (ctx.ordreDia.length) linies.push(`ORDRE DEL DIA:\n${ctx.ordreDia.slice(0, 40).map((t, i) => `${i + 1}. ${t.slice(0, 200)}`).join("\n")}`);
  if (ctx.persones.length) {
    linies.push(
      `COMPOSICIÓ (codi | nom | grup | càrrec):\n${ctx.persones
        .slice(0, 400)
        .map((p) => `${p.codi} | ${p.nom}${p.grup ? ` | ${p.grup}` : " |"}${p.carrec ? ` | ${p.carrec}` : ""}`)
        .join("\n")}`
    );
  }
  // Atribució automàtica de les veus que surten al tros
  const veus = Array.from(new Set(segments.slice(tros.desde, tros.fins).map((s) => s.speaker).filter((x): x is string => !!x))).sort();
  if (veus.length) {
    linies.push(
      `VEUS (atribució automàtica actual):\n${veus
        .map((v) => {
          const p = atr?.parlants[v];
          return `${v}: ${p?.nom ? `${p.nom} (${Math.round((p.confianca ?? 0) * 100)}%, ${p.metode ?? "?"})` : "sense identificar"}`;
        })
        .join("\n")}`
    );
  }
  // Text oficial alineat amb els segments del tros (pista)
  if (ctx.tornsOficials && atr?.tornsSegments?.length) {
    const ids: string[] = [];
    for (let i = tros.desde; i < tros.fins; i++) {
      const id = atr.tornsSegments[i];
      if (id && !ids.includes(id)) ids.push(id);
    }
    const pistes = ids
      .slice(0, 10)
      .map((id) => ctx.tornsOficials!.get(id))
      .filter((x): x is { orador: string; text: string } => !!x)
      .map((t) => `- ${t.orador}: ${t.text.replace(/\s+/g, " ").slice(0, 700)}`);
    if (pistes.length) linies.push(`TEXT OFICIAL APROXIMAT (pot tenir errors; només pista):\n${pistes.join("\n")}`);
  }
  linies.push("TRANSCRIPCIÓ:");
  for (let i = tros.desde; i < tros.fins; i++) {
    const s = segments[i];
    const ic = atr?.canalSegments?.[i];
    const canal = ic !== null && ic !== undefined ? atr?.canalPersones?.[ic]?.nom : null;
    const context = i < tros.propiDesde ? " (context, no el corregeixis)" : "";
    linies.push(`#${i} [${hhmmss(s.start)}] ${s.speaker ?? "?"}${canal ? ` [Canal: ${canal}]` : ""}${context}: ${s.text.trim()}`);
  }
  return linies.join("\n\n");
}

// ─── Resposta del model ───────────────────────────────────────────────────────

export interface RespostaTros {
  segments: Array<{ i: number; text: string }>;
  parlants: Array<{ speaker: string; codi: string | null; nom: string | null; confianca: number; motiu: string | null }>;
  segmentsParlant: Array<{ i: number; codi: string | null; nom: string | null }>;
}

/** Extreu l'objecte JSON de la resposta (amb o sense ```json, text abans o després). null si no n'hi ha. */
export function extreuJson(text: string): unknown {
  const net = (text ?? "").replace(/```(?:json)?/gi, "").trim();
  const a = net.indexOf("{");
  const b = net.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(net.slice(a, b + 1));
  } catch {
    return null;
  }
}

const str = (v: unknown, max = 300): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : null);

/** Normalitza la resposta d'un tros (camps desconeguts o mal formats es descarten). */
export function parseRespostaRevisio(text: string): RespostaTros | null {
  const o = extreuJson(text);
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const arr = (k: string) => (Array.isArray(r[k]) ? (r[k] as unknown[]) : []);
  const out: RespostaTros = { segments: [], parlants: [], segmentsParlant: [] };
  for (const x of arr("segments")) {
    if (!x || typeof x !== "object") continue;
    const e = x as Record<string, unknown>;
    const i = Number(e.i ?? e.segment);
    const t = typeof e.text === "string" ? e.text.replace(/\s+/g, " ").trim() : "";
    if (Number.isInteger(i) && i >= 0 && t) out.segments.push({ i, text: t.slice(0, 6000) });
  }
  for (const x of arr("parlants")) {
    if (!x || typeof x !== "object") continue;
    const e = x as Record<string, unknown>;
    const speaker = str(e.speaker, 40);
    if (!speaker || !/^[A-Za-z0-9_ -]{1,40}$/.test(speaker)) continue;
    const c = Number(e.confianca);
    out.parlants.push({ speaker, codi: str(e.codi, 20), nom: str(e.nom, 200), confianca: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0.5, motiu: str(e.motiu, 300) });
  }
  for (const x of arr("segmentsParlant")) {
    if (!x || typeof x !== "object") continue;
    const e = x as Record<string, unknown>;
    const i = Number(e.i ?? e.segment);
    if (!Number.isInteger(i) || i < 0) continue;
    out.segmentsParlant.push({ i, codi: str(e.codi, 20), nom: str(e.nom, 200) });
  }
  return out;
}

// ─── Validació i fusió ────────────────────────────────────────────────────────

/**
 * Una correcció de text és acceptable si no és buida, canvia alguna cosa i
 * conserva el contingut (la majoria de paraules de l'original hi són i la
 * mida és semblant): el model no pot resumir ni inventar.
 */
export function correccioTextValida(original: string, nou: string): boolean {
  const a = original.trim();
  const b = nou.trim();
  if (!b || a === b) return false;
  const r = b.length / Math.max(1, a.length);
  if (r < 0.6 || r > 1.6) return false;
  // Paraules curtes: n'hi ha prou que no sigui un text completament diferent
  if (a.split(/\s+/).length <= 3) return semblanca(b, a) >= 0.34 || semblanca(a, b) >= 0.34;
  return semblanca(a, b) >= 0.55;
}

/** Persona validada contra la composició: codi conegut, o nom que s'hi resol; si no, el nom tal qual. */
export function validaPersona(codi: string | null, nom: string | null, persones: PersonaRef[], presidencia: PersonaRef | null): { codi: string | null; nom: string | null; presidencia?: boolean } | null {
  const perCodi = codi ? persones.find((p) => p.codi === codi) ?? (presidencia?.codi === codi ? presidencia : null) : null;
  if (perCodi) return { codi: perCodi.codi, nom: perCodi.nomComplet, ...(presidencia && perCodi.codi === presidencia.codi ? { presidencia: true } : {}) };
  if (nom) {
    if (/^(el |la )?(president|presidenta|presidència)$/i.test(nom.trim()) && presidencia) return { codi: presidencia.codi, nom: presidencia.nomComplet, presidencia: true };
    const p = resolNom(nom, persones);
    if (p) return { codi: p.codi, nom: p.nomComplet, ...(presidencia && p.codi === presidencia.codi ? { presidencia: true } : {}) };
    return { codi: null, nom: nom.trim().slice(0, 200) };
  }
  return null;
}

export interface ParlantProposat {
  codi: string | null;
  nom: string | null;
  confianca: number;
  motiu: string | null;
  presidencia?: boolean;
  /** Atribució automàtica d'abans (nom), per a la previsualització */
  abans: string | null;
}

export interface PropostaRevisio {
  versio: 1;
  model: string;
  creadaAt: string;
  trossos: number;
  trossosFallits: number;
  /** Correccions de text per segment (índex de la transcripció crua) */
  canvis: Array<{ i: number; abans: string; despres: string }>;
  /** Etiqueta de veu → persona */
  parlants: Record<string, ParlantProposat>;
  /** Atribucions per segment (índex → persona) */
  segmentsParlant: Record<string, { codi: string | null; nom: string | null; presidencia?: boolean }>;
  /** Respostes descartades (text massa diferent, segment fora del tros, persona desconeguda...) */
  rebutjades: number;
  avisos: string[];
}

/**
 * Fusiona les respostes dels trossos (null = tros fallit): cada segment només
 * es pot corregir des del seu tros propi; les identificacions de veu voten
 * (confiança × segons de la veu dins del tros) i guanya la persona amb més vots.
 */
export function fusionaRevisio(
  segments: SegmentIa[],
  trossos: TrosRevisio[],
  respostes: Array<RespostaTros | null>,
  ctx: { persones: PersonaRef[]; presidencia: PersonaRef | null; atribucio: AtribucioDesada | null; model: string; ara?: Date }
): PropostaRevisio {
  const canvis = new Map<number, { i: number; abans: string; despres: string }>();
  const segParlant: PropostaRevisio["segmentsParlant"] = {};
  const vots = new Map<string, Map<string, { pes: number; conf: number; n: number; persona: { codi: string | null; nom: string | null; presidencia?: boolean }; motiu: string | null }>>();
  let rebutjades = 0;
  let fallits = 0;
  trossos.forEach((t, k) => {
    const r = respostes[k];
    if (!r) {
      fallits++;
      return;
    }
    const propi = (i: number) => i >= t.propiDesde && i < t.fins && i < segments.length;
    for (const c of r.segments) {
      if (!propi(c.i)) {
        rebutjades++;
        continue;
      }
      const abans = segments[c.i].text.trim();
      if (c.text.trim() === abans) continue;
      if (!correccioTextValida(abans, c.text)) {
        rebutjades++;
        continue;
      }
      canvis.set(c.i, { i: c.i, abans, despres: c.text.trim() });
    }
    // Segons de cada veu dins dels segments propis del tros
    const segons = new Map<string, number>();
    for (let i = t.propiDesde; i < t.fins; i++) {
      const s = segments[i];
      if (s?.speaker) segons.set(s.speaker, (segons.get(s.speaker) ?? 0) + Math.max(0.5, s.end - s.start));
    }
    for (const p of r.parlants) {
      const pers = validaPersona(p.codi, p.nom, ctx.persones, ctx.presidencia);
      const seg = segons.get(p.speaker);
      if (!pers || seg === undefined) {
        rebutjades++;
        continue;
      }
      const clau = pers.presidencia ? CLAU_PRESIDENCIA : pers.codi ? `c:${pers.codi}` : `n:${pers.nom}`;
      let m = vots.get(p.speaker);
      if (!m) vots.set(p.speaker, (m = new Map()));
      const v = m.get(clau) ?? { pes: 0, conf: 0, n: 0, persona: pers, motiu: p.motiu };
      v.pes += p.confianca * Math.max(1, seg);
      v.conf += p.confianca;
      v.n++;
      m.set(clau, v);
    }
    for (const sp of r.segmentsParlant) {
      if (!propi(sp.i)) {
        rebutjades++;
        continue;
      }
      const pers = validaPersona(sp.codi, sp.nom, ctx.persones, ctx.presidencia);
      if (!pers) {
        rebutjades++;
        continue;
      }
      segParlant[String(sp.i)] = pers;
    }
  });

  const parlants: PropostaRevisio["parlants"] = {};
  vots.forEach((m, speaker) => {
    let millor: { pes: number; conf: number; n: number; persona: { codi: string | null; nom: string | null; presidencia?: boolean }; motiu: string | null } | null = null;
    let total = 0;
    m.forEach((v) => {
      total += v.pes;
      if (!millor || v.pes > millor.pes) millor = v;
    });
    const b = millor as { pes: number; conf: number; n: number; persona: { codi: string | null; nom: string | null; presidencia?: boolean }; motiu: string | null } | null;
    if (!b || total <= 0) return;
    const confianca = Math.round((b.pes / total) * (b.conf / b.n) * 100) / 100;
    if (confianca < 0.4) return;
    parlants[speaker] = { ...b.persona, confianca, motiu: b.motiu, abans: ctx.atribucio?.parlants[speaker]?.nom ?? null };
  });
  // Atribucions per segment redundants (la mateixa persona que la veu sencera) no calen
  for (const [k, p] of Object.entries(segParlant)) {
    const sp = segments[Number(k)]?.speaker;
    const veu = sp ? parlants[sp] : undefined;
    if (veu && (veu.codi ?? veu.nom) === (p.codi ?? p.nom)) delete segParlant[k];
  }
  const avisos: string[] = [];
  if (fallits) avisos.push(`${fallits} de ${trossos.length} trossos no s'han pogut revisar (resposta buida o no vàlida)`);
  return {
    versio: 1,
    model: ctx.model,
    creadaAt: (ctx.ara ?? new Date()).toISOString(),
    trossos: trossos.length,
    trossosFallits: fallits,
    canvis: Array.from(canvis.values()).sort((a, b) => a.i - b.i),
    parlants,
    segmentsParlant: segParlant,
    rebutjades,
    avisos,
  };
}

/** Llegeix una proposta desada (tolerant). */
export function llegeixProposta(raw: unknown): PropostaRevisio | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Partial<PropostaRevisio>;
  if (!Array.isArray(o.canvis) || !o.parlants || typeof o.parlants !== "object") return null;
  return {
    versio: 1,
    model: typeof o.model === "string" ? o.model : "",
    creadaAt: typeof o.creadaAt === "string" ? o.creadaAt : "",
    trossos: Number(o.trossos) || 0,
    trossosFallits: Number(o.trossosFallits) || 0,
    canvis: o.canvis,
    parlants: o.parlants,
    segmentsParlant: o.segmentsParlant && typeof o.segmentsParlant === "object" ? o.segmentsParlant : {},
    rebutjades: Number(o.rebutjades) || 0,
    avisos: Array.isArray(o.avisos) ? o.avisos : [],
  };
}

// ─── Aplicació i versions ─────────────────────────────────────────────────────

export interface RevisioAplicada {
  /** 1, 2... (0 = la transcripció crua de WhisperX) */
  versio: number;
  model: string;
  aplicadaAt: string;
  aplicadaPer: string | null;
  transcripcio: TranscripcioIa;
  /** Parlants identificats per Qwen (metode QWEN) */
  parlants: Record<string, ParlantAtribuit>;
  segmentsParlant: Record<string, { codi: string | null; nom: string | null; presidencia?: boolean }>;
  resum: { canvisText: number; parlants: number; segmentsParlant: number };
}

/**
 * Aplica una proposta (o la part acceptada: `canvis` = índexs de segment,
 * `parlants` = etiquetes de veu) sobre la transcripció crua. Els segments
 * corregits perden els temps per paraula (ja no casen amb el text nou); els
 * temps de frase es conserven.
 */
export function aplicaProposta(
  crua: TranscripcioIa,
  p: PropostaRevisio,
  opts: { versio: number; aplicadaPer?: string | null; canvis?: number[] | null; parlants?: string[] | null; ara?: Date }
): RevisioAplicada {
  const acceptats = opts.canvis ? new Set(opts.canvis) : null;
  const perIndex = new Map(p.canvis.filter((c) => !acceptats || acceptats.has(c.i)).map((c) => [c.i, c.despres]));
  const segments: SegmentIa[] = crua.segments.map((s, i) => {
    const nou = perIndex.get(i);
    if (nou === undefined) return s;
    const { words: _w, ...resta } = s;
    void _w;
    return { ...resta, text: nou };
  });
  const veus = opts.parlants ? new Set(opts.parlants) : null;
  const parlants: Record<string, ParlantAtribuit> = {};
  for (const [sp, x] of Object.entries(p.parlants)) {
    if (veus && !veus.has(sp)) continue;
    parlants[sp] = { codi: x.codi, nom: x.nom, confianca: x.confianca, metode: "QWEN", ...(x.presidencia ? { presidencia: true } : {}) };
  }
  const segmentsParlant = veus ? Object.fromEntries(Object.entries(p.segmentsParlant).filter(([k]) => !veus || veus.has(crua.segments[Number(k)]?.speaker ?? ""))) : { ...p.segmentsParlant };
  return {
    versio: opts.versio,
    model: p.model,
    aplicadaAt: (opts.ara ?? new Date()).toISOString(),
    aplicadaPer: opts.aplicadaPer ?? null,
    transcripcio: { ...crua, segments },
    parlants,
    segmentsParlant,
    resum: { canvisText: perIndex.size, parlants: Object.keys(parlants).length, segmentsParlant: Object.keys(segmentsParlant).length },
  };
}

/** Número de la versió següent (les aplicades comencen a 1; 0 és la crua). */
export function seguentVersio(versions: number[]): number {
  return versions.reduce((m, v) => Math.max(m, v), 0) + 1;
}

export function llegeixRevisio(raw: unknown): RevisioAplicada | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Partial<RevisioAplicada>;
  if (!o.transcripcio || !Array.isArray((o.transcripcio as TranscripcioIa).segments)) return null;
  return {
    versio: Number(o.versio) || 1,
    model: typeof o.model === "string" ? o.model : "",
    aplicadaAt: typeof o.aplicadaAt === "string" ? o.aplicadaAt : "",
    aplicadaPer: typeof o.aplicadaPer === "string" ? o.aplicadaPer : null,
    transcripcio: o.transcripcio as TranscripcioIa,
    parlants: o.parlants && typeof o.parlants === "object" ? o.parlants : {},
    segmentsParlant: o.segmentsParlant && typeof o.segmentsParlant === "object" ? o.segmentsParlant : {},
    resum: o.resum ?? { canvisText: 0, parlants: 0, segmentsParlant: 0 },
  };
}

/**
 * Atribució combinada: la de Qwen mana sobre l'automàtica si és prou segura
 * (≥ 0,5) o si l'automàtica no arribava al mínim per mostrar-se.
 */
export function atribucioAmbRevisio(atr: AtribucioDesada | null, rev: Pick<RevisioAplicada, "parlants"> | null): AtribucioDesada | null {
  if (!rev || !Object.keys(rev.parlants).length) return atr;
  const base: AtribucioDesada = atr ?? { versio: 1, parlants: {}, tornsSegments: [], cobertura: 0 };
  const parlants = { ...base.parlants };
  for (const [sp, q] of Object.entries(rev.parlants)) {
    const a = parlants[sp];
    if (!a || !(a.codi || a.nom) || a.confianca < CONFIANCA_MINIMA || q.confianca >= 0.5) parlants[sp] = q;
  }
  return { ...base, parlants };
}

// ─── Font principal (visor i cercador) ────────────────────────────────────────

export type FontTorns = "WHISPERX" | "WHISPERX_QWEN";

/**
 * Transcripció que es mostra i s'indexa d'una fila de ParlamentTranscripcioIa:
 * la revisada amb Qwen si n'hi ha una d'aplicada; si no, la crua de WhisperX.
 */
export function entradaTranscripcio(row: { transcripcio: unknown; atribucio: AtribucioDesada | null; revisio: unknown }): {
  transcripcio: TranscripcioIa | null;
  atribucio: AtribucioDesada | null;
  segmentsParlant: RevisioAplicada["segmentsParlant"];
  font: FontTorns;
  versio: number;
} {
  const rev = llegeixRevisio(row.revisio);
  if (rev) return { transcripcio: rev.transcripcio, atribucio: atribucioAmbRevisio(row.atribucio, rev), segmentsParlant: rev.segmentsParlant, font: "WHISPERX_QWEN", versio: rev.versio };
  const t = row.transcripcio as TranscripcioIa | null;
  return { transcripcio: t && Array.isArray(t.segments) ? t : null, atribucio: row.atribucio, segmentsParlant: {}, font: "WHISPERX", versio: 0 };
}

/**
 * D'on surten els segments d'un vídeo al visor:
 *  - per defecte, la transcripció pròpia (IA) si està feta;
 *  - amb «Mostra la transcripció oficial», les intervencions del Canal (si n'hi ha);
 *  - si només n'hi ha una, aquesta.
 */
export function fontPrincipalVideo(v: { iaCompletada: boolean; nIntervencionsCanal: number }, oficial: boolean): "IA" | "CANAL" | null {
  if (v.iaCompletada && (!oficial || v.nIntervencionsCanal === 0)) return "IA";
  if (v.nIntervencionsCanal > 0) return "CANAL";
  return null;
}

// ─── Diff per paraules (previsualització) ─────────────────────────────────────

export type TrosDiff = { tipus: "=" | "-" | "+"; text: string };

/** Diferències per paraules entre dos textos (LCS); amb textos molt llargs, substitució sencera. */
export function diffParaules(a: string, b: string, max = 600): TrosDiff[] {
  const x = a.trim() ? a.trim().split(/\s+/) : [];
  const y = b.trim() ? b.trim().split(/\s+/) : [];
  if (x.length > max || y.length > max) {
    return [...(x.length ? [{ tipus: "-" as const, text: x.join(" ") }] : []), ...(y.length ? [{ tipus: "+" as const, text: y.join(" ") }] : [])];
  }
  const n = x.length;
  const m = y.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: TrosDiff[] = [];
  const push = (tipus: TrosDiff["tipus"], w: string) => {
    const l = out[out.length - 1];
    if (l && l.tipus === tipus) l.text += ` ${w}`;
    else out.push({ tipus, text: w });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push("=", x[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("-", x[i++]);
    else push("+", y[j++]);
  }
  while (i < n) push("-", x[i++]);
  while (j < m) push("+", y[j++]);
  return out;
}

// ─── Orquestració (amb la crida al model injectada) ───────────────────────────

export class RevisioCancellada extends Error {
  constructor() {
    super("Revisió cancel·lada");
  }
}

/**
 * Revisa una transcripció sencera: tros a tros (seqüencial), amb un reintent
 * per tros si la resposta no és un JSON vàlid o la crida falla. `crida` envia
 * (system, user) al model i en retorna el text (Qwen a RunPod al servidor; un
 * simulacre a les proves). Si tots els trossos fallen, llança l'últim error.
 */
export async function revisaAmbModel(
  t: TranscripcioIa,
  ctx: ContextRevisio,
  opts: {
    cfg: Pick<ConfigRevisio, "maxCaracters" | "solapament">;
    model: string;
    crida: (system: string, user: string) => Promise<string>;
    onProgres?: (fets: number, total: number) => unknown;
    /** Cert si s'ha d'aturar (es comprova abans de cada tros) */
    cancel?: () => boolean | Promise<boolean>;
    ara?: Date;
  }
): Promise<PropostaRevisio> {
  const trossos = trossosRevisio(t.segments, opts.cfg.maxCaracters, opts.cfg.solapament);
  const respostes: Array<RespostaTros | null> = [];
  let ultimError: unknown = null;
  for (const tros of trossos) {
    if (opts.cancel && (await opts.cancel())) throw new RevisioCancellada();
    const user = promptRevisio(ctx, t.segments, tros);
    let r: RespostaTros | null = null;
    for (let intent = 0; intent < 2 && !r; intent++) {
      try {
        r = parseRespostaRevisio(await opts.crida(SYSTEM_REVISIO, user));
        if (!r) ultimError = new Error("Resposta del model sense JSON vàlid");
      } catch (e) {
        if (e instanceof RevisioCancellada) throw e;
        ultimError = e;
      }
    }
    respostes.push(r);
    await opts.onProgres?.(respostes.length, trossos.length);
  }
  if (trossos.length && respostes.every((r) => r === null)) throw ultimError instanceof Error ? ultimError : new Error("El model no ha retornat cap resposta vàlida");
  return fusionaRevisio(t.segments, trossos, respostes, {
    persones: ctx.persones.map((p) => ({ codi: p.codi, nomComplet: p.nom })),
    presidencia: ctx.presidencia,
    atribucio: ctx.atribucio,
    model: opts.model,
    ara: opts.ara,
  });
}
