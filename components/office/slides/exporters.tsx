"use client";

/**
 * Exportació al navegador: cada diapositiva es renderitza fora de pantalla i es
 * captura amb html-to-image; després es munta un PDF (jsPDF), un ZIP de PNG (JSZip)
 * o una finestra d'impressió (diapositives o pàgines de notes).
 */

import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { DeckModel } from "@/lib/office/slides/model";
import { SlideContent, SlideStyles } from "./render";

async function waitImages(el: HTMLElement) {
  const imgs = Array.from(el.querySelectorAll("img"));
  await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((res) => { im.onload = () => res(); im.onerror = () => res(); }))));
  if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined);
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Renderitza diapositives a imatges (data URI) */
export async function renderSlides(
  deck: DeckModel,
  indices: number[],
  opts: { scale?: number; type?: "png" | "jpeg"; onProgress?: (done: number, total: number) => void } = {},
): Promise<string[]> {
  const { toPng, toJpeg } = await import("html-to-image");
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-${deck.widthPt + 200}px;top:0;width:${deck.widthPt}px;height:${deck.heightPt}px;pointer-events:none;z-index:-1;`;
  document.body.appendChild(host);
  const root = createRoot(host);
  const out: string[] = [];
  try {
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      flushSync(() => root.render(<><SlideStyles /><SlideContent deck={deck} slide={deck.slides[i]} index={i} /></>));
      await frame();
      await waitImages(host);
      const node = host.querySelector<HTMLElement>(".clio-slide");
      if (!node) continue;
      // Sense backgroundColor: el fons propi de la diapositiva (SlideContent) ja és opac
      const o = { pixelRatio: opts.scale ?? 2, skipFonts: true, cacheBust: false, width: deck.widthPt, height: deck.heightPt };
      out.push(opts.type === "jpeg" ? await toJpeg(node, { ...o, quality: 0.92 }) : await toPng(node, o));
      opts.onProgress?.(k + 1, indices.length);
    }
  } finally {
    root.unmount();
    host.remove();
  }
  return out;
}

export async function exportPdf(deck: DeckModel, onProgress?: (d: number, t: number) => void): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const indices = deck.slides.map((_, i) => i).filter((i) => !deck.slides[i].hidden);
  const imgs = await renderSlides(deck, indices.length ? indices : [0], { scale: 2, type: "jpeg", onProgress });
  const W = deck.widthPt, H = deck.heightPt;
  const pdf = new jsPDF({ orientation: W >= H ? "landscape" : "portrait", unit: "pt", format: [W, H], compress: true });
  imgs.forEach((src, i) => {
    if (i) pdf.addPage([W, H], W >= H ? "landscape" : "portrait");
    pdf.addImage(src, "JPEG", 0, 0, W, H, undefined, "FAST");
  });
  if (deck.title) pdf.setProperties({ title: deck.title });
  return pdf.output("blob");
}

function dataUriToBytes(uri: string): Uint8Array {
  const b64 = uri.split(",")[1] ?? "";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportPngZip(deck: DeckModel, base: string, onProgress?: (d: number, t: number) => void): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const imgs = await renderSlides(deck, deck.slides.map((_, i) => i), { scale: 2, onProgress });
  const zip = new JSZip();
  imgs.forEach((src, i) => zip.file(`${base}-${String(i + 1).padStart(2, "0")}.png`, dataUriToBytes(src)));
  return zip.generateAsync({ type: "blob" });
}

export async function exportSlidePng(deck: DeckModel, index: number): Promise<Blob> {
  const [src] = await renderSlides(deck, [index], { scale: 2 });
  return new Blob([dataUriToBytes(src) as BlobPart], { type: "image/png" });
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Obre una finestra d'impressió amb les diapositives o les pàgines de notes */
export async function printDeck(deck: DeckModel, mode: "slides" | "notes" | "handout", title: string, onProgress?: (d: number, t: number) => void) {
  const win = window.open("", "_blank");
  if (!win) throw new Error("El navegador ha bloquejat la finestra d'impressió");
  win.document.write(`<!doctype html><title>${esc(title)}</title><p style="font:14px sans-serif;padding:24px">Preparant la impressió…</p>`);
  const indices = deck.slides.map((_, i) => i).filter((i) => !deck.slides[i].hidden);
  const imgs = await renderSlides(deck, indices, { scale: 2, type: "jpeg", onProgress });
  const W = deck.widthPt, H = deck.heightPt;
  let body = "";
  let css = "";
  if (mode === "slides") {
    css = `@page{size:${W}pt ${H}pt;margin:0}body{margin:0}img{display:block;width:${W}pt;height:${H}pt;page-break-after:always;break-after:page}`;
    body = imgs.map((s) => `<img src="${s}">`).join("");
  } else if (mode === "notes") {
    css = `@page{size:A4 portrait;margin:14mm}body{margin:0;font:12pt Calibri,Carlito,Arial,sans-serif;color:#111}.pg{page-break-after:always;break-after:page}.pg img{width:100%;border:1px solid #bbb;display:block}.n{margin-top:10mm;white-space:pre-wrap;line-height:1.45}.h{font-size:9pt;color:#777;margin-bottom:4mm}`;
    body = imgs.map((s, k) => `<div class="pg"><div class="h">${esc(title)} · Diapositiva ${indices[k] + 1}</div><img src="${s}"><div class="n">${esc(deck.slides[indices[k]].notes ?? "")}</div></div>`).join("");
  } else {
    css = `@page{size:A4 portrait;margin:12mm}body{margin:0;font:10pt Arial,sans-serif}.g{display:grid;grid-template-columns:1fr 1fr;gap:8mm;page-break-after:always;break-after:page}.g img{width:100%;border:1px solid #bbb;display:block}`;
    for (let i = 0; i < imgs.length; i += 6) body += `<div class="g">${imgs.slice(i, i + 6).map((s) => `<img src="${s}">`).join("")}</div>`;
  }
  win.document.open();
  win.document.write(`<!doctype html><html lang="ca"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}<script>window.onload=function(){setTimeout(function(){window.focus();window.print();},250)}<\/script></body></html>`);
  win.document.close();
}
