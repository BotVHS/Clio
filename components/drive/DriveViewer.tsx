"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { X, Download, Loader2, FileX, Pencil } from "lucide-react";
import { DriveEditorExcel } from "./DriveEditorExcel";
import { DriveEditorWord } from "./DriveEditorWord";
import { DriveEditorText } from "./DriveEditorText";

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
  | { type: "error"; message: string };

function getCategory(mime: string | null | undefined) {
  if (!mime) return "unknown";
  const m = mime.toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m === "application/pdf") return "pdf";
  if (m.includes("wordprocessingml") || m === "application/msword") return "docx";
  if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel") return "xlsx";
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

interface DriveViewerProps {
  node: ViewerNode;
  onClose: () => void;
  onSaved?: () => void;
}

export function DriveViewer({ node, onClose, onSaved }: DriveViewerProps) {
  const router = useRouter();
  const [data, setData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const cat = getCategory(node.mimetype);
  const isCsv = node.nom.toLowerCase().endsWith(".csv") || node.mimetype === "text/csv";
  const isEditable = ["docx", "xlsx"].includes(cat) || (cat === "text-or-unknown" && !isCsv);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setData(null);

    if (cat === "image" || cat === "pdf" || cat === "video" || cat === "audio") {
      setData({ type: cat });
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/drive/preview/${node.id}`);
      if (!res.ok) { setData({ type: "error", message: "Error carregant el fitxer" }); return; }
      const json = await res.json();
      setData(json as PreviewData);
    } catch {
      setData({ type: "error", message: "Error de xarxa" });
    } finally {
      setLoading(false);
    }
  }, [node.id, cat]);

  useEffect(() => { loadPreview(); }, [loadPreview]);

  function handleEdit() {
    onClose();
    router.push(`/arxius/${node.id}/editar`);
  }

  function handleSaved() {
    onSaved?.();
    onClose();
  }

  return (
    // Always light-mode — never dark
    <div className="fixed inset-0 z-[200] flex items-stretch justify-center bg-black/50 backdrop-blur-sm">
      <div className="relative flex flex-col bg-white w-full max-w-5xl m-4 md:m-8 rounded-2xl overflow-hidden shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between gap-12 px-20 py-14 border-b border-gray-100 bg-white shrink-0">
          <div className="flex items-center gap-10 min-w-0">
            <span className="text-[15px] font-semibold text-gray-800 truncate">{node.nom}</span>
            {node.mimetype && (
              <span className="text-[11px] text-gray-400 bg-gray-100 px-6 py-2 rounded-full shrink-0">
                {node.mimetype.split("/")[1] ?? node.mimetype}
              </span>
            )}
          </div>
          <div className="flex items-center gap-6 shrink-0">
            {isEditable && !loading && data?.type !== "error" && data?.type !== "binary" && (
              <button
                onClick={handleEdit}
                className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
              >
                <Pencil size={13} /> Editar
              </button>
            )}
            <a
              href={`/api/drive/download/${node.id}`}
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

        {/* Content — always light bg */}
        <div className="flex-1 overflow-hidden bg-gray-50">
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
                href={`/api/drive/download/${node.id}`}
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
                src={`/api/drive/preview/${node.id}`}
                alt={node.nom}
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-xl"
              />
            </div>
          ) : data?.type === "pdf" ? (
            <iframe
              src={`/api/drive/preview/${node.id}`}
              className="w-full h-full min-h-[500px] border-0"
              title={node.nom}
            />
          ) : data?.type === "video" ? (
            <div className="flex items-center justify-center h-full min-h-[300px] bg-black">
              <video
                src={`/api/drive/preview/${node.id}`}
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
                <p className="text-[14px] font-medium text-gray-700">{node.nom}</p>
                <audio
                  src={`/api/drive/preview/${node.id}`}
                  controls
                  preload="metadata"
                  className="w-[320px] max-w-full"
                />
              </div>
            </div>
          ) : data?.type === "html" ? (
            <div className="h-full overflow-auto bg-white">
              <div
                className="max-w-[750px] mx-auto px-32 py-28 text-[14px] leading-relaxed text-gray-800 prose prose-sm"
                dangerouslySetInnerHTML={{ __html: (data as { type: "html"; content: string }).content }}
              />
            </div>
          ) : data?.type === "xlsx" ? (
            <div className="h-full bg-white">
              <ExcelViewer sheets={(data as { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }).sheets} />
            </div>
          ) : data?.type === "text" ? (
            isCsv ? (
              <div className="h-full overflow-auto bg-white">
                <CsvTable content={(data as { type: "text"; content: string }).content} />
              </div>
            ) : (
              <div className="h-full overflow-auto bg-white">
                <pre className="px-24 py-20 text-[13px] font-mono text-gray-700 whitespace-pre-wrap leading-relaxed min-h-full">
                  {(data as { type: "text"; content: string }).content}
                </pre>
              </div>
            )
          ) : null}
        </div>
      </div>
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
