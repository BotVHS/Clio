"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Star, BrainCircuit, Check, Folder, User, Users, Lock, MoreVertical, Droplets } from "lucide-react";
import { DriveIcon, DriveTypeTile, getDriveTypeVisual } from "./DriveIcon";
import { DriveTramitBadge } from "./DriveTramitSection";
import { useLongPress, type LongPressPoint } from "./useLongPress";
import { DriveEstatBadge } from "./DriveEstatBadge";
import { DriveClassificacioBadge } from "./DriveClassificacioBadge";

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
  /** Etiquetes suggerides per la IA pendents d'acceptar/rebutjar */
  tagsSuggerits?: string[];
  /** Carpeta destí suggerida per la IA */
  carpetaSuggeridaId?: string | null;
  /** Carpeta pare (vista Recent) */
  parent?: { id: string; nom: string } | null;
  /** Propietari (vista "Compartit amb mi") */
  owner?: { id: string; nom: string } | null;
  /** Permís rebut (vista "Compartit amb mi") */
  permis?: "LECTURA" | "ESCRIPTURA";
  /** Qui l'està editant ara mateix (bloqueig d'edició viu) */
  bloquejatPer?: { id: string; nom: string } | null;
  /** Estat del document (flux de revisió) */
  estat?: "ESBORRANY" | "REVISIO" | "APROVAT" | "ARXIVAT" | null;
  /** Capa parlamentària: plantilla i tràmit (vegeu DriveTramitSection) */
  esPlantilla?: boolean;
  tramit?: { tipus: string; estat: string } | null;
  /** Etiqueta de confidencialitat explícita (null = hereta). Vegeu lib/drive-classificacio.ts */
  classificacio?: string | null;
  /** Marca d'aigua activa al propi node (vegeu DriveMarcaAiguaToggle) */
  marcaAigua?: boolean;
}

/** Petició d'obrir el menú d'accions des del botó "⋮" d'una targeta o fila */
export interface DriveMenuRequest {
  x: number;
  y: number;
  /** Cert en pantalles tàctils: el menú s'ha de mostrar com a full inferior */
  sheet: boolean;
}

/** Calcula on obrir el menú a partir del botó "⋮" (sota el botó, alineat a la dreta) */
export function menuRequestFrom(el: HTMLElement): DriveMenuRequest {
  const r = el.getBoundingClientRect();
  const coarse = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  // El menú fa ~240px d'ample: s'obre alineat a la dreta del botó
  return { x: Math.max(8, r.right - 240), y: r.bottom + 4, sheet: coarse };
}

/** Classes compartides del botó "⋮" i de les accions ràpides en passar el ratolí */
export const NODE_ACTION_BTN =
  "inline-flex items-center justify-center w-[36px] h-[36px] sm:w-[30px] sm:h-[30px] rounded-full text-text-tertiary " +
  "hover:text-text-primary hover:bg-black/5 active:bg-black/10 transition-colors " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";

/** Amaga una acció fins al hover/focus només en escriptori amb ratolí (en tàctil sempre visible) */
export const NODE_ACTION_REVEAL =
  "lg:[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100";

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
  /** Botó "⋮": obre el menú d'accions de l'element */
  onMoreActions?: (req: DriveMenuRequest) => void;
  /** Acció addicional sempre visible (p.ex. "Restaurar" a la paperera) */
  trailingAction?: React.ReactNode;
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
  onRangeSelect, onLongPress, selectionMode, locationLabel, onLocationClick, onMoreActions, trailingAction,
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

  const folderColor = node.tipus === "CARPETA" ? node.color ?? null : null;
  const visual = getDriveTypeVisual(node.tipus, node.mimetype, node.nom);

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
  const showThumb = node.tipus === "FITXER" && !!node.thumbPath && !thumbError;
  const showPreviewImg = !showThumb && node.tipus === "FITXER" && !!isImage && !previewError;
  const hasImage = showThumb || showPreviewImg;
  const isDropTarget = isDragOver && node.tipus === "CARPETA";
  const ext = node.tipus === "FITXER" ? (node.nom.includes(".") ? node.nom.split(".").pop()?.slice(0, 5).toUpperCase() : undefined) : undefined;

  const meta: string[] = [];
  if (node.tipus === "FITXER") { const s = formatSize(node.mida); if (s) meta.push(s); }
  if (node.tipus === "CARPETA" && node._count?.fills !== undefined) meta.push(`${node._count.fills} element${node._count.fills !== 1 ? "s" : ""}`);
  if (node.updatedAt) { const d = formatRelativeDate(node.updatedAt); if (d) meta.push(d); }

  const stateCls = isDropTarget
    ? "border-brand ring-2 ring-brand/40 bg-brand-light scale-[1.02] shadow-card-hover"
    : multiSelected
    ? "border-brand ring-2 ring-brand/30 bg-brand-light shadow-card"
    : selected
    ? "border-brand/50 ring-1 ring-brand/25 bg-brand-light/40 shadow-card"
    : "border-border bg-surface shadow-card hover:shadow-card-hover hover:-translate-y-[1px] hover:border-[#D5DDE7]";

  return (
    <div className="group relative">
    <button
      ref={cardRef}
      type="button"
      data-drive-node={node.id}
      aria-pressed={selected || multiSelected}
      aria-label={`${node.nom}, ${visual.label.toLowerCase()}${meta.length ? `, ${meta.join(", ")}` : ""}${node.estelat ? ", destacat" : ""}${multiSelected ? ", seleccionat" : ""}`}
      title={node.tipus === "CARPETA" ? node.nom : undefined}
      onClick={handleClick}
      onDoubleClick={onDoubleClick}
      onTouchStart={longPress.onTouchStart}
      onTouchMove={longPress.onTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={longPress.onTouchCancel}
      onContextMenu={handleContextMenu}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full text-left flex flex-col rounded-card border overflow-hidden transition-[box-shadow,transform,border-color,background-color] duration-150 select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
        isDragging ? "opacity-50" : ""
      } ${stateCls}`}
      {...dragProps}
    >
      {/* Miniatura o rajola de tipus (mateixa proporció per a tots els elements) */}
      <div
        className={`relative w-full aspect-[4/3] flex items-center justify-center overflow-hidden ${
          hasImage ? "bg-background" : folderColor ? "" : visual.bg
        }`}
        style={!hasImage && folderColor ? { backgroundColor: `${folderColor}14` } : undefined}
      >
        {showThumb ? (
          <img
            src={`/api/drive/thumb/${node.id}`}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setThumbError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : showPreviewImg ? (
          <img
            src={`/api/drive/preview/${node.id}`}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setPreviewError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : node.tipus === "CARPETA" ? (
          <Folder
            size={52}
            strokeWidth={1.5}
            aria-hidden
            className={folderColor ? "" : "text-amber-400"}
            style={folderColor ? { color: folderColor } : undefined}
            fill="currentColor"
            fillOpacity={0.22}
          />
        ) : (
          <span className="relative flex flex-col items-center gap-6">
            <visual.Icon size={40} strokeWidth={1.5} aria-hidden className={visual.text} />
            {ext && ext.length <= 5 && (
              <span className={`text-[10px] font-semibold tracking-[0.5px] ${visual.text} opacity-80`}>{ext}</span>
            )}
          </span>
        )}

        {/* Insígnies: estrella, compartit, només lectura, IA */}
        <div className="absolute top-8 right-8 flex items-center gap-4">
          {isProcessing && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Processant IA...">
              <span className="w-[7px] h-[7px] rounded-full bg-brand animate-pulse" />
            </span>
          )}
          {isProcessed && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Processat per IA">
              <BrainCircuit size={12} className="text-brand" aria-hidden />
            </span>
          )}
          {node.esCompartit && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Espai Comú">
              <Users size={11} className="text-brand" aria-hidden />
            </span>
          )}
          <DriveTramitBadge tramit={node.tramit} esPlantilla={node.esPlantilla} compact />
          <DriveClassificacioBadge value={node.classificacio} compact />
          {node.bloquejatPer && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-amber-50 shadow-sm" title={`En edició per ${node.bloquejatPer.nom}`}>
              <Lock size={11} className="text-amber-700" aria-label={`En edició per ${node.bloquejatPer.nom}`} />
            </span>
          )}
          {node.marcaAigua && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Marca d'aigua">
              <Droplets size={11} className="text-brand" aria-label="Marca d'aigua" />
            </span>
          )}
          {node.permis === "LECTURA" && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Només lectura">
              <Lock size={11} className="text-text-secondary" aria-hidden />
            </span>
          )}
          {node.estelat && (
            <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-surface/90 shadow-sm" title="Destacat">
              <Star size={12} className="text-amber-400 fill-amber-400" aria-hidden />
            </span>
          )}
        </div>
      </div>

      {/* Peu: nom i metadades */}
      <div className={`flex items-start gap-8 px-10 pt-9 pb-10 min-w-0 border-t ${multiSelected || selected ? "border-brand/15" : "border-border"} ${onMoreActions ? "pr-36" : ""}`}>
        <DriveTypeTile tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} color={folderColor} size={20} className="mt-[1px] rounded-[5px]" />
        <div className="min-w-0 flex-1">
          <p
            className="text-[13px] font-medium leading-[20px] text-text-primary truncate"
            onDoubleClick={(e) => { e.stopPropagation(); onRenameRequest?.(node.id, node.nom); }}
          >
            {node.nom}
          </p>
          {meta.length > 0 && (
            <p className="text-[11px] leading-[16px] text-text-tertiary truncate">{meta.join(" · ")}</p>
          )}
          {node.estat && <DriveEstatBadge nodeId={node.id} estat={node.estat} editable={node.permis !== "LECTURA"} className="mt-2" />}
          {node.owner && (
            <p className="flex items-center gap-4 mt-2 text-[11px] text-text-tertiary min-w-0" title={`Propietari: ${node.owner.nom}`}>
              <User size={10} className="shrink-0" aria-hidden />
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
              className={`flex items-center gap-4 mt-2 text-[11px] text-text-tertiary min-w-0 max-w-full ${onLocationClick ? "hover:text-brand hover:underline cursor-pointer" : ""}`}
            >
              <Folder size={10} className="shrink-0" aria-hidden />
              <span className="truncate">{locationLabel}</span>
            </span>
          )}
        </div>
      </div>

      {/* Casella de selecció: visible en passar el ratolí, en mode selecció o si està seleccionat */}
      <div
        role="checkbox"
        aria-checked={multiSelected}
        aria-label={`Seleccionar ${node.nom}`}
        onClick={handleCheckboxClick}
        className={`absolute top-6 left-6 z-10 flex items-center justify-center w-[28px] h-[28px] cursor-pointer transition-opacity duration-100 ${
          multiSelected || selectionMode ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <span className={`flex items-center justify-center w-[20px] h-[20px] rounded-full border-2 shadow-sm transition-colors ${
          multiSelected ? "bg-brand border-brand" : "bg-white/95 border-[#C5D0DC] hover:border-brand"
        }`}>
          {multiSelected && <Check size={12} className="text-white" strokeWidth={3} />}
        </span>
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
              <DriveIcon tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} size={36} />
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

      {/* Accions (fora del <button> principal per no niuar elements interactius) */}
      {(onMoreActions || trailingAction) && (
        <div className="absolute bottom-6 right-4 flex items-center gap-2">
          {trailingAction}
          {onMoreActions && (
            <button
              type="button"
              aria-label={`Més accions per a ${node.nom}`}
              aria-haspopup="menu"
              title="Més accions"
              onClick={(e) => { e.stopPropagation(); handleMouseLeave(); onMoreActions(menuRequestFrom(e.currentTarget)); }}
              onDoubleClick={(e) => e.stopPropagation()}
              className={`${NODE_ACTION_BTN} bg-surface/0 ${multiSelected || selected ? "" : NODE_ACTION_REVEAL}`}
            >
              <MoreVertical size={16} aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
