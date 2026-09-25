"use client";

import { UploadQueue } from "@/lib/drive-upload-client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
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
import { DRIVE_QUOTA_CHANGED_EVENT } from "@/components/drive/DriveQuotaBar";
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
  id: string;
  name: string;
  size: number;
  progress: number;
  status: "pending" | "uploading" | "done" | "error" | "cancelled";
  error?: string;
}

// Recorre recursivament les carpetes deixades anar (drag & drop) conservant la ruta relativa
async function collectDroppedFiles(dt: DataTransfer): Promise<{ files: File[]; relativePaths: (string | null)[] }> {
  const files: File[] = [];
  const relativePaths: (string | null)[] = [];
  type Entry = { isFile: boolean; isDirectory: boolean; name: string; fullPath: string };
  type FileEntry = Entry & { file: (ok: (f: File) => void, ko: (e: unknown) => void) => void };
  type DirEntry = Entry & { createReader: () => { readEntries: (ok: (e: Entry[]) => void, ko: (e: unknown) => void) => void } };
  const entries: Entry[] = [];
  for (const item of Array.from(dt.items)) {
    const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }
  if (!entries.some((e) => e.isDirectory)) {
    const plain = Array.from(dt.files);
    return { files: plain, relativePaths: plain.map(() => null) };
  }
  async function walk(entry: Entry): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((ok, ko) => (entry as FileEntry).file(ok, ko)).catch(() => null);
      if (file) {
        files.push(file);
        const rel = entry.fullPath.replace(/^\/+/, "");
        relativePaths.push(rel.includes("/") ? rel : null);
      }
    } else if (entry.isDirectory) {
      const reader = (entry as DirEntry).createReader();
      // readEntries retorna els resultats en lots: cal cridar-lo fins que torni buit
      for (;;) {
        const batch = await new Promise<Entry[]>((ok, ko) => reader.readEntries(ok, ko)).catch(() => [] as Entry[]);
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  }
  for (const entry of entries) await walk(entry);
  return { files, relativePaths };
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

// Col·lació catalana (ç, accents, l·l) i ordenació numèrica natural ("Doc 2" < "Doc 10")
const collator = new Intl.Collator("ca", { numeric: true, sensitivity: "base" });

// Preferències (compartides amb /arxius/configuracio)
const PREF_VIEW_MODE = "drive.view.mode";   // "grid" | "list"
const PREF_SORT = "drive.view.sort";        // "nom" | "creat" | "mida"
const PREF_SORT_DIR = "drive.view.sortDir"; // "asc" | "desc" (només des de la barra d'eines)
const SORT_FROM_PREF: Record<string, { by: string; dir: "asc" | "desc" }> = {
  nom: { by: "name", dir: "asc" },
  creat: { by: "date", dir: "desc" },
  mida: { by: "size", dir: "desc" },
};
const SORT_TO_PREF: Record<string, string> = { name: "nom", date: "creat", size: "mida" };

function readPref(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePref(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* mode privat / quota plena */ }
}

function isAbortError(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === "AbortError";
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

function notifyQuotaChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DRIVE_QUOTA_CHANGED_EVENT));
}

/** Parseja una mida serialitzada (BigInt → string) de forma segura */
function sizeOf(n: DriveNode): number {
  const v = Number(n.mida ?? 0);
  return isFinite(v) ? v : 0;
}

function timeOf(d?: string): number {
  if (!d) return 0;
  const t = new Date(d).getTime();
  return isNaN(t) ? 0 : t;
}

export default function ArxiusPage() {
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
  const uploadQueueRef = useRef<UploadQueue | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadStates, setUploadStates] = useState<UploadFileState[]>([]);
  const [globalDragOver, setGlobalDragOver] = useState(false);

  const isUploading = uploadStates.some((u) => u.status === "uploading" || u.status === "pending");
  const allDone = uploadStates.length > 0 && !isUploading;

  const isCompartit = view === "comú";
  // Només es pot pujar/crear carpetes on hi ha una ubicació real (no a Destacats/Recent/Paperera)
  const canUpload = view === "privat" || view === "comú";
  // Estat actual en refs per a callbacks asíncrons (evita closures obsoletes)
  const renameIdRef = useRef<string | null>(null);
  renameIdRef.current = renameId;
  // Resultats de la cerca global ("Tot el Drive")
  const [remoteHits, setRemoteHits] = useState<DriveNode[]>([]);
  const [remoteSearching, setRemoteSearching] = useState(false);

  // ─── Fetch nodes ─────────────────────────────────────────────────────────
  // FIX C2: AbortController per cancel·lar peticions obsoletes i evitar race conditions
  // (navegació ràpida entre carpetes que podria mostrar nodes de la carpeta equivocada)
  const fetchAbortRef = useRef<AbortController | null>(null);

  const fetchNodesImpl = useCallback(async () => {
    // Cancel·la qualsevol petició anterior en vol
    fetchAbortRef.current?.abort();
    const ctrl = new AbortController();
    fetchAbortRef.current = ctrl;
    const { signal } = ctrl;

    const load = async (url: string): Promise<DriveNode[] | null> => {
      const res = await fetch(url, { signal });
      if (!res.ok) {
        if (!signal.aborted) toastError(await readApiError(res, "No s'han pogut carregar els arxius"));
        return null;
      }
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    };

    setLoading(true);
    try {
      if (view === "paperera") {
        const data = await load("/api/drive/trash");
        if (!signal.aborted) setTrashNodes(data ?? []);
        return;
      }
      let url: string;
      if (view === "recent") url = "/api/drive/recent";
      else if (view === "estelat") url = "/api/drive/nodes?estelat=true";
      else {
        const params = new URLSearchParams();
        if (currentFolderId) params.set("parentId", currentFolderId);
        if (isCompartit) params.set("shared", "true");
        url = `/api/drive/nodes?${params}`;
      }
      const data = await load(url);
      // En cas d'error no es mostren els nodes d'una altra carpeta/vista
      if (!signal.aborted) setNodes(data ?? []);
    } catch (err) {
      // Ignora errors d'abort (navegació ràpida)
      if (isAbortError(err)) return;
      console.error("[drive] fetchNodes error:", err);
      if (!signal.aborted) toastError("Error de connexió carregant els arxius");
    } finally {
      // Només la petició vigent pot apagar l'indicador de càrrega
      if (fetchAbortRef.current === ctrl) setLoading(false);
    }
  }, [view, currentFolderId, isCompartit, toastError]);

  // Referència estable a la darrera versió: els callbacks asíncrons (p.ex. final de pujada)
  // refresquen SEMPRE la carpeta que s'està veient, no la de quan van començar.
  const fetchNodesRef = useRef(fetchNodesImpl);
  fetchNodesRef.current = fetchNodesImpl;
  const fetchNodes = useCallback(() => fetchNodesRef.current(), []);

  useEffect(() => {
    fetchNodesImpl();
    return () => { fetchAbortRef.current?.abort(); };
  }, [fetchNodesImpl]);

  // Load user preferences from localStorage on mount
  useEffect(() => {
    const savedView = readPref(PREF_VIEW_MODE);
    const savedSort = readPref(PREF_SORT);
    const savedDir = readPref(PREF_SORT_DIR);
    if (savedView === "grid" || savedView === "list") setViewMode(savedView);
    const sortPref = savedSort ? SORT_FROM_PREF[savedSort] : undefined;
    if (sortPref) {
      setSortBy(sortPref.by);
      setSortDir(savedDir === "asc" || savedDir === "desc" ? savedDir : sortPref.dir);
    }
  }, []);

  function handleViewModeChange(mode: "grid" | "list") {
    setViewMode(mode);
    writePref(PREF_VIEW_MODE, mode);
  }

  function handleSortChange(by: string, dir: "asc" | "desc") {
    setSortBy(by);
    setSortDir(dir);
    const pref = SORT_TO_PREF[by];
    if (pref) { writePref(PREF_SORT, pref); writePref(PREF_SORT_DIR, dir); }
  }

  // ─── Canvi de vista ──────────────────────────────────────────────────────
  // Es fa de forma síncrona (no amb un useEffect sobre `view`) perquè es pugui
  // canviar de vista i obrir una carpeta en el mateix pas sense que un efecte posterior
  // reiniciï la carpeta actual.
  function changeView(v: SidebarView) {
    setView(v);
    setCurrentFolderId(null);
    setBreadcrumb([]);
    setSelectedNode(null);
    setSelectedIds(new Set());
    setPanelNode(null);
    setViewerNode(null);
    setSearchQuery("");
    setContextMenu(null);
    setBackgroundMenu(null);
    setRenameId(null);
  }

  // ─── URL ↔ carpeta ───────────────────────────────────────────────────────
  // La ruta es desa com a query (?ruta=A/B) perquè /arxius/A/B no existeix com a ruta de Next
  // (un refresc donaria 404).
  function buildUrl(bc: BreadcrumbItem[]): string {
    if (bc.length === 0) return "/arxius";
    return "/arxius?ruta=" + bc.map((b) => encodeURIComponent(b.nom)).join("/");
  }

  // Obre un node per id: construeix la ruta completa pujant pels pares
  // (s'usa per a ?obrir=<id> des de la cerca i per a resultats de "Tot el Drive").
  const openNodeById = useCallback(async (id: string) => {
    type ApiNode = DriveNode & { parentId?: string | null; eliminat?: boolean };
    const getNode = async (nodeId: string): Promise<ApiNode | null> => {
      const res = await fetch(`/api/drive/nodes/${encodeURIComponent(nodeId)}`);
      if (!res.ok) return null;
      return res.json();
    };
    try {
      const target = await getNode(id);
      if (!target || target.eliminat) { toastError("L'arxiu no existeix o no hi tens accés"); return; }
      const chain: BreadcrumbItem[] = [];
      const shared = !!target.esCompartit;
      if (target.tipus === "CARPETA") chain.push({ id: target.id, nom: target.nom });
      let cursor: string | null = target.parentId ?? null;
      for (let i = 0; cursor && i < 50; i++) {
        const parent = await getNode(cursor);
        if (!parent) break;
        chain.unshift({ id: parent.id, nom: parent.nom });
        cursor = parent.parentId ?? null;
      }
      // Si no s'ha pogut resoldre la carpeta pare d'un fitxer, s'obre des de l'arrel
      const folderId: string | null = target.tipus === "CARPETA"
        ? target.id
        : (chain.length > 0 ? chain[chain.length - 1].id : null);
      const v: SidebarView = shared ? "comú" : "privat";
      changeView(v);
      setCurrentFolderId(folderId);
      setBreadcrumb(chain);
      window.history.replaceState(null, "", v === "privat" ? buildUrl(chain) : "/arxius");
      if (target.tipus === "FITXER") {
        setSelectedNode(target);
        setPanelNode(target);
        setViewerNode(target);
      }
    } catch {
      toastError("No s'ha pogut obrir l'arxiu");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toastError]);

  // Resolució inicial de l'URL: ?obrir=<id> (des de /arxius/cerca) o ?ruta=A/B
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const obrir = sp.get("obrir");
    if (obrir) { openNodeById(obrir); return; }
    const ruta = sp.get("ruta");
    if (!ruta) return;
    // URLSearchParams ja descodifica; els noms no poden contenir "/" (validat a l'API)
    const segments = ruta.split("/").filter(Boolean);
    if (segments.length === 0) return;

    let cancelled = false;
    async function resolveSegments() {
      let parentId: string | null = null;
      const bc: BreadcrumbItem[] = [];
      for (const seg of segments) {
        try {
          const qs: string = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
          const res = await fetch(`/api/drive/nodes${qs}`);
          if (!res.ok) break;
          const allNodes: DriveNode[] = await res.json();
          const match = allNodes.find((n) => n.nom === seg && n.tipus === "CARPETA");
          if (!match) break;
          bc.push({ id: match.id, nom: match.nom });
          parentId = match.id;
        } catch { break; }
      }
      if (cancelled) return;
      if (bc.length > 0) {
        setCurrentFolderId(bc[bc.length - 1].id);
        setBreadcrumb(bc);
      }
      // Normalitza l'URL si alguna carpeta ja no existeix
      window.history.replaceState(null, "", buildUrl(bc));
    }
    resolveSegments();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresca la quota quan acaba una pujada
  useEffect(() => {
    if (allDone && uploadStates.some((u) => u.status === "done")) notifyQuotaChanged();
  }, [allDone, uploadStates]);

  // Neteja del temporitzador de clic en desmuntar
  useEffect(() => () => { if (clickTimerRef.current) clearTimeout(clickTimerRef.current); }, []);

  // ─── Upload logic ─────────────────────────────────────────────────────────
  // Pujada per trossos (reanudable, amb reintents) via UploadQueue: suporta fitxers de fins a 3 GB
  function getUploadQueue(): UploadQueue {
    if (!uploadQueueRef.current) {
      uploadQueueRef.current = new UploadQueue({
        concurrency: 3,
        onChange: (items) => setUploadStates(items.map((i) => ({
          id: i.id, name: i.name, size: i.size, progress: i.progress, status: i.status,
          error: i.status === "cancelled" ? "Cancel·lat" : i.error,
        }))),
        onIdle: ({ done, failed }) => {
          if (done) fetchNodes();
          if (!failed) {
            setTimeout(() => {
              const q = uploadQueueRef.current;
              if (q && !q.isBusy && !q.getItems().some((i) => i.status === "error")) q.clearFinished();
            }, 3500);
          }
        },
      });
    }
    return uploadQueueRef.current;
  }

  useEffect(() => () => uploadQueueRef.current?.dispose(), []);

  function startUpload(files: FileList | File[], relativePaths?: (string | null)[]) {
    const fileArr = Array.from(files);
    if (!fileArr.length) return;
    getUploadQueue().add(fileArr, { parentId: currentFolderId, esCompartit: isCompartit, relativePaths });
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) startUpload(e.target.files);
    e.target.value = "";
  }

  // Global drag & drop handlers
  function handleContentDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (canUpload && Array.from(e.dataTransfer.types).includes("Files")) {
      if (!globalDragOver) setGlobalDragOver(true);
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
    if (!internalNodeId && e.dataTransfer.files.length && canUpload) {
      collectDroppedFiles(e.dataTransfer)
        .then(({ files, relativePaths }) => startUpload(files, relativePaths))
        .catch(() => startUpload(e.dataTransfer.files));
    }
  }

  // ─── Keyboard shortcuts ───────────────────────────────────────────────────
  const anyModalOpen = !!viewerNode || !!shareNode || moveNodeIds.length > 0;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;

      if (e.key === "Escape") {
        // L'input de reanomenar gestiona el seu propi Esc; els modals tenen prioritat
        if (isInput || anyModalOpen) return;
        setContextMenu(null);
        setBackgroundMenu(null);
        setSelectedIds(new Set());
        if (!renameId) { setSelectedNode(null); setPanelNode(null); }
        setRenameId(null);
        return;
      }
      // Cap drecera amb un camp de text enfocat, amb un modal/visor obert o amb modificadors
      if (isInput || anyModalOpen || renameId || e.ctrlKey || e.metaKey || e.altKey) return;

      const canModify = view !== "paperera" && view !== "recent";
      if (e.key === "F2" && selectedNode && view !== "paperera") {
        e.preventDefault(); startRename(selectedNode); return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.size > 0) {
          e.preventDefault();
          if (view === "paperera") deleteSelectedPermanently(); else if (canModify) deleteSelected();
          return;
        }
        if (selectedNode && canModify) { e.preventDefault(); deleteNode(selectedNode); return; }
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && selectedNode && view !== "paperera") {
        // Només si el focus és al document o a la mateixa targeta (no a un botó de la barra, etc.)
        const onCard = target.closest?.("[data-drive-node]");
        if (target !== document.body && !onCard) return;
        e.preventDefault(); handleNodeDoubleClick(selectedNode); return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, selectedIds, renameId, view, anyModalOpen]);

  // ─── Navigation ───────────────────────────────────────────────────────────
  function openFolder(node: DriveNode) {
    // Des de Destacats/Recent/cerca global la carpeta no és filla de la ruta actual:
    // es resol la ruta completa i es canvia a l'espai corresponent
    const inList = nodes.some((n) => n.id === node.id);
    if (view === "estelat" || view === "recent" || !inList) {
      openNodeById(node.id);
      return;
    }
    const newBreadcrumb = [...breadcrumb, { id: node.id, nom: node.nom }];
    setCurrentFolderId(node.id);
    setBreadcrumb(newBreadcrumb);
    setSelectedNode(null); setSelectedIds(new Set()); setPanelNode(null);
    setSearchQuery("");
    if (view === "privat") {
      window.history.replaceState(null, "", buildUrl(newBreadcrumb));
    }
  }
  function navigateTo(id: string | null) {
    let newBreadcrumb: BreadcrumbItem[];
    if (id === null) {
      newBreadcrumb = [];
    } else {
      const idx = breadcrumb.findIndex((b) => b.id === id);
      newBreadcrumb = idx >= 0 ? breadcrumb.slice(0, idx + 1) : breadcrumb;
    }
    setCurrentFolderId(id);
    setBreadcrumb(newBreadcrumb);
    setSelectedNode(null); setSelectedIds(new Set()); setPanelNode(null);
    if (view === "privat") {
      window.history.replaceState(null, "", buildUrl(newBreadcrumb));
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
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  function handleContextMenu(e: React.MouseEvent, node: DriveNode) {
    e.preventDefault(); e.stopPropagation();
    setSelectedNode(node);
    if (node.tipus === "FITXER") setPanelNode(node);
    setContextMenu({ node, x: e.clientX, y: e.clientY });
  }

  // ─── CRUD ─────────────────────────────────────────────────────────────────
  /** Executa peticions en paral·lel i retorna quantes han anat bé + el primer error */
  async function runBatch(ids: string[], req: (id: string) => Promise<Response>) {
    const results = await Promise.allSettled(ids.map(req));
    const okIds: string[] = [];
    let firstError: string | undefined;
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "fulfilled" && r.value.ok) { okIds.push(ids[i]); continue; }
      if (!firstError) {
        firstError = r.status === "fulfilled" ? await readApiError(r.value, `Error ${r.value.status}`) : "Error de connexió";
      }
    }
    return { okIds, failed: ids.length - okIds.length, firstError };
  }

  function plural(n: number, sing: string, plur: string) { return `${n} ${n === 1 ? sing : plur}`; }

  function clearIfAffected(ids: string[]) {
    const set = new Set(ids);
    if (selectedNode && set.has(selectedNode.id)) setSelectedNode(null);
    if (panelNode && set.has(panelNode.id)) setPanelNode(null);
    if (viewerNode && set.has(viewerNode.id)) setViewerNode(null);
  }

  async function createFolder() {
    if (!canUpload) return;
    const nom = prompt("Nom de la nova carpeta:")?.trim();
    if (!nom) return;
    try {
      const res = await fetch("/api/drive/nodes/folder", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom, parentId: currentFolderId, esCompartit: isCompartit }),
      });
      if (res.ok) { toastSuccess("Carpeta creada"); fetchNodes(); }
      else toastError(await readApiError(res, "Error creant la carpeta"));
    } catch { toastError("Error de connexió"); }
  }

  async function deleteNode(node: DriveNode) {
    // A la paperera, "Eliminar" vol dir eliminar definitivament
    if (view === "paperera") {
      if (!confirm(`Eliminar definitivament "${node.nom}"? Aquesta acció no es pot desfer.`)) return;
    } else if (!confirm(`Eliminar "${node.nom}"?`)) return;
    const permanent = view === "paperera";
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}${permanent ? "?permanent=1" : ""}`, { method: "DELETE" });
      if (res.ok) {
        toastSuccess(permanent ? "Eliminat definitivament" : "Mogut a la paperera");
        clearIfAffected([node.id]);
        setSelectedIds((prev) => { if (!prev.has(node.id)) return prev; const n = new Set(prev); n.delete(node.id); return n; });
        fetchNodes();
        notifyQuotaChanged();
      } else toastError(await readApiError(res, "Error eliminant"));
    } catch { toastError("Error de connexió"); }
  }

  async function deleteSelected() {
    if (!selectedIds.size) return;
    const ids = Array.from(selectedIds);
    if (!confirm(`Eliminar ${plural(ids.length, "element", "elements")}?`)) return;
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/nodes/${id}`, { method: "DELETE" }));
    if (okIds.length) toastSuccess(`${plural(okIds.length, "element eliminat", "elements eliminats")}`);
    if (failed) toastError(`${plural(failed, "element no s'ha", "elements no s'han")} pogut eliminar${firstError ? `: ${firstError}` : ""}`);
    clearIfAffected(okIds);
    // Es mantenen seleccionats els que han fallat per poder-ho reintentar
    setSelectedIds(new Set(ids.filter((id) => !okIds.includes(id))));
    fetchNodes();
    if (okIds.length) notifyQuotaChanged();
  }

  async function toggleStar(node: DriveNode) {
    const next = !node.estelat;
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estelat: next }),
      });
      if (!res.ok) { toastError(await readApiError(res, "Error actualitzant el destacat")); return; }
      toastSuccess(next ? "Destacat" : "Estrella eliminada");
      if (view === "estelat" && !next) {
        // A la vista Destacats, treure l'estrella treu l'element del llistat
        setNodes((prev) => prev.filter((n) => n.id !== node.id));
        clearIfAffected([node.id]);
        return;
      }
      setNodes((prev) => prev.map((n) => n.id === node.id ? { ...n, estelat: next } : n));
      setSelectedNode((prev) => prev?.id === node.id ? { ...prev, estelat: next } : prev);
      setPanelNode((prev) => prev?.id === node.id ? { ...prev, estelat: next } : prev);
    } catch { toastError("Error de connexió"); }
  }

  async function reprocessIA(node: DriveNode) {
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}/process-ia`, { method: "POST" });
      if (res.ok) toastSuccess("Processament IA iniciat");
      else toastError(await readApiError(res, "Error iniciant el processament IA"));
    } catch { toastError("Error de connexió"); }
  }

  async function syncFiles() {
    try {
      const res = await fetch("/api/drive/sync", { method: "POST" });
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        const removed = Number(d.removed) || 0;
        toastSuccess(`Sincronitzat: ${removed} arxiu${removed !== 1 ? "s" : ""} eliminat${removed !== 1 ? "s" : ""} de la BD`);
        fetchNodes();
        notifyQuotaChanged();
      } else {
        toastError(await readApiError(res, "Error sincronitzant arxius"));
      }
    } catch { toastError("Error de connexió"); }
  }

  async function handleTagsChange(nodeId: string, tags: string[]) {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags }),
      });
      if (res.ok) {
        const updated = await res.json().catch(() => null);
        const clean: string[] = Array.isArray(updated?.tags) ? updated.tags : tags;
        setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, tags: clean } : n));
        setPanelNode((prev) => prev?.id === nodeId ? { ...prev, tags: clean } : prev);
      } else toastError(await readApiError(res, "Error desant les etiquetes"));
    } catch { toastError("Error de connexió"); }
  }

  function startRename(node: DriveNode) { setRenameId(node.id); setRenameName(node.nom); }

  async function submitRename(nodeId: string) {
    // Evita el doble enviament (Enter + blur) i l'enviament després de cancel·lar amb Esc
    if (renameIdRef.current !== nodeId) return;
    renameIdRef.current = null;
    setRenameId(null);
    const nom = renameName.trim();
    const original = nodes.find((n) => n.id === nodeId) ?? trashNodes.find((n) => n.id === nodeId);
    if (!nom || nom === original?.nom) return;
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom }),
      });
      if (res.ok) {
        const updated = await res.json().catch(() => null);
        const finalNom: string = typeof updated?.nom === "string" ? updated.nom : nom;
        toastSuccess("Reanomenat");
        setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, nom: finalNom } : n));
        setSelectedNode((prev) => prev?.id === nodeId ? { ...prev, nom: finalNom } : prev);
        setPanelNode((prev) => prev?.id === nodeId ? { ...prev, nom: finalNom } : prev);
        setViewerNode((prev) => prev?.id === nodeId ? { ...prev, nom: finalNom } : prev);
      } else {
        toastError(await readApiError(res, "Error reanomenant"));
      }
    } catch { toastError("Error de connexió"); }
  }

  function cancelRename() {
    renameIdRef.current = null;
    setRenameId(null);
  }

  async function handleColorChange(id: string, color: string | null) {
    try {
      const res = await fetch(`/api/drive/nodes/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color }),
      });
      if (res.ok) setNodes((prev) => prev.map((n) => n.id === id ? { ...n, color } : n));
      else toastError(await readApiError(res, "Error canviant el color"));
    } catch { toastError("Error de connexió"); }
  }

  async function restoreFromTrash(node: DriveNode) {
    try {
      const res = await fetch(`/api/drive/restore/${node.id}`, { method: "POST" });
      if (res.ok) {
        toastSuccess("Restaurat");
        clearIfAffected([node.id]);
        fetchNodes();
        notifyQuotaChanged();
      } else toastError(await readApiError(res, "Error restaurant"));
    } catch { toastError("Error de connexió"); }
  }

  async function emptyTrash() {
    if (!confirm("Buidar paperera? Tots els fitxers s'eliminaran definitivament.")) return;
    try {
      const res = await fetch("/api/drive/trash/empty", { method: "POST" });
      if (res.ok) {
        toastSuccess("Paperera buidada");
        setSelectedIds(new Set()); setSelectedNode(null);
        fetchNodes();
        notifyQuotaChanged();
      } else toastError(await readApiError(res, "Error buidant la paperera"));
    } catch { toastError("Error de connexió"); }
  }

  async function handleDropInto(draggedNodeId: string, targetFolderId: string) {
    // Si s'arrossega un element de la selecció múltiple, es mou tota la selecció
    const ids = selectedIds.has(draggedNodeId) ? Array.from(selectedIds) : [draggedNodeId];
    // Mai es pot moure una carpeta dins d'ella mateixa
    const toMove = ids.filter((id) => id !== targetFolderId);
    if (!toMove.length) return;
    const { okIds, failed, firstError } = await runBatch(toMove, (id) => fetch(`/api/drive/nodes/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentId: targetFolderId }),
    }));
    if (okIds.length) toastSuccess(okIds.length === 1 ? "Element mogut" : `${okIds.length} elements moguts`);
    if (failed) toastError(firstError ?? "Error movent");
    if (okIds.length) {
      clearIfAffected(okIds);
      setSelectedIds((prev) => { const n = new Set(prev); okIds.forEach((id) => n.delete(id)); return n; });
      fetchNodes();
    }
  }

  async function handleDuplicate(node: DriveNode) {
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}/duplicate`, { method: "POST" });
      if (res.ok) { toastSuccess("Còpia creada"); fetchNodes(); notifyQuotaChanged(); }
      else toastError(await readApiError(res, "Error duplicant"));
    } catch { toastError("Error de connexió"); }
  }

  async function restoreSelected() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/restore/${id}`, { method: "POST" }));
    if (okIds.length) toastSuccess(`${plural(okIds.length, "element restaurat", "elements restaurats")}`);
    if (failed) toastError(`${plural(failed, "element no s'ha", "elements no s'han")} pogut restaurar${firstError ? `: ${firstError}` : ""}`);
    clearIfAffected(okIds);
    setSelectedIds(new Set(ids.filter((id) => !okIds.includes(id))));
    fetchNodes();
    if (okIds.length) notifyQuotaChanged();
  }

  async function deleteSelectedPermanently() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!confirm(`Eliminar definitivament ${plural(ids.length, "element", "elements")}? Aquesta acció no es pot desfer.`)) return;
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/nodes/${id}?permanent=1`, { method: "DELETE" }));
    if (okIds.length) toastSuccess(`${plural(okIds.length, "element eliminat", "elements eliminats")} definitivament`);
    if (failed) toastError(`${plural(failed, "element no s'ha", "elements no s'han")} pogut eliminar${firstError ? `: ${firstError}` : ""}`);
    clearIfAffected(okIds);
    setSelectedIds(new Set(ids.filter((id) => !okIds.includes(id))));
    fetchNodes();
    if (okIds.length) notifyQuotaChanged();
  }

  async function downloadSelectedAsZip() {
    if (!selectedIds.size) return;
    if (selectedIds.size > 50) { toastError("Màxim 50 elements per ZIP"); return; }
    try {
      const res = await fetch("/api/drive/download-zip", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeIds: Array.from(selectedIds) }),
      });
      if (!res.ok) { toastError(await readApiError(res, "Error generant ZIP")); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `clio-arxius-${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Revocar immediatament pot cancel·lar la descàrrega en alguns navegadors (Firefox/Safari)
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { toastError("Error de connexió generant el ZIP"); }
  }

  function exportCsv() {
    const params = new URLSearchParams();
    if (currentFolderId) params.set("parentId", currentFolderId);
    if (isCompartit) params.set("shared", "true");
    window.open(`/api/drive/export-csv?${params}`);
  }

  // ─── Cerca global ("Tot el Drive") ────────────────────────────────────────
  const remoteSearchEnabled = searchScope === "all" && canUpload && searchQuery.trim().length >= 2;
  useEffect(() => {
    if (!remoteSearchEnabled) { setRemoteHits([]); setRemoteSearching(false); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setRemoteSearching(true);
      try {
        const params = new URLSearchParams({ q: searchQuery.trim(), limit: "50" });
        const res = await fetch(`/api/drive/search?${params}`, { signal: ctrl.signal });
        if (!res.ok) { setRemoteHits([]); return; }
        const data = await res.json();
        const hits: DriveNode[] = (Array.isArray(data.hits) ? data.hits : [])
          .filter((h: DriveNode | null) => h && h.id && h.nom)
          .map((h: DriveNode) => ({
            id: h.id, nom: h.nom, tipus: h.tipus === "CARPETA" ? "CARPETA" : "FITXER",
            mimetype: h.mimetype ?? null, esCompartit: !!h.esCompartit, resumIA: h.resumIA ?? null,
          }));
        setRemoteHits(hits);
      } catch (err) {
        if (!isAbortError(err)) setRemoteHits([]);
      } finally {
        if (!ctrl.signal.aborted) setRemoteSearching(false);
      }
    }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [remoteSearchEnabled, searchQuery]);

  // ─── Filter + sort ─────────────────────────────────────────────────────────
  const displayNodes = view === "paperera" ? trashNodes : nodes;
  const filteredNodes = useMemo(() => {
    let result = displayNodes;
    const q = searchQuery.trim().toLocaleLowerCase("ca");
    if (q) {
      result = result.filter((n) => n.nom.toLocaleLowerCase("ca").includes(q));
      if (remoteSearchEnabled && remoteHits.length) {
        // Afegeix els resultats de la resta del Drive que no són a la carpeta actual
        const localIds = new Set(result.map((n) => n.id));
        result = [...result, ...remoteHits.filter((h) => !localIds.has(h.id))];
      }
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
        // Carpetes sempre primer, independentment de la direcció
        if (a.tipus !== b.tipus) return a.tipus === "CARPETA" ? -1 : 1;
        let cmp = 0;
        if (sortBy === "date") cmp = timeOf(a.updatedAt) - timeOf(b.updatedAt);
        else if (sortBy === "size") cmp = sizeOf(a) - sizeOf(b);
        // Desempat (i ordenació per nom) amb col·lació catalana
        if (cmp === 0) {
          cmp = collator.compare(a.nom, b.nom);
          if (sortBy !== "name") return cmp; // el desempat sempre ascendent
        }
        return sortDir === "desc" ? -cmp : cmp;
      });
    }
    return result;
  }, [displayNodes, searchQuery, activeFilter, sortBy, sortDir, view, remoteSearchEnabled, remoteHits]);

  // ─── Render helpers ───────────────────────────────────────────────────────
  function renderRenameInput(nodeId: string, isGrid: boolean) {
    const cls = isGrid
      ? "w-full px-8 py-4 bg-background border border-brand rounded-small text-[12px] outline-none"
      : "w-full px-12 py-8 bg-background border border-brand rounded-small text-[13px] outline-none mb-2";
    return (
      <input autoFocus value={renameName} onChange={(e) => setRenameName(e.target.value)}
        aria-label="Nou nom"
        maxLength={255}
        onFocus={(e) => {
          // Selecciona el nom sense l'extensió (com als exploradors de fitxers)
          const dot = e.target.value.lastIndexOf(".");
          e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
        }}
        onBlur={() => submitRename(nodeId)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); submitRename(nodeId); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelRename(); }
        }}
        className={cls} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} />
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
          onDropInto={canUpload ? handleDropInto : undefined} onRenameRequest={view === "recent" ? undefined : (id, nom) => { setRenameId(id); setRenameName(nom); }} />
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
          onDropInto={canUpload ? handleDropInto : undefined} onRenameRequest={view === "recent" ? undefined : (id, nom) => { setRenameId(id); setRenameName(nom); }} />
      </div>
    );
  }

  function renderEmptyState() {
    if (searchQuery && remoteSearching) return (
      <div className="flex items-center justify-center h-full py-32 text-[12px] text-text-tertiary">Cercant a tot el Drive...</div>
    );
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
    if (activeFilter !== "all") return (
      <div className="flex flex-col items-center justify-center h-full gap-10 py-32">
        <p className="text-[14px] font-medium text-text-primary">Cap element amb aquest filtre</p>
        <button type="button" onClick={() => setActiveFilter("all")} className="text-[12px] text-brand hover:underline">Treure el filtre</button>
      </div>
    );
    const { icon: Icon, title, subtitle } = EMPTY_STATE[view];
    const showUploadAction = canUpload && activeFilter === "all";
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
          <button type="button" onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-6 text-[12px] px-14 py-8 rounded-xl bg-brand text-white hover:bg-brand-hover transition-colors">
            <Plus size={13} /> Pujar fitxer
          </button>
        )}
      </div>
    );
  }

  const showKeyboardHint = selectedNode && view !== "paperera" && view !== "recent";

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

      <DriveSidebar activeView={view} onViewChange={(v) => { changeView(v); setSidebarOpen(false); window.history.replaceState(null, "", "/arxius"); }}
        mobileOpen={sidebarOpen} onMobileClose={() => setSidebarOpen(false)} />

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <DriveToolbar
          breadcrumb={breadcrumb} onNavigate={navigateTo}
          viewMode={viewMode} onViewModeChange={handleViewModeChange}
          rootLabel={view === "comú" ? "Espai Comú" : view === "estelat" ? "Destacats" : view === "recent" ? "Recent" : view === "paperera" ? "Paperera" : "Els meus arxius"}
          onUpload={() => fileInputRef.current?.click()}
          onNewFolder={createFolder}
          onSearch={setSearchQuery} searchQuery={searchQuery}
          canUpload={canUpload}
          onMenuToggle={() => setSidebarOpen((v) => !v)}
          activeFilter={activeFilter} onFilterChange={setActiveFilter}
          sortBy={sortBy} sortDir={sortDir}
          onSortChange={handleSortChange}
          searchScope={searchScope} onSearchScopeChange={canUpload ? setSearchScope : undefined}
          onExportCsv={canUpload ? exportCsv : undefined}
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
      {view !== "paperera" && selectedIds.size > 0 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionat{selectedIds.size !== 1 ? "s" : ""}</span>
          <div className="w-px h-16 bg-white/20" />
          {canUpload && <button onClick={() => setMoveNodeIds(Array.from(selectedIds))} className="flex items-center gap-6 text-[13px] hover:text-blue-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><FolderInput size={14} /> Moure</button>}
          <button onClick={downloadSelectedAsZip} className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Download size={14} /> ZIP</button>
          {view !== "recent" && <button onClick={deleteSelected} className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Trash2 size={14} /> Eliminar</button>}
          <button onClick={() => setSelectedIds(new Set())} aria-label="Desseleccionar" className="p-4 hover:bg-white/10 rounded-lg ml-4 transition-colors"><X size={14} /></button>
        </div>
      )}

      {/* Trash multi-select bar */}
      {view === "paperera" && selectedIds.size > 0 && (
        <div className="fixed bottom-[80px] left-1/2 -translate-x-1/2 lg:left-[calc(50%+110px)] z-50 flex items-center gap-8 bg-gray-900 text-white px-16 py-10 rounded-2xl shadow-2xl">
          <span className="text-[13px] text-gray-400">{selectedIds.size} seleccionat{selectedIds.size !== 1 ? "s" : ""}</span>
          <div className="w-px h-16 bg-white/20" />
          <button onClick={restoreSelected} className="flex items-center gap-6 text-[13px] hover:text-green-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><RotateCcw size={14} /> Restaurar</button>
          <button onClick={deleteSelectedPermanently} className="flex items-center gap-6 text-[13px] hover:text-red-300 px-8 py-4 rounded-lg hover:bg-white/10 transition-colors"><Trash2 size={14} /> Eliminar def.</button>
          <button onClick={() => setSelectedIds(new Set())} aria-label="Desseleccionar" className="p-4 hover:bg-white/10 rounded-lg ml-4"><X size={14} /></button>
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
              <button onClick={() => uploadQueueRef.current?.clearFinished()} aria-label="Tancar" className="text-text-tertiary hover:text-text-primary">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="space-y-8 overflow-y-auto flex-1">
            {uploadStates.map((f) => (
              <div key={f.id} className="flex items-center gap-8">
                <div className="shrink-0">{f.status === "done" ? <Check size={13} className="text-green-500" /> : f.status === "error" || f.status === "cancelled" ? <X size={13} className="text-red-400" /> : getFileIcon({ type: "", name: f.name } as unknown as File)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] text-text-primary truncate">{f.name}</span>
                    <span className="text-[10px] text-text-tertiary shrink-0 ml-4">{formatSizeNum(f.size)}</span>
                  </div>
                  {f.status !== "error" && f.status !== "cancelled" && (
                    <div className="h-[3px] bg-gray-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${f.status === "done" ? "bg-green-400" : "bg-brand"}`}
                        style={{ width: `${f.progress}%` }} />
                    </div>
                  )}
                  {(f.status === "error" || f.status === "cancelled") && f.error && <p className="text-[10px] text-red-500 truncate" title={f.error}>{f.error}</p>}
                </div>
                {(f.status === "uploading" || f.status === "pending") && (
                  <button onClick={() => uploadQueueRef.current?.cancel(f.id)} aria-label={`Cancel·lar ${f.name}`}
                    className="shrink-0 text-text-tertiary hover:text-red-500"><X size={12} /></button>
                )}
                {(f.status === "error" || f.status === "cancelled") && (
                  <button onClick={() => uploadQueueRef.current?.retry(f.id)} aria-label={`Reintentar ${f.name}`}
                    className="shrink-0 text-[10px] text-brand hover:underline">Reintentar</button>
                )}
              </div>
            ))}
          </div>
          {isUploading && (
            <button onClick={() => uploadQueueRef.current?.cancelAll()}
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
              top: Math.max(8, Math.min(backgroundMenu.y, window.innerHeight - 200)),
              left: Math.max(8, Math.min(backgroundMenu.x, window.innerWidth - 200)),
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
            {canUpload && (
              <button
                onClick={() => { folderInputRef.current?.click(); setBackgroundMenu(null); }}
                className="w-full flex items-center gap-8 px-12 py-8 text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
              >
                <Upload size={13} />
                Pujar carpeta
              </button>
            )}
            {canUpload && (
              <button
                onClick={() => { setBackgroundMenu(null); createFolder(); }}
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
      {shareNode && <DriveShareModal nodeId={shareNode.id} nodeName={shareNode.nom} nodeType={shareNode.tipus}
        onClose={() => setShareNode(null)} onChanged={fetchNodes} />}
      {moveNodeIds.length > 0 && (
        <DriveMoveModal nodeIds={moveNodeIds} onClose={() => setMoveNodeIds([])}
          onMoved={({ moved, failed, error }) => {
            const ids = moveNodeIds;
            setMoveNodeIds([]);
            if (failed === 0) { clearIfAffected(ids); setSelectedIds(new Set()); }
            fetchNodes();
            toastSuccess(moved === 1 ? "Mogut correctament" : `${moved} elements moguts`);
            if (failed) toastError(`${failed} element${failed !== 1 ? "s" : ""} no s'ha${failed !== 1 ? "n" : ""} pogut moure${error ? `: ${error}` : ""}`);
          }} />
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
          onClose={closeContextMenu}
          onRestore={view === "paperera" ? () => restoreFromTrash(contextMenu.node) : undefined}
          onInfo={contextMenu.node.tipus === "FITXER" ? () => setPanelNode(contextMenu.node) : undefined}
          onRename={() => startRename(contextMenu.node)}
          onDelete={() => deleteNode(contextMenu.node)}
          onToggleStar={() => toggleStar(contextMenu.node)}
          onShare={() => setShareNode(contextMenu.node)}
          onReprocessIA={contextMenu.node.tipus === "FITXER" ? () => reprocessIA(contextMenu.node) : undefined}
          onMove={canUpload || view === "estelat" ? () => setMoveNodeIds([contextMenu.node.id]) : undefined}
          onColorChange={contextMenu.node.tipus === "CARPETA" ? handleColorChange : undefined}
          onDuplicate={contextMenu.node.tipus === "FITXER" ? () => handleDuplicate(contextMenu.node) : undefined}
        />
      )}
    </div>
  );
}
