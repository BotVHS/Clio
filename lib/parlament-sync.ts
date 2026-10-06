/**
 * Sincronització del mòdul Parlament amb parlament.cat — runner. NOMÉS servidor.
 *
 * - Contracte de les fonts (FontSync, ResultatSync): lib/parlament-sync-tipus.ts
 *   (reexportat aquí). Registre: lib/parlament-sync-fonts.ts (FONTS_SYNC).
 * - Bloqueig per espai+font: una fila EN_CURS a ParlamentSincronitzacio amb un
 *   índex únic parcial (migració 20261022100000). Si ja n'hi ha una, no se'n
 *   llança cap altra. Les execucions penjades (més enllà del temps màxim) es
 *   tanquen com a ERROR abans d'intentar-ho.
 * - Historial: cada execució és una fila (estat, inici, fi, resultat, error,
 *   disparadaPer = "CRON" o id d'usuari).
 * - Programació (registerParlamentSyncCron, des d'instrumentation-node.ts):
 *   HORARIA cada hora de 7 a 23 h, DIARIA a les 04:40; espais actius amb
 *   syncConfig.auto != false; sempre en sèrie (mai dues fonts alhora).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { normalitzaLegislatura } from "./parlament-composicio";
import { FONTS_SYNC, fontSync } from "./parlament-sync-fonts";
import {
  estatFinal,
  llegeixConfigSync,
  type CadenciaSync,
  type EstatSync,
  type FontSync,
  type FontSyncInfo,
  type ResultatSync,
} from "./parlament-sync-tipus";

export type { CadenciaSync, ContextSync, EstatSync, FontSync, FontSyncInfo, ResultatSync } from "./parlament-sync-tipus";

const TEMPS_MAXIM_DEFECTE = 30 * 60_000;
const MAX_LOG = 200;

/** Controladors de les execucions en curs en aquest procés (per cancel·lar-les). */
const enCurs = new Map<string, AbortController>();

function tempsMaxim(f: FontSync): number {
  return f.tempsMaxim ?? TEMPS_MAXIM_DEFECTE;
}

export function infoFont(f: FontSync): FontSyncInfo {
  return { clau: f.clau, titol: f.titol, descripcio: f.descripcio, cadencia: f.cadencia };
}

/** Tanca com a ERROR les execucions EN_CURS que fa massa que corren (procés mort, reinici...). */
export async function tancaPenjades(opts: { espaiId?: string; font?: string; totes?: boolean } = {}): Promise<number> {
  const fonts = opts.font ? [fontSync(opts.font)].filter(Boolean) as FontSync[] : FONTS_SYNC;
  let n = 0;
  for (const f of fonts) {
    const limit = new Date(Date.now() - (opts.totes ? 0 : tempsMaxim(f) + 5 * 60_000));
    const res = await prisma.parlamentSincronitzacio.updateMany({
      where: { estat: "EN_CURS", font: f.clau, inici: { lt: limit }, ...(opts.espaiId && { espaiId: opts.espaiId }) },
      data: { estat: "ERROR", fi: new Date(), error: opts.totes ? "Interrompuda (reinici del servidor)" : "Interrompuda (temps màxim superat)" },
    });
    n += res.count;
  }
  return n;
}

export type LlancamentSync =
  | { ok: true; id: string; promesa: Promise<EstatSync> }
  | { ok: false; motiu: "FONT_DESCONEGUDA" | "ESPAI_NO_TROBAT" | "SENSE_LEGISLATURA" | "EN_CURS"; id?: string };

/**
 * Llança una font per a un espai. Retorna de seguida (amb la promesa de
 * l'execució) o, si ja n'hi ha una en curs, el motiu. Mai llança.
 */
export async function llancaSync(espaiId: string, clau: string, opts: { disparadaPer: string; signal?: AbortSignal }): Promise<LlancamentSync> {
  const font = fontSync(clau);
  if (!font) return { ok: false, motiu: "FONT_DESCONEGUDA" };
  const espai = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { id: true, legislatura: true } });
  if (!espai) return { ok: false, motiu: "ESPAI_NO_TROBAT" };
  const legislatura = normalitzaLegislatura(espai.legislatura);
  if (!legislatura) return { ok: false, motiu: "SENSE_LEGISLATURA" };

  await tancaPenjades({ espaiId, font: clau });
  const jaEnCurs = await prisma.parlamentSincronitzacio.findFirst({ where: { espaiId, font: clau, estat: "EN_CURS" }, select: { id: true } });
  if (jaEnCurs) return { ok: false, motiu: "EN_CURS", id: jaEnCurs.id };
  let id: string;
  try {
    id = (
      await prisma.parlamentSincronitzacio.create({
        data: { espaiId, font: clau, estat: "EN_CURS", disparadaPer: opts.disparadaPer },
        select: { id: true },
      })
    ).id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const actual = await prisma.parlamentSincronitzacio.findFirst({ where: { espaiId, font: clau, estat: "EN_CURS" }, select: { id: true } });
      return { ok: false, motiu: "EN_CURS", id: actual?.id };
    }
    throw e;
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(new Error(`Temps màxim superat (${Math.round(tempsMaxim(font) / 60_000)} min)`)), tempsMaxim(font));
  const onAbort = () => ctrl.abort(opts.signal?.reason ?? new Error("Sincronització cancel·lada"));
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  enCurs.set(id, ctrl);

  const log: string[] = [];
  const ctx = {
    espaiId,
    legislatura,
    signal: ctrl.signal,
    log: (m: string) => {
      const linia = `${new Date().toISOString().slice(11, 19)} ${m}`.slice(0, 300);
      if (log.length < MAX_LOG) log.push(linia);
      else log[MAX_LOG - 1] = linia;
    },
  };

  const promesa = (async (): Promise<EstatSync> => {
    let estat: EstatSync = "ERROR";
    let resultat: ResultatSync | null = null;
    let error: string | null = null;
    try {
      resultat = await font.executa(ctx);
      estat = estatFinal(resultat);
    } catch (e) {
      error = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
      estat = ctrl.signal.aborted && !/Temps màxim/.test(error) ? "CANCELLADA" : "ERROR";
      logger.warn({ espaiId, font: clau, err: error }, "[parlament-sync] Execució fallida");
    } finally {
      clearTimeout(timeout);
      opts.signal?.removeEventListener("abort", onAbort);
      enCurs.delete(id);
    }
    await prisma.parlamentSincronitzacio
      .update({
        where: { id },
        data: {
          estat,
          fi: new Date(),
          error,
          resultat: { ...(resultat ?? { creats: 0, actualitzats: 0, errors: [] }), log } as unknown as Prisma.InputJsonValue,
        },
      })
      .catch((e) => logger.error({ err: String(e), id }, "[parlament-sync] No s'ha pogut desar el resultat"));
    return estat;
  })();

  return { ok: true, id, promesa };
}

/** Executa una font i n'espera el final (cron, scripts, proves). */
export async function executaSync(espaiId: string, clau: string, disparadaPer = "CRON"): Promise<EstatSync | LlancamentSync> {
  const l = await llancaSync(espaiId, clau, { disparadaPer });
  return l.ok ? l.promesa : l;
}

/** Cancel·la una execució en curs d'aquest procés. Retorna fals si no hi és. */
export function cancellaSync(id: string): boolean {
  const c = enCurs.get(id);
  if (!c) return false;
  c.abort(new Error("Cancel·lada per l'usuari"));
  return true;
}

// ─── Lectura (pantalla Sincronització i Inici) ───────────────────────────────

export interface ExecucioDTO {
  id: string;
  font: string;
  estat: EstatSync;
  inici: string;
  fi: string | null;
  durada: number | null;
  creats: number;
  actualitzats: number;
  errors: string[];
  detalls: Record<string, unknown> | null;
  log: string[];
  error: string | null;
  disparadaPer: { tipus: "CRON" } | { tipus: "USUARI"; id: string; nom: string | null } | null;
}

type FilaSync = Prisma.ParlamentSincronitzacioGetPayload<object>;

function aDTO(r: FilaSync, noms: Map<string, string>, ambLog: boolean): ExecucioDTO {
  const res = (r.resultat ?? {}) as Partial<ResultatSync> & { log?: string[] };
  return {
    id: r.id,
    font: r.font,
    estat: r.estat as EstatSync,
    inici: r.inici.toISOString(),
    fi: r.fi?.toISOString() ?? null,
    durada: r.fi ? r.fi.getTime() - r.inici.getTime() : null,
    creats: Number(res.creats ?? 0),
    actualitzats: Number(res.actualitzats ?? 0),
    errors: Array.isArray(res.errors) ? res.errors.slice(0, 50).map(String) : [],
    detalls: res.detalls && typeof res.detalls === "object" ? (res.detalls as Record<string, unknown>) : null,
    log: ambLog && Array.isArray(res.log) ? res.log.map(String) : [],
    error: r.error,
    disparadaPer: !r.disparadaPer
      ? null
      : r.disparadaPer === "CRON"
        ? { tipus: "CRON" }
        : { tipus: "USUARI", id: r.disparadaPer, nom: noms.get(r.disparadaPer) ?? null },
  };
}

async function nomsUsuaris(rows: FilaSync[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(rows.map((r) => r.disparadaPer).filter((x): x is string => !!x && x !== "CRON")));
  if (!ids.length) return new Map();
  const us = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return new Map(us.map((u) => [u.id, u.name]));
}

export interface EstatFontDTO extends FontSyncInfo {
  enCurs: ExecucioDTO | null;
  darrera: ExecucioDTO | null;
  darreraCorrecta: string | null;
}

/** Estat de cada font registrada per a l'espai (darrera execució, en curs, darrera correcta). */
export async function estatFonts(espaiId: string): Promise<EstatFontDTO[]> {
  const claus = FONTS_SYNC.map((f) => f.clau);
  const [darreres, correctes] = await Promise.all([
    prisma.$queryRaw<FilaSync[]>`
      SELECT DISTINCT ON ("font") * FROM "ParlamentSincronitzacio"
      WHERE "espaiId" = ${espaiId} AND "font" = ANY(${claus})
      ORDER BY "font", "inici" DESC`,
    prisma.parlamentSincronitzacio.groupBy({
      by: ["font"],
      where: { espaiId, estat: { in: ["OK", "AMB_ERRORS", "PARCIAL"] } },
      _max: { fi: true },
    }),
  ]);
  const noms = await nomsUsuaris(darreres);
  const perFont = new Map(darreres.map((r) => [r.font, aDTO(r, noms, false)]));
  const okPerFont = new Map(correctes.map((c) => [c.font, c._max.fi?.toISOString() ?? null]));
  return FONTS_SYNC.map((f) => {
    const d = perFont.get(f.clau) ?? null;
    return { ...infoFont(f), enCurs: d?.estat === "EN_CURS" ? d : null, darrera: d, darreraCorrecta: okPerFont.get(f.clau) ?? null };
  });
}

/** Historial d'execucions (les més recents primer). */
export async function historialSync(espaiId: string, opts: { font?: string | null; limit?: number; ambLog?: boolean } = {}): Promise<ExecucioDTO[]> {
  const rows = await prisma.parlamentSincronitzacio.findMany({
    where: { espaiId, ...(opts.font && { font: opts.font }) },
    orderBy: { inici: "desc" },
    take: Math.min(Math.max(opts.limit ?? 30, 1), 200),
  });
  const noms = await nomsUsuaris(rows);
  return rows.map((r) => aDTO(r, noms, !!opts.ambLog));
}

export async function execucioSync(espaiId: string, id: string): Promise<ExecucioDTO | null> {
  const r = await prisma.parlamentSincronitzacio.findFirst({ where: { id, espaiId } });
  if (!r) return null;
  return aDTO(r, await nomsUsuaris([r]), true);
}

// ─── Programació ─────────────────────────────────────────────────────────────

/** Executa en sèrie les fonts d'una cadència per a tots els espais actius amb sync automàtic. */
export async function executaCadencia(cadencia: CadenciaSync): Promise<{ execucions: number; errors: number }> {
  const fonts = FONTS_SYNC.filter((f) => f.cadencia === cadencia);
  if (!fonts.length) return { execucions: 0, errors: 0 };
  const espais = await prisma.espaiParlamentari.findMany({
    where: { actiu: true, legislatura: { not: null } },
    select: { id: true, slug: true, syncConfig: true },
    orderBy: { createdAt: "asc" },
  });
  let execucions = 0;
  let errors = 0;
  for (const e of espais) {
    if (!llegeixConfigSync(e.syncConfig).auto) continue;
    for (const f of fonts) {
      try {
        const r = await executaSync(e.id, f.clau, "CRON");
        if (typeof r === "string") {
          execucions++;
          if (r === "ERROR") errors++;
        }
      } catch (err) {
        errors++;
        logger.error({ espai: e.slug, font: f.clau, err: String(err) }, "[parlament-sync] Error a la programació");
      }
    }
  }
  return { execucions, errors };
}

type Cron = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

/** Registra les sincronitzacions programades (HORARIA i DIARIA). */
export function registerParlamentSyncCron(cron: Cron): void {
  // Les execucions EN_CURS d'abans del reinici ja no corren enlloc
  tancaPenjades({ totes: true })
    .then((n) => n && logger.warn({ n }, "[parlament-sync] Execucions interrompudes pel reinici tancades"))
    .catch(() => null);

  let horariaEnMarxa = false;
  let diariaEnMarxa = false;
  cron.schedule("17 7-23 * * *", async () => {
    if (horariaEnMarxa || diariaEnMarxa) return;
    horariaEnMarxa = true;
    try {
      const r = await executaCadencia("HORARIA");
      if (r.execucions) logger.info(r, "[parlament-sync] Fonts horàries executades");
    } finally {
      horariaEnMarxa = false;
    }
  });
  cron.schedule("40 4 * * *", async () => {
    if (diariaEnMarxa) return;
    diariaEnMarxa = true;
    try {
      const r = await executaCadencia("DIARIA");
      if (r.execucions) logger.info(r, "[parlament-sync] Fonts diàries executades");
    } finally {
      diariaEnMarxa = false;
    }
  });
  console.log("[scheduler] Parlament sync (mòdul): fonts horàries a :17 (7-23 h) i diàries a les 04:40");
}
