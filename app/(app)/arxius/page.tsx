"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/ui/Toast";
import { DriveSidebar } from "@/components/drive/DriveSidebar";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { DriveCard } from "@/components/drive/DriveCard";
import { DriveListItem } from "@/components/drive/DriveListItem";
import { DrivePreviewPanel } from "@/components/drive/DrivePreviewPanel";
import { DriveUploadZone } from "@/components/drive/DriveUploadZone";
import { DriveContextMenu } from "@/components/drive/DriveContextMenu";
import { DriveViewer } from "@/components/drive/DriveViewer";
import { DriveShareModal } from "@/components/drive/DriveShareModal";
import { DriveMoveModal } from "@/components/drive/DriveMoveModal";
import type { DriveNode } from "@/components/drive/DriveCard";
import type { BreadcrumbItem } from "@/components/drive/DriveBreadcrumb";
import { Trash2, RotateCcw, FolderInput, X, Download, Plus } from "lucide-react";

type SidebarView = "privat" | "estelat" | "recent" | "comú" | "paperera";

interface ContextMenuState {
  node: DriveNode;
  x: number;
  y: number;
}

export default function ArxiusPage() {
  const { data: session } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();

  const [view, setView] = useState<SidebarView>("privat");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>([]);
  const [nodes, setNodes] = useState<DriveNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState<DriveNode | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [panelNode, setPanelNode] = useState<DriveNode | null>(null);
  const [viewerNode, setViewerNode] = useState<DriveNode | null>(null);
  const [shareNode, setShareNode] = useState<DriveNode | null>(null);
  const [moveNodeIds, setMoveNodeIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showUpload, setShowUpload] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [trashNodes, setTrashNodes] = useState<DriveNode[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Filter + sort state
  const [activeFilter, setActiveFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [searchScope, setSearchScope] = useState<"all" | "current">("all");

  const isCompartit = view === "comú";

  const fetchNodes = useCallback(async () => {
    if (view === "paperera") {
      setLoading(true);
      try {
        const res = await fetch("/api/drive/trash");
        if (res.ok) setTrashNodes(await res.json());
      } finally { setLoading(false); }
      return;
    }
    if (view === "recent") {
      setLoading(true);
      try {
        const res = await fetch("/api/drive/recent");
        if (res.ok) setNodes(await res.json());
      } finally { setLoading(false); }
      return;
    }
    if (view === "estelat") {
      setLoading(true);
      try {
        const res = await fetch("/api/drive/nodes?estelat=true");
        if (res.ok) setNodes(await res.json());
      } finally { setLoading(false); }
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (currentFolderId) params.set("parentId", currentFolderId);
      if (isCompartit) params.set("shared", "true");
      const res = await fetch(`/api/drive/nodes?${params}`);
      if (res.ok) setNodes(await res.json());
    } finally { setLoading(false); }
  }, [view, currentFolderId, isCompartit]);

  useEffect(() => { fetchNodes(); }, [fetchNodes]);

  useEffect(() => {
    setCurrentFolderId(null);
    setBreadcrumb([]);
    setSelectedNode(null);
    setSelectedIds(new Set());
    setPanelNode(null);
    setViewerNode(null);
  }, [view]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setContextMenu(null);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  function openFolder(node: DriveNode) {
    setCurrentFolderId(node.id);
    setBreadcrumb((prev) => [...prev, { id: node.id, nom: node.nom }]);
    setSelectedNode(null);
    setSelectedIds(new Set());
    setPanelNode(null);
  }

  function navigateTo(id: string | null) {
    if (id === null) {
      setCurrentFolderId(null);
      setBreadcrumb([]);
    } else {
      const idx = breadcrumb.findIndex((b) => b.id === id);
      setCurrentFolderId(id);
      setBreadcrumb((prev) => prev.slice(0, idx + 1));
    }
    setSelectedNode(null);
    setSelectedIds(new Set());
    setPanelNode(null);
  }

  // Feature 3: Single click = visual select, double click on folder = open
  function handleNodeClick(node: DriveNode) {
    setSelectedNode((prev) => prev?.id === node.id ? null : node);
    setSelectedIds(new Set());
  }

  function handleNodeDoubleClick(node: DriveNode) {
    if (node.tipus === "CARPETA") {
      openFolder(node);
    } else {
      setViewerNode(node);
    }
  }

  function handleNodeSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectedNode(null);
  }

  function handleContextMenu(e: React.MouseEvent, node: DriveNode) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedNode(node);
    setContextMenu({ node, x: e.clientX, y: e.clientY });
  }

  async function createFolder() {
    const nom = prompt("Nom de la nova carpeta:");
    if (!nom?.trim()) return;
    const res = await fetch("/api/drive/nodes/folder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, parentId: currentFolderId, esCompartit: isCompartit }),
    });
    if (res.ok) { toastSuccess("Carpeta creada"); fetchNodes(); }
    else { const d = await res.json(); toastError(d.error ?? "Error"); }
  }

  async function deleteNode(node: DriveNode) {
    if (!confirm(`Eliminar "${node.nom}"?`)) return;
    const res = await fetch(`/api/drive/nodes/${node.id}`, { method: "DELETE" });
    if (res.ok) {
      toastSuccess("Mogut a la paperera");
      if (selectedNode?.id === node.id) setSelectedNode(null);
      if (panelNode?.id === node.id) setPanelNode(null);
      fetchNodes();
    } else toastError("Error eliminant");
  }

  async function deleteSelected() {
    if (!selectedIds.size) return;
    if (!confirm(`Eliminar ${selectedIds.size} elements?`)) return;
    await Promise.all(Array.from(selectedIds).map((id) =>
      fetch(`/api/drive/nodes/${id}`, { method: "DELETE" })
    ));
    toastSuccess(`${selectedIds.size} elements eliminats`);
    setSelectedIds(new Set());
    fetchNodes();
  }

  async function toggleStar(node: DriveNode) {
    const res = await fetch(`/api/drive/nodes/${node.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estelat: !node.estelat }),
    });
    if (res.ok) {
      toastSuccess(node.estelat ? "Estrella eliminada" : "Destacat");
      setNodes((prev) => prev.map((n) => n.id === node.id ? { ...n, estelat: !node.estelat } : n));
      if (selectedNode?.id === node.id) setSelectedNode({ ...selectedNode, estelat: !node.estelat });
      if (panelNode?.id === node.id) setPanelNode({ ...panelNode, estelat: !node.estelat });
    }
  }

  async function reprocessIA(node: DriveNode) {
    const res = await fetch(`/api/drive/nodes/${node.id}/process-ia`, { method: "POST" });
    if (res.ok) toastSuccess("Processament IA iniciat");
    else toastError("Error");
  }

  async function handleTagsChange(nodeId: string, tags: string[]) {
    const res = await fetch(`/api/drive/nodes/${nodeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    if (res.ok) {
      setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, tags } : n));
      if (panelNode?.id === nodeId) setPanelNode((prev) => prev ? { ...prev, tags } : null);
    }
  }

  async function startRename(node: DriveNode) {
    setRenameId(node.id);
    setRenameName(node.nom);
  }

  async function submitRename(nodeId: string) {
    if (!renameName.trim()) { setRenameId(null); return; }
    const res = await fetch(`/api/drive/nodes/${nodeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom: renameName }),
    });
    if (res.ok) {
      toastSuccess("Reanomenat");
      setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, nom: renameName } : n));
      if (selectedNode?.id === nodeId) setSelectedNode({ ...selectedNode, nom: renameName });
      if (panelNode?.id === nodeId) setPanelNode({ ...panelNode, nom: renameName });
    }
    setRenameId(null);
  }

  async function handleColorChange(id: string, color: string | null) {
    const res = await fetch(`/api/drive/nodes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ color }),
    });
    if (res.ok) {
      setNodes((prev) => prev.map((n) => n.id === id ? { ...n, color } : n));
    }
  }

  async function restoreFromTrash(node: DriveNode) {
    const res = await fetch(`/api/drive/restore/${node.id}`, { method: "POST" });
    if (res.ok) { toastSuccess("Restaurat"); fetchNodes(); }
    else toastError("Error");
  }

  async function emptyTrash() {
    if (!confirm("Buidar paperera? Tots els fitxers s'eliminaran definitivament.")) return;
    const res = await fetch("/api/drive/trash/empty", { method: "POST" });
    if (res.ok) { toastSuccess("Paperera buidada"); fetchNodes(); }
    else toastError("Error");
  }

  // Feature 1: Drag & drop to move files into folders
  async function handleDropInto(draggedNodeId: string, targetFolderId: string) {
    if (draggedNodeId === targetFolderId) return;
    const res = await fetch(`/api/drive/nodes/${draggedNodeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: targetFolderId }),
    });
    if (res.ok) {
      toastSuccess("Fitxer mogut");
      fetchNodes();
    } else {
      toastError("Error movent el fitxer");
    }
  }

  // Feature 2: Duplicate file
  async function handleDuplicate(node: DriveNode) {
    const res = await fetch(`/api/drive/nodes/${node.id}/duplicate`, { method: "POST" });
    if (res.ok) {
      toastSuccess("Còpia creada");
      fetchNodes();
    } else toastError("Error duplicant");
  }

  // Feature 4: Trash multi-select restore/delete
  async function restoreSelected() {
    await Promise.all(Array.from(selectedIds).map((id) =>
      fetch(`/api/drive/restore/${id}`, { method: "POST" })
    ));
    toastSuccess(`${selectedIds.size} elements restaurats`);
    setSelectedIds(new Set());
    fetchNodes();
  }

  async function deleteSelectedPermanently() {
    if (!confirm(`Eliminar definitivament ${selectedIds.size} elements? Aquesta acció no es pot desfer.`)) return;
    await Promise.all(Array.from(selectedIds).map((id) =>
      fetch(`/api/drive/nodes/${id}?permanent=1`, { method: "DELETE" })
    ));
    toastSuccess(`${selectedIds.size} elements eliminats definitivament`);
    setSelectedIds(new Set());
    fetchNodes();
  }

  // ─── ZIP download for multi-select ──────────────────────────────────────────
  async function downloadSelectedAsZip() {
    if (!selectedIds.size) return;
    const res = await fetch("/api/drive/download-zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeIds: Array.from(selectedIds) }),
    });
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `clio-arxius-${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      toastError("Error generant ZIP");
    }
  }

  // ─── Export CSV ──────────────────────────────────────────────────────────────
  function exportCsv() {
    const params = new URLSearchParams();
    if (currentFolderId) params.set("parentId", currentFolderId);
    if (isCompartit) params.set("shared", "true");
    window.open(`/api/drive/export-csv?${params}`);
  }

  // ─── Filtered + sorted nodes ─────────────────────────────────────────────────
  const displayNodes = view === "paperera" ? trashNodes : nodes;

  const filteredNodes = useMemo(() => {
    let result = displayNodes;

    // Search
    if (searchQuery) {
      result = result.filter((n) => n.nom.toLowerCase().includes(searchQuery.toLowerCase()));
    }

    // Type filter
    if (activeFilter && activeFilter !== "all") {
      result = result.filter((n) => {
        const m = n.mimetype?.toLowerCase() ?? "";
        if (activeFilter === "image") return m.startsWith("image/");
        if (activeFilter === "video") return m.startsWith("video/");
        if (activeFilter === "audio") return m.startsWith("audio/");
        if (activeFilter === "pdf") return m === "application/pdf";
        if (activeFilter === "doc") return m.includes("wordprocessingml") || m.includes("msword") || (m.startsWith("text/") && !m.includes("csv"));
        if (activeFilter === "sheet") return m.includes("spreadsheetml") || m.includes("excel") || m.includes("csv");
        if (activeFilter === "folder") return n.tipus === "CARPETA";
        return true;
      });
    }

    // Sort (only on non-trash views where it makes sense)
    if (view !== "paperera") {
      result = [...result].sort((a, b) => {
        // Carpetes always first
        if (a.tipus !== b.tipus) return a.tipus === "CARPETA" ? -1 : 1;
        let cmp = 0;
        if (sortBy === "name") cmp = a.nom.localeCompare(b.nom, "ca");
        else if (sortBy === "date") cmp = new Date(a.updatedAt ?? 0).getTime() - new Date(b.updatedAt ?? 0).getTime();
        else if (sortBy === "size") cmp = (parseInt(a.mida ?? "0") || 0) - (parseInt(b.mida ?? "0") || 0);
        return sortDir === "desc" ? -cmp : cmp;
      });
    }

    return result;
  }, [displayNodes, searchQuery, activeFilter, sortBy, sortDir, view]);

  // ─── Render helpers ──────────────────────────────────────────────────────────

  function renderNodeGrid(node: DriveNode) {
    if (renameId === node.id) {
      return (
        <div key={node.id} className="p-8" onClick={(e) => e.stopPropagation()}>
          <input
            autoFocus
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onBlur={() => submitRename(node.id)}
            onKeyDown={(e) => { if (e.key === "Enter") submitRename(node.id); if (e.key === "Escape") setRenameId(null); }}
            className="w-full px-8 py-4 bg-background border border-brand rounded-small text-[12px] outline-none"
          />
        </div>
      );
    }

    // Feature 4: Trash view with multi-select support
    if (view === "paperera") {
      return (
        <div key={node.id} className="relative" onClick={(e) => e.stopPropagation()}>
          <DriveCard
            node={node}
            selected={selectedNode?.id === node.id}
            isSelected={selectedIds.has(node.id)}
            onClick={() => setSelectedNode(node)}
            onContextMenu={(e) => handleContextMenu(e, node)}
            onSelect={(id) => handleNodeSelect(id)}
          />
          {/* Show restore button only when no multi-select active */}
          {selectedIds.size === 0 && (
            <button
              onClick={() => restoreFromTrash(node)}
              className="absolute bottom-8 right-8 p-4 bg-background border border-border rounded-small text-text-tertiary hover:text-brand transition-colors"
              title="Restaurar"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      );
    }

    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveCard
          node={node}
          selected={selectedNode?.id === node.id}
          isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)}
          onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)}
          onDropInto={handleDropInto}
          onRenameRequest={(id, nom) => { setRenameId(id); setRenameName(nom); }}
        />
      </div>
    );
  }

  function renderNodeList(node: DriveNode) {
    if (renameId === node.id) {
      return (
        <input
          key={node.id}
          autoFocus
          value={renameName}
          onChange={(e) => setRenameName(e.target.value)}
          onBlur={() => submitRename(node.id)}
          onKeyDown={(e) => { if (e.key === "Enter") submitRename(node.id); if (e.key === "Escape") setRenameId(null); }}
          className="w-full px-12 py-8 bg-background border border-brand rounded-small text-[13px] outline-none mb-2"
        />
      );
    }

    // Feature 4: Trash list view with multi-select support
    if (view === "paperera") {
      return (
        <div key={node.id} className="relative flex items-center" onClick={(e) => e.stopPropagation()}>
          <DriveListItem
            node={node}
            selected={selectedNode?.id === node.id}
            isSelected={selectedIds.has(node.id)}
            onClick={() => setSelectedNode(node)}
            onContextMenu={(e) => handleContextMenu(e, node)}
            onSelect={(id) => handleNodeSelect(id)}
          />
          {/* Show restore button only when no multi-select active */}
          {selectedIds.size === 0 && (
            <button
              onClick={() => restoreFromTrash(node)}
              className="ml-8 shrink-0 p-4 bg-background border border-border rounded-small text-text-tertiary hover:text-brand transition-colors"
              title="Restaurar"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      );
    }

    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveListItem
          node={node}
          selected={selectedNode?.id === node.id}
          isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)}
          onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)}
          onDropInto={handleDropInto}
          onRenameRequest={(id, nom) => { setRenameId(id); setRenameName(nom); }}
        />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-56px)] lg:h-screen overflow-hidden relative">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[35] bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <DriveSidebar
        activeView={view}
        onViewChange={(v) => { setView(v); setSidebarOpen(false); }}
        mobileOpen={sidebarOpen}
        onMobileClose={() => setSidebarOpen(false)}
      />

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Toolbar */}
        <DriveToolbar
          breadcrumb={breadcrumb}
          onNavigate={navigateTo}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onUpload={() => setShowUpload((v) => !v)}
          onNewFolder={createFolder}
          onSearch={setSearchQuery}
          searchQuery={searchQuery}
          canUpload={view !== "paperera" && view !== "recent"}
          onMenuToggle={() => setSidebarOpen((v) => !v)}
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={(by, dir) => { setSortBy(by); setSortDir(dir); }}
          searchScope={searchScope}
          onSearchScopeChange={setSearchScope}
          onExportCsv={view !== "paperera" && view !== "recent" && view !== "estelat" ? exportCsv : undefined}
        />

        {/* Upload zone */}
        {showUpload && (
          <div className="px-16 pt-12 border-b border-border">
            <DriveUploadZone
              parentId={currentFolderId}
              esCompartit={isCompartit}
              onUploaded={() => { setShowUpload(false); fetchNodes(); }}
            />
          </div>
        )}

        {/* Paperera actions */}
        {view === "paperera" && trashNodes.length > 0 && (
          <div className="flex items-center justify-between px-16 py-8 border-b border-border">
            <p className="text-[12px] text-text-tertiary">{trashNodes.length} element{trashNodes.length !== 1 ? "s" : ""} a la paperera</p>
            <button onClick={emptyTrash} className="flex items-center gap-6 text-[12px] text-red-500 hover:text-red-600 transition-colors">
              <Trash2 size={13} /> Buidar paperera
            </button>
          </div>
        )}

        {/* Nodes */}
        <div
          className="flex-1 overflow-auto px-16 py-12"
          onClick={() => { setContextMenu(null); setSelectedNode(null); setSelectedIds(new Set()); }}
        >
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-12">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[4/3] bg-surface border border-border rounded-card animate-pulse" />
              ))}
            </div>
          ) : filteredNodes.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-[13px] text-text-tertiary italic">
                {view === "paperera" ? "La paperera és buida" : searchQuery ? "Cap resultat" : "Aquesta carpeta és buida"}
              </p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-12">
              {filteredNodes.map(renderNodeGrid)}
            </div>
          ) : (
            <div>{filteredNodes.map(renderNodeList)}</div>
          )}
        </div>
      </div>

      {/* Multi-select action bar — normal views */}
      {view !== "paperera" && selectedIds.size > 1 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionats</span>
          <div className="w-px h-16 bg-white/20" />
          <button
            onClick={() => setMoveNodeIds(Array.from(selectedIds))}
            className="flex items-center gap-6 text-[13px] hover:text-blue-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"
          >
            <FolderInput size={14} /> Moure
          </button>
          <button
            onClick={downloadSelectedAsZip}
            className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Download size={14} /> ZIP
          </button>
          <button
            onClick={deleteSelected}
            className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Trash2 size={14} /> Eliminar
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="p-4 hover:bg-white/10 rounded-lg ml-4 transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Feature 4: Trash multi-select action bar */}
      {view === "paperera" && selectedIds.size > 1 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionats</span>
          <div className="w-px h-16 bg-white/20" />
          <button
            onClick={restoreSelected}
            className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"
          >
            <RotateCcw size={14} /> Restaurar
          </button>
          <button
            onClick={deleteSelectedPermanently}
            className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Trash2 size={14} /> Eliminar def.
          </button>
          <button onClick={() => setSelectedIds(new Set())} className="p-4 hover:bg-white/10 rounded-lg ml-4">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Info panel */}
      {panelNode && panelNode.tipus === "FITXER" && view !== "paperera" && (
        <DrivePreviewPanel
          node={panelNode as Parameters<typeof DrivePreviewPanel>[0]["node"]}
          onClose={() => setPanelNode(null)}
          onToggleStar={() => toggleStar(panelNode)}
          onReprocessIA={() => reprocessIA(panelNode)}
          onTagsChange={(tags) => handleTagsChange(panelNode.id, tags)}
        />
      )}

      {/* Visualitzador complet */}
      {viewerNode && (
        <DriveViewer
          node={viewerNode}
          onClose={() => setViewerNode(null)}
          onSaved={() => { fetchNodes(); toastSuccess("Desat correctament"); }}
          allNodes={nodes.filter((n) => n.tipus !== "CARPETA").map((n) => ({ id: n.id, nom: n.nom, mimetype: n.mimetype }))}
        />
      )}

      {/* Modal de compartició */}
      {shareNode && (
        <DriveShareModal
          nodeId={shareNode.id}
          nodeName={shareNode.nom}
          onClose={() => setShareNode(null)}
        />
      )}

      {/* Modal de moure */}
      {moveNodeIds.length > 0 && (
        <DriveMoveModal
          nodeIds={moveNodeIds}
          onClose={() => setMoveNodeIds([])}
          onMoved={() => { setMoveNodeIds([]); setSelectedIds(new Set()); fetchNodes(); toastSuccess("Mogut correctament"); }}
        />
      )}

      {/* Mobile FAB — upload button */}
      {view !== "paperera" && view !== "recent" && (
        <button
          onClick={() => setShowUpload((v) => !v)}
          className="lg:hidden fixed bottom-80 right-16 z-50 w-56 h-56 rounded-full bg-brand text-white shadow-xl flex items-center justify-center active:scale-95 transition-transform"
          title="Pujar fitxer"
        >
          <Plus size={24} />
        </button>
      )}

      {/* Context menu */}
      {contextMenu && (
        <DriveContextMenu
          node={contextMenu.node}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onInfo={contextMenu.node.tipus === "FITXER" ? () => setPanelNode(contextMenu.node) : undefined}
          onRename={() => startRename(contextMenu.node)}
          onDelete={() => deleteNode(contextMenu.node)}
          onToggleStar={() => toggleStar(contextMenu.node)}
          onShare={() => setShareNode(contextMenu.node)}
          onReprocessIA={contextMenu.node.tipus === "FITXER" ? () => reprocessIA(contextMenu.node) : undefined}
          onMove={() => setMoveNodeIds([contextMenu.node.id])}
          onColorChange={contextMenu.node.tipus === "CARPETA" ? handleColorChange : undefined}
          onDuplicate={contextMenu.node.tipus === "FITXER" ? () => handleDuplicate(contextMenu.node) : undefined}
        />
      )}
    </div>
  );
}
