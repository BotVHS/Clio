"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, Pencil, Trash2, Star, RefreshCw, Info, Share2, FolderInput, Palette, Copy, RotateCcw, CheckSquare, FolderOpen } from "lucide-react";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";

const FOLDER_COLORS = [
  { label: "Gris", value: null },
  { label: "Blau", value: "#3b82f6" },
  { label: "Verd", value: "#22c55e" },
  { label: "Groc", value: "#f59e0b" },
  { label: "Taronja", value: "#f97316" },
  { label: "Vermell", value: "#ef4444" },
  { label: "Lila", value: "#a855f7" },
  { label: "Rosa", value: "#ec4899" },
];

interface DriveContextMenuProps {
  node: DriveNode;
  x: number;
  y: number;
  onClose: () => void;
  onInfo?: () => void;
  /** Sense aquesta prop (p.ex. element de només lectura) no es mostra "Reanomenar" */
  onRename?: () => void;
  /** Sense aquesta prop no es mostra "Eliminar" */
  onDelete?: () => void;
  onToggleStar?: () => void;
  onShare?: () => void;
  onReprocessIA?: () => void;
  onMove?: () => void;
  onColorChange?: (id: string, color: string | null) => void;
  onDuplicate?: () => void;
  /** Si es passa, el menú entra en mode paperera: només Restaurar + Eliminar definitivament */
  onRestore?: () => void;
  /** Entra en mode selecció amb aquest element (mòbil) */
  onSelect?: () => void;
  /** Obre la carpeta que conté l'element (vista Recent) */
  onShowInFolder?: () => void;
  /** "sheet": full inferior a pantalla completa (mòbil, pulsació llarga) */
  variant?: "popover" | "sheet";
}

export function DriveContextMenu({
  node,
  x,
  y,
  onClose,
  onInfo,
  onRename,
  onDelete,
  onToggleStar,
  onShare,
  onReprocessIA,
  onMove,
  onColorChange,
  onDuplicate,
  onRestore,
  onSelect,
  onShowInFolder,
  variant = "popover",
}: DriveContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: y, left: x });
  const inTrash = !!onRestore;
  const isSheet = variant === "sheet";

  // Tanca amb clic fora, Esc, scroll o redimensionament
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function handleScroll(e: Event) {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onClose();
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    // En mòbil, amagar la barra d'adreces redimensiona la finestra: el full inferior no es tanca
    if (!isSheet) window.addEventListener("resize", onClose);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
      if (!isSheet) window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose, isSheet]);

  // Ajusta la posició segons la mida real del menú perquè no surti de la pantalla
  // (també quan s'obre el selector de colors i el menú creix)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isSheet) return;
    const margin = 8;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (left + width > vw - margin) left = Math.max(margin, x - width);
    if (top + height > vh - margin) top = Math.max(margin, vh - height - margin);
    left = Math.max(margin, Math.min(left, vw - width - margin));
    setPos({ top, left });
  }, [x, y, showColorPicker, node.id, isSheet]);

  const style: React.CSSProperties = {
    position: "fixed",
    zIndex: 1000,
    top: pos.top,
    left: pos.left,
    maxHeight: "calc(100vh - 16px)",
    overflowY: "auto",
  };

  // Els elements del full inferior són més alts per facilitar el toc
  const itemCls = isSheet
    ? "w-full flex items-center gap-12 px-16 py-12 text-[14px] text-text-secondary active:bg-background transition-colors"
    : "w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors";
  const dangerCls = isSheet
    ? "w-full flex items-center gap-12 px-16 py-12 text-[14px] text-red-500 active:bg-red-50 transition-colors"
    : "w-full flex items-center gap-8 px-12 py-8 text-[12px] text-red-500 hover:bg-red-50 transition-colors";
  const iconSize = isSheet ? 16 : 13;
  const divider = <div className="h-px bg-border mx-8 my-4" />;

  function wrap(children: React.ReactNode) {
    if (isSheet) {
      return (
        <div className="fixed inset-0 z-[1000] flex flex-col justify-end" onContextMenu={(e) => e.preventDefault()}>
          {/* Fons: el clic fora el gestiona el listener de mousedown */}
          <div className="absolute inset-0 bg-black/40" aria-hidden />
          <div
            ref={ref}
            role="menu"
            aria-label={`Accions per a ${node.nom}`}
            className="relative bg-surface rounded-t-2xl shadow-2xl max-h-[80vh] overflow-y-auto pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            <div className="flex justify-center pt-8 pb-4" aria-hidden>
              <span className="w-[36px] h-[4px] rounded-full bg-border" />
            </div>
            <div className="flex items-center gap-10 px-16 py-10 border-b border-border">
              <DriveIcon tipus={node.tipus} mimetype={node.mimetype} size={20}
                style={node.color && node.tipus === "CARPETA" ? { color: node.color } : undefined} />
              <p className="flex-1 min-w-0 text-[14px] font-medium text-text-primary truncate">{node.nom}</p>
            </div>
            <div className="py-4">{children}</div>
          </div>
        </div>
      );
    }
    return (
      <div
        ref={ref}
        role="menu"
        style={style}
        className="bg-surface border border-border rounded-card shadow-card-hover py-4 min-w-[190px]"
        onContextMenu={(e) => e.preventDefault()}
      >
        {children}
      </div>
    );
  }

  if (inTrash) {
    return wrap(
      <>
        <button role="menuitem" onClick={() => { onRestore?.(); onClose(); }} className={itemCls}>
          <RotateCcw size={iconSize} />
          Restaurar
        </button>
        {onSelect && (
          <button role="menuitem" onClick={() => { onSelect(); onClose(); }} className={itemCls}>
            <CheckSquare size={iconSize} />
            Seleccionar
          </button>
        )}
        {onDelete && (
          <>
            {divider}
            <button role="menuitem" onClick={() => { onDelete(); onClose(); }} className={dangerCls}>
              <Trash2 size={iconSize} />
              Eliminar definitivament
            </button>
          </>
        )}
      </>
    );
  }

  return wrap(
    <>
      {/* Seleccionar (mòbil: entra en mode selecció) */}
      {onSelect && (
        <button role="menuitem" onClick={() => { onSelect(); onClose(); }} className={itemCls}>
          <CheckSquare size={iconSize} />
          Seleccionar
        </button>
      )}

      {/* Info (mostra el panell lateral) */}
      {onInfo && (
        <button role="menuitem" onClick={() => { onInfo(); onClose(); }} className={itemCls}>
          <Info size={iconSize} />
          Info
        </button>
      )}

      {/* Mostrar a la carpeta */}
      {onShowInFolder && (
        <button role="menuitem" onClick={() => { onShowInFolder(); onClose(); }} className={itemCls}>
          <FolderOpen size={iconSize} />
          Mostrar a la carpeta
        </button>
      )}

      {/* Descarregar */}
      {node.tipus === "FITXER" && (
        <button role="menuitem" onClick={() => { window.open(`/api/drive/download/${node.id}`); onClose(); }} className={itemCls}>
          <Download size={iconSize} />
          Descarregar
        </button>
      )}

      {divider}

      {/* Reanomenar */}
      {onRename && (
        <button role="menuitem" onClick={() => { onRename(); onClose(); }} className={itemCls}>
          <Pencil size={iconSize} />
          Reanomenar
        </button>
      )}

      {/* Moure a... */}
      {onMove && (
        <button role="menuitem" onClick={() => { onMove(); onClose(); }} className={itemCls}>
          <FolderInput size={iconSize} />
          Moure a...
        </button>
      )}

      {/* Duplicar */}
      {node.tipus === "FITXER" && onDuplicate && (
        <button role="menuitem" onClick={() => { onDuplicate(); onClose(); }} className={itemCls}>
          <Copy size={iconSize} />
          Duplicar
        </button>
      )}

      {/* Destacar */}
      {onToggleStar && (
        <button role="menuitem" onClick={() => { onToggleStar(); onClose(); }} className={itemCls}>
          <Star size={iconSize} className={node.estelat ? "text-yellow-400 fill-yellow-400" : ""} />
          {node.estelat ? "Treure estrella" : "Destacar"}
        </button>
      )}

      {/* Color de carpeta */}
      {node.tipus === "CARPETA" && onColorChange && (
        <div>
          <button role="menuitem" onClick={() => setShowColorPicker((v) => !v)} className={itemCls} aria-expanded={showColorPicker}>
            <Palette size={iconSize} />
            Color de carpeta
          </button>
          {showColorPicker && (
            <div className={`flex flex-wrap gap-6 ${isSheet ? "px-16 pb-12" : "px-12 pb-8"}`}>
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c.label}
                  title={c.label}
                  aria-label={`Color ${c.label}`}
                  onClick={() => { onColorChange(node.id, c.value); onClose(); }}
                  className={`${isSheet ? "w-[28px] h-[28px]" : "w-[20px] h-[20px]"} rounded-full border-2 transition-transform hover:scale-110 ${
                    c.value === null ? "bg-gray-300 border-gray-400" : "border-white shadow"
                  } ${(node.color ?? null) === c.value ? "ring-2 ring-offset-1 ring-gray-500" : ""}`}
                  style={c.value ? { backgroundColor: c.value } : undefined}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compartir amb */}
      {onShare && (
        <button role="menuitem" onClick={() => { onShare(); onClose(); }} className={itemCls}>
          <Share2 size={iconSize} />
          Compartir amb...
        </button>
      )}

      {((node.tipus === "FITXER" && onReprocessIA) || onDelete) && divider}

      {/* Reprocessar IA */}
      {node.tipus === "FITXER" && onReprocessIA && (
        <button role="menuitem" onClick={() => { onReprocessIA(); onClose(); }} className={itemCls}>
          <RefreshCw size={iconSize} />
          Reprocessar IA
        </button>
      )}

      {/* Eliminar */}
      {onDelete && (
        <button role="menuitem" onClick={() => { onDelete(); onClose(); }} className={dangerCls}>
          <Trash2 size={iconSize} />
          Eliminar
        </button>
      )}
    </>
  );
}
