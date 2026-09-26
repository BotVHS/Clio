"use client";

import { useState, useRef } from "react";
import { Star, BrainCircuit, Check, Folder, User, Users, Lock, MoreVertical, Share2 } from "lucide-react";
import { DriveTypeTile, getDriveTypeVisual } from "./DriveIcon";
import { DriveTramitBadge } from "./DriveTramitSection";
import { menuRequestFrom, NODE_ACTION_BTN, NODE_ACTION_REVEAL, type DriveNode, type DriveMenuRequest } from "./DriveCard";
import { listGridCols } from "./DriveListHeader";
import { useLongPress, type LongPressPoint } from "./useLongPress";
import { DriveEstatBadge } from "./DriveEstatBadge";
import { DriveClassificacioBadge } from "./DriveClassificacioBadge";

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
  /** Mostra la columna "Propietari" (ha de coincidir amb DriveListHeader) */
  showOwner?: boolean;
  /** Accions ràpides en passar el ratolí */
  onToggleStar?: () => void;
  onShare?: () => void;
  /** Botó "⋮": obre el menú d'accions de l'element */
  onMoreActions?: (req: DriveMenuRequest) => void;
  /** Acció addicional sempre visible (p.ex. "Restaurar" a la paperera) */
  trailingAction?: React.ReactNode;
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
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

function formatFullDate(dateStr?: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("ca-ES", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function DriveListItem({
  node, selected, isSelected, onClick, onDoubleClick, onContextMenu, onSelect, onDropInto, onRenameRequest,
  onRangeSelect, onLongPress, selectionMode, locationLabel, onLocationClick,
  showOwner = false, onToggleStar, onShare, onMoreActions, trailingAction,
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

  const visual = getDriveTypeVisual(node.tipus, node.mimetype, node.nom);
  const size = node.tipus === "FITXER" ? formatSize(node.mida) : "—";
  const date = formatDate(node.updatedAt);
  const isDropTarget = isDragOver && node.tipus === "CARPETA";
  const hasActions = !!(onToggleStar || onShare || onMoreActions || trailingAction);

  const stateCls = isDropTarget
    ? "bg-brand-light ring-2 ring-inset ring-brand/50"
    : multiSelected
    ? "bg-brand-light hover:bg-[#dde9f6]"
    : selected
    ? "bg-brand-light/60 hover:bg-brand-light"
    : "bg-transparent hover:bg-background";

  return (
    <div className="group relative">
    <button
      type="button"
      data-drive-node={node.id}
      aria-pressed={selected || multiSelected}
      aria-label={`${node.nom}, ${visual.label.toLowerCase()}${node.tipus === "FITXER" && size !== "—" ? `, ${size}` : ""}${date ? `, modificat ${date}` : ""}${node.estelat ? ", destacat" : ""}${multiSelected ? ", seleccionat" : ""}`}
      onClick={handleClick}
      onDoubleClick={onDoubleClick}
      onTouchStart={longPress.onTouchStart}
      onTouchMove={longPress.onTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={longPress.onTouchCancel}
      onContextMenu={handleContextMenu}
      className={`w-full text-left grid ${listGridCols(showOwner)} items-center gap-x-12 px-12 min-h-[56px] sm:min-h-[48px] py-6 border-b border-border/70 transition-colors duration-100 select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
        isDragging ? "opacity-50" : ""
      } ${stateCls}`}
      {...dragProps}
    >
      {/* Casella (en mòbil només ocupa espai en mode selecció) */}
      <span className={`flex items-center justify-center ${multiSelected || selectionMode ? "w-[24px]" : "w-0 overflow-hidden sm:w-[24px] sm:overflow-visible"}`}>
        <span
          role="checkbox"
          aria-checked={multiSelected}
          aria-label={`Seleccionar ${node.nom}`}
          onClick={handleCheckboxClick}
          className={`flex items-center justify-center w-[24px] h-[24px] shrink-0 cursor-pointer transition-opacity duration-100 ${
            multiSelected || selectionMode ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          <span className={`flex items-center justify-center w-[18px] h-[18px] rounded-[5px] border-2 transition-colors ${
            multiSelected ? "bg-brand border-brand" : "bg-surface border-[#C5D0DC] hover:border-brand"
          }`}>
            {multiSelected && <Check size={11} className="text-white" strokeWidth={3} />}
          </span>
        </span>
      </span>

      {/* Nom (+ metadades en mòbil) */}
      <span className="flex items-center gap-12 min-w-0">
        <DriveTypeTile tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} color={node.color} size={32} />
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="flex items-center gap-6 min-w-0">
            <span
              className="text-[13px] font-medium text-text-primary truncate"
              title={node.nom}
              onDoubleClick={(e) => { e.stopPropagation(); onRenameRequest?.(node.id, node.nom); }}
            >
              {node.nom}
            </span>
            {node.estelat && <Star size={12} className="shrink-0 text-amber-400 fill-amber-400" aria-label="Destacat" />}
            {node.estat && <DriveEstatBadge nodeId={node.id} estat={node.estat} editable={node.permis !== "LECTURA"} className="shrink-0" />}
            {node.esCompartit && (
              <span className="shrink-0 inline-flex items-center gap-3 text-[10px] font-medium text-brand bg-brand-light px-6 h-[18px] rounded-pill" title="Espai Comú">
                <Users size={10} aria-hidden /> <span className="hidden sm:inline">Comú</span>
              </span>
            )}
            <DriveTramitBadge tramit={node.tramit} esPlantilla={node.esPlantilla} />
            <DriveClassificacioBadge value={node.classificacio} />
            {node.bloquejatPer && (
              <span className="shrink-0 inline-flex items-center gap-3 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-100 px-6 h-[18px] rounded-pill" title={`En edició per ${node.bloquejatPer.nom}`}>
                <Lock size={10} aria-hidden /> <span className="hidden sm:inline">En edició per {node.bloquejatPer.nom}</span>
              </span>
            )}
            {node.permis === "LECTURA" && (
              <span className="shrink-0 inline-flex items-center gap-3 text-[10px] font-medium text-text-secondary bg-background border border-border px-6 h-[18px] rounded-pill" title="Només lectura">
                <Lock size={10} aria-hidden /> <span className="hidden sm:inline">Només lectura</span>
              </span>
            )}
            {node.processatIA === "PROCESSAT" && <span className="shrink-0" title="Processat per IA"><BrainCircuit size={12} className="text-brand/60" aria-hidden /></span>}
            {node.processatIA === "PROCESSANT" && <span className="shrink-0 w-[6px] h-[6px] rounded-full bg-brand animate-pulse" title="Processant IA..." />}
          </span>
          {/* Mòbil: mida i data sota el nom */}
          <span className="sm:hidden text-[11px] text-text-tertiary truncate">
            {[node.tipus === "FITXER" ? size : null, date].filter((v) => v && v !== "—").join(" · ")}
          </span>
          {(node.owner || locationLabel) && (
            <span className={`flex items-center gap-8 min-w-0 text-[11px] text-text-tertiary ${showOwner && !locationLabel ? "md:hidden" : ""}`}>
              {node.owner && (
                <span className={`flex items-center gap-4 min-w-0 ${showOwner ? "md:hidden" : ""}`} title={`Propietari: ${node.owner.nom}`}>
                  <User size={10} className="shrink-0" aria-hidden />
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
                  className={`flex items-center gap-4 min-w-0 ${onLocationClick ? "hover:text-brand hover:underline cursor-pointer" : ""}`}
                >
                  <Folder size={10} className="shrink-0" aria-hidden />
                  <span className="truncate">{locationLabel}</span>
                </span>
              )}
            </span>
          )}
        </span>
      </span>

      {/* Propietari */}
      {showOwner && (
        <span className="hidden md:flex items-center gap-6 min-w-0 text-[12px] text-text-secondary">
          {node.owner ? (
            <>
              <span aria-hidden className="shrink-0 flex items-center justify-center w-[22px] h-[22px] rounded-full bg-brand-light text-brand text-[10px] font-semibold">
                {node.owner.nom.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="truncate" title={node.owner.nom}>{node.owner.nom}</span>
            </>
          ) : "—"}
        </span>
      )}

      {/* Modificat */}
      <span className="hidden sm:block text-[12px] text-text-secondary truncate" title={formatFullDate(node.updatedAt) || undefined}>{date || "—"}</span>

      {/* Mida */}
      <span className="hidden sm:block text-[12px] text-text-secondary text-right tabular-nums truncate">{size}</span>

      {/* Espai de la columna d'accions (els botons van fora del <button>) */}
      <span aria-hidden />
    </button>

      {hasActions && (
        <div className="absolute inset-y-0 right-8 flex items-center justify-end gap-2">
          {trailingAction}
          {onToggleStar && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleStar(); }}
              onDoubleClick={(e) => e.stopPropagation()}
              aria-label={node.estelat ? `Treure l'estrella de ${node.nom}` : `Destacar ${node.nom}`}
              title={node.estelat ? "Treure estrella (S)" : "Destacar (S)"}
              className={`${NODE_ACTION_BTN} hidden lg:inline-flex lg:[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
            >
              <Star size={15} aria-hidden className={node.estelat ? "text-amber-400 fill-amber-400" : ""} />
            </button>
          )}
          {onShare && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onShare(); }}
              onDoubleClick={(e) => e.stopPropagation()}
              aria-label={`Compartir ${node.nom}`}
              title="Compartir"
              className={`${NODE_ACTION_BTN} hidden lg:inline-flex lg:[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
            >
              <Share2 size={15} aria-hidden />
            </button>
          )}
          {onMoreActions && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onMoreActions(menuRequestFrom(e.currentTarget)); }}
              onDoubleClick={(e) => e.stopPropagation()}
              aria-label={`Més accions per a ${node.nom}`}
              aria-haspopup="menu"
              title="Més accions"
              className={`${NODE_ACTION_BTN} ${multiSelected || selected ? "" : NODE_ACTION_REVEAL}`}
            >
              <MoreVertical size={16} aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
