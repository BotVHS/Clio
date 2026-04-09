"use client";

import { useState, useEffect, useCallback } from "react";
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
import type { DriveNode } from "@/components/drive/DriveCard";
import type { BreadcrumbItem } from "@/components/drive/DriveBreadcrumb";
import { Trash2, RotateCcw, Menu } from "lucide-react";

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
  // selectedNode: highlighted (visual selection only)
  const [selectedNode, setSelectedNode] = useState<DriveNode | null>(null);
  // panelNode: node shown in the info panel (right-click → Info)
  const [panelNode, setPanelNode] = useState<DriveNode | null>(null);
  const [viewerNode, setViewerNode] = useState<DriveNode | null>(null);
  const [shareNode, setShareNode] = useState<DriveNode | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showUpload, setShowUpload] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [trashNodes, setTrashNodes] = useState<DriveNode[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isCompartit = view === "comú";
  const isAdmin = session?.user?.role === "ADMIN";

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

  // Reset on view change
  useEffect(() => {
    setCurrentFolderId(null);
    setBreadcrumb([]);
    setSelectedNode(null);
    setPanelNode(null);
    setViewerNode(null);
  }, [view]);

  // Close context menu on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setContextMenu(null); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  function openFolder(node: DriveNode) {
    setCurrentFolderId(node.id);
    setBreadcrumb((prev) => [...prev, { id: node.id, nom: node.nom }]);
    setSelectedNode(null);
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
    setPanelNode(null);
  }

  function handleNodeClick(node: DriveNode) {
    // Carpetes: navegar directament
    if (node.tipus === "CARPETA") {
      openFolder(node);
      return;
    }
    // Fitxers: selecció visual SENSE obrir el panell
    setSelectedNode((prev) => prev?.id === node.id ? null : node);
  }

  function handleNodeDoubleClick(node: DriveNode) {
    // Doble clic → obrir visualitzador complet
    if (node.tipus === "FITXER") {
      setViewerNode(node);
    }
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

  const displayNodes = view === "paperera" ? trashNodes : nodes;
  const filteredNodes = searchQuery
    ? displayNodes.filter((n) => n.nom.toLowerCase().includes(searchQuery.toLowerCase()))
    : displayNodes;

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

    if (view === "paperera") {
      return (
        <div key={node.id} className="relative" onClick={(e) => e.stopPropagation()}>
          <DriveCard
            node={node}
            selected={selectedNode?.id === node.id}
            onClick={() => setSelectedNode(node)}
            onContextMenu={(e) => handleContextMenu(e, node)}
          />
          <button
            onClick={() => restoreFromTrash(node)}
            className="absolute bottom-8 right-8 p-4 bg-background border border-border rounded-small text-text-tertiary hover:text-brand transition-colors"
            title="Restaurar"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      );
    }

    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveCard
          node={node}
          selected={selectedNode?.id === node.id}
          onClick={() => handleNodeClick(node)}
          onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)}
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

    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveListItem
          node={node}
          selected={selectedNode?.id === node.id}
          onClick={() => view === "paperera" ? setSelectedNode(node) : handleNodeClick(node)}
          onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)}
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
            {isAdmin && (
              <button onClick={emptyTrash} className="flex items-center gap-6 text-[12px] text-red-500 hover:text-red-600 transition-colors">
                <Trash2 size={13} /> Buidar paperera
              </button>
            )}
          </div>
        )}

        {/* Nodes */}
        <div
          className="flex-1 overflow-auto px-16 py-12"
          onClick={() => { setContextMenu(null); setSelectedNode(null); }}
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
                {view === "paperera" ? "La paperera és buida" : "Aquesta carpeta és buida"}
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

      {/* Info panel — fixed overlay, no layout shift */}
      {panelNode && panelNode.tipus === "FITXER" && view !== "paperera" && (
        <DrivePreviewPanel
          node={panelNode as Parameters<typeof DrivePreviewPanel>[0]["node"]}
          onClose={() => setPanelNode(null)}
          onToggleStar={() => toggleStar(panelNode)}
          onReprocessIA={() => reprocessIA(panelNode)}
        />
      )}

      {/* Visualitzador complet */}
      {viewerNode && (
        <DriveViewer
          node={viewerNode}
          onClose={() => setViewerNode(null)}
          onSaved={() => { fetchNodes(); toastSuccess("Desat correctament"); }}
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
        />
      )}
    </div>
  );
}
