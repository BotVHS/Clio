"use client";

import { UploadQueue } from "@/lib/drive-upload-client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { DriveSidebar, type SidebarView } from "@/components/drive/DriveSidebar";
import { EspaiComuHome } from "@/components/drive/EspaiComuHome";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { DriveCard } from "@/components/drive/DriveCard";
import { DriveListItem } from "@/components/drive/DriveListItem";
import { DrivePreviewPanel } from "@/components/drive/DrivePreviewPanel";
import { DriveKanban } from "@/components/drive/DriveKanban";
import { DriveInbox } from "@/components/drive/DriveInbox";
import { DRIVE_ESTAT_CHANGED_EVENT } from "@/components/drive/DriveEstatBadge";
import { DriveContextMenu } from "@/components/drive/DriveContextMenu";
import { DriveViewer } from "@/components/drive/DriveViewer";
import { DriveShareModal } from "@/components/drive/DriveShareModal";
import { DriveMoveModal } from "@/components/drive/DriveMoveModal";
import { DRIVE_QUOTA_CHANGED_EVENT } from "@/components/drive/DriveQuotaBar";
import { DriveListHeader } from "@/components/drive/DriveListHeader";
import { DriveShortcutsHelp } from "@/components/drive/DriveShortcutsHelp";
import { DriveFabMenu } from "@/components/drive/DriveFabMenu";
import { DriveAskPanel } from "@/components/drive/DriveAskPanel";
import { DriveNovaDesDePlantilla } from "@/components/drive/DriveNovaDesDePlantilla";
import { DriveCompareButton } from "@/components/drive/DriveCompareView";
import { DrivePdfToolsDialog, DrivePdfSelectionButtons, type PdfToolRequest } from "@/components/drive/DrivePdfToolsDialog";
import { DriveTypeTile } from "@/components/drive/DriveIcon";
import { Skeleton } from "@/components/ui/Skeleton";
import type { LongPressPoint } from "@/components/drive/useLongPress";
import type { DriveNode, DriveMenuRequest } from "@/components/drive/DriveCard";
import type { BreadcrumbItem } from "@/components/drive/DriveBreadcrumb";
import { useSuggestedFolderNotice } from "@/components/drive/useSuggestedFolderNotice";
import { esCarpetaSafata } from "@/lib/drive-tags";
import { DriveBulkBarButtons } from "@/components/drive/DriveBulkBarButtons";
import { DriveArgumentariButton } from "@/components/drive/DriveArgumentariDialog";
import { useDriveUrlActions } from "@/components/drive/useDriveUrlActions";
import { useDriveColleccio, announceColleccioActiva, type ColleccioActiva } from "@/components/drive/useDriveColleccio";
import { DRIVE_PINS_CHANGED_EVENT } from "@/components/drive/DrivePinnedFolders";
import { AnimatePresence, motion } from "framer-motion";
import {
  Trash2, RotateCcw, FolderInput, X, Download, Upload,
  Clock, Star, Globe, Home, Check, Users, Search, FolderPlus, FolderUp, RefreshCw,
  CloudUpload, ChevronDown, AlertCircle, FileText, Image as ImageIcon, FileSpreadsheet, Info, Presentation,
} from "lucide-react";

interface ContextMenuState {
  node: DriveNode;
  x: number;
  y: number;
  /** "sheet": full inferior (mòbil, pulsació llarga) */
  variant?: "popover" | "sheet";
}

// Id del node temporal que es mostra mentre s'escriu el nom d'una carpeta nova
const NEW_FOLDER_ID = "__carpeta_nova__";
const NEW_FOLDER_DEFAULT_NAME = "Carpeta nova";

// Vista Recent: mida de pàgina de "Carregar més"
const RECENT_PAGE = 50;
const RECENT_GROUP_LABELS = ["Avui", "Aquesta setmana", "Aquest mes", "Més antic"] as const;

/** Grup temporal d'un element de Recent: 0 avui, 1 aquesta setmana, 2 aquest mes, 3 més antic */
function recentGroupOf(dateStr: string | undefined, now: Date): number {
  const t = timeOf(dateStr);
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const startToday = new Date(y, m, d).getTime();
  const dayOfWeek = (now.getDay() + 6) % 7; // dilluns = 0
  const startWeek = new Date(y, m, d - dayOfWeek).getTime();
  const startMonth = new Date(y, m, 1).getTime();
  if (t >= startToday) return 0;
  if (t >= startWeek) return 1;
  if (t >= startMonth) return 2;
  return 3;
}

/**
 * Tradueix els errors de pujada (missatge del servidor o de drive-upload-client) a textos
 * més entenedors. La cua només conserva el missatge (no l'status HTTP), per això es fa per text:
 * 403 arrel de l'Espai Comú, 429 massa pujades, 507 disc ple, 413 quota exhaurida.
 */
function friendlyUploadError(msg: string | undefined): string | undefined {
  if (!msg) return msg;
  const m = msg.toLocaleLowerCase("ca");
  if (m.includes("espai comú arrel")) return "Només els administradors poden pujar a l'arrel de l'Espai Comú. Obre una carpeta per pujar-hi.";
  if (m.includes("massa pujades") || m.includes("massa dades pendents")) return "Massa pujades alhora. Espera que acabin les pujades en curs i torna-ho a provar.";
  if (m.includes("espai al disc")) return "El servidor s'ha quedat sense espai. Avisa un administrador.";
  if (m.includes("quota")) return "Has superat la quota d'emmagatzematge. Allibera espai (p.ex. buidant la paperera) i torna-ho a provar.";
  if (m === "sense permisos") return "No tens permís per pujar fitxers en aquesta carpeta.";
  return msg;
}

/** Cert si l'element és de només lectura (vista "Compartit amb mi") */
function isReadOnly(node: DriveNode): boolean {
  return node.permis === "LECTURA";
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
  compartits: { icon: Users, title: "Ningú no ha compartit res amb tu", subtitle: "Els arxius que altres persones comparteixin amb tu apareixeran aquí" },
  comú:     { icon: Globe,  title: "L'espai comú és buit",           subtitle: "Puja documents per compartir-los amb tot l'equip" },
  paperera: { icon: Trash2, title: "La paperera és buida",           subtitle: "Els arxius eliminats apareixeran aquí" },
  permi:    { icon: Clock,  title: "Ho tens tot al dia",             subtitle: "No tens tasques ni suggeriments pendents" },
};

// Classes compartides dels botons dels estats buits i de les barres flotants
const PRIMARY_BTN =
  "inline-flex items-center justify-center gap-6 h-[44px] sm:h-[38px] px-16 rounded-small bg-brand text-white text-[13px] font-semibold " +
  "shadow-sm hover:bg-brand-hover active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2";
const SECONDARY_BTN =
  "inline-flex items-center justify-center gap-6 h-[44px] sm:h-[38px] px-16 rounded-small bg-surface border border-border text-text-primary text-[13px] font-medium " +
  "shadow-card hover:bg-background hover:border-text-tertiary active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";
const BAR_BTN =
  "inline-flex items-center justify-center gap-6 h-[44px] sm:h-[36px] min-w-[44px] sm:min-w-0 px-10 rounded-small text-[13px] font-medium " +
  "text-white/90 hover:text-white hover:bg-white/10 active:bg-white/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60";
const MENU_ITEM =
  "w-full flex items-center gap-12 px-12 min-h-[36px] text-left text-[13px] text-text-primary hover:bg-background focus:bg-background focus:outline-none transition-colors";

/** Composició d'icones per als estats buits (icona principal amb dues "fulles" decoratives) */
function EmptyIllustration({ icon: Icon, tone = "brand" }: { icon: React.ElementType; tone?: "brand" | "neutral" }) {
  return (
    <div className="relative w-[120px] h-[96px]" aria-hidden>
      <span className="absolute left-[10px] top-[18px] w-[46px] h-[58px] rounded-[10px] bg-surface border border-border shadow-card -rotate-[10deg] flex items-start justify-center pt-10">
        <FileText size={16} className="text-blue-300" />
      </span>
      <span className="absolute right-[10px] top-[14px] w-[46px] h-[58px] rounded-[10px] bg-surface border border-border shadow-card rotate-[10deg] flex items-start justify-center pt-10">
        <ImageIcon size={16} className="text-purple-300" />
      </span>
      <span className="absolute left-[34px] bottom-[20px] w-[52px] h-[10px] rounded-full bg-black/5 blur-[3px]" />
      <span className={`absolute left-1/2 top-[8px] -translate-x-1/2 w-[64px] h-[64px] rounded-[18px] flex items-center justify-center shadow-card-md ring-4 ring-surface ${
        tone === "brand" ? "bg-brand-light text-brand" : "bg-background text-text-tertiary"
      }`}>
        <Icon size={28} strokeWidth={1.75} />
      </span>
      <span className="absolute right-[18px] bottom-[16px] w-[22px] h-[22px] rounded-[6px] bg-surface border border-border shadow-card flex items-center justify-center">
        <FileSpreadsheet size={12} className="text-green-400" />
      </span>
    </div>
  );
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
  const { success: toastSuccess, error: toastError, toast } = useToast();
  const router = useRouter();
  const toastInfo = useCallback((msg: string) => toast(msg, "info"), [toast]);
  const { data: sessionData } = useSession();
  const isAdmin = sessionData?.user?.role === "ADMIN";

  // ─── Drive state ─────────────────────────────────────────────────────────
  const [view, setView] = useState<SidebarView>("privat");
  // Col·lecció intel·ligent activa (?colleccio=<id>): mostra'n els resultats amb la graella/llista
  const [colleccio, setColleccio] = useState<ColleccioActiva | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [plantillaOpen, setPlantillaOpen] = useState(false);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>([]);
  // Preguntes IA sobre la carpeta actual (DriveAskPanel)
  const [askOpen, setAskOpen] = useState(false);
  const [nodes, setNodes] = useState<DriveNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState<DriveNode | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pdfTool, setPdfTool] = useState<PdfToolRequest | null>(null);
  const [panelNode, setPanelNode] = useState<DriveNode | null>(null);
  const [viewerNode, setViewerNode] = useState<DriveNode | null>(null);
  const [shareNode, setShareNode] = useState<DriveNode | null>(null);
  const [moveNodeIds, setMoveNodeIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list" | "kanban">("grid");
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
  // Carpeta nova en línia (node temporal en mode reanomenar)
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Vista Recent: paginació
  const [recentHasMore, setRecentHasMore] = useState(false);
  const [recentLoadingMore, setRecentLoadingMore] = useState(false);
  const recentCursorRef = useRef<string | null>(null);
  // Navegació amb teclat: element actiu (cursor) i àncora per a seleccions de rang
  const cursorIdRef = useRef<string | null>(null);
  const anchorIdRef = useRef<string | null>(null);
  // "Mostrar a la carpeta": element a enfocar quan acabi de carregar la carpeta destí
  const [pendingReveal, setPendingReveal] = useState<{ id: string; afterSeq: number } | null>(null);
  const [fetchSeq, setFetchSeq] = useState(0);
  const fetchSeqRef = useRef(0);
  fetchSeqRef.current = fetchSeq;
  const searchInputRef = useRef<HTMLInputElement>(null);

  // El panell de detalls (DrivePreviewPanel) és una columna fixa de 300px a la dreta (sm+).
  // Es reserva l'espai que tapa del contingut perquè la darrera columna de la quadrícula i els
  // botons de la barra d'eines no quedin amagats (i inaccessibles) a sota del panell.
  const driveRootRef = useRef<HTMLDivElement>(null);
  const [panelInset, setPanelInset] = useState(0);
  const panelVisible = !!panelNode && panelNode.tipus === "FITXER" && view !== "paperera";
  useEffect(() => {
    if (!panelVisible) { setPanelInset(0); return; }
    const PANEL_WIDTH = 300;
    const measure = () => {
      const el = driveRootRef.current;
      // Mòbil (< sm): el panell ocupa tota la pantalla, no cal reservar res
      if (!el || window.innerWidth < 640) { setPanelInset(0); return; }
      const right = el.getBoundingClientRect().right;
      setPanelInset(Math.max(0, Math.round(right - (window.innerWidth - PANEL_WIDTH))));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [panelVisible]);

  // ─── Upload state ─────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const clearUploadsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadQueueRef = useRef<UploadQueue | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadStates, setUploadStates] = useState<UploadFileState[]>([]);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  // Panell de pujades plegat (només UI)
  const [uploadPanelCollapsed, setUploadPanelCollapsed] = useState(false);

  const isUploading = uploadStates.some((u) => u.status === "uploading" || u.status === "pending");
  const allDone = uploadStates.length > 0 && !isUploading;

  const isCompartit = view === "comú";
  // Només es pot pujar/crear carpetes on hi ha una ubicació real (no a Destacats/Recent/Paperera/Compartit amb mi)
  const canUpload = (view === "privat" || view === "comú") && !colleccio;
  // A l'arrel de l'Espai Comú només hi poden pujar/crear carpetes els administradors (regla del servidor)
  const isEspaiComuRoot = view === "comú" && !currentFolderId;
  const canCreateHere = canUpload && !(isEspaiComuRoot && !isAdmin);
  const createDisabledReason = view === "compartits"
    ? "No es pot pujar ni crear carpetes a «Compartit amb mi»"
    : isEspaiComuRoot && !isAdmin
      ? "Només els administradors poden pujar a l'arrel de l'Espai Comú"
      : undefined;
  const viewRef = useRef(view);
  viewRef.current = view;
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
  const colleccioId = colleccio?.id ?? null;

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
      if (colleccioId) {
        const res = await fetch(`/api/drive/colleccions/${encodeURIComponent(colleccioId)}/nodes?pageSize=200`, { signal });
        const d = await res.json().catch(() => null);
        if (signal.aborted) return;
        if (!res.ok) { toastError(d?.error ?? "No s'ha pogut carregar la col·lecció"); setNodes([]); return; }
        setNodes(Array.isArray(d?.nodes) ? d.nodes : []);
        const nom = d?.colleccio?.nom;
        if (nom) setColleccio((prev) => (prev && prev.id === colleccioId && prev.nom !== nom ? { id: prev.id, nom } : prev));
        if (typeof d?.total === "number" && d.total > (d.nodes?.length ?? 0)) toast(`Es mostren els ${d.nodes.length} més recents de ${d.total}${d.truncat ? "+" : ""}`, "info");
        setFetchSeq((n) => n + 1);
        return;
      }
      if (view === "paperera") {
        const data = await load("/api/drive/trash");
        if (!signal.aborted) setTrashNodes(data ?? []);
        return;
      }
      if (view === "permi") { setNodes([]); return; } // Safata "Per a mi": DriveInbox carrega les seves dades
      let url: string;
      if (view === "recent") url = `/api/drive/recent?limit=${RECENT_PAGE}`;
      else if (view === "compartits") url = "/api/drive/shared-with-me";
      else if (view === "estelat") url = "/api/drive/nodes?estelat=true";
      else {
        const params = new URLSearchParams();
        if (currentFolderId) params.set("parentId", currentFolderId);
        if (isCompartit) params.set("shared", "true");
        url = `/api/drive/nodes?${params}`;
      }
      const data = await load(url);
      // En cas d'error no es mostren els nodes d'una altra carpeta/vista
      if (!signal.aborted) {
        setNodes(data ?? []);
        if (view === "recent") {
          // El cursor és l'últim element en l'ordre del servidor (updatedAt desc), no el de pantalla
          const last = data && data.length ? data[data.length - 1] : null;
          recentCursorRef.current = last?.updatedAt ?? null;
          setRecentHasMore(!!data && data.length >= RECENT_PAGE);
        }
        if (data) setFetchSeq((n) => n + 1);
      }
    } catch (err) {
      // Ignora errors d'abort (navegació ràpida)
      if (isAbortError(err)) return;
      console.error("[drive] fetchNodes error:", err);
      if (!signal.aborted) toastError("Error de connexió carregant els arxius");
    } finally {
      // Només la petició vigent pot apagar l'indicador de càrrega
      if (fetchAbortRef.current === ctrl) setLoading(false);
    }
  }, [view, currentFolderId, isCompartit, toastError, colleccioId, toast]);

  // Referència estable a la darrera versió: els callbacks asíncrons (p.ex. final de pujada)
  // refresquen SEMPRE la carpeta que s'està veient, no la de quan van començar.
  const fetchNodesRef = useRef(fetchNodesImpl);
  fetchNodesRef.current = fetchNodesImpl;
  const fetchNodes = useCallback(() => fetchNodesRef.current(), []);
  // Components autònoms (p. ex. anonimització RGPD) que creen nodes demanen refrescar la vista
  useEffect(() => { const h = () => fetchNodes(); window.addEventListener("drive:nodes-changed", h); return () => window.removeEventListener("drive:nodes-changed", h); }, [fetchNodes]);

  useEffect(() => {
    fetchNodesImpl();
    return () => { fetchAbortRef.current?.abort(); };
  }, [fetchNodesImpl]);

  // Load user preferences from localStorage on mount
  useEffect(() => {
    const savedView = readPref(PREF_VIEW_MODE);
    const savedSort = readPref(PREF_SORT);
    const savedDir = readPref(PREF_SORT_DIR);
    if (savedView === "grid" || savedView === "list" || savedView === "kanban") setViewMode(savedView);
    const sortPref = savedSort ? SORT_FROM_PREF[savedSort] : undefined;
    if (sortPref) {
      setSortBy(sortPref.by);
      setSortDir(savedDir === "asc" || savedDir === "desc" ? savedDir : sortPref.dir);
    }
  }, []);

  // Canvis d'estat (insígnia, kanban, panell): es reflecteixen a la llista carregada
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.nodeId) setNodes((prev) => prev.map((n) => (n.id === d.nodeId ? { ...n, estat: d.estat } : n))); };
    window.addEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
    return () => window.removeEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
  }, []);

  function handleViewModeChange(mode: "grid" | "list" | "kanban") {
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
    setColleccio(null);
    announceColleccioActiva(null);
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
    setCreatingFolder(false);
    setRecentHasMore(false);
    setPendingReveal(null);
    recentCursorRef.current = null;
    cursorIdRef.current = null;
    anchorIdRef.current = null;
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
  // Amb `reveal`, obre la carpeta que el conté i el selecciona (sense obrir-lo): "Mostrar a la carpeta".
  const openNodeById = useCallback(async (id: string, opts?: { reveal?: boolean }) => {
    const reveal = !!opts?.reveal;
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
      const openInside = target.tipus === "CARPETA" && !reveal;
      if (openInside) chain.push({ id: target.id, nom: target.nom });
      let cursor: string | null = target.parentId ?? null;
      for (let i = 0; cursor && i < 50; i++) {
        const parent = await getNode(cursor);
        if (!parent) break;
        chain.unshift({ id: parent.id, nom: parent.nom });
        cursor = parent.parentId ?? null;
      }
      // Si no s'ha pogut resoldre la carpeta pare d'un fitxer, s'obre des de l'arrel
      const folderId: string | null = openInside
        ? target.id
        : (chain.length > 0 ? chain[chain.length - 1].id : null);
      const v: SidebarView = shared ? "comú" : "privat";
      changeView(v);
      setCurrentFolderId(folderId);
      setBreadcrumb(chain);
      window.history.replaceState(null, "", v === "privat" ? buildUrl(chain) : "/arxius");
      if (reveal) {
        setSelectedNode(target);
        cursorIdRef.current = target.id;
        anchorIdRef.current = target.id;
        setPendingReveal({ id: target.id, afterSeq: fetchSeqRef.current });
      } else if (target.tipus === "FITXER") {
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

  // Accions externes (Ctrl+K, carpetes fixades): ?accio=... o esdeveniment a /arxius
  useDriveUrlActions((a) => {
    if (a.accio === "obrir") openNodeById(a.id);
    else if (a.accio === "nova-carpeta") startNewFolder();
    else if (a.accio === "pujar") { if (canCreateHere) fileInputRef.current?.click(); else toastInfo(createDisabledReason ?? "Aquí no es poden pujar fitxers"); }
    else if (["privat", "estelat", "recent", "compartits", "comú", "paperera"].includes(a.vista)) { changeView(a.vista as SidebarView); window.history.replaceState(null, "", "/arxius"); }
  });

  // Col·leccions intel·ligents (barra lateral o ?colleccio=<id>)
  useDriveColleccio((c) => { changeView("privat"); setColleccio(c); announceColleccioActiva(c.id); setSidebarOpen(false); });

  // Refresca la quota quan acaba una pujada
  useEffect(() => {
    if (allDone && uploadStates.some((u) => u.status === "done")) notifyQuotaChanged();
  }, [allDone, uploadStates]);

  // Suggeriment IA de carpeta: pujades a l'arrel privada o a "Safata"/"Inbox"
  const currentFolderNom = breadcrumb.length ? breadcrumb[breadcrumb.length - 1].nom : null;
  useSuggestedFolderNotice({
    uploading: isUploading,
    finished: allDone && uploadStates.some((u) => u.status === "done"),
    listUrl: view !== "privat" ? null
      : !currentFolderId ? "/api/drive/nodes"
      : esCarpetaSafata(currentFolderNom) ? `/api/drive/nodes?parentId=${encodeURIComponent(currentFolderId)}` : null,
    onFound: (found) => {
      const byId = new Map(found.map((n) => [n.id, n]));
      setNodes((prev) => prev.map((n) => byId.has(n.id) ? { ...n, ...byId.get(n.id) } : n));
      toast(
        found.length === 1 ? "1 fitxer té una carpeta suggerida" : `${found.length} fitxers tenen una carpeta suggerida`,
        "info",
        { action: { label: "Veure", onClick: () => setPanelNode(found[0]) } }
      );
    },
  });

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
          error: i.status === "cancelled" ? "Cancel·lat" : friendlyUploadError(i.error),
        }))),
        onIdle: ({ done, failed }) => {
          if (done) fetchNodes();
          if (!failed) {
            if (clearUploadsTimerRef.current) clearTimeout(clearUploadsTimerRef.current);
            clearUploadsTimerRef.current = setTimeout(() => {
              clearUploadsTimerRef.current = null;
              const q = uploadQueueRef.current;
              if (q && !q.isBusy && !q.getItems().some((i) => i.status === "error")) q.clearFinished();
            }, 3500);
          }
        },
      });
    }
    return uploadQueueRef.current;
  }

  useEffect(() => () => {
    if (clearUploadsTimerRef.current) clearTimeout(clearUploadsTimerRef.current);
    uploadQueueRef.current?.dispose();
  }, []);

  function startUpload(files: FileList | File[], relativePaths?: (string | null)[]) {
    const fileArr = Array.from(files);
    if (!fileArr.length) return;
    if (!canCreateHere) {
      toastError(createDisabledReason ?? "Aquí no es poden pujar fitxers");
      return;
    }
    // Una pujada nova no ha de fer desaparecer la llista per un temporitzador anterior
    if (clearUploadsTimerRef.current) { clearTimeout(clearUploadsTimerRef.current); clearUploadsTimerRef.current = null; }
    getUploadQueue().add(fileArr, { parentId: currentFolderId, esCompartit: isCompartit, relativePaths });
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) startUpload(e.target.files);
    e.target.value = "";
  }

  // Global drag & drop handlers
  function handleContentDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (canCreateHere && Array.from(e.dataTransfer.types).includes("Files")) {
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
      if (!canCreateHere) { toastError(createDisabledReason ?? "Aquí no es poden pujar fitxers"); return; }
      collectDroppedFiles(e.dataTransfer)
        .then(({ files, relativePaths }) => startUpload(files, relativePaths))
        .catch(() => startUpload(e.dataTransfer.files));
    }
  }

  // ─── Keyboard shortcuts ───────────────────────────────────────────────────
  const anyModalOpen = !!viewerNode || !!shareNode || moveNodeIds.length > 0 || shortcutsOpen;

  /** Columnes reals de la quadrícula (depèn del punt de ruptura actual) */
  function gridColumns(): number {
    if (viewMode !== "grid") return 1;
    const el = document.querySelector<HTMLElement>("[data-drive-grid]");
    if (!el) return 1;
    const cols = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length;
    return Math.max(1, cols);
  }

  function focusNodeEl(id: string) {
    const el = document.querySelector<HTMLElement>(`[data-drive-node="${CSS.escape(id)}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
  }

  /** Ids entre dos elements (inclosos) en l'ordre visible */
  function rangeIds(fromId: string, toId: string): Set<string> {
    const list = orderedNodes;
    const a = list.findIndex((n) => n.id === fromId);
    const b = list.findIndex((n) => n.id === toId);
    if (a < 0 || b < 0) return new Set([toId]);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return new Set(list.slice(lo, hi + 1).map((n) => n.id));
  }

  function moveCursor(key: string, extend: boolean) {
    const list = orderedNodes;
    if (!list.length) return;
    const current = cursorIdRef.current ?? selectedNode?.id ?? null;
    const idx = current ? list.findIndex((n) => n.id === current) : -1;
    const cols = gridColumns();
    let next: number;
    if (idx < 0) {
      next = key === "ArrowUp" || key === "ArrowLeft" ? list.length - 1 : 0;
    } else {
      const step = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : key === "ArrowUp" ? -cols : cols;
      next = idx + step;
      if (next < 0) next = idx;
      if (next >= list.length) {
        // Baixant des d'una fila que no és l'última: va a l'últim element
        const lastRow = Math.floor((list.length - 1) / cols);
        next = key === "ArrowDown" && Math.floor(idx / cols) < lastRow ? list.length - 1 : idx;
      }
    }
    const target = list[next];
    cursorIdRef.current = target.id;
    if (extend) {
      const anchor = anchorIdRef.current ?? current ?? target.id;
      anchorIdRef.current = anchor;
      setSelectedIds(rangeIds(anchor, target.id));
      setSelectedNode(null);
      setPanelNode(null);
    } else {
      anchorIdRef.current = target.id;
      setSelectedIds(new Set());
      setSelectedNode(target);
      // Si el panell d'informació és obert, segueix la selecció
      setPanelNode((prev) => (prev ? (target.tipus === "FITXER" ? target : null) : null));
    }
    focusNodeEl(target.id);
  }

  function selectAllVisible() {
    const ids = orderedNodes.map((n) => n.id);
    if (!ids.length) return;
    setSelectedIds(new Set(ids));
    setSelectedNode(null);
    setPanelNode(null);
    anchorIdRef.current = ids[0];
    cursorIdRef.current = ids[ids.length - 1];
  }

  const canStar = view !== "paperera" && view !== "compartits";

  function handleGlobalKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    const tag = target.tagName;
    const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    const menuOpen = !!contextMenu || !!backgroundMenu;

    if (e.key === "Escape") {
      // L'input de reanomenar gestiona el seu propi Esc; els modals tenen prioritat
      if (isInput || anyModalOpen) return;
      setContextMenu(null);
      setBackgroundMenu(null);
      setSelectedIds(new Set());
      if (!renameId) { setSelectedNode(null); setPanelNode(null); }
      setRenameId(null);
      setCreatingFolder(false);
      return;
    }
    // Cap drecera amb un camp de text enfocat, amb un modal/visor obert o reanomenant
    if (isInput || anyModalOpen || renameId) return;

    // Ctrl/Cmd+A: seleccionar tots els elements visibles
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
      if (menuOpen) return;
      e.preventDefault();
      selectAllVisible();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (menuOpen) return;
      e.preventDefault();
      moveCursor(e.key, e.shiftKey);
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
      return;
    }
    if (e.key === "?") {
      e.preventDefault();
      setContextMenu(null);
      setBackgroundMenu(null);
      setShortcutsOpen(true);
      return;
    }
    const letter = e.key.length === 1 ? e.key.toLowerCase() : "";
    if (letter === "n" || letter === "u") {
      if (menuOpen) return;
      e.preventDefault();
      if (!canCreateHere) { if (createDisabledReason) toastInfo(createDisabledReason); return; }
      if (letter === "n") startNewFolder();
      else fileInputRef.current?.click();
      return;
    }
    if (letter === "s") {
      if (menuOpen || !canStar) return;
      if (selectedIds.size > 0) { e.preventDefault(); starSelected(); return; }
      if (selectedNode) { e.preventDefault(); toggleStar(selectedNode); }
      return;
    }

    const canModify = view !== "paperera" && view !== "recent";
    if (e.key === "F2" && selectedNode && view !== "paperera" && !isReadOnly(selectedNode)) {
      e.preventDefault(); startRename(selectedNode); return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (selectedIds.size > 0) {
        e.preventDefault();
        if (view === "paperera") deleteSelectedPermanently(); else if (canModify) deleteSelected();
        return;
      }
      if (selectedNode && canModify && !isReadOnly(selectedNode)) { e.preventDefault(); deleteNode(selectedNode); return; }
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && selectedNode && view !== "paperera") {
      // Només si el focus és al document o a la targeta seleccionada. Si el focus és a una altra
      // targeta (o a un botó), es deixa que el clic natiu actuï sobre l'element enfocat.
      const onCard = target.closest?.("[data-drive-node]") as HTMLElement | null;
      if (onCard ? onCard.dataset.driveNode !== selectedNode.id : target !== document.body) return;
      e.preventDefault(); handleNodeDoubleClick(selectedNode); return;
    }
  }

  // Sempre la darrera versió del gestor (evita dependències obsoletes a l'efecte)
  const keyHandlerRef = useRef(handleGlobalKeyDown);
  keyHandlerRef.current = handleGlobalKeyDown;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // "Mostrar a la carpeta": un cop carregada la carpeta destí, enfoca l'element
  useEffect(() => {
    if (!pendingReveal || loading || fetchSeq <= pendingReveal.afterSeq) return;
    const { id } = pendingReveal;
    setPendingReveal(null);
    if (!nodes.some((n) => n.id === id)) return;
    requestAnimationFrame(() => focusNodeEl(id));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReveal, loading, fetchSeq, nodes]);

  // ─── Navigation ───────────────────────────────────────────────────────────
  function openFolder(node: DriveNode) {
    // Des de Destacats/Recent/cerca global la carpeta no és filla de la ruta actual:
    // es resol la ruta completa i es canvia a l'espai corresponent
    const inList = nodes.some((n) => n.id === node.id);
    if (view === "estelat" || view === "recent" || !inList || colleccio) {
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
    cursorIdRef.current = node.id;
    anchorIdRef.current = node.id;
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
    if (node.tipus === "CARPETA") {
      // Obrir carpetes compartides amb mi encara no està suportat
      if (view === "compartits") { toastInfo("Encara no es poden obrir carpetes compartides des d'aquesta vista"); return; }
      openFolder(node);
    }
    else setViewerNode(node);
  }
  function handleNodeSelect(id: string) {
    cursorIdRef.current = id;
    anchorIdRef.current = id;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectedNode(null); setPanelNode(null);
  }
  /** Maj+clic: selecciona el rang entre l'àncora i l'element */
  function handleRangeSelect(id: string) {
    if (clickTimerRef.current) { clearTimeout(clickTimerRef.current); clickTimerRef.current = null; }
    const anchor = anchorIdRef.current ?? selectedNode?.id ?? null;
    if (!anchor) { handleNodeSelect(id); return; }
    anchorIdRef.current = anchor;
    cursorIdRef.current = id;
    setSelectedIds(rangeIds(anchor, id));
    setSelectedNode(null);
    setPanelNode(null);
  }

  /** Pulsació llarga (mòbil): en mode selecció commuta l'element; si no, obre el menú com a full inferior */
  function handleLongPress(node: DriveNode, point: LongPressPoint) {
    if (clickTimerRef.current) { clearTimeout(clickTimerRef.current); clickTimerRef.current = null; }
    if (selectedIds.size > 0) { handleNodeSelect(node.id); return; }
    setSelectedNode(node);
    setBackgroundMenu(null);
    setContextMenu({ node, x: point.x, y: point.y, variant: "sheet" });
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

  /** Document ofimàtic en blanc a la carpeta actual i obre'n l'editor */
  const creatingDocRef = useRef(false);
  const createOfficeDocument = useCallback(async (format: "docx" | "xlsx" | "pptx" | "odt" | "ods") => {
    if (creatingDocRef.current) return;
    if (!canCreateHere) { if (createDisabledReason) toastError(createDisabledReason); return; }
    creatingDocRef.current = true;
    try {
      const res = await fetch("/api/drive/nodes/nou-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, parentId: currentFolderId, esCompartit: isCompartit }),
      });
      const d = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !d?.id) { toastError(d?.error ?? "No s'ha pogut crear el document"); return; }
      window.dispatchEvent(new Event(DRIVE_QUOTA_CHANGED_EVENT));
      router.push(`/arxius/${d.id}/editar`);
    } catch {
      toastError("Error de connexió creant el document");
    } finally {
      creatingDocRef.current = false;
    }
  }, [canCreateHere, createDisabledReason, currentFolderId, isCompartit, router, toastError]);

  /** Carpeta nova en línia: mostra un node temporal en mode reanomenar (Enter/blur crea, Esc cancel·la) */
  function startNewFolder() {
    if (!canCreateHere) { if (createDisabledReason) toastInfo(createDisabledReason); return; }
    setContextMenu(null);
    setBackgroundMenu(null);
    setSelectedIds(new Set());
    setSelectedNode(null);
    setPanelNode(null);
    setCreatingFolder(true);
    setRenameId(NEW_FOLDER_ID);
    setRenameName(NEW_FOLDER_DEFAULT_NAME);
  }

  async function createFolderNamed(nom: string) {
    if (!nom) return;
    try {
      const res = await fetch("/api/drive/nodes/folder", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom, parentId: currentFolderId, esCompartit: isCompartit }),
      });
      if (res.ok) {
        const created = await res.json().catch(() => null) as DriveNode | null;
        toastSuccess("Carpeta creada");
        if (created?.id) {
          // Es mostra immediatament (el refresc posterior la deixarà en el seu lloc definitiu)
          setNodes((prev) => prev.some((n) => n.id === created.id) ? prev : [...prev, created]);
          setSelectedNode(created);
          cursorIdRef.current = created.id;
          anchorIdRef.current = created.id;
        }
        fetchNodes();
      }
      else toastError(await readApiError(res, "Error creant la carpeta"));
    } catch { toastError("Error de connexió"); }
  }

  /** Desfer l'enviament a la paperera: restaura cada node (POST /api/drive/restore/[id]) */
  async function undoTrash(ids: string[]) {
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/restore/${id}`, { method: "POST" }));
    if (okIds.length) toastSuccess(okIds.length === 1 ? "Restaurat" : `${plural(okIds.length, "element restaurat", "elements restaurats")}`);
    if (failed) toastError(`${plural(failed, "element no s'ha", "elements no s'han")} pogut restaurar${firstError ? `: ${firstError}` : ""}`);
    fetchNodes();
    if (okIds.length) notifyQuotaChanged();
  }

  async function deleteNode(node: DriveNode) {
    // A la paperera, "Eliminar" vol dir eliminar definitivament (i es demana confirmació).
    // Fora de la paperera no es demana res: el toast permet desfer-ho.
    const permanent = view === "paperera";
    if (permanent) {
      if (!confirm(`Eliminar definitivament "${node.nom}"? Aquesta acció no es pot desfer.`)) return;
    } else if (isReadOnly(node)) return;
    try {
      const res = await fetch(`/api/drive/nodes/${node.id}${permanent ? "?permanent=1" : ""}`, { method: "DELETE" });
      if (res.ok) {
        if (permanent) toastSuccess("Eliminat definitivament");
        else toastSuccess(`"${node.nom}" s'ha mogut a la paperera`, { action: { label: "Desfer", onClick: () => undoTrash([node.id]) } });
        clearIfAffected([node.id]);
        setSelectedIds((prev) => { if (!prev.has(node.id)) return prev; const n = new Set(prev); n.delete(node.id); return n; });
        fetchNodes();
        notifyQuotaChanged();
      } else toastError(await readApiError(res, "Error eliminant"));
    } catch { toastError("Error de connexió"); }
  }

  async function deleteSelected() {
    if (!selectedIds.size) return;
    // Els elements de només lectura no es poden eliminar (vista "Compartit amb mi")
    const readOnlyIds = new Set(nodes.filter(isReadOnly).map((n) => n.id));
    const ids = Array.from(selectedIds).filter((id) => !readOnlyIds.has(id));
    if (!ids.length) { toastError("Els elements seleccionats són de només lectura"); return; }
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/nodes/${id}`, { method: "DELETE" }));
    if (okIds.length) {
      toastSuccess(`${plural(okIds.length, "element mogut", "elements moguts")} a la paperera`, {
        action: { label: "Desfer", onClick: () => undoTrash(okIds) },
      });
    }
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
      if (node.tipus === "CARPETA") window.dispatchEvent(new Event(DRIVE_PINS_CHANGED_EVENT));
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

  /** Destacar / treure l'estrella de tota la selecció (si tots ja en tenen, es treu) */
  async function starSelected() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    const selected = nodes.filter((n) => selectedIds.has(n.id));
    const next = !(selected.length > 0 && selected.every((n) => n.estelat));
    const { okIds, failed, firstError } = await runBatch(ids, (id) => fetch(`/api/drive/nodes/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estelat: next }),
    }));
    if (okIds.length) {
      toastSuccess(next
        ? `${plural(okIds.length, "element destacat", "elements destacats")}`
        : `Estrella eliminada de ${plural(okIds.length, "element", "elements")}`);
    }
    if (failed) toastError(`${plural(failed, "element no s'ha", "elements no s'han")} pogut actualitzar${firstError ? `: ${firstError}` : ""}`);
    if (!okIds.length) return;
    window.dispatchEvent(new Event(DRIVE_PINS_CHANGED_EVENT));
    const okSet = new Set(okIds);
    if (view === "estelat" && !next) {
      // A la vista Destacats, treure l'estrella treu els elements del llistat
      setNodes((prev) => prev.filter((n) => !okSet.has(n.id)));
      clearIfAffected(okIds);
      setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => !okSet.has(id))));
      return;
    }
    setNodes((prev) => prev.map((n) => okSet.has(n.id) ? { ...n, estelat: next } : n));
    setPanelNode((prev) => prev && okSet.has(prev.id) ? { ...prev, estelat: next } : prev);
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

  /** Suggeriment IA (etiquetes/carpeta) resolt des del panell de detalls */
  function handleIaSuggestion(nodeId: string, patch: Partial<DriveNode>, movedTo?: { id: string; nom: string }) {
    setNodes((prev) => prev.map((n) => n.id === nodeId ? { ...n, ...patch } : n));
    setPanelNode((prev) => prev?.id === nodeId ? { ...prev, ...patch } : prev);
    if (movedTo) {
      toastSuccess(`Mogut a «${movedTo.nom}»`);
      fetchNodes();
    }
  }

  function startRename(node: DriveNode) { setRenameId(node.id); setRenameName(node.nom); }

  async function submitRename(nodeId: string) {
    // Evita el doble enviament (Enter + blur) i l'enviament després de cancel·lar amb Esc
    if (renameIdRef.current !== nodeId) return;
    renameIdRef.current = null;
    setRenameId(null);
    const nom = renameName.trim();
    if (nodeId === NEW_FOLDER_ID) {
      setCreatingFolder(false);
      await createFolderNamed(nom);
      return;
    }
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
    setCreatingFolder(false);
  }

  // ─── Recent: paginació i "Mostrar a la carpeta" ───────────────────────────
  async function loadMoreRecent() {
    const before = recentCursorRef.current;
    if (!before || recentLoadingMore) return;
    setRecentLoadingMore(true);
    try {
      const params = new URLSearchParams({ before, limit: String(RECENT_PAGE) });
      const res = await fetch(`/api/drive/recent?${params}`);
      if (!res.ok) { toastError(await readApiError(res, "No s'han pogut carregar més arxius")); return; }
      const data = await res.json();
      const page: DriveNode[] = Array.isArray(data) ? data : [];
      if (viewRef.current !== "recent") return;
      setNodes((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...page.filter((n) => !seen.has(n.id))];
      });
      const last = page.length ? page[page.length - 1] : null;
      recentCursorRef.current = last?.updatedAt ?? null;
      setRecentHasMore(page.length >= RECENT_PAGE && !!last?.updatedAt);
    } catch {
      toastError("Error de connexió");
    } finally {
      setRecentLoadingMore(false);
    }
  }

  function showInFolder(node: DriveNode) {
    setContextMenu(null);
    openNodeById(node.id, { reveal: true });
  }

  /** Etiqueta d'ubicació (carpeta pare) per a la vista Recent */
  function locationLabelOf(node: DriveNode): string | undefined {
    if (view !== "recent" || node.parent === undefined) return undefined;
    if (node.parent) return node.parent.nom;
    return node.esCompartit ? "Espai Comú" : "Els meus arxius";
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

  // Vista Recent: agrupació per data (Avui / Aquesta setmana / Aquest mes / Més antic),
  // mantenint l'ordenació triada dins de cada grup
  const recentGroups = useMemo(() => {
    if (view !== "recent") return [];
    const now = new Date();
    const buckets: DriveNode[][] = RECENT_GROUP_LABELS.map(() => []);
    for (const n of filteredNodes) buckets[recentGroupOf(n.updatedAt, now)].push(n);
    return RECENT_GROUP_LABELS
      .map((label, i) => ({ label, nodes: buckets[i] }))
      .filter((g) => g.nodes.length > 0);
  }, [view, filteredNodes]);

  // Ordre visible real (el que segueix la navegació amb teclat i les seleccions de rang)
  const orderedNodes = useMemo(
    () => (view === "recent" ? recentGroups.flatMap((g) => g.nodes) : filteredNodes),
    [view, recentGroups, filteredNodes],
  );

  // Node temporal de "Carpeta nova" (sempre al principi: les carpetes van primer)
  const showNewFolderDraft = creatingFolder && renameId === NEW_FOLDER_ID;
  const listNodes = useMemo<DriveNode[]>(
    () => (showNewFolderDraft ? [{ id: NEW_FOLDER_ID, nom: NEW_FOLDER_DEFAULT_NAME, tipus: "CARPETA" }, ...orderedNodes] : orderedNodes),
    [showNewFolderDraft, orderedNodes],
  );

  // Fitxers per al visor (anterior/següent) en l'ordre visible; memoitzat perquè el visor
  // no reiniciï la precàrrega a cada render
  const viewerNodes = useMemo(
    () => orderedNodes
      .filter((n) => n.tipus === "FITXER")
      .map((n) => ({ id: n.id, nom: n.nom, mimetype: n.mimetype, mida: n.mida })),
    [orderedNodes],
  );

  // ─── Render helpers ───────────────────────────────────────────────────────
  function renderRenameInput(nodeId: string, isGrid: boolean) {
    const cls = isGrid
      ? "w-full h-[34px] px-10 bg-surface border border-brand rounded-small text-[13px] text-text-primary outline-none ring-2 ring-brand/20"
      : "w-full h-[36px] px-10 bg-surface border border-brand rounded-small text-[13px] text-text-primary outline-none ring-2 ring-brand/20";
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

  /** Obre el menú d'accions des del botó "⋮" (full inferior en pantalles tàctils) */
  function openMenuFor(node: DriveNode, req: DriveMenuRequest) {
    setSelectedNode(node);
    setBackgroundMenu(null);
    setContextMenu({ node, x: req.x, y: req.y, variant: req.sheet ? "sheet" : undefined });
  }

  /** Botó "Restaurar" sempre visible a la paperera */
  function restoreButton(node: DriveNode) {
    if (selectedIds.size > 0) return undefined;
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); restoreFromTrash(node); }}
        aria-label={`Restaurar ${node.nom}`} title="Restaurar"
        className="hidden lg:inline-flex items-center justify-center w-[30px] h-[30px] rounded-full text-text-tertiary hover:text-brand hover:bg-brand-light transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
        <RotateCcw size={15} aria-hidden />
      </button>
    );
  }

  function renderNodeGrid(node: DriveNode) {
    if (node.id === NEW_FOLDER_ID && renameId === NEW_FOLDER_ID) return (
      <div key={node.id} role="listitem" className="flex flex-col rounded-card border border-brand ring-2 ring-brand/20 bg-surface overflow-hidden shadow-card-hover" onClick={(e) => e.stopPropagation()}>
        <div className="w-full aspect-[4/3] flex items-center justify-center bg-amber-50">
          <DriveTypeTile tipus="CARPETA" size={72} className="!bg-transparent" />
        </div>
        <div className="px-10 py-9 border-t border-border">{renderRenameInput(node.id, true)}</div>
      </div>
    );
    if (renameId === node.id) return (
      <div key={node.id} role="listitem" className="flex flex-col rounded-card border border-brand ring-2 ring-brand/20 bg-surface overflow-hidden shadow-card-hover" onClick={(e) => e.stopPropagation()}>
        <div className="w-full aspect-[4/3] flex items-center justify-center bg-background">
          <DriveTypeTile tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} color={node.color} size={72} />
        </div>
        <div className="px-10 py-9 border-t border-border">{renderRenameInput(node.id, true)}</div>
      </div>
    );
    const selectionMode = selectedIds.size > 0;
    if (view === "paperera") return (
      <div key={node.id} role="listitem" onClick={(e) => e.stopPropagation()}>
        <DriveCard node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => { setSelectedNode(node); cursorIdRef.current = node.id; anchorIdRef.current = node.id; }}
          onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)} onRangeSelect={handleRangeSelect}
          onLongPress={(p) => handleLongPress(node, p)} selectionMode={selectionMode}
          onMoreActions={(req) => openMenuFor(node, req)} trailingAction={restoreButton(node)} />
      </div>
    );
    return (
      <div key={node.id} role="listitem" onClick={(e) => e.stopPropagation()}>
        <DriveCard node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)} onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)} onSelect={(id) => handleNodeSelect(id)}
          onRangeSelect={handleRangeSelect} onLongPress={(p) => handleLongPress(node, p)} selectionMode={selectionMode}
          locationLabel={locationLabelOf(node)} onLocationClick={view === "recent" ? () => showInFolder(node) : undefined}
          onDropInto={canUpload ? handleDropInto : undefined}
          onMoreActions={(req) => openMenuFor(node, req)}
          onRenameRequest={view === "recent" || isReadOnly(node) ? undefined : (id, nom) => { setRenameId(id); setRenameName(nom); }} />
      </div>
    );
  }

  function renderNodeList(node: DriveNode) {
    if (node.id === NEW_FOLDER_ID && renameId === NEW_FOLDER_ID) return (
      <div key={node.id} role="listitem" className="flex items-center gap-12 px-12 min-h-[56px] sm:min-h-[48px] py-6 bg-brand-light/50 border-b border-border" onClick={(e) => e.stopPropagation()}>
        <span className="hidden sm:block w-[24px] shrink-0" aria-hidden />
        <DriveTypeTile tipus="CARPETA" size={32} />
        <div className="flex-1 min-w-0 max-w-[480px]">{renderRenameInput(node.id, true)}</div>
      </div>
    );
    if (renameId === node.id) return (
      <div key={node.id} role="listitem" className="flex items-center gap-12 px-12 min-h-[56px] sm:min-h-[48px] py-6 bg-brand-light/50 border-b border-border" onClick={(e) => e.stopPropagation()}>
        <span className="hidden sm:block w-[24px] shrink-0" aria-hidden />
        <DriveTypeTile tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} color={node.color} size={32} />
        <div className="flex-1 min-w-0 max-w-[480px]">{renderRenameInput(node.id, false)}</div>
      </div>
    );
    const selectionMode = selectedIds.size > 0;
    if (view === "paperera") return (
      <div key={node.id} role="listitem" onClick={(e) => e.stopPropagation()}>
        <DriveListItem node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => { setSelectedNode(node); cursorIdRef.current = node.id; anchorIdRef.current = node.id; }}
          onContextMenu={(e) => handleContextMenu(e, node)}
          onSelect={(id) => handleNodeSelect(id)} onRangeSelect={handleRangeSelect}
          onLongPress={(p) => handleLongPress(node, p)} selectionMode={selectionMode}
          onMoreActions={(req) => openMenuFor(node, req)} trailingAction={restoreButton(node)} />
      </div>
    );
    return (
      <div key={node.id} role="listitem" onClick={(e) => e.stopPropagation()}>
        <DriveListItem node={node} selected={selectedNode?.id === node.id} isSelected={selectedIds.has(node.id)}
          onClick={() => handleNodeClick(node)} onDoubleClick={() => handleNodeDoubleClick(node)}
          onContextMenu={(e) => handleContextMenu(e, node)} onSelect={(id) => handleNodeSelect(id)}
          onRangeSelect={handleRangeSelect} onLongPress={(p) => handleLongPress(node, p)} selectionMode={selectionMode}
          locationLabel={locationLabelOf(node)} onLocationClick={view === "recent" ? () => showInFolder(node) : undefined}
          onDropInto={canUpload ? handleDropInto : undefined}
          showOwner={view === "compartits"}
          onToggleStar={canStar ? () => toggleStar(node) : undefined}
          onShare={view !== "compartits" ? () => setShareNode(node) : undefined}
          onMoreActions={(req) => openMenuFor(node, req)}
          onRenameRequest={view === "recent" || isReadOnly(node) ? undefined : (id, nom) => { setRenameId(id); setRenameName(nom); }} />
      </div>
    );
  }

  function renderEmptyState() {
    if (searchQuery && remoteSearching) return (
      <div className="flex flex-col gap-12" aria-busy="true" aria-live="polite">
        <p className="flex items-center gap-8 text-[13px] text-text-secondary">
          <Search size={14} className="text-brand animate-pulse" aria-hidden /> Cercant a tot el Drive...
        </p>
        {renderSkeleton(4)}
      </div>
    );
    if (searchQuery) return (
      <div className="flex flex-col items-center justify-center text-center min-h-full gap-16 py-48 px-16">
        <EmptyIllustration icon={Search} tone="neutral" />
        <div className="max-w-[360px] space-y-6">
          <p className="text-[16px] font-semibold text-text-primary break-words">Cap resultat per «{searchQuery}»</p>
          <p className="text-[13px] text-text-secondary leading-relaxed">Comprova l&apos;ortografia, prova amb un altre terme o amplia la cerca.</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-8">
          {canUpload && searchScope === "current" && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setSearchScope("all"); }} className={PRIMARY_BTN}>
              <Search size={15} aria-hidden /> Cercar a tot el Drive
            </button>
          )}
          <button type="button" onClick={(e) => { e.stopPropagation(); setSearchQuery(""); }} className={SECONDARY_BTN}>
            <X size={15} aria-hidden /> Esborrar la cerca
          </button>
        </div>
      </div>
    );
    if (activeFilter !== "all") return (
      <div className="flex flex-col items-center justify-center text-center min-h-full gap-16 py-48 px-16">
        <EmptyIllustration icon={Search} tone="neutral" />
        <div className="max-w-[360px] space-y-6">
          <p className="text-[16px] font-semibold text-text-primary">Cap element amb aquest filtre</p>
          <p className="text-[13px] text-text-secondary">No hi ha elements d&apos;aquest tipus en aquesta ubicació.</p>
        </div>
        <button type="button" onClick={(e) => { e.stopPropagation(); setActiveFilter("all"); }} className={SECONDARY_BTN}>
          <X size={15} aria-hidden /> Treure el filtre
        </button>
      </div>
    );
    const { icon: Icon, title, subtitle } = colleccio
      ? { icon: Search, title: "Aquesta col·lecció és buida", subtitle: "Cap fitxer al qual tinguis accés compleix les regles de la col·lecció" }
      : EMPTY_STATE[view];
    const showUploadAction = canCreateHere && activeFilter === "all";
    return (
      <div className="flex flex-col items-center justify-center text-center min-h-full gap-16 py-48 px-16">
        <EmptyIllustration icon={Icon} tone={view === "paperera" ? "neutral" : "brand"} />
        <div className="max-w-[380px] space-y-6">
          <p className="text-[17px] font-semibold text-text-primary tracking-[-0.2px]">{title}</p>
          <p className="text-[13px] text-text-secondary leading-relaxed">{subtitle}</p>
        </div>
        {showUploadAction && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-8">
              <button type="button" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }} className={PRIMARY_BTN}>
                <Upload size={15} aria-hidden /> Pujar fitxers
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); startNewFolder(); }} className={SECONDARY_BTN}>
                <FolderPlus size={15} aria-hidden /> Carpeta nova
              </button>
            </div>
            <p className="hidden lg:flex items-center gap-6 text-[12px] text-text-tertiary">
              <CloudUpload size={14} aria-hidden /> També pots arrossegar fitxers i carpetes aquí
            </p>
          </>
        )}
      </div>
    );
  }

  const showKeyboardHint = selectedNode && view !== "paperera" && view !== "recent";
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  const selectedNodesList = nodes.filter((n) => selectedIds.has(n.id));
  const allSelectedStarred = selectedNodesList.length > 0 && selectedNodesList.every((n) => n.estelat);
  const allSelectedReadOnly = selectedNodesList.length > 0 && selectedNodesList.every(isReadOnly);

  // Columnes automàtiques segons l'amplada disponible (gridColumns() llegeix les columnes reals)
  const gridCls = "grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-10 sm:gap-16";
  const listCardCls = "bg-surface border border-border rounded-card shadow-card overflow-clip";
  const listHeader = view !== "paperera"
    ? <DriveListHeader sortBy={sortBy} sortDir={sortDir} onSortChange={handleSortChange} showOwner={view === "compartits"} />
    : null;

  /** Esquelet de càrrega amb la mateixa forma que la vista actual */
  function renderSkeleton(count = 10) {
    if (viewMode === "list") return (
      <div className={listCardCls} aria-hidden>
        <div className="h-[40px] border-b border-border" />
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="flex items-center gap-12 px-12 h-[56px] sm:h-[48px] border-b border-border/70 last:border-b-0">
            <span className="hidden sm:block w-[24px]" />
            <Skeleton className="w-[32px] h-[32px] shrink-0" />
            <Skeleton className="h-[12px] flex-1 max-w-[280px]" />
            <Skeleton className="hidden sm:block h-[10px] w-[88px] ml-auto" />
            <Skeleton className="hidden sm:block h-[10px] w-[56px]" />
          </div>
        ))}
      </div>
    );
    return (
      <div className={gridCls} aria-hidden>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
            <Skeleton className="w-full aspect-[4/3] !rounded-none" />
            <div className="flex items-center gap-8 px-10 py-10">
              <Skeleton className="w-[20px] h-[20px] shrink-0" />
              <div className="flex-1 space-y-6">
                <Skeleton className="h-[10px] w-[80%]" />
                <Skeleton className="h-[8px] w-[45%]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  /** Graella o llista d'un conjunt de nodes (data-drive-grid permet llegir les columnes reals) */
  function renderNodes(list: DriveNode[], withHeader = true) {
    return viewMode === "grid" ? (
      <div data-drive-grid role="list" aria-label="Arxius i carpetes" className={gridCls}>{list.map(renderNodeGrid)}</div>
    ) : (
      <div className={listCardCls}>
        {withHeader && listHeader}
        <div role="list" aria-label="Arxius i carpetes">{list.map(renderNodeList)}</div>
      </div>
    );
  }

  function renderRecent() {
    // El node temporal de carpeta nova mai apareix a Recent (no s'hi poden crear carpetes)
    const loadMore = recentHasMore && !searchQuery && (
      <div className="flex justify-center py-8">
        <button type="button" disabled={recentLoadingMore}
          onClick={(e) => { e.stopPropagation(); loadMoreRecent(); }}
          className={`${SECONDARY_BTN} disabled:opacity-60 disabled:cursor-wait`}>
          {recentLoadingMore ? <RefreshCw size={14} className="animate-spin" aria-hidden /> : <ChevronDown size={15} aria-hidden />}
          {recentLoadingMore ? "Carregant..." : "Carregar més"}
        </button>
      </div>
    );
    if (viewMode === "list") return (
      <div className="flex flex-col gap-16">
        <div className={listCardCls}>
          {listHeader}
          {recentGroups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="flex items-center gap-6 px-12 h-[34px] bg-background/70 border-b border-border text-section-label uppercase text-text-secondary">
                {g.label}
                <span className="text-[11px] font-normal normal-case tracking-normal text-text-tertiary">{g.nodes.length}</span>
              </h3>
              <div role="list" aria-label={g.label}>{g.nodes.map(renderNodeList)}</div>
            </section>
          ))}
        </div>
        {loadMore}
      </div>
    );
    return (
      <div className="flex flex-col gap-24">
        {recentGroups.map((g) => (
          <section key={g.label} aria-label={g.label}>
            <h3 className="flex items-center gap-6 text-section-label uppercase text-text-secondary mb-10">
              {g.label}
              <span className="text-[11px] font-normal normal-case tracking-normal text-text-tertiary">{g.nodes.length}</span>
            </h3>
            {renderNodes(g.nodes, false)}
          </section>
        ))}
        {loadMore}
      </div>
    );
  }

  // Resum del panell de pujades
  const uploadDone = uploadStates.filter((u) => u.status === "done").length;
  const uploadFailed = uploadStates.filter((u) => u.status === "error" || u.status === "cancelled").length;
  const uploadTotalBytes = uploadStates.reduce((acc, u) => acc + (u.status === "cancelled" ? 0 : u.size), 0);
  const uploadSentBytes = uploadStates.reduce((acc, u) => acc + (u.status === "cancelled" ? 0 : u.status === "done" ? u.size : u.size * (u.progress / 100)), 0);
  const uploadPercent = uploadTotalBytes > 0 ? Math.min(100, Math.round((uploadSentBytes / uploadTotalBytes) * 100)) : (allDone ? 100 : 0);

  const rootLabel = colleccio ? colleccio.nom : view === "permi" ? "Per a mi" : view === "comú" ? "Espai Comú" : view === "estelat" ? "Destacats" : view === "recent" ? "Recent" : view === "compartits" ? "Compartit amb mi" : view === "paperera" ? "Paperera" : "Els meus arxius";
  const dropTargetLabel = breadcrumb.length ? breadcrumb[breadcrumb.length - 1].nom : rootLabel;

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    // Mòbil: a sang (anul·la el farciment del <main>); escriptori: targeta que omple l'alçada disponible
    <div ref={driveRootRef} className="flex relative overflow-hidden -mx-16 -my-20 h-[calc(100dvh-120px)] lg:mx-0 lg:my-0 lg:h-[calc(100dvh-108px)] lg:min-h-[480px] bg-surface lg:border lg:border-border lg:rounded-card lg:shadow-card">
      {/* Hidden file inputs */}
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileInputChange} />
      <input ref={folderInputRef} type="file" multiple
        // @ts-expect-error webkitdirectory non-standard
        webkitdirectory="" className="hidden" onChange={handleFileInputChange} />
      {/* Mòbil: fer una foto amb la càmera i pujar-la */}
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileInputChange} />

      {/* Mobile sidebar overlay */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div className="fixed inset-0 z-[35] bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
        )}
      </AnimatePresence>

      <DriveSidebar activeView={view} onViewChange={(v) => { changeView(v); setSidebarOpen(false); window.history.replaceState(null, "", "/arxius"); }}
        mobileOpen={sidebarOpen} onMobileClose={() => setSidebarOpen(false)} />

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden bg-background" style={panelInset ? { paddingRight: panelInset } : undefined}>
        <DriveToolbar
          compact={panelInset > 0}
          breadcrumb={breadcrumb} onNavigate={navigateTo}
          viewMode={viewMode} onViewModeChange={handleViewModeChange}
          rootLabel={rootLabel}
          onUpload={() => { if (canCreateHere) fileInputRef.current?.click(); }}
          onUploadFolder={() => { if (canCreateHere) folderInputRef.current?.click(); }}
          onBreadcrumbDrop={canUpload ? handleDropInto : undefined}
          onNewFolder={startNewFolder}
          onNewDocument={canCreateHere ? createOfficeDocument : undefined}
          onSearch={setSearchQuery} searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          canUpload={canUpload || view === "compartits"}
          createDisabledReason={createDisabledReason}
          onMenuToggle={() => setSidebarOpen((v) => !v)}
          activeFilter={activeFilter} onFilterChange={setActiveFilter}
          sortBy={sortBy} sortDir={sortDir}
          onSortChange={handleSortChange}
          searchScope={searchScope} onSearchScopeChange={canUpload ? setSearchScope : undefined}
          onExportCsv={canUpload ? exportCsv : undefined}
          onAskFolder={currentFolderId && view !== "paperera" ? () => setAskOpen(true) : undefined}
          argumentariCarpetaId={currentFolderId && view !== "paperera" ? currentFolderId : null}
          onNewFromTemplate={canCreateHere ? () => setPlantillaOpen(true) : undefined}
        />

        {/* Paperera bar */}
        {view === "paperera" && trashNodes.length > 0 && (
          <div className="flex items-center gap-10 mx-12 sm:mx-16 mt-12 px-12 py-8 rounded-card bg-surface border border-border shadow-card">
            <span className="hidden sm:flex items-center justify-center w-[28px] h-[28px] rounded-full bg-background text-text-tertiary shrink-0" aria-hidden>
              <Info size={15} />
            </span>
            <p className="flex-1 min-w-0 text-[13px] text-text-secondary">
              <span className="font-medium text-text-primary">{trashNodes.length} element{trashNodes.length !== 1 ? "s" : ""}</span> a la paperera
            </p>
            <button type="button" onClick={emptyTrash}
              className="shrink-0 inline-flex items-center gap-6 h-[40px] sm:h-[32px] px-12 rounded-small text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
              <Trash2 size={14} aria-hidden /> Buidar paperera
            </button>
          </div>
        )}

        {/* Content area with global drag & drop */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          className={`flex-1 overflow-auto px-12 sm:px-16 pt-12 sm:pt-16 relative ${selectedIds.size > 0 ? "pb-[160px]" : "pb-[120px] lg:pb-24"}`}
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
          {view === "permi" ? (
            <DriveInbox onOpen={(id) => openNodeById(id)} />
          ) : loading ? (
            <div aria-busy="true" aria-label="Carregant arxius">{renderSkeleton()}</div>
          ) : view === "comú" && !currentFolderId && !searchQuery ? (
            <EspaiComuHome
              nodes={filteredNodes}
              onUpload={() => { if (canCreateHere) fileInputRef.current?.click(); else if (createDisabledReason) toastInfo(createDisabledReason); }}
              onNewFolder={startNewFolder}
              onOpenNode={handleNodeDoubleClick}
              renderGrid={() => renderNodes(listNodes)}
            />
          ) : listNodes.length === 0 ? (
            renderEmptyState()
          ) : view === "recent" ? (
            renderRecent()
          ) : viewMode === "kanban" && view !== "paperera" ? (
            <DriveKanban nodes={listNodes} onOpen={handleNodeDoubleClick} />
          ) : (
            renderNodes(listNodes)
          )}
        </div>

          {/* Superposició per deixar anar fitxers del sistema operatiu */}
          <AnimatePresence>
            {globalDragOver && (
              <motion.div
                role="status"
                aria-live="polite"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="absolute inset-8 z-20 pointer-events-none rounded-[16px] border-2 border-dashed border-brand bg-brand-light/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-16 text-center px-16"
              >
                <motion.span
                  initial={{ y: 8, scale: 0.9 }}
                  animate={{ y: 0, scale: 1 }}
                  transition={{ type: "spring", damping: 18, stiffness: 300 }}
                  className="flex items-center justify-center w-[88px] h-[88px] rounded-full bg-surface text-brand shadow-card-hover"
                >
                  <CloudUpload size={40} strokeWidth={1.75} aria-hidden />
                </motion.span>
                <div className="space-y-4">
                  <p className="text-[18px] font-semibold text-brand">Deixa anar per pujar</p>
                  <p className="text-[13px] text-brand/80">
                    Els fitxers i carpetes es pujaran a <span className="font-semibold">«{dropTargetLabel}»</span>
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Keyboard hint bar */}
        {showKeyboardHint && selectedIds.size === 0 && (
          <div className="hidden lg:flex px-16 h-[34px] border-t border-border bg-surface items-center gap-16 text-[11px] text-text-tertiary">
            {[["F2", "Reanomenar"], ["Supr", "Eliminar"], ["Enter", "Obrir"], ["Esc", "Deseleccionar"]].map(([k, label]) => (
              <span key={k} className="inline-flex items-center gap-6">
                <kbd className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-5 bg-background border border-border rounded-[5px] text-[10px] font-sans font-medium text-text-secondary">{k}</kbd>
                {label}
              </span>
            ))}
            <span className="ml-auto inline-flex items-center gap-6">
              <kbd className="inline-flex items-center justify-center h-[20px] px-5 bg-background border border-border rounded-[5px] text-[10px] font-sans font-medium text-text-secondary">Ctrl+clic</kbd>
              Selecció múltiple
            </span>
            <button type="button" onClick={() => setShortcutsOpen(true)} className="inline-flex items-center gap-6 h-[26px] px-6 -mr-6 rounded-small hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
              <kbd className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-5 bg-background border border-border rounded-[5px] text-[10px] font-sans font-medium text-text-secondary">?</kbd>
              Totes les dreceres
            </button>
          </div>
        )}
      </div>

      {/* Barra flotant de selecció múltiple */}
      <div className="fixed inset-x-0 lg:left-[472px] lg:right-32 bottom-[76px] lg:bottom-40 z-50 flex justify-center px-12 pointer-events-none">
        <AnimatePresence>
          {selectedIds.size > 0 && (
            <motion.div
              key="selection-bar"
              role="toolbar"
              aria-label="Accions per als elements seleccionats"
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.96 }}
              transition={{ type: "spring", damping: 26, stiffness: 360 }}
              className="pointer-events-auto flex items-center gap-2 sm:gap-4 max-w-full overflow-x-auto hide-scrollbar bg-[#0D1B2A] text-white pl-4 pr-6 py-4 rounded-[14px] shadow-[0_12px_32px_-8px_rgba(13,27,42,0.45)]"
            >
              <button type="button" onClick={() => setSelectedIds(new Set())} aria-label="Desseleccionar" title="Desseleccionar (Esc)" className={`${BAR_BTN} !px-0 w-[44px] sm:w-[36px]`}>
                <X size={17} aria-hidden />
              </button>
              <span className="text-[13px] font-semibold tabular-nums whitespace-nowrap pr-6" aria-live="polite">
                {selectedIds.size} <span className="font-normal text-white/70">seleccionat{selectedIds.size !== 1 ? "s" : ""}</span>
              </span>
              <span className="w-px h-[20px] bg-white/15 mx-2 shrink-0" aria-hidden />
              {view === "paperera" ? (
                <>
                  <button type="button" onClick={restoreSelected} className={BAR_BTN} title="Restaurar">
                    <RotateCcw size={16} aria-hidden /> <span className="hidden sm:inline">Restaurar</span><span className="sr-only sm:hidden">Restaurar</span>
                  </button>
                  <button type="button" onClick={deleteSelectedPermanently} className={`${BAR_BTN} !text-red-300 hover:!text-red-200 hover:!bg-red-500/15`} title="Eliminar definitivament">
                    <Trash2 size={16} aria-hidden /> <span className="hidden sm:inline">Eliminar definitivament</span><span className="sr-only sm:hidden">Eliminar definitivament</span>
                  </button>
                </>
              ) : (
                <>
                  {canUpload && (
                    <button type="button" onClick={() => setMoveNodeIds(Array.from(selectedIds))} className={BAR_BTN} title="Moure">
                      <FolderInput size={16} aria-hidden /> <span className="hidden sm:inline">Moure</span><span className="sr-only sm:hidden">Moure</span>
                    </button>
                  )}
                  {canStar && (
                    <button type="button" onClick={starSelected} className={BAR_BTN} title={allSelectedStarred ? "Treure estrella" : "Destacar"}>
                      <Star size={16} aria-hidden className={allSelectedStarred ? "fill-amber-400 text-amber-400" : ""} />
                      <span className="hidden sm:inline">{allSelectedStarred ? "Treure estrella" : "Destacar"}</span>
                      <span className="sr-only sm:hidden">{allSelectedStarred ? "Treure estrella" : "Destacar"}</span>
                    </button>
                  )}
                  {selectedNodesList.length === 2 && selectedNodesList.every((n) => n.tipus === "FITXER") && <DriveCompareButton a={`node:${selectedNodesList[0].id}`} b={`node:${selectedNodesList[1].id}`} label="Comparar" title="Comparar els dos documents" className={BAR_BTN} />}
                  {view !== "recent" && !allSelectedReadOnly && (
                    <DriveBulkBarButtons nodes={selectedNodesList.filter((n) => !isReadOnly(n))} className={BAR_BTN}
                      onApplied={(p) => setNodes((prev) => prev.map((n) => (p[n.id] ? { ...n, ...p[n.id] } : n)))} />
                  )}
                  <DriveArgumentariButton nodeIds={selectedNodesList.map((n) => n.id)} className={BAR_BTN} label="Argumentari" />
                  <button type="button" onClick={downloadSelectedAsZip} className={BAR_BTN} title="Descarregar en ZIP">
                    <Download size={16} aria-hidden /> <span className="hidden sm:inline">Descarregar</span><span className="sr-only sm:hidden">Descarregar en ZIP</span>
                  </button>
                  <DrivePdfSelectionButtons nodes={selectedNodesList} onOpen={setPdfTool} className={BAR_BTN} />
                  {view !== "recent" && !allSelectedReadOnly && (
                    <button type="button" onClick={deleteSelected} className={`${BAR_BTN} hover:!text-red-200 hover:!bg-red-500/15`} title="Eliminar">
                      <Trash2 size={16} aria-hidden /> <span className="hidden sm:inline">Eliminar</span><span className="sr-only sm:hidden">Eliminar</span>
                    </button>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Panell flotant de progrés de pujades */}
      <AnimatePresence>
        {uploadStates.length > 0 && (
          <motion.section
            key="upload-panel"
            aria-label="Pujades"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fixed bottom-[88px] lg:bottom-20 right-12 left-12 sm:left-auto lg:right-20 z-[200] sm:w-[360px] bg-surface border border-border rounded-card shadow-[0_16px_40px_-12px_rgba(13,27,42,0.28)] overflow-hidden flex flex-col"
          >
            {/* Capçalera */}
            <div className="flex items-center gap-10 pl-14 pr-6 h-[52px] bg-surface shrink-0">
              <span className={`flex items-center justify-center w-[28px] h-[28px] rounded-full shrink-0 ${
                isUploading ? "bg-brand-light text-brand" : uploadFailed > 0 ? "bg-red-50 text-red-500" : "bg-green-50 text-green-600"
              }`} aria-hidden>
                {isUploading ? <CloudUpload size={15} /> : uploadFailed > 0 ? <AlertCircle size={15} /> : <Check size={15} strokeWidth={2.6} />}
              </span>
              <div className="flex-1 min-w-0" aria-live="polite">
                <p className="text-[13px] font-semibold text-text-primary truncate">
                  {isUploading
                    ? `Pujant ${uploadStates.length} fitxer${uploadStates.length !== 1 ? "s" : ""}`
                    : uploadFailed > 0
                      ? `${uploadFailed} pujada${uploadFailed !== 1 ? "es" : ""} amb errors`
                      : `${uploadDone} pujada${uploadDone !== 1 ? "es" : ""} completada${uploadDone !== 1 ? "es" : ""}`}
                </p>
                <p className="text-[11px] text-text-tertiary truncate">
                  {isUploading
                    ? `${uploadDone} de ${uploadStates.length} · ${formatSizeNum(uploadSentBytes)} de ${formatSizeNum(uploadTotalBytes)}`
                    : `${uploadDone} de ${uploadStates.length} completats`}
                </p>
              </div>
              <button type="button" onClick={() => setUploadPanelCollapsed((v) => !v)}
                aria-expanded={!uploadPanelCollapsed} aria-controls="drive-upload-list"
                aria-label={uploadPanelCollapsed ? "Desplegar la llista de pujades" : "Plegar la llista de pujades"}
                className="inline-flex items-center justify-center w-[40px] h-[40px] sm:w-[32px] sm:h-[32px] rounded-full text-text-tertiary hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                <ChevronDown size={17} aria-hidden className={`transition-transform duration-200 ${uploadPanelCollapsed ? "rotate-180" : ""}`} />
              </button>
              {allDone && (
                <button type="button" onClick={() => uploadQueueRef.current?.clearFinished()} aria-label="Tancar el panell de pujades"
                  className="inline-flex items-center justify-center w-[40px] h-[40px] sm:w-[32px] sm:h-[32px] rounded-full text-text-tertiary hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                  <X size={16} aria-hidden />
                </button>
              )}
            </div>
            {/* Progrés global */}
            <div className="h-[3px] bg-background shrink-0" role="progressbar" aria-label="Progrés total de la pujada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadPercent}>
              <div className={`h-full transition-[width] duration-300 ${!isUploading && uploadFailed > 0 ? "bg-red-400" : !isUploading ? "bg-green-500" : "bg-brand"}`} style={{ width: `${uploadPercent}%` }} />
            </div>
            {/* Llista per fitxer */}
            {!uploadPanelCollapsed && (
              <>
                <ul id="drive-upload-list" className="max-h-[min(300px,40vh)] overflow-y-auto py-4 border-t border-border">
                  {uploadStates.map((f) => {
                    const failed = f.status === "error" || f.status === "cancelled";
                    return (
                      <li key={f.id} className="flex items-center gap-10 px-14 py-8 hover:bg-background/60">
                        <DriveTypeTile tipus="FITXER" nom={f.name} size={30} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-medium text-text-primary truncate" title={f.name}>{f.name}</p>
                          {failed ? (
                            <p className="text-[11px] leading-snug text-red-500 line-clamp-2 break-words" title={f.error}>{f.status === "cancelled" && !f.error ? "Cancel·lat" : f.error ?? "Error"}</p>
                          ) : f.status === "done" ? (
                            <p className="text-[11px] text-text-tertiary">{formatSizeNum(f.size)}</p>
                          ) : (
                            <div className="flex items-center gap-8 mt-3">
                              <div className="flex-1 h-[4px] bg-background rounded-full overflow-hidden">
                                <div className={`h-full rounded-full bg-brand transition-[width] duration-300 ${f.status === "pending" ? "opacity-40" : ""}`} style={{ width: `${f.progress}%` }} />
                              </div>
                              <span className="text-[10px] text-text-tertiary tabular-nums shrink-0 w-[30px] text-right">{f.status === "pending" ? "—" : `${Math.round(f.progress)}%`}</span>
                            </div>
                          )}
                        </div>
                        {f.status === "done" && (
                          <span className="flex items-center justify-center w-[22px] h-[22px] rounded-full bg-green-500 text-white shrink-0" aria-label="Completat">
                            <Check size={13} strokeWidth={3} aria-hidden />
                          </span>
                        )}
                        {(f.status === "uploading" || f.status === "pending") && (
                          <button type="button" onClick={() => uploadQueueRef.current?.cancel(f.id)} aria-label={`Cancel·lar ${f.name}`} title="Cancel·lar"
                            className="shrink-0 inline-flex items-center justify-center w-[36px] h-[36px] sm:w-[28px] sm:h-[28px] rounded-full text-text-tertiary hover:text-red-500 hover:bg-red-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                            <X size={14} aria-hidden />
                          </button>
                        )}
                        {failed && (
                          <button type="button" onClick={() => uploadQueueRef.current?.retry(f.id)} aria-label={`Reintentar ${f.name}`} title="Reintentar"
                            className="shrink-0 inline-flex items-center justify-center w-[36px] h-[36px] sm:w-[28px] sm:h-[28px] rounded-full text-brand hover:bg-brand-light transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                            <RotateCcw size={14} aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {isUploading && (
                  <div className="flex justify-end px-10 py-6 border-t border-border shrink-0">
                    <button type="button" onClick={() => uploadQueueRef.current?.cancelAll()}
                      className="inline-flex items-center h-[36px] sm:h-[30px] px-10 rounded-small text-[12px] font-medium text-text-secondary hover:text-red-600 hover:bg-red-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
                      Cancel·lar totes
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Panels & Modals */}
      {plantillaOpen && (
        <DriveNovaDesDePlantilla parentId={currentFolderId} esCompartit={isCompartit} onClose={() => setPlantillaOpen(false)}
          onCreated={(n) => { setPlantillaOpen(false); fetchNodes(); openNodeById(n.id); }} />
      )}
      {askOpen && currentFolderId && view !== "paperera" && (
        <DriveAskPanel
          carpetaId={currentFolderId}
          carpetaNom={breadcrumb[breadcrumb.length - 1]?.nom ?? "Carpeta"}
          onClose={() => setAskOpen(false)}
          onOpenNode={(id) => { setAskOpen(false); openNodeById(id); }}
        />
      )}
      {panelNode && panelNode.tipus === "FITXER" && view !== "paperera" && (
        <DrivePreviewPanel
          node={panelNode as Parameters<typeof DrivePreviewPanel>[0]["node"]}
          onClose={() => { setPanelNode(null); setSelectedNode(null); setViewerNode(null); }}
          onToggleStar={() => toggleStar(panelNode)}
          onReprocessIA={() => reprocessIA(panelNode)}
          onTagsChange={(tags) => handleTagsChange(panelNode.id, tags)}
          onIaSuggestion={(patch, movedTo) => handleIaSuggestion(panelNode.id, patch, movedTo)}
          onIaError={toastError}
          onOpenViewer={() => setViewerNode(panelNode)}
          hideOnMobileWhenViewerOpen={!!viewerNode}
        />
      )}
      {viewerNode && (
        <DriveViewer node={viewerNode} onClose={() => { setViewerNode(null); }}
          sidebarWidth={panelNode ? 300 : 0}
          onSaved={() => { fetchNodes(); toastSuccess("Desat correctament"); }}
          allNodes={viewerNodes}
          mobileInfoNode={panelNode ?? undefined}
        />
      )}
      {backgroundMenu && (
        <div
          className="fixed inset-0 z-[999]"
          onClick={() => setBackgroundMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setBackgroundMenu(null); }}
        >
          <motion.div
            role="menu"
            aria-label="Accions de la carpeta"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.1, ease: "easeOut" }}
            className="absolute bg-surface border border-border rounded-card shadow-[0_10px_38px_-10px_rgba(13,27,42,0.25),0_4px_12px_-4px_rgba(13,27,42,0.10)] py-6 min-w-[220px] origin-top-left"
            style={{
              top: Math.max(8, Math.min(backgroundMenu.y, window.innerHeight - 220)),
              left: Math.max(8, Math.min(backgroundMenu.x, window.innerWidth - 230)),
            }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            {canCreateHere && (
              <>
                <button type="button" role="menuitem" onClick={() => { setBackgroundMenu(null); startNewFolder(); }} className={MENU_ITEM}>
                  <FolderPlus size={16} className="text-text-secondary shrink-0" aria-hidden />
                  <span className="flex-1">Carpeta nova</span>
                  <kbd className="text-[11px] font-sans text-text-tertiary">N</kbd>
                </button>
                <button type="button" role="menuitem" onClick={() => { setBackgroundMenu(null); createOfficeDocument("docx"); }} className={MENU_ITEM}>
                  <FileText size={16} className="text-[#2b579a] shrink-0" aria-hidden />
                  <span className="flex-1">Document de text</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setBackgroundMenu(null); createOfficeDocument("xlsx"); }} className={MENU_ITEM}>
                  <FileSpreadsheet size={16} className="text-[#217346] shrink-0" aria-hidden />
                  <span className="flex-1">Full de càlcul</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setBackgroundMenu(null); createOfficeDocument("pptx"); }} className={MENU_ITEM}>
                  <Presentation size={16} className="text-[#b7472a] shrink-0" aria-hidden />
                  <span className="flex-1">Presentació</span>
                </button>
                <div role="separator" className="h-px bg-border my-4" />
                <button type="button" role="menuitem" onClick={() => { fileInputRef.current?.click(); setBackgroundMenu(null); }} className={MENU_ITEM}>
                  <Upload size={16} className="text-text-secondary shrink-0" aria-hidden />
                  <span className="flex-1">Pujar fitxers</span>
                  <kbd className="text-[11px] font-sans text-text-tertiary">U</kbd>
                </button>
                <button type="button" role="menuitem" onClick={() => { folderInputRef.current?.click(); setBackgroundMenu(null); }} className={MENU_ITEM}>
                  <FolderUp size={16} className="text-text-secondary shrink-0" aria-hidden />
                  <span className="flex-1">Pujar carpeta</span>
                </button>
                <div role="separator" className="h-px bg-border my-4" />
              </>
            )}
            <button type="button" role="menuitem" onClick={() => { fetchNodes(); setBackgroundMenu(null); }} className={MENU_ITEM}>
              <RefreshCw size={16} className="text-text-secondary shrink-0" aria-hidden />
              <span className="flex-1">Actualitzar</span>
            </button>
            <button type="button" role="menuitem" onClick={() => { syncFiles(); setBackgroundMenu(null); }} className={MENU_ITEM}>
              <Check size={16} className="text-text-secondary shrink-0" aria-hidden />
              <span className="flex-1">Sincronitzar arxius</span>
            </button>
          </motion.div>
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

      {/* Mobile FAB (speed-dial) */}
      {canCreateHere && selectedIds.size === 0 && (
        <DriveFabMenu
          onUploadFiles={() => fileInputRef.current?.click()}
          onUploadFolder={() => folderInputRef.current?.click()}
          onCamera={() => cameraInputRef.current?.click()}
          onNewFolder={startNewFolder}
          onScan={() => setPdfTool({ mode: "escanejar" })}
          onNewDocument={createOfficeDocument}
        />
      )}

      {/* Context menu */}
      {contextMenu && (() => {
        const node = contextMenu.node;
        const ro = isReadOnly(node);
        const inShared = view === "compartits";
        return (
          <DriveContextMenu node={node} x={contextMenu.x} y={contextMenu.y}
            variant={contextMenu.variant}
            onClose={closeContextMenu}
            onSelect={contextMenu.variant === "sheet" ? () => handleNodeSelect(node.id) : undefined}
            onRestore={view === "paperera" ? () => restoreFromTrash(node) : undefined}
            onInfo={node.tipus === "FITXER" ? () => setPanelNode(node) : undefined}
            onShowInFolder={view === "recent" ? () => showInFolder(node) : undefined}
            onRename={ro ? undefined : () => startRename(node)}
            onDelete={ro ? undefined : () => deleteNode(node)}
            // A "Compartit amb mi" l'estrella i la compartició són del propietari
            onToggleStar={inShared ? undefined : () => toggleStar(node)}
            onShare={inShared ? undefined : () => setShareNode(node)}
            onReprocessIA={node.tipus === "FITXER" && !ro ? () => reprocessIA(node) : undefined}
            onMove={!ro && (canUpload || view === "estelat" || inShared) ? () => setMoveNodeIds([node.id]) : undefined}
            onColorChange={node.tipus === "CARPETA" && !ro ? handleColorChange : undefined}
            onDuplicate={node.tipus === "FITXER" && !ro ? () => handleDuplicate(node) : undefined}
            onPdfTool={node.tipus === "FITXER" && view !== "paperera" ? (mode) => setPdfTool({ mode, nodes: [node] }) : undefined}
          />
        );
      })()}

      {pdfTool && (
        <DrivePdfToolsDialog request={pdfTool} parentId={currentFolderId} esCompartit={isCompartit} onClose={() => setPdfTool(null)}
          onDone={({ count, nom, destiAlternatiu }) => { fetchNodes(); notifyQuotaChanged(); setSelectedIds(new Set()); toastSuccess(count > 1 ? `${count} PDF creats` : `Creat «${nom ?? "PDF"}»${destiAlternatiu ? " a Els meus arxius" : ""}`); }} />
      )}
      {shortcutsOpen && <DriveShortcutsHelp onClose={closeShortcuts} />}
    </div>
  );
}
