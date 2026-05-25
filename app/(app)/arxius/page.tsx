"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/ui/Toast";
import { DriveSidebar } from "@/components/drive/DriveSidebar";
import { EspaiComuHome } from "@/components/drive/EspaiComuHome";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { DriveCard } from "@/components/drive/DriveCard";
import { DriveListItem } from "@/components/drive/DriveListItem";
import { DrivePreviewPanel } from "@/components/drive/DrivePreviewPanel";
import { DriveContextMenu } from "@/components/drive/DriveContextMenu";
import { DriveViewer } from "@/components/drive/DriveViewer";
import { DriveShareModal } from "@/components/drive/DriveShareModal";
import { DriveMoveModal } from "@/components/drive/DriveMoveModal";
import type { DriveNode } from "@/components/drive/DriveCard";
import type { BreadcrumbItem } from "@/components/drive/DriveBreadcrumb";
import {
  Trash2, RotateCcw, FolderInput, X, Download, Plus, Upload,
  Clock, Star, Globe, Home, Check, File, Image, Film, Music,
} from "lucide-react";

type SidebarView = "privat" | "estelat" | "recent" | "comú" | "paperera";

interface ContextMenuState {
  node: DriveNode;
  x: number;
  y: number;
}

interface UploadFileState {
  name: string;
  size: number;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

const EMPTY_STATE: Record<SidebarView, { icon: React.ElementType; title: string; subtitle: string }> = {
  privat:   { icon: Home,   title: "Encara no tens cap arxiu",       subtitle: "Puja el primer fitxer o crea una carpeta" },
  estelat:  { icon: Star,   title: "Cap arxiu destacat",             subtitle: "Marca arxius amb ★ per trobar-los ràpidament" },
  recent:   { icon: Clock,  title: "Sense activitat recent",         subtitle: "Els fitxers que obris o modifiquis apareixeran aquí" },
  comú:     { icon: Globe,  title: "L'espai comú és buit",           subtitle: "Puja documents per compartir-los amb tot l'equip" },
  paperera: { icon: Trash2, title: "La paperera és buida",           subtitle: "Els arxius eliminats apareixeran aquí" },
};

function getFileIcon(file: File) {
  const mime = file.type.toLowerCase();
  if (mime.startsWith("image/")) return <Image size={13} className="text-blue-400 shrink-0" />;
  if (mime.startsWith("video/")) return <Film size={13} className="text-purple-400 shrink-0" />;
  if (mime.startsWith("audio/")) return <Music size={13} className="text-pink-400 shrink-0" />;
  return <File size={13} className="text-gray-400 shrink-0" />;
}

function formatSizeNum(bytes: number): string {
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

export default function ArxiusPage() {
  const { data: session } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();

  // ─── Drive state ─────────────────────────────────────────────────────────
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
  const [searchQuery, setSearchQuery] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [backgroundMenu, setBackgroundMenu] = useState<{ x: number; y: number } | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [trashNodes, setTrashNodes] = useState<DriveNode[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [searchScope, setSearchScope] = useState<"all" | "current">("all");

  // ─── Upload state ─────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadStates, setUploadStates] = useState<UploadFileState[]>([]);
  const [globalDragOver, setGlobalDragOver] = useState(false);

  const isUploading = uploadStates.some((u) => u.status === "uploading");
  const allDone = uploadStates.length > 0 && uploadStates.every((u) => u.status === "done" || u.status === "error");

  const isCompartit = view === "comú";

  // ─── Fetch nodes ─────────────────────────────────────────────────────────
  // FIX C2: AbortController per cancel·lar peticions obsoletes i evitar race conditions
  // (navegació ràpida entre carpetes que podria mostrar nodes de la carpeta equivocada)
  const fetchAbortRef = useRef<AbortController | null>(null);

  const fetchNodes = useCallback(async () => {
    // Cancel·la qualsevol petició anterior en vol
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = new AbortController();
    const { signal } = fetchAbortRef.current;

    const safeFetch = async (url: string) => {
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      return res.json();
    };

    setLoading(true);
    try {
      if (view === "paperera") {
        const data = await safeFetch("/api/drive/trash");
        if (data) setTrashNodes(data);
        return;
      }
      if (view === "recent") {
        const data = await safeFetch("/api/drive/recent");
        if (data) setNodes(data);
        return;
      }
      if (view === "estelat") {
        const data = await safeFetch("/api/drive/nodes?estelat=true");
        if (data) setNodes(data);
        return;
      }
      const params = new URLSearchParams();
      if (currentFolderId) params.set("parentId", currentFolderId);
      if (isCompartit) params.set("shared", "true");
      const data = await safeFetch(`/api/drive/nodes?${params}`);
      if (data) setNodes(data);
    } catch (err) {
      // Ignora errors d'abort (navegació ràpida) — tot altre error es relança
      if (err instanceof Error && err.name === "AbortError") return;
      console.error("[drive] fetchNodes error:", err);
    } finally {
      setLoading(false);
    }
  }, [view, currentFolderId, isCompartit]);

  useEffect(() => {
    fetchNodes();
    return () => { fetchAbortRef.current?.abort(); };
  }, [fetchNodes]);

  // Load user preferences from localStorage on mount
  useEffect(() => {
    const savedView = localStorage.getItem("drive.view.mode");
    const savedSort = localStorage.getItem("drive.view.sort");
    if (savedView === "grid" || savedView === "list") setViewMode(savedView);
    if (savedSort === "nom" || savedSort === "creat" || savedSort === "mida") {
      setSortBy(savedSort === "creat" ? "date" : savedSort === "mida" ? "size" : "name");
    }
  }, []);

  // Resolve URL path to folder on initial load (e.g. /arxius/carpeta-1/carpeta-2)
  useEffect(() => {
    const pathname = window.location.pathname;
    const prefix = '/arxius/';
    if (!pathname.startsWith(prefix)) return;
    const rest = pathname.slice(prefix.length);
    if (!rest || rest === '') return;
    const segments = rest.split('/').filter(Boolean).map(decodeURIComponent);
    // Skip known static sub-routes
    const STATIC_ROUTES = ['configuracio', 'estadistiques', 'cerca'];
    if (segments.length === 0 || STATIC_ROUTES.includes(segments[0])) return;

    async function resolveSegments() {
      let parentId: string | null = null;
      const bc: BreadcrumbItem[] = [];
      for (const seg of segments) {
        try {
          const qs = parentId
            ? `?parentId=${encodeURIComponent(parentId)}&shared=false`
            : `?shared=false`;
          const res = await fetch(`/api/drive/nodes${qs}`);
          if (!res.ok) break;
          const allNodes: DriveNode[] = await res.json();
          const match = allNodes.find((n) => n.nom === seg && n.tipus === 'CARPETA');
          if (!match) break;
          bc.push({ id: match.id, nom: match.nom });
          parentId = match.id;
        } catch { break; }
      }
      if (bc.length > 0) {
        setCurrentFolderId(bc[bc.length - 1].id);
        setBreadcrumb(bc);
      }
    }
    resolveSegments();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setCurrentFolderId(null);
    setBreadcrumb([]);
    setSelectedNode(null);
    setSelectedIds(new Set());
    setPanelNode(null);
    setViewerNode(null);
    setSearchQuery("");
  }, [view]);

  // ─── Upload logic ─────────────────────────────────────────────────────────
  function startUpload(files: FileList | File[]) {
    const fileArr = Array.from(files).slice(0, 20);
    if (!fileArr.length) return;

    const initial: UploadFileState[] = fileArr.map((f) => ({
      name: f.name,
      size: f.size,
      progress: 0,
      status: "uploading",
    }));
    setUploadStates(initial);

    const fd = new FormData();
    for (const f of fileArr) fd.append("files", f);
    if (currentFolderId) fd.append("parentId", currentFolderId);
    if (isCompartit) fd.append("esCompartit", "true");

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setUploadStates((prev) => prev.map((u) => ({ ...u, progress: pct })));
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploadStates((prev) => prev.map((u) => ({ ...u, status: "done", progress: 100 })));
        fetchNodes();
        setTimeout(() => setUploadStates([]), 3500);
      } else {
        let errorMsg = "Error pujant";
        try { errorMsg = JSON.parse(xhr.responseText).error ?? errorMsg; } catch {}
        setUploadStates((prev) => prev.map((u) => ({ ...u, status: "error", error: errorMsg })));
      }
    });

    xhr.addEventListener("error", () => {
      setUploadStates((prev) => prev.map((u) => ({ ...u, status: "error", error: "Error de xarxa" })));
    });

    xhr.open("POST", "/api/drive/upload");
    xhr.send(fd);
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) startUpload(e.target.files);
    e.target.value = "";
  }

  // Global drag & drop handlers
  function handleContentDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (view !== "paperera" && view !== "recent" && e.dataTransfer.types.includes("Files")) {
      setGlobalDragOver(true);
    }
  }
  function handleContentDragLeave(e: React.DragEvent) {
    // Only clear if leaving the content area entirely
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setGlobalDragOver(false);
    }
  }
  function handleContentDrop(e: React.DragEvent) {
    e.preventDefault();
    setGlobalDragOver(false);
    // Ignore internal card drags (nodeId present = moving a Drive node, not an OS file drop)
    const internalNodeId = e.dataTransfer.getData("nodeId");
    if (!internalNodeId && e.dataTransfer.files.length && view !== "paperera" && view !== "recent") {
      startUpload(e.dataTransfer.files);
    }
  }

  // ─── Keyboard shortcuts ───────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const isInput = tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement).isContentEditable;

      if (e.key === "Escape") {
        setContextMenu(null);
        setBackgroundMenu(null);
        setSelectedIds(new Set());
        if (!renameId) { setSelectedNode(null); setPanelNode(null); }
        setRenameId(null);
        return;
      }
      if (isInput) return;
      if (e.key === "F2" && selectedNode && view !== "paperera") {
        e.preventDefault(); startRename(selectedNode); return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNode && view !== "paperera" && view !== "recent") {
        e.preventDefault(); deleteNode(selectedNode); return;
      }
      if ((e.key === "Enter" || e.key === " ") && selectedNode) {
        e.preventDefault(); handleNodeDoubleClick(selectedNode); return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, renameId, view]);

  // ─── Navigation ───────────────────────────────────────────────────────────
  function buildUrlPath(bc: BreadcrumbItem[]): string {
    if (bc.length === 0) return '/arxius';
    return '/arxius/' + bc.map((b) => encodeURIComponent(b.nom)).join('/');
  }

  function openFolder(node: DriveNode) {
    const newBreadcrumb = [...breadcrumb, { id: node.id, nom: node.nom }];
    setCurrentFolderId(node.id);
    setBreadcrumb(newBreadcrumb);
    setSelectedNode(null); setSelectedIds(new Set()); setPanelNode(null);
    if (view === 'privat') {
      window.history.replaceState(null, '', buildUrlPath(newBreadcrumb));
    }
  }
  function navigateTo(id: string | null) {
    let newBreadcrumb: BreadcrumbItem[];
    if (id === null) {
      setCurrentFolderId(null);
      newBreadcrumb = [];
      setBreadcrumb([]);
    } else {
      const idx = breadcrumb.findIndex((b) => b.id === id);
      setCurrentFolderId(id);
      newBreadcrumb = breadcrumb.slice(0, idx + 1);
      setBreadcrumb(newBreadcrumb);
    }
    setSelectedNode(null); setSelectedIds(new Set()); setPanelNode(null);
    if (view === 'privat') {
      window.history.replaceState(null, '', buildUrlPath(newBreadcrumb));
    }
  }

  // ─── Selection ────────────────────────────────────────────────────────────
  function handleNodeClick(node: DriveNode) {
    if (clickTimerRef.current) { clearTimeout(clickTimerRef.current); clickTimerRef.current = null; }
    if (selectedNode?.id === node.id) {
      clickTimerRef.current = setTimeout(() => { setSelectedNode(null); setPanelNode(null); }, 250);
    } else {
      setSelectedNode(node);
      setSelectedIds(new Set());
      if (node.tipus === "FITXER") {
        // Delay panel so the 2nd click of a double-click doesn't hit the backdrop
        clickTimerRef.current = setTimeout(() => { setPanelNode(node); }, 250);
      } else {
        setPanelNode(null);
      }
    }
  }
  function handleNodeDoubleClick(node: DriveNode) {
    // Cancel any pending single-click action (panel open)
    if (clickTimerRef.current) { clearTimeout(clickTimerRef.current); clickTimerRef.current = null; }
    if (node.tipus === "CARPETA") openFolder(node);
    else setViewerNode(node);
  }
  function handleNodeSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectedNode(null); setPanelNode(null);
  }
  function handleContextMenu(e: React.MouseEvent, node: DriveNode) {
    e.preventDefault(); e.stopPropagation();
    setSelectedNode(node);
    if (node.tipus === "FITXER") setPanelNode(node);
    setContextMenu({ node, x: e.clientX, y: e.clientY });
  }

  // ─── CRUD ─────────────────────────────────────────────────────────────────
  async function createFolder() {
    const nom = prompt("Nom de la nova carpeta:");
    if (!nom?.trim()) return;
    const res = await fetch("/api/drive/nodes/folder", {
      method: "POST", headers: { "Content-Type": "application/json" },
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
    await Promise.all(Array.from(selectedIds).map((id) => fetch(`/api/drive/nodes/${id}`, { method: "DELETE" })));
    toastSuccess(`${selectedIds.size} elements eliminats`);
    setSelectedIds(new Set()); fetchNodes();
  }

  async function toggleStar(node: DriveNode) {
    const res = await fetch(`/api/drive/nodes/${node.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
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
    if (res.ok) toastSuccess("Processament IA iniciat"); else toastError("Error");
  }

  async function syncFiles() {
    const res = await fetch("/api/drive/sync", { method: "POST" });
    if (res.ok) {
      const d = await res.json();
      toastSuccess(`Sincronitzat: ${d.removed} arxiu${d.removed !== 1 ? "s" : ""} eliminat${d.removed !== 1 ? "s" : ""} de la BD`);
      fetchNodes();
    } else {
      toastError("Error sincronitzant arxius");
    }
  }

  async function handleTagsChange(nodeId: string, tags: string[]) {
    const res = await fetch(`/api/drive/nodes/${nodeId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    if (res.ok) {
      setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, tags } : n));
      if (panelNode?.id === nodeId) setPanelNode((prev) => prev ? { ...prev, tags } : null);
    }
  }

  function startRename(node: DriveNode) { setRenameId(node.id); setRenameName(node.nom); }

  async function submitRename(nodeId: string) {
    if (!renameName.trim()) { setRenameId(null); return; }
    const res = await fetch(`/api/drive/nodes/${nodeId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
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
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ color }),
    });
    if (res.ok) setNodes((prev) => prev.map((n) => n.id === id ? { ...n, color } : n));
  }

  async function restoreFromTrash(node: DriveNode) {
    const res = await fetch(`/api/drive/restore/${node.id}`, { method: "POST" });
    if (res.ok) { toastSuccess("Restaurat"); fetchNodes(); } else toastError("Error");
  }

  async function emptyTrash() {
    if (!confirm("Buidar paperera? Tots els fitxers s'eliminaran definitivament.")) return;
    const res = await fetch("/api/drive/trash/empty", { method: "POST" });
    if (res.ok) { toastSuccess("Paperera buidada"); fetchNodes(); } else toastError("Error");
  }

  async function handleDropInto(draggedNodeId: string, targetFolderId: string) {
    if (draggedNodeId === targetFolderId) return;
    const res = await fetch(`/api/drive/nodes/${draggedNodeId}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: targetFolderId }),
    });
    if (res.ok) { toastSuccess("Fitxer mogut"); fetchNodes(); }
    else { const d = await res.json().catch(() => ({})); toastError(d.error ?? "Error movent"); }
  }

  async function handleDuplicate(node: DriveNode) {
    const res = await fetch(`/api/drive/nodes/${node.id}/duplicate`, { method: "POST" });
    if (res.ok) { toastSuccess("Còpia creada"); fetchNodes(); } else toastError("Error duplicant");
  }

  async function restoreSelected() {
    await Promise.all(Array.from(selectedIds).map((id) => fetch(`/api/drive/restore/${id}`, { method: "POST" })));
    toastSuccess(`${selectedIds.size} elements restaurats`);
    setSelectedIds(new Set()); fetchNodes();
  }

  async function deleteSelectedPermanently() {
    if (!confirm(`Eliminar definitivament ${selectedIds.size} elements? Aquesta acció no es pot desfer.`)) return;
    await Promise.all(Array.from(selectedIds).map((id) => fetch(`/api/drive/nodes/${id}?permanent=1`, { method: "DELETE" })));
    toastSuccess(`${selectedIds.size} elements eliminats definitivament`);
    setSelectedIds(new Set()); fetchNodes();
  }

  async function downloadSelectedAsZip() {
    if (!selectedIds.size) return;
    const res = await fetch("/api/drive/download-zip", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeIds: Array.from(selectedIds) }),
    });
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `clio-arxius-${Date.now()}.zip`; a.click();
      URL.revokeObjectURL(url);
    } else toastError("Error generant ZIP");
  }

  function exportCsv() {
    const params = new URLSearchParams();
    if (currentFolderId) params.set("parentId", currentFolderId);
    if (isCompartit) params.set("shared", "true");
    window.open(`/api/drive/export-csv?${params}`);
  }

  // ─── Filter + sort ─────────────────────────────────────────────────────────
  const displayNodes = view === "paperera" ? trashNodes : nodes;
  const filteredNodes = useMemo(() => {
    let result = displayNodes;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((n) => n.nom.toLowerCase().includes(q));
    }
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
    if (view !== "paperera") {
      result = [...result].sort((a, b) => {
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

  // ─── Render helpers ───────────────────────────────────────────────────────
  function renderRenameInput(nodeId: string, isGrid: boolean) {
    const cls = isGrid
      ? "w-full px-8 py-4 bg-background border border-brand rounded-small text-[12px] outline-none"
      : "w-full px-12 py-8 bg-background border border-brand rounded-small text-[13px] outline-none mb-2";
    return (
      <input autoFocus value={renameName} onChange={(e) => setRenameName(e.target.value)}
        onBlur={() => submitRename(nodeId)}
        onKeyDown={(e) => { if (e.key === "Enter") submitRename(nodeId); if (e.key === "Escape") setRenameId(null); }}
        className={cls} onClick={(e) => e.stopPropagation()} />
    );
  }

  function renderNodeGrid(node: DriveNode) {
    if (renameId === node.id) return <div key={node.id} className="p-8" onClick={(e) => e.stopPropagation()}>{renderRenameInput(node.id, true)}</div>;
    if (view === "paperera") return (
      <div key={node.id} className="relative" onClick={(e) => e.stopPropagation()}>
        <DriveCard node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => setSelectedNode(node)} onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)} />
        {selectedIds.size === 0 && (
          <button onClick={() => restoreFromTrash(node)}
            className="absolute bottom-8 right-8 p-4 bg-background border border-border rounded-small text-text-tertiary hover:text-brand transition-colors" title="Restaurar">
            <RotateCcw size={12} />
          </button>
        )}
      </div>
    );
    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveCard node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)} onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)} onSelect={(id) => handleNodeSelect(id)}
          onDropInto={handleDropInto} onRenameRequest={(id, nom) => { setRenameId(id); setRenameName(nom); }} />
      </div>
    );
  }

  function renderNodeList(node: DriveNode) {
    if (renameId === node.id) return <div key={node.id} onClick={(e) => e.stopPropagation()}>{renderRenameInput(node.id, false)}</div>;
    if (view === "paperera") return (
      <div key={node.id} className="relative flex items-center" onClick={(e) => e.stopPropagation()}>
        <DriveListItem node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => setSelectedNode(node)} onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)} />
        {selectedIds.size === 0 && (
          <button onClick={() => restoreFromTrash(node)}
            className="ml-8 shrink-0 p-4 bg-background border border-border rounded-small text-text-tertiary hover:text-brand transition-colors" title="Restaurar">
            <RotateCcw size={12} />
          </button>
        )}
      </div>
    );
    return (
      <div key={node.id} onClick={(e) => e.stopPropagation()}>
        <DriveListItem node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)} onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)} onSelect={(id) => handleNodeSelect(id)}
          onDropInto={handleDropInto} onRenameRequest={(id, nom) => { setRenameId(id); setRenameName(nom); }} />
      </div>
    );
  }

  function renderEmptyState() {
    if (searchQuery) return (
      <div className="flex flex-col items-center justify-center h-full gap-10 py-32">
        <div className="w-48 h-48 rounded-full bg-surface border border-border flex items-center justify-center">
          <span className="text-[22px]">🔍</span>
        </div>
        <div className="text-center">
          <p className="text-[14px] font-medium text-text-primary">Cap resultat per &quot;{searchQuery}&quot;</p>
          <p className="text-[12px] text-text-tertiary mt-4">Prova amb un altre terme o canvia el filtre</p>
        </div>
      </div>
    );
    const { icon: Icon, title, subtitle } = EMPTY_STATE[view];
    const showUploadAction = view === "privat" || view === "comú";
    return (
      <div className="flex flex-col items-center justify-center h-full gap-12 py-32">
        <div className="w-56 h-56 rounded-full bg-surface border border-border flex items-center justify-center">
          <Icon size={24} className="text-text-tertiary" />
        </div>
        <div className="text-center">
          <p className="text-[14px] font-medium text-text-primary">{title}</p>
          <p className="text-[12px] text-text-tertiary mt-4">{subtitle}</p>
        </div>
        {showUploadAction && (
          <button onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-6 text-[12px] px-14 py-8 rounded-xl bg-brand text-white hover:bg-brand-hover transition-colors">
            <Plus size={13} /> Pujar fitxer
          </button>
        )}
      </div>
    );
  }

  const showKeyboardHint = selectedNode && view !== "paperera" && view !== "recent";
  const canUpload = view !== "paperera" && view !== "recent";

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex h-[calc(100vh-56px)] lg:h-screen overflow-hidden relative">
      {/* Hidden file inputs */}
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileInputChange} />
      <input ref={folderInputRef} type="file" multiple
        // @ts-expect-error webkitdirectory non-standard
        webkitdirectory="" className="hidden" onChange={handleFileInputChange} />

      {/* Mobile sidebar overlay */}
      {sidebarOpen && <div className="fixed inset-0 z-[35] bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <DriveSidebar activeView={view} onViewChange={(v) => { setView(v); setSidebarOpen(false); window.history.replaceState(null, '', '/arxius'); }}
        mobileOpen={sidebarOpen} onMobileClose={() => setSidebarOpen(false)} />

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <DriveToolbar
          breadcrumb={breadcrumb} onNavigate={navigateTo}
          viewMode={viewMode} onViewModeChange={setViewMode}
          onUpload={() => fileInputRef.current?.click()}
          onNewFolder={createFolder}
          onSearch={setSearchQuery} searchQuery={searchQuery}
          canUpload={canUpload}
          onMenuToggle={() => setSidebarOpen((v) => !v)}
          activeFilter={activeFilter} onFilterChange={setActiveFilter}
          sortBy={sortBy} sortDir={sortDir}
          onSortChange={(by, dir) => { setSortBy(by); setSortDir(dir); }}
          searchScope={searchScope} onSearchScopeChange={setSearchScope}
          onExportCsv={view !== "paperera" && view !== "recent" && view !== "estelat" ? exportCsv : undefined}
        />

        {/* Paperera bar */}
        {view === "paperera" && trashNodes.length > 0 && (
          <div className="flex items-center justify-between px-16 py-8 border-b border-border">
            <p className="text-[12px] text-text-tertiary">{trashNodes.length} element{trashNodes.length !== 1 ? "s" : ""} a la paperera</p>
            <button onClick={emptyTrash} className="flex items-center gap-6 text-[12px] text-red-500 hover:text-red-600 transition-colors">
              <Trash2 size={13} /> Buidar paperera
            </button>
          </div>
        )}

        {/* Content area with global drag & drop */}
        <div
          className="flex-1 overflow-auto px-16 py-12 relative"
          onDragOver={handleContentDragOver}
          onDragLeave={handleContentDragLeave}
          onDrop={handleContentDrop}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
            setBackgroundMenu({ x: e.clientX, y: e.clientY });
          }}
          onClick={() => { setContextMenu(null); setBackgroundMenu(null); setSelectedNode(null); setSelectedIds(new Set()); setPanelNode(null); setViewerNode(null); }}
        >
          {/* Drag overlay */}
          {globalDragOver && (
            <div className="absolute inset-0 z-20 bg-brand/10 border-2 border-dashed border-brand rounded-lg flex flex-col items-center justify-center gap-10 pointer-events-none">
              <Upload size={36} className="text-brand" />
              <p className="text-[15px] font-semibold text-brand">Deixa anar per pujar</p>
              {currentFolderId && <p className="text-[12px] text-brand/70">A la carpeta actual</p>}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-12">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[4/3] bg-surface border border-border rounded-card animate-pulse" />
              ))}
            </div>
          ) : view === "comú" && !currentFolderId && !searchQuery ? (
            <EspaiComuHome
              nodes={filteredNodes}
              onUpload={() => fileInputRef.current?.click()}
              onNewFolder={createFolder}
              onOpenNode={handleNodeDoubleClick}
              renderGrid={() =>
                viewMode === "grid" ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-12">
                    {filteredNodes.map(renderNodeGrid)}
                  </div>
                ) : (
                  <div>{filteredNodes.map(renderNodeList)}</div>
                )
              }
            />
          ) : filteredNodes.length === 0 ? (
            renderEmptyState()
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-12">
              {filteredNodes.map(renderNodeGrid)}
            </div>
          ) : (
            <div>{filteredNodes.map(renderNodeList)}</div>
          )}
        </div>

        {/* Keyboard hint bar */}
        {showKeyboardHint && selectedIds.size === 0 && (
          <div className="px-16 py-6 border-t border-border bg-surface/50 flex items-center gap-12 text-[10px] text-text-tertiary">
            <span><kbd className="px-4 py-1 bg-background border border-border rounded text-[10px]">F2</kbd> Reanomenar</span>
            <span><kbd className="px-4 py-1 bg-background border border-border rounded text-[10px]">Del</kbd> Eliminar</span>
            <span><kbd className="px-4 py-1 bg-background border border-border rounded text-[10px]">Enter</kbd> Obrir</span>
            <span><kbd className="px-4 py-1 bg-background border border-border rounded text-[10px]">Esc</kbd> Deseleccionar</span>
            <span className="ml-auto"><kbd className="px-4 py-1 bg-background border border-border rounded text-[10px]">Ctrl+clic</kbd> Selecció múltiple</span>
          </div>
        )}
      </div>

      {/* Multi-select bar */}
      {view !== "paperera" && selectedIds.size > 1 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionats</span>
          <div className="w-px h-16 bg-white/20" />
          <button onClick={() => setMoveNodeIds(Array.from(selectedIds))} className="flex items-center gap-6 text-[13px] hover:text-blue-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><FolderInput size={14} /> Moure</button>
          <button onClick={downloadSelectedAsZip} className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Download size={14} /> ZIP</button>
          <button onClick={deleteSelected} className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Trash2 size={14} /> Eliminar</button>
          <button onClick={() => setSelectedIds(new Set())} className="p-4 hover:bg-white/10 rounded-lg ml-4 transition-colors"><X size={14} /></button>
        </div>
      )}

      {/* Trash multi-select bar */}
      {view === "paperera" && selectedIds.size > 1 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionats</span>
          <div className="w-px h-16 bg-white/20" />
          <button onClick={restoreSelected} className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><RotateCcw size={14} /> Restaurar</button>
          <button onClick={deleteSelectedPermanently} className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Trash2 size={14} /> Eliminar def.</button>
          <button onClick={() => setSelectedIds(new Set())} className="p-4 hover:bg-white/10 rounded-lg ml-4"><X size={14} /></button>
        </div>
      )}

      {/* Floating upload progress panel */}
      {uploadStates.length > 0 && (
        <div className="fixed bottom-[100px] right-16 lg:right-20 z-[200] bg-white border border-border rounded-xl shadow-2xl p-16 w-[300px] max-h-[380px] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between mb-12 shrink-0">
            <span className="text-[13px] font-semibold text-text-primary">
              {isUploading ? "Pujant fitxers..." : allDone ? "Pujada completada" : "Pujada"}
            </span>
            {allDone && (
              <button onClick={() => setUploadStates([])} className="text-text-tertiary hover:text-text-primary">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="space-y-8 overflow-y-auto flex-1">
            {uploadStates.map((f, i) => (
              <div key={i} className="flex items-center gap-8">
                <div className="shrink-0">{f.status === "done" ? <Check size={13} className="text-green-500" /> : f.status === "error" ? <X size={13} className="text-red-400" /> : getFileIcon({ type: "", name: f.name } as unknown as File)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] text-text-primary truncate">{f.name}</span>
                    <span className="text-[10px] text-text-tertiary shrink-0 ml-4">{formatSizeNum(f.size)}</span>
                  </div>
                  {f.status !== "error" && (
                    <div className="h-[3px] bg-gray-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${f.status === "done" ? "bg-green-400" : "bg-brand"}`}
                        style={{ width: `${f.progress}%` }} />
                    </div>
                  )}
                  {f.status === "error" && f.error && <p className="text-[10px] text-red-500 truncate">{f.error}</p>}
                </div>
              </div>
            ))}
          </div>
          {isUploading && (
            <button onClick={() => xhrRef.current?.abort()}
              className="mt-10 text-[11px] text-text-tertiary hover:text-red-500 transition-colors text-center shrink-0">
              Cancel·lar pujada
            </button>
          )}
        </div>
      )}

      {/* Panels & Modals */}
      {panelNode && panelNode.tipus === "FITXER" && view !== "paperera" && (
        <DrivePreviewPanel
          node={panelNode as Parameters<typeof DrivePreviewPanel>[0]["node"]}
          onClose={() => { setPanelNode(null); setSelectedNode(null); setViewerNode(null); }}
          onToggleStar={() => toggleStar(panelNode)}
          onReprocessIA={() => reprocessIA(panelNode)}
          onTagsChange={(tags) => handleTagsChange(panelNode.id, tags)}
          onOpenViewer={() => setViewerNode(panelNode)}
          hideOnMobileWhenViewerOpen={!!viewerNode}
        />
      )}
      {viewerNode && (
        <DriveViewer node={viewerNode} onClose={() => { setViewerNode(null); }}
          sidebarWidth={panelNode ? 300 : 0}
          onSaved={() => { fetchNodes(); toastSuccess("Desat correctament"); }}
          allNodes={nodes.filter((n) => n.tipus !== "CARPETA").map((n) => ({ id: n.id, nom: n.nom, mimetype: n.mimetype }))}
          mobileInfoNode={panelNode ?? undefined}
        />
      )}
      {backgroundMenu && (
        <div
          className="fixed inset-0 z-[999]"
          onClick={() => setBackgroundMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setBackgroundMenu(null); }}
        >
          <div
            className="absolute bg-surface border border-border rounded-card shadow-card-hover py-4 min-w-[180px]"
            style={{
              top: Math.min(backgroundMenu.y, window.innerHeight - 200),
              left: Math.min(backgroundMenu.x, window.innerWidth - 200),
            }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            {canUpload && (
              <button
                onClick={() => { fileInputRef.current?.click(); setBackgroundMenu(null); }}
                className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
              >
                <Upload size={13} />
                Pujar fitxers
              </button>
            )}
            {(view === "privat" || view === "comú") && (
              <button
                onClick={() => { createFolder(); setBackgroundMenu(null); }}
                className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
              >
                <Plus size={13} />
                Nova carpeta
              </button>
            )}
            <div className="h-px bg-border mx-8 my-4" />
            <button
              onClick={() => { fetchNodes(); setBackgroundMenu(null); }}
              className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
            >
              <RotateCcw size={13} />
              Actualitzar
            </button>
            <button
              onClick={() => { syncFiles(); setBackgroundMenu(null); }}
              className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
            >
              <Check size={13} />
              Sincronitzar arxius
            </button>
          </div>
        </div>
      )}
      {shareNode && <DriveShareModal nodeId={shareNode.id} nodeName={shareNode.nom} nodeType={shareNode.tipus} onClose={() => setShareNode(null)} />}
      {moveNodeIds.length > 0 && (
        <DriveMoveModal nodeIds={moveNodeIds} onClose={() => setMoveNodeIds([])}
          onMoved={() => { setMoveNodeIds([]); setSelectedIds(new Set()); fetchNodes(); toastSuccess("Mogut correctament"); }} />
      )}

      {/* Mobile FAB */}
      {canUpload && (
        <button onClick={() => fileInputRef.current?.click()}
          className="lg:hidden fixed bottom-80 right-16 z-50 w-56 h-56 rounded-full bg-brand text-white shadow-xl flex items-center justify-center active:scale-95 transition-transform" title="Pujar fitxer">
          <Plus size={24} />
        </button>
      )}

      {/* Context menu */}
      {contextMenu && (
        <DriveContextMenu node={contextMenu.node} x={contextMenu.x} y={contextMenu.y}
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
