/**
 * Atles — exportacions (CSV/XLSX) i informe PDF d'una comarca/demarcació (servidor).
 * Mai no s'hi inclouen telèfons ni correus; els noms segueixen la minimització
 * (lib/atles-privacitat.ts) i els comptadors petits s'emmascaren.
 */

import type { AtlesAgregat, AtlesAlerta, AtlesCandidaturaResum, AtlesFilaTaula, AtlesOrganResum } from "./atles-contracte";
import { pdfSafeText } from "./premsa-snapshot";

export type Taula = { titol: string; capcalera: string[]; files: Array<Array<string | number | null>> };

const SALUT = ["Sense òrgan", "Provisional", "Amb vacants", "Complet", "Mandat caducat"];
const PRIORITAT: Record<string, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa" };
const SEV: Record<string, string> = { CRITICA: "Crítica", AVIS: "Avís", INFO: "Informació" };

export function taulaMunicipis(files: ReadonlyArray<AtlesFilaTaula>): Taula {
  return {
    titol: "Municipis",
    capcalera: ["Codi", "Nom", "Comarca", "Població", "Estat", "Estat fixat a mà", "Prioritat", "Etiquetes", "Cap de llista", "Cap confirmat", "Candidatura", "Titulars", "Ple", "% llista", "Òrgan", "% càrrecs obligatoris", "Regidors", "Govern", "Militants joves", "Afiliats", "Alertes", "Dies sense activitat", "Radar", "% vot ref."],
    files: files.map((f) => [
      f.clau, f.nom, f.comarcaNom, f.poblacio, f.estat?.nom ?? "", f.estatManual ? "Sí" : "No", f.prioritat ? PRIORITAT[f.prioritat] : "", f.etiquetes.join(", "),
      f.capDeLlista ? f.capDeLlista.nom ?? "(designat)" : "", f.capConfirmat ? "Sí" : "No", f.candidatura?.nom ?? "", f.titulars, f.ple, f.pctLlista,
      f.organ ? SALUT[f.organ.salut] : "", f.organ ? f.organ.pctObligatoris : "", f.regidors, ["", "Govern", "Alcaldia"][f.govern],
      f.militantsJoves === null ? "" : String(f.militantsJoves), f.afiliats === null ? "" : String(f.afiliats), f.alertes, f.diesActivitat, f.radar, f.pctVot,
    ]),
  };
}

export function taulaAlertes(alertes: ReadonlyArray<AtlesAlerta>): Taula {
  return {
    titol: "Alertes",
    capcalera: ["Severitat", "Regla", "Àmbit", "Alerta", "Detall", "Data límit", "Referència", "Gestió"],
    files: alertes.map((a) => [SEV[a.severitat], a.regla, a.ambit?.nom ?? "", a.titol, a.detall, a.dataLimit, a.ref, a.gestio?.estat ?? "OBERTA"]),
  };
}

export function taulaCandidatures(c: ReadonlyArray<AtlesCandidaturaResum>): Taula {
  return {
    titol: "Candidatures",
    capcalera: ["Municipi", "Població", "Estat", "Cap de llista", "Confirmat", "Titulars", "Suplents", "Ple", "% completesa", "Paritat", "Primàries", "Alertes"],
    files: c.map((x) => [x.ambit.nom, x.poblacio, x.estat.nom, x.capDeLlista ? x.capDeLlista.nom ?? "(designat)" : "", x.capConfirmat ? "Sí" : "No", x.titulars, x.suplents, x.ple, x.pctCompletesa, x.paritatOk ? "OK" : "No", x.primaries === null ? "Pendent" : x.primaries ? "Sí" : "No", x.alertes]),
  };
}

export function taulaOrgans(o: ReadonlyArray<AtlesOrganResum>): Taula {
  return {
    titol: "Òrgans",
    capcalera: ["Òrgan", "Tipus", "Àmbit", "Estat", "Membres", "Salut", "% obligatoris", "Vacants obligatòries", "Fi de mandat", "Dies sense reunió"],
    files: o.map((x) => [x.nom, x.tipus.nom, x.ambit.nom, x.estat, x.membres, SALUT[x.salut], x.pctObligatoris, x.vacantsObligatoris.join(", "), x.fiMandat, x.diesSenseReunio]),
  };
}

export function taulaAgregats(a: ReadonlyArray<AtlesAgregat>): Taula {
  return {
    titol: "Agregats",
    capcalera: ["Codi", "Nom", "Unitats", "Amb presència", "Amb cap de llista", "% amb cap", "Llistes completes", "Agrupacions", "Població", "% població coberta", "Regidors", "Afiliats", "Militants joves", "Alertes", "Crítiques", "Titulars necessaris", "Titulars confirmats", "Radar mitjà"],
    files: a.map((x) => [x.codi, x.nom, x.unitats, x.ambPresencia, x.ambCapDeLlista, x.pctAmbCap, x.llistesCompletes, x.agrupacions, x.poblacio, x.pctPoblacioCoberta, x.regidors, String(x.afiliats), String(x.militantsJoves), x.alertes, x.alertesCritiques, x.titularsNecessaris, x.titularsConfirmats, x.radarMitja]),
  };
}

/** Cel·la CSV segura (evita la injecció de fórmules en obrir-lo amb un full de càlcul). */
function cel(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function aCsv(t: Taula): string {
  return "﻿" + [t.capcalera.map(cel).join(";"), ...t.files.map((f) => f.map(cel).join(";"))].join("\r\n");
}

export async function aXlsx(t: Taula, avis: string): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Clio · Atles";
  const ws = wb.addWorksheet(t.titol.slice(0, 31));
  const h = ws.addRow(t.capcalera);
  h.font = { bold: true };
  for (const f of t.files) ws.addRow(f.map((v) => (typeof v === "string" && /^[=+\-@]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v)));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  t.capcalera.forEach((c, i) => (ws.getColumn(i + 1).width = Math.min(40, Math.max(10, c.length + 2))));
  const a = wb.addWorksheet("Avís");
  a.addRow([avis]);
  a.addRow([`Generat el ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`]);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export const AVIS_RGPD = "Document intern de l'organització. Pot contenir dades personals de categoria especial (art. 9 RGPD): gestiona'l d'acord amb la política de protecció de dades i no el reenviïs fora de l'organització.";

/** Informe PDF d'una comarca/demarcació (una pàgina A4 apaïsada o més si cal). */
export async function informePdf(dades: {
  titol: string;
  subtitol: string;
  agregat: AtlesAgregat | null;
  organs: ReadonlyArray<AtlesOrganResum>;
  municipis: ReadonlyArray<AtlesFilaTaula>;
  alertes: ReadonlyArray<AtlesAlerta>;
  generatPer: string | null;
}): Promise<Buffer> {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const t = pdfSafeText;
  const blau: [number, number, number] = [15, 76, 129];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...blau);
  doc.text(t(dades.titol), 14, 16);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(80, 90, 100);
  doc.text(t(dades.subtitol), 14, 22);
  let y = 28;
  if (dades.agregat) {
    const a = dades.agregat;
    const kpis: Array<[string, string]> = [
      ["Municipis", String(a.unitats)],
      ["Amb presència", `${a.ambPresencia}`],
      ["Caps de llista", `${a.ambCapDeLlista} (${a.pctAmbCap} %)`],
      ["Llistes completes", String(a.llistesCompletes)],
      ["Agrupacions", String(a.agrupacions)],
      ["Població coberta", `${a.pctPoblacioCoberta} %`],
      ["Regidors", String(a.regidors)],
      ["Militants joves", String(a.militantsJoves)],
      ["Alertes", `${a.alertes} (${a.alertesCritiques} crít.)`],
      ["Candidats", `${a.titularsConfirmats}/${a.titularsNecessaris}`],
    ];
    const amplada = (297 - 28) / kpis.length;
    kpis.forEach(([k, v], i) => {
      const x = 14 + i * amplada;
      doc.setDrawColor(220, 226, 232);
      doc.roundedRect(x, y, amplada - 2, 14, 1.5, 1.5);
      doc.setFontSize(7);
      doc.setTextColor(110, 120, 130);
      doc.text(t(k), x + 2, y + 4.5);
      doc.setFontSize(10);
      doc.setTextColor(20, 30, 40);
      doc.text(t(v), x + 2, y + 10.5);
    });
    y += 19;
  }
  if (dades.organs.length) {
    autoTable(doc, {
      startY: y,
      head: [["Òrgan", "Estat", "Membres", "Càrrecs obligatoris", "Vacants", "Fi de mandat"]],
      body: dades.organs.map((o) => [t(o.nom), t(o.estat), String(o.membres), `${o.pctObligatoris} %`, t(o.vacantsObligatoris.join(", ") || "-"), t(o.fiMandat ?? "-")]),
      styles: { fontSize: 7.5, cellPadding: 1.2 },
      headStyles: { fillColor: blau },
      margin: { left: 14, right: 14 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  }
  autoTable(doc, {
    startY: y,
    head: [["Municipi", "Pob.", "Estat", "Prioritat", "Cap de llista", "Llista", "Òrgan", "Regidors", "Joves", "Alertes"]],
    body: dades.municipis.map((m) => [
      t(m.nom), m.poblacio?.toLocaleString("ca-ES") ?? "", t(m.estat?.nom ?? ""), t(m.prioritat ? PRIORITAT[m.prioritat] : ""),
      t(m.capDeLlista ? m.capDeLlista.nom ?? "(designat)" : "-"), `${m.titulars}/${m.ple}`, t(m.organ ? SALUT[m.organ.salut] : "-"), String(m.regidors),
      String(m.militantsJoves ?? ""), String(m.alertes),
    ]),
    styles: { fontSize: 7, cellPadding: 1 },
    headStyles: { fillColor: blau },
    margin: { left: 14, right: 14 },
  });
  if (dades.alertes.length) {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
    autoTable(doc, {
      startY: y,
      head: [["Severitat", "Alerta", "Detall", "Data límit"]],
      body: dades.alertes.slice(0, 40).map((a) => [t(SEV[a.severitat]), t(a.titol), t(a.detall ?? ""), t(a.dataLimit ?? "")]),
      styles: { fontSize: 7, cellPadding: 1 },
      headStyles: { fillColor: [194, 65, 12] },
      margin: { left: 14, right: 14 },
    });
  }
  const pagines = doc.getNumberOfPages();
  for (let p = 1; p <= pagines; p++) {
    doc.setPage(p);
    doc.setFontSize(6.5);
    doc.setTextColor(120, 130, 140);
    doc.text(t(`${AVIS_RGPD}  ·  Generat el ${new Date().toLocaleDateString("ca-ES")}${dades.generatPer ? ` per ${dades.generatPer}` : ""}  ·  Pàgina ${p}/${pagines}`), 14, 205, { maxWidth: 270 });
  }
  return Buffer.from(doc.output("arraybuffer"));
}
