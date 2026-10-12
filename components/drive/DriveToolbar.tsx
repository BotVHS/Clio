"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Search, Upload, FolderPlus, FolderUp, LayoutGrid, List, SquareKanban, Menu, X, FileDown, Plus, ChevronDown,
  ArrowUpDown, Check, Folder, Image as ImageIcon, Video, Music, FileText, FileSpreadsheet, Files,
  Sparkles, Presentation,
} from "lucide-react";
import type { BreadcrumbItem } from "./DriveBreadcrumb";
import { DriveBreadcrumb } from "./DriveBreadcrumb";
import { DriveArgumentariButton } from "./DriveArgumentariDialog";

interface DriveToolbarProps {
  breadcrumb: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
  viewMode: "grid" | "list" | "kanban";
  onViewModeChange: (mode: "grid" | "list" | "kanban") => void;
  onUpload: () => void;
  onNewFolder: () => void;
  /** Pujar una carpeta sencera (opció del menú "Nou") */
  onUploadFolder?: () => void;
  onSearch: (q: string) => void;
  searchQuery: string;
  canUpload?: boolean;
  onMenuToggle?: () => void;
  // Filter props
  activeFilter?: string;
  onFilterChange?: (f: string) => void;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  onSortChange?: (by: string, dir: "asc" | "desc") => void;
  searchScope?: "all" | "current";
  onSearchScopeChange?: (s: "all" | "current") => void;
  onExportCsv?: () => void;
  /** Etiqueta de l'arrel de la ruta (depèn de la vista) */
  rootLabel?: string;
  /** Referència al camp de cerca (drecera "/") */
  searchInputRef?: React.Ref<HTMLInputElement>;
  /** Si es passa, "Pujar" i "Nova carpeta" es mostren desactivats amb aquest motiu */
  createDisabledReason?: string;
  /** Deixar anar un element sobre una carpeta de la ruta */
  onBreadcrumbDrop?: (draggedNodeId: string, targetFolderId: string) => void;
  /** Preguntes IA sobre la carpeta actual (només es passa quan la vista és dins d'una carpeta) */
  onAskFolder?: () => void;
  /** Carpeta per a "Genera argumentari" (null/undefined = no es mostra) */
  argumentariCarpetaId?: string | null;
  /** "Nou des de plantilla" (menú "Nou") */
  onNewFromTemplate?: () => void;
  /** Document ofimàtic en blanc (menú "Nou"): obre l'editor */
  onNewDocument?: (format: "docx" | "xlsx" | "pptx" | "odt" | "ods") => void;
  /**
   * Amplada reduïda (p.ex. amb el panell de detalls obert a la dreta): s'amaguen els elements
   * secundaris de la fila de cerca perquè el camp de text no quedi aixafat a zero.
   */
  compact?: boolean;
}

const FILTER_OPTIONS: { value: string; label: string; icon: React.ElementType }[] = [
  { value: "all", label: "Tots", icon: Files },
  { value: "folder", label: "Carpetes", icon: Folder },
  { value: "doc", label: "Documents", icon: FileText },
  { value: "pdf", label: "PDFs", icon: FileText },
  { value: "sheet", label: "Fulls de càlcul", icon: FileSpreadsheet },
  { value: "image", label: "Imatges", icon: ImageIcon },
  { value: "video", label: "Vídeos", icon: Video },
  { value: "audio", label: "Àudio", icon: Music },
];

const SORT_FIELDS: { by: string; label: string; short: string; defaultDir: "asc" | "desc"; asc: string; desc: string }[] = [
  { by: "name", label: "Nom", short: "Nom", defaultDir: "asc", asc: "De la A a la Z", desc: "De la Z a la A" },
  { by: "date", label: "Data de modificació", short: "Modificat", defaultDir: "desc", asc: "Més antic primer", desc: "Més recent primer" },
  { by: "size", label: "Mida", short: "Mida", defaultDir: "desc", asc: "Més petit primer", desc: "Més gran primer" },
];

const ICON_BTN =
  "inline-flex items-center justify-center w-[40px] h-[40px] shrink-0 rounded-small text-text-secondary " +
  "hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";

const MENU_ITEM =
  "w-full flex items-center gap-10 px-12 min-h-[44px] sm:min-h-[36px] text-left text-[13px] text-text-primary " +
  "hover:bg-background focus:bg-background focus:outline-none transition-colors disabled:opacity-50 disabled:pointer-events-none";

/** Desplegable simple: tanca amb clic fora / Esc i permet navegar amb fletxes */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        (rootRef.current?.querySelector("[aria-haspopup]") as HTMLElement | null)?.focus();
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    // Enfoca el primer element (o el marcat) en obrir
    requestAnimationFrame(() => {
      const items = menuRef.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])");
      const checked = menuRef.current?.querySelector<HTMLElement>("[aria-checked=true]");
      (checked ?? items?.[0])?.focus({ preventScroll: true });
    });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])") ?? []);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (idx + 1) % items.length;
    else if (e.key === "ArrowUp") next = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") { setOpen(false); return; }
    if (next >= 0) { e.preventDefault(); e.stopPropagation(); items[next].focus(); }
  }

  return { open, setOpen, rootRef, menuRef, onMenuKeyDown };
}

function MenuPanel({
  open, menuRef, onKeyDown, label, align = "left", children,
}: {
  open: boolean;
  menuRef: React.RefObject<HTMLDivElement>;
  onKeyDown: (e: React.KeyboardEvent) => void;
  label: string;
  align?: "left" | "right";
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          initial={reduce ? false : { opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className={`absolute top-full mt-6 z-50 min-w-[220px] py-6 bg-surface border border-border rounded-card shadow-card-hover ${
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
          }`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="ml-auto hidden sm:inline-flex items-center justify-center min-w-[20px] h-[20px] px-5 rounded-[5px] border border-border bg-background text-[10px] font-sans font-medium text-text-tertiary">
      {children}
    </kbd>
  );
}

export function DriveToolbar({
  breadcrumb,
  onNavigate,
  viewMode,
  onViewModeChange,
  onUpload,
  onNewFolder,
  onUploadFolder,
  onSearch,
  searchQuery,
  canUpload = true,
  onMenuToggle,
  activeFilter = "all",
  onFilterChange,
  sortBy = "name",
  sortDir = "asc",
  onSortChange,
  searchScope = "all",
  onSearchScopeChange,
  onExportCsv,
  rootLabel,
  searchInputRef,
  createDisabledReason,
  onBreadcrumbDrop,
  onAskFolder,
  argumentariCarpetaId,
  onNewFromTemplate,
  onNewDocument,
  compact = false,
}: DriveToolbarProps) {
  const createDisabled = !!createDisabledReason;
  const newMenu = useDropdown();
  const sortMenu = useDropdown();
  const currentSort = SORT_FIELDS.find((f) => f.by === sortBy) ?? SORT_FIELDS[0];

  function runNew(fn: () => void) {
    newMenu.setOpen(false);
    fn();
  }

  return (
    <div className="flex flex-col bg-surface border-b border-border">
      {/* Fila 1: nou · cerca · ordenació · vista */}
      <div className="flex items-center gap-6 sm:gap-8 px-8 sm:px-16 pt-10 pb-6">
        {onMenuToggle && (
          <button type="button" onClick={onMenuToggle} aria-label="Obrir menú del Drive" className={`${ICON_BTN} lg:hidden`}>
            <Menu size={18} aria-hidden />
          </button>
        )}

        {/* Botó principal "Nou" */}
        {canUpload && (
          <div ref={newMenu.rootRef} className="relative hidden sm:block shrink-0">
            <button
              type="button"
              onClick={() => newMenu.setOpen((v) => !v)}
              disabled={createDisabled}
              title={createDisabledReason ?? "Crear o pujar"}
              aria-haspopup="menu"
              aria-expanded={newMenu.open}
              className="inline-flex items-center gap-6 h-[40px] pl-12 pr-10 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-brand disabled:active:scale-100"
            >
              <Plus size={17} strokeWidth={2.4} aria-hidden />
              Nou
              <ChevronDown size={14} aria-hidden className={`opacity-80 transition-transform ${newMenu.open ? "rotate-180" : ""}`} />
            </button>
            <MenuPanel open={newMenu.open} menuRef={newMenu.menuRef} onKeyDown={newMenu.onMenuKeyDown} label="Crear o pujar">
              <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(onNewFolder)}>
                <FolderPlus size={16} className="text-text-secondary shrink-0" aria-hidden />
                Carpeta nova
                <Kbd>N</Kbd>
              </button>
              {onNewDocument && (
                <>
                  <div className="h-px bg-border my-6" role="separator" />
                  <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(() => onNewDocument("docx"))}>
                    <FileText size={16} className="text-[#2b579a] shrink-0" aria-hidden />
                    Document de text
                  </button>
                  <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(() => onNewDocument("xlsx"))}>
                    <FileSpreadsheet size={16} className="text-[#217346] shrink-0" aria-hidden />
                    Full de càlcul
                  </button>
                  <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(() => onNewDocument("pptx"))}>
                    <Presentation size={16} className="text-[#b7472a] shrink-0" aria-hidden />
                    Presentació
                  </button>
                  <button type="button" role="menuitem" className={`${MENU_ITEM} !text-[12px] !text-text-secondary`} onClick={() => runNew(() => onNewDocument("odt"))}>
                    <FileText size={14} className="text-text-tertiary shrink-0 ml-1" aria-hidden />
                    Document ODT (format obert)
                  </button>
                  <button type="button" role="menuitem" className={`${MENU_ITEM} !text-[12px] !text-text-secondary`} onClick={() => runNew(() => onNewDocument("ods"))}>
                    <FileSpreadsheet size={14} className="text-text-tertiary shrink-0 ml-1" aria-hidden />
                    Full ODS (format obert)
                  </button>
                </>
              )}
              <div className="h-px bg-border my-6" role="separator" />
              <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(onUpload)}>
                <Upload size={16} className="text-text-secondary shrink-0" aria-hidden />
                Pujar fitxers
                <Kbd>U</Kbd>
              </button>
              {onUploadFolder && (
                <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(onUploadFolder)}>
                  <FolderUp size={16} className="text-text-secondary shrink-0" aria-hidden />
                  Pujar carpeta
                </button>
              )}
              {onNewFromTemplate && (
                <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => runNew(onNewFromTemplate)}>
                  <FileText size={16} className="text-text-secondary shrink-0" aria-hidden />
                  Nou des de plantilla
                </button>
              )}
            </MenuPanel>
          </div>
        )}

        {/* Cerca */}
        <div
          role="search"
          className="group/search flex-1 min-w-0 max-w-[720px] flex items-center gap-8 h-[40px] pl-12 pr-4 bg-background border border-transparent rounded-pill transition-colors hover:bg-[#EDF1F6] focus-within:bg-surface focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/15"
        >
          <Search size={16} className="text-text-tertiary shrink-0" aria-hidden />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              // Primer Esc esborra la cerca; el segon treu el focus (per tornar a les dreceres)
              if (searchQuery) onSearch("");
              else e.currentTarget.blur();
            }}
            placeholder="Cerca al Drive"
            aria-label="Cerca arxius"
            className="flex-1 min-w-0 bg-transparent text-[14px] text-text-primary outline-none placeholder:text-text-tertiary [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearch("")}
              aria-label="Esborrar cerca"
              className="shrink-0 inline-flex items-center justify-center w-[32px] h-[32px] rounded-full text-text-tertiary hover:text-text-primary hover:bg-black/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <X size={15} aria-hidden />
            </button>
          ) : (
            <kbd className={`hidden ${compact ? "" : "lg:inline-flex"} items-center justify-center shrink-0 w-[22px] h-[22px] mr-6 rounded-[5px] border border-border bg-surface text-[11px] font-sans text-text-tertiary group-focus-within/search:hidden`} aria-hidden>/</kbd>
          )}
          {onSearchScopeChange && (
            <label className={`${searchQuery ? "flex" : compact ? "hidden" : "hidden sm:flex"} items-center shrink-0 border-l border-border pl-4`}>
              <span className="sr-only">Àmbit de cerca</span>
              <select
                value={searchScope}
                onChange={(e) => onSearchScopeChange(e.target.value as "all" | "current")}
                className="h-[32px] pl-6 pr-4 bg-transparent text-[12px] font-medium text-text-secondary rounded-pill cursor-pointer outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <option value="all">Tot el Drive</option>
                <option value="current">Carpeta actual</option>
              </select>
            </label>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-4 ml-auto shrink-0">
          {/* Ordenació */}
          {onSortChange && (
            <div ref={sortMenu.rootRef} className="relative">
              <button
                type="button"
                onClick={() => sortMenu.setOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={sortMenu.open}
                aria-label={`Ordenar: ${currentSort.label}, ${sortDir === "asc" ? currentSort.asc : currentSort.desc}`}
                title="Ordenar"
                className="inline-flex items-center gap-6 h-[40px] px-10 rounded-small text-[13px] font-medium text-text-secondary hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
              >
                <ArrowUpDown size={16} aria-hidden />
                <span className={compact ? "hidden" : "hidden md:inline"}>{currentSort.short}</span>
              </button>
              <MenuPanel open={sortMenu.open} menuRef={sortMenu.menuRef} onKeyDown={sortMenu.onMenuKeyDown} label="Ordenar per" align="right">
                <p className="px-12 pt-4 pb-6 text-section-label uppercase text-text-tertiary">Ordenar per</p>
                {SORT_FIELDS.map((f) => {
                  const active = f.by === sortBy;
                  return (
                    <button
                      key={f.by}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={MENU_ITEM}
                      onClick={() => { onSortChange(f.by, active ? sortDir : f.defaultDir); sortMenu.setOpen(false); }}
                    >
                      <Check size={15} aria-hidden className={`shrink-0 ${active ? "text-brand" : "invisible"}`} />
                      {f.label}
                    </button>
                  );
                })}
                <div className="h-px bg-border my-6" role="separator" />
                {(["asc", "desc"] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sortDir === dir}
                    className={MENU_ITEM}
                    onClick={() => { onSortChange(sortBy, dir); sortMenu.setOpen(false); }}
                  >
                    <Check size={15} aria-hidden className={`shrink-0 ${sortDir === dir ? "text-brand" : "invisible"}`} />
                    {dir === "asc" ? currentSort.asc : currentSort.desc}
                  </button>
                ))}
              </MenuPanel>
            </div>
          )}

          {/* Preguntar a la carpeta (IA) */}
          {onAskFolder && (
            <button
              type="button"
              onClick={onAskFolder}
              title="Preguntar a la carpeta"
              aria-label="Preguntar a la carpeta"
              className="inline-flex items-center gap-6 h-[40px] px-10 rounded-small text-[13px] font-medium text-text-secondary hover:text-brand hover:bg-brand-light/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <Sparkles size={16} aria-hidden />
              <span className="hidden xl:inline">Preguntar a la carpeta</span>
            </button>
          )}

          {argumentariCarpetaId && (
            <DriveArgumentariButton
              carpetaId={argumentariCarpetaId}
              className="inline-flex items-center gap-6 h-[40px] px-10 rounded-small text-[13px] font-medium text-text-secondary hover:text-brand hover:bg-brand-light/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            />
          )}

          {/* Exportar CSV */}
          {onExportCsv && (
            <button type="button" onClick={onExportCsv} title="Exportar llistat CSV" aria-label="Exportar llistat CSV" className={`${ICON_BTN} hidden sm:inline-flex`}>
              <FileDown size={17} aria-hidden />
            </button>
          )}

          {/* Canvi de vista (control segmentat) */}
          <div role="group" aria-label="Mode de visualització" className="flex items-center p-2 bg-background rounded-small border border-border">
            {([
              { mode: "list" as const, icon: List, label: "Vista de llista" },
              { mode: "grid" as const, icon: LayoutGrid, label: "Vista de quadrícula" },
              { mode: "kanban" as const, icon: SquareKanban, label: "Tauler per estats" },
            ]).map(({ mode, icon: Icon, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => onViewModeChange(mode)}
                aria-label={label}
                aria-pressed={viewMode === mode}
                title={label}
                className={`inline-flex items-center justify-center w-[36px] h-[34px] rounded-[6px] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                  viewMode === mode ? "bg-surface text-brand shadow-card" : "text-text-tertiary hover:text-text-primary"
                }`}
              >
                <Icon size={16} aria-hidden />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Fila 2: ruta */}
      <div className="flex items-center gap-8 px-8 sm:px-12 min-h-[44px]">
        <DriveBreadcrumb items={breadcrumb} onNavigate={onNavigate} rootLabel={rootLabel} onDropNode={onBreadcrumbDrop} />
      </div>

      {/* Fila 3: filtres per tipus (desplaçament horitzontal en mòbil) */}
      {onFilterChange && (
        <div className="relative">
          <div
            role="toolbar"
            aria-label="Filtrar per tipus"
            className="flex items-center gap-6 overflow-x-auto hide-scrollbar px-12 sm:px-16 pb-10 pt-2 snap-x"
          >
            {FILTER_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = activeFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onFilterChange(active && value !== "all" ? "all" : value)}
                  aria-pressed={active}
                  className={`snap-start shrink-0 inline-flex items-center gap-6 h-[36px] sm:h-[32px] px-12 rounded-pill border text-[12px] font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                    active
                      ? "bg-brand-light border-brand/30 text-brand"
                      : "bg-surface border-border text-text-secondary hover:bg-background hover:text-text-primary"
                  }`}
                >
                  {active && value !== "all" ? <Check size={13} aria-hidden /> : <Icon size={13} aria-hidden />}
                  {label}
                  {active && value !== "all" && <X size={12} aria-hidden className="-mr-2 opacity-70" />}
                </button>
              );
            })}
          </div>
          {/* Degradat que insinua més filtres a la dreta (mòbil) */}
          <div aria-hidden className="pointer-events-none absolute right-0 top-0 bottom-10 w-[32px] bg-gradient-to-l from-surface to-transparent sm:hidden" />
        </div>
      )}
    </div>
  );
}
