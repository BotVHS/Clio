"use client";

/**
 * Previsualització de fitxers del Drive (compartida pel visor intern, el panell
 * lateral i la pàgina pública de compartició).
 *
 * - Imatge: ajustar / zoom (botons, Ctrl+roda, doble clic) / rotació, estat de càrrega i error
 * - PDF: visor natiu del navegador (iframe) + fallback amb miniatura i "obrir en pestanya nova"
 * - Vídeo / àudio: controls natius sobre la URL amb Range (seek) + error de format no suportat
 * - Text / codi / markdown / CSV: contingut limitat pel servidor (1 MB) amb avís de truncat
 * - DOCX/ODT: iframe sandbox (sense scripts, estils aïllats de l'app)
 * - XLSX, PPTX, ZIP: taules / diapositives / llistat
 * - Qualsevol altre: fallback net amb botó de descàrrega
 */

import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from "react";
import {
  FileX, Download, ExternalLink, ZoomIn, ZoomOut, Maximize2, RotateCw, Copy, Check,
  WrapText, Archive, Folder, FileText, AlertTriangle, Presentation, Music,
} from "lucide-react";
import { getPreviewCategory, resolveMimeType, formatBytes, type PreviewCategory } from "@/lib/drive-file-types";
import { tokenize, languageFor, TOKEN_COLORS } from "./highlight";
import { parseCsv, colLabel } from "./csv";
import { MarkdownPreview } from "./MarkdownPreview";
import dynamic from "next/dynamic";
import type { WorkbookModel } from "@/lib/office/sheet/model";
import type { DeckModel } from "@/lib/office/slides/model";

// Previsualitzacions ofimàtiques riques (formats, fórmules, disseny de diapositives): càrrega diferida
const WorkbookPreview = dynamic(() => import("@/components/office/sheet/WorkbookPreview").then((m) => m.WorkbookPreview), { ssr: false, loading: () => <PreviewLoading /> });
const DeckPreview = dynamic(() => import("@/components/office/slides/DeckPreview").then((m) => m.DeckPreview), { ssr: false, loading: () => <PreviewLoading /> });

// ─── Tipus de la resposta JSON del servidor (vegeu lib/drive-preview-content.ts) ──

export type PreviewData =
  | { type: "text"; content: string; truncated?: boolean; size?: number; encoding?: string; category?: PreviewCategory }
  | { type: "html"; content: string; truncated?: boolean }
  | { type: "xlsx"; sheets: { name: string; rows: string[][]; totalRows?: number; totalCols?: number }[]; truncated?: boolean }
  | { type: "slides"; slides: { index: number; title: string; paragraphs: string[] }[]; truncated?: boolean }
  | { type: "workbook"; workbook: WorkbookModel; truncated?: boolean; warnings?: string[] }
  | { type: "presentation"; deck: DeckModel; truncated?: boolean; warnings?: string[] }
  | { type: "zip"; entries: { name: string; size: number; isDir: boolean; date: string | null }[]; truncated?: boolean; total?: number }
  | { type: "binary"; reason?: string; size?: number };

export interface PreviewLoadedInfo {
  /** Tipus efectiu mostrat ("image", "pdf", "text", "html", "binary", "error"…) */
  type: string;
  /** El contingut textual és complet (no truncat) → es pot editar */
  complete: boolean;
}

export interface FilePreviewProps {
  nom: string;
  mimetype?: string | null;
  size?: number | null;
  /** URL inline (imatge/PDF/vídeo/àudio) i també la que retorna JSON per a la resta */
  previewUrl: string;
  /** URL de descàrrega (attachment) */
  downloadUrl?: string;
  /** URL de miniatura (JPEG) — s'usa com a pòster/fallback de PDFs */
  thumbUrl?: string;
  onLoaded?: (info: PreviewLoadedInfo) => void;
  className?: string;
  /** Fons del contenidor: "dark" per al visor a pantalla completa (imatges sobre fons fosc) */
  tone?: "light" | "dark";
}

// ─── Component principal ─────────────────────────────────────────────────────

export function FilePreview({ nom, mimetype, size, previewUrl, downloadUrl, thumbUrl, onLoaded, className = "", tone = "light" }: FilePreviewProps) {
  const mime = resolveMimeType(mimetype, nom);
  const cat = getPreviewCategory(mime, nom);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const report = useCallback((info: PreviewLoadedInfo) => onLoadedRef.current?.(info), []);

  const content = (() => {
    switch (cat) {
      case "image":
        return <ImagePreview key={previewUrl} src={previewUrl} alt={nom} downloadUrl={downloadUrl} onLoaded={report} tone={tone} />;
      case "pdf":
        return <PdfPreview key={previewUrl} src={previewUrl} nom={nom} thumbUrl={thumbUrl} downloadUrl={downloadUrl} onLoaded={report} />;
      case "video":
      case "audio":
        return <MediaPreview key={previewUrl} kind={cat} src={previewUrl} nom={nom} mime={mime} downloadUrl={downloadUrl} onLoaded={report} />;
      default:
        return <DataPreview key={previewUrl} url={previewUrl} nom={nom} cat={cat} size={size} downloadUrl={downloadUrl} onLoaded={report} />;
    }
  })();

  return <div className={`relative h-full w-full min-h-0 ${className}`}>{content}</div>;
}

// ─── Estats comuns ───────────────────────────────────────────────────────────

export function PreviewLoading({ label = "Carregant...", tone = "light" }: { label?: string; tone?: "light" | "dark" }) {
  const bar = tone === "dark" ? "bg-white/10" : "bg-border";
  return (
    <div className="flex items-center justify-center h-full min-h-[240px] p-24" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-16 w-full max-w-[280px]">
        <div
          aria-hidden="true"
          className={`w-full rounded-small p-16 space-y-10 animate-pulse ${tone === "dark" ? "bg-white/5 border border-white/10" : "bg-surface border border-border shadow-card"}`}
        >
          <div className={`h-[10px] w-1/2 rounded-full ${bar}`} />
          <div className={`h-[8px] w-full rounded-full ${bar}`} />
          <div className={`h-[8px] w-11/12 rounded-full ${bar}`} />
          <div className={`h-[8px] w-4/5 rounded-full ${bar}`} />
          <div className={`h-[8px] w-2/3 rounded-full ${bar}`} />
        </div>
        <p className={`text-[12px] font-medium ${tone === "dark" ? "text-white/60" : "text-text-secondary"}`}>{label}</p>
      </div>
    </div>
  );
}

export function PreviewFallback({
  title = "No es pot previsualitzar aquest fitxer",
  detail,
  nom,
  size,
  downloadUrl,
  openUrl,
  icon,
}: {
  title?: string;
  detail?: string;
  nom?: string;
  size?: number | null;
  downloadUrl?: string;
  openUrl?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[240px] gap-14 p-24 text-center bg-background">
      <div className="w-[64px] h-[64px] rounded-full bg-surface border border-border shadow-card flex items-center justify-center">
        {icon ?? <FileX size={28} className="text-text-tertiary" />}
      </div>
      <div className="space-y-4 max-w-[420px]">
        <p className="text-[15px] font-semibold text-text-primary">{title}</p>
        {nom && (
          <p className="text-[12px] text-text-secondary break-all">
            {nom}{size ? ` · ${formatBytes(size)}` : ""}
          </p>
        )}
        {detail && <p className="text-[12px] text-text-secondary leading-relaxed">{detail}</p>}
      </div>
      {(downloadUrl || openUrl) && (
        <div className="flex flex-wrap items-center justify-center gap-8 mt-4">
          {downloadUrl && (
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-6 min-h-[40px] text-[13px] font-medium px-16 bg-brand text-white rounded-small shadow-sm hover:bg-brand-hover transition-colors"
            >
              <Download size={14} /> Descarregar
            </a>
          )}
          {openUrl && (
            <a
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-6 min-h-[40px] text-[13px] font-medium px-16 border border-border bg-surface text-text-primary rounded-small shadow-card hover:bg-background hover:border-text-tertiary transition-colors"
            >
              <ExternalLink size={14} /> Obrir en pestanya nova
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Banner({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-8 px-14 py-8 bg-amber-50 border-b border-amber-200 text-[12px] text-amber-800 shrink-0">
      <AlertTriangle size={13} className="shrink-0" />
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function errorMessage(status: number): string {
  if (status === 401) return "La sessió ha caducat. Torna a iniciar sessió.";
  if (status === 403) return "No tens permís per veure aquest fitxer.";
  if (status === 404) return "El fitxer no existeix o ja no està disponible.";
  if (status === 410) return "L'enllaç ha caducat.";
  if (status === 413) return "El fitxer és massa gran per previsualitzar-lo.";
  if (status === 429) return "Massa peticions. Torna-ho a provar d'aquí a un moment.";
  return `Error ${status} carregant el fitxer`;
}

// ─── Imatge ──────────────────────────────────────────────────────────────────

const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

function ImagePreview({ src, alt, downloadUrl, onLoaded, tone = "light" }: { src: string; alt: string; downloadUrl?: string; onLoaded: (i: PreviewLoadedInfo) => void; tone?: "light" | "dark" }) {
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [rotation, setRotation] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);

  const setZoomStep = useCallback((dir: 1 | -1) => {
    setZoom((z) => {
      const cur = z === "fit" ? fitScale() : z;
      const next = dir > 0 ? ZOOM_STEPS.find((s) => s > cur + 0.001) : [...ZOOM_STEPS].reverse().find((s) => s < cur - 0.001);
      return next ?? cur;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, rotation]);

  function fitScale(): number {
    const el = scrollRef.current;
    if (!el || !natural) return 1;
    const rotated = rotation % 180 !== 0;
    const w = rotated ? natural.h : natural.w;
    const h = rotated ? natural.w : natural.h;
    return Math.min(1, (el.clientWidth - 32) / w, (el.clientHeight - 32) / h);
  }

  // Ctrl/Cmd + roda = zoom (sense Ctrl, desplaçament normal)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoomStep(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoomStep]);

  // Tecles +/-/0 per al zoom
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "+" || e.key === "=") setZoomStep(1);
      else if (e.key === "-") setZoomStep(-1);
      else if (e.key === "0") setZoom("fit");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setZoomStep]);

  if (status === "error") {
    return (
      <PreviewFallback
        title="No s'ha pogut carregar la imatge"
        detail="El format pot no ser compatible amb el navegador."
        downloadUrl={downloadUrl}
      />
    );
  }

  const isFit = zoom === "fit";
  const scale = isFit ? 1 : zoom;
  const rotated = rotation % 180 !== 0;
  const pct = Math.round((isFit ? fitScale() : scale) * 100);

  return (
    <div className="relative h-full w-full">
      <div
        ref={scrollRef}
        className={`h-full w-full overflow-auto ${isFit ? "flex items-center justify-center" : ""} ${!isFit ? "cursor-grab active:cursor-grabbing" : ""}`}
        style={{
          background: tone === "dark"
            ? "repeating-conic-gradient(#141c28 0% 25%, #111823 0% 50%) 0 0 / 20px 20px"
            : "repeating-conic-gradient(#ececec 0% 25%, #fafafa 0% 50%) 0 0 / 20px 20px",
        }}
        onDoubleClick={() => setZoom((z) => (z === "fit" ? 1 : "fit"))}
        onPointerDown={(e) => {
          if (isFit || e.button !== 0 || !scrollRef.current) return;
          drag.current = { x: e.clientX, y: e.clientY, sl: scrollRef.current.scrollLeft, st: scrollRef.current.scrollTop };
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current || !scrollRef.current) return;
          scrollRef.current.scrollLeft = drag.current.sl - (e.clientX - drag.current.x);
          scrollRef.current.scrollTop = drag.current.st - (e.clientY - drag.current.y);
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {status === "loading" && (
          <div className="absolute inset-0 pointer-events-none">
            <PreviewLoading tone={tone} />
          </div>
        )}
        <div
          className={isFit ? "flex items-center justify-center w-full h-full p-16" : "p-16 inline-block"}
          style={!isFit && natural ? {
            width: (rotated ? natural.h : natural.w) * scale + 32,
            height: (rotated ? natural.w : natural.h) * scale + 32,
            display: "flex", alignItems: "center", justifyContent: "center",
          } : undefined}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            draggable={false}
            decoding="async"
            onLoad={(e) => {
              const img = e.currentTarget;
              setNatural({ w: img.naturalWidth, h: img.naturalHeight });
              setStatus("ok");
              onLoaded({ type: "image", complete: true });
            }}
            onError={() => { setStatus("error"); onLoaded({ type: "error", complete: false }); }}
            className={`select-none shadow-xl rounded-md transition-opacity ${status === "ok" ? "opacity-100" : "opacity-0"} ${isFit ? "max-w-full max-h-full object-contain" : ""}`}
            style={{
              transform: `rotate(${rotation}deg)`,
              ...(isFit && rotated ? { maxWidth: "min(100%, 100vh)", maxHeight: "min(100%, 100vw)" } : {}),
              ...(!isFit && natural ? { width: natural.w * scale, height: natural.h * scale, maxWidth: "none" } : {}),
            }}
          />
        </div>
      </div>

      {status === "ok" && (
        <div className="absolute bottom-12 left-1/2 -translate-x-1/2 flex items-center gap-2 px-6 py-4 rounded-card bg-[#0b1220]/85 border border-white/10 text-white shadow-lg backdrop-blur-md">
          <ToolBtn title="Allunyar (-)" onClick={() => setZoomStep(-1)}><ZoomOut size={15} /></ToolBtn>
          <span className="text-[11px] tabular-nums w-[42px] text-center select-none">{pct}%</span>
          <ToolBtn title="Apropar (+)" onClick={() => setZoomStep(1)}><ZoomIn size={15} /></ToolBtn>
          <div className="w-px h-16 bg-white/20 mx-2" />
          <ToolBtn title={isFit ? "Mida real (doble clic)" : "Ajustar a la finestra (0)"} onClick={() => setZoom((z) => (z === "fit" ? 1 : "fit"))}>
            {isFit ? <span className="text-[11px] font-semibold px-2">1:1</span> : <Maximize2 size={15} />}
          </ToolBtn>
          <ToolBtn title="Girar" onClick={() => setRotation((r) => (r + 90) % 360)}><RotateCw size={15} /></ToolBtn>
          {natural && (
            <span className="hidden sm:inline text-[10px] text-white/60 ml-4 mr-2 tabular-nums select-none">
              {natural.w}×{natural.h}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function ToolBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex items-center justify-center min-w-[36px] h-[36px] rounded-small hover:bg-white/15 transition-colors focus-visible:outline-white"
    >
      {children}
    </button>
  );
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

function PdfPreview({ src, nom, thumbUrl, downloadUrl, onLoaded }: {
  src: string; nom: string; thumbUrl?: string; downloadUrl?: string; onLoaded: (i: PreviewLoadedInfo) => void;
}) {
  const [loading, setLoading] = useState(true);
  // navigator.pdfViewerEnabled: false a la majoria de mòbils (iOS/Android) → mostrar miniatura + botó
  const [canEmbed, setCanEmbed] = useState<boolean | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & { pdfViewerEnabled?: boolean };
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    setCanEmbed(nav.pdfViewerEnabled !== undefined ? nav.pdfViewerEnabled && !mobile : !mobile);
  }, []);
  useEffect(() => { onLoaded({ type: "pdf", complete: true }); }, [onLoaded]);

  if (canEmbed === null) return <PreviewLoading />;

  if (!canEmbed) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-16 p-24 bg-gray-100">
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl} alt={nom} className="max-h-[50vh] max-w-full rounded-md shadow-xl bg-white" onError={(e) => { e.currentTarget.style.display = "none"; }} />
        ) : (
          <FileText size={48} className="text-text-tertiary" />
        )}
        <div className="flex flex-wrap items-center justify-center gap-8">
          <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-6 min-h-[40px] text-[13px] font-medium px-16 bg-brand text-white rounded-small shadow-sm hover:bg-brand-hover transition-colors">
            <ExternalLink size={14} /> Obrir el PDF
          </a>
          {downloadUrl && (
            <a href={downloadUrl} className="inline-flex items-center gap-6 min-h-[40px] text-[13px] font-medium px-16 border border-border bg-surface text-text-primary rounded-small shadow-card hover:bg-background transition-colors">
              <Download size={14} /> Descarregar
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-gray-100">
      {loading && <div className="absolute inset-0"><PreviewLoading label="Carregant PDF..." /></div>}
      <iframe
        src={`${src}#view=FitH`}
        title={nom}
        className="w-full h-full min-h-[400px] border-0 bg-white"
        onLoad={() => setLoading(false)}
      />
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        // A baix: a dalt a la dreta tapava els botons de descarregar/imprimir del visor PDF del navegador
        className="absolute bottom-12 right-24 hidden sm:inline-flex items-center gap-4 text-[11px] px-8 py-4 rounded-lg bg-white/90 border border-gray-200 text-gray-600 hover:text-gray-900 shadow-sm"
        title="Obrir en pestanya nova"
      >
        <ExternalLink size={12} /> Pestanya nova
      </a>
    </div>
  );
}

// ─── Vídeo / àudio ───────────────────────────────────────────────────────────

function MediaPreview({ kind, src, nom, downloadUrl, onLoaded }: {
  kind: "video" | "audio"; src: string; nom: string; mime: string; downloadUrl?: string; onLoaded: (i: PreviewLoadedInfo) => void;
}) {
  const [error, setError] = useState(false);
  const ref = useRef<HTMLMediaElement | null>(null);

  // Aturar la reproducció en desmuntar (evita àudio "fantasma" en navegar entre fitxers)
  useEffect(() => {
    const el = ref.current;
    return () => {
      if (!el) return;
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, []);


  if (error) {
    return (
      <PreviewFallback
        title={kind === "video" ? "El navegador no pot reproduir aquest vídeo" : "El navegador no pot reproduir aquest àudio"}
        detail="Formats com MKV, AVI, WMV o FLAC poden no ser compatibles. Descarrega el fitxer per obrir-lo amb una aplicació."
        nom={nom}
        downloadUrl={downloadUrl}
      />
    );
  }

  if (kind === "video") {
    return (
      <div className="flex items-center justify-center h-full w-full bg-black">
        <video
          ref={(el) => { ref.current = el; }}
          src={src}
          controls
          playsInline
          preload="metadata"
          className="max-w-full max-h-full w-full h-full object-contain outline-none"
          onLoadedMetadata={() => onLoaded({ type: "video", complete: true })}
          onError={() => { setError(true); onLoaded({ type: "error", complete: false }); }}
        />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full min-h-[220px] bg-gradient-to-br from-gray-50 to-gray-100">
      <div className="flex flex-col items-center gap-16 p-24 w-full max-w-[440px]">
        <div className="w-[80px] h-[80px] rounded-full bg-white shadow-lg flex items-center justify-center">
          <Music size={32} className="text-brand" />
        </div>
        <p className="text-[14px] font-medium text-gray-700 text-center break-all">{nom}</p>
        <audio
          ref={(el) => { ref.current = el; }}
          src={src}
          controls
          preload="metadata"
          className="w-full"
          onLoadedMetadata={() => onLoaded({ type: "audio", complete: true })}
          onError={() => { setError(true); onLoaded({ type: "error", complete: false }); }}
        />
      </div>
    </div>
  );
}

// ─── Dades JSON (text, documents, fulls de càlcul…) ──────────────────────────

function DataPreview({ url, nom, cat, size, downloadUrl, onLoaded }: {
  url: string; nom: string; cat: PreviewCategory; size?: number | null; downloadUrl?: string; onLoaded: (i: PreviewLoadedInfo) => void;
}) {
  const [data, setData] = useState<PreviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(null);
    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal, credentials: "same-origin" });
        if (!res.ok) {
          const msg = errorMessage(res.status);
          if (!controller.signal.aborted) { setError(msg); onLoaded({ type: "error", complete: false }); }
          return;
        }
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) {
          if (!controller.signal.aborted) { setData({ type: "binary" }); onLoaded({ type: "binary", complete: false }); }
          return;
        }
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (!json || typeof json.type !== "string") {
          setError("Resposta invàlida del servidor");
          onLoaded({ type: "error", complete: false });
          return;
        }
        setData(json as PreviewData);
        onLoaded({ type: json.type, complete: json.type !== "binary" && !json.truncated });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) { setError("Error de xarxa"); onLoaded({ type: "error", complete: false }); }
      }
    })();
    return () => controller.abort();
  }, [url, onLoaded]);

  if (error) return <PreviewFallback title={error} nom={nom} downloadUrl={downloadUrl} />;
  if (!data) return <PreviewLoading />;

  switch (data.type) {
    case "text": {
      const truncNote = data.truncated
        ? `Previsualització parcial: es mostra el primer ${formatBytes(data.content.length)} de ${formatBytes(data.size ?? size ?? 0)}. Descarrega el fitxer per veure'l sencer.`
        : null;
      const c = data.category ?? cat;
      if (c === "csv") return <CsvPreview content={data.content} nom={nom} truncNote={truncNote} />;
      if (c === "markdown") {
        return (
          <div className="flex flex-col h-full">
            {truncNote && <Banner>{truncNote}</Banner>}
            <div className="flex-1 min-h-0"><MarkdownPreview content={data.content} /></div>
          </div>
        );
      }
      return <CodePreview content={data.content} nom={nom} truncNote={truncNote} encoding={data.encoding} />;
    }
    case "html":
      return <DocumentFrame html={data.content} title={nom} />;
    case "xlsx":
      return <SheetPreview sheets={data.sheets} truncated={!!data.truncated} />;
    case "slides":
      return <SlidesPreview slides={data.slides} truncated={!!data.truncated} />;
    case "workbook":
      return <WorkbookPreview workbook={data.workbook} truncated={!!data.truncated} warnings={data.warnings} />;
    case "presentation":
      return <DeckPreview deck={data.deck} truncated={!!data.truncated} warnings={data.warnings} />;
    case "zip":
      return <ZipPreview entries={data.entries} truncated={!!data.truncated} total={data.total} />;
    case "binary":
    default:
      return (
        <PreviewFallback
          detail={"reason" in data ? data.reason : undefined}
          nom={nom}
          size={("size" in data ? data.size : undefined) ?? size}
          downloadUrl={downloadUrl}
        />
      );
  }
}

// ─── Codi / text ─────────────────────────────────────────────────────────────

function CodePreview({ content, nom, truncNote, encoding }: { content: string; nom: string; truncNote: string | null; encoding?: string }) {
  const lang = languageFor(nom);
  const [wrap, setWrap] = useState(!lang);
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => tokenize(content, lang), [content, lang]);
  const lineCount = useMemo(() => {
    let n = 1;
    for (let i = 0; i < content.length; i++) if (content.charCodeAt(i) === 10) n++;
    // El salt de línia final no obre una línia nova (el <pre> no la mostra): no es compta,
    // perquè el comptador i la columna de números coincideixin amb el text
    if (content.length > 0 && content.charCodeAt(content.length - 1) === 10) n--;
    return Math.max(1, n);
  }, [content]);
  const gutter = useMemo(
    () => (wrap ? "" : Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")),
    [lineCount, wrap]
  );
  const dark = !!lang;

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* sense permís de porta-retalls */ }
  }

  return (
    <div className={`flex flex-col h-full ${dark ? "bg-[#1e1e2e]" : "bg-white"}`}>
      {truncNote && <Banner>{truncNote}</Banner>}
      <div className={`flex items-center gap-8 px-12 py-6 text-[11px] shrink-0 border-b ${dark ? "border-white/10 text-white/50" : "border-gray-100 text-gray-400"}`}>
        <span className="font-mono uppercase">{lang ?? "text"}</span>
        <span>· {lineCount.toLocaleString("ca-ES")} {lineCount === 1 ? "línia" : "línies"}</span>
        {encoding && encoding !== "utf-8" && <span>· {encoding}</span>}
        <div className="flex-1" />
        <button type="button" onClick={() => setWrap((w) => !w)} title="Ajustar línies" aria-pressed={wrap}
          className={`flex items-center gap-4 px-6 py-2 rounded ${wrap ? (dark ? "bg-white/10 text-white/80" : "bg-gray-100 text-gray-700") : ""} hover:opacity-80`}>
          <WrapText size={12} /> <span className="hidden sm:inline">Ajustar</span>
        </button>
        <button type="button" onClick={copy} title="Copiar" className="flex items-center gap-4 px-6 py-2 rounded hover:opacity-80">
          {copied ? <Check size={12} /> : <Copy size={12} />} <span className="hidden sm:inline">{copied ? "Copiat" : "Copiar"}</span>
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="flex min-w-full w-max">
          {!wrap && (
            <pre aria-hidden className={`sticky left-0 shrink-0 select-none text-right px-10 py-14 text-[12px] leading-[1.6] font-mono ${dark ? "bg-[#1e1e2e] text-white/25" : "bg-gray-50 text-gray-300 border-r border-gray-100"}`}>
              {gutter}
            </pre>
          )}
          <pre
            className={`flex-1 px-16 py-14 text-[12.5px] leading-[1.6] font-mono ${wrap ? "whitespace-pre-wrap break-words w-full max-w-[100vw]" : "whitespace-pre"} ${dark ? "text-[#e5e7eb]" : "text-gray-700"}`}
            style={wrap ? { width: "100%" } : undefined}
          >
            <code>
              {tokens.map((tk, i) =>
                TOKEN_COLORS[tk.t]
                  ? <span key={i} style={{ color: TOKEN_COLORS[tk.t], fontStyle: tk.t === "comment" ? "italic" : undefined }}>{tk.v}</span>
                  : tk.v
              )}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

const CSV_MAX_RENDER_ROWS = 3000;

function CsvPreview({ content, nom, truncNote }: { content: string; nom: string; truncNote: string | null }) {
  const parsed = useMemo(() => parseCsv(content, { maxRows: CSV_MAX_RENDER_ROWS + 1, filename: nom }), [content, nom]);
  const [headerRow, setHeaderRow] = useState(true);
  const rows = parsed.rows;
  if (!rows.length) return <PreviewFallback title="Fitxer CSV buit" />;

  const maxCols = Math.min(rows.reduce((m, r) => Math.max(m, r.length), 0), 200);
  const header = headerRow ? rows[0] : null;
  const body = (headerRow ? rows.slice(1) : rows).slice(0, CSV_MAX_RENDER_ROWS);
  const moreRows = parsed.truncated || rows.length > CSV_MAX_RENDER_ROWS;
  const delimName = { ",": "coma", ";": "punt i coma", "\t": "tabulador", "|": "barra" }[parsed.delimiter];

  return (
    <div className="flex flex-col h-full bg-white">
      {truncNote && <Banner>{truncNote}</Banner>}
      {!truncNote && moreRows && <Banner>Es mostren les primeres {CSV_MAX_RENDER_ROWS.toLocaleString("ca-ES")} files. Descarrega el fitxer per veure&apos;l sencer.</Banner>}
      <div className="flex items-center gap-10 px-12 py-6 text-[11px] text-gray-400 border-b border-gray-100 shrink-0">
        <span>{body.length.toLocaleString("ca-ES")}{moreRows ? "+" : ""} files · {maxCols} columnes · separador: {delimName}</span>
        <div className="flex-1" />
        <label className="flex items-center gap-4 cursor-pointer select-none">
          <input type="checkbox" checked={headerRow} onChange={(e) => setHeaderRow(e.target.checked)} />
          Primera fila com a capçalera
        </label>
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="border-collapse text-[12px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 bg-gray-100 border border-gray-200 px-8 py-6 text-gray-400 font-medium min-w-[44px]">#</th>
              {Array.from({ length: maxCols }, (_, i) => (
                <th key={i} className="bg-gray-100 border border-gray-200 px-10 py-6 text-left font-semibold text-gray-700 whitespace-nowrap min-w-[90px] max-w-[320px] truncate">
                  {header ? (header[i] ?? "") || colLabel(i) : colLabel(i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, ri) => (
              <tr key={ri} className="hover:bg-blue-50/60">
                <td className="sticky left-0 bg-gray-50 border border-gray-200 px-8 py-4 text-center text-gray-400 text-[11px]">{ri + 1}</td>
                {Array.from({ length: maxCols }, (_, ci) => (
                  <td key={ci} title={row[ci] && row[ci].length > 40 ? row[ci] : undefined}
                    className={`border border-gray-200 px-10 py-4 text-gray-700 whitespace-nowrap max-w-[320px] truncate ${/^-?[\d.,]+%?$/.test(row[ci] ?? "") ? "text-right tabular-nums" : ""}`}>
                    {row[ci] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── XLSX ────────────────────────────────────────────────────────────────────

function SheetPreview({ sheets, truncated }: { sheets: { name: string; rows: string[][]; totalRows?: number; totalCols?: number }[]; truncated: boolean }) {
  const [active, setActive] = useState(0);
  const current = sheets[active];
  if (!current) return <PreviewFallback title="Full de càlcul buit" />;
  const maxCols = Math.max(1, current.rows.reduce((m, r) => Math.max(m, r.length), 0));
  const sheetTruncated = (current.totalRows ?? 0) > current.rows.length + 1 || (current.totalCols ?? 0) > maxCols;

  return (
    <div className="flex flex-col h-full bg-white">
      {(truncated && sheetTruncated) && (
        <Banner>
          Previsualització parcial: {current.rows.length.toLocaleString("ca-ES")} de {(current.totalRows ?? 0).toLocaleString("ca-ES")} files
          {current.totalCols && current.totalCols > maxCols ? ` i ${maxCols} de ${current.totalCols} columnes` : ""}. Descarrega o edita el fitxer per veure&apos;l sencer.
        </Banner>
      )}
      <div className="flex-1 min-h-0 overflow-auto">
        {current.rows.length === 0 ? (
          <p className="p-16 text-[13px] text-gray-400">Full buit</p>
        ) : (
          <table className="border-collapse text-[12px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="sticky left-0 z-20 bg-gray-100 border border-gray-200 px-8 py-6 min-w-[44px]" />
                {Array.from({ length: maxCols }, (_, i) => (
                  <th key={i} className="bg-gray-100 border border-gray-200 px-12 py-6 text-center font-semibold text-gray-500 min-w-[90px]">
                    {colLabel(i)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {current.rows.map((row, ri) => (
                <tr key={ri} className="hover:bg-blue-50/50">
                  <td className="sticky left-0 bg-gray-50 border border-gray-200 px-8 py-4 text-center text-gray-400 text-[11px]">{ri + 1}</td>
                  {Array.from({ length: maxCols }, (_, ci) => {
                    const v = row[ci] ?? "";
                    return (
                      <td key={ci} title={v.length > 40 ? v : undefined}
                        className={`border border-gray-200 px-10 py-4 text-gray-700 whitespace-nowrap max-w-[320px] truncate ${/^-?[\d.,]+%?$/.test(v) ? "text-right tabular-nums" : ""}`}>
                        {v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {sheets.length > 1 && (
        <div className="flex border-t border-gray-200 bg-gray-50 px-8 gap-2 shrink-0 overflow-x-auto" role="tablist">
          {sheets.map((s, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`px-14 py-6 text-[12px] font-medium whitespace-nowrap border-t-2 -mt-px transition-colors ${
                i === active ? "border-brand text-brand bg-white" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── PPTX ────────────────────────────────────────────────────────────────────

function SlidesPreview({ slides, truncated }: { slides: { index: number; title: string; paragraphs: string[] }[]; truncated: boolean }) {
  if (!slides.length) return <PreviewFallback title="Presentació sense diapositives" icon={<Presentation size={40} className="text-gray-300" />} />;
  return (
    <div className="flex flex-col h-full">
      <Banner>Vista de text de la presentació (sense imatges ni disseny). Descarrega-la per veure-la completa.{truncated ? " Només es mostren les primeres diapositives." : ""}</Banner>
      <div className="flex-1 min-h-0 overflow-auto bg-gray-100 p-12 sm:p-24">
        <div className="max-w-[760px] mx-auto space-y-16">
          {slides.map((s) => (
            <section key={s.index} className="bg-white rounded-lg shadow-md aspect-[16/9] p-16 sm:p-28 flex flex-col overflow-hidden relative">
              <span className="absolute top-8 right-12 text-[10px] text-gray-300 tabular-nums">{s.index}</span>
              {s.title && <h3 className="text-[16px] sm:text-[20px] font-bold text-gray-800 mb-10">{s.title}</h3>}
              <div className="flex-1 overflow-auto space-y-4">
                {s.paragraphs.map((p, i) => (
                  <p key={i} className="text-[12px] sm:text-[14px] text-gray-600 leading-relaxed">{p}</p>
                ))}
                {!s.title && !s.paragraphs.length && <p className="text-[12px] text-gray-300 italic">(Diapositiva sense text)</p>}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── ZIP ─────────────────────────────────────────────────────────────────────

function ZipPreview({ entries, truncated, total }: { entries: { name: string; size: number; isDir: boolean; date: string | null }[]; truncated: boolean; total?: number }) {
  const files = entries.filter((e) => !e.isDir);
  const totalSize = files.reduce((s, e) => s + (e.size || 0), 0);
  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-16 py-10 border-b bg-gray-50 flex items-center gap-8 shrink-0">
        <Archive size={14} className="text-gray-400" />
        <span className="text-[12px] text-gray-500">
          {(total ?? entries.length).toLocaleString("ca-ES")} elements · {formatBytes(totalSize)} descomprimit
          {truncated ? ` · es mostren els primers ${entries.length.toLocaleString("ca-ES")}` : ""}
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-gray-50 border-b">
            <tr>
              <th className="text-left px-16 py-8 text-gray-500 font-medium">Nom</th>
              <th className="text-right px-16 py-8 text-gray-500 font-medium w-[96px]">Mida</th>
              <th className="hidden sm:table-cell text-right px-16 py-8 text-gray-500 font-medium w-[120px]">Data</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e, i) => {
              const depth = e.name.replace(/\/$/, "").split("/").length - 1;
              const label = e.name.replace(/\/$/, "").split("/").pop();
              return (
                <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-16 py-6">
                    <div className="flex items-center gap-8 min-w-0" style={{ paddingLeft: Math.min(depth, 8) * 14 }}>
                      {e.isDir ? <Folder size={14} className="text-amber-400 shrink-0" /> : <FileText size={14} className="text-gray-400 shrink-0" />}
                      <span className="text-gray-700 truncate" title={e.name}>{label}</span>
                    </div>
                  </td>
                  <td className="px-16 py-6 text-right text-gray-400 whitespace-nowrap tabular-nums">{e.isDir ? "—" : formatBytes(e.size)}</td>
                  <td className="hidden sm:table-cell px-16 py-6 text-right text-gray-400 whitespace-nowrap">
                    {e.date ? new Date(e.date).toLocaleDateString("ca-ES") : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Document (DOCX / ODT) en iframe aïllat ─────────────────────────────────

const DOCUMENT_CSS = `
*{box-sizing:border-box}
html{background:#e8e8e8}
body{margin:0;padding:24px 12px;font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;font-size:11pt;line-height:1.6;color:#1a1a1a;-webkit-text-size-adjust:100%}
.page{background:#fff;max-width:850px;margin:0 auto;padding:72px 88px;box-shadow:0 2px 16px rgba(0,0,0,.15);border-radius:2px;min-height:calc(100vh - 48px);overflow-wrap:break-word}
@media (max-width:700px){body{padding:0}.page{padding:20px 18px;box-shadow:none;min-height:100vh}}
p{margin:0 0 .55em}
h1{font-size:20pt;font-weight:700;line-height:1.2;margin:1.2em 0 .45em;color:#111}
h2{font-size:15pt;font-weight:700;line-height:1.3;margin:1em 0 .35em}
h3{font-size:12pt;font-weight:700;margin:.8em 0 .3em}
h4,h5,h6{font-size:11pt;font-weight:700;margin:.6em 0 .25em}
table{border-collapse:collapse;margin:1em 0;font-size:10.5pt;max-width:100%;display:block;overflow-x:auto}
td,th{border:1px solid #c5c5c5;padding:5px 10px;vertical-align:top;text-align:left}
th{background:#f0f0f0;font-weight:600}
ul{list-style:disc;margin:.4em 0 .4em 1.5em;padding:0}
ol{list-style:decimal;margin:.4em 0 .4em 1.5em;padding:0}
li{margin:.15em 0}
a{color:#1d4ed8}
img{max-width:100%;height:auto}
blockquote{border-left:3px solid #d1d5db;padding-left:1em;margin:1em 0;color:#555;font-style:italic}
hr{border:none;border-top:1px solid #e5e7eb;margin:1.5em 0}
pre{background:#f5f5f5;padding:12px 16px;border-radius:4px;overflow-x:auto;font-family:'Courier New',monospace;font-size:9.5pt}
code{font-family:'Courier New',monospace;font-size:9.5pt;background:#f0f0f0;padding:1px 4px;border-radius:2px}
.title{font-size:24pt;font-weight:700;margin-bottom:.3em}
.subtitle{font-size:13pt;color:#555;margin-bottom:1.5em}
`;

/**
 * Neteja defensiva de l'HTML generat per mammoth/ODT (a més, l'iframe no permet scripts).
 */
export function sanitizeDocumentHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<(iframe|object|embed|form|base|meta|link|style)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(iframe|object|embed|form|base|meta|link|style|script)(\s[^>]*)?\/?>/gi, "")
    .replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, "")
    .replace(/(href|action|formaction|xlink:href)\s*=\s*["']?\s*(javascript|vbscript|data):[^"'\s>]*["']?/gi, '$1="#"')
    .replace(/src\s*=\s*["']?\s*(javascript|vbscript):[^"'\s>]*["']?/gi, 'src="#"')
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/url\s*\(\s*["']?\s*(javascript|vbscript):[^)]*\)/gi, "url(#)");
}

export function DocumentFrame({ html, title }: { html: string; title: string }) {
  const srcDoc = useMemo(() => {
    const head =
      `<!doctype html><html><head><meta charset="utf-8">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<base target="_blank">`;
    // Previsualització amb fulls de pàgina (lib/office/docx/preview): porta el seu CSS
    // (mida i marges reals, estils del document) en un <style data-clio-doc> inicial.
    if (html.startsWith("<!--clio-doc-->")) {
      const m = /^<!--clio-doc--><style data-clio-doc>([\s\S]*?)<\/style>/.exec(html);
      const css = (m?.[1] ?? "")
        .replace(/<\/?\s*style/gi, "")
        .replace(/@import[^;]*;?/gi, "")
        .replace(/expression\s*\(/gi, "")
        .replace(/url\s*\(\s*(['"]?)\s*(?!data:)[^)]*\)/gi, "none");
      const body = html.slice(m ? m[0].length : "<!--clio-doc-->".length);
      return `${head}<style>${css}</style></head><body>${sanitizeDocumentHtml(body)}</body></html>`;
    }
    return (
      `${head}<style>${DOCUMENT_CSS}</style></head>` +
      `<body><div class="page">${sanitizeDocumentHtml(html) || "<p style=\"color:#999\">(Document buit)</p>"}</div></body></html>`
    );
  }, [html]);
  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      // Sense allow-scripts ni allow-same-origin: el contingut no pot executar codi
      // ni accedir a l'app; els enllaços s'obren en una pestanya nova.
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="w-full h-full border-0 bg-[#e8e8e8]"
    />
  );
}
