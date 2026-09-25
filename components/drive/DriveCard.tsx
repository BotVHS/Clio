"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Star, BrainCircuit, Check, Folder, User } from "lucide-react";
import { DriveIcon } from "./DriveIcon";
import { useLongPress, type LongPressPoint } from "./useLongPress";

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
  createdAt?: string;
  _count?: { fills?: number };
  color?: string | null;
  tags?: string[];
  paraulesClauIA?: string[];
  /** Carpeta pare (vista Recent) */
  parent?: { id: string; nom: string } | null;
  /** Propietari (vista "Compartit amb mi") */
  owner?: { id: string; nom: string } | null;
  /** Permís rebut (vista "Compartit amb mi") */
  permis?: "LECTURA" | "ESCRIPTURA";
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
  if (isNaN(d)) return "";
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

export function DriveCard({
  node, selected, isSelected, onClick, onDoubleClick, onContextMenu, onSelect, onDropInto, onRenameRequest,
  onRangeSelect, onLongPress, selectionMode, locationLabel, onLocationClick,
}: DriveCardProps) {
  const isProcessing = node.processatIA === "PROCESSANT";
  const isProcessed = node.processatIA === "PROCESSAT";
  const multiSelected = isSelected ?? false;
  const [isDragging, setIsDragging] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  // Miniatura lleugera (/api/drive/thumb) → si falla, imatge original (només per a imatges) → icona
  const [thumbError, setThumbError] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const lastTapRef = useRef<number>(0);
  const cardRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hoverPos, setHoverPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const longPress = useLongPress(onLongPress);

  // Neteja el temporitzador de previsualització en desmuntar (evita setState en component desmuntat)
  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); }, []);

  function handleMouseEnter() {
    if (node.tipus !== "FITXER" || longPress.isRecentTouch()) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      if (!cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      const w = 260;
      const gap = 10;
      let left = rect.right + gap;
      if (left + w > window.innerWidth - 8) left = rect.left - w - gap;
      if (left < 8) left = 8;
      setHoverPos({ top: rect.top, left, maxHeight: window.innerHeight - rect.top - 16 });
    }, 400);
  }

  function handleMouseLeave() {
    if (hoverTimer.current) { clearTimeout(hoverTimer.current); hoverTimer.current = null; }
    setHoverPos(null);
  }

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

  // Mòbil: doble-tap obre/navega (ja que onDoubleClick no funciona en touch)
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
    handleMouseLeave();
    setIsDragging(true);
  }

  function handleDragEnd() {
    setIsDragging(false);
  }

  // Drop handlers for CARPETA (drop target)
  // Només reaccionem a arrossegaments interns (nodes del Drive). Els fitxers externs del SO
  // es deixen propagar fins a la zona de pujada global.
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
    // Ignora el dragleave en passar per sobre d'elements fills (evita parpelleig)
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    setIsDragOver(false);
    const draggedNodeId = e.dataTransfer.getData("nodeId");
    if (!draggedNodeId) return; // fitxers externs → els gestiona la zona global
    e.preventDefault();
    e.stopPropagation();
    if (onDropInto && draggedNodeId !== node.id) {
      onDropInto(draggedNodeId, node.id);
    }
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

  const isImage = node.mimetype?.startsWith("image/");

  return (
    <button
      ref={cardRef}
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
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={multiSelected && colorBorder ? { borderColor: colorBorder, outlineColor: colorBorder } : colorBorder ? { borderColor: colorBorder + "66" } : undefined}
      className={`group relative w-full text-left flex flex-col gap-8 p-12 rounded-card border transition-all duration-100 select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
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
        role="checkbox"
        aria-checked={multiSelected}
        aria-label={`Seleccionar ${node.nom}`}
        onClick={handleCheckboxClick}
        className={`absolute top-8 left-8 z-10 flex items-center justify-center w-[18px] h-[18px] rounded-[4px] border transition-all duration-100 cursor-pointer ${
          multiSelected
            ? "bg-blue-500 border-blue-500 opacity-100"
            : selectionMode
            ? "bg-white/90 border-gray-300 opacity-100"
            : "bg-white/90 border-gray-300 opacity-0 group-hover:opacity-100"
        }`}
      >
        {multiSelected && <Check size={11} className="text-white" strokeWidth={3} />}
      </div>

      {/* Thumbnail o icona */}
      <div className="w-full aspect-[4/3] flex items-center justify-center bg-background rounded-small border border-border overflow-hidden">
        {node.tipus === "FITXER" && node.thumbPath && !thumbError ? (
          <img
            src={`/api/drive/thumb/${node.id}`}
            alt={node.nom}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setThumbError(true)}
            className="w-full h-full object-cover"
          />
        ) : node.tipus === "FITXER" && isImage && !previewError ? (
          <img
            src={`/api/drive/preview/${node.id}`}
            alt={node.nom}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setPreviewError(true)}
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
          {node.permis === "LECTURA" && (
            <span className="text-[10px] text-text-tertiary bg-background border border-border px-4 py-[1px] rounded-pill">Només lectura</span>
          )}
        </div>
        {node.owner && (
          <p className="flex items-center gap-4 mt-2 text-[10px] text-text-tertiary truncate" title={`Propietari: ${node.owner.nom}`}>
            <User size={10} className="shrink-0" />
            <span className="truncate">{node.owner.nom}</span>
          </p>
        )}
        {locationLabel && (
          <span
            role={onLocationClick ? "link" : undefined}
            tabIndex={onLocationClick ? -1 : undefined}
            onClick={onLocationClick ? (e) => { e.stopPropagation(); onLocationClick(); } : undefined}
            onDoubleClick={(e) => e.stopPropagation()}
            title={onLocationClick ? `Mostrar a la carpeta ${locationLabel}` : locationLabel}
            className={`flex items-center gap-4 mt-2 text-[10px] text-text-tertiary truncate max-w-full ${onLocationClick ? "hover:text-brand hover:underline cursor-pointer" : ""}`}
          >
            <Folder size={10} className="shrink-0" />
            <span className="truncate">{locationLabel}</span>
          </span>
        )}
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

      {/* Hover preview portal */}
      {hoverPos && typeof document !== "undefined" && createPortal(
        <div
          className="fixed z-[9999] w-[260px] bg-surface border border-border rounded-card shadow-xl overflow-hidden pointer-events-none flex flex-col"
          style={{ top: hoverPos.top, left: hoverPos.left, maxHeight: hoverPos.maxHeight }}
        >
          {node.thumbPath && !thumbError ? (
            <img
              src={`/api/drive/thumb/${node.id}`}
              alt={node.nom}
              decoding="async"
              onError={() => setThumbError(true)}
              className="w-full object-cover max-h-[160px]"
            />
          ) : isImage && !previewError ? (
            <img
              src={`/api/drive/preview/${node.id}`}
              alt={node.nom}
              decoding="async"
              onError={() => setPreviewError(true)}
              className="w-full object-cover max-h-[160px]"
            />
          ) : (
            <div className="flex items-center justify-center h-[72px] bg-background border-b border-border">
              <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={36} />
            </div>
          )}
          <div className="p-12 flex flex-col gap-6 overflow-hidden">
            <p className="text-[12px] font-medium text-text-primary break-words leading-snug">{node.nom}</p>
            <div className="flex flex-wrap items-center gap-8">
              {node.mida && <span className="text-[10px] text-text-tertiary">{formatSize(node.mida)}</span>}
              {node.updatedAt && <span className="text-[10px] text-text-tertiary">{formatRelativeDate(node.updatedAt)}</span>}
            </div>
            {node.tags && node.tags.length > 0 && (
              <div className="flex flex-wrap gap-4">
                {node.tags.slice(0, 5).map((tag, i) => (
                  <span key={`${tag}-${i}`} className="text-[9px] px-5 py-[1px] bg-brand/10 text-brand rounded-pill">{tag}</span>
                ))}
              </div>
            )}
            {node.resumIA && (
              <p className="text-[10px] text-text-secondary line-clamp-3 mt-2">{node.resumIA}</p>
            )}
          </div>
        </div>,
        document.body
      )}
    </button>
  );
}
