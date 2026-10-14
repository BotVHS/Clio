/**
 * Atles — integracions amb altres mòduls (servidor):
 *  - Espais municipals: sincronització de regidors propis (MunicipiRegidor / MunicipiGrup).
 *  - Jovent: conciliació de MilitantJove.municipi (text) → municipiIne amb lib/atles-noms.ts.
 *  - Notificacions: alertes crítiques noves a la campana (NotificacioTipus.ATLES).
 *  - Cron diari: historial d'estats calculats i notificacions.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { notify } from "./notificacions";
import { idMunicipi } from "./atles-ambits";
import { resolMunicipiPerNom, resolComarcaCodi } from "./territori-catalunya";
import type { AtlesConciliacioPendent } from "./atles-contracte";
import type { Alerta } from "./atles-alertes";

// ─── Regidors dels espais municipals ────────────────────────────────────────

const TIPUS_PER_ROL: Record<string, string> = { ALCALDE: "ALCALDE", TINENT: "TINENT_ALCALDE", REGIDOR: "REGIDOR" };

export async function sincronitzaRegidors(potEditar: (ambitId: string) => boolean): Promise<{ espais: number; creats: number; actualitzats: number; baixes: number; senseMunicipi: string[]; ambits: string[] }> {
  const espais = await prisma.espaiMunicipal.findMany({ where: { actiu: true }, select: { id: true, nom: true, municipiIne: true } });
  const tipus = new Map((await prisma.atlesTipusCarrec.findMany({ where: { clau: { in: Object.values(TIPUS_PER_ROL) } }, select: { id: true, clau: true } })).map((t) => [t.clau, t.id]));
  const senseMunicipi: string[] = [];
  const ambits = new Set<string>();
  let creats = 0, actualitzats = 0, baixes = 0, nEspais = 0;
  for (const e of espais) {
    if (!e.municipiIne) {
      senseMunicipi.push(e.nom);
      continue;
    }
    const ambitId = idMunicipi(e.municipiIne);
    if (!potEditar(ambitId)) continue;
    nEspais++;
    const regs = await prisma.municipiRegidor.findMany({
      where: { espaiId: e.id, rol: { in: Object.keys(TIPUS_PER_ROL) }, OR: [{ propi: true }, { grup: { propi: true } }] },
      select: { id: true, nom: true, rol: true, actiu: true, noAdscrit: true, dataAlta: true, dataBaixa: true, motiuBaixa: true, grup: { select: { govern: true } } },
    });
    const vius = new Set<string>();
    for (const r of regs) {
      const enActiu = r.actiu && !r.dataBaixa;
      const data = {
        ambitId,
        nom: r.nom,
        tipusCarrecId: tipus.get(TIPUS_PER_ROL[r.rol] ?? "REGIDOR") ?? null,
        govern: !!r.grup?.govern || r.rol === "ALCALDE",
        estat: enActiu ? (r.noAdscrit ? ("NO_ADSCRIT" as const) : ("ACTIU" as const)) : ("BAIXA" as const),
        dataAlta: r.dataAlta,
        dataBaixa: enActiu ? null : r.dataBaixa ?? new Date(),
        motiuBaixa: enActiu ? null : r.motiuBaixa,
      };
      const existent = await prisma.atlesRegidor.findUnique({ where: { municipiRegidorId: r.id }, select: { id: true, ambitId: true, nom: true, estat: true, govern: true, tipusCarrecId: true, dataBaixa: true } });
      if (enActiu) vius.add(r.id);
      if (!existent) {
        if (!enActiu) continue;
        await prisma.atlesRegidor.create({ data: { ...data, municipiRegidorId: r.id } });
        creats++;
      } else if (existent.ambitId !== data.ambitId || existent.nom !== data.nom || existent.estat !== data.estat || existent.govern !== data.govern || existent.tipusCarrecId !== data.tipusCarrecId) {
        // L'espai s'ha vinculat a un altre municipi: el registre s'hi trasllada
        if (existent.ambitId !== ambitId) ambits.add(existent.ambitId);
        await prisma.atlesRegidor.update({ where: { id: existent.id }, data });
        if (data.estat === "BAIXA" && existent.estat !== "BAIXA") baixes++;
        else actualitzats++;
      }
      ambits.add(ambitId);
    }
    // Registres sincronitzats d'aquest municipi que ja no són propis o han desaparegut
    const orfes = await prisma.atlesRegidor.findMany({ where: { ambitId, municipiRegidorId: { not: null }, estat: { not: "BAIXA" } }, select: { id: true, municipiRegidorId: true } });
    for (const o of orfes) {
      if (o.municipiRegidorId && !vius.has(o.municipiRegidorId)) {
        await prisma.atlesRegidor.update({ where: { id: o.id }, data: { estat: "BAIXA", dataBaixa: new Date(), motiuBaixa: "Ja no consta com a regidor/a propi/pròpia a l'espai municipal" } });
        baixes++;
        ambits.add(ambitId);
      }
    }
  }
  return { espais: nEspais, creats, actualitzats, baixes, senseMunicipi, ambits: [...ambits] };
}

// ─── Conciliació de noms (Jovent i espais) ──────────────────────────────────

export async function sinonimsBd(): Promise<Array<{ nom: string; ine: string }>> {
  const files = await prisma.municipiSinonim.findMany({ select: { nom: true, municipi: { select: { ine: true } } } });
  return files.filter((f) => f.municipi.ine).map((f) => ({ nom: f.nom, ine: f.municipi.ine as string }));
}

export async function pendentsConciliacio(limit = 300): Promise<AtlesConciliacioPendent[]> {
  const extra = await sinonimsBd();
  const militants = await prisma.militantJove.groupBy({ by: ["municipi", "comarca"], where: { municipiIne: null }, _count: { _all: true }, orderBy: { _count: { municipi: "desc" } }, take: limit });
  const espais = await prisma.espaiMunicipal.findMany({ where: { municipiIne: null }, select: { nom: true } });
  const out: AtlesConciliacioPendent[] = [];
  for (const m of militants) {
    const { resolucio } = resolMunicipiPerNom(m.municipi, { comarca: m.comarca, sinonimsExtra: extra });
    const prop = resolucio.ine ? resolMunicipiPerNom(resolucio.ine).municipi : null;
    out.push({
      origen: "MILITANT_JOVE",
      text: m.municipi,
      comarca: m.comarca,
      registres: m._count._all,
      proposta: prop ? { ine: prop.ine, nom: prop.nom, metode: resolucio.metode, segur: resolucio.segur } : null,
      candidats: resolucio.candidats.map((c) => ({ ine: c.ine, nom: c.nom })),
    });
  }
  for (const e of espais) {
    const net = e.nom.replace(/^(ajuntament|consistori|grup municipal)\s+(de\s+|d')?/i, "");
    const { resolucio } = resolMunicipiPerNom(net, { sinonimsExtra: extra });
    const prop = resolucio.ine ? resolMunicipiPerNom(resolucio.ine).municipi : null;
    out.push({
      origen: "ESPAI_MUNICIPAL",
      text: e.nom,
      comarca: null,
      registres: 1,
      proposta: prop ? { ine: prop.ine, nom: prop.nom, metode: resolucio.metode, segur: resolucio.segur } : null,
      candidats: resolucio.candidats.map((c) => ({ ine: c.ine, nom: c.nom })),
    });
  }
  return out;
}

/** Aplica una conciliació. Retorna quants registres s'han actualitzat. */
export async function aplicaConciliacio(origen: "MILITANT_JOVE" | "ESPAI_MUNICIPAL", text: string, ine: string, opts: { desaSinonim?: boolean } = {}): Promise<number> {
  let n = 0;
  if (origen === "MILITANT_JOVE") {
    n = (await prisma.militantJove.updateMany({ where: { municipi: text, municipiIne: null }, data: { municipiIne: ine } })).count;
  } else {
    const ocupat = await prisma.espaiMunicipal.findUnique({ where: { municipiIne: ine }, select: { id: true } });
    if (!ocupat) n = (await prisma.espaiMunicipal.updateMany({ where: { nom: text, municipiIne: null }, data: { municipiIne: ine } })).count;
  }
  if (opts.desaSinonim && n > 0) {
    const m = await prisma.municipi.findUnique({ where: { ine }, select: { id: true, nom: true } });
    if (m && m.nom !== text) await prisma.municipiSinonim.upsert({ where: { nom: text }, update: {}, create: { nom: text, municipiId: m.id } }).catch(() => null);
  }
  return n;
}

/** Resolució automàtica dels textos segurs (nom oficial, sinònim, prefix únic). */
export async function conciliacioAutomatica(): Promise<{ militantsJoves: number; espais: number }> {
  const pendents = await pendentsConciliacio(5000);
  let militantsJoves = 0, espais = 0;
  for (const p of pendents) {
    if (!p.proposta?.segur) continue;
    const n = await aplicaConciliacio(p.origen, p.text, p.proposta.ine);
    if (p.origen === "MILITANT_JOVE") militantsJoves += n;
    else espais += n;
  }
  return { militantsJoves, espais };
}

/** Resol l'INE d'un militant jove en crear-lo o editar-lo (segur o null). */
export async function ineDeMilitant(municipi: string, comarca?: string | null): Promise<string | null> {
  const { municipi: m } = resolMunicipiPerNom(municipi, { comarca: comarca ? resolComarcaCodi(comarca) ?? comarca : null, sinonimsExtra: await sinonimsBd() });
  return m?.ine ?? null;
}

// ─── Notificacions d'alertes crítiques ──────────────────────────────────────

/**
 * Notifica (campana) les alertes de regles amb `notificar` que encara no s'han notificat.
 * Destinataris: qui té l'alerta assignada, el responsable de seguiment de l'àmbit i els
 * usuaris amb abast d'edició sobre l'àmbit (o un ancestre). Es marca `notificadaAt`.
 */
export async function notificaAlertes(alertes: ReadonlyArray<Alerta>, opts: { ancestres: (ambitId: string) => string[]; reglesNotificables: ReadonlySet<string>; actorId?: string | null }): Promise<{ alertes: number; notificacions: number }> {
  const candidates = alertes.filter((a) => opts.reglesNotificables.has(a.regla) && (a.severitat === "CRITICA" || a.regla === "REPRESENTANT_GENERAL"));
  if (!candidates.length) return { alertes: 0, notificacions: 0 };
  const ja = new Map((await prisma.atlesAlertaEstat.findMany({ where: { clau: { in: candidates.map((a) => a.clau) } }, select: { clau: true, notificadaAt: true, assignadaA: true, estat: true } })).map((x) => [x.clau, x]));
  const pendents = candidates.filter((a) => !ja.get(a.clau)?.notificadaAt && ja.get(a.clau)?.estat !== "DESCARTADA");
  if (!pendents.length) return { alertes: 0, notificacions: 0 };
  const assignacions = await prisma.atlesAmbitUsuari.findMany({ where: { edicio: true }, select: { userId: true, ambitId: true } });
  const responsables = new Map((await prisma.atlesImplantacio.findMany({ where: { responsableUserId: { not: null } }, select: { ambitId: true, responsableUserId: true } })).map((x) => [x.ambitId, x.responsableUserId as string]));
  let notificacions = 0;
  for (const a of pendents) {
    const anc = a.ambitId ? new Set(opts.ancestres(a.ambitId)) : new Set<string>(["CAT"]);
    const dest = new Set<string>();
    const g = ja.get(a.clau);
    if (g?.assignadaA) dest.add(g.assignadaA);
    if (a.ambitId && responsables.get(a.ambitId)) dest.add(responsables.get(a.ambitId)!);
    for (const x of assignacions) if (anc.has(x.ambitId)) dest.add(x.userId);
    if (dest.size) {
      notificacions += await notify([...dest], {
        tipus: "ATLES",
        titol: `Atles · ${a.titol}`,
        cos: a.detall,
        url: a.ambitId ? `/atles?sel=${encodeURIComponent(a.ambitId.replace(/^M/, ""))}` : "/atles/alertes",
        entitatId: a.clau,
        actorId: opts.actorId ?? null,
      });
    }
    await prisma.atlesAlertaEstat.upsert({ where: { clau: a.clau }, update: { notificadaAt: new Date() }, create: { clau: a.clau, reglaClau: a.regla, ambitId: a.ambitId, notificadaAt: new Date() } }).catch((err) => logger.warn({ err: String(err) }, "[atles] No s'ha pogut marcar l'alerta com a notificada"));
  }
  return { alertes: pendents.length, notificacions };
}

/** Resolutor d'INE amb els sinònims de la BD carregats un sol cop (importacions massives). */
export async function resolutorIne(): Promise<(municipi: string, comarca?: string | null) => string | null> {
  const extra = await sinonimsBd();
  const cache = new Map<string, string | null>();
  return (municipi, comarca) => {
    const k = `${municipi}|${comarca ?? ""}`;
    if (!cache.has(k)) cache.set(k, resolMunicipiPerNom(municipi, { comarca: comarca ? resolComarcaCodi(comarca) ?? comarca : null, sinonimsExtra: extra }).municipi?.ine ?? null);
    return cache.get(k)!;
  };
}
