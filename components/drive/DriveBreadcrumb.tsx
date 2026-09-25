"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Home, MoreHorizontal, Folder } from "lucide-react";

export interface BreadcrumbItem {
  id: string | null;
  nom: string;
}

interface DriveBreadcrumbProps {
  items: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
  /** Etiqueta de l'arrel (p.ex. "Els meus arxius" o "Espai Comú") */
  rootLabel?: string;
  /** Deixar anar un element del Drive sobre una carpeta de la ruta (moure-hi) */
  onDropNode?: (draggedNodeId: string, targetFolderId: string) => void;
}

/** Nombre d'elements finals que es mostren sempre; la resta es plega a "…" */
const VISIBLE_TAIL = 2;

function isInternalDrag(e: React.DragEvent) {
  return Array.from(e.dataTransfer.types).some((t) => t.toLowerCase() === "nodeid");
}

const CRUMB_BTN =
  "inline-flex items-center gap-6 h-[32px] px-8 rounded-small text-[14px] text-text-secondary hover:text-text-primary hover:bg-background " +
  "transition-colors min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";

export function DriveBreadcrumb({ items, onNavigate, rootLabel = "Arrel", onDropNode }: DriveBreadcrumbProps) {
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const overflowRef = useRef<HTMLDivElement>(null);

  const collapsed = items.length > VISIBLE_TAIL + 1;
  const hidden = collapsed ? items.slice(0, items.length - VISIBLE_TAIL) : [];
  const visible = collapsed ? items.slice(items.length - VISIBLE_TAIL) : items;

  useEffect(() => {
    if (!overflowOpen) return;
    function onDown(e: MouseEvent) {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) setOverflowOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.stopPropagation(); setOverflowOpen(false); }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [overflowOpen]);

  // Tanca el desplegable en canviar de carpeta
  useEffect(() => { setOverflowOpen(false); }, [items.length]);

  /** Propietats de destí de drop per a una carpeta de la ruta (no per a la carpeta actual) */
  function dropProps(id: string | null, isCurrent: boolean) {
    if (!onDropNode || !id || isCurrent) return {};
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!isInternalDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dropTarget !== id) setDropTarget(id);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDropTarget(null);
      },
      onDrop: (e: React.DragEvent) => {
        setDropTarget(null);
        const dragged = e.dataTransfer.getData("nodeId");
        if (!dragged) return;
        e.preventDefault();
        e.stopPropagation();
        if (dragged !== id) onDropNode(dragged, id);
      },
    };
  }

  const dropCls = (id: string | null) =>
    dropTarget && dropTarget === id ? "!bg-brand-light !text-brand ring-2 ring-brand/40" : "";

  const atRoot = items.length === 0;

  return (
    <nav aria-label="Ruta de carpetes" className="flex items-center min-w-0">
      <ol className="flex items-center gap-2 min-w-0">
        <li className="flex items-center min-w-0 shrink-0">
          {atRoot ? (
            <span aria-current="page" className="inline-flex items-center gap-8 h-[32px] px-8 text-[16px] font-semibold text-text-primary min-w-0">
              <Home size={16} className="text-text-tertiary shrink-0" aria-hidden />
              <span className="truncate">{rootLabel}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(null)}
              title={rootLabel}
              className={`${CRUMB_BTN} shrink-0`}
            >
              <Home size={15} className="shrink-0" aria-hidden />
              <span className="hidden sm:inline truncate max-w-[160px]">{rootLabel}</span>
              <span className="sr-only sm:hidden">{rootLabel}</span>
            </button>
          )}
        </li>

        {collapsed && (
          <li className="flex items-center shrink-0">
            <ChevronRight size={14} className="text-text-tertiary shrink-0" aria-hidden />
            <div ref={overflowRef} className="relative">
              <button
                type="button"
                onClick={() => setOverflowOpen((v) => !v)}
                aria-label={`Mostrar ${hidden.length} carpetes amagades de la ruta`}
                aria-haspopup="menu"
                aria-expanded={overflowOpen}
                title="Carpetes anteriors"
                className={`${CRUMB_BTN} px-6`}
              >
                <MoreHorizontal size={16} aria-hidden />
              </button>
              {overflowOpen && (
                <div
                  role="menu"
                  aria-label="Carpetes anteriors"
                  className="absolute left-0 top-full mt-4 z-50 min-w-[200px] max-w-[280px] py-4 bg-surface border border-border rounded-card shadow-card-hover animate-slide-up"
                >
                  {hidden.map((item, i) => (
                    <button
                      key={`${item.id ?? "root"}-${i}`}
                      type="button"
                      role="menuitem"
                      onClick={() => { setOverflowOpen(false); onNavigate(item.id); }}
                      {...dropProps(item.id, false)}
                      title={item.nom}
                      className={`w-full flex items-center gap-8 px-12 min-h-[40px] text-left text-[13px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:bg-background ${dropCls(item.id)}`}
                      style={{ paddingLeft: 12 + Math.min(i, 4) * 8 }}
                    >
                      <Folder size={14} className="shrink-0 text-text-tertiary" aria-hidden />
                      <span className="truncate">{item.nom}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </li>
        )}

        {visible.map((item, i) => {
          const isLast = i === visible.length - 1;
          return (
            <li key={`${item.id ?? "root"}-${i}`} className="flex items-center min-w-0">
              <ChevronRight size={14} className="text-text-tertiary shrink-0" aria-hidden />
              {isLast ? (
                <span
                  aria-current="page"
                  className="inline-flex items-center h-[32px] px-8 text-[16px] font-semibold text-text-primary truncate max-w-[180px] sm:max-w-[280px]"
                  title={item.nom}
                >
                  <span className="truncate">{item.nom}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  title={item.nom}
                  {...dropProps(item.id, false)}
                  className={`${CRUMB_BTN} ${dropCls(item.id)}`}
                >
                  <span className="truncate max-w-[90px] sm:max-w-[160px]">{item.nom}</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
