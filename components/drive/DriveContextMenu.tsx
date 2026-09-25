"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, Pencil, Trash2, Star, RefreshCw, Info, Share2, FolderInput, Palette, Copy, RotateCcw } from "lucide-react";
import type { DriveNode } from "./DriveCard";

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
  onRename: () => void;
  onDelete: () => void;
  onToggleStar: () => void;
  onShare?: () => void;
  onReprocessIA?: () => void;
  onMove?: () => void;
  onColorChange?: (id: string, color: string | null) => void;
  onDuplicate?: () => void;
  /** Si es passa, el menú entra en mode paperera: només Restaurar + Eliminar definitivament */
  onRestore?: () => void;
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
}: DriveContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: y, left: x });
  const inTrash = !!onRestore;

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
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose]);

  // Ajusta la posició segons la mida real del menú perquè no surti de la pantalla
  // (també quan s'obre el selector de colors i el menú creix)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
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
  }, [x, y, showColorPicker, node.id]);

  const style: React.CSSProperties = {
    position: "fixed",
    zIndex: 1000,
    top: pos.top,
    left: pos.left,
    maxHeight: "calc(100vh - 16px)",
    overflowY: "auto",
  };

  if (inTrash) {
    return (
      <div
        ref={ref}
        role="menu"
        style={style}
        className="bg-surface border border-border rounded-card shadow-card-hover py-4 min-w-[190px]"
        onContextMenu={(e) => e.preventDefault()}
      >
        <button
          role="menuitem"
          onClick={() => { onRestore?.(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <RotateCcw size={13} />
          Restaurar
        </button>
        <div className="h-px bg-border mx-8 my-4" />
        <button
          role="menuitem"
          onClick={() => { onDelete(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-red-500 hover:bg-red-50 transition-colors"
        >
          <Trash2 size={13} />
          Eliminar definitivament
        </button>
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
      {/* Info (mostra el panell lateral) */}
      {onInfo && (
        <button
          onClick={() => { onInfo(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <Info size={13} />
          Info
        </button>
      )}

      {/* Descarregar */}
      {node.tipus === "FITXER" && (
        <button
          onClick={() => { window.open(`/api/drive/download/${node.id}`); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <Download size={13} />
          Descarregar
        </button>
      )}

      <div className="h-px bg-border mx-8 my-4" />

      {/* Reanomenar */}
      <button
        onClick={() => { onRename(); onClose(); }}
        className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
      >
        <Pencil size={13} />
        Reanomenar
      </button>

      {/* Moure a... */}
      {onMove && (
        <button
          onClick={() => { onMove(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <FolderInput size={13} />
          Moure a...
        </button>
      )}

      {/* Duplicar */}
      {node.tipus === "FITXER" && onDuplicate && (
        <button
          onClick={() => { onDuplicate(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <Copy size={13} />
          Duplicar
        </button>
      )}

      {/* Destacar */}
      <button
        onClick={() => { onToggleStar(); onClose(); }}
        className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
      >
        <Star size={13} className={node.estelat ? "text-yellow-400 fill-yellow-400" : ""} />
        {node.estelat ? "Treure estrella" : "Destacar"}
      </button>

      {/* Color de carpeta */}
      {node.tipus === "CARPETA" && onColorChange && (
        <div>
          <button
            onClick={() => setShowColorPicker((v) => !v)}
            className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
          >
            <Palette size={13} />
            Color de carpeta
          </button>
          {showColorPicker && (
            <div className="flex flex-wrap gap-6 px-12 pb-8">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c.label}
                  title={c.label}
                  aria-label={`Color ${c.label}`}
                  onClick={() => { onColorChange(node.id, c.value); onClose(); }}
                  className={`w-[20px] h-[20px] rounded-full border-2 transition-transform hover:scale-110 ${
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
        <button
          onClick={() => { onShare(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <Share2 size={13} />
          Compartir amb...
        </button>
      )}

      <div className="h-px bg-border mx-8 my-4" />

      {/* Reprocessar IA */}
      {node.tipus === "FITXER" && onReprocessIA && (
        <button
          onClick={() => { onReprocessIA(); onClose(); }}
          className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <RefreshCw size={13} />
          Reprocessar IA
        </button>
      )}

      {/* Eliminar */}
      <button
        onClick={() => { onDelete(); onClose(); }}
        className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-red-500 hover:bg-red-50 transition-colors"
      >
        <Trash2 size={13} />
        Eliminar
      </button>
    </div>
  );
}
