"use client";

import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import {
  Download, File, FileText, Image, Film, Music, Table, Folder,
  ChevronRight, Check, FolderOpen, ArrowLeft, Package,
  Loader2, Eye, X, ShieldCheck, Clock, AlertTriangle, RefreshCw, FolderX,
} from "lucide-react";
import { FilePreview } from "@/components/drive/preview/FilePreview";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { getPreviewCategory, canGenerateThumbnail, shortTypeLabel, formatBytes } from "@/lib/drive-file-types";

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
  hasThumb?: boolean;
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
  if (bytes === null || bytes === undefined || bytes === "") return "";
  return formatBytes(bytes);
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

function getMimeIcon(mimetype?: string | null): { Icon: React.ElementType; cls: string } {
  const m = (mimetype ?? "").toLowerCase();
  if (m.startsWith("image/")) return { Icon: Image, cls: "bg-purple-50 text-purple-600" };
  if (m.startsWith("video/")) return { Icon: Film, cls: "bg-pink-50 text-pink-600" };
  if (m.startsWith("audio/")) return { Icon: Music, cls: "bg-orange-50 text-orange-600" };
  if (m === "application/pdf") return { Icon: FileText, cls: "bg-red-50 text-red-600" };
  if (m.includes("spreadsheetml") || m.includes("excel") || m.includes("csv")) return { Icon: Table, cls: "bg-green-50 text-green-700" };
  if (m.includes("word") || m.startsWith("text/") || m.includes("json") || m.includes("xml")) return { Icon: FileText, cls: "bg-blue-50 text-blue-600" };
  return { Icon: File, cls: "bg-background text-text-secondary" };
}

function canPreview(mimetype?: string | null): boolean {
  if (!mimetype) return false;
  const m = mimetype.toLowerCase();
  return m.startsWith("image/") || m === "application/pdf" || m.startsWith("video/") || m.startsWith("audio/");
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null) as { error?: unknown; message?: unknown } | null;
  // L'API retorna { error, code } (lib/api-utils → errorResponse)
  if (body && typeof body.error === "string" && body.error) return body.error;
  if (body && typeof body.message === "string" && body.message) return body.message;
  if (res.status === 410) return "Aquest enllaç ha caducat.";
  if (res.status === 429) return "Massa peticions. Torna-ho a provar d'aquí a una estona.";
  return fallback;
}

// ─── Marc comú (marca) ───────────────────────────────────────────────────────

function BrandBar({ right }: { right?: ReactNode }) {
  return (
    <header className="bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-20">
      <div className="max-w-5xl mx-auto px-16 sm:px-24 h-[56px] flex items-center gap-12">
        <div className="flex items-center gap-10 min-w-0">
          <span className="w-[30px] h-[30px] rounded-small bg-brand text-white flex items-center justify-center text-[15px] font-bold tracking-tight shrink-0" aria-hidden="true">
            C
          </span>
          <span className="text-[17px] font-bold tracking-tight text-text-primary">Clio</span>
          <span className="hidden sm:inline-block w-px h-[18px] bg-border" aria-hidden="true" />
          <span className="hidden sm:inline text-[12px] font-medium text-text-secondary">Fitxers compartits</span>
        </div>
        <div className="ml-auto flex items-center gap-8">{right}</div>
      </div>
    </header>
  );
}

function BrandFooter() {
  return (
    <footer className="max-w-5xl mx-auto px-16 sm:px-24 py-24 flex flex-col sm:flex-row items-center justify-center gap-6 text-[12px] text-text-tertiary">
      <span className="inline-flex items-center gap-6">
        <ShieldCheck size={13} className="text-text-tertiary" />
        Compartit de forma segura amb <span className="font-semibold text-text-secondary">Clio</span>
      </span>
      <span className="hidden sm:inline" aria-hidden="true">·</span>
      <span>No cal cap compte per veure ni descarregar</span>
    </footer>
  );
}

/** Pantalla d'enllaç caducat (usada pel component de servidor) */
export function ExpiredShare() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <BrandBar />
      <main className="flex-1 flex items-center justify-center p-16">
        <div className="w-full max-w-[440px] bg-surface border border-border rounded-card shadow-card-md">
          <EmptyState
            icon={<Clock size={24} />}
            title="Aquest enllaç ha caducat"
            description="L'enllaç de compartició ja no és vàlid perquè ha superat la data de caducitat. Demana a qui te l'ha enviat que en generi un de nou."
          />
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}

// ─── File view (single file share) ──────────────────────────────────────────

function FileShareView({
  token, nom, mimetype, mida,
}: {
  token: string; nodeId: string; nom: string; mimetype?: string | null; mida?: number | null;
}) {
  const { Icon, cls } = getMimeIcon(mimetype);
  // Rutes per token (validen PUBLIC + caducitat): streaming amb Range (seek de vídeo/àudio),
  // JSON per a text/DOCX/XLSX i miniatura per a PDFs en mòbil
  const downloadUrl = `/api/share/${token}/download`;
  const previewUrl = `/api/share/${token}/preview`;
  const thumbUrl = canGenerateThumbnail(mimetype, nom) ? `${previewUrl}?thumb=1&w=640` : undefined;
  const cat = getPreviewCategory(mimetype, nom);
  const tall = cat !== "audio" && cat !== "unknown" && cat !== "legacy-doc";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <BrandBar
        right={
          <a href={downloadUrl} className={`${btn.primary} hidden sm:inline-flex`}>
            <Download size={15} /> Descarregar
          </a>
        }
      />
      <main className="flex-1 w-full max-w-5xl mx-auto px-12 sm:px-24 py-16 sm:py-24">
        <div className="bg-surface border border-border rounded-card shadow-card-md overflow-hidden flex flex-col">
          <div className="flex items-center gap-12 px-16 sm:px-20 py-14 border-b border-border">
            <div className={`w-[44px] h-[44px] rounded-card flex items-center justify-center shrink-0 ${cls}`}>
              <Icon size={21} />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[16px] sm:text-[18px] font-semibold text-text-primary truncate tracking-[-0.2px]" title={nom}>{nom}</h1>
              <p className="flex items-center gap-6 mt-2 text-[12px] text-text-secondary">
                <span className="font-semibold text-[10px] tracking-[0.5px] px-6 py-[1px] rounded-[4px] bg-background border border-border">{shortTypeLabel(mimetype, nom)}</span>
                {mida ? <span>{formatSize(mida)}</span> : null}
              </p>
            </div>
            <a href={downloadUrl} className={`${btn.primary} sm:hidden !px-0 w-[44px] !min-h-[44px]`} aria-label="Descarregar">
              <Download size={17} />
            </a>
          </div>
          <div className={`bg-background ${tall ? "h-[70vh] min-h-[360px]" : "min-h-[240px]"}`}>
            <FilePreview
              nom={nom}
              mimetype={mimetype}
              size={mida}
              previewUrl={previewUrl}
              downloadUrl={downloadUrl}
              thumbUrl={thumbUrl}
            />
          </div>
        </div>
      </main>
      <BrandFooter />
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
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [previewNode, setPreviewNode] = useState<BrowseNode | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchFolder = useCallback(async (parentId: string) => {
    // Cancel·la la petició anterior: una resposta lenta no ha de sobreescriure la carpeta actual
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setFetchError(null);
    setSelected(new Set());
    try {
      const res = await fetch(`/api/share/${token}/browse?parentId=${encodeURIComponent(parentId)}`, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      if (res.ok) {
        const data = await res.json();
        if (ctrl.signal.aborted) return;
        setResult({ ...data, children: Array.isArray(data?.children) ? data.children : [] });
      } else {
        const msg = await readApiError(res, `Error ${res.status}`);
        if (ctrl.signal.aborted) return;
        setFetchError(msg);
        setResult(null);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setFetchError("No s'ha pogut carregar el contingut de la carpeta.");
      setResult(null);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchFolder(rootId); }, [fetchFolder, rootId]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const currentId = breadcrumb[breadcrumb.length - 1]?.id ?? rootId;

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
    if (downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const nodeIds = selected.size > 0 ? Array.from(selected) : [];
      const res = await fetch(`/api/share/${token}/zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeIds }),
      });
      if (!res.ok) {
        setDownloadError(await readApiError(res, "No s'ha pogut generar el fitxer ZIP."));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${rootNom}.zip`;
      a.click();
      // Revocar massa aviat pot cancel·lar la descàrrega en alguns navegadors (Firefox/Safari)
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setDownloadError("Error de connexió en descarregar el ZIP. Torna-ho a provar.");
    } finally {
      setDownloading(false);
    }
  }

  const files = result?.children.filter((c) => c.tipus === "FITXER") ?? [];
  const folders = result?.children.filter((c) => c.tipus === "CARPETA") ?? [];
  const allFilesSelected = files.length > 0 && selected.size === files.length;
  const someSelected = selected.size > 0 && !allFilesSelected;

  const downloadLabel = selected.size > 0
    ? `Descarregar ${selected.size} fitxer${selected.size !== 1 ? "s" : ""}`
    : "Descarregar tot";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <BrandBar />

      <main className="flex-1 w-full max-w-5xl mx-auto px-16 sm:px-24 py-20 sm:py-28 pb-[120px] sm:pb-28">
        {/* Capçalera de la carpeta */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-16 mb-20">
          <div className="flex items-center gap-14 min-w-0 flex-1">
            <div className="w-[52px] h-[52px] rounded-card bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
              <FolderOpen size={26} className="text-amber-500" />
            </div>
            <div className="min-w-0">
              <p className="text-section-label uppercase text-text-tertiary">Carpeta compartida</p>
              <h1 className="text-[22px] sm:text-page-title font-bold text-text-primary truncate" title={rootNom}>{rootNom}</h1>
              {result && !loading && (
                <p className="text-[12px] text-text-secondary mt-2">
                  {folders.length > 0 && `${folders.length} carpet${folders.length !== 1 ? "es" : "a"}`}
                  {folders.length > 0 && files.length > 0 && " · "}
                  {files.length > 0 && `${files.length} fitxer${files.length !== 1 ? "s" : ""}`}
                  {folders.length === 0 && files.length === 0 && "Buida"}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={downloadSelected}
            disabled={downloading || (!!result && result.children.length === 0)}
            className={`${btn.primary} hidden sm:inline-flex !min-h-[40px] !px-16 shrink-0`}
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />}
            {downloading ? "Preparant ZIP…" : downloadLabel}
          </button>
        </div>

        {downloadError && (
          <div role="alert" className="flex items-start gap-8 mb-16 px-12 py-10 bg-red-50 border border-red-100 rounded-small text-[13px] text-red-800">
            <AlertTriangle size={15} className="shrink-0 mt-[1px]" />
            <span className="flex-1">{downloadError}</span>
            <button type="button" onClick={() => setDownloadError(null)} aria-label="Descartar" className="text-red-500 hover:text-red-700"><X size={14} /></button>
          </div>
        )}

        {/* Breadcrumb */}
        {breadcrumb.length > 1 && (
          <nav aria-label="Ruta" className="flex items-center gap-4 mb-16 overflow-x-auto hide-scrollbar">
            <button
              type="button"
              onClick={() => navigateBreadcrumb(breadcrumb[breadcrumb.length - 2], breadcrumb.length - 2)}
              className={btn.icon}
              aria-label="Carpeta superior"
              title="Carpeta superior"
            >
              <ArrowLeft size={16} />
            </button>
            <ol className="flex items-center gap-2 min-w-0">
              {breadcrumb.map((entry, idx) => {
                const last = idx === breadcrumb.length - 1;
                return (
                  <li key={`${entry.id}-${idx}`} className="flex items-center gap-2 shrink-0">
                    {idx > 0 && <ChevronRight size={13} className="text-text-tertiary" aria-hidden />}
                    <button
                      type="button"
                      onClick={() => !last && navigateBreadcrumb(entry, idx)}
                      aria-current={last ? "location" : undefined}
                      className={`inline-flex items-center gap-4 max-w-[200px] min-h-[32px] px-8 rounded-small text-[13px] transition-colors ${
                        last ? "text-text-primary font-semibold" : "text-text-secondary hover:text-brand hover:bg-brand-light"
                      }`}
                    >
                      {idx === 0 && <Folder size={13} className="shrink-0" />}
                      <span className="truncate">{entry.nom}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {loading ? (
          <div className="space-y-8" aria-busy="true" aria-label="Carregant">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-12 p-12 bg-surface border border-border rounded-card">
                <Skeleton className="w-[36px] h-[36px] shrink-0" />
                <div className="flex-1 space-y-6">
                  <Skeleton className="h-[12px] w-1/2" />
                  <Skeleton className="h-[10px] w-1/4" />
                </div>
                <Skeleton className="w-[36px] h-[36px] shrink-0" />
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="bg-surface border border-border rounded-card shadow-card">
            <EmptyState
              tone="error"
              icon={<AlertTriangle size={24} />}
              title="No s'ha pogut obrir la carpeta"
              description={fetchError}
              action={<button type="button" onClick={() => fetchFolder(currentId)} className={btn.secondary}><RefreshCw size={14} /> Tornar-ho a provar</button>}
            />
          </div>
        ) : result?.children.length === 0 ? (
          <div className="bg-surface border border-dashed border-border rounded-card">
            <EmptyState icon={<FolderX size={24} />} title="Carpeta buida" description="Aquesta carpeta encara no conté cap fitxer." />
          </div>
        ) : (
          <div className="space-y-24">
            {/* Folders */}
            {folders.length > 0 && (
              <section aria-labelledby="share-folders-title">
                <h2 id="share-folders-title" className="text-section-label uppercase text-text-tertiary mb-10">Carpetes</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => enterFolder(folder)}
                      className="flex items-center gap-12 p-12 min-h-[60px] bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-text-tertiary transition-all text-left group"
                    >
                      <div className="w-[36px] h-[36px] rounded-small bg-amber-50 flex items-center justify-center shrink-0">
                        <Folder size={18} className="text-amber-500" fill="currentColor" fillOpacity={0.2} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-text-primary truncate">{folder.nom}</p>
                        {folder._count?.fills !== undefined && (
                          <p className="text-[12px] text-text-secondary">{folder._count.fills} element{folder._count.fills !== 1 ? "s" : ""}</p>
                        )}
                      </div>
                      <ChevronRight size={16} className="text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] shrink-0 transition-all" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Files */}
            {files.length > 0 && (
              <section aria-labelledby="share-files-title">
                <div className="flex items-center justify-between gap-8 mb-10">
                  <h2 id="share-files-title" className="text-section-label uppercase text-text-tertiary">Fitxers</h2>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={allFilesSelected ? true : someSelected ? "mixed" : false}
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-8 min-h-[36px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors"
                  >
                    <CheckBox checked={allFilesSelected} mixed={someSelected} />
                    {allFilesSelected ? "Desseleccionar tots" : `Seleccionar tots (${files.length})`}
                  </button>
                </div>
                <ul className="bg-surface border border-border rounded-card shadow-card divide-y divide-border overflow-hidden">
                  {files.map((file) => {
                    const { Icon, cls } = getMimeIcon(file.mimetype);
                    const isSelected = selected.has(file.id);
                    const downloadUrl = `/api/share/${token}/node/${file.id}`;
                    const isPrevieable = canPreview(file.mimetype);

                    return (
                      <li
                        key={file.id}
                        className={`flex items-center gap-10 sm:gap-12 pl-6 pr-8 py-6 transition-colors ${isSelected ? "bg-brand-light/60" : "hover:bg-background"}`}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          aria-label={`Seleccionar ${file.nom}`}
                          onClick={() => toggleSelect(file.id)}
                          className="w-[40px] h-[40px] flex items-center justify-center rounded-small shrink-0"
                        >
                          <CheckBox checked={isSelected} />
                        </button>

                        <div className={`w-[36px] h-[36px] rounded-small flex items-center justify-center shrink-0 ${cls}`}>
                          <Icon size={17} />
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium text-text-primary truncate" title={file.nom}>{file.nom}</p>
                          <p className="text-[12px] text-text-secondary mt-1 truncate">
                            {[formatSize(file.mida), formatDate(file.updatedAt)].filter(Boolean).join(" · ")}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isPrevieable && (
                            <button
                              type="button"
                              onClick={() => setPreviewNode(file)}
                              className={btn.icon}
                              title="Previsualitzar"
                              aria-label={`Previsualitzar ${file.nom}`}
                            >
                              <Eye size={16} />
                            </button>
                          )}
                          <a href={downloadUrl} className={btn.icon} title="Descarregar" aria-label={`Descarregar ${file.nom}`}>
                            <Download size={16} />
                          </a>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>

      <BrandFooter />

      {/* Barra inferior de descàrrega (mòbil) */}
      {result && result.children.length > 0 && !loading && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur-md border-t border-border px-16 pt-12 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={downloadSelected} disabled={downloading} className={`${btn.primary} w-full !min-h-[44px]`}>
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />}
            {downloading ? "Preparant ZIP…" : downloadLabel}
          </button>
        </div>
      )}

      {previewNode && (
        <MediaPreviewDialog token={token} node={previewNode} onClose={() => setPreviewNode(null)} />
      )}
    </div>
  );
}

function CheckBox({ checked, mixed = false }: { checked: boolean; mixed?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors ${
        checked || mixed ? "bg-brand border-brand text-white" : "bg-surface border-[#CBD5E1]"
      }`}
    >
      {checked ? <Check size={12} strokeWidth={3} /> : mixed ? <span className="w-[8px] h-[2px] bg-white rounded-full" /> : null}
    </span>
  );
}

// ─── Previsualització (carpetes) ─────────────────────────────────────────────

function MediaPreviewDialog({ token, node, onClose }: { token: string; node: BrowseNode; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const src = `/api/share/${token}/node/${node.id}?inline=1`;
  const m = node.mimetype?.toLowerCase() ?? "";

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070b12]/90 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Previsualització: ${node.nom}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex items-center gap-8 px-12 sm:px-20 h-[56px] shrink-0 text-white bg-gradient-to-b from-black/50 to-transparent">
        <p className="flex-1 min-w-0 text-[14px] font-semibold truncate" title={node.nom}>{node.nom}</p>
        <a
          href={`/api/share/${token}/node/${node.id}`}
          className="inline-flex items-center gap-6 h-[40px] px-12 rounded-small text-[13px] font-medium text-white/80 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-white"
        >
          <Download size={16} /> <span className="hidden sm:inline">Descarregar</span>
        </a>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Tancar"
          title="Tancar (Esc)"
          className="inline-flex items-center justify-center w-[40px] h-[40px] rounded-small text-white/80 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-white"
        >
          <X size={18} />
        </button>
      </div>
      <div
        className="flex-1 min-h-0 flex items-center justify-center p-12 sm:p-24"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        {m.startsWith("image/") && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={node.nom} className="max-w-full max-h-full object-contain rounded-small shadow-2xl" />
        )}
        {m === "application/pdf" && (
          <object data={src} type="application/pdf" className="w-full h-full max-w-5xl rounded-small bg-white shadow-2xl">
            <div className="h-full flex items-center justify-center bg-surface">
              <a href={src} target="_blank" rel="noopener noreferrer" className={btn.primary}>Obrir el PDF</a>
            </div>
          </object>
        )}
        {m.startsWith("video/") && (
          <video src={src} controls playsInline preload="metadata" className="max-w-full max-h-full rounded-small bg-black shadow-2xl" />
        )}
        {m.startsWith("audio/") && (
          <div className="bg-surface rounded-card p-24 sm:p-32 flex flex-col items-center gap-16 w-full max-w-[440px] shadow-2xl">
            <span className="w-[64px] h-[64px] rounded-full bg-brand-light text-brand flex items-center justify-center">
              <Music size={28} />
            </span>
            <p className="text-[14px] font-semibold text-text-primary text-center break-all">{node.nom}</p>
            <audio src={src} controls className="w-full" />
          </div>
        )}
      </div>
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
