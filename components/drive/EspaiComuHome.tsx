"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Upload, FolderPlus, Globe, Clock, FileText, Folders,
  Users, Sparkles, ArrowRight,
} from "lucide-react";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";

interface EspaiComuHomeProps {
  nodes: DriveNode[];
  onUpload: () => void;
  onNewFolder: () => void;
  onOpenNode: (node: DriveNode) => void;
  renderGrid: () => ReactNode;
}

function formatRelativeDate(dateStr?: string): string {
  if (!dateStr) return "";
  const t = new Date(dateStr).getTime();
  if (isNaN(t)) return "";
  const diff = Date.now() - t;
  const min = 60_000, hour = 3_600_000, day = 86_400_000;
  if (diff < min) return "Ara mateix";
  if (diff < hour) return `Fa ${Math.floor(diff / min)} min`;
  if (diff < day) return `Fa ${Math.floor(diff / hour)} h`;
  if (diff < 2 * day) return "Ahir";
  if (diff < 7 * day) return `Fa ${Math.floor(diff / day)} dies`;
  return new Date(dateStr).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

export function EspaiComuHome({ nodes, onUpload, onNewFolder, onOpenNode, renderGrid }: EspaiComuHomeProps) {
  const files = useMemo(() => nodes.filter((n) => n.tipus === "FITXER"), [nodes]);
  const folders = useMemo(() => nodes.filter((n) => n.tipus === "CARPETA"), [nodes]);

  const recentNodes = useMemo(
    () =>
      [...files]
        .sort((a, b) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime())
        .slice(0, 8),
    [files]
  );

  const lastActivity = useMemo(() => {
    const all = nodes.filter((n) => n.updatedAt);
    if (!all.length) return null;
    const latest = all.reduce((a, b) =>
      new Date(a.updatedAt!) > new Date(b.updatedAt!) ? a : b
    );
    return formatRelativeDate(latest.updatedAt);
  }, [nodes]);

  const aiProcessed = files.filter((n) => n.processatIA === "PROCESSAT").length;

  return (
    <div className="flex flex-col gap-0">
      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-2xl mb-20"
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #0f2744 100%)",
        }}
      >
        {/* Dot grid texture */}
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "radial-gradient(circle, #fff 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />
        {/* Glow orbs */}
        <div className="absolute -top-20 -right-20 w-[260px] h-[260px] rounded-full opacity-20"
          style={{ background: "radial-gradient(circle, #60a5fa, transparent 70%)" }} />
        <div className="absolute -bottom-16 -left-10 w-[200px] h-[200px] rounded-full opacity-15"
          style={{ background: "radial-gradient(circle, #818cf8, transparent 70%)" }} />

        <div className="relative px-24 pt-24 pb-20 flex flex-col gap-16 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: title + stats */}
          <div className="flex items-start gap-16">
            <div className="w-[52px] h-[52px] shrink-0 rounded-2xl flex items-center justify-center"
              style={{ background: "rgba(255,255,255,0.1)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,0.15)" }}>
              <Globe size={26} className="text-white" />
            </div>
            <div>
              <h2 className="text-[20px] font-bold text-white leading-tight">Espai Comú</h2>
              <p className="text-[12px] mt-1" style={{ color: "rgba(255,255,255,0.55)" }}>
                Espai de col·laboració per a tot l&apos;equip
              </p>
              {/* Stats row */}
              <div className="flex flex-wrap items-center gap-14 mt-12">
                <StatPill icon={<FileText size={11} />} value={files.length} label="arxius" />
                <StatPill icon={<Folders size={11} />} value={folders.length} label="carpetes" />
                {aiProcessed > 0 && (
                  <StatPill icon={<Sparkles size={11} />} value={aiProcessed} label="analitzats IA" />
                )}
                {lastActivity && (
                  <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>
                    Darrera activitat: <span style={{ color: "rgba(255,255,255,0.65)" }}>{lastActivity}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: CTAs */}
          <div className="flex items-center gap-8 shrink-0">
            <button
              onClick={onUpload}
              className="flex items-center gap-6 text-[12px] px-14 py-9 rounded-xl font-semibold transition-all duration-150 hover:scale-[1.03] active:scale-[0.98]"
              style={{ background: "white", color: "#0f172a" }}
            >
              <Upload size={13} /> Pujar fitxer
            </button>
            <button
              onClick={onNewFolder}
              className="flex items-center gap-6 text-[12px] px-14 py-9 rounded-xl font-medium transition-all duration-150 hover:scale-[1.03] active:scale-[0.98]"
              style={{
                background: "rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.9)",
                border: "1px solid rgba(255,255,255,0.18)",
              }}
            >
              <FolderPlus size={13} /> Nova carpeta
            </button>
          </div>
        </div>
      </div>

      {/* ── Recent files strip ───────────────────────────────────────────────── */}
      {recentNodes.length > 0 && (
        <section className="mb-20">
          <div className="flex items-center justify-between mb-10">
            <div className="flex items-center gap-8">
              <Clock size={13} className="text-text-tertiary" />
              <h3 className="text-[11px] font-semibold text-text-tertiary uppercase tracking-[0.7px]">
                Darreres incorporacions
              </h3>
            </div>
            {files.length > 8 && (
              <button
                onClick={() => document.getElementById("comu-all-files")?.scrollIntoView({ behavior: "smooth" })}
                className="flex items-center gap-4 text-[11px] text-brand hover:underline"
              >
                Veure tots <ArrowRight size={11} />
              </button>
            )}
          </div>

          <div className="flex gap-10 overflow-x-auto pb-4"
            style={{ scrollbarWidth: "thin", scrollbarColor: "#e5e7eb transparent" }}>
            {recentNodes.map((node) => (
              <RecentCard key={node.id} node={node} onClick={() => onOpenNode(node)} />
            ))}
          </div>
        </section>
      )}

      {/* ── All files ────────────────────────────────────────────────────────── */}
      {nodes.length > 0 && (
        <section id="comu-all-files">
          <div className="flex items-center gap-8 mb-12">
            <Users size={13} className="text-text-tertiary" />
            <h3 className="text-[11px] font-semibold text-text-tertiary uppercase tracking-[0.7px]">
              Tots els arxius compartits
            </h3>
          </div>
          {renderGrid()}
        </section>
      )}

      {/* ── Empty state ───────────────────────────────────────────────────────── */}
      {nodes.length === 0 && (
        <div className="flex flex-col items-center justify-center py-40 gap-16">
          <div className="w-[72px] h-[72px] rounded-full flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, #dbeafe, #e0e7ff)" }}>
            <Globe size={28} className="text-blue-500" />
          </div>
          <div className="text-center">
            <p className="text-[14px] font-semibold text-text-primary">L&apos;espai comú és buit</p>
            <p className="text-[12px] text-text-tertiary mt-4 max-w-[280px] mx-auto">
              Puja el primer document per compartir-lo amb tot l&apos;equip
            </p>
          </div>
          <button
            onClick={onUpload}
            className="flex items-center gap-6 text-[12px] px-16 py-10 rounded-xl bg-brand text-white hover:bg-brand-hover transition-colors font-medium"
          >
            <Upload size={13} /> Pujar fitxer
          </button>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatPill({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  if (value === 0) return null;
  return (
    <span className="flex items-center gap-5" style={{ color: "rgba(255,255,255,0.55)", fontSize: 11 }}>
      <span style={{ color: "rgba(255,255,255,0.4)" }}>{icon}</span>
      <span style={{ color: "rgba(255,255,255,0.85)", fontWeight: 600 }}>{value}</span>
      {label}
    </span>
  );
}

function RecentCard({ node, onClick }: { node: DriveNode; onClick: () => void }) {
  const [thumbError, setThumbError] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      title={node.nom}
      className="shrink-0 w-[110px] flex flex-col gap-6 p-8 rounded-xl border transition-all duration-100 text-left group hover:border-text-tertiary hover:bg-background bg-surface border-border"
    >
      <div className="w-full aspect-square rounded-lg flex items-center justify-center bg-background border border-border overflow-hidden">
        {node.thumbPath && node.tipus === "FITXER" && !thumbError ? (
          <img
            src={`/api/drive/thumb/${node.id}`}
            alt={node.nom}
            loading="lazy"
            decoding="async"
            onError={() => setThumbError(true)}
            draggable={false}
            className="w-full h-full object-cover"
          />
        ) : (
          <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={22} />
        )}
      </div>
      <p className="text-[10px] font-medium text-text-primary truncate leading-snug">{node.nom}</p>
      <p className="text-[9px] text-text-tertiary/80">{formatRelativeDate(node.updatedAt)}</p>
    </button>
  );
}
