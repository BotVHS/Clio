"use client";

import { useState, useRef } from "react";
import { Star, BrainCircuit, Check, Folder, User } from "lucide-react";
import { DriveIcon } from "./DriveIcon";
import type { DriveNode } from "./DriveCard";
import { useLongPress, type LongPressPoint } from "./useLongPress";

interface DriveListItemProps {
  node: DriveNode;
  selected?: boolean;
  isSelected?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onSelect?: (id: string, addToSelection: boolean) => void;
  onDropInto?: (draggedNodeId: string, targetFolderId: string) => void;
  onRenameRequest?: (id: string, currentName: string) => void;
  /** Maj+clic: selecciona el rang des de l'àncora fins a aquest element */
  onRangeSelect?: (id: string) => void;
  /** Pulsació llarga (mòbil) */
  onLongPress?: (point: LongPressPoint) => void;
  /** Mode selecció (mòbil): un toc afegeix/treu l'element de la selecció */
  selectionMode?: boolean;
  /** Ubicació (carpeta pare) clicable, p.ex. a la vista Recent */
  locationLabel?: string;
  onLocationClick?: () => void;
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
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ca-ES", { day: "2-digit", month: "short", year: "numeric" });
}

export function DriveListItem({
  node, selected, isSelected, onClick, onDoubleClick, onContextMenu, onSelect, onDropInto, onRenameRequest,
  onRangeSelect, onLongPress, selectionMode, locationLabel, onLocationClick,
}: DriveListItemProps) {
  const multiSelected = isSelected ?? false;
  const [isDragging, setIsDragging] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const lastTapRef = useRef<number>(0);
  const longPress = useLongPress(onLongPress);

  function handleClick(e: React.MouseEvent) {
    // El clic sintètic posterior a una pulsació llarga s'ignora
    if (longPress.consumeFired()) { e.preventDefault(); return; }
    if (e.shiftKey && onRangeSelect) {
      e.preventDefault();
      onRangeSelect(node.id);
    } else if ((e.ctrlKey || e.metaKey) && onSelect) {
      e.preventDefault();
      onSelect(node.id, true);
    } else if (selectionMode && onSelect && longPress.isRecentTouch()) {
      // Mòbil en mode selecció: un toc commuta la selecció
      onSelect(node.id, true);
    } else {
      onClick();
    }
  }

  function handleContextMenu(e: React.MouseEvent) {
    // A Android el menú natiu arriba durant la pulsació llarga: ja el gestiona onLongPress
    if (onLongPress && longPress.isRecentTouch()) { e.preventDefault(); e.stopPropagation(); return; }
    onContextMenu?.(e);
  }

  // Mòbil: doble-tap obre/navega
  function handleTouchEnd(e: React.TouchEvent) {
    if (longPress.onTouchEnd(e)) { lastTapRef.current = 0; return; }
    if (selectionMode) return;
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
    e.dataTransfer.effectAllowed = "move";
    setIsDragging(true);
  }

  function handleDragEnd() {
    setIsDragging(false);
  }

  // Drop handlers for CARPETA (drop target)
  // Només arrossegaments interns; els fitxers externs es propaguen a la zona de pujada global.
  function isInternalDrag(e: React.DragEvent) {
    return Array.from(e.dataTransfer.types).some((t) => t.toLowerCase() === "nodeid");
  }

  function handleDragOver(e: React.DragEvent) {
    if (!onDropInto || !isInternalDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!isDragOver) setIsDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    setIsDragOver(false);
    const draggedNodeId = e.dataTransfer.getData("nodeId");
    if (!draggedNodeId) return;
    e.preventDefault();
    e.stopPropagation();
    if (onDropInto && draggedNodeId !== node.id) {
      onDropInto(draggedNodeId, node.id);
    }
  }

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
      type="button"
      data-drive-node={node.id}
      aria-pressed={selected || multiSelected}
      onClick={handleClick}
      onDoubleClick={onDoubleClick}
      onTouchStart={longPress.onTouchStart}
      onTouchMove={longPress.onTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={longPress.onTouchCancel}
      onContextMenu={handleContextMenu}
      className={`group w-full text-left flex items-center gap-12 px-12 py-8 rounded-small border transition-all duration-100 select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        isDragging
          ? "opacity-50"
          : ""
      } ${
        isDragOver && node.tipus === "CARPETA"
          ? "border-blue-400 bg-blue-50"
          : multiSelected
          ? "bg-blue-50 border-blue-300 ring-1 ring-blue-200"
          : selected
          ? "bg-brand/10 border-brand/30"
          : "bg-transparent border-transparent hover:bg-surface hover:border-border"
      }`}
      {...dragProps}
    >
      {/* Checkbox */}
      <div
        role="checkbox"
        aria-checked={multiSelected}
        aria-label={`Seleccionar ${node.nom}`}
        onClick={handleCheckboxClick}
        className={`shrink-0 flex items-center justify-center w-[16px] h-[16px] rounded-[3px] border transition-all duration-100 cursor-pointer ${
          multiSelected
            ? "bg-blue-500 border-blue-500"
            : selectionMode
            ? "bg-white border-gray-300 opacity-100"
            : "bg-white border-gray-300 opacity-0 group-hover:opacity-100"
        }`}
      >
        {multiSelected && <Check size={10} className="text-white" strokeWidth={3} />}
      </div>

      <DriveIcon
        tipus={node.tipus}
        mimetype={node.mimetype}
        size={16}
        style={node.color && node.tipus === "CARPETA" ? { color: node.color } : undefined}
      />
      <span className="flex-1 min-w-0 flex flex-col">
        <span
          className="text-[13px] font-medium text-text-primary truncate"
          title={node.nom}
          onDoubleClick={(e) => { e.stopPropagation(); onRenameRequest?.(node.id, node.nom); }}
        >
          {node.nom}
        </span>
        {(node.owner || locationLabel) && (
          <span className="flex items-center gap-8 min-w-0 text-[11px] text-text-tertiary">
            {node.owner && (
              <span className="flex items-center gap-4 min-w-0 truncate" title={`Propietari: ${node.owner.nom}`}>
                <User size={10} className="shrink-0" />
                <span className="truncate">{node.owner.nom}</span>
              </span>
            )}
            {locationLabel && (
              <span
                role={onLocationClick ? "link" : undefined}
                tabIndex={onLocationClick ? -1 : undefined}
                onClick={onLocationClick ? (e) => { e.stopPropagation(); onLocationClick(); } : undefined}
                onDoubleClick={(e) => e.stopPropagation()}
                title={onLocationClick ? `Mostrar a la carpeta ${locationLabel}` : locationLabel}
                className={`flex items-center gap-4 min-w-0 truncate ${onLocationClick ? "hover:text-brand hover:underline cursor-pointer" : ""}`}
              >
                <Folder size={10} className="shrink-0" />
                <span className="truncate">{locationLabel}</span>
              </span>
            )}
          </span>
        )}
      </span>
      <div className="flex items-center gap-8 shrink-0">
        {node.estelat && <Star size={12} className="text-yellow-400 fill-yellow-400" />}
        {node.processatIA === "PROCESSAT" && <BrainCircuit size={12} className="text-brand/60" />}
        {node.esCompartit && (
          <span className="text-[10px] text-text-tertiary bg-surface border border-border px-6 py-1 rounded-pill">Comú</span>
        )}
        {node.permis === "LECTURA" && (
          <span className="hidden sm:inline text-[10px] text-text-tertiary bg-surface border border-border px-6 py-1 rounded-pill">Només lectura</span>
        )}
        <span className="text-[11px] text-text-tertiary w-[64px] sm:w-[80px] text-right">
          {node.tipus === "FITXER" ? formatSize(node.mida) : "—"}
        </span>
        <span className="hidden sm:inline text-[11px] text-text-tertiary w-[100px] text-right">{formatDate(node.updatedAt)}</span>
      </div>
    </button>
  );
}
