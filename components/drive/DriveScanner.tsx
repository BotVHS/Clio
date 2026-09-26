"use client";

/**
 * Escàner de documents (pensat per a mòbil): fes fotos de cada pàgina amb la
 * càmera, reordena-les, retalla-les / gira-les (canvas, al client) i crea un
 * PDF a la carpeta actual. El servidor (POST /api/drive/scan) normalitza les
 * imatges amb sharp, genera el PDF A4 i llança l'OCR perquè el text sigui cercable.
 */

import { useEffect, useRef, useState } from "react";
import { Camera, RotateCw, Crop, Trash2, ChevronLeft, ChevronRight, Loader2, ScanLine, Check, X } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { SCAN_CLIENT_MAX_SIDE, SCAN_MAX_IMAGES, SCAN_MAX_IMAGE_BYTES } from "@/lib/drive-scan";

interface ScanPage {
  id: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

interface DriveScannerProps {
  parentId: string | null;
  esCompartit: boolean;
  onClose: () => void;
  onDone: (info: { count: number; nom?: string }) => void;
}

/** Límit total del cos de la petició (el servidor accepta fins a 50 MB) */
const MAX_TOTAL_BYTES = 48 * 1024 * 1024;

type Source = HTMLCanvasElement | ImageBitmap | HTMLImageElement;

async function loadSource(blob: Blob): Promise<{ src: Source; w: number; h: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      // Respecta l'orientació EXIF de les fotos de mòbil
      const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { src: bmp, w: bmp.width, h: bmp.height };
    } catch {
      // Safari antic: cau a <img>
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { src: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No s'ha pogut codificar la imatge"))), "image/jpeg", quality)
  );
}

/**
 * Redibuixa una imatge: retall (fraccions 0..1 del rectangle), gir (graus) i
 * redimensió perquè el costat llarg no passi de SCAN_CLIENT_MAX_SIDE.
 */
async function renderPage(
  blob: Blob,
  opts: { rotate?: number; crop?: { x: number; y: number; w: number; h: number } } = {}
): Promise<{ blob: Blob; width: number; height: number }> {
  const { src, w, h } = await loadSource(blob);
  const c = opts.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.round(c.x * w), sy = Math.round(c.y * h);
  const sw = Math.max(1, Math.round(c.w * w)), sh = Math.max(1, Math.round(c.h * h));
  const scale = Math.min(1, SCAN_CLIENT_MAX_SIDE / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale)), dh = Math.max(1, Math.round(sh * scale));
  const rot = (((opts.rotate ?? 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const canvas = document.createElement("canvas");
  canvas.width = swap ? dh : dw;
  canvas.height = swap ? dw : dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(src, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  if ("close" in src && typeof src.close === "function") src.close();
  const out = await canvasToJpeg(canvas);
  return { blob: out, width: canvas.width, height: canvas.height };
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

function defaultName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `Escaneig ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

export function DriveScanner({ parentId, esCompartit, onClose, onDone }: DriveScannerProps) {
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [nom, setNom] = useState(defaultName);
  const [greyscale, setGreyscale] = useState(false);
  const [busy, setBusy] = useState<null | "llegint" | "enviant">(null);
  const [error, setError] = useState<string | null>(null);
  const [cropping, setCropping] = useState<ScanPage | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const dragIdx = useRef<number | null>(null);

  // Allibera les URLs de previsualització en tancar
  useEffect(() => () => { pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url)); }, []);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const room = SCAN_MAX_IMAGES - pagesRef.current.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setError(`Màxim ${SCAN_MAX_IMAGES} pàgines`);
    setBusy("llegint");
    try {
      for (const f of list) {
        if (!f.type.startsWith("image/")) continue;
        try {
          const r = await renderPage(f);
          if (r.blob.size > SCAN_MAX_IMAGE_BYTES) { setError("Una foto és massa gran"); continue; }
          setPages((prev) => [...prev, { id: newId(), blob: r.blob, url: URL.createObjectURL(r.blob), width: r.width, height: r.height }]);
        } catch {
          setError(`No s'ha pogut llegir la foto "${f.name}" (format no compatible?)`);
        }
      }
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function replacePage(id: string, fn: (p: ScanPage) => Promise<{ blob: Blob; width: number; height: number }>) {
    const page = pagesRef.current.find((p) => p.id === id);
    if (!page) return;
    try {
      const r = await fn(page);
      setPages((prev) => prev.map((p) => {
        if (p.id !== id) return p;
        URL.revokeObjectURL(p.url);
        return { ...p, blob: r.blob, url: URL.createObjectURL(r.blob), width: r.width, height: r.height };
      }));
    } catch {
      setError("No s'ha pogut editar la pàgina");
    }
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= pages.length || from === to) return;
    setPages((prev) => {
      const next = prev.slice();
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  }

  function remove(id: string) {
    setPages((prev) => prev.filter((p) => {
      if (p.id === id) URL.revokeObjectURL(p.url);
      return p.id !== id;
    }));
  }

  async function submit() {
    if (!pages.length || busy) return;
    const total = pages.reduce((a, p) => a + p.blob.size, 0);
    if (total > MAX_TOTAL_BYTES) { setError("Les fotos pesen massa en total. Treu alguna pàgina."); return; }
    setBusy("enviant");
    setError(null);
    try {
      const fd = new FormData();
      pages.forEach((p, i) => fd.append("files", p.blob, `pagina-${String(i + 1).padStart(2, "0")}.jpg`));
      fd.append("nom", nom.trim());
      fd.append("greyscale", String(greyscale));
      if (parentId) fd.append("parentId", parentId);
      fd.append("esCompartit", String(esCompartit));
      const res = await fetch("/api/drive/scan", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || "No s'ha pogut crear el PDF");
      onDone({ count: 1, nom: data?.node?.nom });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  const footer = (
    <div className="flex gap-8 justify-end">
      <button type="button" onClick={onClose} disabled={busy === "enviant"} className={`${btn.secondary} flex-1 sm:flex-none`}>Cancel·lar</button>
      <button type="button" onClick={submit} disabled={!pages.length || !!busy} className={`${btn.primary} flex-1 sm:flex-none`}>
        {busy === "enviant" && <Loader2 size={14} className="animate-spin" aria-hidden />}
        Crear PDF{pages.length ? ` (${pages.length})` : ""}
      </button>
    </div>
  );

  return (
    <>
      <DriveSheet
        onClose={onClose}
        locked={busy === "enviant"}
        icon={<ScanLine size={17} />}
        title="Escanejar document"
        subtitle={pages.length ? `${pages.length} pàgin${pages.length === 1 ? "a" : "es"}` : "Fes una foto de cada pàgina"}
        widthClass="sm:max-w-[560px]"
        footer={footer}
      >
        <div className="flex flex-col gap-16 px-16 sm:px-20 py-16">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />

          <ol className="grid grid-cols-3 sm:grid-cols-4 gap-10" aria-label="Pàgines">
            {pages.map((p, i) => (
              <li
                key={p.id}
                draggable
                onDragStart={() => { dragIdx.current = i; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (dragIdx.current !== null) move(dragIdx.current, i); dragIdx.current = null; }}
                className="relative flex flex-col gap-4"
              >
                <div className="relative aspect-[3/4] bg-background border border-border rounded-small overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Pàgina ${i + 1}`} className={`w-full h-full object-contain ${greyscale ? "grayscale" : ""}`} />
                  <span className="absolute top-4 left-4 text-[11px] font-semibold bg-black/60 text-white rounded-full px-6 py-1 tabular-nums">{i + 1}</span>
                  <button type="button" onClick={() => remove(p.id)} aria-label={`Eliminar la pàgina ${i + 1}`}
                    className="absolute top-4 right-4 w-[28px] h-[28px] rounded-full bg-black/60 text-white flex items-center justify-center">
                    <Trash2 size={14} aria-hidden />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <button type="button" className={btn.icon} onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Moure la pàgina ${i + 1} abans`}><ChevronLeft size={16} /></button>
                  <button type="button" className={btn.icon} onClick={() => replacePage(p.id, (pg) => renderPage(pg.blob, { rotate: 90 }))} aria-label={`Girar la pàgina ${i + 1}`}><RotateCw size={16} /></button>
                  <button type="button" className={btn.icon} onClick={() => setCropping(p)} aria-label={`Retallar la pàgina ${i + 1}`}><Crop size={16} /></button>
                  <button type="button" className={btn.icon} onClick={() => move(i, i + 1)} disabled={i === pages.length - 1} aria-label={`Moure la pàgina ${i + 1} després`}><ChevronRight size={16} /></button>
                </div>
              </li>
            ))}
            {pages.length < SCAN_MAX_IMAGES && (
              <li>
                <button
                  type="button"
                  data-autofocus
                  onClick={() => inputRef.current?.click()}
                  disabled={busy === "llegint"}
                  className="w-full aspect-[3/4] flex flex-col items-center justify-center gap-8 border-2 border-dashed border-border rounded-small text-text-secondary hover:border-brand hover:text-brand transition-colors"
                >
                  {busy === "llegint" ? <Loader2 size={22} className="animate-spin" aria-hidden /> : <Camera size={22} aria-hidden />}
                  <span className="text-[12px] font-medium text-center px-4">{pages.length ? "Afegir pàgina" : "Fer foto"}</span>
                </button>
              </li>
            )}
          </ol>

          <label className="flex flex-col gap-6">
            <span className="text-[12px] font-medium text-text-secondary">Nom del document</span>
            <div className="flex items-center gap-6">
              <input className={inputClass} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={180} />
              <span className="text-[13px] text-text-tertiary">.pdf</span>
            </div>
          </label>
          <label className="flex items-center gap-8 text-[13px]">
            <input type="checkbox" checked={greyscale} onChange={(e) => setGreyscale(e.target.checked)} />
            Blanc i negre (millor per a text)
          </label>
          <p className="text-[11px] text-text-tertiary">
            Es desarà a la carpeta actual. El text es reconeixerà automàticament (OCR) perquè el document sigui cercable.
          </p>
          {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
        </div>
      </DriveSheet>

      {cropping && (
        <CropEditor
          page={cropping}
          onCancel={() => setCropping(null)}
          onApply={(crop) => {
            const id = cropping.id;
            setCropping(null);
            replacePage(id, (pg) => renderPage(pg.blob, { crop }));
          }}
        />
      )}
    </>
  );
}

// ─── Retall ──────────────────────────────────────────────────────────────────

type Rect = { x: number; y: number; w: number; h: number };
const MIN = 0.08;

/** Editor de retall simple: rectangle amb 4 cantonades arrossegables (punter/tàctil) */
function CropEditor({ page, onCancel, onApply }: { page: ScanPage; onCancel: () => void; onApply: (r: Rect) => void }) {
  const [rect, setRect] = useState<Rect>({ x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
  const boxRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // Mida del requadre = imatge encabida a l'àrea disponible (el retall és relatiu a la imatge)
  useEffect(() => {
    function fit() {
      const a = areaRef.current?.getBoundingClientRect();
      if (!a) return;
      const scale = Math.min(a.width / page.width, a.height / page.height);
      setSize({ w: Math.floor(page.width * scale), h: Math.floor(page.height * scale) });
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [page.width, page.height]);
  const drag = useRef<null | { corner: "tl" | "tr" | "bl" | "br" | "move"; startX: number; startY: number; start: Rect }>(null);

  function onPointerDown(corner: "tl" | "tr" | "bl" | "br" | "move", e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { corner, startX: e.clientX, startY: e.clientY, start: rect };
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    const box = boxRef.current?.getBoundingClientRect();
    if (!d || !box) return;
    const dx = (e.clientX - d.startX) / box.width;
    const dy = (e.clientY - d.startY) / box.height;
    const s = d.start;
    let { x, y, w, h } = s;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    if (d.corner === "move") {
      x = clamp(s.x + dx, 0, 1 - s.w);
      y = clamp(s.y + dy, 0, 1 - s.h);
    } else {
      if (d.corner === "tl" || d.corner === "bl") { x = clamp(s.x + dx, 0, s.x + s.w - MIN); w = s.x + s.w - x; }
      if (d.corner === "tr" || d.corner === "br") { w = clamp(s.w + dx, MIN, 1 - s.x); }
      if (d.corner === "tl" || d.corner === "tr") { y = clamp(s.y + dy, 0, s.y + s.h - MIN); h = s.y + s.h - y; }
      if (d.corner === "bl" || d.corner === "br") { h = clamp(s.h + dy, MIN, 1 - s.y); }
    }
    setRect({ x, y, w, h });
  }
  const end = () => { drag.current = null; };

  const handle = (corner: "tl" | "tr" | "bl" | "br") => {
    const pos = {
      tl: { left: `${rect.x * 100}%`, top: `${rect.y * 100}%` },
      tr: { left: `${(rect.x + rect.w) * 100}%`, top: `${rect.y * 100}%` },
      bl: { left: `${rect.x * 100}%`, top: `${(rect.y + rect.h) * 100}%` },
      br: { left: `${(rect.x + rect.w) * 100}%`, top: `${(rect.y + rect.h) * 100}%` },
    }[corner];
    return (
      <span
        key={corner}
        role="presentation"
        onPointerDown={(e) => onPointerDown(corner, e)}
        className="absolute w-[28px] h-[28px] -ml-[14px] -mt-[14px] rounded-full bg-white border-2 border-brand shadow touch-none"
        style={pos}
      />
    );
  };

  return (
    <div className="fixed inset-0 z-[400] bg-black/90 flex flex-col" role="dialog" aria-modal="true" aria-label="Retallar pàgina">
      <div className="flex items-center justify-between px-12 py-10 text-white">
        <button type="button" onClick={onCancel} className="flex items-center gap-6 min-h-[40px] px-8" aria-label="Cancel·lar el retall"><X size={18} /> Cancel·lar</button>
        <span className="text-[14px] font-semibold">Retallar</span>
        <button type="button" onClick={() => onApply(rect)} className="flex items-center gap-6 min-h-[40px] px-8 font-semibold"><Check size={18} /> Aplicar</button>
      </div>
      <div ref={areaRef} className="flex-1 m-16 flex items-center justify-center min-h-0">
        <div
          ref={boxRef}
          className="relative touch-none select-none"
          style={size ? { width: size.w, height: size.h } : { visibility: "hidden" }}
          onPointerMove={onPointerMove}
          onPointerUp={end}
          onPointerCancel={end}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={page.url} alt="" className="absolute inset-0 w-full h-full object-contain pointer-events-none" draggable={false} />
          <div
            onPointerDown={(e) => onPointerDown("move", e)}
            className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] cursor-move"
            style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
          />
          {(["tl", "tr", "bl", "br"] as const).map(handle)}
        </div>
      </div>
    </div>
  );
}
