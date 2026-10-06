/**
 * Anàlisi IA de les sessions — feines de fons. NOMÉS servidor.
 *
 *   Disparador automàtic: quan una transcripció pròpia passa a COMPLETAT (i, si
 *   s'ha encuat la revisió amb Qwen, quan aquesta acaba), s'avalua la sessió
 *   (decideixAuto, lib/parlament-plens-ia-pipeline.ts): si tots els vídeos estan
 *   transcrits i no hi ha cap revisió en curs, s'encua una ParlamentAnalisiFeina
 *   (Ple i comissions activats per defecte; configurable per espai).
 *   També a mà («Analitza amb IA» / «Refés» a la sessió) i en bloc
 *   (Configuració: plens, comissions, transversal i seguiment de compromisos).
 *
 *   PENDENT → EN_CURS (dossier → model d'IA de l'espai, ús ANALISI: RunPod/Qwen,
 *   Anthropic, DeepSeek o Ollama; per trossos si la sessió no hi cap) → COMPLETAT
 *   (proposta en QUARANTENA) | ERROR | CANCELLAT.
 *
 * Límit: PARLAMENT_ANALISI_MAX_DIA (40) anàlisis de sessió cada 24 h per espai
 * (o `analisiConfig.maxDia`). Concurrència: PARLAMENT_ANALISI_CONCURRENCIA (1).
 * Cua en memòria + bloqueig a la BD (`bloquejatFins`).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { decretsLLMXat, decretsTimeoutMs, pressupostCaracters, resolProveidor, type XatMissatge } from "./runpod-llm";
import { preferenciesIaParlament } from "./parlament-espai-db";
import { carregaDossier } from "./parlament-plens-dossier-server";
import { contextDossier, enriqueixAmbDossier, partsDossier, refsDossier } from "./parlament-plens-dossier";
import { normalitzaContingut, validarContingut, type AnalisiSessio, type ConfigAnalisi, type FaseAnalisi, type FeinaDTO, type MetriquesSessio } from "./parlament-plens-ia";
import {
  decideixAuto,
  dinsLimitDiari,
  ESTATS_FEINA_ACTIUS,
  fusionaParcials,
  llegeixConfigAnalisi,
  promptCorreccio,
  promptSistema,
  promptUsuariSessio,
  type MotiuAuto,
} from "./parlament-plens-ia-pipeline";
import { crearProposta } from "./parlament-plens-ia-server";

const BLOQUEIG_MS = 30 * 60_000;
const MAX_SORTIDA = 12_000;
const MAX_INTENTS = 3;

export type AmbitAnalisi = "PLE" | "COMISSIONS";
export const ambitSessio = (organCodi: string): AmbitAnalisi => (organCodi === "46" ? "PLE" : "COMISSIONS");

// ─── Configuració ─────────────────────────────────────────────────────────────

export async function configAnalisi(espaiId: string): Promise<ConfigAnalisi> {
  const e = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { analisiConfig: true } });
  return llegeixConfigAnalisi(e?.analisiConfig, process.env);
}

export async function desaConfigAnalisi(espaiId: string, dades: { auto?: Partial<ConfigAnalisi["auto"]>; maxDia?: number | null }): Promise<ConfigAnalisi> {
  const actual = await configAnalisi(espaiId);
  const e = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { analisiConfig: true } });
  const raw = (e?.analisiConfig && typeof e.analisiConfig === "object" ? (e.analisiConfig as Record<string, unknown>) : {}) as Record<string, unknown>;
  const nou: Record<string, unknown> = { ...raw, auto: { ...actual.auto, ...(dades.auto ?? {}) } };
  if (dades.maxDia === null) delete nou.maxDia;
  else if (typeof dades.maxDia === "number") nou.maxDia = dades.maxDia;
  await prisma.espaiParlamentari.update({ where: { id: espaiId }, data: { analisiConfig: nou as Prisma.InputJsonValue } });
  return configAnalisi(espaiId);
}

/** Proveïdor d'IA que es farà servir (ús ANALISI de l'espai). */
export async function proveidorAnalisi(espaiId: string) {
  const pref = (await preferenciesIaParlament(espaiId)).ANALISI;
  return { pref, prov: resolProveidor(pref, "DECRETS") };
}

// ─── Avaluació i encuament ────────────────────────────────────────────────────

async function estatSessio(espaiId: string, sessioId: string) {
  const s = await prisma.parlamentSessio.findFirst({
    where: { id: sessioId, espaiId },
    select: {
      id: true, organCodi: true,
      videos: { select: { transcripcioIa: { select: { id: true, estat: true, revisioEstat: true, revisioVersio: true, completatAt: true } } } },
    },
  });
  if (!s) return null;
  const transcripcions = s.videos.map((v) => v.transcripcioIa).filter((t): t is NonNullable<typeof t> => !!t);
  const [activa, darrera, darreraAuto] = await Promise.all([
    prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, sessioId, fase: "SESSIO", estat: { in: [...ESTATS_FEINA_ACTIUS] } }, select: { id: true } }),
    prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, sessioId, fase: "SESSIO", estat: "COMPLETAT" }, orderBy: { acabatAt: "desc" }, select: { signatura: true } }),
    // L'automàtic tampoc no repeteix una versió que ha fallat o s'ha cancel·lat (els errors transitoris ja es reintenten)
    prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, sessioId, fase: "SESSIO", estat: { in: ["COMPLETAT", "ERROR", "CANCELLAT"] } }, orderBy: { updatedAt: "desc" }, select: { signatura: true } }),
  ]);
  return { s, transcripcions, feinaActiva: !!activa, darreraSignatura: darrera?.signatura ?? null, darreraSignaturaAuto: darreraAuto?.signatura ?? null };
}

/**
 * Avalua una sessió i, si toca, n'encua l'anàlisi. `manual`: no depèn de la
 * configuració automàtica; `forca`: també si la versió ja s'ha analitzat.
 */
export async function avaluaSessio(
  espaiId: string,
  sessioId: string,
  opts: { manual?: boolean; forca?: boolean; origen?: "AUTO" | "MANUAL" | "LOT"; disparadaPer?: string | null; config?: ConfigAnalisi } = {}
): Promise<{ encuada: boolean; motiu: MotiuAuto; feinaId?: string }> {
  const e = await estatSessio(espaiId, sessioId);
  if (!e) return { encuada: false, motiu: "SENSE_TRANSCRIPCIO" };
  const config = opts.config ?? (await configAnalisi(espaiId));
  const d = decideixAuto({
    ambit: ambitSessio(e.s.organCodi), config, transcripcions: e.transcripcions, feinaActiva: e.feinaActiva,
    darreraSignatura: opts.manual ? e.darreraSignatura : e.darreraSignaturaAuto, manual: opts.manual, forca: opts.forca,
  });
  if (d.accio !== "ENCUA") return { encuada: false, motiu: d.motiu };
  const f = await prisma.parlamentAnalisiFeina.create({
    data: { espaiId, sessioId, fase: "SESSIO", ambit: ambitSessio(e.s.organCodi), origen: opts.origen ?? "AUTO", signatura: d.signatura, disparadaPer: opts.disparadaPer ?? null },
  });
  posaACua(f.id);
  return { encuada: true, motiu: d.motiu, feinaId: f.id };
}

/**
 * «Analitza amb IA» / «Refés» d'una sessió. Si no té transcripció pròpia però sí
 * la del Parlament, s'analitza aquesta (el dossier i la proposta ho marquen).
 */
export async function encuaSessioManual(espaiId: string, sessioId: string, opts: { forca?: boolean; disparadaPer?: string | null } = {}): Promise<{ encuada: boolean; motiu: MotiuAuto; feinaId?: string }> {
  const r = await avaluaSessio(espaiId, sessioId, { manual: true, forca: opts.forca, origen: "MANUAL", disparadaPer: opts.disparadaPer });
  if (r.encuada || r.motiu !== "SENSE_TRANSCRIPCIO") return r;
  const s = await prisma.parlamentSessio.findFirst({
    where: { id: sessioId, espaiId },
    select: { organCodi: true, _count: { select: { torns: true } }, videos: { select: { _count: { select: { intervencions: true } } } } },
  });
  if (!s || (!s._count.torns && !s.videos.some((v) => v._count.intervencions > 0))) return r;
  const activa = await prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, sessioId, fase: "SESSIO", estat: { in: [...ESTATS_FEINA_ACTIUS] } }, select: { id: true } });
  if (activa) return { encuada: false, motiu: "JA_EN_CUA" };
  const f = await prisma.parlamentAnalisiFeina.create({
    data: { espaiId, sessioId, fase: "SESSIO", ambit: ambitSessio(s.organCodi), origen: "MANUAL", signatura: "OFICIAL", disparadaPer: opts.disparadaPer ?? null },
  });
  posaACua(f.id);
  return { encuada: true, motiu: "LLEST", feinaId: f.id };
}

/** Disparador: una transcripció pròpia ha acabat (o n'ha acabat la revisió amb Qwen). */
export async function despresDeTranscripcio(transcripcioId: string): Promise<void> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id: transcripcioId }, select: { espaiId: true, video: { select: { sessioId: true } } } });
  if (!t?.video.sessioId) return;
  if (!(await proveidorAnalisi(t.espaiId)).prov) return;
  const r = await avaluaSessio(t.espaiId, t.video.sessioId, { origen: "AUTO" });
  if (r.encuada) logger.info({ sessioId: t.video.sessioId, feinaId: r.feinaId }, "[parlament-analisi] Anàlisi IA automàtica encuada");
}

/** Escombrada (font horària): sessions amb transcripció pròpia acabada els darrers dies sense anàlisi d'aquella versió. */
export async function escombraAuto(espaiId: string, dies = 14): Promise<number> {
  const config = await configAnalisi(espaiId);
  if (!config.auto.ple && !config.auto.comissions) return 0;
  if (!(await proveidorAnalisi(espaiId)).prov) return 0;
  const rows = await prisma.parlamentTranscripcioIa.findMany({
    where: { espaiId, estat: "COMPLETAT", completatAt: { gte: new Date(Date.now() - dies * 86_400_000) } },
    select: { video: { select: { sessioId: true } } },
  });
  const sessions = Array.from(new Set(rows.map((r) => r.video.sessioId).filter((x): x is string => !!x)));
  let n = 0;
  for (const sid of sessions) if ((await avaluaSessio(espaiId, sid, { origen: "AUTO", config })).encuada) n++;
  return n;
}

/** «Analitza tots els plens transcrits» / «Analitza les comissions»: les sessions de l'àmbit amb transcripció i sense anàlisi d'aquella versió. */
export async function encuaLotAnalisi(espaiId: string, ambit: AmbitAnalisi, opts: { disparadaPer?: string | null; refes?: boolean; max?: number } = {}): Promise<{ encuades: number; candidates: number }> {
  const rows = await prisma.parlamentTranscripcioIa.findMany({
    where: { espaiId, estat: "COMPLETAT", video: { sessio: ambit === "PLE" ? { organCodi: "46" } : { organCodi: { not: "46" } } } },
    select: { video: { select: { sessioId: true, sessio: { select: { data: true } } } } },
  });
  const perSessio = new Map<string, number>();
  for (const r of rows) if (r.video.sessioId && r.video.sessio) perSessio.set(r.video.sessioId, r.video.sessio.data.getTime());
  const ordenades = Array.from(perSessio.entries()).sort((a, b) => b[1] - a[1]).slice(0, opts.max ?? 2000);
  const config = await configAnalisi(espaiId);
  let encuades = 0;
  for (const [sid] of ordenades) {
    const r = await avaluaSessio(espaiId, sid, { manual: true, forca: opts.refes, origen: "LOT", disparadaPer: opts.disparadaPer, config });
    if (r.encuada) encuades++;
  }
  return { encuades, candidates: ordenades.length };
}

/** Transversal (MULTI) o seguiment de compromisos (SEGUIMENT). */
export async function encuaFaseEspai(espaiId: string, fase: "MULTI" | "SEGUIMENT", disparadaPer?: string | null): Promise<{ feinaId: string | null; motiu: string | null }> {
  const activa = await prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, fase, estat: { in: [...ESTATS_FEINA_ACTIUS] } }, select: { id: true } });
  if (activa) return { feinaId: activa.id, motiu: "Ja n'hi ha una a la cua o en curs" };
  if (fase === "MULTI") {
    const n = await prisma.parlamentAnalisiProposta.count({ where: { espaiId, fase: "SESSIO", estat: "ACCEPTADA" } });
    if (n < 2) return { feinaId: null, motiu: "Calen almenys dues sessions amb l'anàlisi acceptada" };
  } else {
    const n = await prisma.parlamentCompromis.count({ where: { espaiId, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] } } });
    if (!n) return { feinaId: null, motiu: "No hi ha compromisos pendents de verificar" };
  }
  const f = await prisma.parlamentAnalisiFeina.create({ data: { espaiId, fase, origen: "MANUAL", disparadaPer: disparadaPer ?? null } });
  posaACua(f.id);
  return { feinaId: f.id, motiu: null };
}

export async function cancellaFeines(espaiId: string, filtre: { feinaId?: string; sessioId?: string; ambit?: AmbitAnalisi; fase?: FaseAnalisi } = {}): Promise<number> {
  const where: Prisma.ParlamentAnalisiFeinaWhereInput = {
    espaiId, estat: { in: [...ESTATS_FEINA_ACTIUS] },
    ...(filtre.feinaId ? { id: filtre.feinaId } : {}),
    ...(filtre.sessioId ? { sessioId: filtre.sessioId } : {}),
    ...(filtre.ambit ? { ambit: filtre.ambit } : {}),
    ...(filtre.fase ? { fase: filtre.fase } : {}),
  };
  const ids = (await prisma.parlamentAnalisiFeina.findMany({ where, select: { id: true } })).map((x) => x.id);
  if (!ids.length) return 0;
  await prisma.parlamentAnalisiFeina.updateMany({ where: { id: { in: ids } }, data: { estat: "CANCELLAT", pas: null, acabatAt: new Date() } });
  for (const id of ids) {
    cua.controls.get(id)?.abort();
    cua.pendents = cua.pendents.filter((x) => x !== id);
  }
  return ids.length;
}

// ─── Cua ──────────────────────────────────────────────────────────────────────

type EstatCua = { pendents: string[]; enCurs: Set<string>; controls: Map<string, AbortController>; timer: ReturnType<typeof setTimeout> | null };
const G = globalThis as unknown as { __parlamentAnalisiCua?: EstatCua };
const cua: EstatCua = (G.__parlamentAnalisiCua ??= { pendents: [], enCurs: new Set(), controls: new Map(), timer: null });

function concurrencia(): number {
  const v = parseInt(process.env.PARLAMENT_ANALISI_CONCURRENCIA ?? "", 10);
  return Number.isFinite(v) && v > 0 ? Math.min(8, v) : 1;
}

function bombeja(): void {
  while (cua.enCurs.size < concurrencia() && cua.pendents.length) {
    const id = cua.pendents.shift()!;
    if (cua.enCurs.has(id)) continue;
    cua.enCurs.add(id);
    processaFeina(id)
      .catch((err) => logger.error({ err, id }, "[parlament-analisi] Error inesperat"))
      .finally(() => {
        cua.enCurs.delete(id);
        bombeja();
      });
  }
}

function posaACua(id: string): void {
  if (!cua.pendents.includes(id) && !cua.enCurs.has(id)) cua.pendents.push(id);
  bombeja();
}

/** Reprèn més tard (límit diari assolit). */
function programaRepresa(): void {
  if (cua.timer) return;
  cua.timer = setTimeout(() => {
    cua.timer = null;
    void reprenFeines().catch(() => null);
  }, 30 * 60_000);
  cua.timer.unref?.();
}

export async function reprenFeines(espaiId?: string): Promise<number> {
  const rows = await prisma.parlamentAnalisiFeina.findMany({
    where: { estat: { in: [...ESTATS_FEINA_ACTIUS] }, ...(espaiId ? { espaiId } : {}), OR: [{ bloquejatFins: null }, { bloquejatFins: { lt: new Date() } }] },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  rows.forEach((r) => posaACua(r.id));
  return rows.length;
}

let arrencat = false;
export async function startAnalisiWorker(): Promise<void> {
  if (arrencat) return;
  arrencat = true;
  await prisma.parlamentAnalisiFeina.updateMany({ where: { bloquejatFins: { not: null } }, data: { bloquejatFins: null } }).catch(() => null);
  const n = await reprenFeines().catch(() => 0);
  if (n) logger.info({ n }, "[parlament-analisi] Anàlisis represes");
}

// ─── Procés ───────────────────────────────────────────────────────────────────

class Cancellada extends Error {}

async function fetes24h(espaiId: string): Promise<number> {
  return prisma.parlamentAnalisiFeina.count({ where: { espaiId, estat: { in: ["COMPLETAT", "EN_CURS"] }, fase: "SESSIO", iniciatAt: { gte: new Date(Date.now() - 86_400_000) } } });
}

async function processaFeina(id: string): Promise<void> {
  const ara = new Date();
  const f0 = await prisma.parlamentAnalisiFeina.findUnique({ where: { id }, select: { espaiId: true, fase: true, estat: true } });
  if (!f0 || !(ESTATS_FEINA_ACTIUS as readonly string[]).includes(f0.estat)) return;
  if (f0.fase === "SESSIO") {
    const cfg = await configAnalisi(f0.espaiId);
    if (!dinsLimitDiari(await fetes24h(f0.espaiId), cfg.maxDia)) {
      await prisma.parlamentAnalisiFeina.update({ where: { id }, data: { pas: `Límit diari assolit (${cfg.maxDia} anàlisis cada 24 h): es reprendrà més tard` } }).catch(() => null);
      programaRepresa();
      return;
    }
  }
  const presa = await prisma.parlamentAnalisiFeina.updateMany({
    where: { id, estat: { in: [...ESTATS_FEINA_ACTIUS] }, OR: [{ bloquejatFins: null }, { bloquejatFins: { lt: ara } }] },
    data: { bloquejatFins: new Date(ara.getTime() + BLOQUEIG_MS), estat: "EN_CURS", iniciatAt: ara, progres: 1, pas: "Preparant el dossier", error: null, intents: { increment: 1 } },
  });
  if (!presa.count) return;
  const ctrl = new AbortController();
  cua.controls.set(id, ctrl);
  const f = await prisma.parlamentAnalisiFeina.findUniqueOrThrow({ where: { id } });
  const actualitza = (data: Prisma.ParlamentAnalisiFeinaUpdateInput) =>
    prisma.parlamentAnalisiFeina.updateMany({ where: { id, estat: "EN_CURS" }, data: { ...data, bloquejatFins: new Date(Date.now() + BLOQUEIG_MS) } as Prisma.ParlamentAnalisiFeinaUpdateManyMutationInput }).catch(() => null);
  const comprova = async () => {
    if (ctrl.signal.aborted || (await prisma.parlamentAnalisiFeina.findUnique({ where: { id }, select: { estat: true } }))?.estat !== "EN_CURS") throw new Cancellada();
  };
  try {
    const { pref, prov } = await proveidorAnalisi(f.espaiId);
    if (!prov) throw new Error("Cap proveïdor d'IA configurat (Configuració → Model d'IA)");
    const espai = await prisma.espaiParlamentari.findUniqueOrThrow({ where: { id: f.espaiId } });
    const grupPropi = (await prisma.parlamentGrup.findFirst({ where: { espaiId: f.espaiId, propi: true }, select: { nom: true } }))?.nom ?? espai.grupPropi ?? null;
    const crida = async (fase: FaseAnalisi, missatges: XatMissatge[]) =>
      decretsLLMXat(promptSistema(fase, grupPropi), missatges, {
        preferit: pref, us: "DECRETS", maxTokens: MAX_SORTIDA, temperature: 0.2, json: true, timeoutMs: decretsTimeoutMs(), signal: ctrl.signal,
      });
    /** Crida + normalització; si no és vàlid, un segon intent amb la llista d'errors */
    const analitza = async <F extends FaseAnalisi>(fase: F, user: string, ctx: Parameters<typeof normalitzaContingut>[2]) => {
      const r1 = await crida(fase, [{ role: "user", content: user }]);
      const n1 = normalitzaContingut(fase, r1.text, ctx);
      if (n1.ok) return { data: n1.data, model: r1.model };
      await comprova();
      const r2 = await crida(fase, [{ role: "user", content: user }, { role: "assistant", content: r1.text.slice(0, 60_000) }, { role: "user", content: promptCorreccio(n1.errors) }]);
      const n2 = normalitzaContingut(fase, r2.text, ctx);
      if (n2.ok) return { data: n2.data, model: r2.model };
      throw new Error(`La resposta del model no compleix l'esquema:\n${n2.errors}`.slice(0, 1000));
    };
    const pressupost = Math.min(pressupostCaracters(prov.id, MAX_SORTIDA), parseInt(process.env.PARLAMENT_ANALISI_MAX_CARACTERS ?? "", 10) || 350_000);

    if (f.fase === "SESSIO") {
      if (!f.sessioId) throw new Error("Feina sense sessió");
      const d = await carregaDossier(espai, f.sessioId);
      if (!d) throw new Error("Sessió no trobada");
      if (!d.intervencions.length) throw new Error(d.font.avis ?? "La sessió no té transcripció amb text");
      const parts = partsDossier(d, pressupost);
      const ctx = contextDossier(d);
      const parcials: AnalisiSessio[] = [];
      let model = prov.model;
      for (let i = 0; i < parts.length; i++) {
        await comprova();
        await actualitza({ pas: parts.length > 1 ? `Analitzant la part ${i + 1} de ${parts.length} amb ${prov.model}` : `Analitzant amb ${prov.model}`, progres: Math.max(2, Math.round((i / parts.length) * 90)), model: prov.model });
        const r = await analitza("SESSIO", promptUsuariSessio(parts[i], i + 1, parts.length), ctx);
        parcials.push(r.data as AnalisiSessio);
        model = r.model;
      }
      await comprova();
      const final = enriqueixAmbDossier(fusionaParcials(parcials), d);
      const p = await crearProposta({
        espaiId: f.espaiId, fase: "SESSIO", sessioId: f.sessioId, contingut: final, origen: f.origen === "AUTO" ? "AUTO" : "MANUAL",
        autorId: f.disparadaPer, model, font: d.font.principal, calculat: d.metriques as MetriquesSessio,
        notes: [d.font.avis, parts.length > 1 ? `Sessió llarga: analitzada en ${parts.length} parts.` : null].filter(Boolean).join(" ") || null,
        ctx, refs: refsDossier(d),
      });
      await prisma.parlamentAnalisiFeina.updateMany({ where: { id, estat: "EN_CURS" }, data: { estat: "COMPLETAT", progres: 100, pas: null, propostaId: p.id, model, acabatAt: new Date() } });
      return;
    }

    // MULTI / SEGUIMENT: a partir de les anàlisis acceptades i els compromisos
    await actualitza({ pas: "Recollint les anàlisis acceptades", progres: 5, model: prov.model });
    const text = await dossierEspai(f.espaiId, f.fase as "MULTI" | "SEGUIMENT", pressupost);
    await comprova();
    await actualitza({ pas: `Analitzant amb ${prov.model}`, progres: 30 });
    const r = await analitza(f.fase as "MULTI" | "SEGUIMENT", `${text.text}\n\nRetorna el JSON.`, {});
    const p = await crearProposta({ espaiId: f.espaiId, fase: f.fase as FaseAnalisi, contingut: r.data, origen: "MANUAL", autorId: f.disparadaPer, model: r.model, notes: text.notes });
    await prisma.parlamentAnalisiFeina.updateMany({ where: { id, estat: "EN_CURS" }, data: { estat: "COMPLETAT", progres: 100, pas: null, propostaId: p.id, model: r.model, acabatAt: new Date() } });
  } catch (err) {
    if (err instanceof Cancellada || ctrl.signal.aborted) return;
    const missatge = err instanceof Error ? err.message : String(err);
    logger.warn({ err: missatge, id }, "[parlament-analisi] Error analitzant");
    const f1 = await prisma.parlamentAnalisiFeina.findUnique({ where: { id }, select: { intents: true } });
    // Errors transitoris (xarxa, arrencada en fred): un reintent més tard
    const reintenta = (f1?.intents ?? MAX_INTENTS) < MAX_INTENTS && /timeout|temps|ECONN|fetch failed|503|502|429|overloaded/i.test(missatge);
    await prisma.parlamentAnalisiFeina.updateMany({
      where: { id, estat: "EN_CURS" },
      data: reintenta ? { estat: "PENDENT", pas: `Reintent pendent: ${missatge.slice(0, 200)}`, bloquejatFins: new Date(Date.now() + 10 * 60_000) } : { estat: "ERROR", error: missatge.slice(0, 1000), pas: null, acabatAt: new Date() },
    });
    if (reintenta) programaRepresa();
  } finally {
    if (cua.controls.get(id) === ctrl) cua.controls.delete(id);
    await prisma.parlamentAnalisiFeina.updateMany({ where: { id, estat: { not: "PENDENT" } }, data: { bloquejatFins: null } }).catch(() => null);
  }
}

// ─── Dossier de l'espai (MULTI / SEGUIMENT) ──────────────────────────────────

/** Text del dossier transversal: anàlisis acceptades (compactes), compromisos pendents i grups. */
export async function dossierEspai(espaiId: string, fase: "MULTI" | "SEGUIMENT", maxCaracters = 300_000): Promise<{ text: string; notes: string | null; sessioIds: string[] }> {
  const [grups, acceptades, compromisos, espai] = await Promise.all([
    prisma.parlamentGrup.findMany({ where: { espaiId }, select: { codi: true, nom: true, sigles: true, propi: true, govern: true, legislatura: true } }),
    prisma.parlamentAnalisiProposta.findMany({
      where: { espaiId, fase: "SESSIO", estat: "ACCEPTADA" },
      select: { contingut: true, sessio: { select: { id: true, organCodi: true, organNom: true, numSessio: true, data: true } } },
      orderBy: { sessio: { data: "asc" } },
    }),
    prisma.parlamentCompromis.findMany({
      where: { espaiId, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] } },
      orderBy: { numero: "asc" },
      select: { id: true, numero: true, text: true, autorNom: true, carrec: true, departament: true, termini: true, dataPrevista: true, estat: true, sessio: { select: { id: true, data: true, organNom: true } } },
    }),
    prisma.parlamentSessio.findFirst({ where: { espaiId }, orderBy: { data: "desc" }, select: { legislatura: true } }),
  ]);
  const l: string[] = [];
  const leg = espai?.legislatura;
  l.push("GRUPS PARLAMENTARIS (grupCodi | sigles | nom):");
  for (const g of grups.filter((x) => !leg || x.legislatura === leg)) l.push(`- ${g.codi} | ${g.sigles ?? ""} | ${g.nom}${g.govern ? " (Govern)" : ""}${g.propi ? " (GRUP PROPI)" : ""}`);
  l.push("", "COMPROMISOS DEL GOVERN PENDENTS DE VERIFICAR (compromisId):");
  for (const c of compromisos) {
    l.push(`- ${c.id} #${String(c.numero).padStart(3, "0")} [${c.estat}] ${c.text}${c.autorNom || c.carrec ? ` — ${[c.autorNom, c.carrec, c.departament].filter(Boolean).join(", ")}` : ""}${c.termini ? ` — termini: ${c.termini}` : ""}${c.dataPrevista ? ` (${c.dataPrevista.toISOString().slice(0, 10)})` : ""} — dit a ${c.sessio.organNom} ${c.sessio.data.toISOString().slice(0, 10)} (sessioId ${c.sessio.id})`);
  }
  // SEGUIMENT: només cal el que s'ha dit DESPRÉS de cada compromís; MULTI: totes
  const primer = compromisos.reduce<number | null>((m, c) => (m === null || c.sessio.data.getTime() < m ? c.sessio.data.getTime() : m), null);
  const sessions = acceptades.filter((a) => a.sessio && (fase === "MULTI" || (primer !== null && a.sessio.data.getTime() > primer)));
  l.push("", `ANÀLISIS DE SESSIONS ACCEPTADES (${sessions.length}), de la més antiga a la més recent:`);
  const base = l.join("\n");
  const blocs: string[] = [];
  for (const a of sessions) {
    const v = validarContingut("SESSIO", a.contingut);
    if (!v.success || !a.sessio) continue;
    const x = v.data as AnalisiSessio;
    const s = a.sessio;
    const b: string[] = [`### sessioId ${s.id} — ${s.organNom}${s.numSessio ? ` núm. ${s.numSessio}` : ""} — ${s.data.toISOString().slice(0, 10)}`, `Resum: ${x.resum}`];
    for (const p of x.punts) b.push(`- Punt: ${p.titol}${p.resultat ? ` → ${p.resultat}` : ""}${Object.keys(p.vots).length ? ` [${Object.entries(p.vots).map(([g, sv]) => `${g}:${sv}`).join(", ")}]` : ""}${p.decisio ? ` — ${p.decisio}` : ""}`);
    for (const p of x.posicionaments) b.push(`- Posició ${p.grupCodi}: ${p.resum}`);
    for (const k of x.compromisos) b.push(`- Compromís: ${k.text}${k.carrec ? ` (${k.carrec})` : ""}${typeof k.t === "number" ? ` [t=${Math.floor(k.t)}${k.font ? ` font=${k.font}` : ""}]` : ""}`);
    for (const k of x.intervencionsClau.slice(0, 12)) b.push(`- Intervenció ${k.nom ?? k.personaId ?? ""}${k.grupCodi ? ` (${k.grupCodi})` : ""}: ${k.resum}${typeof k.t === "number" ? ` [t=${Math.floor(k.t)}${k.font ? ` font=${k.font}` : ""}]` : ""}`);
    for (const k of x.atacs) b.push(`- Atac (${k.tipus}) ${k.deGrupCodi ?? ""}: ${k.descripcio}`);
    for (const k of x.contradiccions) b.push(`- Contradicció: ${k.descripcio}`);
    blocs.push(b.join("\n"));
  }
  // Si no hi cap, es descarten les sessions més antigues
  let omeses = 0;
  while (blocs.length && base.length + blocs.reduce((n, b) => n + b.length + 2, 0) > maxCaracters) {
    blocs.shift();
    omeses++;
  }
  return {
    text: [base, ...blocs].join("\n\n"),
    notes: omeses ? `No hi cabien totes les sessions: s'han omès les ${omeses} més antigues.` : null,
    sessioIds: sessions.map((a) => a.sessio!.id),
  };
}

// ─── Consultes per a l'API ────────────────────────────────────────────────────

export function feinaDTO(f: { id: string; fase: string; sessioId: string | null; ambit: string | null; estat: string; origen: string; progres: number; pas: string | null; error: string | null; model: string | null; propostaId: string | null; createdAt: Date; iniciatAt: Date | null; acabatAt: Date | null }): FeinaDTO {
  return {
    id: f.id, fase: f.fase as FaseAnalisi, sessioId: f.sessioId, ambit: f.ambit, estat: f.estat, origen: f.origen, progres: f.progres, pas: f.pas, error: f.error, model: f.model,
    propostaId: f.propostaId, createdAt: f.createdAt.toISOString(), iniciatAt: f.iniciatAt?.toISOString() ?? null, acabatAt: f.acabatAt?.toISOString() ?? null,
  };
}

export async function resumAnalisi(espaiId: string) {
  const [config, provs, grups, pendents, recents, fetes, ambSessio] = await Promise.all([
    configAnalisi(espaiId),
    proveidorAnalisi(espaiId),
    prisma.parlamentAnalisiFeina.groupBy({ by: ["fase", "ambit", "estat"], where: { espaiId }, _count: { _all: true } }),
    prisma.parlamentAnalisiProposta.groupBy({ by: ["fase"], where: { espaiId, estat: "PENDENT" }, _count: { _all: true } }),
    prisma.parlamentAnalisiFeina.findMany({ where: { espaiId }, orderBy: { updatedAt: "desc" }, take: 15 }),
    fetes24h(espaiId),
    prisma.parlamentTranscripcioIa.findMany({ where: { espaiId, estat: "COMPLETAT" }, select: { video: { select: { sessioId: true, sessio: { select: { organCodi: true } } } } } }),
  ]);
  const transcrites = { PLE: new Set<string>(), COMISSIONS: new Set<string>() };
  for (const t of ambSessio) if (t.video.sessioId && t.video.sessio) transcrites[ambitSessio(t.video.sessio.organCodi)].add(t.video.sessioId);
  const analitzades = await prisma.parlamentAnalisiProposta.findMany({ where: { espaiId, fase: "SESSIO", estat: { in: ["PENDENT", "ACCEPTADA"] } }, select: { sessioId: true, sessio: { select: { organCodi: true } } }, distinct: ["sessioId"] });
  const ambAnalisi = { PLE: 0, COMISSIONS: 0 };
  for (const a of analitzades) if (a.sessio) ambAnalisi[ambitSessio(a.sessio.organCodi)]++;
  const compte = (fase: string, ambit: string | null, estats: string[]) =>
    grups.filter((g) => g.fase === fase && (ambit === null || g.ambit === ambit) && estats.includes(g.estat)).reduce((n, g) => n + g._count._all, 0);
  const ambits = (["PLE", "COMISSIONS"] as const).map((a) => ({
    ambit: a,
    transcrites: transcrites[a].size,
    ambAnalisi: ambAnalisi[a],
    pendents: compte("SESSIO", a, ["PENDENT"]),
    enCurs: compte("SESSIO", a, ["EN_CURS"]),
    fetes: compte("SESSIO", a, ["COMPLETAT"]),
    errors: compte("SESSIO", a, ["ERROR"]),
  }));
  return {
    config,
    model: provs.prov?.model ?? null,
    proveidor: provs.prov?.id ?? null,
    disponible: !!provs.prov,
    motiu: provs.prov ? null : "Cap proveïdor d'IA configurat al servidor",
    fetes24h: fetes,
    ambits,
    multi: { pendents: compte("MULTI", null, ["PENDENT"]), enCurs: compte("MULTI", null, ["EN_CURS"]) },
    seguiment: { pendents: compte("SEGUIMENT", null, ["PENDENT"]), enCurs: compte("SEGUIMENT", null, ["EN_CURS"]) },
    propostesPendents: Object.fromEntries(pendents.map((p) => [p.fase, p._count._all])) as Record<string, number>,
    recents: recents.map(feinaDTO),
  };
}
export type ResumAnalisiDTO = Awaited<ReturnType<typeof resumAnalisi>>;
