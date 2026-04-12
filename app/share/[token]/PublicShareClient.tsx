"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Download, File, FileText, Image, Film, Music, Table, Folder,
  ChevronRight, CheckSquare, Square, FolderOpen, ArrowLeft, Package,
  Loader2, Eye,
} from "lucide-react";

interface Props {
  token: string;
  nodeId: string;
  nom: string;
  mimetype?: string | null;
  mida?: number | null;
  tipus: string;
}

interface BrowseNode {
  id: string;
  nom: string;
  tipus: string;
  mimetype?: string | null;
  mida?: string | null;
  updatedAt: string;
  thumbPath?: string | null;
  _count?: { fills: number };
}

interface BrowseResult {
  root: { id: string; nom: string };
  parentId: string;
  children: BrowseNode[];
}

interface BreadcrumbEntry {
  id: string;
  nom: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatSize(bytes: string | number | null | undefined): string {
  if (!bytes) return "";
  const n = typeof bytes === "string" ? parseInt(bytes, 10) : bytes;
  if (isNaN(n)) return "";
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ca-ES", {
    day: "numeric", month: "short", year: "numeric",
  });
}

function getMimeIcon(mimetype?: string | null): React.ElementType {
  if (!mimetype) return File;
  const m = mimetype.toLowerCase();
  if (m.startsWith("image/")) return Image;
  if (m.startsWith("video/")) return Film;
  if (m.startsWith("audio/")) return Music;
  if (m.startsWith("text/") || m.includes("json") || m.includes("xml")) return FileText;
  if (m.includes("spreadsheetml") || m.includes("excel") || m.includes("csv")) return Table;
  return File;
}

function canPreview(mimetype?: string | null): boolean {
  if (!mimetype) return false;
  const m = mimetype.toLowerCase();
  return m.startsWith("image/") || m === "application/pdf" || m.startsWith("video/") || m.startsWith("audio/");
}

// ─── File view (single file share) ──────────────────────────────────────────

function FileShareView({
  token, nodeId, nom, mimetype, mida,
}: {
  token: string; nodeId: string; nom: string; mimetype?: string | null; mida?: number | null;
}) {
  const Icon = getMimeIcon(mimetype);
  const downloadUrl = `/api/share/${token}/node/${nodeId}`;
  const previewUrl = `/api/share/${token}/node/${nodeId}?inline=1`;
  const showPreview = canPreview(mimetype);
  const mime = mimetype?.toLowerCase() ?? "";

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-16">
      <div className="w-full max-w-[560px] bg-white rounded-2xl shadow-xl overflow-hidden">
        {showPreview && (
          <div className="w-full bg-gray-900 flex items-center justify-center" style={{ minHeight: 280, maxHeight: 420 }}>
            {mime.startsWith("image/") ? (
              <img src={previewUrl} alt={nom} className="max-w-full max-h-[420px] object-contain" />
            ) : mime === "application/pdf" ? (
              <object data={previewUrl} type="application/pdf" className="w-full" style={{ height: 420, border: "none" }}>
                <div className="flex flex-col items-center justify-center h-full gap-12 text-white/60 p-24">
                  <p className="text-[13px]">El teu navegador no pot mostrar PDFs.</p>
                  <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="text-[13px] underline text-white/80">Obrir en nova pestanya</a>
                </div>
              </object>
            ) : mime.startsWith("video/") ? (
              <video src={previewUrl} controls preload="metadata" className="w-full max-h-[420px]" />
            ) : mime.startsWith("audio/") ? (
              <div className="flex flex-col items-center gap-16 p-32">
                <div className="w-[72px] h-[72px] rounded-full bg-white/10 flex items-center justify-center">
                  <Music size={28} className="text-white/60" />
                </div>
                <audio src={previewUrl} controls preload="metadata" className="w-[280px] max-w-full" />
              </div>
            ) : null}
          </div>
        )}
        <div className="px-28 py-24">
          <div className="flex items-start gap-14">
            <div className="w-[48px] h-[48px] rounded-xl bg-gray-100 flex items-center justify-center shrink-0">
              <Icon size={22} className="text-gray-500" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[18px] font-semibold text-gray-900 truncate">{nom}</h1>
              <div className="flex items-center gap-8 mt-4">
                {mimetype && <span className="text-[12px] text-gray-400">{mimetype.split("/")[1] ?? mimetype}</span>}
                {mida && <span className="text-[12px] text-gray-400">· {formatSize(mida)}</span>}
              </div>
            </div>
          </div>
          <a
            href={downloadUrl}
            className="mt-20 flex items-center justify-center gap-10 w-full py-12 bg-blue-600 text-white text-[14px] font-medium rounded-xl hover:bg-blue-700 transition-colors"
          >
            <Download size={16} />
            Descarregar {nom}
          </a>
          <p className="mt-16 text-center text-[11px] text-gray-400">
            Compartit via <span className="font-medium">Clio</span>
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Folder view ─────────────────────────────────────────────────────────────

function FolderShareView({ token, rootId, rootNom }: { token: string; rootId: string; rootNom: string }) {
  const [result, setResult] = useState<BrowseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbEntry[]>([{ id: rootId, nom: rootNom }]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  const [previewNode, setPreviewNode] = useState<BrowseNode | null>(null);

  const fetchFolder = useCallback(async (parentId: string) => {
    setLoading(true);
    setFetchError(null);
    setSelected(new Set());
    try {
      const res = await fetch(`/api/share/${token}/browse?parentId=${parentId}`);
      if (res.ok) {
        setResult(await res.json());
      } else {
        const body = await res.json().catch(() => ({}));
        setFetchError(body?.message ?? `Error ${res.status}`);
        setResult(null);
      }
    } catch {
      setFetchError("No s'ha pogut carregar el contingut de la carpeta.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchFolder(rootId); }, [fetchFolder, rootId]);

  function enterFolder(node: BrowseNode) {
    setBreadcrumb((prev) => [...prev, { id: node.id, nom: node.nom }]);
    fetchFolder(node.id);
  }

  function navigateBreadcrumb(entry: BreadcrumbEntry, idx: number) {
    setBreadcrumb((prev) => prev.slice(0, idx + 1));
    fetchFolder(entry.id);
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const files = result?.children.filter((c) => c.tipus === "FITXER") ?? [];
    if (selected.size === files.length && files.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(files.map((f) => f.id)));
    }
  }

  async function downloadSelected() {
    setDownloading(true);
    try {
      const nodeIds = selected.size > 0 ? Array.from(selected) : [];
      const res = await fetch(`/api/share/${token}/zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeIds }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${rootNom}.zip`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } finally {
      setDownloading(false);
    }
  }

  const files = result?.children.filter((c) => c.tipus === "FITXER") ?? [];
  const folders = result?.children.filter((c) => c.tipus === "CARPETA") ?? [];
  const allFilesSelected = files.length > 0 && selected.size === files.length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-20 py-14">
          <div className="flex items-center gap-12">
            <div className="w-[40px] h-[40px] rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              <FolderOpen size={20} className="text-blue-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide">Carpeta compartida · Clio</p>
              <h1 className="text-[18px] font-bold text-gray-900 truncate">{rootNom}</h1>
            </div>
            <button
              onClick={downloadSelected}
              disabled={downloading}
              className="flex items-center gap-8 px-16 py-10 bg-blue-600 text-white text-[13px] font-medium rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {downloading ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />}
              {selected.size > 0 ? `Descarregar ${selected.size} fitxer${selected.size !== 1 ? "s" : ""}` : "Descarregar tot"}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-20 py-20">
        {/* Breadcrumb */}
        <div className="flex items-center gap-6 mb-16 flex-wrap">
          {breadcrumb.map((entry, idx) => (
            <span key={entry.id} className="flex items-center gap-6">
              {idx > 0 && <ChevronRight size={13} className="text-gray-300" />}
              <button
                onClick={() => navigateBreadcrumb(entry, idx)}
                className={`text-[13px] transition-colors rounded-lg px-8 py-4 ${
                  idx === breadcrumb.length - 1
                    ? "text-gray-900 font-semibold bg-gray-100"
                    : "text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                }`}
              >
                {idx === 0 ? <span className="flex items-center gap-4"><Folder size={12} />{entry.nom}</span> : entry.nom}
              </button>
            </span>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-48">
            <Loader2 size={28} className="animate-spin text-gray-400" />
          </div>
        ) : fetchError ? (
          <div className="text-center py-48">
            <p className="text-[14px] text-red-500">{fetchError}</p>
          </div>
        ) : result?.children.length === 0 ? (
          <div className="text-center py-48">
            <Folder size={40} className="text-gray-200 mx-auto mb-12" />
            <p className="text-[14px] text-gray-400">Carpeta buida</p>
          </div>
        ) : (
          <>
            {/* Select all bar (only if files present) */}
            {files.length > 0 && (
              <div className="flex items-center justify-between mb-12 px-4">
                <button
                  onClick={toggleSelectAll}
                  className="flex items-center gap-8 text-[12px] text-gray-500 hover:text-gray-700 transition-colors"
                >
                  {allFilesSelected
                    ? <CheckSquare size={14} className="text-blue-500" />
                    : <Square size={14} />
                  }
                  {allFilesSelected ? "Deseleccionar tots" : `Seleccionar tots els fitxers (${files.length})`}
                </button>
                {selected.size > 0 && (
                  <span className="text-[12px] text-blue-600 font-medium">
                    {selected.size} seleccionat{selected.size !== 1 ? "s" : ""}
                  </span>
                )}
              </div>
            )}

            {/* Folders */}
            {folders.length > 0 && (
              <div className="mb-20">
                <p className="text-[11px] uppercase font-semibold text-gray-400 tracking-[0.8px] mb-8 px-4">Carpetes</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      onClick={() => enterFolder(folder)}
                      className="flex items-center gap-12 p-14 bg-white border border-gray-200 rounded-xl hover:border-blue-300 hover:bg-blue-50/40 transition-all text-left group"
                    >
                      <div className="w-[38px] h-[38px] rounded-lg bg-yellow-50 border border-yellow-100 flex items-center justify-center shrink-0">
                        <Folder size={18} className="text-yellow-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-gray-800 truncate">{folder.nom}</p>
                        {folder._count?.fills !== undefined && (
                          <p className="text-[11px] text-gray-400">{folder._count.fills} element{folder._count.fills !== 1 ? "s" : ""}</p>
                        )}
                      </div>
                      <ChevronRight size={14} className="text-gray-300 group-hover:text-blue-400 shrink-0 transition-colors" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Files */}
            {files.length > 0 && (
              <div>
                {folders.length > 0 && (
                  <p className="text-[11px] uppercase font-semibold text-gray-400 tracking-[0.8px] mb-8 px-4">Fitxers</p>
                )}
                <div className="space-y-2">
                  {files.map((file) => {
                    const Icon = getMimeIcon(file.mimetype);
                    const isSelected = selected.has(file.id);
                    const downloadUrl = `/api/share/${token}/node/${file.id}`;
                    const isPrevieable = canPreview(file.mimetype);

                    return (
                      <div
                        key={file.id}
                        className={`flex items-center gap-12 p-12 rounded-xl border transition-all ${
                          isSelected
                            ? "bg-blue-50 border-blue-200"
                            : "bg-white border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        {/* Checkbox */}
                        <button
                          onClick={() => toggleSelect(file.id)}
                          className="shrink-0 text-gray-400 hover:text-blue-500 transition-colors"
                        >
                          {isSelected
                            ? <CheckSquare size={16} className="text-blue-500" />
                            : <Square size={16} />
                          }
                        </button>

                        {/* Icon */}
                        <div className="w-[34px] h-[34px] rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                          <Icon size={16} className="text-gray-500" />
                        </div>

                        {/* Name + meta */}
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium text-gray-800 truncate">{file.nom}</p>
                          <div className="flex items-center gap-8 mt-1">
                            {file.mida && (
                              <span className="text-[11px] text-gray-400">{formatSize(file.mida)}</span>
                            )}
                            <span className="text-[11px] text-gray-400">{formatDate(file.updatedAt)}</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-4 shrink-0">
                          {isPrevieable && (
                            <button
                              onClick={() => setPreviewNode(file)}
                              className="p-8 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 transition-colors"
                              title="Previsualitzar"
                            >
                              <Eye size={14} />
                            </button>
                          )}
                          <a
                            href={downloadUrl}
                            className="p-8 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 transition-colors"
                            title="Descarregar"
                          >
                            <Download size={14} />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Back to parent button */}
      {breadcrumb.length > 1 && (
        <div className="max-w-4xl mx-auto px-20 pb-20">
          <button
            onClick={() => navigateBreadcrumb(breadcrumb[breadcrumb.length - 2], breadcrumb.length - 2)}
            className="flex items-center gap-8 text-[13px] text-gray-500 hover:text-gray-700 transition-colors"
          >
            <ArrowLeft size={14} />
            Tornar a {breadcrumb[breadcrumb.length - 2].nom}
          </button>
        </div>
      )}

      {/* File preview overlay */}
      {previewNode && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-16"
          onClick={() => setPreviewNode(null)}
        >
          <div className="relative max-w-4xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewNode(null)}
              className="absolute -top-12 right-0 text-white/60 hover:text-white text-[13px]"
            >
              Tancar ✕
            </button>
            {previewNode.mimetype?.startsWith("image/") && (
              <img
                src={`/api/share/${token}/node/${previewNode.id}?inline=1`}
                alt={previewNode.nom}
                className="max-w-full max-h-[85vh] object-contain rounded-xl mx-auto block"
              />
            )}
            {previewNode.mimetype === "application/pdf" && (
              <object
                data={`/api/share/${token}/node/${previewNode.id}?inline=1`}
                type="application/pdf"
                className="w-full rounded-xl"
                style={{ height: "85vh" }}
              />
            )}
            {previewNode.mimetype?.startsWith("video/") && (
              <video
                src={`/api/share/${token}/node/${previewNode.id}?inline=1`}
                controls
                className="w-full rounded-xl max-h-[85vh]"
              />
            )}
            {previewNode.mimetype?.startsWith("audio/") && (
              <div className="bg-white rounded-xl p-32 flex flex-col items-center gap-16">
                <p className="text-[15px] font-medium text-gray-800">{previewNode.nom}</p>
                <audio src={`/api/share/${token}/node/${previewNode.id}?inline=1`} controls className="w-full" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main export ─────────────────────────────────────────────────────────────

export function PublicShareClient({ token, nodeId, nom, mimetype, mida, tipus }: Props) {
  if (tipus === "CARPETA") {
    return <FolderShareView token={token} rootId={nodeId} rootNom={nom} />;
  }
  return (
    <FileShareView
      token={token}
      nodeId={nodeId}
      nom={nom}
      mimetype={mimetype}
      mida={mida}
    />
  );
}
