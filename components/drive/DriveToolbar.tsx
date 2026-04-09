"use client";

import { Search, Upload, FolderPlus, Grid, List, Menu, X } from "lucide-react";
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
}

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
}: DriveToolbarProps) {
  return (
    <div className="flex flex-col gap-10 px-12 md:px-16 py-10 md:py-12 border-b border-border">
      {/* Row 1: cerca + accions */}
      <div className="flex items-center gap-6 md:gap-8">
        {/* Mobile menu button */}
        {onMenuToggle && (
          <button
            onClick={onMenuToggle}
            className="lg:hidden p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-surface transition-colors shrink-0"
          >
            <Menu size={16} />
          </button>
        )}

        {/* Search */}
        <div className="flex-1 flex items-center gap-8 px-10 py-6 bg-background border border-border rounded-small">
          <Search size={14} className="text-text-tertiary shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Cerca arxius..."
            className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-tertiary min-w-0"
          />
          {searchQuery && (
            <button onClick={() => onSearch("")} className="shrink-0 text-text-tertiary hover:text-text-primary">
              <X size={12} />
            </button>
          )}
        </div>

        {/* View toggle */}
        <div className="flex border border-border rounded-small overflow-hidden shrink-0">
          <button
            onClick={() => onViewModeChange("grid")}
            className={`p-6 transition-colors ${viewMode === "grid" ? "bg-surface text-text-primary" : "text-text-tertiary hover:text-text-secondary"}`}
          >
            <Grid size={14} />
          </button>
          <button
            onClick={() => onViewModeChange("list")}
            className={`p-6 transition-colors ${viewMode === "list" ? "bg-surface text-text-primary" : "text-text-tertiary hover:text-text-secondary"}`}
          >
            <List size={14} />
          </button>
        </div>

        {canUpload && (
          <>
            <button
              onClick={onNewFolder}
              className="hidden sm:flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors shrink-0"
            >
              <FolderPlus size={13} />
              <span className="hidden md:inline">Nova carpeta</span>
            </button>
            <button
              onClick={onUpload}
              className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small bg-brand text-white hover:bg-brand-hover transition-colors shrink-0"
            >
              <Upload size={13} />
              <span className="hidden sm:inline">Pujar</span>
            </button>
          </>
        )}
      </div>

      {/* Row 2: Breadcrumb + mobile folder actions */}
      <div className="flex items-center justify-between gap-8">
        <DriveBreadcrumb items={breadcrumb} onNavigate={onNavigate} />
        {canUpload && (
          <button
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
