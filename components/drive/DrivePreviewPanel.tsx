"use client";

import { useState, useEffect } from "react";
import { X, Download, RefreshCw, Star, BrainCircuit, Tag, Eye, Folder, Play, ExternalLink, Loader2 } from "lucide-react";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";
import { DocumentFrame } from "./preview/FilePreview";
import { getPreviewCategory, isInlineMediaCategory, canGenerateThumbnail, formatBytes } from "@/lib/drive-file-types";

interface Comment {
  id: string;
  text: string;
  resumIA?: string | null;
  createdAt: string;
  user: { id: string; name: string | null };
}

interface Version {
  id: string;
  versio: number;
  mida: string;
  creatPer: string;
  createdAt: string;
}

interface AccessLog {
  id: string;
  action: string;
  userEmail: string | null;
  ipAddress: string | null;
  createdAt: string;
}

interface DrivePreviewPanelProps {
  node: DriveNode & { resumIA?: string | null; paraulesClauIA?: string[]; processatIA?: string; tags?: string[] };
  onClose: () => void;
  onToggleStar?: () => void;
  onReprocessIA?: () => void;
  onTagsChange?: (tags: string[]) => void;
  onOpenViewer?: () => void;
  /** Hide this panel on small screens (< sm) when the viewer modal is open — info is shown inside the viewer on mobile */
  hideOnMobileWhenViewerOpen?: boolean;
}

/** Previsualització de la versió d'un fitxer dins el panell */
type VersionPreview =
  | { id: string; versio: number; kind: "text"; content: string; truncated: boolean }
  | { id: string; versio: number; kind: "html"; content: string }
  | { id: string; versio: number; kind: "message"; content: string };

const formatSize = (bytes: string | null | undefined) => formatBytes(bytes);

/**
 * Miniatura del fitxer al capçal del panell. Usa /api/drive/thumb (JPEG petit i
 * cachejat) en lloc de carregar la imatge original o el PDF sencer en un iframe.
 */
function PanelThumbnail({ node, onOpen }: { node: { id: string; nom: string; mimetype?: string | null }; onOpen?: () => void }) {
  const cat = getPreviewCategory(node.mimetype, node.nom);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => { setState("loading"); }, [node.id]);

  const hasThumb = canGenerateThumbnail(node.mimetype, node.nom);
  if (!hasThumb && cat !== "video" && cat !== "image") return null;
  if (state === "error" && cat !== "video") return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!onOpen}
      className="group relative border-b border-border bg-background flex items-center justify-center w-full overflow-hidden"
      style={{ height: 180 }}
      title={onOpen ? "Obrir vista prèvia" : undefined}
    >
      {cat === "video" ? (
        <>
          <video
            src={`/api/drive/preview/${node.id}#t=0.5`}
            preload="metadata"
            muted
            playsInline
            className="max-h-full max-w-full object-contain pointer-events-none"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-[44px] h-[44px] rounded-full bg-black/55 text-white flex items-center justify-center">
              <Play size={18} className="ml-2" />
            </span>
          </span>
        </>
      ) : (
        <>
          {state === "loading" && <Loader2 size={18} className="absolute text-text-tertiary animate-spin" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={node.id}
            src={hasThumb ? `/api/drive/thumb/${node.id}?w=640` : `/api/drive/preview/${node.id}`}
            alt={node.nom}
            loading="lazy"
            decoding="async"
            onLoad={() => setState("ok")}
            onError={() => setState("error")}
            className={`max-h-full max-w-full object-contain transition-opacity ${state === "ok" ? "opacity-100" : "opacity-0"} ${cat === "pdf" ? "shadow-md bg-white" : ""}`}
          />
        </>
      )}
      {onOpen && (
        <span className="absolute bottom-6 right-6 opacity-0 group-hover:opacity-100 transition-opacity text-[10px] px-6 py-2 rounded bg-black/60 text-white">
          Obrir
        </span>
      )}
    </button>
  );
}

function formatAccessTimestamp(dateStr: string): string {
  const d = new Date(dateStr);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function AccessActionLabel({ action }: { action: string }) {
  if (action === "DRIVE_DOWNLOAD") {
    return (
      <span className="flex items-center gap-4 text-[10px] text-blue-600 bg-blue-50 px-6 py-1 rounded-pill">
        <span>↓</span> Download
      </span>
    );
  }
  if (action === "DRIVE_PREVIEW") {
    return (
      <span className="flex items-center gap-4 text-[10px] text-purple-600 bg-purple-50 px-6 py-1 rounded-pill">
        <Eye size={9} /> Previsualitzat
      </span>
    );
  }
  if (action === "DRIVE_VIEW" || action === "DRIVE_NODE_VIEW") {
    return (
      <span className="flex items-center gap-4 text-[10px] text-gray-600 bg-gray-100 px-6 py-1 rounded-pill">
        Obert
      </span>
    );
  }
  return (
    <span className="text-[10px] text-text-tertiary bg-background px-6 py-1 rounded-pill">
      {action}
    </span>
  );
}

export function DrivePreviewPanel({ node, onClose, onToggleStar, onReprocessIA, onTagsChange, onOpenViewer, hideOnMobileWhenViewerOpen }: DrivePreviewPanelProps) {
  const [tab, setTab] = useState<"info" | "versions" | "comentaris" | "accessos">("info");
  const [comments, setComments] = useState<Comment[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [previewingVersion, setPreviewingVersion] = useState<VersionPreview | null>(null);
  const [loadingVersion, setLoadingVersion] = useState<string | null>(null);
  const [restoringVersion, setRestoringVersion] = useState<string | null>(null);

  // Close on Escape
  useEffect(() => {
    // El visor i el xat gestionen el seu Esc en fase de captura i l'aturen; aquí només
    // es tanca el panell si ningú altre l'ha consumit ni s'està escrivint en un camp.
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    setTab("info");
    setComments([]);
    setVersions([]);
    setAccessLogs([]);
    setPreviewingVersion(null);
  }, [node.id]);

  useEffect(() => {
    // Només acceptar arrays: una resposta d'error ({ error }) trencava el .map() del render
    if (tab === "comentaris") {
      fetch(`/api/drive/nodes/${node.id}/comments`).then((r) => (r.ok ? r.json() : [])).then((d) => setComments(Array.isArray(d) ? d : [])).catch(() => null);
    }
    if (tab === "versions") {
      fetch(`/api/drive/nodes/${node.id}/versions`).then((r) => (r.ok ? r.json() : [])).then((d) => setVersions(Array.isArray(d) ? d : [])).catch(() => null);
    }
    if (tab === "accessos") {
      setLoadingLogs(true);
      fetch(`/api/drive/nodes/${node.id}/access-log`)
        .then((r) => r.ok ? r.json() : [])
        .then((d) => setAccessLogs(Array.isArray(d) ? d : []))
        .catch(() => setAccessLogs([]))
        .finally(() => setLoadingLogs(false));
    }
  }, [tab, node.id]);

  async function sendComment() {
    if (!newComment.trim()) return;
    setSendingComment(true);
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: newComment }),
      });
      if (res.ok) {
        const c = await res.json();
        setComments((prev) => [c, ...prev]);
        setNewComment("");
      }
    } finally {
      setSendingComment(false);
    }
  }

  async function previewVersion(v: Version) {
    const url = `/api/drive/versions/${v.id}/preview`;
    const cat = getPreviewCategory(node.mimetype, node.nom);
    // Imatges, PDF, vídeo i àudio: el navegador els mostra directament (inline amb Range)
    if (isInlineMediaCategory(cat)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    setLoadingVersion(v.id);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "message", content: `No s'ha pogut carregar la versió (error ${res.status}).` });
        return;
      }
      const data = await res.json();
      if (data.type === "text") {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "text", content: data.content, truncated: !!data.truncated });
      } else if (data.type === "html") {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "html", content: data.content });
      } else {
        setPreviewingVersion({
          id: v.id, versio: v.versio, kind: "message",
          content: data.reason ?? "Aquesta versió no es pot previsualitzar al panell. Descarrega-la per obrir-la.",
        });
      }
    } catch {
      setPreviewingVersion({ id: v.id, versio: v.versio, kind: "message", content: "Error de xarxa carregant la versió." });
    } finally {
      setLoadingVersion(null);
    }
  }

  async function restoreVersion(v: Version) {
    if (!confirm(`Restaurar a la versió ${v.versio}? La versió actual es guardarà com a còpia.`)) return;
    setRestoringVersion(v.id);
    try {
      const res = await fetch(`/api/drive/versions/${v.id}/restore`, { method: "POST" });
      if (res.ok) {
        // Reload versions
        const res2 = await fetch(`/api/drive/nodes/${node.id}/versions`);
        if (res2.ok) setVersions(await res2.json());
      }
    } finally {
      setRestoringVersion(null);
    }
  }

  const isProcessing = node.processatIA === "PROCESSANT";

  const suggestedTags = (node.paraulesClauIA ?? []).filter(k => !(node.tags ?? []).includes(k)).slice(0, 6);

  return (
    <>
      {/* Backdrop — click to close, no visual dim */}
      <div
        className={`fixed inset-0 z-[295] ${hideOnMobileWhenViewerOpen ? "hidden sm:block" : "block"}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel — slides in from right as fixed overlay */}
      <aside className={`fixed right-0 top-[56px] lg:top-0 bottom-0 z-[300] flex-col w-full sm:w-[300px] border-l border-border bg-surface shadow-2xl ${hideOnMobileWhenViewerOpen ? "hidden sm:flex" : "flex"}`}>
        {/* Header */}
        <div className="flex items-center justify-between px-16 py-12 border-b border-border">
          <div className="flex items-center gap-8 min-w-0">
            <DriveIcon tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} size={16} />
            <span className="text-[13px] font-medium text-text-primary truncate">{node.nom}</span>
          </div>
          {onOpenViewer && node.tipus === "FITXER" && (
              <button
                onClick={() => { onOpenViewer(); }}
                className="flex items-center gap-6 px-10 py-6 rounded-small bg-brand text-white text-[11px] font-medium hover:bg-brand/90 transition-colors shrink-0"
                title="Obrir vista prèvia"
              >
                <Eye size={12} />
                Vista prèvia
              </button>
            )}
          <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors shrink-0 ml-8">
            <X size={16} />
          </button>
        </div>

        {/* Miniatura (imatge / PDF / vídeo) — clic per obrir el visor */}
        {node.tipus === "FITXER" && (
          <PanelThumbnail node={node} onOpen={onOpenViewer} />
        )}

        {/* Tabs */}
        <div className="flex border-b border-border shrink-0">
          {[
            { id: "info" as const, label: "Info" },
            { id: "versions" as const, label: "Versions" },
            { id: "comentaris" as const, label: "Notes" },
            { id: "accessos" as const, label: "Accessos", icon: <Eye size={10} /> },
          ].map(({ id, label, icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex-1 py-8 text-[11px] font-medium transition-colors border-b-2 -mb-px flex items-center justify-center gap-4 ${
                tab === id ? "border-text-primary text-text-primary" : "border-transparent text-text-tertiary hover:text-text-secondary"
              }`}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-16 py-12 space-y-12">
          {/* ── Info ── */}
          {tab === "info" && (
            <>
              {node.tipus === "FITXER" && node.mida && (
                <div className="space-y-4">
                  <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">Mida</p>
                  <p className="text-[12px] text-text-secondary">{formatSize(node.mida)}</p>
                </div>
              )}

              {node.mimetype && (
                <div className="space-y-4">
                  <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">Tipus</p>
                  <p className="text-[12px] text-text-secondary">{node.mimetype}</p>
                </div>
              )}

              {node.resumIA && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <BrainCircuit size={11} className="text-brand/60" />
                    <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">Resum IA</p>
                    {isProcessing && <span className="w-[6px] h-[6px] rounded-full bg-blue-400 animate-pulse" />}
                  </div>
                  <p className="text-[12px] text-text-secondary leading-relaxed">{node.resumIA}</p>
                </div>
              )}

              {(node as { paraulesClauIA?: string[] }).paraulesClauIA?.length ? (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <Tag size={11} className="text-text-tertiary" />
                    <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">Paraules clau</p>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    {(node as { paraulesClauIA?: string[] }).paraulesClauIA!.map((k) => (
                      <span key={k} className="text-[10px] bg-background border border-border px-6 py-2 rounded-pill text-text-secondary">{k}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Classificació IA — suggeriment de carpeta */}
              {node.processatIA === "PROCESSAT" && node.resumIA && node.tipus === "FITXER" && (
                <FolderSuggestion nodeId={node.id} />
              )}

              {/* Tags section */}
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <Tag size={11} className="text-text-tertiary" />
                  <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">Etiquetes</p>
                </div>

                {/* Existing tags as removable pills */}
                <div className="flex flex-wrap gap-4">
                  {(node.tags ?? []).map((tag) => (
                    <span key={tag} className="flex items-center gap-4 text-[10px] bg-blue-50 border border-blue-200 text-blue-700 px-6 py-2 rounded-pill">
                      {tag}
                      {onTagsChange && (
                        <button
                          onClick={() => onTagsChange((node.tags ?? []).filter(t => t !== tag))}
                          className="hover:text-red-500 transition-colors"
                        >
                          <X size={9} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>

                {/* IA suggested tags (paraulesClauIA not yet in tags) */}
                {suggestedTags.length > 0 && (
                  <div className="space-y-4">
                    <p className="text-[10px] text-text-tertiary">Suggerits per IA:</p>
                    <div className="flex flex-wrap gap-4">
                      {suggestedTags.map((tag) => (
                        <button
                          key={tag}
                          onClick={() => onTagsChange?.([...(node.tags ?? []), tag])}
                          className="flex items-center gap-4 text-[10px] bg-brand/5 border border-brand/20 text-brand px-6 py-2 rounded-pill hover:bg-brand/10 transition-colors"
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Add new tag input */}
                {onTagsChange && (
                  <TagInput
                    onAdd={(tag) => {
                      if (tag && !(node.tags ?? []).includes(tag)) {
                        onTagsChange([...(node.tags ?? []), tag]);
                      }
                    }}
                  />
                )}
              </div>

              {/* Accions */}
              <div className="pt-8 space-y-8 border-t border-border">
                <a
                  href={`/api/drive/download/${node.id}`}
                  className="flex items-center gap-8 text-[12px] text-text-secondary hover:text-text-primary transition-colors"
                >
                  <Download size={13} /> Descarregar
                </a>
                {onToggleStar && (
                  <button
                    onClick={onToggleStar}
                    className="flex items-center gap-8 text-[12px] text-text-secondary hover:text-text-primary transition-colors"
                  >
                    <Star size={13} className={node.estelat ? "text-yellow-400 fill-yellow-400" : ""} />
                    {node.estelat ? "Treure estrella" : "Destacar"}
                  </button>
                )}
                {onReprocessIA && node.tipus === "FITXER" && (
                  <button
                    onClick={onReprocessIA}
                    disabled={isProcessing}
                    className="flex items-center gap-8 text-[12px] text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={isProcessing ? "animate-spin" : ""} />
                    {isProcessing ? "Processant..." : "Reprocessar IA"}
                  </button>
                )}
              </div>
            </>
          )}

          {/* ── Versions ── */}
          {tab === "versions" && (
            <div className="space-y-4">
              {previewingVersion ? (
                // Diff/preview panel
                <div className="space-y-8">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-text-primary">v{previewingVersion.versio}</span>
                    <button onClick={() => setPreviewingVersion(null)} className="text-[11px] text-text-tertiary hover:text-text-primary">
                      ← Tornar
                    </button>
                  </div>
                  {previewingVersion.kind === "text" ? (
                    <>
                      <pre className="text-[11px] font-mono bg-background border border-border rounded-small p-8 overflow-auto max-h-[360px] whitespace-pre-wrap break-words text-text-secondary">
                        {previewingVersion.content}
                      </pre>
                      {previewingVersion.truncated && (
                        <p className="text-[10px] text-amber-600">Previsualització parcial (fitxer gran). Descarrega la versió per veure-la sencera.</p>
                      )}
                    </>
                  ) : previewingVersion.kind === "html" ? (
                    <div className="border border-border rounded-small overflow-hidden" style={{ height: 380 }}>
                      <DocumentFrame html={previewingVersion.content} title={`Versió ${previewingVersion.versio}`} />
                    </div>
                  ) : (
                    <p className="text-[12px] text-text-tertiary">{previewingVersion.content}</p>
                  )}
                  <a
                    href={`/api/drive/versions/${previewingVersion.id}/download`}
                    className="inline-flex items-center gap-4 text-[11px] text-text-secondary hover:text-text-primary"
                  >
                    <Download size={11} /> Descarregar v{previewingVersion.versio}
                  </a>
                </div>
              ) : versions.length === 0 ? (
                <p className="text-[12px] text-text-tertiary italic">Sense versions anteriors</p>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="py-8 border-b border-border last:border-0 space-y-6">
                    <div className="flex items-center justify-between gap-8">
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-text-primary">v{v.versio}</p>
                        <p className="text-[10px] text-text-tertiary">{new Date(v.createdAt).toLocaleDateString("ca-ES")} · {formatSize(v.mida)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-8">
                      <button
                        onClick={() => previewVersion(v)}
                        disabled={loadingVersion === v.id}
                        className="inline-flex items-center gap-4 text-[11px] text-brand hover:underline disabled:opacity-50"
                      >
                        {loadingVersion === v.id ? <Loader2 size={10} className="animate-spin" /> : isInlineMediaCategory(getPreviewCategory(node.mimetype, node.nom)) ? <ExternalLink size={10} /> : null}
                        Veure
                      </button>
                      <span className="text-text-tertiary">·</span>
                      <a href={`/api/drive/versions/${v.id}/download`} className="text-[11px] text-text-secondary hover:text-text-primary">
                        Descarregar
                      </a>
                      <span className="text-text-tertiary">·</span>
                      <button
                        onClick={() => restoreVersion(v)}
                        disabled={restoringVersion === v.id}
                        className="text-[11px] text-orange-500 hover:text-orange-600 disabled:opacity-50"
                      >
                        {restoringVersion === v.id ? "Restaurant..." : "Restaurar"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Comentaris / Notes ── */}
          {tab === "comentaris" && (
            <div className="space-y-12">
              <div className="space-y-6">
                <textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Afegeix una nota..."
                  rows={3}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[12px] resize-none outline-none focus:border-text-primary"
                />
                <button
                  onClick={sendComment}
                  disabled={!newComment.trim() || sendingComment}
                  className="text-[12px] text-brand hover:underline disabled:opacity-50"
                >
                  {sendingComment ? "Enviant..." : "Afegir nota"}
                </button>
              </div>

              {comments.length === 0 ? (
                <p className="text-[12px] text-text-tertiary italic">Sense notes</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="space-y-4 pb-12 border-b border-border last:border-0">
                    <div className="flex items-center justify-between gap-8">
                      <span className="text-[11px] font-medium text-text-secondary">{c.user.name}</span>
                      <span className="text-[10px] text-text-tertiary">{new Date(c.createdAt).toLocaleDateString("ca-ES")}</span>
                    </div>
                    <p className="text-[12px] text-text-secondary leading-relaxed">{c.text}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── Accessos ── */}
          {tab === "accessos" && (
            <div className="space-y-8">
              {loadingLogs ? (
                <p className="text-[12px] text-text-tertiary italic">Carregant...</p>
              ) : accessLogs.length === 0 ? (
                <p className="text-[12px] text-text-tertiary italic">Sense registre d&apos;accessos</p>
              ) : (
                accessLogs.map((log) => (
                  <div key={log.id} className="flex flex-col gap-4 py-8 border-b border-border last:border-0">
                    <div className="flex items-center justify-between gap-8">
                      <AccessActionLabel action={log.action} />
                      <span className="text-[10px] text-text-tertiary shrink-0">
                        {formatAccessTimestamp(log.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-6">
                      {log.userEmail && (
                        <span className="text-[11px] text-text-secondary truncate">{log.userEmail}</span>
                      )}
                      {log.ipAddress && (
                        <span className="text-[10px] text-text-tertiary shrink-0">{log.ipAddress}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function FolderSuggestion({ nodeId }: { nodeId: string }) {
  const [suggestion, setSuggestion] = useState<{ id: string; nom: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);

  async function check() {
    setLoading(true);
    try {
      const res = await fetch("/api/drive/suggest-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeId }),
      });
      if (res.ok) {
        const data = await res.json();
        setSuggestion(data.suggestion ?? null);
      }
    } catch {
      // Silenciar errors de xarxa
    } finally {
      setLoading(false);
      setChecked(true);
    }
  }

  // Un cop comprovat i sense suggeriment, no mostrar res
  if (checked && !suggestion) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Folder size={11} className="text-text-tertiary" />
        <p className="text-[10px] uppercase text-text-tertiary font-semibold tracking-[1px]">
          Classificació IA
        </p>
      </div>
      {!checked ? (
        <button
          onClick={check}
          disabled={loading}
          className="text-[11px] text-brand hover:underline disabled:opacity-50"
        >
          {loading ? "Analitzant..." : "Suggerir carpeta"}
        </button>
      ) : suggestion ? (
        <div className="flex items-center gap-6 p-8 bg-brand/5 border border-brand/20 rounded-small">
          <Folder size={12} className="text-brand shrink-0" />
          <span className="text-[11px] text-brand flex-1">
            Carpeta suggerida: <strong>{suggestion.nom}</strong>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function TagInput({ onAdd }: { onAdd: (tag: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(value.trim()); setValue(""); } }}
      className="flex gap-4"
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Nova etiqueta..."
        className="flex-1 px-8 py-4 bg-background border border-border rounded-small text-[11px] outline-none focus:border-text-primary"
      />
      <button type="submit" disabled={!value.trim()} className="px-8 py-4 bg-brand text-white text-[11px] rounded-small disabled:opacity-50 hover:bg-brand-hover transition-colors">
        +
      </button>
    </form>
  );
}
