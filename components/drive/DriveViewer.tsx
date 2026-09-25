"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { X, Download, Pencil, ChevronLeft, ChevronRight, BrainCircuit, ExternalLink } from "lucide-react";
import { DriveDocChat } from "./DriveDocChat";
import { DriveIcon } from "./DriveIcon";
import { FilePreview, type PreviewLoadedInfo } from "./preview/FilePreview";
import { Kbd } from "./preview/ui";
import { getPreviewCategory, getEditorKind, shortTypeLabel, formatBytes, canGenerateThumbnail } from "@/lib/drive-file-types";

export interface ViewerNode {
  id: string;
  nom: string;
  mimetype?: string | null;
  mida?: string | number | null;
}

interface MobileInfoNode {
  id: string;
  nom: string;
  mimetype?: string | null;
  mida?: string | null;
  resumIA?: string | null;
  paraulesClauIA?: string[];
  tags?: string[];
  estelat?: boolean;
}

interface DriveViewerProps {
  node: ViewerNode;
  onClose: () => void;
  onSaved?: () => void;
  allNodes?: { id: string; nom: string; mimetype?: string | null; mida?: string | number | null }[];
  sidebarWidth?: number;
  /** When provided, renders a compact info section at the bottom of the viewer on mobile screens */
  mobileInfoNode?: MobileInfoNode;
}

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  // VIDEO/AUDIO: les fletxes fan seek al reproductor quan té el focus
  return ["INPUT", "TEXTAREA", "SELECT", "VIDEO", "AUDIO"].indexOf(el.tagName) >= 0 || el.isContentEditable;
}

export function DriveViewer({ node, onClose, allNodes, sidebarWidth = 0, mobileInfoNode }: DriveViewerProps) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [currentNode, setCurrentNode] = useState<ViewerNode>(node);
  const [loaded, setLoaded] = useState<PreviewLoadedInfo | null>(null);
  const [showChat, setShowChat] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Si el pare canvia el node (p.ex. obre un altre fitxer amb el visor obert), sincronitzar
  useEffect(() => { setCurrentNode(node); }, [node.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setLoaded(null); setShowChat(false); }, [currentNode.id]);

  const cat = getPreviewCategory(currentNode.mimetype, currentNode.nom);
  const isEditable = getEditorKind(currentNode.mimetype, currentNode.nom) !== null && loaded !== null && loaded.type !== "error" && loaded.type !== "binary";

  const fileNodes = allNodes ?? [];
  const currentIndex = fileNodes.findIndex((n) => n.id === currentNode.id);
  const prevNode = currentIndex > 0 ? fileNodes[currentIndex - 1] : null;
  const nextNode = currentIndex >= 0 && currentIndex < fileNodes.length - 1 ? fileNodes[currentIndex + 1] : null;
  const showCounter = fileNodes.length > 1 && currentIndex >= 0;

  const switchNode = useCallback((n: ViewerNode) => setCurrentNode(n), []);

  // Teclat: Esc tanca (primer el xat si és obert), ←/→ navega. No interferir mentre s'escriu.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        if (showChat) return; // el xat gestiona el seu propi Esc
        // Captura + stopImmediatePropagation: Esc tanca només el visor, no també el panell lateral
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose();
        return;
      }
      if (isTypingTarget(e.target) || showChat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft" && prevNode) { e.preventDefault(); switchNode(prevNode); }
      if (e.key === "ArrowRight" && nextNode) { e.preventDefault(); switchNode(nextNode); }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose, prevNode, nextNode, showChat, switchNode]);

  // Bloquejar el scroll del fons i gestionar el focus (accessibilitat del modal)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  // Precarregar la miniatura/imatge del següent i anterior per una navegació instantània
  useEffect(() => {
    const imgs: HTMLImageElement[] = [];
    for (const n of [nextNode, prevNode]) {
      if (!n) continue;
      if (getPreviewCategory(n.mimetype, n.nom) === "image") {
        const img = new Image();
        img.decoding = "async";
        img.src = `/api/drive/preview/${n.id}`;
        imgs.push(img);
      }
    }
    return () => { imgs.forEach((i) => { i.src = ""; }); };
  }, [nextNode, prevNode]);

  function handleEdit() {
    onClose();
    router.push(`/arxius/${currentNode.id}/editar`);
  }

  const previewUrl = `/api/drive/preview/${currentNode.id}`;
  const downloadUrl = `/api/drive/download/${currentNode.id}`;
  const thumbUrl = canGenerateThumbnail(currentNode.mimetype, currentNode.nom) ? `/api/drive/thumb/${currentNode.id}?w=640` : undefined;
  const size = currentNode.mida !== undefined && currentNode.mida !== null ? Number(currentNode.mida) : null;

  const chatAvailable =
    (cat === "pdf" || cat === "docx" || cat === "text" || cat === "code" || cat === "markdown" || cat === "csv") &&
    loaded !== null && loaded.type !== "binary" && loaded.type !== "error";

  const onLoaded = useCallback((info: PreviewLoadedInfo) => setLoaded(info), []);
  // Imatges i vídeo es mostren directament sobre el fons fosc; la resta, dins una "fulla" clara
  const isMediaStage = cat === "image" || cat === "video";

  const toolBtn =
    "inline-flex items-center justify-center gap-6 h-[40px] min-w-[40px] px-10 rounded-small text-[13px] font-medium text-white/75 " +
    "hover:text-white hover:bg-white/10 active:bg-white/15 transition-colors focus-visible:outline-white disabled:opacity-30 disabled:pointer-events-none";
  const navBtn =
    "absolute top-1/2 -translate-y-1/2 z-10 w-[44px] h-[44px] rounded-full flex items-center justify-center " +
    "bg-[#0b1220]/70 border border-white/10 text-white/80 backdrop-blur-md shadow-lg hover:bg-[#0b1220]/90 hover:text-white " +
    "transition-all focus-visible:outline-white";

  return (
    <div
      className="fixed inset-0 z-[200] flex items-stretch justify-center bg-[#070b12]/90 backdrop-blur-sm sm:right-[var(--drive-viewer-offset)]"
      style={{ ["--drive-viewer-offset" as string]: `${sidebarWidth}px` }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Previsualització: ${currentNode.nom}`}
        initial={reduce ? false : { opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col w-full text-white"
      >
        {/* Barra d'eines fosca */}
        <div className="flex items-center justify-between gap-8 px-8 sm:px-16 h-[56px] pt-[env(safe-area-inset-top)] box-content shrink-0 bg-gradient-to-b from-black/50 to-transparent">
          <div className="flex items-center gap-10 min-w-0 pl-4">
            <span className="hidden sm:flex w-[32px] h-[32px] rounded-small bg-white/10 items-center justify-center shrink-0">
              <DriveIcon tipus="FITXER" mimetype={currentNode.mimetype} nom={currentNode.nom} size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-white truncate leading-tight" title={currentNode.nom}>{currentNode.nom}</p>
              <p className="text-[11px] text-white/55 truncate leading-tight mt-2">
                {shortTypeLabel(currentNode.mimetype, currentNode.nom)}
                {size ? ` · ${formatBytes(size)}` : ""}
              </p>
            </div>
            {showCounter && (
              <span
                className="shrink-0 text-[11px] font-semibold tabular-nums text-white/80 bg-white/10 border border-white/10 px-8 py-2 rounded-pill"
                aria-label={`Fitxer ${currentIndex + 1} de ${fileNodes.length}`}
              >
                {currentIndex + 1} / {fileNodes.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {chatAvailable && (
              <button type="button" onClick={() => setShowChat(true)} title="Xat IA sobre el document" aria-label="Xat IA" className={toolBtn}>
                <BrainCircuit size={16} /> <span className="hidden md:inline">Xat IA</span>
              </button>
            )}
            {isEditable && (
              <button type="button" onClick={handleEdit} title="Editar" aria-label="Editar" className={toolBtn}>
                <Pencil size={16} /> <span className="hidden md:inline">Editar</span>
              </button>
            )}
            {(cat === "image" || cat === "pdf" || cat === "video" || cat === "audio") && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Obrir en pestanya nova"
                aria-label="Obrir en pestanya nova"
                className={`${toolBtn} hidden sm:inline-flex`}
              >
                <ExternalLink size={16} />
              </a>
            )}
            <a href={downloadUrl} title="Descarregar" aria-label="Descarregar" className={toolBtn}>
              <Download size={16} /> <span className="hidden md:inline">Descarregar</span>
            </a>
            <span className="w-px h-[20px] bg-white/15 mx-4" aria-hidden="true" />
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              title="Tancar (Esc)"
              aria-label="Tancar"
              className={toolBtn}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Contingut — en mòbil es deixa espai per al panell d'informació */}
        <div
          className={`relative min-h-0 px-0 sm:px-64 pb-0 sm:pb-8 ${mobileInfoNode ? "h-[55vh] sm:h-auto sm:flex-1" : "flex-1"}`}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <div className={`h-full w-full overflow-hidden sm:rounded-card ${isMediaStage ? "" : "bg-surface shadow-2xl"}`}>
            <FilePreview
              key={currentNode.id}
              nom={currentNode.nom}
              mimetype={currentNode.mimetype}
              size={size}
              previewUrl={previewUrl}
              downloadUrl={downloadUrl}
              thumbUrl={thumbUrl}
              onLoaded={onLoaded}
              tone={isMediaStage ? "dark" : "light"}
            />
          </div>

          {prevNode && (
            <button
              type="button"
              onClick={() => switchNode(prevNode)}
              className={`${navBtn} left-8 sm:left-12`}
              title={`${prevNode.nom} (←)`}
              aria-label={`Fitxer anterior: ${prevNode.nom}`}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          {nextNode && (
            <button
              type="button"
              onClick={() => switchNode(nextNode)}
              className={`${navBtn} right-8 sm:right-12`}
              title={`${nextNode.nom} (→)`}
              aria-label={`Fitxer següent: ${nextNode.nom}`}
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>

        {/* Dreceres de teclat (escriptori) */}
        <div className="hidden sm:flex items-center justify-center gap-16 h-[36px] shrink-0 text-[11px] text-white/45 select-none" aria-hidden="true">
          {fileNodes.length > 1 && (
            <span className="flex items-center gap-6"><Kbd dark>←</Kbd><Kbd dark>→</Kbd> Navegar</span>
          )}
          {cat === "image" && (
            <span className="flex items-center gap-6"><Kbd dark>+</Kbd><Kbd dark>−</Kbd><Kbd dark>0</Kbd> Zoom</span>
          )}
          <span className="flex items-center gap-6"><Kbd dark>Esc</Kbd> Tancar</span>
        </div>

        {/* ── Mobile info panel — only visible on small screens (sm+: hidden, side panel takes over) ── */}
        {mobileInfoNode && (
          <MobileInfoPanel node={mobileInfoNode} viewerNodeId={currentNode.id} />
        )}
      </motion.div>
      {showChat && (
        <DriveDocChat
          nodeId={currentNode.id}
          nodeName={currentNode.nom}
          hasText={loaded?.type === "text" || loaded?.type === "html" || cat === "pdf" || cat === "docx"}
          onClose={() => setShowChat(false)}
        />
      )}
    </div>
  );
}

// ─── Mobile Info Panel ────────────────────────────────────────────────────────

function MobileInfoPanel({ node, viewerNodeId }: { node: MobileInfoNode; viewerNodeId: string }) {
  // Les metadades són del node seleccionat al llistat; si s'ha navegat a un altre fitxer
  // dins el visor, no mostrar informació d'un fitxer diferent.
  if (node.id !== viewerNodeId) return null;

  return (
    <div className="sm:hidden bg-surface text-text-primary rounded-t-[16px] overflow-y-auto flex-shrink-0 shadow-2xl" style={{ maxHeight: "38vh" }}>
      <div className="px-16 pt-10 pb-[max(16px,env(safe-area-inset-bottom))] space-y-12">
        <div className="mx-auto w-[36px] h-[4px] rounded-full bg-border" aria-hidden="true" />
        <div className="flex items-center gap-8 flex-wrap">
          {node.mimetype && (
            <span className="text-[11px] font-semibold bg-background border border-border text-text-secondary px-8 py-2 rounded-pill">
              {shortTypeLabel(node.mimetype, node.nom)}
            </span>
          )}
          {node.mida && <span className="text-[12px] text-text-secondary">{formatBytes(node.mida)}</span>}
          {node.estelat && <span className="text-[12px] font-medium text-amber-700">★ Destacat</span>}
        </div>

        {node.resumIA && (
          <div className="space-y-4">
            <p className="text-section-label uppercase text-text-tertiary">Resum IA</p>
            <p className="text-[13px] text-text-primary leading-relaxed">{node.resumIA}</p>
          </div>
        )}

        {node.paraulesClauIA && node.paraulesClauIA.length > 0 && (
          <div className="space-y-6">
            <p className="text-section-label uppercase text-text-tertiary">Paraules clau</p>
            <div className="flex flex-wrap gap-4">
              {node.paraulesClauIA.map((k) => (
                <span key={k} className="text-[11px] bg-background border border-border text-text-secondary px-8 py-2 rounded-pill">{k}</span>
              ))}
            </div>
          </div>
        )}

        {node.tags && node.tags.length > 0 && (
          <div className="space-y-6">
            <p className="text-section-label uppercase text-text-tertiary">Etiquetes</p>
            <div className="flex flex-wrap gap-4">
              {node.tags.map((t) => (
                <span key={t} className="text-[11px] font-medium bg-brand-light text-brand px-8 py-2 rounded-pill">{t}</span>
              ))}
            </div>
          </div>
        )}

        <a
          href={`/api/drive/download/${viewerNodeId}`}
          className="flex items-center justify-center gap-6 w-full min-h-[44px] text-[14px] font-medium bg-brand text-white rounded-small hover:bg-brand-hover transition-colors"
        >
          <Download size={15} /> Descarregar
        </a>
      </div>
    </div>
  );
}
