/**
 * Programa electoral — assistent IA (servidor).
 *
 * Implementa totes les operacions de lib/programa/ia-contracte.ts:
 *  - construeix el context del punt/programa en blocs etiquetats (=== FITXA ===,
 *    === MESURES ===, === POSICIONS DEL PARTIT ===...), retallat a ~12k caràcters;
 *  - MAI hi envia elements confidencials ni camps personals (redactaDades);
 *  - hi afegeix l'activitat del municipi (plens i compromisos, decrets, Junta de
 *    Govern) segons els permisos de l'actor dins l'espai, i el corpus de Clio
 *    (posicions del partit, programa marc, premsa, xarxes) NOMÉS si l'usuari el
 *    pot veure (mai els comptes exclusius de municipi);
 *  - crida el model d'IA configurat a l'espai (Configuració → Model d'IA, ús
 *    PREPARACIO) i valida la sortida amb zod,
 *    descartant els ítems invàlids (i les `dades` que no passen validaDades);
 *  - retorna SUGGERIMENTS: la IA proposa i l'equip decideix. Només es desen
 *    automàticament les anàlisis informatives (pluja, buits, coherència) i el
 *    resum/acords d'una acta processada.
 *
 * Les rutes (app/api/municipi/[slug]/programa/.../ia) fan l'autenticació, el rate
 * limit i el streaming NDJSON; aquí es repeteix el control d'accés per si una
 * operació s'invoca des d'un altre lloc (p.ex. l'MCP en processar una acta).
 */

import { z } from "zod";
import { prisma } from "../prisma";
import { logger } from "../logger";
import { runCercaIAForBot } from "../cerca-ia-core";
import { decretsLLM, proveidorDecrets } from "../runpod-llm";
import { preferenciaIaEspai } from "../municipi-ia-config";
import { accesCorpus } from "../municipi-preparacio-corpus";
import { cercaUniversalMunicipi } from "../municipi-cerca-universal-server";
import { FONTS_CERCA, FONT_CERCA_INFO, type FontCerca, type HitUniversal } from "../municipi-cerca-universal";
import { municipiLevelAtLeast } from "../municipi-permissions";
import { generateEmbedding } from "../embeddings";
import { cosineSimilarity } from "../vector-math";
import { runUniversalSearch, type UniversalHitType, type UniversalSearchResult } from "../cerca-universal";
import { getOrSetCache, hashKey } from "../cache";
import type { PermLevel } from "../permissions-catalog";
import { AMBIT_LABEL, AMBITS_MUNICIPALS, PUNT_ESTAT_LABEL, type PrioritatT, type VincleTipusT } from "./constants";
import { validaDades, redactaDades, importMesura, formatEuros, getPath, type TipusElementT } from "./tipus";
import { ProgramaError, resolAcces, exigeix, permisosClio, programaDelPunt, type Actor } from "./acces";
import {
  carregarDossierPunt,
  carregarDossierPrograma,
  llistarPunts,
  actualitzarElement,
  desarAnalisiPunt,
  desarAnalisiPrograma,
  type DossierPunt,
} from "./servei";
import {
  OPERACIONS_PUNT,
  OPERACIONS_PROGRAMA,
  type OperacioPunt,
  type OperacioPrograma,
  type ResultatsPunt,
  type ResultatsPrograma,
  type SuggerimentElement,
} from "./ia-contracte";
import type { SuggerimentMaterial } from "../hooks-programa";
import * as P from "./ia-prompts";

export type EmetPas = (missatge: string) => void;

const LIMIT_CONTEXT = 12_000;

// ─── Utilitats de text ───────────────────────────────────────────────────────

function tall(s: string | null | undefined, max: number): string {
  if (!s) return "";
  const t = String(s).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return t.length > max ? `${t.slice(0, Math.max(0, max - 1))}…` : t;
}

function linia(s: string | null | undefined, max: number): string {
  return tall((s ?? "").replace(/\s+/g, " "), max);
}

/** Bloc etiquetat amb pressupost de caràcters. */
function bloc(nom: string, linies: string[], max: number): string {
  const ls = linies.filter((l) => l && l.trim());
  if (!ls.length) return "";
  let out = `=== ${nom} ===\n`;
  for (let i = 0; i < ls.length; i++) {
    if (out.length + ls[i].length + 1 > max) {
      out += `[… ${ls.length - i} més]\n`;
      break;
    }
    out += `${ls[i]}\n`;
  }
  return out;
}

function muntaContext(blocs: string[], limit = LIMIT_CONTEXT): string {
  let out = "";
  for (const b of blocs) {
    if (!b) continue;
    if (out.length + b.length + 1 > limit) {
      const resta = limit - out.length;
      if (resta > 300) out += `${b.slice(0, resta - 2)}…\n`;
      break;
    }
    out += `${b}\n`;
  }
  return out.trim();
}

const STOP = new Set(
  (
    "aquest aquesta aquests aquestes aquell aquella amb als per que com més mes molt molts moltes tots totes tota tot " +
    "una uns unes del dels les els ser són son serà seran fer farem pel pels sobre entre fins sense però també quan " +
    "on cap altres altre altra només nostre nostra nostres municipi municipal municipals poble ciutat veïns veïnes " +
    "punt programa mesura mesures garantir millorar impulsar crear volem tenir hem han hauria podria cada així doncs " +
    "segons durant contra des d'un d'una l'ajuntament ajuntament"
  ).split(/\s+/)
);

function normalitza(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function tokens(s: string): string[] {
  return normalitza(s).split(/[^a-z0-9·]+/).filter((w) => w.length >= 4 && !STOP.has(w));
}

/** Paraules clau (per freqüència) d'un text, sense accents. */
function paraulesClau(text: string, max = 8): string[] {
  const freq = new Map<string, number>();
  for (const w of tokens(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

/** Paraules clau amb accents originals (per a cerques `contains` a Postgres). */
function paraulesClauOriginals(text: string, max = 6): string[] {
  const vistes = new Set<string>();
  const out: string[] = [];
  const freq = new Map<string, number>();
  const orig = new Map<string, string>();
  for (const w of text.toLowerCase().split(/[^a-zà-ÿ·0-9]+/i)) {
    if (w.length < 4) continue;
    const n = normalitza(w);
    if (STOP.has(n)) continue;
    freq.set(n, (freq.get(n) ?? 0) + 1);
    if (!orig.has(n)) orig.set(n, w);
  }
  Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .forEach(([n]) => {
      if (out.length < max && !vistes.has(n)) {
        vistes.add(n);
        out.push(orig.get(n)!);
      }
    });
  return out;
}

function puntuacioLexica(text: string, kws: string[]): number {
  if (!kws.length) return 0;
  const n = normalitza(text);
  return kws.reduce((acc, k) => acc + (n.includes(k) ? 1 : 0), 0);
}

function jaccard(a: string, b: string): number {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((x) => { if (B.has(x)) inter++; });
  return inter / (A.size + B.size - inter);
}

function trossos(text: string, mida = 1100): string[] {
  const paragrafs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const p of paragrafs) {
    if (cur && cur.length + p.length > mida) { out.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${p}` : p;
    while (cur.length > mida * 1.5) { out.push(cur.slice(0, mida)); cur = cur.slice(mida); }
  }
  if (cur) out.push(cur);
  return out;
}

function netejaMarkdown(raw: string): string {
  return raw.replace(/^```(?:markdown|md)?\s*/i, "").replace(/```\s*$/i, "").trim();
}

function treuRefs(s: string): string {
  return s.replace(/\s*\[REF:[^\]]*\]/g, "");
}

function teAcces(permisos: Record<string, PermLevel>, key: string): boolean {
  return (permisos[key] ?? "NONE") !== "NONE";
}

/**
 * Permisos de Clio que regeixen les fonts de context de la IA. El corpus intern
 * (intervencions i propostes → "cerca-ia"; Base de Coneixement → "coneixement")
 * només per a qui el pot veure (accesCorpus, com la preparació del ple). Buit per
 * als comptes exclusius de municipi.
 */
async function permisosFonts(actor: Actor): Promise<Record<string, PermLevel>> {
  if (actor.municipiOnly) return {};
  const [perms, corpus] = await Promise.all([
    permisosClio(actor),
    accesCorpus({ id: actor.userId, role: actor.role, municipiOnly: actor.municipiOnly }),
  ]);
  const out: Record<string, PermLevel> = { ...perms };
  if (!corpus.intervencions) out["cerca-ia"] = "NONE";
  if (!corpus.coneixement) out.coneixement = "NONE";
  return out;
}

// ─── LLM: JSON robust amb un reintent ────────────────────────────────────────

function extreuJSON(raw: string): unknown {
  const net = raw.replace(/```(?:json)?/gi, "").trim();
  const iObj = net.indexOf("{");
  const iArr = net.indexOf("[");
  if (iObj === -1 && iArr === -1) throw new Error("la resposta no conté cap objecte JSON");
  const esArr = iArr !== -1 && (iObj === -1 || iArr < iObj);
  const start = esArr ? iArr : iObj;
  const end = net.lastIndexOf(esArr ? "]" : "}");
  if (end <= start) throw new Error("el JSON està incomplet (probablement truncat)");
  const cand = net.slice(start, end + 1);
  try {
    return JSON.parse(cand);
  } catch {
    // comes finals i salts de línia dins strings: intents de reparació barats
    return JSON.parse(cand.replace(/,\s*([}\]])/g, "$1"));
  }
}

function validaSortida<S extends z.ZodType>(raw: string, schema: S): z.output<S> {
  const parsed = extreuJSON(raw);
  const r = schema.safeParse(parsed);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new Error(`estructura incorrecta a '${issue?.path?.join(".") || "arrel"}': ${issue?.message ?? "format"}`);
  }
  return r.data;
}

const MISSATGE_SENSE_MODEL =
  "No hi ha cap model d'IA configurat (Configuració → Model d'IA). Demana a l'administrador de l'espai que en triï un, o fes servir una IA externa via MCP (eines del programa electoral).";

/** Llença si l'espai no té cap model d'IA disponible (per comprovar-ho abans d'obrir el stream). */
export async function exigeixModelIA(espaiId: string): Promise<void> {
  if (!proveidorDecrets(await preferenciaIaEspai(espaiId, "PREPARACIO"), "PREPARACIO")) {
    throw new ProgramaError(MISSATGE_SENSE_MODEL, "BAD_INPUT");
  }
}

/** Crida el model d'IA configurat a l'espai (ús PREPARACIO, com la preparació del ple). */
async function callLLM(espaiId: string, system: string, user: string, maxTokens: number, json: boolean): Promise<string> {
  const preferit = await preferenciaIaEspai(espaiId, "PREPARACIO");
  if (!proveidorDecrets(preferit, "PREPARACIO")) throw new ProgramaError(MISSATGE_SENSE_MODEL, "BAD_INPUT");
  const r = await decretsLLM(system, user, {
    json,
    maxTokens,
    temperature: json ? 0.3 : 0.5,
    preferit,
    us: "PREPARACIO",
    timeoutMs: 10 * 60_000,
    interactiu: true,
  });
  return r.text;
}

/** Crida el LLM i valida la sortida; si falla, reintenta un cop explicant l'error. */
async function demanaJSON<S extends z.ZodType>(espaiId: string, system: string, user: string, schema: S, maxTokens: number): Promise<z.output<S>> {
  const raw = await callLLM(espaiId, system, user, maxTokens, true);
  try {
    return validaSortida(raw, schema);
  } catch (e) {
    const err = e instanceof Error ? e.message : String(e);
    logger.warn({ err }, "[programa-ia] Resposta JSON no vàlida, es reintenta");
    const raw2 = await callLLM(
      espaiId,
      system,
      `${user}\n\n---\nLa teva resposta anterior no era vàlida (${err}). Torna a respondre ÚNICAMENT amb el JSON demanat, complet i ben format, sense cap text addicional.`,
      maxTokens,
      true
    );
    return validaSortida(raw2, schema);
  }
}

async function demanaText(espaiId: string, system: string, user: string, maxTokens: number): Promise<string> {
  const raw = await callLLM(espaiId, system, user, maxTokens, false);
  const t = netejaMarkdown(raw);
  if (!t) throw new ProgramaError("L'assistent no ha retornat cap text", "BAD_INPUT");
  return t;
}

/** Filtra una llista desconeguda amb un esquema per ítem (descarta els invàlids). */
function filtra<S extends z.ZodType>(arr: unknown, schema: S): z.output<S>[] {
  if (!Array.isArray(arr)) return [];
  const out: z.output<S>[] = [];
  for (const x of arr) {
    const r = schema.safeParse(x);
    if (r.success) out.push(r.data);
  }
  return out;
}

// Esquemes d'ítem tolerants (els enums invàlids → null en lloc de descartar l'ítem)
const zTxt = (max: number) => z.string().trim().min(1).transform((s) => s.slice(0, max));
const zOpt = (max: number) =>
  z.union([z.string(), z.number()]).nullish().catch(null).transform((v) => (v == null ? null : String(v).trim().slice(0, max) || null));
const zEnum = <T extends string>(vals: readonly [T, ...T[]]) => z.enum(vals).nullish().catch(null);
const zIds = z.array(z.unknown()).nullish().catch(null).transform((a) => (a ?? []).filter((x): x is string => typeof x === "string"));
const zLlista = (max: number) =>
  z.array(z.unknown()).nullish().catch(null).transform((a) => (a ?? []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, max)));
const PRIORITATS = ["ALTA", "MITJANA", "BAIXA"] as const;

// ─── Validació de `dades` amb degradació ─────────────────────────────────────

function eliminaPath(obj: Record<string, unknown>, path: string[]): Record<string, unknown> {
  const out = JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
  let cur: Record<string, unknown> = out;
  for (let i = 0; i < path.length - 1; i++) {
    const next = cur[path[i]];
    if (!next || typeof next !== "object") return out;
    cur = next as Record<string, unknown>;
  }
  delete cur[path[path.length - 1]];
  return out;
}

/**
 * Valida `dades` per tipus. Si un camp concret no és vàlid, l'elimina i torna
 * a provar (màx. 6 vegades). Retorna null si no es pot salvar (p.ex. falta un
 * camp obligatori): l'ítem es descarta.
 */
function dadesValides(tipus: TipusElementT, dades: Record<string, unknown>): Record<string, unknown> | null {
  let d = dades;
  for (let i = 0; i < 6; i++) {
    const v = validaDades(tipus, d);
    if (v.ok) return v.dades;
    const camp = v.error.match(/Camp '([^']+)'/)?.[1];
    if (!camp || camp === "dades") return null;
    const path = camp.split(".");
    if (getPath(d, camp) === undefined) {
      // camp obligatori absent (o error a nivell d'objecte): si és niuat, eliminem el pare
      if (path.length > 1) { d = eliminaPath(d, path.slice(0, -1)); continue; }
      return null;
    }
    d = eliminaPath(d, path);
  }
  return null;
}

// ─── Context del punt ────────────────────────────────────────────────────────

interface ElementIA {
  id: string;
  tipus: TipusElementT;
  titol: string;
  contingut: string | null;
  dades: Record<string, unknown>;
  estat: string;
  prioritat: PrioritatT | null;
  vots: number;
  data: string | null;
  vincleTipus: string | null;
  vincleId: string | null;
}

interface CtxPunt {
  actor: Actor;
  puntId: string;
  programaId: string;
  dossier: DossierPunt;
  elements: ElementIA[];
  permisos: Record<string, PermLevel>;
  info: P.ContextPrompt;
  /** Identificadors citables ([REF:id]) presents al context */
  refs: Set<string>;
  /** Text base per a cerques (títol, resum, missatge, àmbits) */
  query: string;
}

async function carregaCtx(actor: Actor, puntId: string): Promise<CtxPunt> {
  // Sense incloureConfidencial: els elements confidencials no surten mai del servidor cap a la IA
  const dossier = await carregarDossierPunt(actor, puntId);
  const permisos = await permisosFonts(actor);
  const elements: ElementIA[] = dossier.elements
    .filter((e) => !e.confidencial)
    .map((e) => ({
      id: e.id,
      tipus: e.tipus,
      titol: e.titol,
      contingut: e.contingut,
      dades: redactaDades(e.tipus, e.dades),
      estat: e.estat,
      prioritat: e.prioritat,
      vots: e.vots,
      data: e.data,
      vincleTipus: e.vincleTipus,
      vincleId: e.vincleId,
    }));
  const p = dossier.punt;
  const query = [p.titol, p.resum, p.missatgeClau, ...p.ambits.map((a) => AMBIT_LABEL[a] ?? a)].filter(Boolean).join(". ");
  return {
    actor,
    puntId,
    programaId: p.programaId,
    dossier,
    elements,
    permisos,
    info: { partit: P.nomPartit(), municipi: dossier.programa?.espai?.nom ?? "el municipi", any: dossier.programa?.eleccioAny ?? "" },
    refs: new Set(elements.map((e) => e.id)),
    query,
  };
}

const els = (ctx: CtxPunt, tipus: TipusElementT, filtre: (e: ElementIA) => boolean = (e) => e.estat !== "DESCARTAT") =>
  ctx.elements.filter((e) => e.tipus === tipus && filtre(e));

function resumCost(dades: unknown): string {
  const c = importMesura(dades);
  if (!c.tipus) return "cost sense estimar";
  if (c.tipus === "SENSE_COST") return "sense cost";
  const imp = c.min || c.max ? `${formatEuros(c.min)}${c.max !== c.min ? `–${formatEuros(c.max)}` : ""}${c.anual ? "/any" : ""}` : "import [PENDENT]";
  return `${c.tipus.toLowerCase().replace("_", " ")} ${imp}`;
}

function resumCalendari(dades: Record<string, unknown>): string {
  const c = (dades.calendari ?? {}) as { anyInici?: number; anyFi?: number };
  if (!c.anyInici) return "";
  return `any ${c.anyInici}${c.anyFi && c.anyFi !== c.anyInici ? `-${c.anyFi}` : ""}`;
}

function blocFitxa(ctx: CtxPunt, opts: { ambDiagnosi?: boolean } = {}): string {
  const p = ctx.dossier.punt;
  const pr = ctx.dossier.programa;
  return bloc(
    "FITXA",
    [
      `Programa: ${pr?.titol ?? ""}${pr?.lema ? ` — «${pr.lema}»` : ""} (${ctx.info.municipi}, eleccions ${ctx.info.any})`,
      `Punt ${p.codi}: ${p.titol} (estat: ${PUNT_ESTAT_LABEL[p.estat]}, prioritat: ${p.prioritat})`,
      p.eix ? `Eix: ${p.eix.nom}` : "",
      p.resum ? `Resum: ${linia(p.resum, 400)}` : "",
      p.ambits.length ? `Àmbits competencials: ${p.ambits.map((a) => AMBIT_LABEL[a] ?? a).join(", ")}` : "",
      p.transversals.length ? `Transversals: ${p.transversals.join(", ")}` : "",
      p.problema ? `Problema: ${tall(p.problema, 700)}` : "",
      opts.ambDiagnosi !== false && p.diagnosi ? `Diagnosi actual:\n${tall(p.diagnosi, 1500)}` : "",
      p.missatgeClau ? `Missatge clau: ${linia(p.missatgeClau, 300)}` : "",
    ],
    3200
  );
}

function liniaMesura(e: ElementIA, i?: number): string {
  const cal = resumCalendari(e.dades);
  const estrella = e.dades.destacada ? " ★ESTRELLA" : "";
  return `${i != null ? `${i}. ` : "- "}[${e.id}] (${e.estat})${estrella} ${linia(e.titol, 200)}${e.contingut ? ` — ${linia(e.contingut, 220)}` : ""} · ${resumCost(e.dades)}${cal ? ` · ${cal}` : ""}`;
}

function blocMesures(ctx: CtxPunt, max = 2200): string {
  return bloc("MESURES", els(ctx, "MESURA").map((e) => liniaMesura(e)), max);
}

function blocObjectius(ctx: CtxPunt, max = 1200): string {
  return bloc(
    "OBJECTIUS I INDICADORS",
    [
      ...els(ctx, "OBJECTIU").map((e) => `- [${e.id}] Objectiu (${e.estat}): ${linia(e.titol, 200)}${e.contingut ? ` — ${linia(e.contingut, 150)}` : ""}`),
      ...els(ctx, "INDICADOR").map((e) => `- [${e.id}] Indicador (${e.estat}): ${linia(e.titol, 150)} · base ${e.dades.liniaBase ?? "?"} → meta ${e.dades.meta ?? "?"}${e.dades.unitat ? ` ${e.dades.unitat}` : ""}`),
    ],
    max
  );
}

function blocDemandes(ctx: CtxPunt, max = 1600): string {
  return bloc(
    "DEMANDES",
    [
      ...els(ctx, "DEMANDA").map((e) => `- [${e.id}] ${linia(e.titol, 200)}${e.contingut ? `: ${linia(e.contingut, 200)}` : ""}${e.dades.barri ? ` (${e.dades.barri})` : ""}${e.dades.recurrencia ? ` ×${e.dades.recurrencia}` : ""}`),
      ...els(ctx, "ACTA").map((e) => {
        const acords = Array.isArray(e.dades.acords) ? (e.dades.acords as string[]).slice(0, 4).join("; ") : "";
        return `- [${e.id}] Acta «${linia(e.titol, 120)}»${e.data ? ` (${e.data.slice(0, 10)})` : ""}${e.dades.resumIA ? `: ${linia(String(e.dades.resumIA), 300)}` : ""}${acords ? ` · Acords: ${linia(acords, 250)}` : ""}`;
      }),
    ],
    max
  );
}

function blocIdees(ctx: CtxPunt, max = 1300): string {
  return bloc(
    "IDEES",
    els(ctx, "IDEA")
      .sort((a, b) => b.vots - a.vots)
      .map((e) => `- [${e.id}] ${linia(e.titol, 200)}${e.vots ? ` (${e.vots} vots)` : ""}${e.contingut ? `: ${linia(e.contingut, 160)}` : ""}`),
    max
  );
}

function blocDades(ctx: CtxPunt, max = 1100): string {
  return bloc(
    "DADES",
    els(ctx, "DADA").map((e) => `- [${e.id}] ${linia(e.titol, 150)}: ${e.dades.valor ?? "?"}${e.dades.unitat ? ` ${e.dades.unitat}` : ""}${e.dades.any ? ` (${e.dades.any})` : ""} — font: ${e.dades.font ?? "?"}${e.dades.comparativa ? ` · ${linia(String(e.dades.comparativa), 120)}` : ""}`),
    max
  );
}

function blocEntorn(ctx: CtxPunt, max = 1300): string {
  return bloc(
    "NOTÍCIES",
    [
      ...els(ctx, "NOTICIA").map((e) => `- [${e.id}] ${linia(e.titol, 180)}${e.dades.mitja ? ` (${e.dades.mitja})` : ""}${e.dades.resum ? `: ${linia(String(e.dades.resum), 220)}` : ""}`),
      ...els(ctx, "POSICIO_RIVAL").map((e) => `- [${e.id}] Posició de ${e.dades.partit ?? "?"}: ${linia(e.titol, 180)}${e.dades.contraposicio ? ` · Contraposició: ${linia(String(e.dades.contraposicio), 150)}` : ""}`),
      ...els(ctx, "VINCLE").map((e) => {
        const snap = (e.dades.snapshot ?? {}) as { extracte?: string };
        return `- [${e.id}] Material vinculat (${e.vincleTipus ?? "?"}): ${linia(e.titol, 160)}${snap.extracte ? `: ${linia(snap.extracte, 220)}` : ""}`;
      }),
    ],
    max
  );
}

/** Posició del partit (intervencions i propostes) via Cerca IA. */
async function blocPosicions(permisos: Record<string, PermLevel>, refs: Set<string>, query: string, max = 2400): Promise<string> {
  if (!teAcces(permisos, "cerca-ia")) return "";
  try {
    const r = await runCercaIAForBot(query.slice(0, 500));
    if (!r.hits.length) return "";
    const hits = r.hits.slice(0, 8);
    hits.forEach((h) => refs.add(h.id));
    return bloc(
      "POSICIONS DEL PARTIT",
      [
        tall(r.answer, 1600),
        "Fonts:",
        ...hits.map((h) => `- [${h.id}] ${h.docType === "proposta_resolucio" ? "Proposta de resolució" : "Intervenció"}${h.titol ? `: ${linia(h.titol, 120)}` : h.politic ? ` de ${h.politic}` : ""}`),
      ],
      max
    );
  } catch (e) {
    logger.warn({ err: String(e) }, "[programa-ia] No s'han pogut consultar les posicions del partit");
    return "";
  }
}

/** Fragments del programa marc (Base de Coneixement, tipus PROGRAMA_MARC) ordenats per coincidència lèxica. */
async function blocProgramaMarc(permisos: Record<string, PermLevel>, refs: Set<string>, query: string, max = 1800): Promise<string> {
  if (!teAcces(permisos, "coneixement")) return "";
  try {
    const docs = await prisma.documentConeixement.findMany({
      where: { tipus: "PROGRAMA_MARC", contingut: { not: null } },
      select: { id: true, nom: true, contingut: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    });
    if (!docs.length) return "";
    const kws = paraulesClau(query, 12);
    const candidats = docs.flatMap((d) => trossos(d.contingut ?? "").map((t) => ({ id: d.id, nom: d.nom, text: t, score: puntuacioLexica(t, kws) })));
    const top = candidats.filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    if (!top.length) return "";
    top.forEach((c) => refs.add(c.id));
    return bloc("PROGRAMA MARC", top.map((c) => `[REF:${c.id}] (${linia(c.nom, 80)}) ${tall(c.text, Math.floor(max / top.length) - 60)}`), max);
  } catch (e) {
    logger.warn({ err: String(e) }, "[programa-ia] Error llegint el programa marc");
    return "";
  }
}

interface FontExterna {
  tipus: "noticia" | "post_social" | "municipi_ple";
  id: string;
  /** Id del contingut a vincular si no és `id` (intervenció al ple → id del ple) */
  vincleId?: string;
  /** Grup municipal (intervencions als plens) */
  partit?: string | null;
  titol: string;
  data: string;
  extracte: string | null;
  url: string | null;
  mitja: string | null;
  score: number;
}

/** Notícies del monitor de premsa que coincideixen amb les paraules clau (si l'usuari té premsa). */
async function noticiesRelacionades(permisos: Record<string, PermLevel>, query: string, dies: number, limit: number): Promise<FontExterna[]> {
  if (!teAcces(permisos, "premsa")) return [];
  const kwsOrig = paraulesClauOriginals(query, 6);
  const kws = kwsOrig.map(normalitza);
  if (!kwsOrig.length) return [];
  const rows = await prisma.noticia.findMany({
    where: {
      publicatAt: { gte: new Date(Date.now() - dies * 86_400_000) },
      OR: kwsOrig.flatMap((k) => [
        { titol: { contains: k, mode: "insensitive" as const } },
        { resumIA: { contains: k, mode: "insensitive" as const } },
        { resum: { contains: k, mode: "insensitive" as const } },
      ]),
    },
    orderBy: { publicatAt: "desc" },
    take: 80,
    select: { id: true, titol: true, resum: true, resumIA: true, url: true, publicatAt: true, periodic: { select: { nom: true } } },
  });
  return rows
    .map((n) => ({
      tipus: "noticia" as const,
      id: n.id,
      titol: n.titol,
      data: n.publicatAt.toISOString(),
      extracte: tall(n.resumIA ?? n.resum, 400) || null,
      url: n.url,
      mitja: n.periodic?.nom ?? null,
      score: puntuacioLexica(`${n.titol} ${n.titol} ${n.resumIA ?? n.resum ?? ""}`, kws) / (2 * kws.length),
    }))
    .filter((n) => n.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Posts de xarxes socials que coincideixen amb les paraules clau (si l'usuari té xarxes-socials). */
async function postsRelacionats(permisos: Record<string, PermLevel>, query: string, dies: number, limit: number): Promise<FontExterna[]> {
  if (!teAcces(permisos, "xarxes-socials")) return [];
  const kwsOrig = paraulesClauOriginals(query, 6);
  const kws = kwsOrig.map(normalitza);
  if (!kwsOrig.length) return [];
  const rows = await prisma.postSocial.findMany({
    where: {
      dataPublicacio: { gte: new Date(Date.now() - dies * 86_400_000) },
      OR: kwsOrig.map((k) => ({ textPost: { contains: k, mode: "insensitive" as const } })),
    },
    orderBy: { dataPublicacio: "desc" },
    take: 60,
    select: { id: true, textPost: true, resumIA: true, dataPublicacio: true, compte: { select: { nom: true, urlPerfil: true } } },
  });
  return rows
    .map((p) => ({
      tipus: "post_social" as const,
      id: p.id,
      titol: `Post de ${p.compte.nom}`,
      data: p.dataPublicacio.toISOString(),
      extracte: tall(p.resumIA || p.textPost, 400) || null,
      url: p.compte.urlPerfil ?? null,
      mitja: p.compte.nom,
      score: puntuacioLexica(p.textPost ?? "", kws) / kws.length,
    }))
    .filter((p) => p.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ─── Fonts municipals (activitat de l'Ajuntament a l'espai) ──────────────────

/** Fonts de la cerca municipal que l'actor pot consultar (plens, decrets, juntes). */
function fontsMunicipals(actor: Actor, demanades: readonly FontCerca[] = FONTS_CERCA): Set<FontCerca> {
  return new Set(demanades.filter((f) => municipiLevelAtLeast(actor.permisos[FONT_CERCA_INFO[f].permis], "VIEW")));
}

/** Cerca universal de l'espai (transcripcions i ordres del dia dels plens, decrets, JGL, compromisos). Mai llança. */
async function cercaMunicipal(actor: Actor, query: string, demanades: readonly FontCerca[] = FONTS_CERCA, limit = 30): Promise<HitUniversal[]> {
  const fonts = fontsMunicipals(actor, demanades);
  const q = query.trim().slice(0, 500);
  if (!fonts.size || !q) return [];
  try {
    return (await cercaUniversalMunicipi(actor.espai.id, q, { fonts, limit })).hits;
  } catch (e) {
    logger.warn({ err: String(e) }, "[programa-ia] Cerca municipal fallida");
    return [];
  }
}

/** Id del ple o de la junta a partir de la ruta del resultat ("/plens/{id}?t=…", "/juntes/{id}?acord=…"). */
function idDeRuta(ruta: string, seccio: "plens" | "juntes"): string | null {
  const m = ruta.match(seccio === "plens" ? /^\/plens\/([^/?#]+)/ : /^\/juntes\/([^/?#]+)/);
  return m ? m[1] : null;
}

function quiParla(h: HitUniversal): string | null {
  if (h.regidor) return `${h.regidor.nom}${h.regidor.grupNom ? ` (${h.regidor.grupNom})` : ""}`;
  return h.parlant ?? null;
}

function etiquetaHit(h: HitUniversal): string {
  const data = h.data ? h.data.slice(0, 10) : "s.d.";
  switch (h.font) {
    case "TRANSCRIPCIO": return `Intervenció al ple del ${data}${quiParla(h) ? ` · ${quiParla(h)}` : ""}`;
    case "PLE": return `Ple del ${data}`;
    case "COMPROMIS": return `Compromís del govern${h.estat ? ` (${h.estat})` : ""} · ${data}`;
    case "DECRET": return `Decret · ${data}`;
    case "JUNTA": return `Junta de Govern · ${data}${h.referencia ? ` · ${h.referencia}` : ""}`;
    default: return data;
  }
}

/**
 * Blocs === PLENS I COMPROMISOS DEL GOVERN ===, === DECRETS === i === JUNTA DE
 * GOVERN === amb l'activitat municipal relacionada amb el tema (segons els
 * permisos de l'actor dins l'espai). Els ids s'afegeixen als citables.
 */
async function blocsMunicipals(ctx: { actor: Actor; refs: Set<string> }, query: string, max = 2800): Promise<string> {
  const hits = await cercaMunicipal(ctx.actor, query, FONTS_CERCA, 40);
  if (!hits.length) return "";
  const liniaHit = (h: HitUniversal) => `- [${h.id}] (${etiquetaHit(h)}) ${linia(h.titol, 120)} — ${linia(h.text, 320)}`;
  const grups: Array<[string, HitUniversal[]]> = [
    ["PLENS I COMPROMISOS DEL GOVERN", hits.filter((h) => h.font === "TRANSCRIPCIO" || h.font === "PLE" || h.font === "COMPROMIS").slice(0, 10)],
    ["DECRETS", hits.filter((h) => h.font === "DECRET").slice(0, 6)],
    ["JUNTA DE GOVERN", hits.filter((h) => h.font === "JUNTA").slice(0, 6)],
  ];
  const amb = grups.filter(([, l]) => l.length);
  if (!amb.length) return "";
  const perBloc = Math.floor(max / amb.length);
  amb.forEach(([, l]) => l.forEach((h) => ctx.refs.add(h.id)));
  return amb.map(([nom, l]) => bloc(nom, l.map(liniaHit), perBloc)).filter(Boolean).join("\n");
}

/**
 * Intervencions als plens de regidors d'ALTRES grups municipals sobre el tema
 * (per a posicions_rivals). Cada fragment és una font verificable; el vincle
 * apunta al ple.
 */
async function intervencionsRivals(actor: Actor, query: string, limit: number): Promise<FontExterna[]> {
  const hits = await cercaMunicipal(actor, query, ["TRANSCRIPCIO"], 40);
  if (!hits.length) return [];
  const propis = await prisma.municipiGrup
    .findMany({ where: { espaiId: actor.espai.id, propi: true }, select: { nom: true, sigles: true } })
    .catch(() => [] as { nom: string; sigles: string | null }[]);
  const nomsPropis = new Set(propis.flatMap((g) => [g.nom, g.sigles]).filter((x): x is string => !!x).map(normalitza));
  const out: FontExterna[] = [];
  for (const h of hits) {
    const grup = h.regidor?.grupNom ?? null;
    const pleId = idDeRuta(h.ruta, "plens");
    if (!grup || !pleId || nomsPropis.has(normalitza(grup))) continue;
    out.push({
      tipus: "municipi_ple",
      id: h.id,
      vincleId: pleId,
      partit: grup,
      titol: `Intervenció de ${h.regidor?.nom ?? "un regidor"} (${grup}) al ple`,
      data: h.data ?? new Date().toISOString(),
      extracte: tall(h.text, 500) || null,
      url: null,
      mitja: grup,
      score: h.score,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Converteix un resultat de la cerca municipal en material vinculable (amb l'id que espera snapshotVincle). */
function materialMunicipal(h: HitUniversal): SuggerimentMaterial | null {
  const score = Math.round(h.score * 1000) / 1000;
  const extracte = tall(h.text, 400) || null;
  switch (h.font) {
    case "TRANSCRIPCIO":
    case "PLE": {
      const pleId = idDeRuta(h.ruta, "plens");
      if (!pleId) return null;
      const qui = h.font === "TRANSCRIPCIO" ? quiParla(h) : null;
      return { tipus: "municipi_ple", id: pleId, titol: `${h.titol}${qui ? ` — ${qui}` : ""}`, data: h.data, extracte, score, url: null };
    }
    case "DECRET":
      return { tipus: "municipi_decret", id: h.id, titol: h.titol, data: h.data, extracte, score, url: null };
    case "JUNTA": {
      const juntaId = idDeRuta(h.ruta, "juntes");
      if (!juntaId) return null;
      return { tipus: "municipi_junta", id: juntaId, titol: `Junta de Govern: ${h.titol}`, data: h.data, extracte, score, url: null };
    }
    case "COMPROMIS":
      return { tipus: "municipi_compromis", id: h.id, titol: h.titol, data: h.data, extracte, score, url: null };
    default:
      return null;
  }
}

// ─── Material relacionat (suggeriments i cercar_material) ────────────────────

const HIT_A_VINCLE: Partial<Record<UniversalHitType, VincleTipusT>> = {
  intervencio: "intervencio",
  proposta_resolucio: "proposta_resolucio",
  // municipi_decret: els decrets de l'espai surten de la cerca municipal (la global inclou altres espais)
  coneixement: "document_coneixement",
  post_social: "post_social",
  drive: "drive_node",
};

/**
 * Material relacionat amb un punt, excloent el que ja hi està vinculat. Cache 10 minuts.
 *  - Municipi (segons els permisos de l'espai): plens i intervencions
 *    (→ municipi_ple, id del ple), decrets, acords de la JGL (→ municipi_junta,
 *    id de la junta) i compromisos del govern. `url` null: la UI la construeix
 *    amb el basePath de l'espai (urlVincle).
 *  - Clio (només si l'usuari el pot veure; mai comptes exclusius de municipi):
 *    cerca universal i notícies del monitor de premsa.
 */
export async function materialRelacionat(actor: Actor, puntId: string, opts: { query?: string; limit?: number } = {}): Promise<SuggerimentMaterial[]> {
  const programaId = await programaDelPunt(puntId, actor);
  await resolAcces(actor, programaId);
  const punt = await prisma.programaPunt.findUnique({ where: { id: puntId }, select: { titol: true, resum: true, missatgeClau: true, ambits: true } });
  if (!punt) throw new ProgramaError("Punt no trobat", "NOT_FOUND");
  const query = (opts.query?.trim() || [punt.titol, punt.resum, punt.missatgeClau, ...punt.ambits.map((a) => AMBIT_LABEL[a] ?? a)].filter(Boolean).join(". ")).slice(0, 600);
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 40);

  const vinculats = await prisma.programaElement.findMany({
    where: { programaId, OR: [{ puntId }, { puntIds: { has: puntId } }], vincleTipus: { not: null } },
    select: { vincleTipus: true, vincleId: true },
  });
  const exclosos = vinculats.map((v) => `${v.vincleTipus}:${v.vincleId}`).sort();
  const exclososSet = new Set(exclosos);
  const key = `programa:suggeriments:${actor.userId}:${puntId}:${hashKey(`${query}|${limit}|${exclosos.join(",")}`)}`;

  return getOrSetCache(key, 600, async () => {
    const permisos = await permisosFonts(actor);
    const senseClio: UniversalSearchResult = { hits: [], tookMs: 0 };
    const [municipals, universal, noticies] = await Promise.all([
      cercaMunicipal(actor, query, FONTS_CERCA, 40),
      actor.municipiOnly
        ? Promise.resolve(senseClio)
        : runUniversalSearch(query, actor.userId, actor.role).catch((e) => {
            logger.warn({ err: String(e) }, "[programa-ia] Cerca universal fallida");
            return senseClio;
          }),
      noticiesRelacionades(permisos, query, 365, 10).catch(() => [] as FontExterna[]),
    ]);
    const items: SuggerimentMaterial[] = [];
    for (const h of municipals) {
      const m = materialMunicipal(h);
      if (m) items.push(m);
    }
    for (const h of universal.hits) {
      const tipus = HIT_A_VINCLE[h.type];
      if (!tipus) continue;
      items.push({ tipus, id: h.id, titol: h.title, data: h.date, extracte: h.snippet, score: Math.round(h.score * 1000) / 1000, url: h.url });
    }
    for (const n of noticies) {
      // escala la puntuació lèxica perquè sigui comparable amb la semàntica (0.3-0.8)
      items.push({ tipus: "noticia", id: n.id, titol: n.titol, data: n.data, extracte: n.extracte, score: Math.round((0.3 + n.score * 0.45) * 1000) / 1000, url: n.url });
    }
    const vistos = new Set<string>();
    return items
      .filter((i) => {
        const k = `${i.tipus}:${i.id}`;
        if (exclososSet.has(k) || vistos.has(k)) return false;
        vistos.add(k);
        return true;
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  });
}

// ─── Control d'accés comú ────────────────────────────────────────────────────

async function exigeixIA(actor: Actor, programaId: string): Promise<void> {
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "ia");
  exigeix(acces, "editar");
  await exigeixModelIA(actor.espai.id);
}

function system(info: P.ContextPrompt, tasca?: string): string {
  return tasca ? `${P.promptBase(info)}\n\n${tasca}` : P.promptBase(info);
}

function nomesRefsValides(refs: string[], valides: Set<string>): string[] {
  return Array.from(new Set(refs.map((r) => r.replace(/^\[?REF:/i, "").replace(/\]$/, "").trim()))).filter((r) => valides.has(r)).slice(0, 10);
}

// ─── Operacions de punt ──────────────────────────────────────────────────────

const zMesura = z.object({
  titol: zTxt(300),
  descripcio: zOpt(3000),
  justificacio: zOpt(3000),
  prioritat: zEnum(PRIORITATS),
  destacada: z.boolean().nullish().catch(null),
  derivaDe: zOpt(60),
  responsableExecucio: zOpt(200),
  publicObjectiu: zLlista(120),
  cost: z.record(z.string(), z.unknown()).nullish().catch(null),
  calendari: z.record(z.string(), z.unknown()).nullish().catch(null),
  viabilitat: z.record(z.string(), z.unknown()).nullish().catch(null),
  motiu: zOpt(500),
  refs: zIds,
});

async function opSuggerirMesures(ctx: CtxPunt, params: Record<string, unknown>, emet: EmetPas): Promise<ResultatsPunt["suggerir_mesures"]> {
  const n = Math.min(Math.max(Math.round(Number(params.n) || 6), 5), 8);
  emet("Consultant l'activitat del municipi, les posicions del partit i el programa marc…");
  const [municipi, posicions, marc] = await Promise.all([
    blocsMunicipals(ctx, ctx.query, 2400),
    blocPosicions(ctx.permisos, ctx.refs, ctx.query),
    blocProgramaMarc(ctx.permisos, ctx.refs, ctx.query),
  ]);
  const context = muntaContext(
    [blocFitxa(ctx), blocMesures(ctx), blocObjectius(ctx, 800), blocDemandes(ctx), blocIdees(ctx), blocDades(ctx, 900), municipi, posicions, marc, blocEntorn(ctx, 900)],
    LIMIT_CONTEXT + 2400
  );
  emet("Redactant propostes de mesures…");
  const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.promptSuggerirMesures(n)}`, z.object({ mesures: z.array(z.unknown()) }), 5000);

  const existents = els(ctx, "MESURA").map((e) => e.titol);
  const origens = new Set(ctx.elements.filter((e) => e.tipus === "IDEA" || e.tipus === "DEMANDA" || e.tipus === "ACTA").map((e) => e.id));
  const suggeriments: SuggerimentElement[] = [];
  let destacades = 0;
  for (const m of filtra(out.mesures, zMesura)) {
    if (existents.concat(suggeriments.map((s) => s.titol)).some((t) => jaccard(t, m.titol) >= 0.7)) continue;
    const destacada = !!m.destacada && destacades === 0;
    if (destacada) destacades++;
    const dades = dadesValides("MESURA", {
      justificacio: m.justificacio ?? undefined,
      responsableExecucio: m.responsableExecucio ?? undefined,
      publicObjectiu: m.publicObjectiu.length ? m.publicObjectiu : undefined,
      destacada: destacada || undefined,
      cost: m.cost ?? undefined,
      calendari: m.calendari ?? undefined,
      viabilitat: m.viabilitat ?? undefined,
    });
    if (!dades) continue;
    suggeriments.push({
      tipus: "MESURA",
      puntId: ctx.puntId,
      titol: m.titol,
      contingut: m.descripcio,
      dades,
      prioritat: m.prioritat ?? "MITJANA",
      parentId: m.derivaDe && origens.has(m.derivaDe) ? m.derivaDe : null,
      motiu: m.motiu ?? undefined,
      refs: nomesRefsValides(m.refs, ctx.refs),
    });
  }
  return { suggeriments: suggeriments.slice(0, 8) };
}

const zIndicador = z.object({
  titol: zTxt(300),
  liniaBase: zOpt(200),
  meta: zOpt(300),
  unitat: zOpt(60),
  font: zOpt(300),
  periodicitat: zEnum(["MENSUAL", "TRIMESTRAL", "ANUAL"] as const),
});
const zObjectiu = z.object({
  titol: zTxt(300),
  descripcio: zOpt(2000),
  horitzo: zEnum(["ANY_1", "MEITAT_MANDAT", "FINAL_MANDAT"] as const),
  motiu: zOpt(500),
  refs: zIds,
  indicadors: z.array(z.unknown()).nullish().catch(null),
});

async function opObjectius(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["objectius"]> {
  emet("Consultant el programa marc…");
  const marc = await blocProgramaMarc(ctx.permisos, ctx.refs, ctx.query, 1500);
  const context = muntaContext([blocFitxa(ctx), blocObjectius(ctx), blocMesures(ctx), blocDades(ctx), blocDemandes(ctx, 1000), marc]);
  emet("Definint objectius i indicadors…");
  const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.PROMPT_OBJECTIUS}`, z.object({ objectius: z.array(z.unknown()) }), 3500);
  const existents = els(ctx, "OBJECTIU").map((e) => e.titol);
  const suggeriments: SuggerimentElement[] = [];
  for (const o of filtra(out.objectius, zObjectiu).slice(0, 5)) {
    if (existents.some((t) => jaccard(t, o.titol) >= 0.7)) continue;
    const dO = dadesValides("OBJECTIU", { horitzo: o.horitzo ?? undefined });
    if (!dO) continue;
    suggeriments.push({ tipus: "OBJECTIU", puntId: ctx.puntId, titol: o.titol, contingut: o.descripcio, dades: dO, motiu: o.motiu ?? undefined, refs: nomesRefsValides(o.refs, ctx.refs) });
    for (const ind of filtra(o.indicadors, zIndicador).slice(0, 3)) {
      const dI = dadesValides("INDICADOR", {
        liniaBase: ind.liniaBase ?? "[PENDENT: línia base]",
        meta: ind.meta ?? "[PENDENT: meta]",
        unitat: ind.unitat ?? undefined,
        font: ind.font ?? undefined,
        periodicitat: ind.periodicitat ?? undefined,
      });
      if (!dI) continue;
      suggeriments.push({ tipus: "INDICADOR", puntId: ctx.puntId, titol: ind.titol, dades: dI, motiu: `Indicador de l'objectiu «${o.titol.slice(0, 120)}»` });
    }
  }
  return { suggeriments };
}

const zArgument = z.object({
  tipusArgument: zEnum(["CRITICA", "PREGUNTA_DEBAT", "ARGUMENT_A_FAVOR"] as const),
  titol: zTxt(300),
  respostaCurta: zOpt(1000),
  resposta: zOpt(5000),
  origen: zOpt(300),
  refs: zIds,
});
const zRisc = z.object({
  titol: zTxt(300),
  descripcio: zOpt(2000),
  tipusRisc: zEnum(["POLITIC", "JURIDIC", "ECONOMIC", "REPUTACIONAL", "EXECUCIO"] as const),
  probabilitat: zEnum(["ALT", "MITJA", "BAIX"] as const),
  impacte: zEnum(["ALT", "MITJA", "BAIX"] as const),
  mitigacio: zOpt(3000),
});

function retallaParaula(s: string, max: number): string {
  if (s.length <= max) return s;
  const t = s.slice(0, max - 1);
  const i = t.lastIndexOf(" ");
  return `${(i > max * 0.6 ? t.slice(0, i) : t).replace(/[,;:\s]+$/, "")}…`;
}

async function opArgumentari(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["argumentari"]> {
  emet("Consultant l'activitat del municipi i les posicions del partit…");
  const [municipi, posicions] = await Promise.all([
    blocsMunicipals(ctx, ctx.query, 2400),
    blocPosicions(ctx.permisos, ctx.refs, ctx.query, 2000),
  ]);
  const context = muntaContext([blocFitxa(ctx), blocMesures(ctx), blocEntorn(ctx, 1600), municipi, blocDades(ctx, 900), blocDemandes(ctx, 900), posicions], LIMIT_CONTEXT + 2400);
  emet("Preparant crítiques previsibles, respostes i riscos…");
  const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.PROMPT_ARGUMENTARI}`, z.object({ arguments: z.array(z.unknown()), riscos: z.array(z.unknown()).nullish() }), 5000);
  const existents = els(ctx, "ARGUMENT").map((e) => e.titol).concat(els(ctx, "RISC").map((e) => e.titol));
  const suggeriments: SuggerimentElement[] = [];
  for (const a of filtra(out.arguments, zArgument).slice(0, 8)) {
    if (existents.some((t) => jaccard(t, a.titol) >= 0.7)) continue;
    const curta = a.respostaCurta ? retallaParaula(a.respostaCurta, 280) : null;
    const dades = dadesValides("ARGUMENT", { tipusArgument: a.tipusArgument ?? "CRITICA", respostaCurta: curta ?? undefined, origen: a.origen ?? undefined });
    if (!dades) continue;
    suggeriments.push({ tipus: "ARGUMENT", puntId: ctx.puntId, titol: a.titol, contingut: a.resposta, dades, refs: nomesRefsValides(a.refs, ctx.refs) });
  }
  for (const r of filtra(out.riscos, zRisc).slice(0, 5)) {
    if (existents.some((t) => jaccard(t, r.titol) >= 0.7)) continue;
    const dades = dadesValides("RISC", { tipusRisc: r.tipusRisc ?? undefined, probabilitat: r.probabilitat ?? undefined, impacte: r.impacte ?? undefined, mitigacio: r.mitigacio ?? undefined });
    if (!dades) continue;
    suggeriments.push({ tipus: "RISC", puntId: ctx.puntId, titol: r.titol, contingut: r.descripcio, dades });
  }
  return { suggeriments };
}

const zMissatge = z.object({
  tipusMissatge: zEnum(["MISSATGE_CLAU", "ESLOGAN", "TITULAR", "XARXES", "PORTA_A_PORTA"] as const),
  text: zTxt(1000),
  public: zOpt(200),
  canal: zOpt(120),
});

async function opMissatges(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["missatges"]> {
  emet("Consultant les posicions del partit…");
  const posicions = await blocPosicions(ctx.permisos, ctx.refs, ctx.query, 1800);
  const context = muntaContext([blocFitxa(ctx), blocMesures(ctx), blocObjectius(ctx, 800), posicions]);
  emet("Generant missatges i eslògans…");
  const out = await demanaJSON(
    ctx.actor.espai.id,
    system(ctx.info),
    `${context}\n\n${P.PROMPT_MISSATGES}`,
    z.object({ missatgeClau: z.string().nullish(), missatges: z.array(z.unknown()) }),
    2500
  );
  const existents = els(ctx, "MISSATGE").map((e) => e.titol);
  const suggeriments: SuggerimentElement[] = [];
  for (const m of filtra(out.missatges, zMissatge).slice(0, 10)) {
    const titol = retallaParaula(m.text, 300);
    if (existents.concat(suggeriments.map((s) => s.titol)).some((t) => jaccard(t, titol) >= 0.8)) continue;
    const dades = dadesValides("MISSATGE", { tipusMissatge: m.tipusMissatge ?? undefined, public: m.public ?? undefined, canal: m.canal ?? undefined });
    if (!dades) continue;
    suggeriments.push({ tipus: "MISSATGE", puntId: ctx.puntId, titol, dades });
  }
  const mc = out.missatgeClau?.trim();
  return { suggeriments, ...(mc ? { missatgeClau: retallaParaula(mc, 300) } : {}) };
}

const zPosicio = z.object({
  partit: zTxt(80),
  titol: zTxt(300),
  detall: zOpt(3000),
  contraposicio: zOpt(3000),
  font: z.string().trim().min(1),
});

async function opPosicionsRivals(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["posicions_rivals"]> {
  emet("Cercant intervencions als plens, notícies i posts sobre el tema…");
  const query = `${ctx.query}. ${ctx.dossier.punt.problema ?? ""}`;
  const [plens, noticies, posts] = await Promise.all([
    intervencionsRivals(ctx.actor, query, 15).catch(() => [] as FontExterna[]),
    noticiesRelacionades(ctx.permisos, query, 365, 15).catch(() => [] as FontExterna[]),
    postsRelacionats(ctx.permisos, query, 365, 10).catch(() => [] as FontExterna[]),
  ]);
  const fonts = new Map<string, FontExterna>();
  plens.concat(noticies, posts).forEach((f) => fonts.set(f.id, f));
  if (!fonts.size) {
    emet("No s'han trobat intervencions als plens, notícies ni posts relacionats amb aquest punt.");
    return { suggeriments: [] };
  }
  const rivals = ctx.dossier.programa?.configuracio && typeof ctx.dossier.programa.configuracio === "object"
    ? ((ctx.dossier.programa.configuracio as { partitsRivals?: string[] }).partitsRivals ?? [])
    : [];
  const blocFonts = bloc(
    "FONTS",
    Array.from(fonts.values()).map((f) => {
      const tipus = f.tipus === "noticia" ? `Notícia${f.mitja ? `, ${f.mitja}` : ""}` : f.tipus === "municipi_ple" ? `Intervenció al ple, grup ${f.partit ?? "?"}` : `Post${f.mitja ? `, ${f.mitja}` : ""}`;
      return `- [${f.id}] (${tipus}, ${f.data.slice(0, 10)}) ${linia(f.titol, 160)}${f.extracte ? ` — ${linia(f.extracte, 380)}` : ""}`;
    }),
    6000
  );
  const context = muntaContext([blocFitxa(ctx, { ambDiagnosi: false }), blocMesures(ctx, 1500), blocEntorn(ctx, 800), rivals.length ? `=== PARTITS RIVALS ===\n${rivals.join(", ")}\n` : "", blocFonts]);
  emet("Analitzant les posicions dels altres partits…");
  const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.PROMPT_POSICIONS_RIVALS}`, z.object({ posicions: z.array(z.unknown()) }), 3000);
  const suggeriments: SuggerimentElement[] = [];
  for (const p of filtra(out.posicions, zPosicio).slice(0, 8)) {
    const f = fonts.get(p.font.replace(/^\[?REF:/i, "").replace(/\]$/, ""));
    if (!f) continue; // sense font verificable → es descarta
    const dades = dadesValides("POSICIO_RIVAL", {
      partit: p.partit,
      tipusFont: f.tipus === "noticia" ? "PREMSA" : f.tipus === "municipi_ple" ? "DECLARACIO" : "XARXES",
      fontUrl: f.url ?? undefined,
      dataFont: f.data,
      contraposicio: p.contraposicio ?? undefined,
    });
    if (!dades) continue;
    suggeriments.push({
      tipus: "POSICIO_RIVAL",
      puntId: ctx.puntId,
      titol: p.titol,
      contingut: p.detall,
      dades,
      data: f.data,
      vincle: { tipus: f.tipus, id: f.vincleId ?? f.id },
      motiu: `Font: ${f.titol.slice(0, 150)}`,
      refs: [f.id],
    });
  }
  return { suggeriments };
}

const zSeleccio = z.object({
  ref: z.string().trim().min(1),
  motiu: zOpt(500),
  us: zEnum(["DIAGNOSI", "COHERENCIA", "ARGUMENT", "ALTRE"] as const),
  rellevancia: zEnum(["SUPORT", "CONTRA", "CONTEXT"] as const),
});

function suggerimentDeMaterial(puntId: string, m: SuggerimentMaterial, motiu: string | null, us?: string | null, rellevancia?: string | null): SuggerimentElement | null {
  if (m.tipus === "noticia") {
    const dades = dadesValides("NOTICIA", { rellevancia: rellevancia ?? "CONTEXT" });
    if (!dades) return null;
    return { tipus: "NOTICIA", puntId, titol: m.titol.slice(0, 300), dades, data: m.data, vincle: { tipus: "noticia", id: m.id }, motiu: motiu ?? undefined, refs: [m.id] };
  }
  const dades = dadesValides("VINCLE", { us: us ?? "DIAGNOSI" });
  if (!dades) return null;
  return { tipus: "VINCLE", puntId, titol: m.titol.slice(0, 300), dades, vincle: { tipus: m.tipus, id: m.id }, motiu: motiu ?? undefined, refs: [m.id] };
}

async function opCercarMaterial(ctx: CtxPunt, params: Record<string, unknown>, emet: EmetPas): Promise<ResultatsPunt["cercar_material"]> {
  emet("Cercant material relacionat (municipi i Clio)…");
  const query = typeof params.query === "string" ? params.query.slice(0, 500) : undefined;
  const material = await materialRelacionat(ctx.actor, ctx.puntId, { query, limit: 25 });
  if (!material.length) {
    emet("No s'ha trobat material relacionat.");
    return { suggeriments: [] };
  }
  const perId = new Map(material.map((m) => [m.id, m]));
  emet(`Valorant la rellevància de ${material.length} resultats…`);
  try {
    const candidats = bloc("CANDIDATS", material.map((m) => `- [${m.id}] (${m.tipus}, ${m.data ? m.data.slice(0, 10) : "s.d."}) ${linia(m.titol, 160)}${m.extracte ? ` — ${linia(m.extracte, 220)}` : ""}`), 6500);
    const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${muntaContext([blocFitxa(ctx, { ambDiagnosi: false }), candidats])}\n\n${P.PROMPT_CERCAR_MATERIAL}`, z.object({ seleccio: z.array(z.unknown()) }), 2500);
    const suggeriments: SuggerimentElement[] = [];
    const vistos = new Set<string>();
    for (const s of filtra(out.seleccio, zSeleccio)) {
      const m = perId.get(s.ref.replace(/^\[?REF:/i, "").replace(/\]$/, ""));
      if (!m || vistos.has(m.id)) continue;
      vistos.add(m.id);
      const sug = suggerimentDeMaterial(ctx.puntId, m, s.motiu, s.us, s.rellevancia);
      if (sug) suggeriments.push(sug);
    }
    return { suggeriments: suggeriments.slice(0, 15) };
  } catch (e) {
    // Si el LLM falla, retornem els millors resultats per similitud
    logger.warn({ err: String(e) }, "[programa-ia] Selecció de material fallida; es retornen els millors per similitud");
    return {
      suggeriments: material
        .slice(0, 10)
        .map((m) => suggerimentDeMaterial(ctx.puntId, m, `Coincidència per similitud (${Math.round(m.score * 100)}%)`, null, null))
        .filter((s): s is SuggerimentElement => !!s),
    };
  }
}

const zActa = z.object({
  resum: z.string().trim().min(1),
  acords: zLlista(1000),
  demandes: z.array(z.unknown()).nullish(),
  tasques: z.array(z.unknown()).nullish(),
});
const zDemandaActa = z.object({ titol: zTxt(300), detall: zOpt(3000), puntId: zOpt(60), barri: zOpt(120), prioritat: zEnum(PRIORITATS) });
const zTascaActa = z.object({ titol: zTxt(300), detall: zOpt(3000), puntId: zOpt(60) });

/**
 * Processa una acta (resum, acords, demandes i tasques). Desa el resum i els
 * acords a l'ACTA i retorna les demandes/tasques com a suggeriments.
 * `puntIdContext`: punt des del qual s'invoca (per defecte de les demandes);
 * pot ser null (p.ex. MCP sense punt): llavors només es retornen les que
 * l'IA ha pogut assignar a un punt.
 */
export async function processarActa(
  actor: Actor,
  programaId: string,
  actaId: string,
  puntIdContext: string | null,
  emet: EmetPas = () => {}
): Promise<ResultatsPunt["processar_acta"]> {
  await exigeixIA(actor, programaId);
  if (!actaId || typeof actaId !== "string") throw new ProgramaError("Cal indicar l'acta a processar (elementId)", "BAD_INPUT");
  emet("Llegint l'acta…");
  const acta = await prisma.programaElement.findFirst({
    where: { id: actaId, programaId, tipus: "ACTA" },
    select: { id: true, titol: true, contingut: true, textExtret: true, confidencial: true, data: true, dades: true },
  });
  if (!acta) throw new ProgramaError("Acta no trobada en aquest programa", "NOT_FOUND");
  if (acta.confidencial) throw new ProgramaError("L'acta és confidencial: no es pot enviar a l'assistent IA", "FORBIDDEN");
  const text = [acta.contingut, acta.textExtret].filter(Boolean).join("\n\n").trim();
  if (text.length < 50) throw new ProgramaError("L'acta no té prou text per processar (afegeix-hi les notes o un adjunt amb text)", "BAD_INPUT");

  const punts = (await llistarPunts(actor, programaId)).filter((p) => p.estat !== "DESCARTAT");
  const puntIds = new Set(punts.map((p) => p.id));
  const programa = await prisma.programaElectoral.findUnique({ where: { id: programaId }, select: { eleccioAny: true, espai: { select: { nom: true } } } });
  const info: P.ContextPrompt = { partit: P.nomPartit(), municipi: programa?.espai?.nom ?? "el municipi", any: programa?.eleccioAny ?? "" };
  const dadesActa = redactaDades("ACTA", acta.dades);
  const context = muntaContext(
    [
      bloc("PUNTS DEL PROGRAMA", punts.map((p) => `- [${p.id}] ${p.codi} ${linia(p.titol, 140)}${p.resum ? ` — ${linia(p.resum, 120)}` : ""}`), 3000),
      `=== ACTA ===\nTítol: ${acta.titol}${acta.data ? `\nData: ${acta.data.toISOString().slice(0, 10)}` : ""}${dadesActa.tipusReunio ? `\nTipus: ${dadesActa.tipusReunio}` : ""}${dadesActa.lloc ? `\nLloc: ${dadesActa.lloc}` : ""}\n\n${tall(text, 8500)}\n`,
    ],
    LIMIT_CONTEXT
  );
  emet("Extraient resum, acords, demandes i compromisos…");
  const out = await demanaJSON(actor.espai.id, system(info), `${context}\n\n${P.PROMPT_PROCESSAR_ACTA}`, zActa, 4000);
  const resum = tall(out.resum, 5000);
  const acords = out.acords.slice(0, 50);

  emet("Desant el resum i els acords a l'acta…");
  await actualitzarElement(actor, acta.id, {
    dades: { resumIA: resum, acords, processadaIA: new Date().toISOString() },
    mergeDades: true,
  });

  const defecte = puntIdContext && puntIds.has(puntIdContext) ? puntIdContext : null;
  const suggeriments: SuggerimentElement[] = [];
  for (const d of filtra(out.demandes, zDemandaActa).slice(0, 25)) {
    const puntId = d.puntId && puntIds.has(d.puntId) ? d.puntId : defecte;
    if (!puntId) continue;
    const dades = dadesValides("DEMANDA", { canal: "ACTA", barri: d.barri ?? undefined });
    if (!dades) continue;
    suggeriments.push({
      tipus: "DEMANDA",
      puntId,
      titol: d.titol,
      contingut: d.detall,
      dades,
      prioritat: d.prioritat ?? "MITJANA",
      data: acta.data ? acta.data.toISOString() : null,
      parentId: acta.id,
      motiu: puntId !== puntIdContext ? `Demanda de l'acta «${acta.titol.slice(0, 100)}» assignada a un altre punt` : `Demanda de l'acta «${acta.titol.slice(0, 100)}»`,
      refs: [acta.id],
    });
  }
  for (const t of filtra(out.tasques, zTascaActa).slice(0, 15)) {
    const puntId = t.puntId && puntIds.has(t.puntId) ? t.puntId : defecte;
    if (!puntId) continue;
    suggeriments.push({ tipus: "TASCA", puntId, titol: t.titol, contingut: t.detall, dades: {}, prioritat: "MITJANA", parentId: acta.id, motiu: `Seguiment de l'acta «${acta.titol.slice(0, 100)}»`, refs: [acta.id] });
  }
  return { resum, acords, suggeriments };
}

const zGrup = z.object({ nom: zTxt(120), ideaIds: zIds, sintesi: zOpt(600) });

async function opAgruparIdees(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["agrupar_idees"]> {
  const idees = els(ctx, "IDEA");
  let resultat: ResultatsPunt["agrupar_idees"];
  if (idees.length < 2) {
    resultat = { grups: [], duplicats: [], recomanades: idees.map((i) => i.id), resum: "Cal com a mínim dues idees per poder-les agrupar." };
  } else {
    emet(`Agrupant ${idees.length} idees…`);
    const context = muntaContext([blocFitxa(ctx, { ambDiagnosi: false }), blocMesures(ctx, 1000), blocIdees(ctx, 8000)]);
    const out = await demanaJSON(
      ctx.actor.espai.id,
      system(ctx.info),
      `${context}\n\n${P.PROMPT_AGRUPAR_IDEES}`,
      z.object({ grups: z.array(z.unknown()), duplicats: z.array(z.unknown()).nullish(), recomanades: z.array(z.unknown()).nullish(), resum: z.string().nullish() }),
      3500
    );
    const valides = new Set(idees.map((i) => i.id));
    const ok = (ids: string[]) => Array.from(new Set(ids.filter((id) => valides.has(id))));
    resultat = {
      grups: filtra(out.grups, zGrup).map((g) => ({ nom: g.nom, ideaIds: ok(g.ideaIds), sintesi: g.sintesi ?? "" })).filter((g) => g.ideaIds.length),
      duplicats: (out.duplicats ?? []).map((d) => (Array.isArray(d) ? ok(d.filter((x): x is string => typeof x === "string")) : [])).filter((d) => d.length >= 2),
      recomanades: ok((out.recomanades ?? []).filter((x): x is string => typeof x === "string")).slice(0, 8),
      resum: tall(out.resum ?? "", 1500),
    };
  }
  emet("Desant l'anàlisi de la pluja d'idees…");
  await desarAnalisiPunt(ctx.puntId, "pluja", resultat);
  return resultat;
}

const zBuit = z.object({ area: zTxt(120), descripcio: zTxt(1000), suggeriment: zOpt(1000), gravetat: zEnum(PRIORITATS) });

async function opDetectarBuits(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["detectar_buits"]> {
  emet("Consultant l'activitat del municipi i el programa marc…");
  const [municipi, marc] = await Promise.all([
    blocsMunicipals(ctx, ctx.query, 1800),
    blocProgramaMarc(ctx.permisos, ctx.refs, ctx.query, 1400),
  ]);
  const checklist = bloc("CHECKLIST", ctx.dossier.punt.checklist.map((c) => `- [${c.ok ? "OK" : "FALTA"}] ${c.label}${c.ok ? "" : ` (${c.ajuda})`}`), 1600);
  const recompte = `=== RECOMPTE ===\nIdees: ${els(ctx, "IDEA").length} · Mesures: ${els(ctx, "MESURA").length} · Demandes: ${els(ctx, "DEMANDA").length} · Arguments: ${els(ctx, "ARGUMENT").length} · Riscos: ${els(ctx, "RISC").length} · Notícies: ${els(ctx, "NOTICIA").length} · Text definitiu: ${ctx.dossier.punt.textDefinitiu ? "sí" : "no"}\n`;
  const context = muntaContext([blocFitxa(ctx), checklist, recompte, blocMesures(ctx, 1800), blocObjectius(ctx, 900), blocDades(ctx, 900), blocDemandes(ctx, 900), municipi, marc], LIMIT_CONTEXT + 1800);
  emet("Avaluant què li falta al punt…");
  const out = await demanaJSON(
    ctx.actor.espai.id,
    system(ctx.info),
    `${context}\n\n${P.PROMPT_DETECTAR_BUITS}`,
    z.object({ buits: z.array(z.unknown()), preguntesObertes: z.array(z.unknown()).nullish(), fortaleses: z.array(z.unknown()).nullish() }),
    3000
  );
  const strs = (a: unknown[] | null | undefined) => (a ?? []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => tall(x, 500)).slice(0, 10);
  const resultat: ResultatsPunt["detectar_buits"] = {
    buits: filtra(out.buits, zBuit).slice(0, 12).map((b) => ({ area: b.area, descripcio: b.descripcio, suggeriment: b.suggeriment ?? "", gravetat: b.gravetat ?? "MITJANA" })),
    preguntesObertes: strs(out.preguntesObertes),
    fortaleses: strs(out.fortaleses),
  };
  emet("Desant l'anàlisi…");
  await desarAnalisiPunt(ctx.puntId, "buits", resultat);
  return resultat;
}

function comptaParaules(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

function avisosPendents(text: string, avisos: string[]): void {
  const n = (text.match(/\[PENDENT:/g) ?? []).length;
  if (n) avisos.push(`El text conté ${n} marca${n > 1 ? "ques" : ""} [PENDENT: …] que cal completar abans de desar-lo.`);
}

async function opRedactarDefinitiu(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["redactar_definitiu"]> {
  const p = ctx.dossier.punt;
  const acceptades = els(ctx, "MESURA", (e) => e.estat === "ACCEPTAT");
  const avisos: string[] = [];
  if (!acceptades.length) avisos.push("No hi ha cap mesura acceptada: l'apartat «Què farem» quedarà pendent.");
  const senseCost = acceptades.filter((m) => !importMesura(m.dades).tipus || !(m.dades.calendari as { anyInici?: number } | undefined)?.anyInici);
  if (senseCost.length) avisos.push(`${senseCost.length} mesura${senseCost.length > 1 ? "es acceptades no tenen" : " acceptada no té"} cost o calendari.`);
  if ((p.diagnosi?.trim().length ?? 0) < 200) avisos.push("La diagnosi és curta o no existeix: «On som» pot quedar genèric.");
  if (els(ctx, "DADA", (e) => e.estat === "ACCEPTAT").length < 2) avisos.push("Hi ha menys de 2 dades verificades per fonamentar la diagnosi.");
  if (!els(ctx, "INDICADOR").length) avisos.push("No hi ha indicadors: s'ometrà «Com ho mesurarem».");

  emet("Consultant les posicions del partit…");
  const posicions = await blocPosicions(ctx.permisos, ctx.refs, ctx.query, 1600);
  const blocAcceptades = bloc("MESURES ACCEPTADES", acceptades.map((m, i) => liniaMesura(m, i + 1)), 3500);
  const objectius = bloc(
    "OBJECTIUS I INDICADORS",
    [
      ...els(ctx, "OBJECTIU", (e) => e.estat !== "DESCARTAT").map((e) => `- Objectiu: ${linia(e.titol, 200)}${e.contingut ? ` — ${linia(e.contingut, 150)}` : ""}`),
      ...els(ctx, "INDICADOR", (e) => e.estat !== "DESCARTAT").map((e) => `- Indicador: ${linia(e.titol, 150)} · base ${e.dades.liniaBase ?? "?"} → meta ${e.dades.meta ?? "?"}${e.dades.unitat ? ` ${e.dades.unitat}` : ""}`),
    ],
    1200
  );
  const context = muntaContext([blocFitxa(ctx), blocAcceptades, objectius, blocDades(ctx, 1000), posicions]);
  emet("Redactant el text definitiu…");
  const text = treuRefs(await demanaText(ctx.actor.espai.id, system(ctx.info, P.PROMPT_REDACTAR_DEFINITIU), context, 3000));
  const paraules = comptaParaules(text);
  if (paraules < 300) avisos.push(`El text és curt (${paraules} paraules).`);
  if (paraules > 800) avisos.push(`El text és llarg (${paraules} paraules); considera escurçar-lo.`);
  if (!/##\s*Què farem/i.test(text)) avisos.push("El text no té l'apartat «Què farem».");
  avisosPendents(text, avisos);
  return { text, ...(avisos.length ? { avisos } : {}) };
}

async function opDiagnosi(ctx: CtxPunt, emet: EmetPas): Promise<ResultatsPunt["diagnosi"]> {
  const avisos: string[] = [];
  if (els(ctx, "DADA").length < 2) avisos.push("Hi ha poques dades al punt: la diagnosi pot tenir marques [PENDENT].");
  emet("Cercant l'activitat del municipi i notícies recents sobre el tema…");
  const [municipi, noticies] = await Promise.all([
    blocsMunicipals(ctx, ctx.query, 3000),
    noticiesRelacionades(ctx.permisos, ctx.query, 365, 8).catch(() => [] as FontExterna[]),
  ]);
  noticies.forEach((n) => ctx.refs.add(n.id));
  const blocNoticies = bloc("NOTÍCIES RECENTS", noticies.map((n) => `- [${n.id}] (${n.mitja ?? "premsa"}, ${n.data.slice(0, 10)}) ${linia(n.titol, 160)}${n.extracte ? ` — ${linia(n.extracte, 250)}` : ""}`), 2000);
  const context = muntaContext([blocFitxa(ctx), blocDades(ctx, 2200), blocDemandes(ctx, 1600), municipi, blocEntorn(ctx, 1800), blocNoticies, blocIdees(ctx, 700)], LIMIT_CONTEXT + 3000);
  emet("Redactant la diagnosi…");
  const text = await demanaText(ctx.actor.espai.id, system(ctx.info, P.PROMPT_DIAGNOSI), context, 2500);
  avisosPendents(text, avisos);
  return { text, ...(avisos.length ? { avisos } : {}) };
}

async function opReescriure(ctx: CtxPunt, params: Record<string, unknown>, emet: EmetPas): Promise<ResultatsPunt["reescriure"]> {
  const text = typeof params.text === "string" ? params.text.trim() : "";
  if (!text) throw new ProgramaError("Cal el text a reescriure", "BAD_INPUT");
  if (text.length > 20_000) throw new ProgramaError("El text és massa llarg (màxim 20.000 caràcters)", "BAD_INPUT");
  const instruccio = typeof params.instruccio === "string" && params.instruccio in P.INSTRUCCIONS_REESCRIURE ? params.instruccio : "CORREGIR";
  const p = ctx.dossier.punt;
  emet("Reescrivint el text…");
  const context = `=== FITXA ===\nPunt: ${p.titol}${p.resum ? `\nResum: ${linia(p.resum, 300)}` : ""}\n\n=== TEXT ===\n${text}`;
  const out = await demanaText(ctx.actor.espai.id, system(ctx.info, P.promptReescriure(instruccio)), context, Math.min(4000, Math.ceil(text.length / 2) + 800));
  return { text: out };
}

/** Executa una operació IA sobre un punt. */
export async function executarOperacioPunt<O extends OperacioPunt>(
  actor: Actor,
  puntId: string,
  operacio: O,
  params: Record<string, unknown> = {},
  emet: EmetPas = () => {}
): Promise<ResultatsPunt[O]> {
  if (!esOperacioPunt(operacio)) throw new ProgramaError(`Operació desconeguda: ${String(operacio)}`, "BAD_INPUT");
  const programaId = await programaDelPunt(puntId, actor);
  await exigeixIA(actor, programaId);

  if (operacio === "processar_acta") {
    return (await processarActa(actor, programaId, String(params.elementId ?? ""), puntId, emet)) as ResultatsPunt[O];
  }

  emet("Llegint la fitxa del punt…");
  const ctx = await carregaCtx(actor, puntId);
  let r: unknown;
  switch (operacio as OperacioPunt) {
    case "suggerir_mesures": r = await opSuggerirMesures(ctx, params, emet); break;
    case "objectius": r = await opObjectius(ctx, emet); break;
    case "argumentari": r = await opArgumentari(ctx, emet); break;
    case "missatges": r = await opMissatges(ctx, emet); break;
    case "posicions_rivals": r = await opPosicionsRivals(ctx, emet); break;
    case "cercar_material": r = await opCercarMaterial(ctx, params, emet); break;
    case "agrupar_idees": r = await opAgruparIdees(ctx, emet); break;
    case "detectar_buits": r = await opDetectarBuits(ctx, emet); break;
    case "redactar_definitiu": r = await opRedactarDefinitiu(ctx, emet); break;
    case "diagnosi": r = await opDiagnosi(ctx, emet); break;
    case "reescriure": r = await opReescriure(ctx, params, emet); break;
    default: throw new ProgramaError(`Operació desconeguda: ${String(operacio)}`, "BAD_INPUT");
  }
  return r as ResultatsPunt[O];
}

// ─── Operacions de programa ──────────────────────────────────────────────────

interface CtxPrograma {
  actor: Actor;
  programaId: string;
  info: P.ContextPrompt;
  permisos: Record<string, PermLevel>;
  dossier: Awaited<ReturnType<typeof carregarDossierPrograma>>;
  /** Punts no descartats amb àmbits (per a cobertura i classificació) */
  punts: { id: string; titol: string; resum: string | null; missatgeClau: string | null; ambits: string[]; eixId: string | null; estat: string; embedding: unknown }[];
  refs: Set<string>;
}

async function carregaCtxPrograma(actor: Actor, programaId: string): Promise<CtxPrograma> {
  const [dossier, punts, permisos] = await Promise.all([
    carregarDossierPrograma(actor, programaId),
    prisma.programaPunt.findMany({
      where: { programaId, estat: { not: "DESCARTAT" } },
      orderBy: [{ ordre: "asc" }, { createdAt: "asc" }],
      select: { id: true, titol: true, resum: true, missatgeClau: true, ambits: true, eixId: true, estat: true, embedding: true },
    }),
    permisosFonts(actor),
  ]);
  return {
    actor,
    programaId,
    dossier,
    punts,
    permisos,
    info: { partit: P.nomPartit(), municipi: dossier.programa.espai?.nom ?? "el municipi", any: dossier.programa.eleccioAny },
    refs: new Set(punts.map((p) => p.id)),
  };
}

function mesuresAcceptadesPunt(ctx: CtxPrograma, puntId: string) {
  return ctx.dossier.elements.filter((e) => e.puntId === puntId && e.tipus === "MESURA" && e.estat === "ACCEPTAT");
}

function cobertura(ctx: CtxPrograma): ResultatsPrograma["coherencia"]["cobertura"] {
  return AMBITS_MUNICIPALS.map((a) => ({ ambit: a.key, label: a.label, punts: ctx.punts.filter((p) => p.ambits.includes(a.key)).length }));
}

function grupsPerEix(ctx: CtxPrograma): { eixId: string | null; nom: string; punts: CtxPrograma["punts"] }[] {
  const grups = ctx.dossier.programa.eixos.map((e) => ({ eixId: e.id as string | null, nom: e.nom, punts: ctx.punts.filter((p) => p.eixId === e.id) }));
  const sense = ctx.punts.filter((p) => !p.eixId || !ctx.dossier.programa.eixos.some((e) => e.id === p.eixId));
  if (sense.length) grups.push({ eixId: null, nom: "Sense eix", punts: sense });
  return grups.filter((g) => g.punts.length);
}

function liniaPuntPrograma(ctx: CtxPrograma, p: CtxPrograma["punts"][number], ambMesures = 6): string {
  const codi = ctx.dossier.punts.find((x) => x.id === p.id)?.codi ?? "";
  const mesures = mesuresAcceptadesPunt(ctx, p.id).slice(0, ambMesures).map((m) => `${(m.dades as { destacada?: boolean }).destacada ? "★" : ""}${linia(m.titol, 110)}`);
  return `- [${p.id}] ${codi} ${linia(p.titol, 140)} (${PUNT_ESTAT_LABEL[p.estat as keyof typeof PUNT_ESTAT_LABEL] ?? p.estat})${p.missatgeClau ? ` · «${linia(p.missatgeClau, 160)}»` : p.resum ? ` — ${linia(p.resum, 160)}` : ""}${mesures.length ? `\n    Mesures acceptades: ${mesures.join("; ")}` : ""}`;
}

const zContradiccio = z.object({ descripcio: zTxt(1000), puntIds: zIds });
const zAlineament = z.object({ puntId: z.string(), valoracio: z.enum(["ALINEAT", "PARCIAL", "DESALINEAT"]), comentari: zOpt(800) });

async function opCoherencia(ctx: CtxPrograma, emet: EmetPas): Promise<ResultatsPrograma["coherencia"]> {
  emet("Calculant la cobertura competencial i el pressupost…");
  const cob = cobertura(ctx);
  const puntIds = new Set(ctx.punts.map((p) => p.id));
  // Pressupost (determinista)
  let invMin = 0, invMax = 0, despMin = 0, despMax = 0, senseCost = 0, nAcc = 0;
  for (const e of ctx.dossier.elements) {
    if (e.tipus !== "MESURA" || e.estat !== "ACCEPTAT") continue;
    nAcc++;
    const c = importMesura(e.dades);
    if (!c.tipus) senseCost++;
    if (c.tipus === "INVERSIO") { invMin += c.min; invMax += c.max; }
    if (c.tipus === "DESPESA_CORRENT") { const f = c.anual ? 1 : 0.25; despMin += c.min * f; despMax += c.max * f; }
  }
  const pressupost = ctx.dossier.programa.dadesMunicipi?.pressupostTotal ?? null;
  const riscosDet: string[] = [];
  if (senseCost) riscosDet.push(`${senseCost} de ${nAcc} mesures acceptades no tenen el cost estimat.`);
  if (pressupost && pressupost > 0) {
    const anualMax = despMax + invMax / 4;
    const pct = (anualMax / pressupost) * 100;
    if (pct > 5) riscosDet.push(`El cost anual màxim estimat del programa (${formatEuros(anualMax)}, inversió prorratejada en 4 anys) equival al ${pct.toFixed(1)}% del pressupost municipal (${formatEuros(pressupost)}): cal justificar-ne el finançament.`);
  } else if (invMax + despMax > 0) {
    riscosDet.push("No consta el pressupost municipal a les dades del municipi: no es pot contrastar el cost del programa.");
  }
  const resumPressupost = `Mesures acceptades: ${nAcc} · Inversió total: ${formatEuros(invMin)}–${formatEuros(invMax)} · Despesa corrent anual: ${formatEuros(despMin)}–${formatEuros(despMax)} · Sense cost: ${senseCost}${pressupost ? ` · Pressupost municipal: ${formatEuros(pressupost)}` : ""}`;

  // Duplicats entre punts (determinista)
  const recDet: string[] = [];
  for (let i = 0; i < ctx.punts.length; i++) {
    for (let j = i + 1; j < ctx.punts.length; j++) {
      const a = ctx.punts[i], b = ctx.punts[j];
      if (jaccard(`${a.titol} ${a.resum ?? ""}`, `${b.titol} ${b.resum ?? ""}`) >= 0.5) {
        recDet.push(`Els punts «${a.titol}» i «${b.titol}» semblen solapar-se: valoreu fusionar-los o delimitar-ne l'abast.`);
      }
    }
  }
  const buits = cob.filter((c) => c.punts === 0);
  if (buits.length) recDet.push(`Àmbits competencials sense cap punt: ${buits.map((b) => b.label).join(", ")}.`);

  // LLM per eix
  const contradiccions: ResultatsPrograma["coherencia"]["contradiccions"] = [];
  const alineament = new Map<string, ResultatsPrograma["coherencia"]["alineament"][number]>();
  const riscosLLM: string[] = [];
  const recLLM: string[] = [];
  const perEix: string[] = [];
  for (const g of grupsPerEix(ctx)) {
    emet(`Analitzant l'eix «${g.nom}»…`);
    try {
      const marc = await blocProgramaMarc(ctx.permisos, ctx.refs, `${g.nom}. ${g.punts.map((p) => p.titol).join(". ")}`, 1800);
      const context = muntaContext([`=== EIX ===\n${g.nom}\n`, bloc("PUNTS", g.punts.map((p) => liniaPuntPrograma(ctx, p)), 7000), marc]);
      const out = await demanaJSON(
        ctx.actor.espai.id,
        system(ctx.info),
        `${context}\n\n${P.PROMPT_COHERENCIA_EIX}`,
        z.object({ contradiccions: z.array(z.unknown()).nullish(), alineament: z.array(z.unknown()).nullish(), riscos: z.array(z.unknown()).nullish(), recomanacions: z.array(z.unknown()).nullish() }),
        3000
      );
      for (const c of filtra(out.contradiccions, zContradiccio)) {
        const ids = c.puntIds.filter((id) => puntIds.has(id));
        contradiccions.push({ descripcio: c.descripcio, puntIds: ids });
      }
      for (const a of filtra(out.alineament, zAlineament)) {
        if (puntIds.has(a.puntId) && !alineament.has(a.puntId)) alineament.set(a.puntId, { puntId: a.puntId, valoracio: a.valoracio, comentari: a.comentari ?? "" });
      }
      const r = (out.riscos ?? []).filter((x): x is string => typeof x === "string").map((x) => tall(x, 400));
      const rc = (out.recomanacions ?? []).filter((x): x is string => typeof x === "string").map((x) => tall(x, 400));
      riscosLLM.push(...r);
      recLLM.push(...rc);
      perEix.push(`Eix «${g.nom}»: riscos: ${r.join(" | ") || "cap"}; recomanacions: ${rc.join(" | ") || "cap"}`);
    } catch (e) {
      logger.warn({ err: String(e), eix: g.nom }, "[programa-ia] Error analitzant un eix");
      emet(`No s'ha pogut analitzar l'eix «${g.nom}»; es continua amb la resta.`);
    }
  }

  emet("Fent la valoració global…");
  let global: { contradiccions: { descripcio: string; puntIds: string[] }[]; recomanacions: string[]; resum: string } = { contradiccions: [], recomanacions: [], resum: "" };
  try {
    const context = muntaContext([
      bloc("PUNTS", ctx.punts.map((p) => `- [${p.id}] ${linia(p.titol, 120)}${p.missatgeClau ? ` · «${linia(p.missatgeClau, 120)}»` : ""}`), 4000),
      bloc("ANÀLISI PER EIXOS", [...perEix, ...contradiccions.map((c) => `Contradicció: ${c.descripcio} (${c.puntIds.join(", ")})`)], 3500),
      `=== COBERTURA ===\nÀmbits sense punts: ${buits.map((b) => b.label).join(", ") || "cap"}\n`,
      `=== PRESSUPOST ===\n${resumPressupost}\n${riscosDet.join("\n")}\n`,
    ]);
    const out = await demanaJSON(
      ctx.actor.espai.id,
      system(ctx.info),
      `${context}\n\n${P.PROMPT_COHERENCIA_GLOBAL}`,
      z.object({ contradiccions: z.array(z.unknown()).nullish(), recomanacions: z.array(z.unknown()).nullish(), resum: z.string().nullish() }),
      2500
    );
    global = {
      contradiccions: filtra(out.contradiccions, zContradiccio).map((c) => ({ descripcio: c.descripcio, puntIds: c.puntIds.filter((id) => puntIds.has(id)) })),
      recomanacions: (out.recomanacions ?? []).filter((x): x is string => typeof x === "string").map((x) => tall(x, 400)),
      resum: tall(out.resum ?? "", 2000),
    };
  } catch (e) {
    logger.warn({ err: String(e) }, "[programa-ia] Error en la valoració global de coherència");
  }

  const unics = (l: string[], max: number) => Array.from(new Set(l.filter(Boolean))).slice(0, max);
  const resultat: ResultatsPrograma["coherencia"] = {
    contradiccions: contradiccions.concat(global.contradiccions).slice(0, 20),
    alineament: ctx.punts.filter((p) => alineament.has(p.id)).map((p) => alineament.get(p.id)!),
    riscosPressupostaris: unics(riscosDet.concat(riscosLLM), 15),
    cobertura: cob,
    recomanacions: unics(global.recomanacions.concat(recDet, recLLM), 15),
    resum: global.resum || `Programa amb ${ctx.punts.length} punts actius i ${nAcc} mesures acceptades. ${buits.length ? `${buits.length} àmbits competencials sense cobertura.` : "Tots els àmbits competencials tenen algun punt."} ${resumPressupost}.`,
  };
  emet("Desant l'anàlisi de coherència…");
  await desarAnalisiPrograma(ctx.programaId, { ...resultat, generatAt: new Date().toISOString() });
  return resultat;
}

function blocProgramaPerEixos(ctx: CtxPrograma, max: number): string {
  const linies: string[] = [];
  for (const g of grupsPerEix(ctx)) {
    linies.push(`## ${g.nom}`);
    for (const p of g.punts) linies.push(liniaPuntPrograma(ctx, p, 4));
  }
  return bloc("PROGRAMA", linies, max);
}

function blocCapcalera(ctx: CtxPrograma): string {
  const pr = ctx.dossier.programa;
  const dm = pr.dadesMunicipi;
  return bloc(
    "PROGRAMA ELECTORAL",
    [
      `Títol: ${pr.titol}${pr.lema ? ` — «${pr.lema}»` : ""}`,
      `Municipi: ${ctx.info.municipi} · Eleccions ${pr.eleccioAny}`,
      pr.capLlistaNom ? `Cap de llista: ${pr.capLlistaNom}` : "",
      dm?.poblacio ? `Població: ${dm.poblacio}` : "",
      dm?.partitGovern ? `Partit al govern: ${dm.partitGovern}` : "",
      dm?.notes ? `Notes del municipi: ${linia(dm.notes, 400)}` : "",
    ],
    1200
  );
}

async function opResumExecutiu(ctx: CtxPrograma, emet: EmetPas): Promise<ResultatsPrograma["resum_executiu"]> {
  emet("Llegint els punts i les mesures acceptades…");
  const context = muntaContext([blocCapcalera(ctx), blocProgramaPerEixos(ctx, 10_000)]);
  emet("Redactant el resum executiu…");
  return { text: treuRefs(await demanaText(ctx.actor.espai.id, system(ctx.info, P.PROMPT_RESUM_EXECUTIU), context, 2500)) };
}

async function opIntroduccio(ctx: CtxPrograma, emet: EmetPas): Promise<ResultatsPrograma["introduccio"]> {
  emet("Llegint els grans compromisos del programa…");
  const context = muntaContext([blocCapcalera(ctx), blocProgramaPerEixos(ctx, 9_000)]);
  emet("Redactant la carta del cap de llista…");
  return { text: treuRefs(await demanaText(ctx.actor.espai.id, system(ctx.info, P.PROMPT_INTRODUCCIO), context, 2000)) };
}

function vectorDe(v: unknown): number[] | null {
  return Array.isArray(v) && v.length > 0 && typeof v[0] === "number" ? (v as number[]) : null;
}

async function opClassificarIdees(ctx: CtxPrograma, emet: EmetPas): Promise<ResultatsPrograma["classificar_idees"]> {
  const idees = await prisma.programaElement.findMany({
    where: { programaId: ctx.programaId, tipus: "IDEA", puntId: null, estat: { in: ["PENDENT", "EN_CURS"] }, confidencial: false },
    orderBy: { createdAt: "asc" },
    take: 150,
    select: { id: true, titol: true, contingut: true },
  });
  if (!idees.length) {
    emet("La safata d'idees és buida.");
    return { assignacions: [] };
  }
  if (!ctx.punts.length) {
    emet("El programa encara no té punts.");
    return { assignacions: idees.map((i) => ({ elementId: i.id, titol: i.titol, puntId: null, puntTitol: null, score: 0 })) };
  }
  const titolPunt = new Map(ctx.punts.map((p) => [p.id, p.titol]));
  const textPunt = (p: CtxPrograma["punts"][number]) => `${p.titol}. ${p.resum ?? ""} ${p.missatgeClau ?? ""}`;
  const textIdea = (i: (typeof idees)[number]) => `${i.titol}. ${i.contingut ?? ""}`.slice(0, 1000);

  // 1) Similitud semàntica (embeddings) amb caiguda a similitud lèxica
  let millors: { idea: (typeof idees)[number]; puntId: string | null; score: number }[] = [];
  let semantic = true;
  emet(`Comparant ${idees.length} idees amb els punts del programa…`);
  try {
    const vecPunts: { id: string; v: number[] }[] = [];
    for (const p of ctx.punts) vecPunts.push({ id: p.id, v: vectorDe(p.embedding) ?? (await generateEmbedding(textPunt(p))) });
    for (let i = 0; i < idees.length; i++) {
      if (i > 0 && i % 25 === 0) emet(`Comparant idees… (${i}/${idees.length})`);
      const v = await generateEmbedding(textIdea(idees[i]));
      let best: { id: string | null; s: number } = { id: null, s: 0 };
      for (const vp of vecPunts) {
        const s = cosineSimilarity(v, vp.v);
        if (s > best.s) best = { id: vp.id, s };
      }
      millors.push({ idea: idees[i], puntId: best.id, score: best.s });
    }
  } catch (e) {
    logger.warn({ err: String(e) }, "[programa-ia] Embeddings no disponibles; classificació lèxica");
    semantic = false;
    millors = idees.map((idea) => {
      const ti = new Set(tokens(textIdea(idea)));
      let best: { id: string | null; s: number } = { id: null, s: 0 };
      for (const p of ctx.punts) {
        const tp = new Set(tokens(textPunt(p)));
        let inter = 0;
        ti.forEach((t) => { if (tp.has(t)) inter++; });
        const s = ti.size && tp.size ? inter / Math.min(ti.size, tp.size) : 0;
        if (s > best.s) best = { id: p.id, s };
      }
      return { idea, puntId: best.id, score: best.s };
    });
  }
  const LLINDAR_ALT = semantic ? 0.6 : 0.5;
  const LLINDAR_BAIX = semantic ? 0.45 : 0.25;

  // 2) Les dubtoses, al LLM
  const dubtoses = millors.filter((m) => m.score < LLINDAR_ALT).slice(0, 60);
  const llm = new Map<string, string | null>();
  if (dubtoses.length) {
    emet(`Classificant amb l'assistent ${dubtoses.length} idees dubtoses…`);
    try {
      const context = muntaContext([
        bloc("PUNTS", ctx.punts.map((p) => `- [${p.id}] ${linia(p.titol, 140)}${p.resum ? ` — ${linia(p.resum, 140)}` : ""}`), 5000),
        bloc("IDEES", dubtoses.map((d) => `- [${d.idea.id}] ${linia(d.idea.titol, 160)}${d.idea.contingut ? `: ${linia(d.idea.contingut, 140)}` : ""}`), 6500),
      ]);
      const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.PROMPT_CLASSIFICAR_IDEES}`, z.object({ assignacions: z.array(z.unknown()) }), 3000);
      for (const a of filtra(out.assignacions, z.object({ elementId: z.string(), puntId: z.string().nullish() }))) {
        llm.set(a.elementId, a.puntId && titolPunt.has(a.puntId) ? a.puntId : null);
      }
    } catch (e) {
      logger.warn({ err: String(e) }, "[programa-ia] Classificació LLM fallida; s'usa la similitud");
    }
  }

  const arrod = (n: number) => Math.round(n * 100) / 100;
  return {
    assignacions: millors.map((m) => {
      let puntId: string | null = m.puntId;
      let score = m.score;
      if (m.score < LLINDAR_ALT) {
        if (llm.has(m.idea.id)) {
          puntId = llm.get(m.idea.id) ?? null;
          score = puntId ? Math.max(m.puntId === puntId ? m.score : 0, 0.5) : m.score;
        } else if (m.score < LLINDAR_BAIX) {
          puntId = null;
        }
      }
      return { elementId: m.idea.id, titol: m.idea.titol, puntId, puntTitol: puntId ? titolPunt.get(puntId) ?? null : null, score: arrod(score) };
    }),
  };
}

const zPuntNou = z.object({ titol: zTxt(200), resum: zOpt(500), eixNom: zOpt(120), ambits: zIds, motiu: zOpt(800) });

async function opProposarPunts(ctx: CtxPrograma, emet: EmetPas): Promise<ResultatsPrograma["proposar_punts"]> {
  emet("Calculant la cobertura competencial…");
  const cob = cobertura(ctx);
  const buits = cob.filter((c) => c.punts === 0);
  emet("Consultant el programa marc…");
  const marc = await blocProgramaMarc(ctx.permisos, ctx.refs, buits.map((b) => b.label).join(". ") || ctx.punts.map((p) => p.titol).join(". "), 3000);
  const context = muntaContext([
    blocCapcalera(ctx),
    bloc("EIXOS", ctx.dossier.programa.eixos.map((e) => `- ${e.nom}${e.descripcio ? `: ${linia(e.descripcio, 150)}` : ""}`), 1200),
    bloc("PUNTS EXISTENTS", ctx.punts.map((p) => `- ${linia(p.titol, 140)} [${p.ambits.join(", ")}]`), 3500),
    bloc("COBERTURA", cob.map((c) => `- ${c.ambit} (${c.label}): ${c.punts} punts`), 2000),
    marc,
  ]);
  emet("Proposant punts nous…");
  const out = await demanaJSON(ctx.actor.espai.id, system(ctx.info), `${context}\n\n${P.PROMPT_PROPOSAR_PUNTS}`, z.object({ punts: z.array(z.unknown()) }), 2500);
  const ambitsValids = new Set(AMBITS_MUNICIPALS.map((a) => a.key));
  const eixos = ctx.dossier.programa.eixos;
  const punts: ResultatsPrograma["proposar_punts"]["punts"] = [];
  for (const p of filtra(out.punts, zPuntNou).slice(0, 8)) {
    if (ctx.punts.map((x) => x.titol).concat(punts.map((x) => x.titol)).some((t) => jaccard(t, p.titol) >= 0.6)) continue;
    const eix = p.eixNom ? eixos.find((e) => normalitza(e.nom) === normalitza(p.eixNom!)) : undefined;
    punts.push({
      titol: p.titol,
      resum: p.resum ?? "",
      eixNom: eix?.nom ?? null,
      ambits: Array.from(new Set(p.ambits.filter((a) => ambitsValids.has(a)))),
      motiu: p.motiu ?? "",
    });
  }
  return { punts };
}

/** Executa una operació IA sobre el programa sencer. */
export async function executarOperacioPrograma<O extends OperacioPrograma>(
  actor: Actor,
  programaId: string,
  operacio: O,
  params: Record<string, unknown> = {},
  emet: EmetPas = () => {}
): Promise<ResultatsPrograma[O]> {
  void params; // cap operació de programa té paràmetres de moment (contracte: Record<string, never>)
  if (!esOperacioPrograma(operacio)) throw new ProgramaError(`Operació desconeguda: ${String(operacio)}`, "BAD_INPUT");
  await exigeixIA(actor, programaId);
  emet("Llegint el programa…");
  const ctx = await carregaCtxPrograma(actor, programaId);
  let r: unknown;
  switch (operacio as OperacioPrograma) {
    case "coherencia": r = await opCoherencia(ctx, emet); break;
    case "resum_executiu": r = await opResumExecutiu(ctx, emet); break;
    case "introduccio": r = await opIntroduccio(ctx, emet); break;
    case "classificar_idees": r = await opClassificarIdees(ctx, emet); break;
    case "proposar_punts": r = await opProposarPunts(ctx, emet); break;
    default: throw new ProgramaError(`Operació desconeguda: ${String(operacio)}`, "BAD_INPUT");
  }
  return r as ResultatsPrograma[O];
}

export function esOperacioPunt(op: unknown): op is OperacioPunt {
  return typeof op === "string" && Object.prototype.hasOwnProperty.call(OPERACIONS_PUNT, op);
}

export function esOperacioPrograma(op: unknown): op is OperacioPrograma {
  return typeof op === "string" && Object.prototype.hasOwnProperty.call(OPERACIONS_PROGRAMA, op);
}

/**
 * Resposta NDJSON per a la UI (lib/hooks-programa.ts → executaIA):
 * {type:"step",message} … {type:"done",resultat} | {type:"error",error}.
 */
export function respostaNDJSON(run: (emet: EmetPas) => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let tancat = false;
      const envia = (o: object) => {
        if (tancat) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(o)}
`));
        } catch {
          tancat = true; // el client ha tancat la connexió
        }
      };
      try {
        const resultat = await run((message) => envia({ type: "step", message }));
        envia({ type: "done", resultat });
      } catch (e) {
        if (e instanceof ProgramaError) {
          envia({ type: "error", error: e.message });
        } else {
          const msg = e instanceof Error ? e.message : String(e);
          logger.error({ err: msg, stack: e instanceof Error ? e.stack : undefined }, "[programa-ia] Error executant l'operació");
          envia({ type: "error", error: `L'assistent IA no ha pogut completar l'operació: ${msg.slice(0, 200)}` });
        }
      } finally {
        try { controller.close(); } catch { /* ja tancat */ }
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
    },
  });
}

/** Resum numèric d'un resultat per a l'activitat/auditoria (mai contingut). */
export function resumResultatIA(resultat: unknown): Record<string, unknown> {
  if (!resultat || typeof resultat !== "object") return {};
  const r = resultat as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of ["suggeriments", "grups", "buits", "contradiccions", "assignacions", "punts", "acords"]) {
    if (Array.isArray(r[k])) out[k] = (r[k] as unknown[]).length;
  }
  if (typeof r.text === "string") out.paraules = comptaParaules(r.text);
  return out;
}
