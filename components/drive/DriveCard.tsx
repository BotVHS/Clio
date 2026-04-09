"use client";

import { Star, BrainCircuit } from "lucide-react";
import { DriveIcon } from "./DriveIcon";

export interface DriveNode {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  mimetype?: string | null;
  mida?: string | null;
  estelat?: boolean;
  esCompartit?: boolean;
  thumbPath?: string | null;
  processatIA?: string | null;
  resumIA?: string | null;
  updatedAt?: string;
  _count?: { fills?: number };
}

interface DriveCardProps {
  node: DriveNode;
  selected?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

function formatSize(bytes: string | null | undefined): string {
  if (!bytes) return "";
  const n = parseInt(bytes, 10);
  if (isNaN(n)) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

export function DriveCard({ node, selected, onClick, onDoubleClick, onContextMenu }: DriveCardProps) {
  const isProcessing = node.processatIA === "PROCESSANT";
  const isProcessed = node.processatIA === "PROCESSAT";

  return (
    <button
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={`group relative w-full text-left flex flex-col gap-8 p-12 rounded-card border transition-all duration-100 ${
        selected
          ? "bg-brand/10 border-brand/30"
          : "bg-surface border-border hover:border-text-tertiary hover:bg-background"
      }`}
    >
      {/* Thumbnail o icona */}
      <div className="w-full aspect-[4/3] flex items-center justify-center bg-background rounded-small border border-border overflow-hidden">
        {node.thumbPath && node.tipus === "FITXER" ? (
          <img
            src={`/api/drive/preview/${node.id}`}
            alt={node.nom}
            className="w-full h-full object-cover"
          />
        ) : (
          <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={32} />
        )}
      </div>

      {/* Nom */}
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-text-primary truncate">{node.nom}</p>
        <div className="flex items-center gap-6 mt-2">
          {node.tipus === "FITXER" && (
            <span className="text-[10px] text-text-tertiary">{formatSize(node.mida)}</span>
          )}
          {node.tipus === "CARPETA" && node._count?.fills !== undefined && (
            <span className="text-[10px] text-text-tertiary">{node._count.fills} element{node._count.fills !== 1 ? "s" : ""}</span>
          )}
          {node.esCompartit && (
            <span className="text-[10px] text-text-tertiary bg-background border border-border px-4 py-1 rounded-pill">Comú</span>
          )}
        </div>
      </div>

      {/* Badges */}
      <div className="absolute top-8 right-8 flex items-center gap-4">
        {node.estelat && <Star size={12} className="text-yellow-400 fill-yellow-400" />}
        {isProcessing && (
          <span className="w-[8px] h-[8px] rounded-full bg-blue-400 animate-pulse" title="Processant IA..." />
        )}
        {isProcessed && (
          <span title="Processat per IA"><BrainCircuit size={12} className="text-brand/70" /></span>
        )}
      </div>
    </button>
  );
}
