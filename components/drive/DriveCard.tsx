"use client";

import { useState, useRef } from "react";
import { Star, BrainCircuit, Check } from "lucide-react";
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
  color?: string | null;
  tags?: string[];
  paraulesClauIA?: string[];
}

interface DriveCardProps {
  node: DriveNode;
  selected?: boolean;
  isSelected?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onSelect?: (id: string, addToSelection: boolean) => void;
  onDropInto?: (draggedNodeId: string, targetFolderId: string) => void;
  onRenameRequest?: (id: string, currentName: string) => void;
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

function formatRelativeDate(dateStr?: string): string {
  if (!dateStr) return "";
  const now = Date.now();
  const d = new Date(dateStr).getTime();
  const diff = now - d;
  const min = 60_000;
  const hour = 3_600_000;
  const day = 86_400_000;
  if (diff < min) return "Ara mateix";
  if (diff < hour) return `Fa ${Math.floor(diff / min)} min`;
  if (diff < day) return `Fa ${Math.floor(diff / hour)} h`;
  if (diff < 2 * day) return "Ahir";
  if (diff < 7 * day) return `Fa ${Math.floor(diff / day)} dies`;
  return new Date(dateStr).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

export function DriveCard({ node, selected, isSelected, onClick, onDoubleClick, onContextMenu, onSelect, onDropInto, onRenameRequest }: DriveCardProps) {
  const isProcessing = node.processatIA === "PROCESSANT";
  const isProcessed = node.processatIA === "PROCESSAT";
  const multiSelected = isSelected ?? false;
  const [isDragging, setIsDragging] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const lastTapRef = useRef<number>(0);

  function handleClick(e: React.MouseEvent) {
    if ((e.ctrlKey || e.metaKey) && onSelect) {
      e.preventDefault();
      onSelect(node.id, true);
    } else {
      onClick();
    }
  }

  // Mòbil: doble-tap obre/navega (ja que onDoubleClick no funciona en touch)
  function handleTouchEnd(e: React.TouchEvent) {
    const now = Date.now();
    const delta = now - lastTapRef.current;
    if (delta < 350 && delta > 0) {
      e.preventDefault();
      onDoubleClick?.();
    }
    lastTapRef.current = now;
  }

  function handleCheckboxClick(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (onSelect) {
      onSelect(node.id, true);
    }
  }

  // Drag handlers for FITXER (draggable)
  function handleDragStart(e: React.DragEvent) {
    e.dataTransfer.setData("nodeId", node.id);
    setIsDragging(true);
  }

  function handleDragEnd() {
    setIsDragging(false);
  }

  // Drop handlers for CARPETA (drop target)
  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave() {
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const draggedNodeId = e.dataTransfer.getData("nodeId");
    if (draggedNodeId && onDropInto) {
      onDropInto(draggedNodeId, node.id);
    }
    setIsDragOver(false);
  }

  const colorBorder = node.color && node.tipus === "CARPETA" ? node.color : undefined;

  const dragProps = node.tipus === "FITXER"
    ? {
        draggable: true,
        onDragStart: handleDragStart,
        onDragEnd: handleDragEnd,
      }
    : {
        onDragOver: handleDragOver,
        onDragLeave: handleDragLeave,
        onDrop: handleDrop,
      };

  return (
    <button
      onClick={handleClick}
      onDoubleClick={onDoubleClick}
      onTouchEnd={handleTouchEnd}
      onContextMenu={onContextMenu}
      style={multiSelected && colorBorder ? { borderColor: colorBorder, outlineColor: colorBorder } : colorBorder ? { borderColor: colorBorder + "66" } : undefined}
      className={`group relative w-full text-left flex flex-col gap-8 p-12 rounded-card border transition-all duration-100 ${
        isDragging
          ? "opacity-50"
          : ""
      } ${
        isDragOver && node.tipus === "CARPETA"
          ? "border-blue-400 bg-blue-50 scale-[1.02]"
          : multiSelected
          ? "bg-blue-50 border-blue-400 ring-2 ring-blue-300 ring-offset-1"
          : selected
          ? "bg-brand/10 border-brand/30"
          : "bg-surface border-border hover:border-text-tertiary hover:bg-background"
      }`}
      {...dragProps}
    >
      {/* Checkbox — appears on hover or when any item is selected (multiSelected) */}
      <div
        onClick={handleCheckboxClick}
        className={`absolute top-8 left-8 z-10 flex items-center justify-center w-[18px] h-[18px] rounded-[4px] border transition-all duration-100 cursor-pointer ${
          multiSelected
            ? "bg-blue-500 border-blue-500 opacity-100"
            : "bg-white/90 border-gray-300 opacity-0 group-hover:opacity-100"
        }`}
      >
        {multiSelected && <Check size={11} className="text-white" strokeWidth={3} />}
      </div>

      {/* Thumbnail o icona */}
      <div className="w-full aspect-[4/3] flex items-center justify-center bg-background rounded-small border border-border overflow-hidden">
        {node.thumbPath && node.tipus === "FITXER" ? (
          <img
            src={`/api/drive/preview/${node.id}`}
            alt={node.nom}
            className="w-full h-full object-cover"
          />
        ) : (
          <DriveIcon
            tipus={node.tipus}
            mimetype={node.mimetype}
            size={32}
            style={node.color && node.tipus === "CARPETA" ? { color: node.color } : undefined}
          />
        )}
      </div>

      {/* Nom */}
      <div className="min-w-0">
        <p
          className="text-[12px] font-medium text-text-primary truncate"
          onDoubleClick={(e) => { e.stopPropagation(); onRenameRequest?.(node.id, node.nom); }}
          title={node.nom}
        >
          {node.nom}
        </p>
        <div className="flex items-center gap-6 mt-2 flex-wrap">
          {node.tipus === "FITXER" && (
            <span className="text-[10px] text-text-tertiary">{formatSize(node.mida)}</span>
          )}
          {node.tipus === "CARPETA" && node._count?.fills !== undefined && (
            <span className="text-[10px] text-text-tertiary">{node._count.fills} element{node._count.fills !== 1 ? "s" : ""}</span>
          )}
          {node.updatedAt && (
            <span className="text-[10px] text-text-tertiary/70">{formatRelativeDate(node.updatedAt)}</span>
          )}
          {node.esCompartit && (
            <span className="text-[10px] text-blue-500/80 bg-blue-50 border border-blue-100 px-4 py-[1px] rounded-pill">Comú</span>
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
