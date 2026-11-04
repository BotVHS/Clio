/**
 * Anàlisi de perfil i personalitat d'un regidor/a amb IA — execució en segon
 * pla. NOMÉS servidor.
 *
 *   llancarPerfil → MunicipiRegidorPerfil PENDENT → cua en memòria (una feina
 *   alhora: el model propi de RunPod és una sola GPU) → PROCESSANT →
 *   decretsLLM (RunPod; si no està configurat, el proveïdor general) →
 *   normalitzaPerfil → COMPLETAT | ERROR.
 *
 * En reiniciar Clio, les anàlisis PENDENT/PROCESSANT recents es tornen a
 * encuar el primer cop que algú consulta o llança un perfil; les antigues
 * queden en ERROR.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { decretsLLM, pressupostCaracters, proveidorDecrets, type PreferenciaIA } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { GRUP_NO_ADSCRIT, REGIDOR_ROL_LABEL, type GrupMunicipal, type Regidor } from "./municipi-grups";
import { ESTAT_COMPROMIS_LABEL, POSTURA_LABEL, SENTIT_LABEL, TIPUS_INTERACCIO_LABEL, type AnalisiMultiV2 } from "./municipi-plens-ia";
import type { FitxaRegidor } from "./municipi-regidor-fitxa";
import { carregarFitxa, nomsUsuaris } from "./municipi-regidor-fitxa-server";
import {
  construirPromptPerfil,
  extreureObjecteJson,
  normalitzaPerfil,
  SYSTEM_PERFIL,
  type CodisPerfil,
  type ContextPerfil,
  type EstatPerfil,
  type FontsPerfil,
  type PerfilDto,
  type PerfilIA,
  type TipusDocumentRegidor,
} from "./municipi-regidor-perfil";

// ─── Configuració ────────────────────────────────────────────────────────────

/** Pressupost de caràcters del context: el model propi té 131K tokens; el general, menys. */
const MAX_TOKENS_SORTIDA = 18_000;
/** Una feina «en curs» més antiga que això sense estar a la cua és òrfena */
const MAX_EDAT_RECUPERABLE_MS = 2 * 60 * 60_000;

export function perfilDisponible(preferit: PreferenciaIA = "AUTO"): { disponible: boolean; model: string | null } {
  const p = proveidorDecrets(preferit, "PERFILS");
  return { disponible: !!p, model: p?.model ?? null };
}

// ─── Serialització ───────────────────────────────────────────────────────────

type PerfilRow = {
  id: string; estat: string; contingut: Prisma.JsonValue | null; error: string | null; model: string | null;
  fonts: Prisma.JsonValue | null; autorId: string | null; createdAt: Date; completatAt: Date | null;
};

export function serialitzarPerfil(p: PerfilRow, autors: Map<string, string>): PerfilDto {
  return {
    id: p.id,
    estat: p.estat as EstatPerfil,
    contingut: (p.contingut as unknown as PerfilIA | null) ?? null,
    error: p.error,
    model: p.model,
    fonts: (p.fonts as unknown as FontsPerfil | null) ?? null,
    autorNom: p.autorId ? autors.get(p.autorId) ?? null : null,
    createdAt: p.createdAt.toISOString(),
    completatAt: p.completatAt?.toISOString() ?? null,
  };
}

export async function llistarPerfils(espaiId: string, regidorId: string): Promise<PerfilDto[]> {
  await recuperarOrfes();
  const rows = await prisma.municipiRegidorPerfil.findMany({
    where: { espaiId, regidorId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const autors = await nomsUsuaris(rows.map((r) => r.autorId));
  return rows.map((r) => serialitzarPerfil(r, autors));
}

// ─── Cua en memòria ──────────────────────────────────────────────────────────

const cua: string[] = [];
const enCurs = new Set<string>();
let recuperat = false;

function encua(id: string) {
  if (enCurs.has(id) || cua.includes(id)) return;
  cua.push(id);
  void bomba();
}

async function bomba(): Promise<void> {
  if (enCurs.size > 0) return;
  const id = cua.shift();
  if (!id) return;
  enCurs.add(id);
  try {
    await processarPerfil(id);
  } catch (e) {
    logger.error({ err: e, perfilId: id }, "[regidor-perfil] error inesperat");
  } finally {
    enCurs.delete(id);
    void bomba();
  }
}

/** Una anàlisi en curs (o a la cua) per a aquest regidor? */
export async function perfilEnCurs(regidorId: string): Promise<boolean> {
  await recuperarOrfes();
  return (await prisma.municipiRegidorPerfil.count({ where: { regidorId, estat: { in: ["PENDENT", "PROCESSANT"] } } })) > 0;
}

/** Crea l'anàlisi (PENDENT) i l'encua. */
export async function llancarPerfil(opts: { espaiId: string; regidorId: string; autorId: string }): Promise<PerfilRow> {
  const row = await prisma.municipiRegidorPerfil.create({
    data: { espaiId: opts.espaiId, regidorId: opts.regidorId, autorId: opts.autorId, estat: "PENDENT", model: proveidorDecrets(await preferenciaIaEspai(opts.espaiId, "PERFILS"), "PERFILS")?.model ?? null },
  });
  encua(row.id);
  return row;
}

async function recuperarOrfes(): Promise<void> {
  if (recuperat) return;
  recuperat = true;
  try {
    const orfes = await prisma.municipiRegidorPerfil.findMany({
      where: { estat: { in: ["PENDENT", "PROCESSANT"] } },
      select: { id: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    const limit = Date.now() - MAX_EDAT_RECUPERABLE_MS;
    for (const o of orfes) {
      if (enCurs.has(o.id) || cua.includes(o.id)) continue;
      if (o.createdAt.getTime() < limit) {
        await prisma.municipiRegidorPerfil.update({ where: { id: o.id }, data: { estat: "ERROR", error: "Anàlisi interrompuda (reinici del servidor). Torna-la a llançar." } });
      } else {
        await prisma.municipiRegidorPerfil.update({ where: { id: o.id }, data: { estat: "PENDENT" } });
        encua(o.id);
      }
    }
  } catch (e) {
    recuperat = false;
    logger.warn({ err: e }, "[regidor-perfil] no s'han pogut recuperar les anàlisis pendents");
  }
}

// ─── Processament ────────────────────────────────────────────────────────────

async function processarPerfil(id: string): Promise<void> {
  const reclamat = await prisma.municipiRegidorPerfil.updateMany({ where: { id, estat: "PENDENT" }, data: { estat: "PROCESSANT", error: null } });
  if (!reclamat.count) return;
  const perfil = await prisma.municipiRegidorPerfil.findUnique({ where: { id }, select: { espaiId: true, regidorId: true } });
  if (!perfil) return;
  const inici = Date.now();
  try {
    const preferit = await preferenciaIaEspai(perfil.espaiId, "PERFILS");
    const prov = proveidorDecrets(preferit, "PERFILS");
    if (!prov) throw new Error("No hi ha cap model d'IA configurat (RunPod o proveïdor general)");
    const preparat = await prepararContextPerfil(perfil.espaiId, perfil.regidorId);
    if (!preparat) throw new Error("El regidor ja no existeix");
    const { dades, ctx, codis, elementsIA, elementsTransversal } = preparat;
    // Tot el context del model (amb el worker per defecte, ~800.000 caràcters)
    const pressupost = pressupostCaracters(prov.id, MAX_TOKENS_SORTIDA);
    const prompt = construirPromptPerfil(ctx, pressupost);
    const r = await decretsLLM(prompt.system, prompt.user, { json: true, maxTokens: MAX_TOKENS_SORTIDA, temperature: 0.3, timeoutMs: 25 * 60_000, preferit, us: "PERFILS" });
    let brut = extreureObjecteJson(r.text);
    if (!brut) {
      // Segon intent barat: només reparar el format
      const rep = await decretsLLM(
        `${SYSTEM_PERFIL}\n\nEt passo una resposta que no és JSON vàlid. Retorna-la com un únic objecte JSON vàlid, sense canviar-ne el contingut.`,
        r.text.slice(0, 60_000),
        { json: true, maxTokens: MAX_TOKENS_SORTIDA, temperature: 0, timeoutMs: 10 * 60_000, preferit, us: "PERFILS" }
      );
      brut = extreureObjecteJson(rep.text);
    }
    const norm = brut ? normalitzaPerfil(brut, codis) : null;
    if (!norm) throw new Error("El model no ha retornat una anàlisi vàlida");
    const fonts: FontsPerfil = {
      ...prompt.fonts,
      plens: dades.fitxa.activitat.plensMandat || dades.fitxa.activitat.plensAmbParaula,
      plensAmbAnalisi: dades.fitxa.qualitat.plensMandatAmbAnalisi,
      elementsIA,
      elementsTransversal,
      proveidor: r.proveidor,
      avisos: norm.avisos,
      durada: Math.round((Date.now() - inici) / 1000),
    };
    await prisma.municipiRegidorPerfil.update({
      where: { id },
      data: {
        estat: "COMPLETAT",
        contingut: norm.perfil as unknown as Prisma.InputJsonValue,
        fonts: fonts as unknown as Prisma.InputJsonValue,
        model: r.model,
        completatAt: new Date(),
        error: null,
      },
    });
    logger.info({ perfilId: id, regidorId: perfil.regidorId, s: fonts.durada, chars: fonts.caractersTotals }, "[regidor-perfil] anàlisi completada");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.warn({ err: e, perfilId: id }, "[regidor-perfil] anàlisi fallida");
    await prisma.municipiRegidorPerfil.update({ where: { id }, data: { estat: "ERROR", error: msg.slice(0, 1000) } }).catch(() => null);
  }
}

// ─── Anàlisis fetes fora de Clio (MCP) ───────────────────────────────────────

/** Dades de la fitxa, documents i context amb codis (el mateix que rep el model de Clio). */
export async function prepararContextPerfil(espaiId: string, regidorId: string) {
  const dades = await carregarFitxa(espaiId, regidorId, { ambTorns: true });
  if (!dades) return null;
  const docs = await prisma.municipiRegidorDocument.findMany({
    where: { regidorId, espaiId },
    orderBy: [{ data: "desc" }, { createdAt: "desc" }],
    select: { tipus: true, nom: true, url: true, data: true, notes: true, text: true },
  });
  return { dades, ...contextDe(dades, docs) };
}

/** Prompt complet (system + dades + format) per fer l'anàlisi fora de Clio. */
export async function promptPerfilExtern(espaiId: string, regidorId: string, pressupost: number) {
  const preparat = await prepararContextPerfil(espaiId, regidorId);
  if (!preparat) return null;
  return { ...preparat, prompt: construirPromptPerfil(preparat.ctx, pressupost) };
}

export class PerfilInvalidError extends Error {}

function fontsBase(dades: { fitxa: FitxaRegidor }, extra: Partial<FontsPerfil>): FontsPerfil {
  return {
    plens: dades.fitxa.activitat.plensMandat || dades.fitxa.activitat.plensAmbParaula,
    plensAmbAnalisi: dades.fitxa.qualitat.plensMandatAmbAnalisi,
    tornsTotals: 0, tornsMostrejats: 0, caractersTranscripcio: 0, elementsIA: 0, elementsTransversal: 0,
    documents: 0, caractersDocuments: 0, caractersTotals: 0,
    ...extra,
  };
}

/**
 * Desa una anàlisi feta per una IA externa (client MCP) com a versió nova
 * COMPLETADA. `contingut` segueix FORMAT_PERFIL (codis P/R o ids reals).
 */
export async function desarPerfilExtern(opts: { espaiId: string; regidorId: string; autorId: string; contingut: unknown; model: string }) {
  const preparat = await prepararContextPerfil(opts.espaiId, opts.regidorId);
  if (!preparat) throw new PerfilInvalidError("El regidor no existeix");
  const norm = normalitzaPerfil(opts.contingut, preparat.codis);
  if (!norm) throw new PerfilInvalidError("L'anàlisi no és vàlida: com a mínim cal `resum`");
  const fonts = fontsBase(preparat.dades, {
    tornsTotals: preparat.ctx.torns.length,
    elementsIA: preparat.elementsIA,
    elementsTransversal: preparat.elementsTransversal,
    documents: preparat.ctx.documents.length,
    proveidor: "MCP",
    avisos: norm.avisos,
  });
  const row = await prisma.municipiRegidorPerfil.create({
    data: {
      espaiId: opts.espaiId, regidorId: opts.regidorId, autorId: opts.autorId, estat: "COMPLETAT", model: opts.model,
      contingut: norm.perfil as unknown as Prisma.InputJsonValue, fonts: fonts as unknown as Prisma.InputJsonValue, completatAt: new Date(),
    },
  });
  return { row, avisos: norm.avisos };
}

/**
 * Edita una anàlisi COMPLETADA: substitueix les seccions de primer nivell de
 * `canvis` (mateix format que FORMAT_PERFIL) i torna a normalitzar-la. Deixa
 * constància de l'edició a `fonts.edicions`.
 */
export async function editarPerfil(opts: { espaiId: string; regidorId: string; perfilId: string; autorId: string; canvis: Record<string, unknown>; model: string }) {
  const actual = await prisma.municipiRegidorPerfil.findFirst({ where: { id: opts.perfilId, espaiId: opts.espaiId, regidorId: opts.regidorId } });
  if (!actual) return null;
  if (actual.estat !== "COMPLETAT" || !actual.contingut) throw new PerfilInvalidError("Només es poden editar les anàlisis completades");
  const preparat = await prepararContextPerfil(opts.espaiId, opts.regidorId);
  if (!preparat) return null;
  const base = actual.contingut as Record<string, unknown>;
  const norm = normalitzaPerfil({ ...base, ...opts.canvis }, preparat.codis);
  if (!norm) throw new PerfilInvalidError("L'anàlisi resultant no és vàlida (cal `resum`)");
  const fontsAntigues = (actual.fonts as unknown as FontsPerfil | null) ?? fontsBase(preparat.dades, {});
  const fonts: FontsPerfil = {
    ...fontsAntigues,
    avisos: norm.avisos.length ? norm.avisos : fontsAntigues.avisos,
    edicions: [...(fontsAntigues.edicions ?? []), { at: new Date().toISOString(), autorId: opts.autorId, model: opts.model, seccions: Object.keys(opts.canvis) }].slice(-50),
  };
  const row = await prisma.municipiRegidorPerfil.update({
    where: { id: actual.id },
    data: { contingut: norm.perfil as unknown as Prisma.InputJsonValue, fonts: fonts as unknown as Prisma.InputJsonValue },
  });
  return { row, avisos: norm.avisos };
}

// ─── Context ─────────────────────────────────────────────────────────────────

type DocCtx = { tipus: string; nom: string; url: string | null; data: Date | null; notes: string | null; text: string | null };

function m(segons: number): string {
  return `${Math.round(segons / 60)} min`;
}

function pct(v: number | null | undefined): string {
  return v == null ? "—" : `${Math.round(v)} %`;
}

function dec(v: number | null | undefined): string {
  return v == null ? "—" : v.toFixed(2);
}

/** Construeix el context textual de la fitxa amb codis curts per a plens (P) i regidors (R). */
export function contextDe(
  dades: { fitxa: FitxaRegidor; regidor: Regidor; grups: GrupMunicipal[]; regidors: Regidor[]; plens: Array<{ id: string; titol: string | null; dataPle: string | null }>; torns: Array<{ pleId: string; ordrePle: number; inici: number; text: string; abans: { regidorId: string | null; text: string } | null }>; multi: AnalisiMultiV2 | null },
  docs: DocCtx[]
): { ctx: ContextPerfil; codis: CodisPerfil; elementsIA: number; elementsTransversal: number } {
  const { fitxa: f, regidor: r } = dades;
  const grupPerId = new Map(dades.grups.map((g) => [g.id, g]));
  const nomGrup = (id: string | null | undefined) => (!id ? "sense grup" : id === GRUP_NO_ADSCRIT ? "no adscrit/a" : grupPerId.get(id)?.sigles || grupPerId.get(id)?.nom || "grup desconegut");

  // Codis
  const codiPle = new Map<string, string>();
  const plensCodis: ContextPerfil["plens"] = [];
  const plenInfo = new Map(dades.plens.map((p) => [p.id, p]));
  f.serie.forEach((s, i) => {
    const codi = `P${i + 1}`;
    codiPle.set(s.pleId, codi);
    const p = plenInfo.get(s.pleId);
    plensCodis.push({ codi, titol: `${(s.data ?? "").slice(0, 10) || s.periode || "sense data"} · ${p?.titol ?? "Ple"}` });
  });
  const codiReg = new Map<string, string>();
  const regCodis: ContextPerfil["regidors"] = [];
  dades.regidors.forEach((x, i) => {
    const codi = `R${i + 1}`;
    codiReg.set(x.id, codi);
    regCodis.push({ codi, nom: x.nom, grup: x.noAdscrit ? "no adscrit/a" : x.grupId ? nomGrup(x.grupId) : null });
  });
  const P = (id: string) => codiPle.get(id) ?? "P?";
  const R = (id: string | null | undefined) => (id ? `${codiReg.get(id) ?? "R?"} ${dades.regidors.find((x) => x.id === id)?.nom ?? ""}`.trim() : "—");
  const t = (s: number | null | undefined) => (s == null ? "" : ` t=${Math.floor(s)}`);
  const cita = (c: string | null | undefined) => (c ? ` «${c.slice(0, 300)}»` : "");

  const seccions: ContextPerfil["seccions"] = [];
  // Identitat
  const traj = f.trajectoria.map((a) => `${a.tipus === "GRUP" ? nomGrup(a.grupId) : a.tipus === "NO_ADSCRIT" ? "no adscrit/a" : "sense grup"} (${a.desde?.slice(0, 10) ?? "inici"} → ${a.fins?.slice(0, 10) ?? "ara"})`).join("; ");
  seccions.push({
    titol: "Identitat i trajectòria",
    cos: [
      `Nom: ${r.nom} (${codiReg.get(r.id)})`,
      `Rol: ${REGIDOR_ROL_LABEL[r.rol]}${r.carrec ? ` · Càrrec: ${r.carrec}` : ""}${r.portaveu ? " · Portaveu del grup" : ""}`,
      `Grup actual: ${nomGrup(f.grupActual)}${f.govern === true ? " (equip de govern)" : f.govern === false ? " (oposició)" : ""}`,
      `Trajectòria de grups: ${traj}`,
      r.delegacions ? `Delegacions: ${r.delegacions}` : "",
      `Mandat: ${r.dataAlta?.slice(0, 10) ?? "des de l'inici"} → ${r.dataBaixa?.slice(0, 10) ?? "actualment en el càrrec"}${r.motiuBaixa ? ` (${r.motiuBaixa})` : ""}`,
      f.substitueix ? `Va substituir: ${f.substitueix.nom}` : "",
      f.substitut ? `El/la va substituir: ${f.substitut.nom}` : "",
    ].filter(Boolean).join("\n"),
  });

  // Dades automàtiques
  const a = f.activitat;
  seccions.push({
    titol: "Activitat calculada per Clio (dades objectives)",
    cos: [
      `Plens del seu mandat: ${a.plensMandat} (de ${a.plensTotals} transcrits); hi va intervenir en ${a.plensAmbParaula} (assistència activa ${pct(a.assistenciaActiva)})`,
      `Temps total de paraula: ${m(a.segons)}; per ple: ${m(a.segonsPerPle)} (mitjana del consistori: ${m(a.mitjanaConsistoriPerPle)})`,
      `Torns: ${a.torns} (${a.intervencions} intervencions ≥ 20 s, ${a.interjeccions} interjeccions); ritme ${a.ritme ?? "—"} paraules/min`,
      a.rangTemps ? `Rànquing per temps total: ${a.rangTemps.posicio}a posició de ${a.rangTemps.de}` : "",
      a.rangPerPle ? `Rànquing per temps per ple: ${a.rangPerPle.posicio}a de ${a.rangPerPle.de}` : "",
      `Quota del temps del seu grup: ${pct(a.pctTempsGrup)}; del temps del consistori: ${pct(a.pctTempsConsistori)}`,
      `Evolució per ple (codi: min, posició): ${f.serie.filter((s) => s.enMandat || s.segons > 0).map((s) => `${P(s.pleId)}: ${Math.round(s.segons / 60)}′${s.posicio ? ` #${s.posicio}` : ""}`).join(", ")}`,
      `To mitjà (anàlisis IA, ${f.to.plens} plens): sentiment ${dec(f.to.sentiment)} (−1…1), confrontació ${dec(f.to.confrontacio)}, formalitat ${dec(f.to.formalitat)}, càrrega emocional ${dec(f.to.carregaEmocional)} (0…1)`,
      f.temes.length ? `Temps de paraula per tema: ${f.temes.slice(0, 15).map((x) => `${x.tema} ${m(x.segons)}`).join("; ")}` : "",
      f.paraulesClau.length ? `Paraules que fa servir més que la resta: ${f.paraulesClau.map((x) => `${x.terme} (${x.n})`).join(", ")}` : "",
    ].filter(Boolean).join("\n"),
  });

  // Vots
  const v = f.vots;
  seccions.push({
    titol: "Vots",
    cos: [
      `Votacions amb sentit conegut: ${v.votacions} — a favor ${v.perSentit.FAVOR}, en contra ${v.perSentit.CONTRA}, abstenció ${v.perSentit.ABSTENCIO}, absent ${v.perSentit.ABSENT}`,
      `Coincidència amb el seu grup: ${pct(v.coincidenciaGrup)}; trencaments de disciplina: ${v.trencaments.length}`,
      ...v.trencaments.slice(0, 30).map((x) => `- ${P(x.pleId)}${t(x.inici)} «${x.punt}»: el grup ${SENTIT_LABEL[x.sentitGrup]}, ell/a ${SENTIT_LABEL[x.sentitPropi]} (${x.resultat})`),
    ].join("\n"),
  });

  let elementsIA = 0;
  const llista = <T,>(titol: string, items: T[], fmt: (x: T) => string, max = 40) => {
    if (!items.length) return;
    elementsIA += Math.min(items.length, max);
    seccions.push({ titol: `${titol} (${items.length})`, cos: items.slice(0, max).map((x) => `- ${fmt(x)}`).join("\n") });
  };
  llista("Posicions en punts de l'ordre del dia (anàlisi IA)", f.posicions, (x) => `${P(x.pleId)}${t(x.inici)} ${POSTURA_LABEL[x.postura] ?? x.postura} «${x.punt}»${x.arguments.length ? `: ${x.arguments.slice(0, 3).join(" / ")}` : ""}${cita(x.cita)}`, 60);
  llista("Preguntes que fa", f.preguntes.fetes, (x) => `${P(x.pleId)}${t(x.inici)} a ${R(x.altreRegidorId)}: ${x.pregunta.slice(0, 300)}${x.satisfactoria === true ? " [resposta satisfactòria]" : x.satisfactoria === false ? " [resposta no satisfactòria]" : ""}`);
  llista("Preguntes que rep", f.preguntes.rebudes, (x) => `${P(x.pleId)}${t(x.inici)} de ${R(x.altreRegidorId)}: ${x.pregunta.slice(0, 300)}${x.resposta ? ` → resposta: ${x.resposta.slice(0, 300)}` : ""}${x.satisfactoria === false ? " [no respon realment]" : ""}`);
  llista("Interaccions (rèpliques, retrets, al·lusions...)", f.interaccions.items, (x) => `${P(x.pleId)}${t(x.inici)} ${x.direccio === "FETA" ? `ell/a → ${x.altreRegidorId ? R(x.altreRegidorId) : `grup ${nomGrup(x.altreGrupId)}`}` : `${R(x.altreRegidorId)} → ell/a`} ${TIPUS_INTERACCIO_LABEL[x.tipus] ?? x.tipus}${x.confrontacio != null ? ` (confrontació ${dec(x.confrontacio)})` : ""}${cita(x.cita)}`, 80);
  seccions.push({
    titol: "Relacions agregades",
    cos: [
      `A qui s'adreça: ${f.interaccions.objectius.slice(0, 12).map((x) => `${x.esGrup ? `grup ${nomGrup(x.id)}` : R(x.id)} ×${x.n} (retrets ${x.retrets}, acords ${x.acords}, confrontació ${dec(x.confrontacio)})`).join("; ") || "—"}`,
      `Qui se li adreça: ${f.interaccions.origens.slice(0, 12).map((x) => `${R(x.id)} ×${x.n} (retrets ${x.retrets}, confrontació ${dec(x.confrontacio)})`).join("; ") || "—"}`,
    ].join("\n"),
  });
  llista("Propostes i mocions que presenta", f.propostes, (x) => `${P(x.pleId)}${t(x.inici)} ${x.titol}${x.resultat ? ` → ${x.resultat}` : ""}`);
  llista("Anuncis", f.anuncis, (x) => `${P(x.pleId)}${t(x.inici)} ${x.text.slice(0, 300)}`);
  llista("Compromisos que ha fet (amb l'estat del seguiment)", f.compromisos.items, (x) => `#${x.numero} ${P(x.pleId)}${t(x.inici)} ${x.text.slice(0, 300)} → ${ESTAT_COMPROMIS_LABEL[x.estat]}${x.vencut ? " (vençut)" : ""}`);
  llista("Contradiccions detectades", f.contradiccions, (x) => `[${x.origen === "PLE" ? "en un ple" : "entre plens"}] ${x.titol}: ${P(x.a.pleId)}${t(x.a.inici)}${cita(x.a.text)}${x.b ? ` vs ${P(x.b.pleId)}${t(x.b.inici)}${cita(x.b.text)}` : ""}`);

  // Transversal
  let elementsTransversal = 0;
  const llistaT = <T,>(titol: string, items: T[], fmt: (x: T) => string, max = 40) => {
    if (!items.length) return;
    elementsTransversal += Math.min(items.length, max);
    seccions.push({ titol: `${titol} (${items.length})`, cos: items.slice(0, max).map((x) => `- ${fmt(x)}`).join("\n") });
  };
  llistaT("Verificació de fets de les seves afirmacions (transversal)", f.verificacions.items, (x) => `${P(x.ref.pleId)}${t(x.ref.inici)} «${x.afirmacio.slice(0, 300)}» → ${x.veredicte} (confiança ${Math.round(x.confianca * 100)} %): ${x.evidencia.slice(0, 300)}`);
  llistaT("Cites clau (transversal)", f.citesClau, (x) => `${P(x.ref.pleId)}${t(x.ref.inici)} [${x.tema}] «${x.cita}»`);
  llistaT("Alertes i novetats que l'esmenten", f.alertes, (x) => x.text.slice(0, 400));
  if (dades.multi?.posicionsTema?.length && f.grupActual) {
    const pos = dades.multi.posicionsTema.flatMap((pt) => pt.posicions.filter((p) => p.grupId === f.grupActual).map((p) => `${pt.tema}: ${p.postura.toFixed(2)} (estabilitat ${p.estabilitat.toFixed(2)})`));
    if (pos.length) {
      elementsTransversal += pos.length;
      seccions.push({ titol: "Postura del seu grup per tema (transversal, −1 en contra … 1 a favor)", cos: pos.join("\n") });
    }
  }

  const ctx: ContextPerfil = {
    seccions,
    plens: plensCodis,
    regidors: regCodis,
    torns: dades.torns.map((x) => ({
      ple: P(x.pleId),
      ordrePle: x.ordrePle,
      inici: x.inici,
      text: x.text,
      abans: x.abans ? { qui: x.abans.regidorId ? R(x.abans.regidorId) : "altre parlant", text: x.abans.text } : null,
    })),
    documents: docs.map((d) => ({
      tipus: d.tipus as TipusDocumentRegidor,
      nom: d.nom,
      data: d.data?.toISOString().slice(0, 10) ?? null,
      url: d.url,
      notes: d.notes,
      text: d.text ?? "",
    })),
  };
  const codis: CodisPerfil = {
    plens: Object.fromEntries(Array.from(codiPle.entries()).map(([id, c]) => [c, id])),
    regidors: Object.fromEntries(dades.regidors.map((x) => [codiReg.get(x.id)!, { id: x.id, nom: x.nom, grupId: x.noAdscrit ? null : x.grupId }])),
    grups: Object.fromEntries(dades.grups.map((g) => [g.sigles || g.nom, { id: g.id, nom: g.nom }])),
  };
  return { ctx, codis, elementsIA, elementsTransversal };
}
