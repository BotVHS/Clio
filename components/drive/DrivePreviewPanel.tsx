"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  X, Download, RefreshCw, Star, BrainCircuit, Tag, Eye, Folder, Play, ExternalLink, Loader2,
  History, MessageSquare, Activity, Info, RotateCcw, ArrowLeft, Send, Globe, Home, Plus,
  FileClock, StickyNote, ShieldCheck,
  Upload, FolderPlus, Pencil, FolderInput, Trash2, Copy, Share2, Unlink,
} from "lucide-react";
import { MentionInput, MentionText } from "./MentionInput";
import type { DriveNode } from "./DriveCard";
import { DriveIcon } from "./DriveIcon";
import { DocumentFrame, FilePreview } from "./preview/FilePreview";
import { DriveLinksSection } from "./DriveLinksSection";
import { DriveTasquesSection } from "./DriveTasquesSection";
import { DriveLecturaSection } from "./DriveLecturaSection";
import { DriveTerminisSection } from "./DriveTerminisSection";
import { DriveTramitSection } from "./DriveTramitSection";
import { DriveClassificacioSelector } from "./DriveClassificacioSelector";
import { DriveCompareButton } from "./DriveCompareView";
import { DriveCompromisosPanel } from "./DriveCompromisosPanel";
import { DriveAdaptacionsPanel } from "./DriveAdaptacionsPanel";
import { DriveFitxaCard } from "./DriveFitxaCard";
import { DriveRetencioSection } from "./DriveRetencioSection";
import { DriveMarcaAiguaToggle } from "./DriveMarcaAiguaToggle";
import { DriveComunicatSection } from "./DriveComunicatSection";
import { Avatar, EmptyState, btn, formatFullDate, formatRelativeTime, inputClass } from "./preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { SuggestedTagsChips, SuggestedFolderBanner } from "./DriveIaSuggeriments";
import { DriveDadesPersonalsBanner } from "./DriveDadesPersonalsBanner";
import { getPreviewCategory, isInlineMediaCategory, canGenerateThumbnail, formatBytes, shortTypeLabel } from "@/lib/drive-file-types";

interface Comment {
  id: string;
  text: string;
  resumIA?: string | null;
  createdAt: string;
  user: { id: string; name: string | null };
}

interface Version {
  id: string;
  versio: number;
  mida: string;
  creatPer: string;
  createdAt: string;
}

interface AccessLog {
  id: string;
  action: string;
  userEmail: string | null;
  ipAddress: string | null;
  createdAt: string;
  /** /activitat: autor de l'acció i detalls no sensibles */
  usuari?: { id: string; name: string | null } | null;
  details?: { count?: number } & Record<string, unknown>;
}

interface DrivePreviewPanelProps {
  node: DriveNode & {
    resumIA?: string | null;
    paraulesClauIA?: string[];
    processatIA?: string;
    tags?: string[];
    /** Opcional: si l'API l'inclou, es mostra com a propietari */
    owner?: { name: string | null; email?: string | null } | null;
  };
  onClose: () => void;
  onToggleStar?: () => void;
  onReprocessIA?: () => void;
  onTagsChange?: (tags: string[]) => void;
  onOpenViewer?: () => void;
  /** Suggeriment IA resolt (etiquetes/carpeta): canvis a aplicar al node; `movedTo` si s'ha mogut */
  onIaSuggestion?: (patch: Partial<DriveNode>, movedTo?: { id: string; nom: string }) => void;
  onIaError?: (msg: string) => void;
  /** Hide this panel on small screens (< sm) when the viewer modal is open — info is shown inside the viewer on mobile */
  hideOnMobileWhenViewerOpen?: boolean;
}

/** Previsualització de la versió d'un fitxer dins el panell */
type VersionPreview =
  | { id: string; versio: number; kind: "text"; content: string; truncated: boolean }
  | { id: string; versio: number; kind: "html"; content: string }
  | { id: string; versio: number; kind: "message"; content: string }
  /** Full de càlcul / presentació: `content` és la URL de previsualització de la versió */
  | { id: string; versio: number; kind: "office"; content: string };

type TabId = "info" | "versions" | "comentaris" | "accessos";

const formatSize = (bytes: string | null | undefined) => formatBytes(bytes);

/**
 * Miniatura del fitxer al capçal del panell. Usa /api/drive/thumb (JPEG petit i
 * cachejat) en lloc de carregar la imatge original o el PDF sencer en un iframe.
 */
function PanelThumbnail({ node, onOpen }: { node: { id: string; nom: string; mimetype?: string | null }; onOpen?: () => void }) {
  const cat = getPreviewCategory(node.mimetype, node.nom);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => { setState("loading"); }, [node.id]);

  const hasThumb = canGenerateThumbnail(node.mimetype, node.nom);
  if (!hasThumb && cat !== "video" && cat !== "image") return null;
  if (state === "error" && cat !== "video") return null;

  return (
    <div className="px-16 pt-4 pb-12 shrink-0">
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="group relative flex items-center justify-center w-full h-[168px] overflow-hidden rounded-small border border-border bg-background disabled:cursor-default"
        title={onOpen ? "Obrir vista prèvia" : undefined}
        aria-label={onOpen ? `Obrir vista prèvia de ${node.nom}` : undefined}
      >
        {cat === "video" ? (
          <>
            <video
              src={`/api/drive/preview/${node.id}#t=0.5`}
              preload="metadata"
              muted
              playsInline
              className="max-h-full max-w-full object-contain pointer-events-none"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="w-[44px] h-[44px] rounded-full bg-black/55 text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                <Play size={18} className="ml-2" />
              </span>
            </span>
          </>
        ) : (
          <>
            {state === "loading" && <Skeleton className="absolute inset-0 rounded-none" />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={node.id}
              src={hasThumb ? `/api/drive/thumb/${node.id}?w=640` : `/api/drive/preview/${node.id}`}
              alt=""
              loading="lazy"
              decoding="async"
              onLoad={() => setState("ok")}
              onError={() => setState("error")}
              className={`relative max-h-full max-w-full object-contain transition-all duration-300 group-hover:scale-[1.02] ${state === "ok" ? "opacity-100" : "opacity-0"} ${cat === "pdf" ? "shadow-card-md bg-white" : ""}`}
            />
          </>
        )}
        {onOpen && (
          <span className="absolute bottom-8 right-8 flex items-center gap-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity text-[11px] font-medium px-8 py-4 rounded-pill bg-text-primary/75 text-white backdrop-blur-sm">
            <Eye size={11} /> Obrir
          </span>
        )}
      </button>
    </div>
  );
}

// ─── Registre d'accessos ─────────────────────────────────────────────────────

const ACCESS_META: Record<string, { label: string; icon: ReactNode; cls: string }> = {
  DRIVE_DOWNLOAD: { label: "Descàrrega", icon: <Download size={12} />, cls: "bg-blue-50 text-blue-700" },
  DRIVE_PREVIEW: { label: "Previsualització", icon: <Eye size={12} />, cls: "bg-purple-50 text-purple-700" },
  DRIVE_VIEW: { label: "Obert", icon: <ExternalLink size={12} />, cls: "bg-background text-text-secondary" },
  DRIVE_NODE_VIEW: { label: "Obert", icon: <ExternalLink size={12} />, cls: "bg-background text-text-secondary" },
  // Activitat (GET /api/drive/nodes/[id]/activitat, a partir de l'AuditLog)
  DRIVE_FILE_DOWNLOAD: { label: "Descàrrega", icon: <Download size={12} />, cls: "bg-blue-50 text-blue-700" },
  DRIVE_SHARE_ACCESS: { label: "Obert per enllaç públic", icon: <Globe size={12} />, cls: "bg-purple-50 text-purple-700" },
  DRIVE_FILE_UPLOAD: { label: "Pujada", icon: <Upload size={12} />, cls: "bg-emerald-50 text-emerald-700" },
  DRIVE_FOLDER_CREATE: { label: "Carpeta creada", icon: <FolderPlus size={12} />, cls: "bg-emerald-50 text-emerald-700" },
  DRIVE_NODE_RENAME: { label: "Canvi de nom", icon: <Pencil size={12} />, cls: "bg-amber-50 text-amber-700" },
  DRIVE_NODE_UPDATE: { label: "Modificat", icon: <Pencil size={12} />, cls: "bg-amber-50 text-amber-700" },
  DRIVE_NODE_MOVE: { label: "Mogut", icon: <FolderInput size={12} />, cls: "bg-amber-50 text-amber-700" },
  DRIVE_NODE_DELETE: { label: "A la paperera", icon: <Trash2 size={12} />, cls: "bg-red-50 text-red-700" },
  DRIVE_NODE_RESTORE: { label: "Restaurat", icon: <RotateCcw size={12} />, cls: "bg-emerald-50 text-emerald-700" },
  DRIVE_NODE_DUPLICATE: { label: "Duplicat", icon: <Copy size={12} />, cls: "bg-background text-text-secondary" },
  DRIVE_VERSION_RESTORE: { label: "Versió restaurada", icon: <History size={12} />, cls: "bg-amber-50 text-amber-700" },
  DRIVE_COMMENT_CREATE: { label: "Nota afegida", icon: <MessageSquare size={12} />, cls: "bg-brand-light text-brand" },
  DRIVE_IA_PROCESS: { label: "Processat amb IA", icon: <BrainCircuit size={12} />, cls: "bg-purple-50 text-purple-700" },
  DRIVE_SHARE_CREATE: { label: "Compartit", icon: <Share2 size={12} />, cls: "bg-blue-50 text-blue-700" },
  DRIVE_SHARE_DELETE: { label: "Compartició retirada", icon: <Unlink size={12} />, cls: "bg-background text-text-secondary" },
};

/** Etiqueta d'una entrada d'activitat (amb el recompte de les pujades múltiples). */
function activityLabel(log: AccessLog, fallback: string): string {
  const n = Number(log.details?.count);
  if (log.action === "DRIVE_FILE_UPLOAD" && Number.isFinite(n) && n > 1) return `Pujada de ${n} fitxers`;
  return fallback;
}

// ─── Peces locals ────────────────────────────────────────────────────────────

function SectionLabel({ icon, children, trailing }: { icon?: ReactNode; children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="flex items-center gap-6 mb-8">
      {icon && <span className="text-text-tertiary">{icon}</span>}
      <p className="text-section-label uppercase text-text-tertiary">{children}</p>
      {trailing && <span className="ml-auto">{trailing}</span>}
    </div>
  );
}

function MetaRow({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-12 py-8 border-b border-border last:border-0">
      <dt className="text-[12px] text-text-secondary shrink-0">{label}</dt>
      <dd className="text-[12px] text-text-primary font-medium text-right min-w-0 truncate" title={title}>{children}</dd>
    </div>
  );
}

function ListSkeleton({ rows = 3, avatar = false }: { rows?: number; avatar?: boolean }) {
  return (
    <div className="space-y-16" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-start gap-10">
          <Skeleton className={`${avatar ? "rounded-full" : "rounded-small"} w-[28px] h-[28px] shrink-0`} />
          <div className="flex-1 space-y-6 pt-2">
            <Skeleton className="h-[11px] w-1/2" />
            <Skeleton className="h-[10px] w-5/6" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DrivePreviewPanel({ node, onClose, onToggleStar, onReprocessIA, onTagsChange, onOpenViewer, onIaSuggestion, onIaError, hideOnMobileWhenViewerOpen }: DrivePreviewPanelProps) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<TabId>("info");
  const [comments, setComments] = useState<Comment[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  /** Clau (node:pestanya:recàrrega) de l'última càrrega completada: evita un "buit" abans del primer fetch */
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [tabError, setTabError] = useState<string | null>(null);
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [previewingVersion, setPreviewingVersion] = useState<VersionPreview | null>(null);
  const [loadingVersion, setLoadingVersion] = useState<string | null>(null);
  const [restoringVersion, setRestoringVersion] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ info: null, versions: null, comentaris: null, accessos: null });
  /** Node actual: les respostes d'un node anterior s'ignoren */
  const nodeIdRef = useRef(node.id);
  nodeIdRef.current = node.id;

  // Close on Escape
  useEffect(() => {
    // El visor i el xat gestionen el seu Esc en fase de captura i l'aturen; aquí només
    // es tanca el panell si ningú altre l'ha consumit ni s'està escrivint en un camp.
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    setTab("info");
    setComments([]);
    setVersions([]);
    setAccessLogs([]);
    setPreviewingVersion(null);
    setNewComment("");
    setCommentError(null);
  }, [node.id]);

  useEffect(() => {
    // Només acceptar arrays: una resposta d'error ({ error }) trencava el .map() del render.
    // AbortController: una resposta endarrerida d'un altre fitxer/pestanya no ha d'omplir aquest.
    if (tab === "info") return;
    const ctrl = new AbortController();
    const url =
      tab === "comentaris" ? `/api/drive/nodes/${node.id}/comments`
      : tab === "versions" ? `/api/drive/nodes/${node.id}/versions`
      : `/api/drive/nodes/${node.id}/activitat`;
    const key = `${node.id}:${tab}:${reloadKey}`;
    setTabError(null);
    fetch(url, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? "No tens permís per veure aquesta informació" : "No s'ha pogut carregar");
        const d = await r.json();
        // /activitat retorna { items }: la resta, arrays
        const arr = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
        if (tab === "comentaris") setComments(arr);
        else if (tab === "versions") setVersions(arr);
        else setAccessLogs(arr);
      })
      .catch((err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setTabError(err instanceof Error ? err.message : "Error de connexió");
      })
      .finally(() => { if (!ctrl.signal.aborted) setLoadedKey(key); });
    return () => ctrl.abort();
  }, [tab, node.id, reloadKey]);

  async function sendComment() {
    const text = newComment.trim();
    if (!text || sendingComment) return;
    const forNode = node.id;
    setSendingComment(true);
    setCommentError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${forNode}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (nodeIdRef.current !== forNode) return;
      if (res.ok) {
        const c = await res.json();
        setComments((prev) => [c, ...prev]);
        setNewComment("");
      } else {
        setCommentError("No s'ha pogut afegir la nota");
      }
    } catch {
      if (nodeIdRef.current === forNode) setCommentError("Error de connexió");
    } finally {
      setSendingComment(false);
    }
  }

  async function previewVersion(v: Version) {
    const url = `/api/drive/versions/${v.id}/preview`;
    const cat = getPreviewCategory(node.mimetype, node.nom);
    // Imatges, PDF, vídeo i àudio: el navegador els mostra directament (inline amb Range)
    if (isInlineMediaCategory(cat)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    const forNode = node.id;
    setLoadingVersion(v.id);
    try {
      const res = await fetch(url);
      if (nodeIdRef.current !== forNode) return;
      if (!res.ok) {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "message", content: `No s'ha pogut carregar la versió (error ${res.status}).` });
        return;
      }
      const data = await res.json();
      if (nodeIdRef.current !== forNode) return;
      if (data.type === "text") {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "text", content: data.content, truncated: !!data.truncated });
      } else if (data.type === "html") {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "html", content: data.content });
      } else if (data.type === "workbook" || data.type === "presentation") {
        // Fulls de càlcul i presentacions: es mostren amb FilePreview (mateixa URL de la versió)
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "office", content: url });
      } else {
        setPreviewingVersion({
          id: v.id, versio: v.versio, kind: "message",
          content: data.reason ?? "Aquesta versió no es pot previsualitzar al panell. Descarrega-la per obrir-la.",
        });
      }
    } catch {
      if (nodeIdRef.current === forNode) {
        setPreviewingVersion({ id: v.id, versio: v.versio, kind: "message", content: "Error de xarxa carregant la versió." });
      }
    } finally {
      setLoadingVersion(null);
    }
  }

  async function restoreVersion(v: Version) {
    if (!confirm(`Restaurar a la versió ${v.versio}? La versió actual es guardarà com a còpia.`)) return;
    const forNode = node.id;
    setRestoringVersion(v.id);
    try {
      const res = await fetch(`/api/drive/versions/${v.id}/restore`, { method: "POST" });
      if (res.ok) {
        // Reload versions
        const res2 = await fetch(`/api/drive/nodes/${forNode}/versions`);
        if (res2.ok && nodeIdRef.current === forNode) {
          const d = await res2.json();
          setVersions(Array.isArray(d) ? d : []);
        }
      } else if (nodeIdRef.current === forNode) {
        setTabError("No s'ha pogut restaurar la versió");
      }
    } catch {
      if (nodeIdRef.current === forNode) setTabError("Error de connexió");
    } finally {
      setRestoringVersion(null);
    }
  }

  function onTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const n = TABS.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (idx + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    const id = TABS[next].id;
    setTab(id);
    tabRefs.current[id]?.focus();
  }

  const isProcessing = node.processatIA === "PROCESSANT";
  const isFile = node.tipus === "FITXER";
  const tags = node.tags ?? [];
  const suggestedTags = (node.paraulesClauIA ?? []).filter((k) => !tags.includes(k)).slice(0, 6);
  // Suggeriments IA desats al servidor (lib/drive-suggeriments): substitueixen les paraules clau
  const hasTagsSuggerits = !!node.tagsSuggerits && !!onIaSuggestion;
  const tagsSuggerits = (node.tagsSuggerits ?? []).filter((k) => !tags.includes(k));
  const ownerLabel = node.owner?.name || node.owner?.email || (node.esCompartit ? "Espai Comú" : "Els meus arxius");
  const inlineCat = isInlineMediaCategory(getPreviewCategory(node.mimetype, node.nom));

  const TABS: { id: TabId; label: string; icon: ReactNode; count?: number }[] = [
    { id: "info", label: "Detalls", icon: <Info size={13} /> },
    { id: "versions", label: "Versions", icon: <History size={13} />, count: versions.length || undefined },
    { id: "comentaris", label: "Notes", icon: <MessageSquare size={13} />, count: comments.length || undefined },
    { id: "accessos", label: "Activitat", icon: <Activity size={13} /> },
  ];

  const tabLoading = tab !== "info" && loadedKey !== `${node.id}:${tab}:${reloadKey}`;

  const retry = (
    <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={btn.secondary}>
      <RefreshCw size={13} /> Tornar-ho a provar
    </button>
  );

  return (
    <motion.aside
      role="complementary"
      aria-label={`Detalls de ${node.nom}`}
      initial={reduce ? false : { x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      // Sense fons invisible a pantalla completa: tapava el visor (z-200), el panell de pujades i la barra de selecció.
      // En mòbil ocupa tota la pantalla; a partir de sm és una columna de 300px a la dreta.
      className={`fixed inset-0 sm:inset-auto sm:right-0 sm:top-[56px] lg:top-0 sm:bottom-0 z-[300] flex-col w-full sm:w-[300px] sm:border-l border-border bg-surface shadow-2xl ${hideOnMobileWhenViewerOpen ? "hidden sm:flex" : "flex"}`}
    >
      {/* Header */}
      <div className="px-16 pt-[max(14px,env(safe-area-inset-top))] sm:pt-14 pb-12 shrink-0">
        <div className="flex items-start gap-10">
          <span className="w-[40px] h-[40px] rounded-small bg-background border border-border flex items-center justify-center shrink-0">
            <DriveIcon tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} size={20} />
          </span>
          <div className="flex-1 min-w-0 pt-1">
            <h2 className="text-[14px] font-semibold text-text-primary leading-snug line-clamp-2 break-words" title={node.nom}>{node.nom}</h2>
            <p className="text-[11px] text-text-secondary mt-2 truncate">
              {isFile && <span className="font-medium">{shortTypeLabel(node.mimetype, node.nom)}</span>}
              {isFile && node.mida && <span> · {formatSize(node.mida)}</span>}
              {node.updatedAt && <span title={formatFullDate(node.updatedAt)}> · {formatRelativeTime(node.updatedAt)}</span>}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tancar panell" title="Tancar (Esc)" className={`${btn.icon} -mr-6 -mt-4`}>
            <X size={17} />
          </button>
        </div>

        {/* Accions ràpides */}
        <div className="flex items-center gap-6 mt-12">
          {onOpenViewer && isFile && (
            <button type="button" onClick={onOpenViewer} className={`${btn.primary} flex-1 !min-h-[36px] !text-[12px]`}>
              <Eye size={14} /> Vista prèvia
            </button>
          )}
          <a
            href={`/api/drive/download/${node.id}`}
            className={`${btn.secondary} !min-h-[36px] !px-10 ${onOpenViewer && isFile ? "" : "flex-1"}`}
            title="Descarregar"
            aria-label="Descarregar"
          >
            <Download size={14} />
            {!(onOpenViewer && isFile) && <span className="text-[12px]">Descarregar</span>}
          </a>
          {onToggleStar && (
            <button
              type="button"
              onClick={onToggleStar}
              aria-pressed={!!node.estelat}
              className={`${btn.secondary} !min-h-[36px] !px-10`}
              title={node.estelat ? "Treure de destacats" : "Destacar"}
              aria-label={node.estelat ? "Treure de destacats" : "Destacar"}
            >
              <Star size={14} className={node.estelat ? "text-yellow-500 fill-yellow-400" : ""} />
            </button>
          )}
        </div>
      </div>

      {/* Miniatura (imatge / PDF / vídeo) — clic per obrir el visor */}
      {isFile && <PanelThumbnail node={node} onOpen={onOpenViewer} />}

      {/* Tabs */}
      <div role="tablist" aria-label="Seccions" className="flex px-8 border-b border-border shrink-0 overflow-x-auto hide-scrollbar">
        {TABS.map(({ id, label, icon, count }, idx) => {
          const active = tab === id;
          return (
            <button
              key={id}
              ref={(el) => { tabRefs.current[id] = el; }}
              type="button"
              role="tab"
              id={`panel-tab-${id}`}
              aria-selected={active}
              aria-controls={`panel-tabpanel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`relative flex-1 flex items-center justify-center gap-4 min-h-[40px] px-6 text-[12px] font-medium whitespace-nowrap transition-colors ${
                active ? "text-brand" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {icon}
              {label}
              {count !== undefined && (
                <span className={`text-[10px] tabular-nums px-5 rounded-pill ${active ? "bg-brand-light text-brand" : "bg-background text-text-tertiary"}`}>{count}</span>
              )}
              {active && (
                <motion.span
                  layoutId={reduce ? undefined : "drive-panel-tab-indicator"}
                  className="absolute left-6 right-6 -bottom-px h-[2px] rounded-full bg-brand"
                />
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`panel-tabpanel-${tab}`}
        aria-labelledby={`panel-tab-${tab}`}
        aria-busy={tabLoading}
        className="flex-1 overflow-y-auto overscroll-contain px-16 py-14 pb-[max(14px,env(safe-area-inset-bottom))]"
      >
        {/* ── Info ── */}
        {tab === "info" && (
          <div className="space-y-20">
            {isFile && <DriveFitxaCard nodeId={node.id} estat={node.processatIA} />}
            <DriveDadesPersonalsBanner nodeId={node.id} nodeType={node.tipus} nom={node.nom} mimetype={node.mimetype} processatIA={node.processatIA} />
            {node.carpetaSuggeridaId && onIaSuggestion && (
              <SuggestedFolderBanner
                nodeId={node.id}
                carpetaSuggeridaId={node.carpetaSuggeridaId}
                onMoved={(carpeta) => onIaSuggestion({ carpetaSuggeridaId: null }, carpeta)}
                onDismissed={() => onIaSuggestion({ carpetaSuggeridaId: null })}
                onError={onIaError}
              />
            )}
            <dl>
              {isFile && <MetaRow label="Tipus" title={node.mimetype ?? undefined}>{shortTypeLabel(node.mimetype, node.nom)}</MetaRow>}
              {isFile && node.mida && <MetaRow label="Mida">{formatSize(node.mida)}</MetaRow>}
              {node.updatedAt && <MetaRow label="Modificat" title={formatFullDate(node.updatedAt)}>{formatRelativeTime(node.updatedAt)}</MetaRow>}
              {node.createdAt && <MetaRow label="Creat" title={formatFullDate(node.createdAt)}>{formatRelativeTime(node.createdAt)}</MetaRow>}
              <MetaRow label={node.owner ? "Propietari" : "Ubicació"}>
                <span className="inline-flex items-center gap-4">
                  {node.owner ? <Avatar name={ownerLabel} size={16} /> : node.esCompartit ? <Globe size={12} className="text-brand" /> : <Home size={12} className="text-text-tertiary" />}
                  {ownerLabel}
                </span>
              </MetaRow>
            </dl>

            {(node.resumIA || isProcessing) && (
              <div>
                <SectionLabel
                  icon={<BrainCircuit size={12} />}
                  trailing={isProcessing ? (
                    <span className="inline-flex items-center gap-4 text-[10px] font-medium text-blue-700 bg-blue-50 px-6 py-[1px] rounded-pill">
                      <span className="w-[6px] h-[6px] rounded-full bg-blue-500 animate-pulse" /> Processant
                    </span>
                  ) : undefined}
                >
                  Resum IA
                </SectionLabel>
                {node.resumIA ? (
                  <p className="text-[12px] text-text-primary leading-relaxed bg-brand-light/50 border border-brand/10 rounded-small px-12 py-10">{node.resumIA}</p>
                ) : (
                  <div className="space-y-6" aria-hidden="true">
                    <Skeleton className="h-[10px] w-full" />
                    <Skeleton className="h-[10px] w-5/6" />
                    <Skeleton className="h-[10px] w-2/3" />
                  </div>
                )}
              </div>
            )}

            {(node.paraulesClauIA?.length ?? 0) > 0 && (
              <div>
                <SectionLabel icon={<Tag size={12} />}>Paraules clau</SectionLabel>
                <div className="flex flex-wrap gap-4">
                  {node.paraulesClauIA!.map((k) => (
                    <span key={k} className="text-[11px] bg-background border border-border px-8 py-2 rounded-pill text-text-secondary">{k}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Classificació IA — suggeriment de carpeta */}
            {node.processatIA === "PROCESSAT" && node.resumIA && isFile && !node.carpetaSuggeridaId && (
              <FolderSuggestion nodeId={node.id} />
            )}

            {/* Tags section */}
            <div>
              <SectionLabel icon={<Tag size={12} />}>Etiquetes</SectionLabel>
              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-4 mb-8">
                  {tags.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-2 text-[11px] font-medium bg-brand-light text-brand pl-8 pr-2 py-2 rounded-pill">
                      {tag}
                      {onTagsChange && (
                        <button
                          type="button"
                          onClick={() => onTagsChange(tags.filter((t) => t !== tag))}
                          aria-label={`Treure l'etiqueta ${tag}`}
                          className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full hover:bg-brand/15 transition-colors"
                        >
                          <X size={10} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-text-tertiary mb-8">Sense etiquetes</p>
              )}

              {hasTagsSuggerits && (
                <SuggestedTagsChips
                  nodeId={node.id}
                  suggerits={tagsSuggerits}
                  onChange={(next) => onIaSuggestion!(next)}
                  onError={onIaError}
                />
              )}

              {/* IA suggested tags (paraulesClauIA not yet in tags) — si no hi ha suggeriments desats */}
              {!hasTagsSuggerits && suggestedTags.length > 0 && onTagsChange && (
                <div className="mb-8">
                  <p className="text-[11px] text-text-secondary mb-4">Suggerides per IA</p>
                  <div className="flex flex-wrap gap-4">
                    {suggestedTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onTagsChange([...tags, tag])}
                        className="inline-flex items-center gap-2 text-[11px] border border-dashed border-brand/40 text-brand px-8 py-2 rounded-pill hover:bg-brand-light transition-colors"
                      >
                        <Plus size={10} /> {tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {onTagsChange && (
                <TagInput
                  onAdd={(tag) => {
                    if (tag && !tags.includes(tag)) onTagsChange([...tags, tag]);
                  }}
                />
              )}
            </div>

            {/* Vincles amb registres de Clio */}
            {isFile && <DriveLinksSection nodeId={node.id} />}
            {isFile && <DriveLecturaSection nodeId={node.id} />}
            {isFile && <DriveTasquesSection nodeId={node.id} />}
            {isFile && <DriveTerminisSection nodeId={node.id} />}
            {isFile && <DriveTramitSection nodeId={node.id} />}
            <DriveClassificacioSelector nodeId={node.id} />
            {isFile && <DriveCompromisosPanel nodeId={node.id} nodeNom={node.nom} />}
            {isFile && <DriveAdaptacionsPanel nodeId={node.id} />}
            <DriveRetencioSection nodeId={node.id} isFolder={!isFile} />

            <DriveMarcaAiguaToggle nodeId={node.id} />
            {isFile && <DriveComunicatSection nodeId={node.id} />}

            {onReprocessIA && isFile && (
              <div className="pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={onReprocessIA}
                  disabled={isProcessing}
                  className={`${btn.ghost} w-full !justify-start !px-8 !text-[12px]`}
                >
                  <RefreshCw size={14} className={isProcessing ? "animate-spin" : ""} />
                  {isProcessing ? "Processant amb IA…" : "Reprocessar amb IA"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Versions ── */}
        {tab === "versions" && (
          previewingVersion ? (
            <div className="space-y-10">
              <div className="flex items-center justify-between gap-8">
                <button type="button" onClick={() => setPreviewingVersion(null)} className={`${btn.ghost} !px-6 !min-h-[32px] !text-[12px] -ml-6`}>
                  <ArrowLeft size={14} /> Totes les versions
                </button>
                <span className="text-[11px] font-semibold text-brand bg-brand-light px-8 py-2 rounded-pill">v{previewingVersion.versio}</span>
              </div>
              {previewingVersion.kind === "text" ? (
                <>
                  <pre className="text-[11px] font-mono bg-background border border-border rounded-small p-10 overflow-auto max-h-[360px] whitespace-pre-wrap break-words text-text-secondary">
                    {previewingVersion.content}
                  </pre>
                  {previewingVersion.truncated && (
                    <p className="text-[11px] text-amber-800">Previsualització parcial (fitxer gran). Descarrega la versió per veure-la sencera.</p>
                  )}
                </>
              ) : previewingVersion.kind === "html" ? (
                <div className="border border-border rounded-small overflow-hidden h-[380px]">
                  <DocumentFrame html={previewingVersion.content} title={`Versió ${previewingVersion.versio}`} />
                </div>
              ) : previewingVersion.kind === "office" ? (
                <div className="border border-border rounded-small overflow-hidden h-[380px]">
                  <FilePreview nom={node.nom} mimetype={node.mimetype} previewUrl={previewingVersion.content} />
                </div>
              ) : (
                <p className="text-[12px] text-text-secondary bg-background border border-border rounded-small px-12 py-10">{previewingVersion.content}</p>
              )}
              <a href={`/api/drive/versions/${previewingVersion.id}/download`} className={`${btn.secondary} w-full`}>
                <Download size={14} /> Descarregar v{previewingVersion.versio}
              </a>
            </div>
          ) : tabLoading ? (
            <ListSkeleton rows={4} />
          ) : tabError ? (
            <EmptyState compact tone="error" icon={<History size={20} />} title={tabError} action={retry} />
          ) : (
            <ol className="relative" aria-label="Historial de versions">
              <span className="absolute left-[13px] top-[14px] bottom-[14px] w-px bg-border" aria-hidden="true" />
              {/* Versió actual */}
              <li className="relative flex items-start gap-12 pb-16">
                <span className="relative z-[1] w-[28px] h-[28px] rounded-full bg-brand text-white flex items-center justify-center shrink-0 ring-4 ring-surface">
                  <FileClock size={13} />
                </span>
                <div className="flex-1 min-w-0 pt-2">
                  <p className="text-[12px] font-semibold text-text-primary">Versió actual</p>
                  <p className="text-[11px] text-text-secondary mt-2" title={formatFullDate(node.updatedAt)}>
                    {formatRelativeTime(node.updatedAt) || "—"}{node.mida ? ` · ${formatSize(node.mida)}` : ""}
                  </p>
                </div>
              </li>
              {versions.length === 0 ? (
                <li className="relative flex items-start gap-12">
                  <span className="relative z-[1] w-[28px] h-[28px] rounded-full bg-background border border-dashed border-border shrink-0 ring-4 ring-surface" />
                  <p className="flex-1 text-[12px] text-text-secondary pt-6 leading-snug">
                    Encara no hi ha versions anteriors. Es creen automàticament quan edites o substitueixes el fitxer.
                  </p>
                </li>
              ) : (
                versions.map((v) => (
                  <li key={v.id} className="relative flex items-start gap-12 pb-14 last:pb-0 group">
                    <span className="relative z-[1] w-[28px] h-[28px] rounded-full bg-surface border border-border text-[10px] font-semibold text-text-secondary flex items-center justify-center shrink-0 ring-4 ring-surface tabular-nums">
                      v{v.versio}
                    </span>
                    <div className="flex-1 min-w-0 pt-2">
                      <div className="flex items-baseline justify-between gap-8">
                        <p className="text-[12px] font-medium text-text-primary" title={formatFullDate(v.createdAt)}>{formatRelativeTime(v.createdAt)}</p>
                        <span className="text-[11px] text-text-tertiary tabular-nums shrink-0">{formatSize(v.mida)}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-4 -ml-6">
                        <button
                          type="button"
                          onClick={() => previewVersion(v)}
                          disabled={loadingVersion === v.id}
                          className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-[6px] text-[11px] font-medium text-brand hover:bg-brand-light transition-colors disabled:opacity-50"
                        >
                          {loadingVersion === v.id ? <Loader2 size={12} className="animate-spin" /> : inlineCat ? <ExternalLink size={12} /> : <Eye size={12} />}
                          Veure
                        </button>
                        <a
                          href={`/api/drive/versions/${v.id}/download`}
                          className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-[6px] text-[11px] font-medium text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
                          aria-label={`Descarregar versió ${v.versio}`}
                        >
                          <Download size={12} /> Descarregar
                        </a>
                        {!/^(image|video|audio)\//.test(node.mimetype ?? "") && <DriveCompareButton a={`version:${v.id}`} b={`node:${node.id}`} label="Compara amb l'actual" className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-[6px] text-[11px] font-medium text-text-secondary hover:text-brand hover:bg-brand-light transition-colors" />}
                        <button
                          type="button"
                          onClick={() => restoreVersion(v)}
                          disabled={restoringVersion !== null}
                          className="inline-flex items-center gap-4 min-h-[32px] px-6 rounded-[6px] text-[11px] font-medium text-amber-800 hover:bg-amber-50 transition-colors disabled:opacity-50"
                        >
                          {restoringVersion === v.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
                          {restoringVersion === v.id ? "Restaurant…" : "Restaurar"}
                        </button>
                      </div>
                    </div>
                  </li>
                ))
              )}
            </ol>
          )
        )}

        {/* ── Comentaris / Notes ── */}
        {tab === "comentaris" && (
          <div className="space-y-16">
            <form
              onSubmit={(e) => { e.preventDefault(); sendComment(); }}
              className="rounded-small border border-border bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 transition-all"
            >
              <label htmlFor="drive-panel-note" className="sr-only">Nova nota</label>
              <MentionInput
                id="drive-panel-note"
                value={newComment}
                onChange={setNewComment}
                onSubmit={sendComment}
                placeholder="Escriu una nota per a l'equip… (@ per mencionar)"
                rows={3}
                className="block w-full px-12 pt-10 pb-4 bg-transparent text-[13px] text-text-primary placeholder:text-text-tertiary resize-none outline-none"
              />
              <div className="flex items-center justify-between gap-8 px-8 pb-8">
                <span className="text-[10px] text-text-tertiary pl-4 hidden sm:inline">Ctrl+Enter per enviar</span>
                <button type="submit" disabled={!newComment.trim() || sendingComment} className={`${btn.primary} !min-h-[32px] !px-10 !text-[12px] ml-auto`}>
                  {sendingComment ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  Afegir
                </button>
              </div>
            </form>
            {commentError && <p role="alert" className="text-[12px] text-red-700">{commentError}</p>}

            {tabLoading ? (
              <ListSkeleton rows={3} avatar />
            ) : tabError ? (
              <EmptyState compact tone="error" icon={<MessageSquare size={20} />} title={tabError} action={retry} />
            ) : comments.length === 0 ? (
              <EmptyState compact icon={<StickyNote size={20} />} title="Encara no hi ha notes" description="Deixa context o instruccions per a qui obri aquest fitxer." />
            ) : (
              <ul className="space-y-14">
                {comments.map((c) => (
                  <li key={c.id} className="flex items-start gap-10">
                    <Avatar name={c.user?.name} size={28} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-6">
                        <span className="text-[12px] font-semibold text-text-primary truncate">{c.user?.name ?? "Usuari"}</span>
                        <time dateTime={c.createdAt} title={formatFullDate(c.createdAt)} className="text-[11px] text-text-tertiary shrink-0">
                          {formatRelativeTime(c.createdAt)}
                        </time>
                      </div>
                      <p className="text-[12px] text-text-primary leading-relaxed mt-2 whitespace-pre-wrap break-words bg-background rounded-small rounded-tl-[2px] px-10 py-8"><MentionText text={c.text} /></p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* ── Accessos ── */}
        {tab === "accessos" && (
          tabLoading ? (
            <ListSkeleton rows={5} />
          ) : tabError ? (
            <EmptyState compact tone="error" icon={<Activity size={20} />} title={tabError} action={retry} />
          ) : accessLogs.length === 0 ? (
            <EmptyState compact icon={<ShieldCheck size={20} />} title="Sense activitat registrada" description="Aquí apareixeran els canvis, les notes i els accessos." />
          ) : (
            <ul className="space-y-2 -mx-4">
              {accessLogs.map((log) => {
                const meta = ACCESS_META[log.action] ?? { label: log.action, icon: <Activity size={12} />, cls: "bg-background text-text-secondary" };
                return (
                  <li key={log.id} className="flex items-start gap-10 px-4 py-8 rounded-small hover:bg-background transition-colors">
                    <span className={`w-[28px] h-[28px] rounded-full flex items-center justify-center shrink-0 ${meta.cls}`}>{meta.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-8">
                        <p className="text-[12px] font-medium text-text-primary">{activityLabel(log, meta.label)}</p>
                        <time dateTime={log.createdAt} title={formatFullDate(log.createdAt)} className="text-[11px] text-text-tertiary shrink-0">
                          {formatRelativeTime(log.createdAt)}
                        </time>
                      </div>
                      <p className="text-[11px] text-text-secondary truncate mt-2">
                        {log.usuari?.name ?? log.userEmail ?? "Anònim"}
                        {log.ipAddress && <span className="text-text-tertiary font-mono"> · {log.ipAddress}</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </div>
    </motion.aside>
  );
}

function FolderSuggestion({ nodeId }: { nodeId: string }) {
  const [suggestion, setSuggestion] = useState<{ id: string; nom: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => { setSuggestion(null); setChecked(false); setLoading(false); }, [nodeId]);

  async function check() {
    setLoading(true);
    try {
      const res = await fetch("/api/drive/suggest-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeId }),
      });
      if (res.ok) {
        const data = await res.json();
        setSuggestion(data.suggestion ?? null);
      }
    } catch {
      // Silenciar errors de xarxa
    } finally {
      setLoading(false);
      setChecked(true);
    }
  }

  // Un cop comprovat i sense suggeriment, no mostrar res
  if (checked && !suggestion) return null;

  return (
    <div>
      <SectionLabel icon={<Folder size={12} />}>Classificació IA</SectionLabel>
      {!checked ? (
        <button type="button" onClick={check} disabled={loading} className={`${btn.secondary} w-full !min-h-[36px] !text-[12px]`}>
          {loading ? <Loader2 size={13} className="animate-spin" /> : <BrainCircuit size={13} />}
          {loading ? "Analitzant…" : "Suggerir carpeta"}
        </button>
      ) : suggestion ? (
        <div className="flex items-center gap-8 px-12 py-10 bg-brand-light/60 border border-brand/15 rounded-small">
          <Folder size={14} className="text-brand shrink-0" />
          <span className="text-[12px] text-text-primary flex-1 min-w-0">
            Carpeta suggerida: <strong className="font-semibold text-brand">{suggestion.nom}</strong>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function TagInput({ onAdd }: { onAdd: (tag: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(value.trim()); setValue(""); } }}
      className="flex gap-6"
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Afegeix una etiqueta…"
        aria-label="Nova etiqueta"
        className={`${inputClass} !min-h-[36px] !text-[12px]`}
      />
      <button type="submit" disabled={!value.trim()} aria-label="Afegir etiqueta" className={`${btn.secondary} !min-h-[36px] !px-10 shrink-0`}>
        <Plus size={14} />
      </button>
    </form>
  );
}
