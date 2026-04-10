"use client";

import { useState, useEffect } from "react";
import { X, Download, RefreshCw, Star, BrainCircuit, Clock, Tag, Eye } from "lucide-react";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";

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
  node: DriveNode & { resumIA?: string | null; paraulesClauIA?: string[]; processatIA?: string };
  onClose: () => void;
  onToggleStar?: () => void;
  onReprocessIA?: () => void;
}

const PREVIEWABLE = ["application/pdf", "image/"];
function canPreview(mime?: string | null): boolean {
  if (!mime) return false;
  return PREVIEWABLE.some((p) => mime.startsWith(p));
}

function formatSize(bytes: string | null | undefined): string {
  if (!bytes) return "";
  const n = parseInt(bytes, 10);
  if (isNaN(n)) return "";
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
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

export function DrivePreviewPanel({ node, onClose, onToggleStar, onReprocessIA }: DrivePreviewPanelProps) {
  const [tab, setTab] = useState<"info" | "versions" | "comentaris" | "accessos">("info");
  const [comments, setComments] = useState<Comment[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    setTab("info");
    setComments([]);
    setVersions([]);
    setAccessLogs([]);
  }, [node.id]);

  useEffect(() => {
    if (tab === "comentaris") {
      fetch(`/api/drive/nodes/${node.id}/comments`).then((r) => r.json()).then(setComments).catch(() => null);
    }
    if (tab === "versions") {
      fetch(`/api/drive/nodes/${node.id}/versions`).then((r) => r.json()).then(setVersions).catch(() => null);
    }
    if (tab === "accessos") {
      setLoadingLogs(true);
      fetch(`/api/drive/nodes/${node.id}/access-log`)
        .then((r) => r.ok ? r.json() : [])
        .then(setAccessLogs)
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

  const isProcessing = node.processatIA === "PROCESSANT";

  return (
    <>
      {/* Backdrop — click to close, no visual dim */}
      <div
        className="fixed inset-0 z-30"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel — slides in from right as fixed overlay */}
      <aside className="fixed right-0 top-[56px] lg:top-0 bottom-0 z-40 flex flex-col w-full sm:w-[300px] border-l border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-16 py-12 border-b border-border">
          <div className="flex items-center gap-8 min-w-0">
            <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={16} />
            <span className="text-[13px] font-medium text-text-primary truncate">{node.nom}</span>
          </div>
          <button onClick={onClose} className="text-text-tertiary hover:text-text-primary transition-colors shrink-0 ml-8">
            <X size={16} />
          </button>
        </div>

        {/* Preview inline (PDF / imatge) */}
        {node.tipus === "FITXER" && canPreview(node.mimetype) && (
          <div className="border-b border-border bg-background flex items-center justify-center" style={{ height: 160 }}>
            {node.mimetype?.startsWith("image/") ? (
              <img src={`/api/drive/preview/${node.id}`} alt={node.nom} className="max-h-full max-w-full object-contain" />
            ) : (
              <iframe src={`/api/drive/preview/${node.id}`} className="w-full h-full" title="Preview" />
            )}
          </div>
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
            <div className="space-y-8">
              {versions.length === 0 ? (
                <p className="text-[12px] text-text-tertiary italic">Sense versions anteriors</p>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-8 py-8 border-b border-border last:border-0">
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-text-primary">v{v.versio}</p>
                      <p className="text-[11px] text-text-tertiary">{new Date(v.createdAt).toLocaleDateString("ca-ES")}</p>
                    </div>
                    <a
                      href={`/api/drive/versions/${v.id}/download`}
                      className="text-[11px] text-brand hover:underline shrink-0"
                    >
                      Descarregar
                    </a>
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
