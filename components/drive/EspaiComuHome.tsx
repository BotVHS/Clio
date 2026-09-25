"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Upload, FolderPlus, Globe, Clock, FileText, Folders,
  Users, Sparkles, ArrowRight,
} from "lucide-react";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";
import { EmptyState, btn, formatRelativeTime } from "./preview/ui";

interface EspaiComuHomeProps {
  nodes: DriveNode[];
  onUpload: () => void;
  onNewFolder: () => void;
  onOpenNode: (node: DriveNode) => void;
  renderGrid: () => ReactNode;
}

const formatRelativeDate = (d?: string) => formatRelativeTime(d);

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
      <div className="relative overflow-hidden rounded-card mb-24 bg-brand shadow-card-md">
        {/* Textura subtil */}
        <div
          className="absolute inset-0 opacity-[0.08] pointer-events-none"
          style={{ backgroundImage: "radial-gradient(circle, #fff 1px, transparent 1px)", backgroundSize: "24px 24px" }}
          aria-hidden="true"
        />
        <div className="absolute -top-40 -right-24 w-[240px] h-[240px] rounded-full bg-white/[0.06] pointer-events-none" aria-hidden="true" />
        <div className="absolute -bottom-48 right-[120px] w-[180px] h-[180px] rounded-full bg-white/[0.05] pointer-events-none" aria-hidden="true" />

        <div className="relative px-20 sm:px-24 py-20 sm:py-24 flex flex-col gap-18 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: title + stats */}
          <div className="flex items-start gap-14 min-w-0">
            <div className="w-[48px] h-[48px] shrink-0 rounded-card flex items-center justify-center bg-white/10 border border-white/15">
              <Globe size={24} className="text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[2px] uppercase text-white/50">Col·laboratiu</p>
              <h2 className="text-[22px] font-bold text-white leading-tight tracking-[-0.3px] mt-2">Espai Comú</h2>
              <p className="text-[13px] mt-2 text-white/65">
                Espai de col·laboració per a tot l&apos;equip
              </p>
              {/* Stats row */}
              <div className="flex flex-wrap items-center gap-x-14 gap-y-6 mt-12">
                <StatPill icon={<FileText size={12} />} value={files.length} label="arxius" />
                <StatPill icon={<Folders size={12} />} value={folders.length} label="carpetes" />
                {aiProcessed > 0 && (
                  <StatPill icon={<Sparkles size={12} />} value={aiProcessed} label="analitzats IA" />
                )}
                {lastActivity && (
                  <span className="text-[12px] text-white/50">
                    Darrera activitat: <span className="text-white/80 font-medium">{lastActivity}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: CTAs */}
          <div className="flex items-center gap-8 shrink-0">
            <button
              type="button"
              onClick={onUpload}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-6 min-h-[40px] text-[13px] px-16 rounded-small font-semibold bg-white text-brand shadow-sm hover:bg-white/90 active:scale-[0.98] transition-all focus-visible:outline-white"
            >
              <Upload size={14} /> Pujar fitxer
            </button>
            <button
              type="button"
              onClick={onNewFolder}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-6 min-h-[40px] text-[13px] px-16 rounded-small font-medium bg-white/10 text-white border border-white/20 hover:bg-white/15 active:scale-[0.98] transition-all focus-visible:outline-white"
            >
              <FolderPlus size={14} /> Nova carpeta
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
              <h3 className="text-section-label uppercase text-text-tertiary">
                Darreres incorporacions
              </h3>
            </div>
            {files.length > 8 && (
              <button
                onClick={() => document.getElementById("comu-all-files")?.scrollIntoView({ behavior: "smooth" })}
                className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-small text-[12px] font-medium text-brand hover:bg-brand-light transition-colors"
              >
                Veure tots <ArrowRight size={11} />
              </button>
            )}
          </div>

          <div className="flex gap-10 overflow-x-auto pb-6 -mx-4 px-4 snap-x"
            style={{ scrollbarWidth: "thin", scrollbarColor: "#E8EDF3 transparent" }}>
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
            <h3 className="text-section-label uppercase text-text-tertiary">
              Tots els arxius compartits
            </h3>
          </div>
          {renderGrid()}
        </section>
      )}

      {/* ── Empty state ───────────────────────────────────────────────────────── */}
      {nodes.length === 0 && (
        <div className="bg-surface border border-dashed border-border rounded-card">
          <EmptyState
            icon={<Globe size={24} />}
            title="L'Espai Comú és buit"
            description="Puja el primer document o crea una carpeta per compartir-lo amb tot l'equip."
            action={
              <div className="flex flex-wrap justify-center gap-8">
                <button type="button" onClick={onUpload} className={btn.primary}><Upload size={14} /> Pujar fitxer</button>
                <button type="button" onClick={onNewFolder} className={btn.secondary}><FolderPlus size={14} /> Nova carpeta</button>
              </div>
            }
          />
        </div>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatPill({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  if (value === 0) return null;
  return (
    <span className="inline-flex items-center gap-5 text-[12px] text-white/60">
      <span className="text-white/50">{icon}</span>
      <span className="text-white font-semibold tabular-nums">{value}</span>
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
      className="snap-start shrink-0 w-[124px] flex flex-col gap-8 p-8 rounded-card border border-border bg-surface shadow-card text-left group transition-all duration-150 hover:shadow-card-hover hover:border-text-tertiary hover:-translate-y-[1px]"
    >
      <div className="w-full aspect-[4/3] rounded-small flex items-center justify-center bg-background border border-border overflow-hidden">
        {node.thumbPath && node.tipus === "FITXER" && !thumbError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/drive/thumb/${node.id}`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setThumbError(true)}
            draggable={false}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <DriveIcon tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} size={24} />
        )}
      </div>
      <div className="min-w-0 px-2">
        <p className="text-[12px] font-medium text-text-primary truncate leading-snug">{node.nom}</p>
        <p className="text-[11px] text-text-tertiary mt-2">{formatRelativeDate(node.updatedAt)}</p>
      </div>
    </button>
  );
}
