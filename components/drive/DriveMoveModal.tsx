"use client";

import { useState, useEffect, useCallback } from "react";
import { Folder, ChevronRight, X, Loader2, Home, Globe } from "lucide-react";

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
  onMoved: () => void;
}

type SpaceTab = "privat" | "comú";

export function DriveMoveModal({ nodeIds, onClose, onMoved }: DriveMoveModalProps) {
  const [activeTab, setActiveTab] = useState<SpaceTab>("privat");
  const [folders, setFolders] = useState<FolderNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState(false);
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbEntry[]>([{ id: null, nom: "Arrel" }]);

  const fetchFolders = useCallback(async (parentId: string | null, shared: boolean) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ tipus: "CARPETA" });
      if (parentId) params.set("parentId", parentId);
      if (shared) params.set("shared", "true");
      const res = await fetch(`/api/drive/nodes?${params}`);
      if (res.ok) {
        const data = await res.json();
        setFolders(data.filter((f: FolderNode) => f.tipus === "CARPETA" && !nodeIds.includes(f.id)));
      }
    } finally {
      setLoading(false);
    }
  }, [nodeIds]);

  // Reset and fetch when tab changes
  useEffect(() => {
    setCurrentParentId(null);
    setBreadcrumb([{ id: null, nom: "Arrel" }]);
    fetchFolders(null, activeTab === "comú");
  }, [activeTab, fetchFolders]);

  function enterFolder(folder: FolderNode) {
    setCurrentParentId(folder.id);
    setBreadcrumb((prev) => [...prev, { id: folder.id, nom: folder.nom }]);
    fetchFolders(folder.id, activeTab === "comú");
  }

  function navigateBreadcrumb(entry: BreadcrumbEntry, index: number) {
    setCurrentParentId(entry.id);
    setBreadcrumb((prev) => prev.slice(0, index + 1));
    fetchFolders(entry.id, activeTab === "comú");
  }

  async function handleMove() {
    setMoving(true);
    try {
      const isShared = activeTab === "comú";
      const results = await Promise.all(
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
      if (results.every((r) => r.ok)) {
        onMoved();
        onClose();
      }
    } finally {
      setMoving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl mx-16">
        {/* Header */}
        <div className="px-20 py-16 border-b flex items-center justify-between">
          <h2 className="font-semibold text-gray-900 text-[15px]">Moure a...</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-4 rounded-lg hover:bg-gray-100"
          >
            <X size={16} />
          </button>
        </div>

        {/* Space tabs */}
        <div className="flex border-b">
          <button
            onClick={() => setActiveTab("privat")}
            className={`flex-1 flex items-center justify-center gap-6 py-10 text-[12px] font-medium transition-colors border-b-2 ${
              activeTab === "privat"
                ? "border-blue-500 text-blue-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <Home size={13} />
            Els meus arxius
          </button>
          <button
            onClick={() => setActiveTab("comú")}
            className={`flex-1 flex items-center justify-center gap-6 py-10 text-[12px] font-medium transition-colors border-b-2 ${
              activeTab === "comú"
                ? "border-blue-500 text-blue-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <Globe size={13} />
            Espai Comú
          </button>
        </div>

        {/* Breadcrumb */}
        <div className="px-20 py-10 flex items-center gap-4 flex-wrap border-b bg-gray-50 min-h-[40px]">
          {breadcrumb.map((entry, idx) => (
            <span key={idx} className="flex items-center gap-4">
              {idx > 0 && <ChevronRight size={12} className="text-gray-400" />}
              <button
                onClick={() => navigateBreadcrumb(entry, idx)}
                className={`text-[12px] transition-colors rounded px-4 py-2 ${
                  idx === breadcrumb.length - 1
                    ? "text-gray-900 font-medium bg-gray-200"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                }`}
              >
                {entry.nom}
              </button>
            </span>
          ))}
        </div>

        {/* Folder list */}
        <div className="min-h-[200px] max-h-[300px] overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-32">
              <Loader2 size={20} className="animate-spin text-gray-400" />
            </div>
          ) : folders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-32 gap-6">
              <Folder size={28} className="text-gray-200" />
              <p className="text-[12px] text-gray-400 italic">
                {activeTab === "comú" ? "Sense carpetes a l'espai comú" : "Sense subcarpetes"}
              </p>
              <p className="text-[11px] text-gray-400">
                Pots moure els elements directament aquí
              </p>
            </div>
          ) : (
            <div className="py-6">
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  onClick={() => enterFolder(folder)}
                  className="w-full flex items-center gap-10 px-20 py-10 hover:bg-gray-50 transition-colors text-left"
                >
                  <Folder
                    size={16}
                    className="shrink-0"
                    style={{ color: folder.color ?? "#EAB308" }}
                  />
                  <span className="text-[13px] text-gray-800 truncate">{folder.nom}</span>
                  <ChevronRight size={13} className="text-gray-300 ml-auto shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-20 py-12 border-t flex justify-between items-center gap-8 bg-gray-50">
          <div className="flex items-center gap-6">
            {activeTab === "comú" ? (
              <Globe size={13} className="text-blue-500" />
            ) : (
              <Home size={13} className="text-gray-500" />
            )}
            <p className="text-[11px] text-gray-500">
              {nodeIds.length === 1 ? "1 element" : `${nodeIds.length} elements`}
              {" → "}
              <span className="font-medium">
                {breadcrumb[breadcrumb.length - 1]?.nom ?? "Arrel"}{" "}
                {activeTab === "comú" ? "(Espai Comú)" : "(Els meus arxius)"}
              </span>
            </p>
          </div>
          <div className="flex gap-8">
            <button
              onClick={onClose}
              className="text-[13px] px-14 py-8 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 transition-colors"
            >
              Cancel·lar
            </button>
            <button
              onClick={handleMove}
              disabled={moving}
              className="text-[13px] px-14 py-8 rounded-xl bg-blue-500 text-white hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-6"
            >
              {moving && <Loader2 size={12} className="animate-spin" />}
              Moure aquí
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
