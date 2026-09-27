/**
 * Retall de premsa en PDF (jspdf) per desar una notícia al Drive.
 *
 * Capçalera: mitjà, data de publicació, URL i moment de la captura. Després el
 * títol, el cos (contingut o, si no n'hi ha, el resum del feed) i el resum IA
 * amb els temes. Les fonts estàndard de jsPDF només cobreixen WinAnsi: el text
 * es normalitza (cometes tipogràfiques, guions llargs…) i la resta de
 * caràcters fora de Latin-1 es descarten.
 */
import { jsPDF } from "jspdf";

export interface NoticiaSnapshotInput {
  titol: string;
  url: string;
  autor?: string | null;
  publicatAt: Date;
  contingut?: string | null;
  resum?: string | null;
  resumIA?: string | null;
  temes?: string[];
  periodic: { nom: string };
}

/** Text apte per a les fonts estàndard de jsPDF (Latin-1). */
export function pdfSafeText(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .normalize("NFC")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/•/g, "·")
    .replace(/[   ]/g, " ")
    .replace(/ŀ/g, "l·").replace(/Ŀ/g, "L·") // ŀ → l·
    .replace(/\r\n?/g, "\n")
    .replace(/[^\n\t -~¡-ÿ]/g, "");
}

/** Carpeta del retall: "AAAA-MM" de la data de publicació (hora de Madrid). */
export function premsaMesCarpeta(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit" }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? String(d.getUTCFullYear());
  const m = parts.find((p) => p.type === "month")?.value ?? String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Nom del fitxer: "AAAA-MM-DD Mitjà - Títol" (sense extensió). */
export function premsaNomFitxer(n: Pick<NoticiaSnapshotInput, "titol" | "publicatAt" | "periodic">): string {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(n.publicatAt);
  return `${dia} ${n.periodic.nom} - ${n.titol}`.replace(/\s+/g, " ").trim().slice(0, 140);
}

const fmtData = (d: Date) =>
  d.toLocaleString("ca-ES", { timeZone: "Europe/Madrid", dateStyle: "long", timeStyle: "short" });

export function buildNoticiaPdf(n: NoticiaSnapshotInput, capturadaAt: Date = new Date()): Buffer {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setProperties({ title: pdfSafeText(n.titol), subject: pdfSafeText(n.periodic.nom), creator: "Clio" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 50;
  const maxW = W - 2 * M;
  let y = M;

  const ensure = (h: number) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };
  const para = (text: string, size: number, opts: { bold?: boolean; italic?: boolean; color?: [number, number, number]; gap?: number } = {}) => {
    const style = opts.bold ? (opts.italic ? "bolditalic" : "bold") : opts.italic ? "italic" : "normal";
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color ?? [20, 20, 20]));
    const lh = size * 1.35;
    for (const block of pdfSafeText(text).split(/\n{2,}/)) {
      const lines = doc.splitTextToSize(block.replace(/\n/g, " ").trim(), maxW) as string[];
      for (const line of lines) {
        ensure(lh);
        doc.text(line, M, y + size);
        y += lh;
      }
      y += opts.gap ?? size * 0.6;
    }
  };

  // Capçalera
  doc.setFillColor(243, 244, 246);
  doc.rect(0, 0, W, 34, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text("RETALL DE PREMSA - CLIO", M, 21);
  y = 54;

  para(n.periodic.nom, 11, { bold: true, color: [55, 65, 81], gap: 2 });
  para(`Publicat: ${fmtData(n.publicatAt)}${n.autor ? ` · ${n.autor}` : ""}`, 9, { color: [75, 85, 99], gap: 2 });
  para(`URL: ${n.url}`, 9, { color: [29, 78, 216], gap: 2 });
  para(`Capturat: ${fmtData(capturadaAt)}`, 9, { color: [75, 85, 99], gap: 8 });
  doc.setDrawColor(209, 213, 219);
  doc.line(M, y, W - M, y);
  y += 14;

  para(n.titol, 17, { bold: true, gap: 10 });

  const cos = n.contingut?.trim() || n.resum?.trim() || "";
  if (cos) para(cos, 11, { gap: 8 });
  else para("(Sense contingut capturat: consulteu l'URL original.)", 10, { italic: true, color: [107, 114, 128] });

  if (n.resumIA?.trim() || n.temes?.length) {
    ensure(40);
    y += 6;
    doc.setDrawColor(209, 213, 219);
    doc.line(M, y, W - M, y);
    y += 12;
    para("Resum (IA)", 12, { bold: true, gap: 4 });
    if (n.resumIA?.trim()) para(n.resumIA, 10, { gap: 6 });
    if (n.temes?.length) para(`Temes: ${n.temes.join(", ")}`, 9, { italic: true, color: [75, 85, 99] });
  }

  // Peu amb paginació
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text(`${pdfSafeText(n.periodic.nom)} · ${i}/${total}`, W - M, H - 24, { align: "right" });
  }

  return Buffer.from(doc.output("arraybuffer"));
}
