/**
 * Exportació de l'organigrama al navegador: PNG, SVG, PDF (jspdf) i JSON.
 * Es captura el viewport de React Flow encaixant-hi tots els nodes visibles.
 */

import { getViewportForBounds, type Node, type Rect } from "@xyflow/react";
import { buildTree } from "./layout";
import { AMBIT_LABELS, ESTAT_LABELS, type OrgDocument } from "./types";

export type ExportFormat = "png" | "svg" | "pdf" | "json" | "xlsx";

export interface ExportOptions {
  scale: number;
  background: string | null;
  padding: number;
}

/** Elements de la interfície que no han de sortir a l'exportació. */
function exportFilter(el: HTMLElement | SVGElement): boolean {
  const cls = (el as HTMLElement).classList;
  if (!cls) return true;
  return !(
    cls.contains("react-flow__handle") ||
    cls.contains("react-flow__minimap") ||
    cls.contains("react-flow__controls") ||
    cls.contains("react-flow__resize-control") ||
    cls.contains("org-no-export") ||
    cls.contains("org-guide")
  );
}

/** Calcula el rectangle que ocupen els nodes (rf.getNodesBounds, que té en compte els grups). */
export type BoundsFn = (nodes: Node[]) => Rect;

async function render(
  kind: "png" | "svg",
  root: HTMLElement,
  nodes: Node[],
  getBounds: BoundsFn,
  opts: ExportOptions,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { toPng, toSvg } = await import("html-to-image");
  const viewportEl = root.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewportEl) throw new Error("No s'ha trobat el llenç");
  const visible = nodes.filter((n) => !n.hidden);
  const bounds = getBounds(visible.length ? visible : nodes);
  const width = Math.max(200, Math.ceil(bounds.width + opts.padding * 2));
  const height = Math.max(150, Math.ceil(bounds.height + opts.padding * 2));
  const vp = getViewportForBounds(bounds, width, height, 0.05, 4, 0);
  const style = {
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
  };
  const common = {
    width,
    height,
    style,
    filter: exportFilter,
    pixelRatio: opts.scale,
    ...(opts.background ? { backgroundColor: opts.background } : {}),
  };
  const dataUrl = kind === "png" ? await toPng(viewportEl, common) : await toSvg(viewportEl, common);
  return { dataUrl, width, height };
}

function download(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function safeFilename(nom: string): string {
  return (
    nom
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9 _-]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase() || "organigrama"
  );
}

export async function exportDiagram(
  format: ExportFormat,
  root: HTMLElement,
  nodes: Node[],
  getBounds: BoundsFn,
  doc: OrgDocument,
  meta: { nom: string },
  opts: ExportOptions & { pdfSize?: "a4" | "a3"; pdfHeader?: boolean },
): Promise<void> {
  const base = safeFilename(meta.nom);
  if (format === "xlsx") {
    await exportPeopleXlsx(doc, `${base}-persones.xlsx`);
    return;
  }
  if (format === "json") {
    const blob = new Blob([JSON.stringify({ nom: meta.nom, ...doc }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    download(url, `${base}.json`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (format === "png" || format === "svg") {
    const { dataUrl } = await render(format, root, nodes, getBounds, opts);
    download(dataUrl, `${base}.${format}`);
    return;
  }

  // PDF: pàgina apaïsada (o vertical si el diagrama és més alt que ample)
  const { dataUrl, width, height } = await render("png", root, nodes, getBounds, { ...opts, background: opts.background ?? "#FFFFFF" });
  const { jsPDF } = await import("jspdf");
  const orientation = width >= height ? "landscape" : "portrait";
  const pdf = new jsPDF({ orientation, unit: "mm", format: opts.pdfSize ?? "a4" });
  const pw = pdf.internal.pageSize.getWidth();
  const ph = pdf.internal.pageSize.getHeight();
  const margin = 10;
  let top = margin;
  if (opts.pdfHeader !== false) {
    pdf.setFontSize(14);
    pdf.setTextColor(13, 27, 42);
    pdf.text(meta.nom, margin, margin + 5);
    pdf.setFontSize(8);
    pdf.setTextColor(107, 122, 141);
    pdf.text(
      `Document intern · ${new Date().toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })}`,
      pw - margin,
      margin + 5,
      { align: "right" },
    );
    top = margin + 10;
  }
  const availW = pw - margin * 2;
  const availH = ph - top - margin;
  const ratio = Math.min(availW / width, availH / height);
  const w = width * ratio;
  const h = height * ratio;
  pdf.addImage(dataUrl, "PNG", margin + (availW - w) / 2, top + (availH - h) / 2, w, h, undefined, "FAST");
  pdf.save(`${base}.pdf`);
}

/** Miniatura petita (JPEG) per a la llista d'organigrames. */
export async function renderThumbnail(root: HTMLElement, nodes: Node[], getBounds: BoundsFn, background: string): Promise<string | null> {
  if (!nodes.length) return null;
  try {
    const { toJpeg } = await import("html-to-image");
    const viewportEl = root.querySelector<HTMLElement>(".react-flow__viewport");
    if (!viewportEl) return null;
    const width = 480;
    const height = 300;
    const visible = nodes.filter((n) => !n.hidden);
    const bounds = getBounds(visible.length ? visible : nodes);
    const vp = getViewportForBounds(bounds, width, height, 0.02, 1.5, 0.08);
    const dataUrl = await toJpeg(viewportEl, {
      width,
      height,
      quality: 0.8,
      pixelRatio: 1,
      backgroundColor: background,
      filter: exportFilter,
      style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
    });
    return dataUrl.length < 380 * 1024 ? dataUrl : null;
  } catch {
    return null;
  }
}

/**
 * Llistat en Excel de totes les persones i càrrecs del diagrama (també els
 * membres dels òrgans), amb el seu superior jeràrquic.
 */
export async function exportPeopleXlsx(doc: Pick<OrgDocument, "nodes" | "edges">, filename: string): Promise<void> {
  const XLSX = await import("xlsx");
  const tree = buildTree(doc.nodes, doc.edges);
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const name = (id: string | undefined) => {
    const n = id ? byId.get(id) : undefined;
    return n ? n.data.nom || n.data.carrec || "" : "";
  };
  const rows: Record<string, string>[] = [];
  doc.nodes.forEach((n) => {
    const d = n.data;
    if (n.type === "persona") {
      rows.push({
        Tipus: "Persona",
        Nom: d.estat === "VACANT" ? "" : d.nom ?? "",
        Càrrec: d.carrec ?? "",
        Estat: ESTAT_LABELS[d.estat ?? "OCUPAT"],
        Superior: name(tree.parentOf.get(n.id)),
        Àmbit: d.ambit ? AMBIT_LABELS[d.ambit] : "",
        Territori: d.territori ?? "",
        Email: d.email ?? "",
        Telèfon: d.telefon ?? "",
        "Inici mandat": d.iniciMandat ?? "",
        "Fi mandat": d.fiMandat ?? "",
        Etiquetes: (d.etiquetes ?? []).join(", "),
      });
    } else if (n.type === "organ" || n.type === "secretaria" || n.type === "empresa") {
      rows.push({
        Tipus: n.type === "organ" ? "Òrgan" : n.type === "empresa" ? "Empresa" : "Secretaria",
        Nom: d.nom ?? "",
        Càrrec: "",
        Estat: "",
        Superior: name(tree.parentOf.get(n.id)),
        Àmbit: d.ambit ? AMBIT_LABELS[d.ambit] : "",
        Territori: d.territori ?? "",
        Email: "", Telèfon: "", "Inici mandat": "", "Fi mandat": "", Etiquetes: "",
      });
      (d.membres ?? []).forEach((m) =>
        rows.push({
          Tipus: "Membre d'òrgan",
          Nom: m.vacant ? "" : m.nom,
          Càrrec: m.carrec ?? "",
          Estat: m.vacant ? "Vacant" : "Ocupat",
          Superior: d.nom ?? "",
          Àmbit: d.ambit ? AMBIT_LABELS[d.ambit] : "",
          Territori: d.territori ?? "",
          Email: "", Telèfon: "", "Inici mandat": "", "Fi mandat": "", Etiquetes: "",
        }),
      );
    }
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [16, 26, 32, 12, 26, 12, 18, 26, 14, 12, 12, 20].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Persones");
  XLSX.writeFile(wb, filename);
}
