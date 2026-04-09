"use client";

import { Star, BrainCircuit } from "lucide-react";
import { DriveIcon } from "./DriveIcon";
import type { DriveNode } from "./DriveCard";

interface DriveListItemProps {
  node: DriveNode;
  selected?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

function formatSize(bytes: string | null | undefined): string {
  if (!bytes) return "—";
  const n = parseInt(bytes, 10);
  if (isNaN(n)) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("ca-ES", { day: "2-digit", month: "short", year: "numeric" });
}

export function DriveListItem({ node, selected, onClick, onDoubleClick, onContextMenu }: DriveListItemProps) {
  return (
    <button
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={`w-full text-left flex items-center gap-12 px-12 py-8 rounded-small border transition-all duration-100 ${
        selected
          ? "bg-brand/10 border-brand/30"
          : "bg-transparent border-transparent hover:bg-surface hover:border-border"
      }`}
    >
      <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={16} />
      <span className="flex-1 min-w-0 text-[13px] font-medium text-text-primary truncate">{node.nom}</span>
      <div className="flex items-center gap-8 shrink-0">
        {node.estelat && <Star size={12} className="text-yellow-400 fill-yellow-400" />}
        {node.processatIA === "PROCESSAT" && <BrainCircuit size={12} className="text-brand/60" />}
        {node.esCompartit && (
          <span className="text-[10px] text-text-tertiary bg-surface border border-border px-6 py-1 rounded-pill">Comú</span>
        )}
        <span className="text-[11px] text-text-tertiary w-[80px] text-right">
          {node.tipus === "FITXER" ? formatSize(node.mida) : "—"}
        </span>
        <span className="text-[11px] text-text-tertiary w-[100px] text-right">{formatDate(node.updatedAt)}</span>
      </div>
    </button>
  );
}
