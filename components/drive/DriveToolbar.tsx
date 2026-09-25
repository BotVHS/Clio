"use client";

import { useState } from "react";
import { Search, Upload, FolderPlus, Grid, List, Menu, X, SlidersHorizontal, FileDown } from "lucide-react";
import type { BreadcrumbItem } from "./DriveBreadcrumb";
import { DriveBreadcrumb } from "./DriveBreadcrumb";

interface DriveToolbarProps {
  breadcrumb: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
  viewMode: "grid" | "list";
  onViewModeChange: (mode: "grid" | "list") => void;
  onUpload: () => void;
  onNewFolder: () => void;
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
}

const FILTER_OPTIONS = [
  { value: "all", label: "Tots" },
  { value: "folder", label: "Carpetes" },
  { value: "image", label: "Imatges" },
  { value: "video", label: "Vídeos" },
  { value: "audio", label: "Àudio" },
  { value: "pdf", label: "PDFs" },
  { value: "doc", label: "Documents" },
  { value: "sheet", label: "Fulls de càlcul" },
];

const SORT_OPTIONS = [
  { by: "name", dir: "asc" as const, label: "Nom ↑" },
  { by: "name", dir: "desc" as const, label: "Nom ↓" },
  { by: "date", dir: "desc" as const, label: "Data modificació ↓" },
  { by: "date", dir: "asc" as const, label: "Data modificació ↑" },
  { by: "size", dir: "desc" as const, label: "Mida ↓" },
  { by: "size", dir: "asc" as const, label: "Mida ↑" },
];

export function DriveToolbar({
  breadcrumb,
  onNavigate,
  viewMode,
  onViewModeChange,
  onUpload,
  onNewFolder,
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
}: DriveToolbarProps) {
  const createDisabled = !!createDisabledReason;
  const [showFilters, setShowFilters] = useState(false);

  const hasActiveFilter = activeFilter !== "all" || sortBy !== "name" || sortDir !== "asc";

  return (
    <div className="flex flex-col gap-0 border-b border-border">
      {/* Row 1: cerca + accions */}
      <div className="flex items-center gap-6 md:gap-8 px-12 md:px-16 py-10 md:py-12">
        {/* Mobile menu button */}
        {onMenuToggle && (
          <button
            type="button"
            onClick={onMenuToggle}
            aria-label="Obrir menú"
            className="lg:hidden p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-surface transition-colors shrink-0"
          >
            <Menu size={16} />
          </button>
        )}

        {/* Search */}
        <div className="flex-1 flex items-center gap-8 px-10 py-6 bg-background border border-border rounded-small">
          <Search size={14} className="text-text-tertiary shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              // Primer Esc esborra la cerca; el segon treu el focus (per tornar a les dreceres)
              if (searchQuery) onSearch("");
              else e.currentTarget.blur();
            }}
            placeholder="Cerca arxius..."
            aria-label="Cerca arxius"
            className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-tertiary min-w-0"
          />
          {searchQuery && (
            <button type="button" onClick={() => onSearch("")} aria-label="Esborrar cerca" className="shrink-0 text-text-tertiary hover:text-text-primary">
              <X size={12} />
            </button>
          )}
        </div>

        {/* Filter button */}
        {(onFilterChange || onSortChange) && (
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            title="Filtres"
            aria-label="Filtres i ordenació"
            aria-expanded={showFilters}
            className={`relative p-6 rounded-small border transition-colors shrink-0 ${
              showFilters
                ? "bg-surface border-text-tertiary text-text-primary"
                : "border-border text-text-tertiary hover:text-text-secondary hover:border-text-tertiary"
            }`}
          >
            <SlidersHorizontal size={14} />
            {hasActiveFilter && (
              <span className="absolute -top-[3px] -right-[3px] w-[8px] h-[8px] rounded-full bg-blue-500 border border-white" />
            )}
          </button>
        )}

        {/* Export CSV button */}
        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            title="Exportar llistat CSV"
            aria-label="Exportar llistat CSV"
            className="p-6 rounded-small border border-border text-text-tertiary hover:text-text-secondary hover:border-text-tertiary transition-colors shrink-0"
          >
            <FileDown size={14} />
          </button>
        )}

        {/* View toggle */}
        <div className="flex border border-border rounded-small overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => onViewModeChange("grid")}
            aria-label="Vista de quadrícula"
            aria-pressed={viewMode === "grid"}
            className={`p-6 transition-colors ${viewMode === "grid" ? "bg-surface text-text-primary" : "text-text-tertiary hover:text-text-secondary"}`}
          >
            <Grid size={14} />
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange("list")}
            aria-label="Vista de llista"
            aria-pressed={viewMode === "list"}
            className={`p-6 transition-colors ${viewMode === "list" ? "bg-surface text-text-primary" : "text-text-tertiary hover:text-text-secondary"}`}
          >
            <List size={14} />
          </button>
        </div>

        {canUpload && (
          <>
            <button
              type="button"
              onClick={onNewFolder}
              disabled={createDisabled}
              title={createDisabledReason ?? "Nova carpeta (N)"}
              className="hidden sm:flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:text-text-secondary disabled:hover:border-border"
            >
              <FolderPlus size={13} />
              <span className="hidden md:inline">Nova carpeta</span>
            </button>
            <button
              type="button"
              onClick={onUpload}
              disabled={createDisabled}
              title={createDisabledReason ?? "Pujar fitxers (U)"}
              className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small bg-brand text-white hover:bg-brand-hover transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-brand"
            >
              <Upload size={13} />
              <span className="hidden sm:inline">Pujar</span>
            </button>
          </>
        )}
      </div>

      {/* Filter panel */}
      {showFilters && (
        <div className="px-12 md:px-16 pb-12 pt-4 flex flex-col gap-10 border-t border-border bg-background/50">
          {/* Type filters */}
          {onFilterChange && (
            <div className="flex flex-col gap-6">
              <p className="text-[10px] uppercase font-semibold text-text-tertiary tracking-[0.8px]">Tipus</p>
              <div className="flex flex-wrap gap-6">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onFilterChange(opt.value)}
                    className={`text-[11px] px-8 py-4 rounded-pill border transition-colors ${
                      activeFilter === opt.value
                        ? "bg-blue-500 text-white border-blue-500"
                        : "bg-surface border-border text-text-secondary hover:border-text-tertiary hover:text-text-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sort options */}
          {onSortChange && (
            <div className="flex flex-col gap-6">
              <p className="text-[10px] uppercase font-semibold text-text-tertiary tracking-[0.8px]">Ordenar per</p>
              <div className="flex flex-wrap gap-6">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={`${opt.by}-${opt.dir}`}
                    onClick={() => onSortChange(opt.by, opt.dir)}
                    className={`text-[11px] px-8 py-4 rounded-pill border transition-colors ${
                      sortBy === opt.by && sortDir === opt.dir
                        ? "bg-blue-500 text-white border-blue-500"
                        : "bg-surface border-border text-text-secondary hover:border-text-tertiary hover:text-text-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Search scope */}
          {onSearchScopeChange && (
            <div className="flex flex-col gap-6">
              <p className="text-[10px] uppercase font-semibold text-text-tertiary tracking-[0.8px]">Àmbit de cerca</p>
              <div className="flex gap-6">
                {[
                  { value: "all" as const, label: "Tot el Drive" },
                  { value: "current" as const, label: "Carpeta actual" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onSearchScopeChange(opt.value)}
                    className={`text-[11px] px-8 py-4 rounded-pill border transition-colors ${
                      searchScope === opt.value
                        ? "bg-blue-500 text-white border-blue-500"
                        : "bg-surface border-border text-text-secondary hover:border-text-tertiary hover:text-text-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 2: Breadcrumb + mobile folder actions */}
      <div className="flex items-center justify-between gap-8 px-12 md:px-16 py-6 md:py-8">
        <DriveBreadcrumb items={breadcrumb} onNavigate={onNavigate} rootLabel={rootLabel} />
        {canUpload && !createDisabled && (
          <button
            type="button"
            onClick={onNewFolder}
            className="sm:hidden flex items-center gap-4 text-[11px] text-text-tertiary hover:text-text-secondary transition-colors shrink-0"
          >
            <FolderPlus size={12} /> Carpeta
          </button>
        )}
      </div>
    </div>
  );
}
