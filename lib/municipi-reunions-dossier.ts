/**
 * Reunions — dossiers per a la IA (anàlisi prèvia i conclusions). NOMÉS servidor.
 *
 * Només hi entra el que pot veure qui genera: plens/decrets/juntes/coneixement
 * segons els seus permisos, el perfil de personalitat si té plens.personalitat i
 * el corpus del partit si hi té accés (queda a `fonts.restringides`). L'enllaç
 * de videoconferència no hi entra mai.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { cercaPlens } from "./municipi-plens-cerca-server";
import { cercaUniversalMunicipi } from "./municipi-cerca-universal-server";
import type { FontCerca } from "./municipi-cerca-universal";
import { cercaCorpusPartit, type AccesCorpus } from "./municipi-preparacio-corpus";
import { carregarFitxa } from "./municipi-regidor-fitxa-server";
import { obtenirAcords } from "./municipi-juntes-server";
import { municipiLevelAtLeast } from "./municipi-permissions";
import type { MunicipiAccess } from "./municipi-access";
import { whereReunionsVisibles } from "./municipi-reunions-access";
import {
  calcularEstadistiques,
  extracteRellevant,
  temaReunioSchema,
  termesDe,
  tornsReunio,
  type EstadistiquesReunio,
  type TemaReunio,
} from "./municipi-reunions";
import type { PleTranscripcio } from "./municipi-plens";
import type { ExtraccioReunio } from "./municipi-reunions-ia";

export interface AccesDossierReunio {
  corpus: AccesCorpus;
  plens: boolean;
  decrets: boolean;
  juntes: boolean;
  coneixement: boolean;
  preparacio: boolean;
  personalitat: boolean;
  /** Per filtrar les reunions anteriors visibles */
  access: MunicipiAccess;
  userId: string;
}

export function accesDossierDe(access: MunicipiAccess, userId: string, corpus: AccesCorpus): AccesDossierReunio {
  const pot = (k: string) => municipiLevelAtLeast(access.permisos[k], "VIEW");
  return {
    corpus, access, userId,
    plens: pot("plens"), decrets: pot("decrets"), juntes: pot("juntes"), coneixement: pot("coneixement"), preparacio: pot("preparacio"),
    personalitat: pot("plens.personalitat"),
  };
}

const retalla = (t: string | null | undefined, n: number) => {
  const s = (t ?? "").trim();
  return s.length <= n ? s : `${s.slice(0, n)}…`;
};
const hhmmss = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = Math.floor(s % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(x).padStart(2, "0")}`;
};

type Json = Record<string, unknown>;

export interface DossierReunio {
  tipus: "PREVIA" | "CONCLUSIONS";
  generatAt: string;
  municipi: { nom: string };
  nosaltres: { partit: string; grupPropiIds: string[]; regidorsPropisIds: string[]; nota: string };
  reunio: Json & { id: string; temes: TemaReunio[] };
  participants: Json[];
  grupsParlants: Json[];
  consistori: { grups: Json[]; regidors: Json[] };
  recursos: Array<{ recursId: string; tipus: string; fase: string; nom: string; text: string; retallat: boolean }>;
  vinculacions: { ple: Json | null; preparacio: Json | null };
  historialInterlocutors: Json[];
  contextMunicipal: Json[];
  posicionamentPartit: Array<{ tema: string; fonts: Json[] }>;
  // Només a les conclusions
  previa?: { previaId: string; contingut: unknown } | null;
  transcripcio?: { versio: number; linies: string[]; nota: string } | null;
  estadistiques?: EstadistiquesReunio | null;
  notesResultat?: string | null;
  historialAfirmacions?: Array<{ afirmacio: number; participantId: string | null; text: string; antecedents: Json[] }>;
  materialDisponible: Record<string, number>;
  limitacions: string[];
  fonts: { restringides: string[]; perTipus: Record<string, number> };
  /** Ids citables addicionals (pleIds de les cites, compromisos, decrets...) */
  idsExtra: string[];
}

/** Carrega la fitxa de la reunió i construeix el dossier. null si no existeix. */
export async function construirDossierReunio(
  espaiId: string,
  reunioId: string,
  tipus: "PREVIA" | "CONCLUSIONS",
  acces: AccesDossierReunio,
  extra: { extraccio?: ExtraccioReunio | null } = {}
): Promise<DossierReunio | null> {
  const r = await prisma.municipiReunio.findFirst({
    where: { id: reunioId, espaiId },
    select: {
      id: true, titol: true, tipus: true, estat: true, dataInici: true, duradaPrevistaMin: true, format: true, lloc: true, convocant: true, convocantDetall: true,
      objectiu: true, context: true, temes: true, resultatDesitjat: true, liniesVermelles: true, instruccionsIA: true, notesResultat: true, puntOrdreDia: true,
      pleId: true, preparacioId: true, reunioAnteriorId: true,
      espai: { select: { nom: true } },
      participants: { orderBy: { ordre: "asc" } },
      grupsParlants: { orderBy: { ordre: "asc" } },
      recursos: { where: { incloure: true }, orderBy: [{ fase: "asc" }, { ordre: "asc" }] },
    },
  });
  if (!r) return null;
  const temes: TemaReunio[] = Array.isArray(r.temes) ? (r.temes as unknown[]).map((t) => temaReunioSchema.safeParse(t)).filter((x) => x.success).map((x) => x.data!) : [];
  const termes = termesDe([r.titol, r.objectiu, r.context, ...temes.map((t) => `${t.titol} ${t.descripcio ?? ""}`)].filter(Boolean).join(" "));
  const consultaTemes = temes.length ? temes.map((t) => `${t.titol}. ${t.descripcio ?? ""}`) : [`${r.titol}. ${r.objectiu ?? ""}`];
  const limitacions: string[] = [];
  const restringides: string[] = [];
  const idsExtra = new Set<string>();

  const [grups, regidors] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId, actiu: true }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, sigles: true, govern: true, propi: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId, actiu: true, dataBaixa: null }, orderBy: { ordre: "asc" }, select: { id: true, nom: true, grupId: true, carrec: true, delegacions: true, propi: true } }),
  ]);

  // ── Recursos ───────────────────────────────────────────────────────────────
  const recursos: DossierReunio["recursos"] = [];
  const perRecurs = Math.max(8_000, Math.floor(160_000 / Math.max(1, r.recursos.length)));
  const perTipus: Record<string, number> = {};
  for (const x of r.recursos) {
    let text = x.text ?? "";
    try {
      if (x.tipus === "DECRET" && x.refId) {
        if (!acces.decrets) { limitacions.push(`Recurs «${x.nom}»: no tens accés als decrets`); continue; }
        const d = await prisma.municipiDecret.findFirst({ where: { id: x.refId, espaiId }, select: { id: true, numero: true, data: true, titol: true, resum: true, importTotal: true, ia: true } });
        if (!d) { limitacions.push(`Recurs «${x.nom}»: el decret ja no existeix`); continue; }
        const ia = (d.ia && typeof d.ia === "object" ? d.ia : {}) as Json;
        text = JSON.stringify({ decretId: d.id, numero: d.numero, data: d.data.toISOString().slice(0, 10), titol: d.titol, resum: d.resum, importTotal: d.importTotal, alertes: ia.alertes ?? [], beneficiaris: ia.beneficiaris ?? [] });
        idsExtra.add(d.id);
      } else if (x.tipus === "JUNTA_ACORD" && x.refId) {
        if (!acces.juntes) { limitacions.push(`Recurs «${x.nom}»: no tens accés a la Junta de Govern`); continue; }
        const [a] = await obtenirAcords(espaiId, [x.refId]);
        if (!a) { limitacions.push(`Recurs «${x.nom}»: l'acord ja no existeix`); continue; }
        text = JSON.stringify({ acordId: a.id, juntaId: a.juntaId, data: a.data.slice(0, 10), titol: a.titol, resultat: a.resultat, resum: a.resum, importTotal: a.importTotal, resolucio: retalla(a.resolucio || a.text, 4_000) });
        idsExtra.add(a.id);
        idsExtra.add(a.juntaId);
      } else if (x.tipus === "PLE" && x.refId) {
        if (!acces.plens) { limitacions.push(`Recurs «${x.nom}»: no tens accés als plens`); continue; }
        text = await textFragmentPle(espaiId, x.refId, (x.refRang as { inici?: number; fi?: number; regidorId?: string } | null) ?? null);
        idsExtra.add(x.refId);
      } else if (x.tipus === "REUNIO" && x.refId) {
        const altra = await prisma.municipiReunio.findFirst({ where: { AND: [whereReunionsVisibles(espaiId, acces.access, acces.userId), { id: x.refId }] }, select: { id: true, titol: true, dataInici: true } });
        if (!altra) { limitacions.push(`Recurs «${x.nom}»: la reunió no està disponible`); continue; }
        text = JSON.stringify({ reunioId: altra.id, titol: altra.titol, data: altra.dataInici?.toISOString().slice(0, 10) ?? null, conclusions: await resumConclusions(altra.id) });
        idsExtra.add(altra.id);
      } else if (x.tipus === "ENLLAC") {
        text = `${x.url ?? ""}${x.descripcio ? ` — ${x.descripcio}` : ""}`;
      }
    } catch (e) {
      logger.warn({ err: e, recursId: x.id }, "[reunions] no s'ha pogut resoldre un recurs del dossier");
      continue;
    }
    if (!text.trim()) continue;
    const ex = text.length > perRecurs ? extracteRellevant(text, termes, perRecurs) : { text, retallat: false };
    recursos.push({ recursId: x.id, tipus: x.tipus, fase: x.fase, nom: x.nom, text: ex.text, retallat: ex.retallat });
    perTipus[x.tipus] = (perTipus[x.tipus] ?? 0) + 1;
  }

  // ── Vinculacions ───────────────────────────────────────────────────────────
  let ple: Json | null = null;
  if (r.pleId && acces.plens) {
    const p = await prisma.municipiPle.findFirst({ where: { id: r.pleId, espaiId }, select: { id: true, titol: true, dataPle: true, ordreDia: true } });
    if (p) ple = { pleId: p.id, titol: p.titol, data: p.dataPle?.toISOString().slice(0, 10) ?? null, ordreDia: retalla(p.ordreDia, 6_000), puntOrdreDia: r.puntOrdreDia };
  }
  let preparacio: Json | null = null;
  if (r.preparacioId && acces.preparacio) {
    const p = await prisma.municipiPreparacio.findFirst({
      where: { id: r.preparacioId, espaiId },
      select: { id: true, titol: true, dataPle: true, ordreDia: true, informes: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, contingut: true } } },
    });
    if (p) {
      const inf = p.informes[0]?.contingut as Json | undefined;
      preparacio = {
        preparacioId: p.id, titol: p.titol, dataPle: p.dataPle?.toISOString().slice(0, 10) ?? null, puntOrdreDia: r.puntOrdreDia,
        informe: inf ? retalla(JSON.stringify({ resumExecutiu: inf.resumExecutiu, punts: filtrarPunts(inf.punts, r.puntOrdreDia, termes) }), 30_000) : null,
      };
    }
  }

  // ── Historial dels interlocutors (regidors) ────────────────────────────────
  const historial: Json[] = [];
  const participantsRegidor = r.participants.filter((p) => p.tipus === "REGIDOR" && p.regidorId);
  for (const p of participantsRegidor.slice(0, 12)) {
    const regidorId = p.regidorId!;
    const h: Json = { participantId: p.id, regidorId, nom: p.nom, bandol: p.bandol };
    if (acces.plens) {
      try {
        const f = await carregarFitxa(espaiId, regidorId);
        if (f) {
          const fx = f.fitxa;
          h.fitxa = {
            carrec: f.regidor.carrec, delegacions: f.regidor.delegacions, grupActual: fx.grupActual, govern: fx.govern,
            activitat: fx.activitat, to: fx.to, paraulesClau: fx.paraulesClau.slice(0, 15),
            posicions: fx.posicions.slice(-15).map((x) => ({ pleId: x.pleId, punt: retalla(x.punt, 200), postura: x.postura, cita: retalla(x.cita, 300), inici: x.inici })),
            compromisos: fx.compromisos.items.slice(-15).map((c) => ({ ...c, text: retalla((c as { text?: string }).text, 300) })),
            contradiccions: fx.contradiccions.slice(-10).map((c) => ({ titol: c.titol, tipus: c.tipus, gravetat: c.gravetat, a: c.a, b: c.b })),
          };
          for (const x of fx.posicions.slice(-15)) idsExtra.add(x.pleId);
        }
      } catch (e) {
        logger.warn({ err: e, regidorId }, "[reunions] fitxa del regidor no disponible");
      }
      const diu: Json[] = [];
      for (const q of consultaTemes.slice(0, 8)) {
        const res = await cercaPlens(espaiId, q, { regidorId, tipus: ["transcripcio"], limit: 4 }, { potDecrets: false }).catch(() => null);
        for (const hit of res?.hits ?? []) {
          diu.push({ tema: retalla(q, 120), pleId: hit.pleId, inici: hit.inici, data: hit.dataPle?.slice(0, 10) ?? null, text: retalla(hit.text, 500) });
          if (hit.pleId) idsExtra.add(hit.pleId);
        }
      }
      h.diuSobreElsTemes = diu;
      const comp = await prisma.municipiCompromis.findMany({
        where: { espaiId, autorRegidorId: regidorId }, orderBy: { createdAt: "desc" }, take: 20,
        select: { id: true, numero: true, text: true, estat: true, pleId: true, inici: true, dataPrevista: true },
      }).catch(() => []);
      h.compromisos = comp.map((c) => ({ compromisId: c.id, numero: c.numero, text: retalla(c.text, 400), estat: c.estat, pleId: c.pleId, inici: c.inici, dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null }));
      for (const c of comp) { idsExtra.add(c.id); if (c.pleId) idsExtra.add(c.pleId); }
    }
    if (acces.personalitat) {
      const perfil = await prisma.municipiRegidorPerfil.findFirst({ where: { regidorId, estat: "COMPLETAT" }, orderBy: { createdAt: "desc" }, select: { id: true, contingut: true } });
      if (perfil?.contingut) {
        h.perfil = retalla(JSON.stringify(perfil.contingut), 8_000);
        if (!restringides.includes("PERFIL")) restringides.push("PERFIL");
      }
    }
    h.reunionsAnteriors = await reunionsAnteriors(espaiId, reunioId, regidorId, acces);
    historial.push(h);
  }
  if (!participantsRegidor.length) limitacions.push("Cap participant és regidor del consistori: no hi ha historial d'interlocutors");
  if (!acces.plens) limitacions.push("Sense accés als plens: no s'inclou què han dit abans els interlocutors");

  // ── Context municipal i posicionament del partit ───────────────────────────
  const contextMunicipal: Json[] = [];
  const fontsCerca = new Set<FontCerca>([...(acces.decrets ? (["DECRET"] as const) : []), ...(acces.juntes ? (["JUNTA"] as const) : []), ...(acces.plens ? (["COMPROMIS", "PLE"] as const) : [])]);
  if (fontsCerca.size) {
    const res = await cercaUniversalMunicipi(espaiId, consultaTemes.join(" ").slice(0, 600), { fonts: fontsCerca, limit: 20 }).catch(() => null);
    for (const hit of res?.hits ?? []) {
      contextMunicipal.push({ font: hit.font, id: hit.id, titol: retalla(hit.titol, 200), data: hit.data?.slice(0, 10) ?? null, text: retalla(hit.text, 600) });
      idsExtra.add(hit.id);
    }
  }
  const posicionament: DossierReunio["posicionamentPartit"] = [];
  if (acces.corpus.intervencions || acces.corpus.coneixement) {
    for (const t of consultaTemes.slice(0, 6)) {
      const fonts = await cercaCorpusPartit(t, acces.corpus, 4).catch(() => []);
      if (fonts.length) {
        posicionament.push({ tema: retalla(t, 200), fonts: fonts as unknown as Json[] });
        for (const f of fonts) idsExtra.add(f.id);
      }
    }
    if (posicionament.length) restringides.push("CORPUS");
  }

  const regidorsPropis = regidors.filter((x) => x.propi).map((x) => x.id);
  const d: DossierReunio = {
    tipus,
    generatAt: new Date().toISOString(),
    municipi: { nom: r.espai.nom },
    nosaltres: {
      partit: "Aliança Catalana",
      grupPropiIds: grups.filter((g) => g.propi).map((g) => g.id),
      regidorsPropisIds: regidorsPropis,
      nota: "Som el grup municipal d'Aliança Catalana: participants amb bandol NOSALTRES (regidors propis i el nostre equip). Tota l'anàlisi és per a NOSALTRES.",
    },
    reunio: {
      id: r.id, titol: r.titol, tipus: r.tipus, estat: r.estat, data: r.dataInici?.toISOString() ?? null, duradaPrevistaMin: r.duradaPrevistaMin,
      format: r.format, lloc: r.lloc, convocant: r.convocant, convocantDetall: r.convocantDetall, objectiu: r.objectiu, context: r.context, temes,
      resultatDesitjat: r.resultatDesitjat, liniesVermelles: r.liniesVermelles, instruccions: r.instruccionsIA, puntOrdreDia: r.puntOrdreDia,
      reunioAnteriorId: r.reunioAnteriorId,
    },
    participants: r.participants.map((p) => ({
      participantId: p.id, tipus: p.tipus, nom: p.nom, carrec: p.carrec, entitat: p.entitat, rolExtern: p.rolExtern, bandol: p.bandol,
      regidorId: p.regidorId, grupMunicipalId: p.grupMunicipalId, grupParlantsId: p.grupParlantsId, previst: p.previst, assistencia: p.assistencia,
    })),
    grupsParlants: r.grupsParlants.map((g) => ({ grupParlantsId: g.id, nom: g.nom, bandol: g.bandol })),
    consistori: { grups, regidors },
    recursos,
    vinculacions: { ple, preparacio },
    historialInterlocutors: historial,
    contextMunicipal,
    posicionamentPartit: posicionament,
    materialDisponible: { recursos: recursos.length, interlocutorsRegidors: participantsRegidor.length, contextMunicipal: contextMunicipal.length, temes: temes.length },
    limitacions,
    fonts: { restringides, perTipus },
    idsExtra: [],
  };
  if (r.reunioAnteriorId) idsExtra.add(r.reunioAnteriorId);

  if (tipus === "CONCLUSIONS") {
    const [prev, grav] = await Promise.all([
      prisma.municipiReunioInforme.findFirst({ where: { reunioId, tipus: "PREVIA" }, orderBy: { createdAt: "desc" }, select: { id: true, contingut: true } }),
      prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { estat: true, versio: true, transcripcio: true, parlantsParticipants: true, segmentsParticipants: true } }),
    ]);
    d.previa = prev ? { previaId: prev.id, contingut: prev.contingut } : null;
    if (prev) idsExtra.add(prev.id);
    if (!prev) d.limitacions.push("No hi ha anàlisi prèvia: la comparativa preparació vs resultat no és possible");
    d.notesResultat = r.notesResultat;
    const t = grav?.estat === "COMPLETAT" ? (grav.transcripcio as PleTranscripcio | null) : null;
    if (t?.segments?.length) {
      const perId = new Map(r.participants.map((p) => [p.id, p]));
      const grupNom = new Map(r.grupsParlants.map((g) => [g.id, g.nom]));
      const linies = tornsReunio(t, grav!.parlantsParticipants, grav!.segmentsParticipants).map((tr) => {
        const p = tr.participantId ? perId.get(tr.participantId) : null;
        const qui = p
          ? `${p.bandol === "NOSALTRES" ? "★" : ""}${p.nom}${p.carrec ? ` (${p.carrec})` : ""}${p.grupParlantsId && grupNom.get(p.grupParlantsId) ? ` · bloc ${grupNom.get(p.grupParlantsId)}` : ""} {p:${p.id}}`
          : `[no identificat, veu ${tr.speaker ?? "?"}]`;
        const segs = tr.segments.length ? `{seg:${tr.segments[0]}${tr.segments.length > 1 ? `-${tr.segments[tr.segments.length - 1]}` : ""}}` : "";
        return `[${Math.round(tr.start)}|${hhmmss(tr.start)}] ${qui}${segs}: ${tr.text}`;
      });
      d.transcripcio = { versio: grav!.versio, linies, nota: "Format: [segons|hh:mm:ss] Nom (càrrec · bloc) {p:participantId}{seg:índexs}: text. ★ = el nostre equip. Cita 'inici' amb els segons." };
      d.estadistiques = calcularEstadistiques(t, grav!.parlantsParticipants, grav!.segmentsParticipants, r.participants);
    } else {
      d.transcripcio = null;
      d.limitacions.push("Sense transcripció completada: les conclusions es basen en l'acta, les notes i els recursos de resultat");
    }
    if (extra.extraccio?.afirmacions.length) d.historialAfirmacions = await historialAfirmacions(espaiId, reunioId, extra.extraccio, r.participants, acces, idsExtra);
    d.materialDisponible.transcripcio = d.transcripcio ? d.transcripcio.linies.length : 0;
    d.materialDisponible.acta = recursos.filter((x) => x.tipus === "ACTA").length;
    d.materialDisponible.notes = recursos.filter((x) => x.tipus === "NOTES").length + (r.notesResultat ? 1 : 0);
  }
  d.idsExtra = [...idsExtra];
  return d;
}

/** Requisit de les conclusions: transcripció completada, acta o notes. */
export function teMaterialConclusions(d: DossierReunio): boolean {
  return !!d.transcripcio || !!d.notesResultat?.trim() || d.recursos.some((x) => x.fase === "RESULTAT");
}

function filtrarPunts(punts: unknown, punt: string | null, termes: string[]): unknown {
  if (!Array.isArray(punts)) return null;
  const p = (punt ?? "").toLowerCase().trim();
  const ok = punts.filter((x) => {
    const s = JSON.stringify(x).toLowerCase();
    return (p && s.includes(p)) || termes.some((t) => s.includes(t));
  });
  return (ok.length ? ok : punts).slice(0, 4);
}

async function textFragmentPle(espaiId: string, pleId: string, rang: { inici?: number; fi?: number; regidorId?: string } | null): Promise<string> {
  const p = await prisma.municipiPle.findFirst({
    where: { id: pleId, espaiId },
    select: { id: true, titol: true, dataPle: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  if (!p) return "";
  const t = p.transcripcio as PleTranscripcio | null;
  if (!t?.segments?.length) return JSON.stringify({ pleId: p.id, titol: p.titol, nota: "Ple sense transcripció" });
  const { tornsEfectius, mapaDe } = await import("./municipi-grups");
  const regidors = new Map((await prisma.municipiRegidor.findMany({ where: { espaiId }, select: { id: true, nom: true } })).map((r) => [r.id, r.nom]));
  const torns = tornsEfectius(t.segments, mapaDe(p.parlantsRegidors), mapaDe(p.segmentsRegidors)).filter(
    (tr) => (rang?.inici == null || tr.end >= rang.inici) && (rang?.fi == null || tr.start <= rang.fi) && (!rang?.regidorId || tr.regidorId === rang.regidorId)
  );
  const linies = torns.map((tr) => `[pleId:${p.id}|${Math.round(tr.start)}] ${tr.regidorId ? `${regidors.get(tr.regidorId) ?? "?"} {r:${tr.regidorId}}` : "[no identificat]"}: ${tr.text}`);
  return `Ple «${p.titol ?? ""}» (${p.dataPle?.toISOString().slice(0, 10) ?? "?"})\n${linies.join("\n")}`;
}

async function resumConclusions(reunioId: string): Promise<unknown> {
  const inf = await prisma.municipiReunioInforme.findFirst({ where: { reunioId, tipus: "CONCLUSIONS" }, orderBy: { createdAt: "desc" }, select: { id: true, contingut: true } });
  if (!inf) return null;
  const c = inf.contingut as Json;
  return { informeId: inf.id, resumExecutiu: c.resumExecutiu, acords: c.acords, desacords: c.desacords, compromisos: c.compromisos, pendents: c.pendents };
}

async function reunionsAnteriors(espaiId: string, reunioId: string, regidorId: string, acces: AccesDossierReunio): Promise<Json[]> {
  const ant = await prisma.municipiReunio.findMany({
    where: { AND: [whereReunionsVisibles(espaiId, acces.access, acces.userId), { id: { not: reunioId } }, { participants: { some: { regidorId } } }, { informes: { some: { tipus: "CONCLUSIONS" } } }] },
    orderBy: { dataInici: "desc" }, take: 3, select: { id: true, titol: true, dataInici: true, participants: { where: { regidorId }, select: { id: true } } },
  });
  const out: Json[] = [];
  for (const a of ant) {
    const inf = await prisma.municipiReunioInforme.findFirst({ where: { reunioId: a.id, tipus: "CONCLUSIONS" }, orderBy: { createdAt: "desc" }, select: { contingut: true } });
    const c = (inf?.contingut ?? {}) as { compromisos?: Array<Json>; desacords?: Array<Json>; participants?: Array<Json> };
    const pid = a.participants[0]?.id;
    out.push({
      reunioId: a.id, titol: a.titol, data: a.dataInici?.toISOString().slice(0, 10) ?? null,
      compromisos: (c.compromisos ?? []).filter((x) => (x.qui as Json | undefined)?.participantId === pid).slice(0, 8),
      posicions: (c.participants ?? []).find((x) => x.participantId === pid)?.posicions ?? [],
      desacords: (c.desacords ?? []).slice(0, 5),
    });
  }
  return out;
}

/** Pas 2 de les conclusions: antecedents de cada afirmació verificable d'un regidor (sense LLM). */
async function historialAfirmacions(
  espaiId: string,
  reunioId: string,
  ex: ExtraccioReunio,
  participants: Array<{ id: string; regidorId: string | null }>,
  acces: AccesDossierReunio,
  ids: Set<string>
): Promise<NonNullable<DossierReunio["historialAfirmacions"]>> {
  const regidorDe = new Map(participants.filter((p) => p.regidorId).map((p) => [p.id, p.regidorId!]));
  const out: NonNullable<DossierReunio["historialAfirmacions"]> = [];
  const fonts = new Set<FontCerca>([...(acces.decrets ? (["DECRET"] as const) : []), ...(acces.juntes ? (["JUNTA"] as const) : [])]);
  let n = 0;
  for (const [i, a] of ex.afirmacions.entries()) {
    const regidorId = a.participantId ? regidorDe.get(a.participantId) : undefined;
    if (!regidorId || n >= 40) continue;
    n++;
    const antecedents: Json[] = [];
    if (acces.plens) {
      const res = await cercaPlens(espaiId, a.text, { regidorId, tipus: ["transcripcio"], limit: 3 }, { potDecrets: false }).catch(() => null);
      for (const h of res?.hits ?? []) {
        antecedents.push({ tipus: "PLE", id: h.pleId, data: h.dataPle?.slice(0, 10) ?? null, inici: h.inici, cita: retalla(h.text, 400) });
        if (h.pleId) ids.add(h.pleId);
      }
      const termes = termesDe(a.text).slice(0, 5);
      if (termes.length) {
        const comp = await prisma.municipiCompromis.findMany({
          where: { espaiId, autorRegidorId: regidorId, OR: termes.map((t) => ({ text: { contains: t, mode: "insensitive" as const } })) },
          take: 3, select: { id: true, text: true, estat: true, pleId: true, inici: true, createdAt: true },
        }).catch(() => []);
        for (const c of comp) {
          antecedents.push({ tipus: "COMPROMIS", id: c.id, data: c.createdAt.toISOString().slice(0, 10), estat: c.estat, pleId: c.pleId, inici: c.inici, cita: retalla(c.text, 400) });
          ids.add(c.id);
        }
      }
    }
    if (fonts.size) {
      const res = await cercaUniversalMunicipi(espaiId, a.text, { fonts, limit: 3 }).catch(() => null);
      for (const h of res?.hits ?? []) {
        antecedents.push({ tipus: h.font === "JUNTA" ? "JUNTA_ACORD" : "DECRET", id: h.id, data: h.data?.slice(0, 10) ?? null, cita: retalla(h.text, 400) });
        ids.add(h.id);
      }
    }
    for (const ra of await reunionsAnteriors(espaiId, reunioId, regidorId, acces)) {
      antecedents.push({ tipus: "REUNIO", ...ra });
      ids.add(ra.reunioId as string);
    }
    out.push({ afirmacio: i, participantId: a.participantId ?? null, text: a.text, antecedents });
  }
  return out;
}

/** Tots els ids que la IA pot citar. */
export function idsDossierReunio(d: DossierReunio): Set<string> {
  const ids = new Set<string>([d.reunio.id, ...d.idsExtra]);
  for (const p of d.participants) {
    ids.add(p.participantId as string);
    if (p.regidorId) ids.add(p.regidorId as string);
    if (p.grupMunicipalId) ids.add(p.grupMunicipalId as string);
  }
  for (const g of d.grupsParlants) ids.add(g.grupParlantsId as string);
  for (const t of d.reunio.temes) ids.add(t.id);
  for (const r of d.recursos) ids.add(r.recursId);
  for (const g of d.consistori.grups) ids.add(g.id as string);
  for (const r of d.consistori.regidors) ids.add(r.id as string);
  if (d.previa) ids.add(d.previa.previaId);
  if (d.vinculacions.ple) ids.add(d.vinculacions.ple.pleId as string);
  if (d.vinculacions.preparacio) ids.add(d.vinculacions.preparacio.preparacioId as string);
  return ids;
}

/** Text del dossier per al model, retallat progressivament fins a `max` caràcters. */
export function dossierReunioPerModel(d: DossierReunio, max: number): string {
  const { idsExtra: _ids, ...net } = d;
  void _ids;
  let s = JSON.stringify(net);
  if (s.length <= max) return s;
  const c = JSON.parse(s) as Omit<DossierReunio, "idsExtra">;
  const passos: Array<() => void> = [
    () => c.recursos.forEach((r) => { if (r.text.length > 20_000) { r.text = `${r.text.slice(0, 20_000)} […]`; r.retallat = true; } }),
    () => { c.contextMunicipal = c.contextMunicipal.slice(0, 10); c.posicionamentPartit = c.posicionamentPartit.map((p) => ({ ...p, fonts: p.fonts.slice(0, 2) })); },
    () => c.historialInterlocutors.forEach((h) => { h.diuSobreElsTemes = ((h.diuSobreElsTemes as Json[]) ?? []).slice(0, 8); if (h.fitxa) (h.fitxa as Json).contradiccions = []; if (typeof h.perfil === "string") h.perfil = retalla(h.perfil, 3_000); }),
    () => {
      if (c.transcripcio) c.transcripcio.linies = c.transcripcio.linies.map((l) => (l.includes("] ★") ? l : l.length > 400 ? `${l.slice(0, 400)}…` : l));
    },
    () => c.recursos.forEach((r) => { if (r.text.length > 6_000) { r.text = `${r.text.slice(0, 6_000)} […]`; r.retallat = true; } }),
  ];
  for (const p of passos) {
    p();
    s = JSON.stringify(c);
    if (s.length <= max) return s;
  }
  return s.slice(0, max);
}
