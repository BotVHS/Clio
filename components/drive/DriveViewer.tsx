"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { X, Download, Loader2, FileX, Pencil, ChevronLeft, ChevronRight, Archive, Folder, FileText, BrainCircuit } from "lucide-react";
import { DriveEditorExcel } from "./DriveEditorExcel";
import { DriveEditorWord } from "./DriveEditorWord";
import { DriveEditorText } from "./DriveEditorText";
import { DriveEditorCsv } from "./DriveEditorCsv";
import { DriveDocChat } from "./DriveDocChat";

export interface ViewerNode {
  id: string;
  nom: string;
  mimetype?: string | null;
}

type PreviewData =
  | { type: "image" | "pdf" | "video" | "audio" }
  | { type: "html"; content: string }
  | { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }
  | { type: "text"; content: string }
  | { type: "binary" }
  | { type: "error"; message: string }
  | { type: "zip"; entries: { name: string; size: number; isDir: boolean; date: string }[] };

const EXT_CATEGORY: Record<string, string> = {
  pdf: "pdf",
  mp4: "video", webm: "video", mov: "video", avi: "video", mkv: "video", m4v: "video",
  mp3: "audio", wav: "audio", ogg: "audio", flac: "audio", aac: "audio", m4a: "audio",
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", svg: "image",
  docx: "docx", doc: "docx", odt: "docx",
  xlsx: "xlsx", xls: "xlsx",
};

function getCategory(mime: string | null | undefined, filename?: string) {
  if (mime) {
    const m = mime.toLowerCase();
    if (m.startsWith("image/")) return "image";
    if (m.startsWith("video/")) return "video";
    if (m.startsWith("audio/")) return "audio";
    if (m === "application/pdf") return "pdf";
    if (m.includes("wordprocessingml") || m === "application/msword" ||
        m === "application/vnd.oasis.opendocument.text") return "docx";
    if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel") return "xlsx";
    if (m !== "application/octet-stream") return "text-or-unknown";
  }
  // Fallback: detect from extension when MIME is missing or generic
  if (filename) {
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    if (EXT_CATEGORY[ext]) return EXT_CATEGORY[ext];
  }
  return "text-or-unknown";
}

/** Parseja un string CSV a una matriu de files/columnes */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const cols: string[] = [];
    let cur = "";
    let inQuote = false;
    for (let i = 0; i < rawLine.length; i++) {
      const ch = rawLine[i];
      if (ch === '"') {
        if (inQuote && rawLine[i + 1] === '"') { cur += '"'; i++; }
        else inQuote = !inQuote;
      } else if (ch === "," && !inQuote) {
        cols.push(cur); cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    rows.push(cols);
  }
  return rows;
}

interface MobileInfoNode {
  id: string;
  nom: string;
  mimetype?: string | null;
  mida?: string | null;
  resumIA?: string | null;
  paraulesClauIA?: string[];
  tags?: string[];
  estelat?: boolean;
}

interface DriveViewerProps {
  node: ViewerNode;
  onClose: () => void;
  onSaved?: () => void;
  allNodes?: { id: string; nom: string; mimetype?: string | null }[];
  sidebarWidth?: number;
  /** When provided, renders a compact info section at the bottom of the viewer on mobile screens */
  mobileInfoNode?: MobileInfoNode;
}

export function DriveViewer({ node, onClose, onSaved, allNodes, sidebarWidth = 0, mobileInfoNode }: DriveViewerProps) {
  const router = useRouter();
  const [currentNode, setCurrentNode] = useState<ViewerNode>(node);
  const [data, setData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showChat, setShowChat] = useState(false);

  const cat = getCategory(currentNode.mimetype, currentNode.nom);
  const isCsv = currentNode.nom.toLowerCase().endsWith(".csv") || currentNode.mimetype === "text/csv";
  const isEditable = ["docx", "xlsx"].includes(cat) || isCsv || (cat === "text-or-unknown");

  // Compute prev/next from allNodes (files only, skip folders)
  const fileNodes = allNodes ? allNodes.filter((n) => {
    // Filter out nodes that look like folders — they won't have a useful mimetype for viewing
    // We check by excluding nodes that have no mimetype and are likely folders,
    // but since allNodes are already pre-filtered to files by the parent, just use them
    return true;
  }) : [];

  const currentIndex = fileNodes.findIndex((n) => n.id === currentNode.id);
  const prevNode = currentIndex > 0 ? fileNodes[currentIndex - 1] : null;
  const nextNode = currentIndex < fileNodes.length - 1 ? fileNodes[currentIndex + 1] : null;
  const showCounter = fileNodes.length > 0 && currentIndex >= 0;

  function switchNode(n: { id: string; nom: string; mimetype?: string | null }) {
    setCurrentNode(n);
  }

  // Close on Escape, navigate with arrow keys
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prevNode) switchNode(prevNode);
      if (e.key === "ArrowRight" && nextNode) switchNode(nextNode);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, prevNode, nextNode]);

  // FIX C3 — Usa un AbortController per cancel·lar la petició si el component es desmunta
  // o si canvia de node, evitant state updates sobre components desmuntats (memory leak + React warning)
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const loadPreview = async () => {
      setLoading(true);
      setData(null);

      if (cat === "image" || cat === "pdf" || cat === "video" || cat === "audio") {
        if (!signal.aborted) { setData({ type: cat }); setLoading(false); }
        return;
      }

      try {
        const res = await fetch(`/api/drive/preview/${currentNode.id}`, { signal });
        if (!res.ok) {
          if (!signal.aborted) setData({ type: "error", message: `Error ${res.status} carregant el fitxer` });
          return;
        }
        const json = await res.json();
        // Validació mínima de l'estructura per evitar crashes per cast incorrecte
        if (!signal.aborted) {
          setData(json && typeof json.type === "string" ? (json as PreviewData) : { type: "error", message: "Resposta invàlida del servidor" });
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return; // Cancel·lat intencionadament
        if (!signal.aborted) setData({ type: "error", message: "Error de xarxa" });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };

    loadPreview();
    return () => controller.abort(); // Cleanup: cancel·la la petició en desmuntar o canviar node
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNode.id, cat]);

  function handleEdit() {
    onClose();
    router.push(`/arxius/${currentNode.id}/editar`);
  }

  function handleSaved() {
    onSaved?.();
    onClose();
  }

  // Apply sidebar offset only on sm+ screens (≥640px)
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  return (
    // Always light-mode — never dark
    <div
      className="fixed inset-0 z-[200] flex items-stretch justify-center bg-black/60"
      style={{ right: isMobile ? 0 : sidebarWidth }}
    >
      <div className="relative flex flex-col bg-white w-full max-w-5xl m-2 sm:m-4 md:m-8 rounded-2xl overflow-hidden shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between gap-12 px-20 py-14 border-b border-gray-100 bg-white shrink-0">
          <div className="flex items-center gap-10 min-w-0">
            {/* Prev arrow */}
            {prevNode && (
              <button
                onClick={() => switchNode(prevNode)}
                className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all shrink-0"
                title={prevNode.nom}
              >
                <ChevronLeft size={18} />
              </button>
            )}
            {/* Next arrow */}
            {nextNode && (
              <button
                onClick={() => switchNode(nextNode)}
                className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all shrink-0"
                title={nextNode.nom}
              >
                <ChevronRight size={18} />
              </button>
            )}
            <span className="text-[15px] font-semibold text-gray-800 truncate">{currentNode.nom}</span>
            {currentNode.mimetype && (
              <span className="text-[11px] text-gray-400 bg-gray-100 px-6 py-2 rounded-full shrink-0">
                {currentNode.mimetype.split("/")[1] ?? currentNode.mimetype}
              </span>
            )}
            {showCounter && (
              <span className="text-[11px] text-gray-400 shrink-0">
                {currentIndex + 1} / {fileNodes.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-6 shrink-0">
            {/* Xat IA — available for text-based files: docx, pdf, plain text */}
            {(cat === "pdf" || cat === "docx" || cat === "text-or-unknown") &&
              !loading &&
              data?.type !== "binary" &&
              data?.type !== "error" && (
                <button
                  onClick={() => setShowChat(true)}
                  className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
                >
                  <BrainCircuit size={13} /> Xat IA
                </button>
              )}
            {isEditable && !loading && data?.type !== "error" && data?.type !== "binary" && (
              <button
                onClick={handleEdit}
                className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
              >
                <Pencil size={13} /> Editar
              </button>
            )}
            <a
              href={`/api/drive/download/${currentNode.id}`}
              className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
            >
              <Download size={13} /> Descarregar
            </a>
            <button
              onClick={onClose}
              className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content — on mobile constrain height to leave room for info panel below */}
        <div className={`overflow-hidden bg-gray-50 ${mobileInfoNode ? "h-[55vh] sm:h-auto sm:flex-1" : "flex-1"}`}>
          {loading ? (
            <div className="flex items-center justify-center h-full min-h-[300px]">
              <div className="flex flex-col items-center gap-12">
                <Loader2 size={28} className="text-gray-300 animate-spin" />
                <p className="text-[13px] text-gray-400">Carregant...</p>
              </div>
            </div>
          ) : data?.type === "error" ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-12">
              <FileX size={36} className="text-gray-300" />
              <p className="text-[14px] text-gray-500">{(data as { type: "error"; message: string }).message}</p>
            </div>
          ) : data?.type === "binary" ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] gap-12">
              <FileX size={36} className="text-gray-300" />
              <p className="text-[14px] text-gray-500">No es pot previsualitzar aquest tipus de fitxer</p>
              <a
                href={`/api/drive/download/${currentNode.id}`}
                className="text-[13px] px-20 py-10 bg-brand text-white rounded-xl hover:bg-brand-hover transition-colors"
              >
                Descarregar
              </a>
            </div>
          ) : data?.type === "image" ? (
            <div
              className="flex items-center justify-center h-full min-h-[300px] p-16"
              style={{ background: "repeating-conic-gradient(#e5e5e5 0% 25%, white 0% 50%) 0 0 / 20px 20px" }}
            >
              <img
                src={`/api/drive/preview/${currentNode.id}`}
                alt={currentNode.nom}
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-xl"
              />
            </div>
          ) : data?.type === "pdf" ? (
            <object
              data={`/api/drive/preview/${currentNode.id}`}
              type="application/pdf"
              className="w-full h-full min-h-[500px]"
            >
              <div className="flex flex-col items-center justify-center h-full min-h-[500px] gap-12 text-gray-400">
                <FileText size={40} className="text-gray-300" />
                <p className="text-[14px] text-gray-500">El navegador no pot mostrar aquest PDF.</p>
                <a
                  href={`/api/drive/preview/${currentNode.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] px-16 py-8 bg-brand text-white rounded-xl hover:bg-brand-hover transition-colors"
                >
                  Obrir en nova pestanya
                </a>
              </div>
            </object>
          ) : data?.type === "video" ? (
            <div className="flex items-center justify-center h-full min-h-[300px] bg-black">
              <video
                src={`/api/drive/preview/${currentNode.id}`}
                controls
                autoPlay={false}
                preload="metadata"
                className="max-w-full max-h-[75vh] w-full"
                style={{ outline: "none" }}
              />
            </div>
          ) : data?.type === "audio" ? (
            <div className="flex items-center justify-center h-full min-h-[200px] bg-gradient-to-br from-gray-50 to-gray-100">
              <div className="flex flex-col items-center gap-16 p-32">
                <div className="w-[80px] h-[80px] rounded-full bg-white shadow-lg flex items-center justify-center">
                  <svg viewBox="0 0 24 24" className="w-8 h-8 text-brand fill-current"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"/></svg>
                </div>
                <p className="text-[14px] font-medium text-gray-700">{currentNode.nom}</p>
                <audio
                  src={`/api/drive/preview/${currentNode.id}`}
                  controls
                  preload="metadata"
                  className="w-[320px] max-w-full"
                />
              </div>
            </div>
          ) : data?.type === "html" ? (
            <DocumentViewer html={(data as { type: "html"; content: string }).content} />
          ) : data?.type === "xlsx" ? (
            <div className="h-full bg-white">
              <ExcelViewer sheets={(data as { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }).sheets} />
            </div>
          ) : data?.type === "zip" ? (
            <div className="h-full bg-white">
              <ZipViewer entries={(data as { type: "zip"; entries: { name: string; size: number; isDir: boolean; date: string }[] }).entries} />
            </div>
          ) : data?.type === "text" ? (
            isCsv ? (
              <div className="h-full overflow-auto bg-white">
                <CsvTable content={(data as { type: "text"; content: string }).content} />
              </div>
            ) : (
              <div className="h-full overflow-auto">
                <SyntaxHighlighter
                  content={(data as { type: "text"; content: string }).content}
                  filename={currentNode.nom}
                />
              </div>
            )
          ) : null}
        </div>

        {/* ── Mobile info panel — only visible on small screens (sm+: hidden, side panel takes over) ── */}
        {mobileInfoNode && (
          <MobileInfoPanel node={mobileInfoNode} viewerNodeId={currentNode.id} />
        )}
      </div>
      {showChat && (
        <DriveDocChat
          nodeId={currentNode.id}
          nodeName={currentNode.nom}
          hasText={
            data?.type === "text" ||
            data?.type === "html" ||
            cat === "pdf" ||
            cat === "docx"
          }
          onClose={() => setShowChat(false)}
        />
      )}
    </div>
  );
}

// ─── Subcomponents ─────────────────────────────────────────────────────────────

function CsvTable({ content }: { content: string }) {
  const rows = parseCsv(content);
  if (!rows.length) return <p className="p-16 text-[13px] text-gray-400">Fitxer CSV buit</p>;

  const headers = rows[0];
  const data = rows.slice(1);
  const maxCols = Math.max(...rows.map((r) => r.length));
  const cols = Array.from({ length: maxCols }, (_, i) => headers[i] ?? `Col ${i + 1}`);

  return (
    <div className="overflow-auto h-full">
      <table className="border-collapse text-[12px] w-full">
        <thead className="sticky top-0 z-10">
          <tr>
            <th className="bg-gray-100 border border-gray-200 px-12 py-8 text-left font-semibold text-gray-500 w-[40px] text-center">
              #
            </th>
            {cols.map((h, i) => (
              <th
                key={i}
                className="bg-gray-100 border border-gray-200 px-12 py-8 text-left font-semibold text-gray-700 whitespace-nowrap min-w-[100px]"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, ri) => (
            <tr key={ri} className="hover:bg-blue-50 transition-colors">
              <td className="border border-gray-200 px-8 py-6 text-center text-gray-400 text-[11px] bg-gray-50">
                {ri + 1}
              </td>
              {cols.map((_, ci) => (
                <td
                  key={ci}
                  className="border border-gray-200 px-12 py-6 text-gray-700 whitespace-nowrap"
                >
                  {row[ci] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExcelViewer({ sheets }: { sheets: { name: string; rows: string[][] }[] }) {
  const [activeSheet, setActiveSheet] = useState(0);
  const current = sheets[activeSheet];
  if (!current) return null;

  const maxCols = Math.max(...current.rows.map((r) => r.length), 1);

  return (
    <div className="flex flex-col h-full">
      {/* Sheet tabs */}
      {sheets.length > 1 && (
        <div className="flex border-b border-gray-200 bg-gray-50 px-8 pt-8 gap-2 shrink-0">
          {sheets.map((s, i) => (
            <button
              key={i}
              onClick={() => setActiveSheet(i)}
              className={`px-14 py-6 text-[12px] font-medium rounded-t-lg border-b-2 transition-colors ${
                i === activeSheet
                  ? "border-brand text-brand bg-white"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse text-[12px] w-full">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="bg-gray-100 border border-gray-200 px-8 py-6 text-center text-gray-400 w-[40px]" />
              {Array.from({ length: maxCols }, (_, i) => (
                <th key={i} className="bg-gray-100 border border-gray-200 px-12 py-6 text-center font-semibold text-gray-500 min-w-[100px]">
                  {String.fromCharCode(65 + i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {current.rows.map((row, ri) => (
              <tr key={ri} className={ri === 0 ? "bg-blue-50/60" : "hover:bg-gray-50"}>
                <td className="border border-gray-200 px-8 py-5 text-center text-gray-400 text-[11px] bg-gray-50 sticky left-0">
                  {ri + 1}
                </td>
                {Array.from({ length: maxCols }, (_, ci) => (
                  <td key={ci} className={`border border-gray-200 px-12 py-5 text-gray-700 whitespace-nowrap ${ri === 0 ? "font-semibold" : ""}`}>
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

function ZipViewer({ entries }: { entries: { name: string; size: number; isDir: boolean; date: string }[] }) {
  function formatSize(bytes: number) {
    if (!bytes) return "—";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1048576).toFixed(1) + " MB";
  }
  return (
    <div className="h-full overflow-auto bg-white">
      <div className="px-16 py-12 border-b bg-gray-50 flex items-center gap-8">
        <Archive size={14} className="text-gray-400" />
        <span className="text-[12px] text-gray-500">{entries.length} elements</span>
      </div>
      <table className="w-full text-[12px]">
        <thead className="sticky top-0 bg-gray-50 border-b">
          <tr>
            <th className="text-left px-16 py-8 text-gray-500 font-medium">Nom</th>
            <th className="text-right px-16 py-8 text-gray-500 font-medium w-24">Mida</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={i} className="border-b hover:bg-gray-50">
              <td className="px-16 py-8 flex items-center gap-8">
                {e.isDir
                  ? <Folder size={14} className="text-amber-400 shrink-0" />
                  : <FileText size={14} className="text-gray-400 shrink-0" />
                }
                <span className="text-gray-700 truncate">{e.name}</span>
              </td>
              <td className="px-16 py-8 text-right text-gray-400 whitespace-nowrap">{formatSize(e.size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Syntax Highlighter ───────────────────────────────────────────────────────

const LANG_MAP: Record<string, string> = {
  js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript",
  py: "python", sql: "sql", json: "json", xml: "xml", html: "html",
  css: "css", sh: "bash", bash: "bash", yml: "yaml", yaml: "yaml",
  md: "markdown",
};

function SyntaxHighlighter({ content, filename }: { content: string; filename: string }) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const lang = LANG_MAP[ext];

  if (!lang) {
    return (
      <pre className="px-24 py-20 text-[13px] font-mono text-gray-700 whitespace-pre-wrap leading-relaxed">
        {content}
      </pre>
    );
  }

  const highlighted = highlightCode(content, lang);

  return (
    <div className="relative h-full overflow-auto bg-[#1e1e2e]">
      <div className="absolute top-8 right-12 text-[10px] text-white/30 font-mono uppercase">{lang}</div>
      <pre
        className="px-24 py-20 text-[13px] font-mono leading-relaxed min-h-full"
        dangerouslySetInnerHTML={{ __html: highlighted }}
      />
    </div>
  );
}

function highlightCode(code: string, lang: string): string {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  if (lang === "json") {
    return escape(code)
      .replace(/"([^"\\]|\\.)*"/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(/\b(true|false|null)\b/g, "<span style=\"color:#fb923c\">$1</span>")
      .replace(/\b(-?\d+\.?\d*)\b/g, "<span style=\"color:#60a5fa\">$1</span>");
  }

  if (lang === "sql") {
    const keywords = /\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|ON|AND|OR|NOT|IN|IS|NULL|CREATE|TABLE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|DROP|ALTER|ADD|INDEX|UNIQUE|PRIMARY|KEY|FOREIGN|REFERENCES|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|AS|DISTINCT|COUNT|SUM|AVG|MIN|MAX|CASE|WHEN|THEN|ELSE|END|WITH|RETURNING|IF|EXISTS|DEFAULT|CONSTRAINT)\b/gi;
    return escape(code)
      .replace(/--[^\n]*/g, (m) => `<span style="color:#6b7280;font-style:italic">${m}</span>`)
      .replace(/'[^']*'/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(keywords, (m) => `<span style="color:#c084fc;font-weight:600">${m}</span>`);
  }

  if (lang === "javascript" || lang === "typescript") {
    const keywords = /\b(const|let|var|function|return|if|else|for|while|class|extends|import|export|default|from|async|await|try|catch|finally|throw|new|this|typeof|instanceof|null|undefined|true|false|void|type|interface|enum|implements|declare|readonly|static|private|public|protected)\b/g;
    return escape(code)
      .replace(/\/\/[^\n]*/g, (m) => `<span style="color:#6b7280;font-style:italic">${m}</span>`)
      .replace(/`[^`]*`/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(/"[^"\\]*(?:\\.[^"\\]*)*"/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(/'[^'\\]*(?:\\.[^'\\]*)*'/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(keywords, (m) => `<span style="color:#c084fc">${m}</span>`);
  }

  if (lang === "python") {
    const keywords = /\b(def|class|import|from|return|if|elif|else|for|while|in|not|and|or|True|False|None|try|except|finally|raise|with|as|lambda|pass|break|continue|yield|async|await|global|nonlocal)\b/g;
    return escape(code)
      .replace(/#[^\n]*/g, (m) => `<span style="color:#6b7280;font-style:italic">${m}</span>`)
      .replace(/"[^"]*"|'[^']*'/g, (m) => `<span style="color:#a3e635">${m}</span>`)
      .replace(keywords, (m) => `<span style="color:#c084fc">${m}</span>`);
  }

  return `<span style="color:#e5e7eb">${escape(code)}</span>`;
}

// ─── Document Viewer (DOCX / ODT) ──────────────────────────────────────────────

const DOCUMENT_STYLES = `
<meta charset="UTF-8">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:11pt;line-height:1.65;color:#1a1a1a}
p{margin-top:0;margin-bottom:0.55em}
h1{font-size:20pt;font-weight:700;line-height:1.2;margin:1.2em 0 0.45em;color:#111;border-bottom:1px solid #e5e7eb;padding-bottom:0.3em}
h2{font-size:15pt;font-weight:700;line-height:1.3;margin:1em 0 0.35em;color:#1a1a1a}
h3{font-size:12pt;font-weight:700;line-height:1.4;margin:0.8em 0 0.3em}
h4,h5,h6{font-size:11pt;font-weight:700;margin:0.6em 0 0.25em}
strong,b{font-weight:700}
em,i{font-style:italic}
u{text-decoration:underline}
s{text-decoration:line-through}
table{border-collapse:collapse;width:100%;margin:1em 0;font-size:10.5pt}
td,th{border:1px solid #c5c5c5;padding:5px 10px;vertical-align:top;text-align:left}
th{background:#f0f0f0;font-weight:600}
tr:nth-child(even) td{background:#fafafa}
ul{list-style:disc;margin:0.4em 0 0.4em 1.5em}
ol{list-style:decimal;margin:0.4em 0 0.4em 1.5em}
li{margin:0.15em 0}
a{color:#1d4ed8;text-decoration:underline}
img{max-width:100%;height:auto;display:block;margin:0.75em 0;border-radius:3px}
blockquote{border-left:3px solid #d1d5db;padding-left:1em;margin:1em 0;color:#555;font-style:italic}
hr{border:none;border-top:1px solid #e5e7eb;margin:1.5em 0}
pre{background:#f5f5f5;padding:12px 16px;border-radius:4px;overflow-x:auto;font-family:'Courier New',monospace;font-size:9.5pt;margin:0.5em 0}
code{font-family:'Courier New',monospace;font-size:9.5pt;background:#f0f0f0;padding:1px 4px;border-radius:2px}
.title{font-size:24pt;font-weight:700;margin-bottom:0.3em}
.subtitle{font-size:13pt;color:#555;margin-bottom:1.5em}
.page-break{border-top:2px dashed #d1d5db;margin:2em 0}
</style>
`;

// ─── Mobile Info Panel ────────────────────────────────────────────────────────

function MobileInfoPanel({ node, viewerNodeId }: { node: MobileInfoNode; viewerNodeId: string }) {
  // Use the actual displayed node id so info stays in sync when navigating
  const id = viewerNodeId;

  function formatSize(bytes: string | null | undefined): string {
    if (!bytes) return "";
    const n = parseInt(bytes, 10);
    if (isNaN(n)) return "";
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
    return `${(n / 1073741824).toFixed(2)} GB`;
  }

  return (
    <div className="sm:hidden border-t border-gray-100 bg-white overflow-y-auto flex-shrink-0" style={{ maxHeight: "38vh" }}>
      <div className="px-16 py-12 space-y-10">
        {/* Type + size row */}
        <div className="flex items-center gap-8 flex-wrap">
          {node.mimetype && (
            <span className="text-[11px] bg-gray-100 text-gray-500 px-8 py-3 rounded-full">
              {node.mimetype.split("/")[1] ?? node.mimetype}
            </span>
          )}
          {node.mida && (
            <span className="text-[11px] text-gray-400">{formatSize(node.mida)}</span>
          )}
          {node.estelat && (
            <span className="text-[11px] text-yellow-500">★ Destacat</span>
          )}
        </div>

        {/* AI summary */}
        {node.resumIA && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Resum IA</p>
            <p className="text-[12px] text-gray-600 leading-relaxed">{node.resumIA}</p>
          </div>
        )}

        {/* Keywords */}
        {node.paraulesClauIA && node.paraulesClauIA.length > 0 && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Paraules clau</p>
            <div className="flex flex-wrap gap-4">
              {node.paraulesClauIA.map((k) => (
                <span key={k} className="text-[10px] bg-gray-100 text-gray-500 px-6 py-2 rounded-full">{k}</span>
              ))}
            </div>
          </div>
        )}

        {/* Tags */}
        {node.tags && node.tags.length > 0 && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Etiquetes</p>
            <div className="flex flex-wrap gap-4">
              {node.tags.map((t) => (
                <span key={t} className="text-[10px] bg-blue-50 border border-blue-200 text-blue-600 px-6 py-2 rounded-full">{t}</span>
              ))}
            </div>
          </div>
        )}

        {/* Download button */}
        <a
          href={`/api/drive/download/${id}`}
          className="inline-flex items-center gap-6 text-[12px] px-14 py-8 bg-gray-900 text-white rounded-xl hover:bg-gray-700 transition-colors"
        >
          <Download size={13} /> Descarregar
        </a>
      </div>
    </div>
  );
}

/**
 * Elimina elements i atributs perillosos del HTML generat per mammoth/ODT.
 * Evita XSS sense dependències externes (DOMPurify no necessari per a contingut de servidor).
 */
function sanitizeDocumentHtml(raw: string): string {
  return raw
    // Elimina etiquetes <script> i el seu contingut
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    // Elimina etiquetes <iframe>, <object>, <embed>, <form>
    .replace(/<(iframe|object|embed|form|base|meta|link)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|form|base|meta|link)(\s[^>]*)?\/?>/gi, "")
    // Elimina event handlers inline (onclick, onload, onerror, etc.)
    .replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, "")
    // Elimina protocols perillosos a href/action; permet data: a src (imatges base64 de mammoth)
    .replace(/(href|action)\s*=\s*["'](javascript|vbscript|data):[^"']*/gi, '$1="#"')
    .replace(/src\s*=\s*["'](javascript|vbscript):[^"']*/gi, 'src="#"')
    // Elimina style amb expression() o url() amb javascript
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/url\s*\(\s*["']?\s*(javascript|vbscript|data):[^)"]*/gi, "url(#");
}

function DocumentViewer({ html }: { html: string }) {
  const safeHtml = sanitizeDocumentHtml(html);
  return (
    <div className="h-full overflow-auto" style={{ background: "#e8e8e8" }}>
      <div
        style={{
          background: "white",
          maxWidth: 850,
          margin: "28px auto",
          padding: "80px 96px",
          boxShadow: "0 2px 16px rgba(0,0,0,0.15)",
          minHeight: "calc(100% - 56px)",
          borderRadius: 2,
        }}
        dangerouslySetInnerHTML={{ __html: DOCUMENT_STYLES + safeHtml }}
      />
    </div>
  );
}
