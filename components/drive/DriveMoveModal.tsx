"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Folder, ChevronRight, ChevronLeft, Loader2, Home, Globe, FolderInput, FolderX, AlertTriangle, RefreshCw, Ban } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { DriveSheet, EmptyState, btn } from "./preview/ui";

interface FolderNode {
  id: string;
  nom: string;
  tipus: string;
  parentId: string | null;
  color?: string | null;
}

interface BreadcrumbEntry {
  id: string | null;
  nom: string;
}

interface DriveMoveModalProps {
  nodeIds: string[];
  onClose: () => void;
  /** Es crida quan almenys un element s'ha mogut. `failed` > 0 indica un moviment parcial. */
  onMoved: (result: { moved: number; failed: number; error?: string }) => void;
}

type SpaceTab = "privat" | "comú";

const SPACE_LABEL: Record<SpaceTab, string> = { privat: "Els meus arxius", "comú": "Espai Comú" };

export function DriveMoveModal({ nodeIds, onClose, onMoved }: DriveMoveModalProps) {
  const [activeTab, setActiveTab] = useState<SpaceTab>("privat");
  const [folders, setFolders] = useState<FolderNode[]>([]);
  /** Quants dels elements a moure ja són dins la carpeta actual */
  const [hereCount, setHereCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbEntry[]>([{ id: null, nom: SPACE_LABEL.privat }]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const crumbsRef = useRef<HTMLOListElement>(null);
  // Clau estable: evita re-fetch si el pare passa un array nou amb els mateixos ids
  const nodeIdsKey = nodeIds.join(",");
  const movingSet = new Set(nodeIdsKey.split(","));

  const fetchFolders = useCallback(async (parentId: string | null, shared: boolean) => {
    // Cancel·la la petició anterior: evita que una resposta endarrerida
    // mostri les carpetes d'un altre nivell en navegar ràpid
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setLoadError(null);
    setError(null);
    try {
      const params = new URLSearchParams({ tipus: "CARPETA" });
      if (parentId) params.set("parentId", parentId);
      if (shared) params.set("shared", "true");
      const res = await fetch(`/api/drive/nodes?${params}`, { signal: ctrl.signal });
      if (!res.ok) {
        setFolders([]);
        setHereCount(0);
        setLoadError("No s'han pogut carregar les carpetes");
        return;
      }
      const data = await res.json();
      const list: FolderNode[] = Array.isArray(data) ? data : [];
      const excluded = new Set(nodeIdsKey.split(","));
      setHereCount(list.filter((n) => excluded.has(n.id)).length);
      // Les carpetes que es mouen es mostren desactivades: no es pot entrar (ni moure) dins d'elles mateixes
      setFolders(
        list
          .filter((f) => f.tipus === "CARPETA")
          .sort((a, b) => a.nom.localeCompare(b.nom, "ca", { numeric: true, sensitivity: "base" }))
      );
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setFolders([]);
      setHereCount(0);
      setLoadError("Error de connexió");
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, [nodeIdsKey]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Esc tanca el modal (captura per no disparar també les dreceres de la pàgina)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); if (!moving) onClose(); }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose, moving]);

  // Reset and fetch when tab changes
  useEffect(() => {
    setCurrentParentId(null);
    setBreadcrumb([{ id: null, nom: SPACE_LABEL[activeTab] }]);
    fetchFolders(null, activeTab === "comú");
  }, [activeTab, fetchFolders]);

  // Mantenir visible l'últim nivell del breadcrumb
  useEffect(() => {
    const el = crumbsRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [breadcrumb]);

  function enterFolder(folder: FolderNode) {
    if (movingSet.has(folder.id)) return;
    setCurrentParentId(folder.id);
    setBreadcrumb((prev) => [...prev, { id: folder.id, nom: folder.nom }]);
    fetchFolders(folder.id, activeTab === "comú");
  }

  function navigateBreadcrumb(entry: BreadcrumbEntry, index: number) {
    setCurrentParentId(entry.id);
    setBreadcrumb((prev) => prev.slice(0, index + 1));
    fetchFolders(entry.id, activeTab === "comú");
  }

  const allAlreadyHere = !loading && !loadError && nodeIds.length > 0 && hereCount >= nodeIds.length;
  const canMove = !moving && !loading && !loadError && !allAlreadyHere;

  async function handleMove() {
    if (!canMove) return;
    setMoving(true);
    setError(null);
    try {
      const isShared = activeTab === "comú";
      const results = await Promise.allSettled(
        nodeIds.map((id) =>
          fetch(`/api/drive/nodes/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              parentId: currentParentId,
              // Quan es mou a l'arrel d'un espai, indiquem explícitament l'espai
              ...(currentParentId === null ? { esCompartit: isShared } : {}),
            }),
          })
        )
      );
      let moved = 0;
      let firstError: string | undefined;
      for (const r of results) {
        if (r.status === "fulfilled" && r.value.ok) { moved++; continue; }
        if (!firstError) {
          if (r.status === "fulfilled") {
            const d = await r.value.json().catch(() => ({}));
            firstError = d.error ?? `Error ${r.value.status}`;
          } else {
            firstError = "Error de connexió";
          }
        }
      }
      const failed = results.length - moved;
      if (moved > 0) {
        onMoved({ moved, failed, error: firstError });
        onClose();
      } else {
        setError(firstError ?? "No s'ha pogut moure");
      }
    } finally {
      setMoving(false);
    }
  }

  const destName = breadcrumb[breadcrumb.length - 1]?.nom ?? SPACE_LABEL[activeTab];
  const countLabel = nodeIds.length === 1 ? "1 element" : `${nodeIds.length} elements`;

  return (
    <DriveSheet
      onClose={onClose}
      locked={moving}
      icon={<FolderInput size={17} />}
      title="Moure a…"
      subtitle={countLabel}
      widthClass="sm:max-w-[480px]"
      footer={
        <div className="flex flex-col gap-10 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-6 text-[12px] text-text-secondary min-w-0">
            {activeTab === "comú" ? <Globe size={13} className="text-brand shrink-0" /> : <Home size={13} className="text-text-tertiary shrink-0" />}
            <span className="truncate">
              Destinació: <span className="font-medium text-text-primary">{destName}</span>
            </span>
          </p>
          <div className="flex gap-8 shrink-0">
            <button type="button" onClick={onClose} disabled={moving} className={`${btn.secondary} flex-1 sm:flex-none`}>
              Cancel·lar
            </button>
            <button
              type="button"
              onClick={handleMove}
              disabled={!canMove}
              className={`${btn.primary} flex-1 sm:flex-none`}
              title={allAlreadyHere ? "Els elements ja són en aquesta carpeta" : undefined}
            >
              {moving && <Loader2 size={14} className="animate-spin" />}
              Moure aquí
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col h-full sm:h-[440px]">
        {/* Selector d'espai */}
        <div className="px-16 sm:px-20 pt-14 shrink-0">
          <div role="tablist" aria-label="Espai de destinació" className="grid grid-cols-2 p-3 bg-background border border-border rounded-small">
            {(["privat", "comú"] as const).map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => !moving && setActiveTab(tab)}
                  className={`flex items-center justify-center gap-6 min-h-[36px] rounded-[6px] text-[12px] font-medium transition-all ${
                    active ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {tab === "privat" ? <Home size={13} /> : <Globe size={13} />}
                  {SPACE_LABEL[tab]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Breadcrumb */}
        <nav aria-label="Ruta" className="flex items-center gap-4 px-12 sm:px-16 py-10 border-b border-border shrink-0">
          <button
            type="button"
            onClick={() => breadcrumb.length > 1 && navigateBreadcrumb(breadcrumb[breadcrumb.length - 2], breadcrumb.length - 2)}
            disabled={breadcrumb.length <= 1}
            aria-label="Carpeta superior"
            title="Carpeta superior"
            className={btn.icon}
          >
            <ChevronLeft size={16} />
          </button>
          <ol ref={crumbsRef} className="flex items-center gap-2 min-w-0 overflow-x-auto hide-scrollbar">
            {breadcrumb.map((entry, idx) => {
              const last = idx === breadcrumb.length - 1;
              return (
                <li key={`${entry.id ?? "root"}-${idx}`} className="flex items-center gap-2 shrink-0">
                  {idx > 0 && <ChevronRight size={12} className="text-text-tertiary" aria-hidden />}
                  <button
                    type="button"
                    onClick={() => !last && navigateBreadcrumb(entry, idx)}
                    aria-current={last ? "location" : undefined}
                    className={`flex items-center gap-4 max-w-[160px] min-h-[32px] px-6 rounded-[6px] text-[12px] transition-colors ${
                      last ? "text-text-primary font-semibold" : "text-text-secondary hover:text-text-primary hover:bg-background"
                    }`}
                  >
                    {idx === 0 && (activeTab === "comú" ? <Globe size={12} className="shrink-0" /> : <Home size={12} className="shrink-0" />)}
                    <span className="truncate">{entry.nom}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Llista de carpetes */}
        <div className="flex-1 min-h-[220px] overflow-y-auto" aria-busy={loading}>
          {loading ? (
            <div className="py-6" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-12 px-20 py-12">
                  <Skeleton className="w-[18px] h-[16px]" />
                  <Skeleton className="h-[12px] flex-1 max-w-[220px]" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <EmptyState
              compact
              tone="error"
              icon={<AlertTriangle size={20} />}
              title={loadError}
              action={
                <button type="button" onClick={() => fetchFolders(currentParentId, activeTab === "comú")} className={btn.secondary}>
                  <RefreshCw size={13} /> Tornar-ho a provar
                </button>
              }
            />
          ) : folders.length === 0 ? (
            <EmptyState
              compact
              icon={<FolderX size={20} />}
              title={breadcrumb.length > 1 ? "Aquesta carpeta no té subcarpetes" : activeTab === "comú" ? "Sense carpetes a l'Espai Comú" : "Sense carpetes"}
              description={allAlreadyHere ? undefined : "Pots moure els elements directament aquí."}
            />
          ) : (
            <ul className="py-6" role="list">
              {folders.map((folder) => {
                const disabled = movingSet.has(folder.id);
                return (
                  <li key={folder.id}>
                    <button
                      type="button"
                      onClick={() => enterFolder(folder)}
                      disabled={disabled || moving}
                      aria-disabled={disabled}
                      title={disabled ? "No es pot moure una carpeta dins d'ella mateixa" : `Obrir ${folder.nom}`}
                      className="group w-full flex items-center gap-12 px-16 sm:px-20 min-h-[44px] py-8 text-left transition-colors hover:bg-background focus-visible:bg-background disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    >
                      <Folder
                        size={18}
                        className={`shrink-0 ${disabled ? "opacity-40" : ""}`}
                        style={{ color: folder.color ?? "#EAB308" }}
                        fill={folder.color ?? "#EAB308"}
                        fillOpacity={0.15}
                        aria-hidden
                      />
                      <span className={`flex-1 text-[13px] truncate ${disabled ? "text-text-tertiary" : "text-text-primary"}`}>{folder.nom}</span>
                      {disabled ? (
                        <span className="flex items-center gap-4 text-[10px] font-medium text-text-tertiary bg-background border border-border px-6 py-2 rounded-pill shrink-0">
                          <Ban size={10} /> Es mou
                        </span>
                      ) : (
                        <ChevronRight size={15} className="text-text-tertiary group-hover:text-text-primary group-hover:translate-x-[2px] transition-all shrink-0" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {(allAlreadyHere || error) && (
          <div className="px-16 sm:px-20 py-10 border-t border-border shrink-0 space-y-6">
            {allAlreadyHere && (
              <p className="flex items-center gap-6 text-[12px] text-text-secondary">
                <Ban size={13} className="text-text-tertiary shrink-0" />
                {nodeIds.length === 1 ? "L'element ja és en aquesta carpeta." : "Els elements ja són en aquesta carpeta."} Tria una altra destinació.
              </p>
            )}
            {error && (
              <p role="alert" className="px-12 py-8 text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-small">{error}</p>
            )}
          </div>
        )}
      </div>
    </DriveSheet>
  );
}
