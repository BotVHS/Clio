/**
 * Programa electoral — generació de documents (Markdown, HTML imprimible, DOCX).
 *
 *  Punt:     informe_treball (intern, tot) · document_definitiu (públic) · fitxa_debat (1-2 pàgines)
 *  Programa: programa_complet · argumentari
 *
 * Flux: control d'accés (resolAcces + exigeix "exportar") → càrrega del dossier
 * (servei.carregarDossier*) → construcció de la IR (DocBloc[]) → renderitzat →
 * registre de l'exportació (activitat + auditoria).
 *
 * L'API pública d'aquest fitxer la fan servir les rutes REST i l'eina MCP:
 * no en canvieu les signatures.
 */

import { cometes } from "../constants";
import {
  AMBIT_LABEL,
  ODS_LABEL,
  PRIORITAT_LABEL,
  PROGRAMA_ESTAT_LABEL,
  PUNT_ESTAT_LABEL,
  VINCLE_TIPUS_LABEL,
  type ElementEstatT,
  type PrioritatT,
  type VincleTipusT,
} from "../constants";
import { TIPUS_CATALEG, TIPUS_ELEMENT, formatEuros, importMesura, redactaDades, type TipusElementT } from "../tipus";
import { ProgramaError, exigeix, programaDelPunt, resolAcces, type Actor } from "../acces";
import {
  carregarDossierPrograma,
  carregarDossierPunt,
  registrarExportacio,
  type DossierPrograma,
  type DossierPunt,
} from "../servei";
import type { ElementDTO, ProgramaConfiguracio } from "../types";
import {
  camp,
  escMd,
  estatElement,
  etiquetaOpcio,
  fmtData,
  fmtDataHora,
  mdLinia,
  nomPartit,
  pillElement,
  pillPunt,
  slug,
  type CellV,
  type DocBloc,
  type DocModel,
} from "./ir";
import { renderMarkdown } from "./render-markdown";
import { renderHtml } from "./render-html";
import { renderDocx } from "./render-docx";

export type DocumentPuntTipus = "informe_treball" | "document_definitiu" | "fitxa_debat";
export type DocumentProgramaTipus = "programa_complet" | "argumentari";
export type FormatDoc = "md" | "html" | "docx";

export interface DocResultat {
  contentType: string;
  filename: string;
  body: string | Buffer;
}

export const DOCUMENTS_PUNT: DocumentPuntTipus[] = ["informe_treball", "document_definitiu", "fitxa_debat"];
export const DOCUMENTS_PROGRAMA: DocumentProgramaTipus[] = ["programa_complet", "argumentari"];
export const FORMATS_DOC: FormatDoc[] = ["md", "html", "docx"];

const CONTENT_TYPE: Record<FormatDoc, string> = {
  md: "text/markdown; charset=utf-8",
  html: "text/html; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

async function render(doc: DocModel, format: FormatDoc, filenameBase: string, fragment?: boolean): Promise<DocResultat> {
  const filename = `${filenameBase || "document"}.${format}`;
  if (format === "md") return { contentType: CONTENT_TYPE.md, filename, body: renderMarkdown(doc) };
  if (format === "html") return { contentType: CONTENT_TYPE.html, filename, body: renderHtml(doc, { fragment }) };
  return { contentType: CONTENT_TYPE.docx, filename, body: await renderDocx(doc) };
}

// ─── Utilitats de contingut ──────────────────────────────────────────────────

type El = Pick<ElementDTO, "id" | "tipus" | "titol" | "contingut" | "dades" | "estat" | "prioritat" | "data" | "assignat" | "dataLimit" | "vots" | "parentId" | "vincleTipus" | "puntId" | "ordre"> & { textExtret?: string | null };

const ESTAT_ORDRE: ElementEstatT[] = ["ACCEPTAT", "EN_CURS", "PENDENT", "DESCARTAT"];

function ordenaPerEstat<T extends El>(l: T[]): T[] {
  return l.slice().sort((a, b) => ESTAT_ORDRE.indexOf(a.estat) - ESTAT_ORDRE.indexOf(b.estat) || a.ordre - b.ordre);
}

function d(e: El): Record<string, unknown> {
  return (e.dades ?? {}) as Record<string, unknown>;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function enllac(text: string, url: unknown): string {
  const u = str(url).trim();
  const t = escMd(text) || escMd(u);
  if (/^https?:\/\/[^\s()]+$/i.test(u)) return `[${t}](${u})`;
  return t;
}

function retall(s: string | null | undefined, n: number): string {
  if (!s) return "";
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

function prioritat(p: PrioritatT | null | undefined): string {
  return p ? PRIORITAT_LABEL[p] ?? p : "—";
}

/** "Any 1–2" / "Any 3" / "—" */
function termini(e: El): string {
  const c = (d(e).calendari ?? {}) as { anyInici?: number | null; anyFi?: number | null; fita?: string | null };
  if (!c.anyInici && !c.anyFi) return "—";
  const a = c.anyInici ?? c.anyFi;
  const b = c.anyFi && c.anyFi !== a ? c.anyFi : null;
  return b ? `Any ${a}–${b}` : `Any ${a}`;
}

function anyInici(e: El): number | null {
  const a = Number(((d(e).calendari ?? {}) as { anyInici?: unknown }).anyInici);
  return a >= 1 && a <= 4 ? a : null;
}

/** Cost llegible: "Inversió · 120.000 € – 150.000 €" */
function costText(e: El, ambTipus = true): string {
  const c = (d(e).cost ?? {}) as { tipus?: string | null; importMin?: number | null; importMax?: number | null; periodicitat?: string | null; font?: string | null };
  if (!c.tipus && c.importMin == null && c.importMax == null) return "—";
  if (c.tipus === "SENSE_COST") return "Sense cost";
  const parts: string[] = [];
  if (ambTipus && c.tipus) parts.push(etiquetaOpcio("MESURA", "cost.tipus", c.tipus));
  const min = c.importMin ?? c.importMax;
  const max = c.importMax ?? c.importMin;
  if (min != null) {
    const rang = min === max || max == null ? formatEuros(Number(min)) : `${formatEuros(Number(min))} – ${formatEuros(Number(max))}`;
    parts.push(`${rang}${c.periodicitat === "ANUAL" ? "/any" : ""}`);
  }
  return parts.join(" · ") || "—";
}

function rang(min: number, max: number): string {
  if (!min && !max) return formatEuros(0);
  return min === max ? formatEuros(min) : `${formatEuros(min)} – ${formatEuros(max)}`;
}

interface Totals {
  total: number;
  acceptades: number;
  inversioMin: number;
  inversioMax: number;
  despesaMin: number;
  despesaMax: number;
  perAny: Record<"1" | "2" | "3" | "4" | "sense", number>;
}

function totalsMesures(mesures: El[]): Totals {
  const t: Totals = { total: 0, acceptades: 0, inversioMin: 0, inversioMax: 0, despesaMin: 0, despesaMax: 0, perAny: { "1": 0, "2": 0, "3": 0, "4": 0, sense: 0 } };
  for (const m of mesures) {
    if (m.estat === "DESCARTAT") continue;
    t.total++;
    if (m.estat !== "ACCEPTAT") continue;
    t.acceptades++;
    const a = anyInici(m);
    t.perAny[a ? (String(a) as "1") : "sense"]++;
    const c = importMesura(m.dades);
    if (c.tipus === "INVERSIO") { t.inversioMin += c.min; t.inversioMax += c.max; }
    if (c.tipus === "DESPESA_CORRENT") {
      const f = c.anual ? 1 : 0.25;
      t.despesaMin += c.min * f; t.despesaMax += c.max * f;
    }
  }
  return t;
}

function cfgDocument(cfg: ProgramaConfiguracio | null | undefined) {
  const doc = cfg?.document ?? {};
  return {
    costos: doc.incloureCostos !== false,
    calendari: doc.incloureCalendari !== false,
    indicadors: doc.incloureIndicadors !== false,
  };
}

/** Text de mesura per a llistes: "**Títol**: descripció" */
function liniaMesura(m: El, ambDesc = true): string {
  const desc = ambDesc && m.contingut ? `: ${mdLinia(retall(m.contingut, 400))}` : "";
  return `**${escMd(m.titol)}**${desc}`;
}

// ─── Punt: informe de treball ────────────────────────────────────────────────

function preparaElements(dossier: DossierPunt, incloureConfidencial: boolean): El[] {
  return dossier.elements.map((e) => (incloureConfidencial ? e : { ...e, dades: redactaDades(e.tipus, e.dades) }));
}

function capcaleraPunt(dossier: DossierPunt) {
  const p = dossier.punt;
  const prog = dossier.programa;
  const municipi = prog?.espai?.nom || "—";
  return {
    titolPunt: `${p.codi ? `${p.codi}. ` : ""}${p.titol}`,
    municipi,
    municipiNom: prog?.espai?.nom ?? "",
    programaTitol: prog?.titol ?? "Programa electoral",
    eleccions: prog ? `Municipals ${prog.eleccioAny}` : "—",
    cfg: (prog?.configuracio as ProgramaConfiguracio | null) ?? null,
  };
}

function informeTreball(dossier: DossierPunt, incloureConfidencial: boolean, generat: string): DocModel {
  const p = dossier.punt;
  const cap = capcaleraPunt(dossier);
  const els = preparaElements(dossier, incloureConfidencial);
  const de = (t: TipusElementT) => ordenaPerEstat(els.filter((e) => e.tipus === t));
  const vius = (t: TipusElementT) => de(t).filter((e) => e.estat !== "DESCARTAT");
  const perId = new Map(els.map((e) => [e.id, e]));
  const b: DocBloc[] = [];

  b.push({
    t: "cover",
    partit: nomPartit(),
    kicker: "Informe de treball",
    titol: cap.titolPunt,
    subtitol: cap.programaTitol,
    meta: [
      { k: "Municipi", v: escMd(cap.municipi) },
      { k: "Eleccions", v: escMd(cap.eleccions) },
      { k: "Eix", v: escMd(p.eix?.nom ?? "Sense eix") },
      { k: "Estat", v: escMd(PUNT_ESTAT_LABEL[p.estat]) },
      { k: "Responsable", v: escMd(p.responsable?.name ?? "—") },
      { k: "Data límit", v: fmtData(p.dataLimit) },
      ...(incloureConfidencial ? [{ k: "Abast", v: "Inclou dades personals i elements confidencials" }] : []),
    ],
    banner: { tone: "danger", text: "Document intern de treball — no difondre" },
    generat,
  });

  // ── Fitxa resum
  const mesures = de("MESURA");
  const tot = totalsMesures(mesures);
  const pendents = p.checklist.filter((c) => !c.ok);
  b.push({ t: "heading", level: 2, text: "Fitxa resum", anchor: "resum" });
  b.push({
    t: "stats",
    items: [
      { label: "Completesa", value: `${p.completesa}%`, hint: `${p.checklist.length - pendents.length}/${p.checklist.length} requisits` },
      { label: "Mesures acceptades", value: `${tot.acceptades}/${tot.total}` },
      { label: "Idees", value: String(vius("IDEA").length) },
      { label: "Demandes", value: String(vius("DEMANDA").length) },
      { label: "Tasques obertes", value: String(p.comptadors.tasquesObertes) },
    ],
  });
  b.push({
    t: "kv",
    items: [
      { k: "Estat", v: pillPunt(p.estat) },
      { k: "Prioritat", v: prioritat(p.prioritat) },
      { k: "Responsable", v: escMd(p.responsable?.name ?? "—") },
      { k: "Data límit", v: fmtData(p.dataLimit) },
      { k: "Àmbits", v: p.ambits.length ? p.ambits.map((a) => escMd(AMBIT_LABEL[a] ?? a)).join(", ") : "—" },
      { k: "Transversals", v: p.transversals.length ? p.transversals.map(escMd).join(", ") : "—" },
      ...(p.ods.length ? [{ k: "ODS", v: p.ods.map((o) => `${o}. ${escMd(ODS_LABEL[o] ?? "")}`).join(", ") }] : []),
      { k: "Missatge clau", v: p.missatgeClau ? `*${escMd(p.missatgeClau)}*` : "—" },
    ],
  });
  if (p.resum) b.push({ t: "paragraph", md: p.resum, style: "lead" });
  if (pendents.length) {
    b.push({
      t: "callout",
      tone: "warn",
      title: `Què falta (${pendents.length})`,
      md: pendents.map((c) => `- **${escMd(c.label)}** — ${escMd(c.ajuda)}`).join("\n"),
    });
  } else {
    b.push({ t: "callout", tone: "success", md: "El punt compleix tots els requisits de la llista de comprovació." });
  }
  const filesComptadors: CellV[][] = [];
  for (const t of TIPUS_ELEMENT) {
    const l = els.filter((e) => e.tipus === t);
    if (!l.length) continue;
    const n = (s: ElementEstatT) => String(l.filter((e) => e.estat === s).length);
    filesComptadors.push([{ text: TIPUS_CATALEG[t].plural, bold: true }, n("PENDENT"), n("EN_CURS"), n("ACCEPTAT"), n("DESCARTAT"), String(l.length)]);
  }
  if (filesComptadors.length) {
    b.push({ t: "heading", level: 3, text: "Material per tipus i estat" });
    b.push({ t: "table", headers: ["Tipus", "Pendent", "En curs", "Acceptat", "Descartat", "Total"], rows: filesComptadors, widths: [40, 12, 12, 12, 12, 12] });
  }

  // ── 1. Diagnosi
  b.push({ t: "heading", level: 2, text: "1. Diagnosi", anchor: "diagnosi", breakBefore: true });
  b.push(p.diagnosi ? { t: "paragraph", md: p.diagnosi, shift: 2 } : { t: "paragraph", md: "_Diagnosi pendent de redactar._", style: "muted" });
  const dades = vius("DADA");
  if (dades.length) {
    b.push({ t: "heading", level: 3, text: "Dades clau" });
    b.push({
      t: "table",
      headers: ["Dada", "Valor", "Any", "Font", "Estat"],
      widths: [32, 18, 8, 28, 14],
      rows: dades.map((e) => [
        `${escMd(e.titol)}${camp("DADA", d(e), "comparativa") ? ` _(${escMd(camp("DADA", d(e), "comparativa"))})_` : ""}`,
        { text: `${escMd(str(d(e).valor))}${d(e).unitat ? ` ${escMd(str(d(e).unitat))}` : ""}`, bold: true },
        escMd(str(d(e).any)) || "—",
        enllac(str(d(e).font) || "Font", d(e).fontUrl) || "—",
        pillElement("DADA", e.estat),
      ]),
    });
  }

  // ── 2. Problema i objectius
  b.push({ t: "heading", level: 2, text: "2. Problema i objectius", anchor: "objectius" });
  b.push(p.problema ? { t: "paragraph", md: p.problema, shift: 2 } : { t: "paragraph", md: "_Problema pendent de definir._", style: "muted" });
  const objectius = vius("OBJECTIU");
  if (objectius.length) {
    b.push({ t: "heading", level: 3, text: "Objectius" });
    b.push({
      t: "table",
      headers: ["Objectiu", "Horitzó", "Estat"],
      widths: [62, 20, 18],
      rows: objectius.map((e) => [
        `**${escMd(e.titol)}**${e.contingut ? ` — ${mdLinia(retall(e.contingut, 300))}` : ""}`,
        camp("OBJECTIU", d(e), "horitzo") || "—",
        pillElement("OBJECTIU", e.estat),
      ]),
    });
  }
  const indicadors = vius("INDICADOR");
  if (indicadors.length) {
    b.push({ t: "heading", level: 3, text: "Indicadors" });
    b.push({
      t: "table",
      headers: ["Indicador", "Línia base", "Meta", "Font", "Periodicitat", "Estat"],
      widths: [28, 14, 16, 18, 12, 12],
      rows: indicadors.map((e) => [
        escMd(e.titol),
        escMd(camp("INDICADOR", d(e), "liniaBase")) || "—",
        { text: `${escMd(camp("INDICADOR", d(e), "meta"))}${d(e).unitat ? ` ${escMd(str(d(e).unitat))}` : ""}` || "—", bold: true },
        escMd(camp("INDICADOR", d(e), "font")) || "—",
        camp("INDICADOR", d(e), "periodicitat") || "—",
        pillElement("INDICADOR", e.estat),
      ]),
    });
  }

  // ── 3. Escolta
  b.push({ t: "heading", level: 2, text: "3. Escolta", anchor: "escolta", breakBefore: true });
  const entitats = vius("ENTITAT");
  const actes = vius("ACTA");
  const demandes = vius("DEMANDA");
  if (!entitats.length && !actes.length && !demandes.length) b.push({ t: "paragraph", md: "_Encara no hi ha material d'escolta vinculat a aquest punt._", style: "muted" });
  if (entitats.length) {
    b.push({ t: "heading", level: 3, text: "Entitats i agents" });
    b.push({
      t: "table",
      headers: ["Entitat", "Tipus", "Posicionament", "Influència", "Estat", ...(incloureConfidencial ? ["Interlocutor", "Contacte"] : [])],
      rows: entitats.map((e) => [
        `**${escMd(e.titol)}**${d(e).barri ? ` · ${escMd(str(d(e).barri))}` : ""}`,
        camp("ENTITAT", d(e), "tipusEntitat") || "—",
        camp("ENTITAT", d(e), "posicionament") || "—",
        camp("ENTITAT", d(e), "influencia") || "—",
        pillElement("ENTITAT", e.estat),
        ...(incloureConfidencial ? [escMd(camp("ENTITAT", d(e), "interlocutor")) || "—", escMd(camp("ENTITAT", d(e), "contacte")) || "—"] : []),
      ]),
    });
  }
  if (actes.length) {
    b.push({ t: "heading", level: 3, text: "Actes de reunions" });
    for (const a of actes.slice().sort((x, y) => str(y.data).localeCompare(str(x.data)))) {
      const acords = Array.isArray(d(a).acords) ? (d(a).acords as unknown[]).map(str).filter(Boolean) : [];
      const resum = str(d(a).resumIA) || retall(a.contingut ?? a.textExtret ?? "", 900);
      const assistents = incloureConfidencial && Array.isArray(d(a).assistents) ? (d(a).assistents as unknown[]).map(str).filter(Boolean) : [];
      const fills: DocBloc[] = [
        {
          t: "kv",
          items: [
            { k: "Data", v: fmtData(a.data) },
            { k: "Tipus", v: camp("ACTA", d(a), "tipusReunio") || "—" },
            ...(d(a).lloc ? [{ k: "Lloc", v: escMd(str(d(a).lloc)) }] : []),
            ...(assistents.length ? [{ k: "Assistents", v: assistents.map(escMd).join(", ") }] : []),
          ],
        },
      ];
      if (resum) fills.push({ t: "paragraph", md: resum, shift: 4 });
      if (acords.length) {
        fills.push({ t: "paragraph", md: "**Acords i compromisos**" });
        fills.push({ t: "list", items: acords.map(mdLinia) });
      }
      b.push({ t: "card", kicker: fmtData(a.data), title: a.titol, badge: pillElement("ACTA", a.estat), blocs: fills });
    }
  }
  if (demandes.length) {
    b.push({ t: "heading", level: 3, text: "Demandes recollides" });
    b.push({
      t: "table",
      headers: ["Demanda", "Canal", "Barri", "Recurrència", "Prioritat", "Estat"],
      widths: [38, 14, 14, 10, 10, 14],
      rows: demandes.map((e) => [
        `**${escMd(e.titol)}**${e.contingut ? ` — ${mdLinia(retall(e.contingut, 220))}` : ""}`,
        camp("DEMANDA", d(e), "canal") || "—",
        escMd(camp("DEMANDA", d(e), "barri")) || "—",
        escMd(camp("DEMANDA", d(e), "recurrencia")) || "—",
        prioritat(e.prioritat),
        pillElement("DEMANDA", e.estat),
      ]),
    });
  }

  // ── 4. Pluja d'idees
  b.push({ t: "heading", level: 2, text: "4. Pluja d'idees", anchor: "idees" });
  const idees = de("IDEA");
  if (!idees.length) b.push({ t: "paragraph", md: "_No s'han registrat idees per a aquest punt._", style: "muted" });
  for (const estat of ["ACCEPTAT", "EN_CURS", "PENDENT"] as ElementEstatT[]) {
    const l = idees.filter((i) => i.estat === estat).sort((x, y) => y.vots - x.vots);
    if (!l.length) continue;
    b.push({ t: "heading", level: 3, text: `${estatElement("IDEA", estat)} (${l.length})` });
    b.push({
      t: "table",
      headers: ["Idea", "Vots", "Canal", ...(incloureConfidencial ? ["Proposada per"] : [])],
      widths: incloureConfidencial ? [56, 10, 16, 18] : [70, 10, 20],
      rows: l.map((i) => [
        `${escMd(i.titol)}${i.contingut ? ` — ${mdLinia(retall(i.contingut, 200))}` : ""}`,
        { text: String(i.vots), bold: i.vots > 0 },
        camp("IDEA", d(i), "canal") || "—",
        ...(incloureConfidencial ? [escMd(camp("IDEA", d(i), "proposatPer")) || "—"] : []),
      ]),
    });
  }
  const pluja = (p.analisiIA?.pluja ?? null) as { resum?: string; grups?: { nom?: string; ideaIds?: string[]; sintesi?: string }[]; recomanades?: string[]; generatAt?: string } | null;
  if (pluja && (pluja.resum || pluja.grups?.length)) {
    const linies: string[] = [];
    if (pluja.resum) linies.push(pluja.resum);
    if (pluja.grups?.length) {
      linies.push("");
      for (const g of pluja.grups) linies.push(`- **${escMd(g.nom ?? "Grup")}** (${g.ideaIds?.length ?? 0} idees): ${mdLinia(g.sintesi ?? "")}`);
    }
    const rec = (pluja.recomanades ?? []).map((id) => perId.get(id)?.titol).filter(Boolean) as string[];
    if (rec.length) linies.push("", `**Idees recomanades:** ${rec.map(escMd).join("; ")}`);
    b.push({ t: "callout", tone: "info", title: `Agrupació de l'assistent IA${pluja.generatAt ? ` (${fmtData(pluja.generatAt)})` : ""}`, md: linies.join("\n") });
  }

  // ── 5. Mesures
  b.push({ t: "heading", level: 2, text: "5. Mesures", anchor: "mesures", breakBefore: true });
  const mesuresVives = mesures.filter((m) => m.estat !== "DESCARTAT");
  b.push({
    t: "stats",
    items: [
      { label: "Mesures acceptades", value: `${tot.acceptades}/${tot.total}` },
      { label: "Inversió (acceptades)", value: rang(tot.inversioMin, tot.inversioMax) },
      { label: "Despesa corrent anual", value: rang(Math.round(tot.despesaMin), Math.round(tot.despesaMax)) },
      { label: "Per any de mandat", value: `${tot.perAny["1"]}·${tot.perAny["2"]}·${tot.perAny["3"]}·${tot.perAny["4"]}`, hint: `Any 1·2·3·4${tot.perAny.sense ? ` · ${tot.perAny.sense} sense any` : ""}` },
    ],
  });
  if (!mesuresVives.length) b.push({ t: "paragraph", md: "_Encara no hi ha mesures proposades._", style: "muted" });
  else {
    b.push({
      t: "table",
      headers: ["#", "Mesura", "Estat", "Prioritat", "Cost", "Termini"],
      widths: [6, 40, 14, 10, 18, 12],
      rows: mesuresVives.map((m, k) => [
        `M${k + 1}`,
        `${d(m).destacada ? "★ " : ""}**${escMd(m.titol)}**`,
        pillElement("MESURA", m.estat),
        prioritat(m.prioritat),
        costText(m, false),
        termini(m),
      ]),
    });
    mesuresVives.forEach((m, k) => {
      const dm = d(m);
      const via = (dm.viabilitat ?? {}) as Record<string, unknown>;
      const viab = ["juridica", "tecnica", "economica", "politica"]
        .filter((x) => via[x])
        .map((x) => `${x === "juridica" ? "jurídica" : x === "tecnica" ? "tècnica" : x === "economica" ? "econòmica" : "política"}: ${camp("MESURA", dm, `viabilitat.${x}`)}`)
        .join(" · ");
      const pare = m.parentId ? perId.get(m.parentId) : null;
      const fita = camp("MESURA", dm, "calendari.fita");
      const font = camp("MESURA", dm, "cost.font");
      const notesCost = camp("MESURA", dm, "cost.notes");
      const fills: DocBloc[] = [];
      if (m.contingut) fills.push({ t: "paragraph", md: m.contingut, shift: 4 });
      fills.push({
        t: "kv",
        items: [
          { k: "Cost", v: `${costText(m)}${font ? ` · ${font}` : ""}${notesCost ? ` _(${escMd(notesCost)})_` : ""}` },
          { k: "Calendari", v: `${termini(m)}${fita ? ` · ${escMd(fita)}` : ""}` },
          { k: "Competència", v: camp("MESURA", dm, "viabilitat.competencia") || "—" },
          { k: "Viabilitat", v: viab || "—" },
          { k: "Àrea executora", v: escMd(camp("MESURA", dm, "responsableExecucio")) || "—" },
          { k: "Prioritat", v: prioritat(m.prioritat) },
          ...(camp("MESURA", dm, "publicObjectiu") ? [{ k: "Públic objectiu", v: escMd(camp("MESURA", dm, "publicObjectiu")) }] : []),
          { k: "Origen", v: pare ? `${TIPUS_CATALEG[pare.tipus].label}: ${escMd(pare.titol)}` : "Proposta directa" },
        ],
      });
      if (dm.justificacio) fills.push({ t: "paragraph", md: `**Justificació.** ${str(dm.justificacio)}` });
      if (via.notes) fills.push({ t: "paragraph", md: `**Notes de viabilitat.** ${str(via.notes)}`, style: "small" });
      b.push({ t: "card", kicker: `M${k + 1}${dm.destacada ? " ★" : ""}`, title: m.titol, badge: pillElement("MESURA", m.estat), blocs: fills });
    });
  }

  // ── 6. Context polític i mediàtic
  b.push({ t: "heading", level: 2, text: "6. Context polític i mediàtic", anchor: "context", breakBefore: true });
  const rivals = vius("POSICIO_RIVAL");
  const noticies = vius("NOTICIA");
  const vincles = vius("VINCLE");
  if (!rivals.length && !noticies.length && !vincles.length) b.push({ t: "paragraph", md: "_Sense material de context vinculat._", style: "muted" });
  if (rivals.length) {
    b.push({ t: "heading", level: 3, text: "Posicions dels rivals" });
    b.push({
      t: "table",
      headers: ["Partit", "Posició", "Font", "La nostra contraposició", "Estat"],
      widths: [12, 30, 14, 32, 12],
      rows: rivals.map((e) => [
        { text: escMd(str(d(e).partit)) || "—", bold: true },
        `${escMd(e.titol)}${e.contingut ? ` — ${mdLinia(retall(e.contingut, 200))}` : ""}`,
        enllac(camp("POSICIO_RIVAL", d(e), "tipusFont") || "Font", d(e).fontUrl) || "—",
        mdLinia(str(d(e).contraposicio)) || "—",
        pillElement("POSICIO_RIVAL", e.estat),
      ]),
    });
  }
  if (noticies.length) {
    b.push({ t: "heading", level: 3, text: "Notícies" });
    b.push({
      t: "list",
      items: noticies.map((n) => {
        const meta = [escMd(str(d(n).mitja)), fmtData(str(d(n).dataPublicacio) || n.data), camp("NOTICIA", d(n), "rellevancia")].filter((x) => x && x !== "—");
        return `${enllac(n.titol, d(n).url)}${meta.length ? ` — ${meta.join(" · ")}` : ""}${n.contingut ? `. ${mdLinia(retall(n.contingut, 200))}` : ""}`;
      }),
    });
  }
  if (vincles.length) {
    b.push({ t: "heading", level: 3, text: "Material vinculat (Clio i municipi)" });
    const grups = new Map<string, El[]>();
    for (const v of vincles) {
      const k = v.vincleTipus ?? "altre";
      grups.set(k, [...(grups.get(k) ?? []), v]);
    }
    Array.from(grups.entries()).forEach(([k, l]) => {
      b.push({ t: "paragraph", md: `**${escMd(VINCLE_TIPUS_LABEL[k as VincleTipusT] ?? "Altres")}**` });
      b.push({
        t: "list",
        items: l.map((v) => {
          const snap = (d(v).snapshot ?? {}) as { data?: string; extracte?: string };
          const us = camp("VINCLE", d(v), "us");
          return `${escMd(v.titol)}${snap.data ? ` (${fmtData(snap.data)})` : ""}${us ? ` · _${escMd(us)}_` : ""}${snap.extracte ? ` — ${mdLinia(retall(snap.extracte, 220))}` : ""}`;
        }),
      });
    });
  }

  // ── 7. Riscos i argumentari
  b.push({ t: "heading", level: 2, text: "7. Riscos i argumentari", anchor: "argumentari" });
  const riscos = vius("RISC");
  const arguments_ = vius("ARGUMENT");
  const missatges = vius("MISSATGE");
  if (riscos.length) {
    b.push({ t: "heading", level: 3, text: "Riscos" });
    b.push({
      t: "table",
      headers: ["Risc", "Tipus", "Probabilitat × impacte", "Mitigació", "Estat"],
      widths: [28, 12, 16, 32, 12],
      rows: riscos.map((e) => {
        const pr = camp("RISC", d(e), "probabilitat") || "?";
        const im = camp("RISC", d(e), "impacte") || "?";
        const greu = d(e).probabilitat === "ALT" && d(e).impacte === "ALT";
        return [
          `**${escMd(e.titol)}**${e.contingut ? ` — ${mdLinia(retall(e.contingut, 200))}` : ""}`,
          camp("RISC", d(e), "tipusRisc") || "—",
          { text: `${pr} × ${im}`, tone: greu ? "danger" : d(e).probabilitat === "ALT" || d(e).impacte === "ALT" ? "warn" : "neutral" },
          mdLinia(str(d(e).mitigacio)) || "—",
          pillElement("RISC", e.estat),
        ];
      }),
    });
  }
  if (arguments_.length) {
    b.push({ t: "heading", level: 3, text: "Argumentari i preguntes de debat" });
    for (const a of arguments_) {
      const fills: DocBloc[] = [];
      if (d(a).respostaCurta) fills.push({ t: "paragraph", md: `**→ Responem:** ${mdLinia(str(d(a).respostaCurta))}` });
      if (a.contingut) fills.push({ t: "paragraph", md: a.contingut, shift: 4 });
      const meta = [camp("ARGUMENT", d(a), "tipusArgument"), d(a).origen ? `Qui ens ho dirà: ${escMd(str(d(a).origen))}` : ""].filter(Boolean);
      if (meta.length) fills.push({ t: "paragraph", md: meta.join(" · "), style: "small" });
      b.push({ t: "card", title: `Si ens diuen: ${cometes(a.titol)}`, badge: pillElement("ARGUMENT", a.estat), blocs: fills });
    }
  }
  if (missatges.length) {
    b.push({ t: "heading", level: 3, text: "Missatges i eslògans" });
    b.push({
      t: "table",
      headers: ["Missatge", "Tipus", "Públic / canal", "Estat"],
      widths: [52, 16, 18, 14],
      rows: missatges.map((m) => [
        `${cometes(escMd(m.titol))}`,
        camp("MISSATGE", d(m), "tipusMissatge") || "—",
        [escMd(str(d(m).public)), escMd(str(d(m).canal))].filter(Boolean).join(" · ") || "—",
        pillElement("MISSATGE", m.estat),
      ]),
    });
  }
  if (!riscos.length && !arguments_.length && !missatges.length) b.push({ t: "paragraph", md: "_Encara no s'han preparat riscos ni argumentari._", style: "muted" });

  // ── 8. Text definitiu
  b.push({ t: "heading", level: 2, text: `8. Text definitiu${p.versioDefinitiu ? ` (v${p.versioDefinitiu})` : ""}`, anchor: "text-definitiu", breakBefore: true });
  if (p.textDefinitiu?.trim()) {
    if (p.textDesactualitzat) b.push({ t: "callout", tone: "warn", md: "Hi ha mesures o objectius acceptats modificats després de la darrera versió del text definitiu." });
    b.push({ t: "paragraph", md: `Darrera versió desada el ${fmtData(p.textDefinitiuAt)}${p.aprovatAt ? ` · aprovat el ${fmtData(p.aprovatAt)}${p.aprovatPer ? ` per ${escMd(p.aprovatPer)}` : ""}` : ""}.`, style: "small" });
    b.push({ t: "paragraph", md: p.textDefinitiu, shift: 2 });
  } else {
    b.push({ t: "callout", tone: "warn", md: "Text definitiu **pendent** de redactar." });
  }

  // ── 9. Seguiment
  b.push({ t: "heading", level: 2, text: "9. Seguiment", anchor: "seguiment", breakBefore: true });
  const tasques = de("TASCA").filter((t) => t.estat === "PENDENT" || t.estat === "EN_CURS");
  b.push({ t: "heading", level: 3, text: `Tasques obertes (${tasques.length})` });
  if (tasques.length) {
    b.push({
      t: "table",
      headers: ["Tasca", "Assignada a", "Data límit", "Prioritat", "Estat"],
      widths: [44, 18, 14, 10, 14],
      rows: tasques
        .slice()
        .sort((x, y) => str(x.dataLimit || "9999").localeCompare(str(y.dataLimit || "9999")))
        .map((t) => [escMd(t.titol), escMd(t.assignat?.name ?? "—"), fmtData(t.dataLimit), prioritat(t.prioritat), pillElement("TASCA", t.estat)]),
    });
  } else b.push({ t: "paragraph", md: "_Cap tasca oberta._", style: "muted" });
  const comentaris = dossier.comentaris.filter((c) => !c.resolt);
  b.push({ t: "heading", level: 3, text: `Comentaris sense resoldre (${comentaris.length})` });
  if (comentaris.length) {
    b.push({
      t: "table",
      headers: ["Data", "Autor", "Comentari"],
      widths: [14, 18, 68],
      rows: comentaris.map((c) => [fmtData(c.createdAt), escMd(c.autor?.name ?? "—"), `${c.esRevisio ? "**[Revisió]** " : ""}${mdLinia(retall(c.text, 500))}`]),
    });
  } else b.push({ t: "paragraph", md: "_Cap comentari pendent._", style: "muted" });
  const notes = vius("NOTA");
  if (notes.length) {
    b.push({ t: "heading", level: 3, text: "Notes i documents de treball" });
    b.push({
      t: "list",
      items: notes.map((n) => `${enllac(n.titol, d(n).fontUrl)}${camp("NOTA", d(n), "subtipus") ? ` · _${camp("NOTA", d(n), "subtipus")}_` : ""}${n.contingut ? ` — ${mdLinia(retall(n.contingut, 220))}` : ""}`),
    });
  }
  b.push({ t: "heading", level: 3, text: "Historial de versions del text" });
  if (dossier.versions.length) {
    b.push({
      t: "table",
      headers: ["Versió", "Data", "Autor", "Motiu", "Origen"],
      widths: [10, 16, 20, 40, 14],
      rows: dossier.versions.map((v) => [{ text: `v${v.numero}`, bold: true }, fmtData(v.createdAt), escMd(v.autorNom ?? "—"), escMd(v.motiu ?? "—"), escMd(v.origen)]),
    });
  } else b.push({ t: "paragraph", md: "_Encara no s'ha desat cap versió._", style: "muted" });

  // ── 10. Annexos
  b.push({ t: "heading", level: 2, text: "10. Annexos", anchor: "annexos", breakBefore: true });
  const buits = (p.analisiIA?.buits ?? null) as {
    buits?: { area?: string; descripcio?: string; suggeriment?: string; gravetat?: string }[];
    preguntesObertes?: string[];
    fortaleses?: string[];
    generatAt?: string;
  } | null;
  b.push({ t: "heading", level: 3, text: "Anàlisi de buits (assistent IA)" });
  if (buits && (buits.buits?.length || buits.preguntesObertes?.length || buits.fortaleses?.length)) {
    if (buits.generatAt) b.push({ t: "paragraph", md: `Anàlisi generada el ${fmtData(buits.generatAt)}. És orientativa: cal validar-la.`, style: "small" });
    if (buits.buits?.length) {
      b.push({
        t: "table",
        headers: ["Àrea", "Gravetat", "Descripció", "Suggeriment"],
        widths: [16, 12, 36, 36],
        rows: buits.buits.map((x) => [
          { text: escMd(x.area ?? "—"), bold: true },
          { text: PRIORITAT_LABEL[(x.gravetat as PrioritatT) ?? "MITJANA"] ?? str(x.gravetat), tone: x.gravetat === "ALTA" ? "danger" : x.gravetat === "MITJANA" ? "warn" : "neutral" },
          mdLinia(x.descripcio ?? ""),
          mdLinia(x.suggeriment ?? ""),
        ]),
      });
    }
    if (buits.preguntesObertes?.length) {
      b.push({ t: "paragraph", md: "**Preguntes obertes**" });
      b.push({ t: "list", items: buits.preguntesObertes.map(mdLinia) });
    }
    if (buits.fortaleses?.length) {
      b.push({ t: "paragraph", md: "**Fortaleses**" });
      b.push({ t: "list", items: buits.fortaleses.map(mdLinia) });
    }
  } else b.push({ t: "paragraph", md: "_No s'ha executat l'anàlisi de buits._", style: "muted" });

  const descartats = els.filter((e) => e.estat === "DESCARTAT");
  b.push({ t: "heading", level: 3, text: `Elements descartats (${descartats.length})` });
  if (descartats.length) {
    b.push({
      t: "table",
      headers: ["Tipus", "Element", "Motiu"],
      widths: [20, 48, 32],
      rows: descartats.map((e) => [TIPUS_CATALEG[e.tipus].label, escMd(e.titol), mdLinia(str(d(e).motiuDescart)) || "—"]),
    });
  } else b.push({ t: "paragraph", md: "_Cap element descartat._", style: "muted" });

  const fonts: string[] = [];
  const vistes = new Set<string>();
  const afegeixFont = (text: string, url: unknown) => {
    const t = text.trim();
    if (!t && !str(url)) return;
    const k = `${t}|${str(url)}`;
    if (vistes.has(k)) return;
    vistes.add(k);
    fonts.push(enllac(t || str(url), url));
  };
  for (const e of els.filter((x) => x.estat !== "DESCARTAT")) {
    if (e.tipus === "DADA") afegeixFont(`${str(d(e).font)} — ${e.titol}`, d(e).fontUrl);
    if (e.tipus === "INDICADOR" && d(e).font) afegeixFont(`${str(d(e).font)} — ${e.titol}`, null);
    if (e.tipus === "NOTICIA") afegeixFont(`${str(d(e).mitja) || "Premsa"}: ${e.titol}`, d(e).url);
    if (e.tipus === "POSICIO_RIVAL" && d(e).fontUrl) afegeixFont(`${str(d(e).partit)}: ${e.titol}`, d(e).fontUrl);
    if (e.tipus === "NOTA" && d(e).fontUrl) afegeixFont(e.titol, d(e).fontUrl);
  }
  b.push({ t: "heading", level: 3, text: "Fonts" });
  b.push(fonts.length ? { t: "list", items: fonts } : { t: "paragraph", md: "_Sense fonts registrades._", style: "muted" });

  return { titol: `Informe de treball · ${cap.titolPunt}`, partit: nomPartit(), blocs: b, intern: true, generat };
}

// ─── Punt: document definitiu ────────────────────────────────────────────────

interface PuntDefinitiu {
  codi: string;
  titol: string;
  missatgeClau: string | null;
  textDefinitiu: string | null;
  diagnosi: string | null;
  estat: string;
}

/**
 * Cos del document definitiu d'un punt (sense capçalera). `shift` desplaça els
 * títols del markdown de l'usuari; `nivell` és el nivell dels subtítols propis.
 */
function cosDefinitiu(
  p: PuntDefinitiu,
  els: El[],
  cfg: ReturnType<typeof cfgDocument>,
  o: { shift: number; nivell: 2 | 3 | 4; annex: boolean }
): DocBloc[] {
  const b: DocBloc[] = [];
  const acc = (t: TipusElementT) => els.filter((e) => e.tipus === t && e.estat === "ACCEPTAT").sort((x, y) => x.ordre - y.ordre);
  const mesures = acc("MESURA");
  const objectius = acc("OBJECTIU");
  const indicadors = acc("INDICADOR");

  if (p.missatgeClau) b.push({ t: "paragraph", md: escMd(p.missatgeClau), style: "lead" });
  if (p.textDefinitiu?.trim()) {
    b.push({ t: "paragraph", md: p.textDefinitiu, shift: o.shift });
  } else {
    b.push({ t: "callout", tone: "warn", title: "Text provisional", md: "Aquest punt encara no té text definitiu: el contingut següent s'ha compost automàticament a partir de la diagnosi, els objectius i les mesures acceptades." });
    if (p.diagnosi) {
      b.push({ t: "heading", level: o.nivell, text: "On som" });
      b.push({ t: "paragraph", md: p.diagnosi, shift: o.shift + 1 });
    }
    if (objectius.length) {
      b.push({ t: "heading", level: o.nivell, text: "Què volem aconseguir" });
      b.push({ t: "list", items: objectius.map((x) => `**${escMd(x.titol)}**${x.contingut ? `: ${mdLinia(retall(x.contingut, 300))}` : ""}`) });
    }
    if (mesures.length) {
      b.push({ t: "heading", level: o.nivell, text: "Què farem" });
      b.push({ t: "list", ordered: true, items: mesures.map((m) => liniaMesura(m)) });
    }
  }

  if (o.annex) {
    if ((cfg.costos || cfg.calendari) && mesures.length) {
      b.push({ t: "heading", level: o.nivell, text: "Compromisos" });
      b.push({
        t: "table",
        headers: ["#", "Mesura", ...(cfg.calendari ? ["Termini"] : []), ...(cfg.costos ? ["Cost estimat"] : [])],
        widths: cfg.calendari && cfg.costos ? [6, 56, 14, 24] : [6, 70, 24],
        rows: mesures.map((m, k) => [String(k + 1), `${d(m).destacada ? "★ " : ""}${escMd(m.titol)}`, ...(cfg.calendari ? [termini(m)] : []), ...(cfg.costos ? [costText(m)] : [])]),
      });
    }
    if (cfg.indicadors && indicadors.length) {
      b.push({ t: "heading", level: o.nivell, text: "Com ho mesurarem" });
      b.push({
        t: "table",
        headers: ["Indicador", "Situació actual", "Meta"],
        widths: [50, 22, 28],
        rows: indicadors.map((x) => [escMd(x.titol), escMd(camp("INDICADOR", d(x), "liniaBase")) || "—", { text: `${escMd(camp("INDICADOR", d(x), "meta"))}${d(x).unitat ? ` ${escMd(str(d(x).unitat))}` : ""}` || "—", bold: true }]),
      });
    }
  }
  return b;
}

function documentDefinitiu(dossier: DossierPunt, generat: string): DocModel {
  const p = dossier.punt;
  const cap = capcaleraPunt(dossier);
  const els = preparaElements(dossier, false);
  const cfg = cfgDocument(cap.cfg);
  const b: DocBloc[] = [];
  b.push({ t: "heading", level: 1, text: cap.titolPunt, kicker: p.eix?.nom ?? cap.programaTitol, color: p.eix?.color ?? null });
  b.push(...cosDefinitiu({ codi: p.codi, titol: p.titol, missatgeClau: p.missatgeClau, textDefinitiu: p.textDefinitiu, diagnosi: p.diagnosi, estat: p.estat }, els, cfg, { shift: 1, nivell: 2, annex: true }));
  const aprovat = p.estat === "APROVAT";
  return {
    titol: cap.titolPunt,
    partit: nomPartit(),
    blocs: b,
    esborrany: aprovat ? null : "ESBORRANY — pendent d'aprovació",
    peu: aprovat
      ? `Aprovat pel cap de llista el ${fmtData(p.aprovatAt)}${p.versioDefinitiu ? ` · v${p.versioDefinitiu}` : ""}`
      : `${cap.programaTitol}${cap.municipiNom ? ` · ${cap.municipiNom}` : ""}`,
    generat,
  };
}

// ─── Punt: fitxa de debat ────────────────────────────────────────────────────

function fitxaDebat(dossier: DossierPunt, generat: string): DocModel {
  const p = dossier.punt;
  const cap = capcaleraPunt(dossier);
  const els = preparaElements(dossier, false);
  const vius = (t: TipusElementT) => ordenaPerEstat(els.filter((e) => e.tipus === t && e.estat !== "DESCARTAT"));
  const b: DocBloc[] = [];

  b.push({ t: "heading", level: 1, text: cap.titolPunt, kicker: `Fitxa de debat · ${p.eix?.nom ?? cap.programaTitol}`, color: p.eix?.color ?? null });
  if (p.missatgeClau) b.push({ t: "callout", tone: "brand", title: "Missatge clau", md: escMd(p.missatgeClau) });
  else b.push({ t: "callout", tone: "warn", md: "Missatge clau pendent de definir." });

  const dades = vius("DADA").slice(0, 3);
  if (dades.length) {
    b.push({ t: "heading", level: 2, text: "3 dades per recordar" });
    b.push({
      t: "stats",
      items: dades.map((x) => ({
        value: `${str(d(x).valor)}${d(x).unitat ? ` ${str(d(x).unitat)}` : ""}`,
        label: x.titol,
        hint: [str(d(x).font), str(d(x).any)].filter(Boolean).join(", ") || undefined,
      })),
    });
  }

  const mesures = els
    .filter((e) => e.tipus === "MESURA" && e.estat === "ACCEPTAT")
    .sort((x, y) => Number(!!d(y).destacada) - Number(!!d(x).destacada) || x.ordre - y.ordre)
    .slice(0, 5);
  b.push({ t: "heading", level: 2, text: "Què proposem" });
  if (mesures.length) b.push({ t: "list", ordered: true, items: mesures.map((m) => `${d(m).destacada ? "★ " : ""}${liniaMesura(m)}${termini(m) !== "—" ? ` _(${termini(m)})_` : ""}`) });
  else b.push({ t: "paragraph", md: "_Encara no hi ha mesures acceptades._", style: "muted" });

  const args = els
    .filter((e) => e.tipus === "ARGUMENT" && e.estat === "ACCEPTAT")
    .sort((x, y) => Number(!!d(y).respostaCurta) - Number(!!d(x).respostaCurta) || x.ordre - y.ordre)
    .slice(0, 6);
  if (args.length) {
    b.push({ t: "heading", level: 2, text: "Si ens diuen… responem" });
    for (const a of args) {
      const resposta = str(d(a).respostaCurta) || retall(a.contingut, 280);
      b.push({ t: "card", title: `${cometes(a.titol)}`, blocs: [{ t: "paragraph", md: resposta ? `**→** ${mdLinia(resposta)}` : "_Resposta pendent._" }] });
    }
  }

  const rivals = vius("POSICIO_RIVAL").filter((r) => r.estat === "ACCEPTAT" || d(r).contraposicio);
  if (rivals.length) {
    b.push({ t: "heading", level: 2, text: "Què diuen els altres" });
    b.push({
      t: "table",
      headers: ["Partit", "Diuen", "Nosaltres"],
      widths: [14, 40, 46],
      rows: rivals.slice(0, 6).map((r) => [{ text: escMd(str(d(r).partit)) || "—", bold: true }, escMd(r.titol), mdLinia(str(d(r).contraposicio)) || "—"]),
    });
  }

  const missatges = vius("MISSATGE").slice(0, 6);
  if (missatges.length) {
    b.push({ t: "heading", level: 2, text: "Missatges" });
    b.push({ t: "list", items: missatges.map((m) => `${cometes(escMd(m.titol))}${camp("MISSATGE", d(m), "tipusMissatge") ? ` · _${camp("MISSATGE", d(m), "tipusMissatge")}_` : ""}`) });
  }

  return {
    titol: `Fitxa de debat · ${cap.titolPunt}`,
    partit: nomPartit(),
    blocs: b,
    intern: true,
    esborrany: null,
    peu: `${PUNT_ESTAT_LABEL[p.estat]}${p.aprovatAt ? ` · aprovat el ${fmtData(p.aprovatAt)}` : ""}`,
    generat,
  };
}

// ─── Programa: complet ───────────────────────────────────────────────────────

type PuntPrograma = DossierPrograma["punts"][number];

/** Eixos ordenats amb els seus punts; el grup final conté els punts sense eix. */
function agrupaPerEix(dossier: DossierPrograma): { id: string | null; nom: string; descripcio: string | null; color: string | null; punts: PuntPrograma[] }[] {
  const eixIds = new Set(dossier.programa.eixos.map((e) => e.id));
  const ordena = (l: PuntPrograma[]) => l.slice().sort((a, b) => a.ordre - b.ordre);
  const grups = dossier.programa.eixos
    .slice()
    .sort((a, b) => a.ordre - b.ordre)
    .map((e) => ({ id: e.id as string | null, nom: e.nom, descripcio: e.descripcio, color: e.color, punts: ordena(dossier.punts.filter((p) => p.eixId === e.id)) }));
  const sense = ordena(dossier.punts.filter((p) => !p.eixId || !eixIds.has(p.eixId)));
  if (sense.length) grups.push({ id: null, nom: "Altres propostes", descripcio: null, color: null, punts: sense });
  return grups.filter((g) => g.punts.length);
}

function capcaleraPrograma(dossier: DossierPrograma) {
  const pr = dossier.programa;
  const municipi = pr.espai?.nom ?? "";
  return { pr, municipi, any: pr.eleccioAny, cfg: cfgDocument(pr.configuracio) };
}

function programaComplet(dossier: DossierPrograma, generat: string): DocModel {
  const { pr, municipi, any, cfg } = capcaleraPrograma(dossier);
  const grups = agrupaPerEix(dossier);
  const elsPerPunt = new Map<string, El[]>();
  for (const e of dossier.elements) if (e.puntId) elsPerPunt.set(e.puntId, [...(elsPerPunt.get(e.puntId) ?? []), e]);
  const puntPerId = new Map(dossier.punts.map((p) => [p.id, p]));
  const mesuresAcc = dossier.elements.filter((e) => e.tipus === "MESURA" && e.estat === "ACCEPTAT" && e.puntId && puntPerId.has(e.puntId));
  const noAprovats = dossier.punts.filter((p) => p.estat !== "APROVAT").length;
  const programaDefinitiu = pr.estat === "APROVAT" || pr.estat === "PUBLICAT";
  const b: DocBloc[] = [];

  b.push({
    t: "cover",
    partit: nomPartit(),
    kicker: `Eleccions municipals ${any}`,
    titol: `Programa electoral${municipi ? ` ${municipi}` : ""} ${any}`,
    subtitol: pr.titol.trim() !== `Programa electoral${municipi ? ` ${municipi}` : ""} ${any}` ? pr.titol : null,
    lema: pr.lema,
    meta: [
      ...(pr.capLlistaNom ? [{ k: "Cap de llista", v: escMd(pr.capLlistaNom) }] : []),
      ...(pr.espai?.nom ? [{ k: "Municipi", v: escMd(pr.espai.nom) }] : []),
      ...(pr.dataEleccions ? [{ k: "Data de les eleccions", v: fmtData(pr.dataEleccions) }] : []),
      { k: "Estat", v: escMd(PROGRAMA_ESTAT_LABEL[pr.estat]) },
    ],
    banner: !programaDefinitiu || noAprovats ? { tone: "danger", text: noAprovats ? `Esborrany — inclou ${noAprovats} punts pendents d'aprovació` : "Esborrany — programa pendent d'aprovació definitiva" } : null,
    generat,
  });

  if (pr.textIntroduccio?.trim()) {
    b.push({ t: "heading", level: 1, text: pr.capLlistaNom ? "Carta del cap de llista" : "Presentació", anchor: "carta" });
    b.push({ t: "paragraph", md: pr.textIntroduccio, shift: 1 });
    if (pr.capLlistaNom) b.push({ t: "paragraph", md: `**${escMd(pr.capLlistaNom)}**  \nCap de llista${municipi ? ` a ${escMd(municipi)}` : ""}` });
  }

  b.push({
    t: "toc",
    titol: "Índex",
    entries: grups.flatMap((g) => [
      { level: 1 as const, text: g.nom, anchor: `eix-${g.id ?? "altres"}` },
      ...g.punts.map((p) => ({ level: 2 as const, text: `${p.codi}. ${p.titol}`, anchor: `punt-${p.id}` })),
    ]),
  });

  if (pr.resumExecutiu?.trim()) {
    b.push({ t: "heading", level: 1, text: "Resum executiu", anchor: "resum", breakBefore: true });
    b.push({ t: "paragraph", md: pr.resumExecutiu, shift: 1 });
  }

  const estrella = mesuresAcc
    .filter((m) => d(m).destacada)
    .sort((a, b2) => {
      const pa = puntPerId.get(a.puntId!)!;
      const pb = puntPerId.get(b2.puntId!)!;
      return pa.codi.localeCompare(pb.codi, "ca", { numeric: true }) || a.ordre - b2.ordre;
    })
    .slice(0, 10);
  if (estrella.length) {
    b.push({ t: "heading", level: 1, text: "Els nostres compromisos estrella", anchor: "estrella", breakBefore: !pr.resumExecutiu?.trim() });
    b.push({
      t: "table",
      headers: ["#", "Compromís", "Punt", ...(cfg.calendari ? ["Termini"] : [])],
      widths: cfg.calendari ? [6, 58, 22, 14] : [6, 64, 30],
      rows: estrella.map((m, k) => {
        const p = puntPerId.get(m.puntId!)!;
        return [{ text: `★ ${k + 1}`, bold: true }, liniaMesura(m, true), `${escMd(p.codi)}. ${escMd(p.titol)}`, ...(cfg.calendari ? [termini(m)] : [])];
      }),
    });
  }

  const part = dossier.participacio;
  b.push({ t: "heading", level: 1, text: "Com hem fet aquest programa", anchor: "metode" });
  b.push({
    t: "paragraph",
    md: `Aquest programa és fruit d'un procés de treball${municipi ? ` a ${escMd(municipi)}` : ""} que ha combinat l'escolta d'entitats i veïns, l'anàlisi de dades i el treball de l'equip. Aquestes són les xifres del procés:`,
  });
  b.push({
    t: "stats",
    items: [
      { label: "Reunions documentades", value: String(part.ACTA ?? 0) },
      { label: "Entitats i agents", value: String(part.ENTITAT ?? 0) },
      { label: "Demandes recollides", value: String(part.DEMANDA ?? 0) },
      { label: "Idees aportades", value: String(part.IDEA ?? 0) },
      { label: "Punts del programa", value: String(dossier.punts.length) },
      { label: "Mesures", value: String(mesuresAcc.length) },
    ],
  });

  // Cos: per eix i per punt
  grups.forEach((g, gi) => {
    b.push({ t: "heading", level: 1, text: g.nom, anchor: `eix-${g.id ?? "altres"}`, breakBefore: true, kicker: g.id ? `Eix ${gi + 1}` : undefined, color: g.color });
    if (g.descripcio) b.push({ t: "paragraph", md: g.descripcio, style: "lead" });
    if (g.punts.length > 1) b.push({ t: "list", items: g.punts.map((p) => `**${escMd(p.codi)}** ${escMd(p.titol)}`) });
    for (const p of g.punts) {
      b.push({
        t: "heading",
        level: 2,
        text: `${p.codi}. ${p.titol}`,
        anchor: `punt-${p.id}`,
        breakBefore: true,
        kicker: g.nom,
        color: g.color,
        badge: p.estat !== "APROVAT" ? { text: "Esborrany", tone: "warn" } : undefined,
      });
      b.push(
        ...cosDefinitiu(
          { codi: p.codi, titol: p.titol, missatgeClau: p.missatgeClau, textDefinitiu: p.textDefinitiu, diagnosi: p.diagnosi, estat: p.estat },
          elsPerPunt.get(p.id) ?? [],
          cfg,
          { shift: 2, nivell: 3, annex: false }
        )
      );
    }
  });

  // Annexos
  const annexos: DocBloc[] = [];
  if (cfg.calendari && mesuresAcc.length) {
    annexos.push({ t: "heading", level: 2, text: "Calendari de mandat" });
    const anys: (1 | 2 | 3 | 4 | null)[] = [1, 2, 3, 4, null];
    for (const a of anys) {
      const l = mesuresAcc.filter((m) => anyInici(m) === a);
      if (!l.length) continue;
      annexos.push({ t: "heading", level: 3, text: a ? `Any ${a} de mandat (${l.length})` : `Sense any assignat (${l.length})` });
      annexos.push({ t: "list", items: l.map((m) => `**${escMd(puntPerId.get(m.puntId!)?.codi ?? "")}** ${escMd(m.titol)}${termini(m) !== `Any ${a}` && termini(m) !== "—" ? ` _(${termini(m)})_` : ""}`) });
    }
  }
  if (cfg.costos && mesuresAcc.length) {
    annexos.push({ t: "heading", level: 2, text: "Memòria econòmica", breakBefore: annexos.length > 0 });
    const perTipus = new Map<string, { n: number; min: number; max: number }>();
    for (const m of mesuresAcc) {
      const c = importMesura(m.dades);
      const k = c.tipus ?? "SENSE_DADES";
      const acc = perTipus.get(k) ?? { n: 0, min: 0, max: 0 };
      acc.n++; acc.min += c.min; acc.max += c.max;
      perTipus.set(k, acc);
    }
    annexos.push({ t: "heading", level: 3, text: "Per tipus de cost" });
    annexos.push({
      t: "table",
      headers: ["Tipus", "Mesures", "Import mínim", "Import màxim"],
      widths: [40, 14, 23, 23],
      rows: Array.from(perTipus.entries()).map(([k, v]) => [
        { text: k === "SENSE_DADES" ? "Sense estimació" : etiquetaOpcio("MESURA", "cost.tipus", k), bold: true },
        String(v.n),
        k === "SENSE_DADES" || k === "SENSE_COST" ? "—" : formatEuros(v.min),
        k === "SENSE_DADES" || k === "SENSE_COST" ? "—" : formatEuros(v.max),
      ]),
    });
    annexos.push({ t: "heading", level: 3, text: "Per eix" });
    annexos.push({
      t: "table",
      headers: ["Eix", "Mesures", "Inversió", "Despesa corrent anual"],
      widths: [40, 14, 23, 23],
      rows: grups.map((g) => {
        const ids = new Set(g.punts.map((p) => p.id));
        const t = totalsMesures(mesuresAcc.filter((m) => ids.has(m.puntId!)));
        return [{ text: escMd(g.nom), bold: true }, String(t.acceptades), rang(t.inversioMin, t.inversioMax), rang(Math.round(t.despesaMin), Math.round(t.despesaMax))];
      }),
    });
    const t = totalsMesures(mesuresAcc);
    annexos.push({
      t: "callout",
      tone: "info",
      md: `**Total:** inversió de ${rang(t.inversioMin, t.inversioMax)} i despesa corrent anual estimada de ${rang(Math.round(t.despesaMin), Math.round(t.despesaMax))}. Els imports són estimacions de mandat i es concretaran en els pressupostos anuals.`,
    });
  }
  const kpis = dossier.elements.filter((e) => e.tipus === "INDICADOR" && e.estat === "ACCEPTAT" && e.puntId && puntPerId.has(e.puntId));
  if (cfg.indicadors && kpis.length) {
    annexos.push({ t: "heading", level: 2, text: "Indicadors de seguiment", breakBefore: annexos.length > 0 });
    annexos.push({
      t: "table",
      headers: ["Punt", "Indicador", "Situació actual", "Meta"],
      widths: [12, 46, 18, 24],
      rows: kpis.map((x) => [
        { text: escMd(puntPerId.get(x.puntId!)?.codi ?? ""), bold: true },
        escMd(x.titol),
        escMd(camp("INDICADOR", d(x), "liniaBase")) || "—",
        `${escMd(camp("INDICADOR", d(x), "meta"))}${d(x).unitat ? ` ${escMd(str(d(x).unitat))}` : ""}` || "—",
      ]),
    });
  }
  if (annexos.length) {
    b.push({ t: "heading", level: 1, text: "Annexos", anchor: "annexos", breakBefore: true });
    b.push(...annexos);
  }

  if (!dossier.punts.length) {
    b.push({ t: "callout", tone: "warn", md: "Encara no hi ha cap punt aprovat. Pots incloure els punts en revisió marcant l'opció corresponent." });
  }

  return {
    titol: `Programa electoral${municipi ? ` ${municipi}` : ""} ${any}`,
    partit: nomPartit(),
    blocs: b,
    esborrany: !programaDefinitiu || noAprovats ? "ESBORRANY — pendent d'aprovació" : null,
    peu: programaDefinitiu && pr.aprovatAt ? `Programa aprovat el ${fmtData(pr.aprovatAt)}` : null,
    ambToc: true,
    generat,
  };
}

// ─── Programa: argumentari ───────────────────────────────────────────────────

function argumentari(dossier: DossierPrograma, generat: string): DocModel {
  const { pr, municipi, any } = capcaleraPrograma(dossier);
  const grups = agrupaPerEix(dossier);
  const elsPerPunt = new Map<string, El[]>();
  for (const e of dossier.elements) if (e.puntId) elsPerPunt.set(e.puntId, [...(elsPerPunt.get(e.puntId) ?? []), e]);
  const b: DocBloc[] = [];
  b.push({
    t: "cover",
    partit: nomPartit(),
    kicker: "Manual de campanya",
    titol: "Argumentari de campanya",
    subtitol: `${municipi ? `${municipi} · ` : ""}Eleccions municipals ${any}`,
    lema: pr.lema,
    meta: [
      ...(pr.capLlistaNom ? [{ k: "Cap de llista", v: escMd(pr.capLlistaNom) }] : []),
      { k: "Programa", v: escMd(pr.titol) },
    ],
    banner: { tone: "warn", text: "Ús intern de l'equip de campanya — no difondre" },
    generat,
  });
  b.push({
    t: "paragraph",
    md: "Aquest argumentari recull els **missatges validats** i les **respostes preparades** a les crítiques i preguntes de debat previsibles, organitzats per eix i punt del programa. Fes servir la resposta curta en entrevistes i xarxes, i la desenvolupada en debats.",
  });

  let n = 0;
  grups.forEach((g, gi) => {
    const blocsEix: DocBloc[] = [];
    for (const p of g.punts) {
      const l = elsPerPunt.get(p.id) ?? [];
      const missatges = l.filter((e) => e.tipus === "MISSATGE" && e.estat === "ACCEPTAT").sort((x, y) => x.ordre - y.ordre);
      const args = l.filter((e) => e.tipus === "ARGUMENT" && e.estat === "ACCEPTAT").sort((x, y) => x.ordre - y.ordre);
      if (!missatges.length && !args.length && !p.missatgeClau) continue;
      blocsEix.push({ t: "heading", level: 2, text: `${p.codi}. ${p.titol}`, anchor: `punt-${p.id}` });
      if (p.missatgeClau) blocsEix.push({ t: "callout", tone: "brand", title: "Missatge clau", md: escMd(p.missatgeClau) });
      if (missatges.length) {
        blocsEix.push({
          t: "list",
          items: missatges.map((m) => {
            const meta = [camp("MISSATGE", d(m), "tipusMissatge"), escMd(str(d(m).public)), escMd(str(d(m).canal))].filter(Boolean).join(" · ");
            return `${cometes(escMd(m.titol))}${meta ? ` — _${meta}_` : ""}`;
          }),
        });
      }
      for (const a of args) {
        n++;
        const fills: DocBloc[] = [];
        if (d(a).respostaCurta) fills.push({ t: "paragraph", md: `**→ Resposta curta:** ${mdLinia(str(d(a).respostaCurta))}` });
        if (a.contingut) fills.push({ t: "paragraph", md: a.contingut, shift: 4 });
        if (!fills.length) fills.push({ t: "paragraph", md: "_Resposta pendent._", style: "muted" });
        const tipus = camp("ARGUMENT", d(a), "tipusArgument");
        blocsEix.push({ t: "card", kicker: tipus || "Q&A", title: `Si ens diuen: ${cometes(a.titol)}`, blocs: fills });
      }
    }
    if (!blocsEix.length) return;
    b.push({ t: "heading", level: 1, text: g.nom, anchor: `eix-${g.id ?? "altres"}`, breakBefore: true, kicker: g.id ? `Eix ${gi + 1}` : undefined, color: g.color });
    b.push(...blocsEix);
  });
  const teContingut = b.some((x) => x.t === "heading" && x.level === 2);
  if (!teContingut) b.push({ t: "callout", tone: "warn", md: "Encara no hi ha missatges ni arguments validats. Valida'ls a la pestanya *Argumentari* de cada punt." });

  return {
    titol: `Argumentari de campanya${municipi ? ` · ${municipi}` : ""} ${any}`,
    partit: nomPartit(),
    blocs: b,
    intern: true,
    peu: n ? `Respostes preparades: ${n}` : null,
    generat,
  };
}

// ─── API pública ─────────────────────────────────────────────────────────────

/** Converteix un DocResultat en Response HTTP (HTML inline, la resta com a descàrrega). */
export function respostaDocument(r: DocResultat, opts: { inline?: boolean } = {}): Response {
  const inline = opts.inline ?? r.contentType.startsWith("text/html");
  const body = typeof r.body === "string" ? r.body : new Uint8Array(r.body);
  return new Response(body, {
    headers: {
      "Content-Type": r.contentType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(r.filename)}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function validaFormat(format: string): FormatDoc {
  if (!FORMATS_DOC.includes(format as FormatDoc)) throw new ProgramaError("Format no vàlid (md, html o docx)", "BAD_INPUT");
  return format as FormatDoc;
}

export async function generarDocumentPunt(
  actor: Actor,
  puntId: string,
  document: DocumentPuntTipus,
  format: FormatDoc,
  opts: { incloureConfidencial?: boolean; fragment?: boolean } = {}
): Promise<DocResultat> {
  if (!DOCUMENTS_PUNT.includes(document)) throw new ProgramaError("Tipus de document no vàlid", "BAD_INPUT");
  validaFormat(format);
  const programaId = await programaDelPunt(puntId, actor);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "exportar");
  // Les dades personals i els elements confidencials només per a qui pot editar, i només a l'informe intern
  const incloureConfidencial = document === "informe_treball" && !!opts.incloureConfidencial && acces.capacitats.editar;
  const dossier = await carregarDossierPunt(actor, puntId, { incloureConfidencial });
  const generat = fmtDataHora(new Date());

  const model =
    document === "informe_treball" ? informeTreball(dossier, incloureConfidencial, generat) :
    document === "document_definitiu" ? documentDefinitiu(dossier, generat) :
    fitxaDebat(dossier, generat);

  const prefix = document === "informe_treball" ? "informe-treball" : document === "document_definitiu" ? "document-definitiu" : "fitxa-debat";
  const base = [prefix, slug(dossier.punt.codi), slug(dossier.punt.titol)].filter(Boolean).join("-");
  const res = await render(model, format, base, opts.fragment);
  await registrarExportacio(actor, programaId, { document, format, puntId });
  return res;
}

export async function generarDocumentPrograma(
  actor: Actor,
  programaId: string,
  document: DocumentProgramaTipus,
  format: FormatDoc,
  opts: { nomesAprovats?: boolean; incloureEnRevisio?: boolean; fragment?: boolean } = {}
): Promise<DocResultat> {
  if (!DOCUMENTS_PROGRAMA.includes(document)) throw new ProgramaError("Tipus de document no vàlid", "BAD_INPUT");
  validaFormat(format);
  const acces = await resolAcces(actor, programaId);
  exigeix(acces, "exportar");
  // Programa complet: per defecte només punts aprovats. Argumentari: tots els punts vius.
  const nomesAprovats = opts.nomesAprovats ?? document === "programa_complet";
  const dossier = await carregarDossierPrograma(actor, programaId, { nomesAprovats, incloureEnRevisio: !!opts.incloureEnRevisio });
  const generat = fmtDataHora(new Date());
  const model = document === "programa_complet" ? programaComplet(dossier, generat) : argumentari(dossier, generat);
  const municipi = slug(dossier.programa.espai?.nom ?? dossier.programa.titol);
  const base = [document === "programa_complet" ? "programa-electoral" : "argumentari", municipi, String(dossier.programa.eleccioAny)].filter(Boolean).join("-");
  const res = await render(model, format, base, opts.fragment);
  await registrarExportacio(actor, programaId, { document, format });
  return res;
}
