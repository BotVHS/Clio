"use client";

import { useState } from "react";
import { TrendingUp, BarChart3, Activity, Map, Download, FileSpreadsheet, Users, Target } from "lucide-react";
import { LineChart, BarChart, HBarList } from "./Charts";
import { ACTIVITAT_LABELS, ACTIVITAT_COLORS, POTENCIAL_LABELS } from "@/lib/jovent-data";

/** jspdf-autotable deixa la posició final de la darrera taula al document */
type DocAmbTaula = { lastAutoTable: { finalY: number } };

// ─── Data types ───────────────────────────────────────────────────────────────

interface InformesData {
  perTerritori: Array<{ id: string; nom: string; total: number; actius: number }>;
  evolution: Array<{ mes: string; altes: number; baixes: number; total: number }>;
  byActivitat: Record<string, number>;
  total: number;
  byEstat?: Record<string, number>;
  byComarca?: Array<{ comarca: string; _count: { id: number } }>;
  byEdat?: {
    menys18: number;
    de18a22: number;
    de23a27: number;
    de28a36: number;
    mes36: number;
  };
  byPotencial?: Record<string, number>;
  actius?: number;
  moltActius?: number;
  superenEdat?: number;
  byMunicipiTop?: Array<{ municipi: string; _count: { id: number } }>;
}

interface Objectiu {
  territori:      string | null;
  totalActius:    number;
  moltActius:     number;
  altesPerMes:    number;
  maxSuperenEdat: number;
}

interface Props {
  data: InformesData;
  userName: string;
  userTerritoriNom: string;
  userTerritoriId: string | null;
  isAssessor: boolean;
  objectiu?: Objectiu | null;
}

type TipusInforme = "evolucio" | "comparativa" | "activitat" | "mapa" | "seccio" | "objectius";
type Periode      = "3m" | "6m" | "12m" | "any" | "personalitzat";

const TEMPLATES_ASSESSOR = [
  { id: "evolucio",    icon: TrendingUp, nom: "Evolució del jovent",     desc: "Militants, altes i baixes en el període seleccionat." },
  { id: "comparativa", icon: BarChart3,  nom: "Comparativa territorial", desc: "Contrasta creixement entre territoris." },
  { id: "activitat",   icon: Activity,   nom: "Nivells d'activitat",     desc: "Distribució per nivell d'activitat i potencial." },
  { id: "mapa",        icon: Map,        nom: "Cobertura territorial",    desc: "Municipis amb/sense jovent per comarca." },
  { id: "objectius",   icon: Target,     nom: "Seguiment d'objectius",   desc: "Comparativa real vs objectiu per KPI i territori." },
] as const;

const TEMPLATES_CAP = [
  { id: "seccio",    icon: Users,      nom: "Resum de la meva secció", desc: "Visió general i objectius de la vostra secció territorial." },
  { id: "evolucio",  icon: TrendingUp, nom: "Evolució del jovent",     desc: "Militants, altes i baixes en el període seleccionat." },
  { id: "activitat", icon: Activity,   nom: "Nivells d'activitat",     desc: "Distribució per nivell d'activitat i potencial." },
  { id: "objectius", icon: Target,     nom: "Seguiment d'objectius",   desc: "Comparativa real vs objectiu per KPI i territori." },
] as const;

const PERIODES: Array<{ id: Periode; label: string }> = [
  { id: "3m",  label: "3 mesos"   },
  { id: "6m",  label: "6 mesos"   },
  { id: "12m", label: "12 mesos"  },
  { id: "any", label: "Any natural" },
  { id: "personalitzat", label: "Personalitzat" },
];

// ─── Colour palette ───────────────────────────────────────────────────────────

const PRIMARY   = "#0F4C81";
const ACCENT    = "#B0001A";
const LIGHT_BG  = "#F5F7FA";
const GRAY_TEXT = "#6B7A8D";
const WHITE     = "#FFFFFF";
const GREEN     = "#16A34A";

function hexToRgb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
}

// ─── Activitat score weights ──────────────────────────────────────────────────

const ACTIVITAT_SCORES: Record<string, number> = {
  MOLT_ACTIU: 5,
  ACTIU:      4,
  POC_ACTIU:  2,
  INACTIU:    1,
};

function calcIndicadorActivitat(byActivitat: Record<string, number>): number {
  const total  = Object.values(byActivitat).reduce((s, v) => s + v, 0);
  if (total === 0) return 0;
  const weighted = Object.entries(byActivitat).reduce((s, [k, v]) => s + (ACTIVITAT_SCORES[k] ?? 2) * v, 0);
  return Math.round((weighted / total) * 10) / 10;
}

// ─── PDF helpers ──────────────────────────────────────────────────────────────

async function generatePDF(
  data: InformesData,
  tipusInforme: TipusInforme,
  periodeLabel: string,
  evo: InformesData["evolution"],
  userName: string,
  territoriNom: string,
  tipusNom: string,
  isAssessor: boolean,
  objectiu?: Objectiu | null,
) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable, applyPlugin } = await import("jspdf-autotable");
  applyPlugin(jsPDF);

  const doc   = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const now    = new Date();
  const dateStr = now.toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" });

  const totalAltes  = evo.reduce((s, e) => s + e.altes, 0);
  const totalBaixes = evo.reduce((s, e) => s + e.baixes, 0);
  const netGrowth   = totalAltes - totalBaixes;
  const indicador   = calcIndicadorActivitat(data.byActivitat);

  // ── Footer ──────────────────────────────────────────────────────────────────
  const addFooter = (pageNum: number, totalPages: number) => {
    doc.setFillColor(245, 247, 250);
    doc.rect(0, pageH - 14, pageW, 14, "F");
    doc.setFontSize(8);
    doc.setTextColor(...hexToRgb(GRAY_TEXT));
    doc.text("Generat per Clio · Aliança Catalana · Jovent", margin, pageH - 8);
    doc.text(`Pàgina ${pageNum} / ${totalPages}`, pageW - margin, pageH - 8, { align: "right" });
  };

  // ── Header ──────────────────────────────────────────────────────────────────
  const drawHeader = () => {
    doc.setFillColor(...hexToRgb(PRIMARY));
    doc.rect(0, 0, pageW, 28, "F");

    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...hexToRgb(WHITE));

    const headerTitle = isAssessor
      ? "ALIANÇA CATALANA"
      : `INFORME DE SECCIÓ — ${territoriNom.toUpperCase()}`;
    doc.text(headerTitle, margin, 12);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(200, 220, 240);
    const headerSub = isAssessor
      ? "Jovent d'Aliança Catalana"
      : `Àmbit: ${territoriNom} (dades de la vostra secció)`;
    doc.text(headerSub, margin, 18);

    doc.setFillColor(...hexToRgb(ACCENT));
    doc.rect(0, 28, pageW, 1.5, "F");

    doc.setFontSize(8);
    doc.setTextColor(200, 220, 240);
    doc.text(dateStr, pageW - margin, 12, { align: "right" });
    doc.text(`Generat per ${userName}`, pageW - margin, 18, { align: "right" });
  };

  // ── Sub-header ──────────────────────────────────────────────────────────────
  const drawSubHeader = (yStart: number): number => {
    const y = yStart;
    doc.setFillColor(...hexToRgb(LIGHT_BG));
    doc.rect(margin, y, pageW - margin * 2, 18, "F");

    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...hexToRgb(PRIMARY));
    doc.text(tipusNom.toUpperCase(), margin + 4, y + 7);

    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...hexToRgb(GRAY_TEXT));
    doc.text(
      `Període: ${periodeLabel}  ·  Àmbit: ${territoriNom}  ·  Total militants: ${data.total}`,
      margin + 4,
      y + 13,
    );
    return y + 22;
  };

  // ── Section header ──────────────────────────────────────────────────────────
  const sectionHeader = (text: string, y: number): number => {
    doc.setFillColor(...hexToRgb(PRIMARY));
    doc.rect(margin, y, pageW - margin * 2, 7, "F");
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...hexToRgb(WHITE));
    doc.text(text, margin + 3, y + 5);
    return y + 10;
  };

  // ── KPI row ─────────────────────────────────────────────────────────────────
  const kpiRow = (items: Array<{ label: string; value: string | number }>, y: number): number => {
    const colW = (pageW - margin * 2) / items.length;
    items.forEach((item, i) => {
      const x = margin + i * colW;
      doc.setFillColor(...hexToRgb(i % 2 === 0 ? LIGHT_BG : WHITE));
      doc.rect(x, y, colW, 18, "F");
      doc.setDrawColor(...hexToRgb("#E8EDF3"));
      doc.rect(x, y, colW, 18, "S");

      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...hexToRgb(GRAY_TEXT));
      doc.text(item.label.toUpperCase(), x + 4, y + 5);

      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...hexToRgb(PRIMARY));
      doc.text(String(item.value), x + 4, y + 14);
    });
    return y + 22;
  };

  // ── Catalunya territorial map (colour-coded rectangles) ─────────────────────
  const drawTerritoryMap = (yStart: number): number => {
    const mapX     = margin;
    const mapW     = pageW - margin * 2;
    const mapH     = 72;
    const colW     = mapW / 2 - 2;
    const maxTotal = Math.max(...data.perTerritori.map((t) => t.total), 1);

    const LEFT_COL  = ["PONENT", "EBRE"];
    const RIGHT_COL = ["PIRINEU", "CENTRAL", "GIRONA", "BCN", "TARRAGONA"];
    const TERR_NAMES: Record<string, string> = {
      BCN: "Barcelona", CENTRAL: "Cat. Central", GIRONA: "Girona",
      TARRAGONA: "Tarragona", EBRE: "Terres de l'Ebre", PONENT: "Ponent", PIRINEU: "Alt Pirineu",
    };

    const terrColor = (total: number): [number,number,number] => {
      const ratio = total / maxTotal;
      return [
        Math.round(191 + (15  - 191) * ratio),
        Math.round(219 + (76  - 219) * ratio),
        Math.round(254 + (129 - 254) * ratio),
      ];
    };

    const getTerrData = (id: string) =>
      data.perTerritori.find((t) => t.id === id) ?? { id, nom: TERR_NAMES[id] ?? id, total: 0, actius: 0 };

    const leftH  = mapH / LEFT_COL.length;
    const rightH = mapH / RIGHT_COL.length;

    LEFT_COL.forEach((id, i) => {
      const t  = getTerrData(id);
      const rx = mapX;
      const ry = yStart + i * leftH;
      doc.setFillColor(...terrColor(t.total));
      doc.rect(rx, ry, colW, leftH - 1, "F");
      const cx = rx + colW / 2;
      const cy = ry + leftH / 2;
      doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.setTextColor(255, 255, 255);
      doc.text(TERR_NAMES[id] ?? id, cx, cy - 2, { align: "center" });
      doc.setFontSize(10);
      doc.text(String(t.total), cx, cy + 4, { align: "center" });
    });

    RIGHT_COL.forEach((id, i) => {
      const t  = getTerrData(id);
      const rx = mapX + colW + 4;
      const ry = yStart + i * rightH;
      doc.setFillColor(...terrColor(t.total));
      doc.rect(rx, ry, colW, rightH - 1, "F");
      const cx = rx + colW / 2;
      const cy = ry + rightH / 2;
      doc.setFontSize(7); doc.setFont("helvetica", "bold"); doc.setTextColor(255, 255, 255);
      doc.text(TERR_NAMES[id] ?? id, cx, cy - 1.5, { align: "center" });
      doc.setFontSize(9);
      doc.text(String(t.total), cx, cy + 4, { align: "center" });
    });

    const legendY = yStart + mapH + 3;
    doc.setFontSize(7); doc.setFont("helvetica", "normal"); doc.setTextColor(...hexToRgb(GRAY_TEXT));
    doc.setFillColor(...hexToRgb("#BFDBFE")); doc.rect(mapX, legendY, 6, 4, "F");
    doc.text("Pocs militants", mapX + 8, legendY + 3.5);
    doc.setFillColor(...hexToRgb(PRIMARY)); doc.rect(mapX + 45, legendY, 6, 4, "F");
    doc.text("Molts militants", mapX + 53, legendY + 3.5);
    return legendY + 10;
  };


  // ── Age distribution bar ─────────────────────────────────────────────────────
  const drawEdatSection = (yStart: number): number => {
    if (!data.byEdat) return yStart;
    const edat = data.byEdat;
    const ranges = [
      { label: "<18 anys", value: edat.menys18 },
      { label: "18-22",    value: edat.de18a22 },
      { label: "23-27",    value: edat.de23a27 },
      { label: "28-36",    value: edat.de28a36 },
      { label: ">36 anys", value: edat.mes36 },
    ];
    const total = ranges.reduce((s, r) => s + r.value, 0) || 1;
    const barH  = 10;
    const barW  = pageW - margin * 2;
    let xOff    = 0;

    const segColors: [number, number, number][] = [
      [15, 76, 129],   // PRIMARY dark
      [59, 130, 246],  // blue-500
      [96, 165, 250],  // blue-400
      [147, 197, 253], // blue-300
      [191, 219, 254], // light
    ];

    ranges.forEach((range, i) => {
      const w = Math.round((range.value / total) * barW);
      if (w === 0) return;
      doc.setFillColor(...segColors[i]);
      doc.rect(margin + xOff, yStart, w, barH, "F");
      xOff += w;
    });

    // Labels below
    const labelY = yStart + barH + 4;
    const colLabelW = barW / ranges.length;
    ranges.forEach((range, i) => {
      const lx = margin + i * colLabelW + colLabelW / 2;
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...hexToRgb(GRAY_TEXT));
      doc.text(range.label, lx, labelY, { align: "center" });
      doc.setFontSize(8);
      doc.setTextColor(...hexToRgb(PRIMARY));
      doc.text(String(range.value), lx, labelY + 5, { align: "center" });
    });

    return labelY + 10;
  };

  // ─── Build document ─────────────────────────────────────────────────────────

  drawHeader();
  let y = drawSubHeader(32);

  // ── Resum estadístic ─────────────────────────────────────────────────────────
  y = sectionHeader("RESUM ESTADÍSTIC", y);
  y = kpiRow([
    { label: "Total militants",   value: data.total },
    { label: "Altes del període", value: totalAltes },
    { label: "Baixes del període", value: totalBaixes },
    { label: "Creixement net",    value: `${netGrowth >= 0 ? "+" : ""}${netGrowth}` },
  ], y);

  // ── Índex d'activitat KPI ────────────────────────────────────────────────────
  y = kpiRow([
    { label: "Índex d'activitat (1-5)", value: `${indicador} / 5` },
    { label: "Actius",    value: data.byEstat?.ACTIU  ?? data.byActivitat["ACTIU"] ?? 0 },
    { label: "Suspesos",  value: data.byEstat?.SUSPES ?? 0 },
    { label: "Baixes",    value: data.byEstat?.BAIXA  ?? 0 },
  ], y);

  // ─────────────────────────────── ASSESSOR_GENERAL sections ──────────────────

  if (isAssessor) {

    // Evolution table (for "evolucio" or "comparativa")
    if (tipusInforme === "evolucio" || tipusInforme === "comparativa") {
      y = sectionHeader("EVOLUCIÓ MENSUAL", y);
      const prevTotals = [0, ...evo.map((e) => e.total)];
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Mes", "Total acumulat", "Altes", "Baixes", "Net", "% Creixement"]],
        body: evo.map((e, i) => {
          const prev  = prevTotals[i] || 1;
          const net   = e.altes - e.baixes;
          const pctStr = prev > 0 ? `${((net / prev) * 100).toFixed(1)}%` : "—";
          return [
            e.mes,
            e.total,
            `+${e.altes}`,
            `-${e.baixes}`,
            `${net >= 0 ? "+" : ""}${net}`,
            pctStr,
          ];
        }),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 8, cellPadding: 2.5 },
        columnStyles: {
          0: { fontStyle: "bold" },
          2: { textColor: hexToRgb(GREEN) },
          3: { textColor: hexToRgb(ACCENT) },
        },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Territory table (for "comparativa" or "mapa")
    if ((tipusInforme === "comparativa" || tipusInforme === "mapa" || tipusInforme === "evolucio") && data.perTerritori.length > 0) {
      if (y > pageH - 70) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("DISTRIBUCIÓ PER TERRITORI", y);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Territori", "Total", "Actius", "% Actius"]],
        body: [...data.perTerritori]
          .sort((a, b) => b.total - a.total)
          .map((t) => [
            t.nom,
            t.total,
            t.actius,
            t.total > 0 ? `${Math.round((t.actius / t.total) * 100)}%` : "—",
          ]),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Schematic territory map (assessor comparativa/mapa)
    if (tipusInforme === "comparativa" || tipusInforme === "mapa") {
      if (y > pageH - 90) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("DISTRIBUCIÓ TERRITORIAL", y);
      y = drawTerritoryMap(y);
    }

    // Top comarques
    if (data.byComarca && data.byComarca.length > 0) {
      if (y > pageH - 70) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("TOP COMARQUES PER MILITANTS", y);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Comarca", "Militants"]],
        body: data.byComarca.slice(0, 5).map((c) => [c.comarca, c._count.id]),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Age distribution
    if (data.byEdat) {
      if (y > pageH - 50) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("DISTRIBUCIÓ PER EDAT", y);
      y = drawEdatSection(y);
    }

    // Activity table
    if (tipusInforme === "activitat") {
      y = sectionHeader("DISTRIBUCIÓ PER NIVELL D'ACTIVITAT", y);
      const actTotal = Object.values(data.byActivitat).reduce((s, v) => s + v, 0);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Nivell d'activitat", "Militants", "%"]],
        body: Object.entries(ACTIVITAT_LABELS).map(([k, label]) => {
          const count = data.byActivitat[k] ?? 0;
          const pct   = actTotal > 0 ? `${Math.round((count / actTotal) * 100)}%` : "—";
          return [label, count, pct];
        }),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

  } else {
    // ─────────────────────────────── CAP_TERRITORIAL sections ───────────────────

    // Evolution table with growth %
    if (tipusInforme === "evolucio" || tipusInforme === "seccio") {
      y = sectionHeader("EVOLUCIÓ MENSUAL DE LA SECCIÓ", y);
      const prevTotals = [0, ...evo.map((e) => e.total)];
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Mes", "Total", "Altes", "Baixes", "Net", "% Creixement"]],
        body: evo.map((e, i) => {
          const prev = prevTotals[i] || 1;
          const net  = e.altes - e.baixes;
          const pct  = prev > 0 ? `${((net / prev) * 100).toFixed(1)}%` : "—";
          return [e.mes, e.total, `+${e.altes}`, `-${e.baixes}`, `${net >= 0 ? "+" : ""}${net}`, pct];
        }),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 8, cellPadding: 2.5 },
        columnStyles: {
          0: { fontStyle: "bold" },
          2: { textColor: hexToRgb(GREEN) },
          3: { textColor: hexToRgb(ACCENT) },
        },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Activity table
    if (tipusInforme === "activitat" || tipusInforme === "seccio") {
      if (y > pageH - 70) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("DISTRIBUCIÓ PER NIVELL D'ACTIVITAT", y);
      const actTotal = Object.values(data.byActivitat).reduce((s, v) => s + v, 0);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Nivell d'activitat", "Militants", "%"]],
        body: Object.entries(ACTIVITAT_LABELS).map(([k, label]) => {
          const count = data.byActivitat[k] ?? 0;
          const pct   = actTotal > 0 ? `${Math.round((count / actTotal) * 100)}%` : "—";
          return [label, count, pct];
        }),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Age distribution
    if (data.byEdat) {
      if (y > pageH - 50) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("DISTRIBUCIÓ PER EDAT", y);
      y = drawEdatSection(y);
    }

    // Militants destacats placeholder
    if (tipusInforme === "seccio") {
      if (y > pageH - 50) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("MILITANTS DESTACATS", y);
      doc.setFontSize(9);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(...hexToRgb(GRAY_TEXT));
      doc.text(
        "Els 5 militants amb més activitat de la vostra secció. Consulteu la pestanya Militants per al llistat complet.",
        margin + 2,
        y + 2,
        { maxWidth: pageW - margin * 2 - 4 },
      );
      y += 14;

      // Objectius de la secció
      if (y > pageH - 70) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("OBJECTIUS DE LA SECCIÓ", y);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Objectiu", "Valor actual", "Objectiu fixat"]],
        body: [
          ["Creixement net",    `${netGrowth >= 0 ? "+" : ""}${netGrowth}`, "—"],
          ["Altes del període", totalAltes,    objectiu?.altesPerMes  ? `${objectiu.altesPerMes}/mes` : "—"],
          ["Militants actius",  data.byEstat?.ACTIU ?? "—",  objectiu?.totalActius  ?? "—"],
          ["Molt actius",       data.byActivitat?.MOLT_ACTIU ?? "—", objectiu?.moltActius   ?? "—"],
          ["Índex d'activitat", `${indicador} / 5`, "—"],
        ],
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
        columnStyles: { 0: { fontStyle: "bold" } },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }

    // Top comarques (for cap territorial scope)
    if (data.byComarca && data.byComarca.length > 0) {
      if (y > pageH - 60) { doc.addPage(); drawHeader(); y = 32; }
      y = sectionHeader("TOP COMARQUES DE LA SECCIÓ", y);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Comarca", "Militants"]],
        body: data.byComarca.slice(0, 5).map((c) => [c.comarca, c._count.id]),
        headStyles: { fillColor: hexToRgb(PRIMARY), textColor: hexToRgb(WHITE), fontSize: 8, fontStyle: "bold" },
        alternateRowStyles: { fillColor: hexToRgb(LIGHT_BG) },
        styles: { fontSize: 9, cellPadding: 3 },
      });
      y = (doc as unknown as DocAmbTaula).lastAutoTable.finalY + 8;
    }
  }

  // ── Page numbers ─────────────────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    addFooter(i, totalPages);
  }

  const fileName = `informe-jovent-${now.toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
}

// ─── Excel export ──────────────────────────────────────────────────────────────

async function exportExcel(
  data: InformesData,
  evo: InformesData["evolution"],
  _territoriNom: string,
) {
  const { utils, writeFile } = await import("xlsx");
  const wb = utils.book_new();

  // Sheet 1: Evolució
  const evoWs = utils.aoa_to_sheet([
    ["Mes", "Total", "Altes", "Baixes", "Net"],
    ...evo.map((e) => [e.mes, e.total, e.altes, e.baixes, e.altes - e.baixes]),
  ]);
  utils.book_append_sheet(wb, evoWs, "Evolució");

  // Sheet 2: Territoris
  const terrWs = utils.aoa_to_sheet([
    ["Territori", "Total militants", "Actius"],
    ...data.perTerritori.map((t) => [t.nom, t.total, t.actius]),
  ]);
  utils.book_append_sheet(wb, terrWs, "Territoris");

  // Sheet 3: Activitat
  const actWs = utils.aoa_to_sheet([
    ["Nivell", "Militants"],
    ...Object.entries(ACTIVITAT_LABELS).map(([k, label]) => [label, data.byActivitat[k] ?? 0]),
  ]);
  utils.book_append_sheet(wb, actWs, "Activitat");

  // Sheet 4: Comarques
  if (data.byComarca && data.byComarca.length > 0) {
    const comWs = utils.aoa_to_sheet([
      ["Comarca", "Militants"],
      ...data.byComarca.map((c) => [c.comarca, c._count.id]),
    ]);
    utils.book_append_sheet(wb, comWs, "Comarques");
  }

  // Sheet 5: Edat
  if (data.byEdat) {
    const edatWs = utils.aoa_to_sheet([
      ["Rang d'edat", "Militants"],
      ["<18 anys",   data.byEdat.menys18],
      ["18-22 anys", data.byEdat.de18a22],
      ["23-27 anys", data.byEdat.de23a27],
      ["28-36 anys", data.byEdat.de28a36],
      [">36 anys",   data.byEdat.mes36],
    ]);
    utils.book_append_sheet(wb, edatWs, "Edat");
  }

  writeFile(wb, `informe-jovent-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ─── Component ─────────────────────────────────────────────────────────────────

export function Informes({ data, userName, userTerritoriNom, isAssessor, objectiu }: Props) {
  const defaultTipus: TipusInforme = isAssessor ? "evolucio" : "seccio";
  const [tipus,      setTipus]      = useState<TipusInforme>(defaultTipus);
  const [periode,    setPeriode]    = useState<Periode>("12m");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [xlsLoading, setXlsLoading] = useState(false);

  const sliceMonths = periode === "3m" ? 3 : periode === "6m" ? 6 : 12;
  const evo = data.evolution.slice(-sliceMonths);

  const totalAltes  = evo.reduce((s, e) => s + e.altes,  0);
  const totalBaixes = evo.reduce((s, e) => s + e.baixes, 0);
  const netGrowth   = totalAltes - totalBaixes;
  const indicador   = calcIndicadorActivitat(data.byActivitat);

  const territoriNom = isAssessor ? "Tota Catalunya" : userTerritoriNom;
  const periodeLabel = PERIODES.find((p) => p.id === periode)?.label ?? periode;

  const templates = isAssessor ? TEMPLATES_ASSESSOR : TEMPLATES_CAP;
  const tipusNom  = [...TEMPLATES_ASSESSOR, ...TEMPLATES_CAP].find((t) => t.id === tipus)?.nom ?? tipus;

  const handleExportPDF = async () => {
    setPdfLoading(true);
    try {
      await generatePDF(data, tipus, periodeLabel, evo, userName, territoriNom, tipusNom, isAssessor, objectiu);
    } catch (err) {
      console.error("Error generant PDF:", err);
      alert("No s'ha pogut generar el PDF. Assegureu-vos que jspdf i jspdf-autotable estan instal·lats.");
    } finally {
      setPdfLoading(false);
    }
  };

  const handleExportExcel = async () => {
    setXlsLoading(true);
    try {
      await exportExcel(data, evo, territoriNom);
    } catch (err) {
      console.error("Error exportant Excel:", err);
      alert("No s'ha pogut exportar l'Excel.");
    } finally {
      setXlsLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Informes i comparatives</h1>
          <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
            Genera informes exportables del jovent per al seguiment intern.
            {!isAssessor && <> Àmbit: <b>{userTerritoriNom}</b></>}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={handleExportExcel}
            disabled={xlsLoading}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontWeight: 600, cursor: xlsLoading ? "not-allowed" : "pointer", color: "var(--text-primary,#0D1B2A)", opacity: xlsLoading ? 0.6 : 1 }}>
            <FileSpreadsheet size={14} /> {xlsLoading ? "Exportant…" : "Exportar Excel"}
          </button>
          <button
            onClick={handleExportPDF}
            disabled={pdfLoading}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: pdfLoading ? "not-allowed" : "pointer", opacity: pdfLoading ? 0.7 : 1 }}>
            <Download size={14} /> {pdfLoading ? "Generant PDF…" : "Exportar PDF"}
          </button>
        </div>
      </div>

      {/* Template picker */}
      <div className="jv-tmpl-grid">
        {templates.map((t) => (
          <button key={t.id} onClick={() => setTipus(t.id as TipusInforme)}
            style={{
              background: tipus === t.id ? "var(--brand-light,#E6EFF7)" : "var(--surface,#fff)",
              border: `1px solid ${tipus === t.id ? "var(--brand,#0F4C81)" : "var(--border,#E8EDF3)"}`,
              borderRadius: 12, padding: 14, cursor: "pointer", transition: "all 150ms",
              boxShadow: tipus === t.id ? "0 4px 14px rgba(13,27,42,0.10)" : "0 1px 3px rgba(13,27,42,0.07)",
              textAlign: "left", fontFamily: "inherit",
            }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{ width: 26, height: 26, borderRadius: 6, background: tipus === t.id ? "var(--brand,#0F4C81)" : "var(--background,#F5F7FA)", color: tipus === t.id ? "#fff" : "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <t.icon size={13} />
              </div>
              {tipus === t.id && <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1px", padding: "1px 6px", borderRadius: 10, background: "var(--brand,#0F4C81)", color: "#fff" }}>Seleccionat</span>}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: tipus === t.id ? "var(--brand,#0F4C81)" : "var(--text-primary,#0D1B2A)", marginBottom: 4 }}>{t.nom}</div>
            <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", lineHeight: 1.4 }}>{t.desc}</div>
          </button>
        ))}
      </div>

      {/* Period selector */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Període</span>
        {PERIODES.map((p) => (
          <button key={p.id} onClick={() => setPeriode(p.id)}
            style={{
              padding: "6px 12px", fontSize: 11, fontWeight: 600,
              background: periode === p.id ? "var(--brand,#0F4C81)" : "var(--surface,#fff)",
              color: periode === p.id ? "#fff" : "var(--text-secondary,#6B7A8D)",
              border: `1px solid ${periode === p.id ? "var(--brand,#0F4C81)" : "var(--border,#E8EDF3)"}`,
              borderRadius: 6, cursor: "pointer", fontFamily: "inherit",
            }}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Report preview */}
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 24 }}>
        {/* Preview header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, paddingBottom: 14, borderBottom: "1px solid var(--border,#E8EDF3)" }}>
          <div>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: "var(--brand,#0F4C81)", marginBottom: 4 }}>
              ALIANÇA CATALANA · CLIO JOVENT
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>
              {tipusNom}
            </h2>
            <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "4px 0 0" }}>
              Període: {periodeLabel} · Àmbit: {territoriNom}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>Generat per</div>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{userName}</div>
            <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>{new Date().toLocaleDateString("ca-ES")}</div>
          </div>
        </div>

        {/* KPI summary row */}
        <div className="jv-kpi-grid" style={{ marginBottom: 20 }}>
          {[
            { label: "Total militants",    value: data.total,  color: "var(--text-primary,#0D1B2A)" },
            { label: "Altes del període",  value: totalAltes,  color: "#16A34A" },
            { label: "Baixes del període", value: totalBaixes, color: "var(--brand,#0F4C81)" },
            { label: "Creixement net",     value: `${netGrowth >= 0 ? "+" : ""}${netGrowth}`, color: "var(--brand,#0F4C81)" },
            { label: "Índex d'activitat",  value: `${indicador}/5`, color: "var(--brand,#0F4C81)" },
            { label: "% actius",           value: data.actius != null && data.total ? Math.round((data.actius / data.total) * 100) + "%" : "—", color: "#16A34A" },
            { label: "Molt actius",        value: data.moltActius ?? "—", color: ACTIVITAT_COLORS.MOLT_ACTIU ?? "#0891B2" },
          ].map((s) => (
            <div key={s.label} style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 5 }}>{s.label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: s.color, letterSpacing: "-0.3px" }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Evolució */}
        {(tipus === "evolucio" || tipus === "seccio") && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Evolució mensual</div>
            <LineChart data={evo.map((e) => ({ label: e.mes, value: e.total }))} height={200} />
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", margin: "24px 0 10px" }}>Altes per mes</div>
            <BarChart data={evo.map((e) => ({ label: e.mes, value: e.altes }))} height={130} />
          </>
        )}

        {/* Comparativa territorial */}
        {tipus === "comparativa" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Militants per territori</div>
            <HBarList items={data.perTerritori.map((t) => ({ label: t.nom, value: t.total }))} />
            <div className="jv-two-col-eq" style={{ marginTop: 24 }}>
              <div style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", color: "#16A34A", textTransform: "uppercase", marginBottom: 4 }}>Territori amb més militants</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {[...data.perTerritori].sort((a, b) => b.total - a.total)[0]?.nom ?? "—"}
                </div>
              </div>
              <div style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", color: "var(--brand,#0F4C81)", textTransform: "uppercase", marginBottom: 4 }}>Territori amb menys militants</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {[...data.perTerritori].sort((a, b) => a.total - b.total)[0]?.nom ?? "—"}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Activitat */}
        {tipus === "activitat" && (
          <>
            <HBarList items={Object.entries(ACTIVITAT_LABELS).map(([k, label]) => ({
              label, value: data.byActivitat[k] ?? 0, color: ACTIVITAT_COLORS[k],
            }))} />
            <div style={{ marginTop: 16, padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8, display: "inline-block" }}>
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Índex d&apos;activitat</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: "var(--brand,#0F4C81)" }}>{indicador} <span style={{ fontSize: 14, color: "var(--text-tertiary,#9AAABB)" }}>/ 5</span></div>
            </div>
            {data.byEdat && (
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Distribució per edat</div>
                <HBarList items={[
                  { label: "<18 anys", value: data.byEdat.menys18 },
                  { label: "18-22",    value: data.byEdat.de18a22 },
                  { label: "23-27",    value: data.byEdat.de23a27 },
                  { label: "28-36",    value: data.byEdat.de28a36 },
                  { label: ">36 anys", value: data.byEdat.mes36 },
                ]} />
              </div>
            )}
            {data.byPotencial && (
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Distribució per potencial</div>
                <HBarList items={Object.entries(data.byPotencial).map(([k, v]) => ({
                  label: POTENCIAL_LABELS[k] ?? k, value: v,
                }))} />
              </div>
            )}
          </>
        )}

        {/* Objectius */}
        {tipus === "objectius" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 14 }}>Seguiment d&apos;objectius</div>

            {(() => {
              const kpis = [
                { label: "Militants actius", actual: data.actius ?? 0, target: objectiu?.totalActius ?? 0, unit: "militants", invert: false },
                { label: "Molt actius", actual: data.moltActius ?? 0, target: objectiu?.moltActius ?? 0, unit: "militants", invert: false },
                { label: "Altes darrer mes", actual: evo[evo.length - 1]?.altes ?? 0, target: objectiu?.altesPerMes ?? 0, unit: "altes/mes", invert: false },
                { label: "Militants >36 anys", actual: data.superenEdat ?? 0, target: objectiu?.maxSuperenEdat ?? 0, unit: "límit", invert: true },
              ];
              return (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {kpis.map(({ label, actual, target, unit, invert }) => {
                  const hasTarget = target > 0;
                  const pct = hasTarget ? Math.min(100, Math.round((actual / target) * 100)) : null;
                  const ok = hasTarget ? (invert ? actual <= target : actual >= target) : null;
                  const barColor = ok === null ? "#0F4C81" : ok ? "#16A34A" : pct !== null && pct >= 70 ? "#EAB308" : "#DC2626";
                  return (
                    <div key={label} style={{ background: "var(--background,#F5F7FA)", borderRadius: 8, padding: "10px 12px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{label}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: barColor }}>
                          {actual}
                          {hasTarget && <span style={{ fontWeight: 400, color: "var(--text-tertiary,#9AAABB)" }}> / {target} {unit}</span>}
                          {!hasTarget && <span style={{ fontWeight: 400, color: "var(--text-tertiary,#9AAABB)" }}> {unit}</span>}
                        </span>
                      </div>
                      {hasTarget && !invert && (
                        <div style={{ height: 6, borderRadius: 3, background: "var(--border,#E8EDF3)", overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: barColor, borderRadius: 3 }} />
                        </div>
                      )}
                      {hasTarget && pct !== null && (
                        <div style={{ fontSize: 10, color: barColor, fontWeight: 700, marginTop: 3 }}>{pct}% {ok ? "✓ assolit" : "del objectiu"}</div>
                      )}
                      {!hasTarget && (
                        <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)", marginTop: 3 }}>Sense objectiu configurat</div>
                      )}
                    </div>
                  );
                })}
              </div>
              );
            })()}

            {!objectiu && (
              <div style={{ marginTop: 8, fontSize: 11, color: "var(--text-tertiary,#9AAABB)", fontStyle: "italic" }}>
                Cap objectiu configurat per a {territoriNom}. Un administrador pot configurar-los a Jovent → Objectius.
              </div>
            )}

            {isAssessor && data.perTerritori.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>
                  Actius per territori
                </div>
                <HBarList items={data.perTerritori.map((t) => ({ label: t.nom, value: t.actius }))} />
              </div>
            )}
          </>
        )}

        {/* Mapa */}
        {tipus === "mapa" && (
          <div style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)" }}>
            Informe de cobertura territorial. El PDF inclou el mapa esquemàtic de Catalunya amb la distribució de militants per territori.
          </div>
        )}

        {/* Secció — CAP_TERRITORIAL only */}
        {tipus === "seccio" && !isAssessor && (
          <>
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Objectius de la secció</div>
              {objectiu && (objectiu.totalActius > 0 || objectiu.moltActius > 0 || objectiu.altesPerMes > 0) ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {[
                    {
                      label:  "Militants actius",
                      actual: data.byEstat?.ACTIU ?? 0,
                      target: objectiu.totalActius,
                      suffix: "militants",
                    },
                    {
                      label:  "Molt actius",
                      actual: data.byActivitat?.MOLT_ACTIU ?? 0,
                      target: objectiu.moltActius,
                      suffix: "militants",
                    },
                    {
                      label:  "Altes aquest mes",
                      actual: evo[evo.length - 1]?.altes ?? 0,
                      target: objectiu.altesPerMes,
                      suffix: "altes / mes",
                    },
                    ...(objectiu.maxSuperenEdat > 0 ? [{
                      label:  "Militants >36 anys (límit)",
                      actual: data.byEdat?.mes36 ?? 0,
                      target: objectiu.maxSuperenEdat,
                      suffix: "màxim",
                      invert: true,
                    }] : []),
                  ].map(({ label, actual, target, suffix, invert }) => {
                    const pct    = target > 0 ? Math.min((actual / target) * 100, 100) : 0;
                    const ok     = invert ? actual <= target : actual >= target;
                    const barClr = ok ? "#16A34A" : (pct >= 70 ? "#EAB308" : "#DC2626");
                    return (
                      <div key={label} style={{ background: "var(--background,#F5F7FA)", borderRadius: 8, padding: "10px 12px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{label}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: barClr }}>
                            {actual} <span style={{ fontWeight: 400, color: "var(--text-tertiary,#9AAABB)" }}>/ {target} {suffix}</span>
                          </span>
                        </div>
                        {!invert && (
                          <div style={{ height: 6, borderRadius: 3, background: "var(--border,#E8EDF3)", overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${pct}%`, background: barClr, borderRadius: 3, transition: "width 400ms ease" }} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ padding: "12px 14px", background: "var(--background,#F5F7FA)", borderRadius: 8, fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>
                  Cap objectiu configurat per aquest territori. Un administrador pot configurar-los a <strong>Jovent → Objectius</strong>.
                </div>
              )}
            </div>

            {data.byComarca && data.byComarca.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Top comarques</div>
                <HBarList items={data.byComarca.slice(0, 5).map((c) => ({ label: c.comarca, value: c._count.id }))} />
              </div>
            )}
            {data.byMunicipiTop && data.byMunicipiTop.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Top municipis</div>
                <HBarList items={data.byMunicipiTop.map((m) => ({ label: m.municipi, value: m._count.id }))} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
