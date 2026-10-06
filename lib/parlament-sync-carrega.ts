/**
 * «Càrrega completa» d'un espai parlamentari. NOMÉS servidor.
 *
 * Recorre tota la legislatura amb totes les fonts, contínuament (no només a les
 * finestres horàries del cron), fins que les cues queden buides. Els carrils
 * independents (sessions, Canal, iniciatives…) corren en paral·lel i comparteixen
 * el pool de peticions de lib/parlament-siap.ts (sostre global i control
 * adaptatiu). Definició dels carrils, decisions i ETA: lib/parlament-sync-carrega-core.ts.
 *
 *  - iniciaCarrega(): des de Configuració → Sincronització («Càrrega completa»,
 *    permís sincronitzacio.executar, auditat), en crear un espai amb legislatura
 *    i, des del cron horari, quan una font té històric pendent.
 *  - Cada execució de font passa pel runner (llancaSync: bloqueig per
 *    espai+font, historial) en mode BACKFILL (sense reiniciar cursors).
 *  - L'estat es desa a ParlamentSyncCursor (font «carrega», clau «estat») i
 *    reprenCarregues() la continua després d'un reinici (les fonts continuen
 *    des dels seus cursors).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { normalitzaLegislatura } from "./parlament-composicio";
import { estatPool } from "./parlament-siap";
import { fontSync } from "./parlament-sync-fonts";
import { llancaSync } from "./parlament-sync";
import type { ResultatSync } from "./parlament-sync-tipus";
import {
  CARRILS_CARREGA,
  afegeixMostra,
  calculaProgres,
  carrilAcabat,
  decideixCarril,
  estatInicial,
  llegeixEstatCarrega,
  potComencar,
  type CarregaDTO,
  type DefCarril,
  type EstatCarrega,
} from "./parlament-sync-carrega-core";

const FONT = "carrega";
const CLAU = "estat";
const MOSTREIG_MS = 30_000;

interface Activa {
  ctrl: AbortController;
  estat: EstatCarrega;
  promesa: Promise<void>;
}

/** Càrregues en curs en aquest procés (per espai). */
const actives = new Map<string, Activa>();

const clauCursor = (espaiId: string, legislatura: string) => ({
  espaiId_font_clau_legislatura: { espaiId, font: FONT, clau: CLAU, legislatura },
});

async function legislaturaDe(espaiId: string): Promise<string | null> {
  const e = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { legislatura: true } });
  return normalitzaLegislatura(e?.legislatura ?? null);
}

async function desa(espaiId: string, legislatura: string, e: EstatCarrega): Promise<void> {
  const data = { cursor: e as unknown as Prisma.InputJsonValue, complet: !e.actiu, okAt: new Date() };
  await prisma.parlamentSyncCursor
    .upsert({ where: clauCursor(espaiId, legislatura), create: { espaiId, font: FONT, clau: CLAU, legislatura, ...data }, update: data })
    .catch((err) => logger.warn({ err: String(err), espaiId }, "[parlament-carrega] No s'ha pogut desar l'estat"));
}

/** Cert si l'espai té una càrrega completa en curs (en aquest procés). */
export function carregaActiva(espaiId: string): boolean {
  return actives.has(espaiId);
}

export type IniciCarrega = { ok: true; jaEnCurs: boolean } | { ok: false; motiu: "ESPAI_NO_TROBAT" | "SENSE_LEGISLATURA" };

/**
 * Inicia (o, si ja n'hi ha una de desada i activa, repren) la càrrega completa
 * d'un espai. Retorna de seguida; la càrrega corre en segon pla.
 */
export async function iniciaCarrega(espaiId: string, opts: { disparadaPer: string; motiu?: EstatCarrega["motiu"]; repren?: boolean }): Promise<IniciCarrega> {
  if (actives.has(espaiId)) return { ok: true, jaEnCurs: true };
  const espai = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { id: true } });
  if (!espai) return { ok: false, motiu: "ESPAI_NO_TROBAT" };
  const legislatura = await legislaturaDe(espaiId);
  if (!legislatura) return { ok: false, motiu: "SENSE_LEGISLATURA" };
  if (actives.has(espaiId)) return { ok: true, jaEnCurs: true };

  let estat: EstatCarrega | null = null;
  if (opts.repren) {
    const c = await prisma.parlamentSyncCursor.findUnique({ where: clauCursor(espaiId, legislatura) });
    estat = llegeixEstatCarrega(c?.cursor);
    if (estat && !estat.actiu) return { ok: true, jaEnCurs: false };
    if (estat) {
      // Els carrils que corrien quan es va aturar el procés tornen a començar (des dels cursors de les fonts)
      for (const k of Object.keys(estat.carrils)) if (estat.carrils[k].estat === "EN_CURS") estat.carrils[k].estat = "PENDENT";
    }
  }
  estat ??= estatInicial(opts.motiu ?? "MANUAL", opts.disparadaPer, new Date());
  const ctrl = new AbortController();
  const activa: Activa = { ctrl, estat, promesa: Promise.resolve() };
  actives.set(espaiId, activa);
  await desa(espaiId, legislatura, estat);
  activa.promesa = executa(espaiId, legislatura, activa)
    .catch((err) => logger.error({ err: String(err), espaiId }, "[parlament-carrega] Error inesperat"))
    .finally(() => actives.delete(espaiId));
  logger.info({ espaiId, legislatura, motiu: estat.motiu }, "[parlament-carrega] Càrrega completa iniciada");
  return { ok: true, jaEnCurs: false };
}

/** Atura la càrrega en curs (les execucions de font en curs es cancel·len). */
export async function aturaCarrega(espaiId: string): Promise<boolean> {
  const a = actives.get(espaiId);
  if (!a) {
    // Desada com a activa però no corre en aquest procés: es marca aturada
    const leg = await legislaturaDe(espaiId);
    if (!leg) return false;
    const c = await prisma.parlamentSyncCursor.findUnique({ where: clauCursor(espaiId, leg) });
    const e = llegeixEstatCarrega(c?.cursor);
    if (!e?.actiu) return false;
    e.actiu = false;
    e.fi = new Date().toISOString();
    await desa(espaiId, leg, e);
    return true;
  }
  a.ctrl.abort(new Error("Càrrega completa aturada per l'usuari"));
  return true;
}

/** Espera que acabi la càrrega en curs d'un espai (scripts, proves). */
export async function esperaCarrega(espaiId: string): Promise<void> {
  await actives.get(espaiId)?.promesa;
}

/** Repren les càrregues que eren actives abans d'un reinici del servidor. */
export async function reprenCarregues(): Promise<number> {
  const cs = await prisma.parlamentSyncCursor.findMany({ where: { font: FONT, clau: CLAU, complet: false }, select: { espaiId: true, cursor: true } });
  let n = 0;
  for (const c of cs) {
    const e = llegeixEstatCarrega(c.cursor);
    if (!e?.actiu) continue;
    const r = await iniciaCarrega(c.espaiId, { disparadaPer: e.disparadaPer, motiu: e.motiu, repren: true }).catch(() => null);
    if (r?.ok && !r.jaEnCurs) n++;
  }
  return n;
}

// ─── Execució ────────────────────────────────────────────────────────────────

const espera = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

/** Executa una font (mode BACKFILL) i n'espera el resultat. Si ja corre, n'espera el final i torna a provar. */
async function executaFont(espaiId: string, clau: string, a: Activa, onId: (id: string) => void): Promise<{ estat: string; resultat: ResultatSync | null }> {
  for (let intent = 0; intent < 240 && !a.ctrl.signal.aborted; intent++) {
    const l = await llancaSync(espaiId, clau, { disparadaPer: a.estat.disparadaPer, signal: a.ctrl.signal, mode: "BACKFILL" });
    if (l.ok) {
      onId(l.id);
      const estat = await l.promesa;
      const fila = await prisma.parlamentSincronitzacio.findUnique({ where: { id: l.id }, select: { resultat: true, error: true } });
      return { estat, resultat: (fila?.resultat as unknown as ResultatSync | null) ?? null };
    }
    if (l.motiu !== "EN_CURS") throw new Error(`No s'ha pogut llançar ${clau}: ${l.motiu}`);
    // Una altra execució (cron o «Sincronitza ara») ja corre: s'espera
    await espera(15_000, a.ctrl.signal);
  }
  return { estat: "CANCELLADA", resultat: null };
}

/** Cert si la font diu que no li queda res de l'històric. */
async function fontCompleta(espaiId: string, legislatura: string, clau: string, resultat: ResultatSync | null): Promise<{ complet: boolean; pendents: number | null }> {
  const f = fontSync(clau);
  if (clau === "iniciatives") {
    const det = (resultat?.detalls ?? {}) as Record<string, unknown>;
    return { complet: det.backfillComplet === true, pendents: det.backfillComplet === true ? 0 : null };
  }
  if (clau === "videos-iniciatives") {
    const p = Number((resultat?.detalls as Record<string, unknown> | undefined)?.pendents ?? 0);
    return { complet: p === 0, pendents: p };
  }
  if (f?.salut) {
    const s = await f.salut(espaiId, legislatura).catch(() => null);
    if (s) return { complet: s.historicComplet !== false && (s.pendents ?? 0) === 0, pendents: s.pendents };
  }
  const p = typeof resultat?.pendents === "number" ? resultat.pendents : 0;
  return { complet: p === 0, pendents: p };
}

async function executaCarril(espaiId: string, legislatura: string, def: DefCarril, a: Activa, guarda: () => Promise<void>): Promise<void> {
  const e = a.estat.carrils[def.clau];
  e.estat = "EN_CURS";
  e.inici ??= new Date().toISOString();
  e.error = null;
  await guarda();
  try {
    // Prèvies: una sola execució cadascuna (si el carril es repren, es tornen a fer: són ràpides)
    for (const clau of def.previes ?? []) {
      if (a.ctrl.signal.aborted) break;
      if (!fontSync(clau)) continue;
      const r = await executaFont(espaiId, clau, a, (id) => (e.execucioId = id));
      if (r.estat === "ERROR" && !def.opcional && !def.font) throw new Error(`${clau}: ${r.resultat?.errors?.[0] ?? "error"}`);
    }
    if (def.font && fontSync(def.font)) {
      while (!a.ctrl.signal.aborted) {
        const r = await executaFont(espaiId, def.font, a, (id) => (e.execucioId = id));
        if (a.ctrl.signal.aborted) break;
        e.execucions++;
        const c = await fontCompleta(espaiId, legislatura, def.font, r.resultat);
        const alimentadorsActius = (def.alimentatPer ?? []).some((k) => !carrilAcabat(a.estat.carrils[k]));
        const progres = !!r.resultat && (r.resultat.creats > 0 || r.resultat.actualitzats > 0);
        const decisio = r.estat === "ERROR" && !progres && e.execucions >= 3 ? "AMB_PENDENTS" : decideixCarril(def, e, { ...c, alimentadorsActius, progres });
        e.pendents = c.pendents;
        if (c.pendents !== null) e.historialPendents = [...(e.historialPendents ?? []), c.pendents].slice(-10);
        if (r.estat === "ERROR") e.error = r.resultat?.errors?.[0]?.slice(0, 300) ?? "Execució fallida";
        await guarda();
        if (decisio === "COMPLET" || decisio === "AMB_PENDENTS") {
          e.estat = decisio;
          break;
        }
        // Una font que ja no té res a fer però espera un carril que l'alimenta: pausa curta
        if (c.complet) await espera(60_000, a.ctrl.signal);
      }
    }
    if (a.ctrl.signal.aborted) e.estat = "ATURAT";
    else if (e.estat === "EN_CURS") e.estat = "COMPLET";
  } catch (err) {
    e.estat = a.ctrl.signal.aborted ? "ATURAT" : "ERROR";
    e.error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
  }
  e.fi = new Date().toISOString();
  await guarda();
}

async function executa(espaiId: string, legislatura: string, a: Activa): Promise<void> {
  let desant: Promise<void> = Promise.resolve();
  const guarda = () => (desant = desant.then(() => desa(espaiId, legislatura, a.estat)));
  const mostreja = async () => {
    const m = await mostraProgres(espaiId, legislatura).catch(() => null);
    if (m) a.estat.mostres = afegeixMostra(a.estat.mostres, m);
  };
  await mostreja();
  const timer = setInterval(() => void mostreja().then(guarda), MOSTREIG_MS);
  timer.unref?.();
  try {
    const enCurs = new Map<string, Promise<void>>();
    // Planificador: llança cada carril quan les dependències han acabat
    for (;;) {
      if (a.ctrl.signal.aborted) break;
      for (const def of CARRILS_CARREGA) {
        const e = a.estat.carrils[def.clau];
        if (enCurs.has(def.clau) || carrilAcabat(e) || !potComencar(def, a.estat.carrils)) continue;
        enCurs.set(def.clau, executaCarril(espaiId, legislatura, def, a, guarda).finally(() => enCurs.delete(def.clau)));
      }
      if (!enCurs.size) break;
      await Promise.race(enCurs.values());
    }
    await Promise.all(enCurs.values());
  } finally {
    clearInterval(timer);
    await mostreja();
    a.estat.actiu = false;
    a.estat.fi = new Date().toISOString();
    await guarda();
    await desant;
    logger.info({ espaiId, carrils: Object.fromEntries(Object.entries(a.estat.carrils).map(([k, v]) => [k, v.estat])) }, "[parlament-carrega] Càrrega completa acabada");
  }
}

// ─── Progrés ─────────────────────────────────────────────────────────────────

/**
 * Fets i pendents de tot l'espai (sense peticions): sessions (llistes, ordres
 * del dia, acords, text), vídeos amb intervencions, iniciatives i documents.
 */
export async function mostraProgres(espaiId: string, legislatura: string): Promise<{ t: number; pendents: number; fets: number }> {
  const base = { espaiId, legislatura };
  const [sessions, canal, docsFets, docsPend, ordres, acords, torns, videos] = await Promise.all([
    fontSync("sessions")?.salut?.(espaiId, legislatura).catch(() => null) ?? null,
    fontSync("canal")?.salut?.(espaiId, legislatura).catch(() => null) ?? null,
    prisma.parlamentDocument.count({ where: { espaiId, estat: { in: ["OK", "SENSE_TEXT"] } } }),
    prisma.parlamentDocument.count({ where: { espaiId, OR: [{ estat: "PENDENT" }, { estat: "ERROR", intents: { lt: 3 } }] } }),
    prisma.parlamentSessio.count({ where: { ...base, ordreDiaAt: { not: null } } }),
    prisma.parlamentSessio.count({ where: { ...base, acordsAt: { not: null } } }),
    prisma.parlamentSessio.count({ where: { ...base, votacionsAt: { not: null } } }),
    prisma.parlamentSessioVideo.count({ where: { espaiId, estratsAt: { not: null } } }),
  ]);
  const pendents = (sessions?.pendents ?? 0) + (canal?.pendents ?? 0) + docsPend;
  return { t: Date.now(), pendents, fets: ordres + acords + torns + videos + docsFets };
}

/** Estat de la càrrega per a la pantalla Sincronització (null si no n'hi ha hagut mai cap). */
export async function estatCarrega(espaiId: string): Promise<CarregaDTO | null> {
  const a = actives.get(espaiId);
  let e = a?.estat ?? null;
  if (!e) {
    const leg = await legislaturaDe(espaiId);
    if (!leg) return null;
    const c = await prisma.parlamentSyncCursor.findUnique({ where: clauCursor(espaiId, leg) });
    e = llegeixEstatCarrega(c?.cursor);
  }
  if (!e) return null;
  const pool = estatPool();
  return {
    actiu: !!a && e.actiu,
    motiu: e.motiu,
    inici: e.inici,
    fi: e.fi,
    durada: (e.fi ? new Date(e.fi).getTime() : Date.now()) - new Date(e.inici).getTime(),
    carrils: CARRILS_CARREGA.map((d) => ({ clau: d.clau, titol: d.titol, opcional: !!d.opcional, ...e!.carrils[d.clau] })),
    progres: calculaProgres(e.mostres),
    xarxa: {
      perMinut: pool.reduce((n, c) => n + c.perMinut, 0),
      enCurs: pool.reduce((n, c) => n + c.actives, 0),
      saturacions: pool.reduce((n, c) => n + c.saturacions, 0),
      canals: pool.map((c) => ({ canal: c.canal, limit: c.limit, max: c.max, perMinut: c.perMinut, frenat: c.limit < c.max || !!c.pausaFins })),
    },
  };
}
