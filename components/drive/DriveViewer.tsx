"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { X, Download, Pencil, ChevronLeft, ChevronRight, BrainCircuit, ExternalLink } from "lucide-react";
import { DriveDocChat } from "./DriveDocChat";
import { DriveIcon } from "./DriveIcon";
import { FilePreview, type PreviewLoadedInfo } from "./preview/FilePreview";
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

export function DriveViewer({ node, onClose, onSaved: _onSaved, allNodes, sidebarWidth = 0, mobileInfoNode }: DriveViewerProps) {
  const router = useRouter();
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

  return (
    <div
      className="fixed inset-0 z-[200] flex items-stretch justify-center bg-black/60 sm:right-[var(--drive-viewer-offset)]"
      style={{ ["--drive-viewer-offset" as string]: `${sidebarWidth}px` }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Previsualització: ${currentNode.nom}`}
        className="relative flex flex-col bg-white w-full max-w-6xl sm:m-16 md:m-24 sm:rounded-2xl overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-8 px-12 sm:px-16 py-10 border-b border-gray-100 bg-white shrink-0">
          <div className="flex items-center gap-6 min-w-0">
            {fileNodes.length > 1 && (
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => prevNode && switchNode(prevNode)}
                  disabled={!prevNode}
                  className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
                  title={prevNode ? `${prevNode.nom} (←)` : undefined}
                  aria-label="Fitxer anterior"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => nextNode && switchNode(nextNode)}
                  disabled={!nextNode}
                  className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all disabled:opacity-30 disabled:hover:bg-transparent"
                  title={nextNode ? `${nextNode.nom} (→)` : undefined}
                  aria-label="Fitxer següent"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
            <DriveIcon tipus="FITXER" mimetype={currentNode.mimetype} nom={currentNode.nom} size={16} className="shrink-0 hidden sm:block" />
            <span className="text-[14px] sm:text-[15px] font-semibold text-gray-800 truncate" title={currentNode.nom}>{currentNode.nom}</span>
            <span className="hidden sm:inline text-[11px] text-gray-400 bg-gray-100 px-6 py-2 rounded-full shrink-0">
              {shortTypeLabel(currentNode.mimetype, currentNode.nom)}
              {size ? ` · ${formatBytes(size)}` : ""}
            </span>
            {showCounter && (
              <span className="text-[11px] text-gray-400 shrink-0 tabular-nums">
                {currentIndex + 1}/{fileNodes.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4 sm:gap-6 shrink-0">
            {chatAvailable && (
              <button
                type="button"
                onClick={() => setShowChat(true)}
                title="Xat IA"
                className="flex items-center gap-6 text-[12px] p-6 sm:px-12 sm:py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
              >
                <BrainCircuit size={14} /> <span className="hidden md:inline">Xat IA</span>
              </button>
            )}
            {isEditable && (
              <button
                type="button"
                onClick={handleEdit}
                title="Editar"
                className="flex items-center gap-6 text-[12px] p-6 sm:px-12 sm:py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
              >
                <Pencil size={14} /> <span className="hidden md:inline">Editar</span>
              </button>
            )}
            {(cat === "image" || cat === "pdf" || cat === "video" || cat === "audio") && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Obrir en pestanya nova"
                className="hidden sm:flex items-center p-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
              >
                <ExternalLink size={14} />
              </a>
            )}
            <a
              href={downloadUrl}
              title="Descarregar"
              className="flex items-center gap-6 text-[12px] p-6 sm:px-12 sm:py-6 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-400 transition-all"
            >
              <Download size={14} /> <span className="hidden md:inline">Descarregar</span>
            </a>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              title="Tancar (Esc)"
              aria-label="Tancar"
              className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content — on mobile constrain height to leave room for info panel below */}
        <div className={`min-h-0 overflow-hidden bg-gray-50 ${mobileInfoNode ? "h-[55vh] sm:h-auto sm:flex-1" : "flex-1"}`}>
          <FilePreview
            key={currentNode.id}
            nom={currentNode.nom}
            mimetype={currentNode.mimetype}
            size={size}
            previewUrl={previewUrl}
            downloadUrl={downloadUrl}
            thumbUrl={thumbUrl}
            onLoaded={onLoaded}
          />
        </div>

        {/* ── Mobile info panel — only visible on small screens (sm+: hidden, side panel takes over) ── */}
        {mobileInfoNode && (
          <MobileInfoPanel node={mobileInfoNode} viewerNodeId={currentNode.id} />
        )}
      </div>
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
    <div className="sm:hidden border-t border-gray-100 bg-white overflow-y-auto flex-shrink-0" style={{ maxHeight: "38vh" }}>
      <div className="px-16 py-12 space-y-10">
        <div className="flex items-center gap-8 flex-wrap">
          {node.mimetype && (
            <span className="text-[11px] bg-gray-100 text-gray-500 px-8 py-3 rounded-full">
              {shortTypeLabel(node.mimetype, node.nom)}
            </span>
          )}
          {node.mida && <span className="text-[11px] text-gray-400">{formatBytes(node.mida)}</span>}
          {node.estelat && <span className="text-[11px] text-yellow-500">★ Destacat</span>}
        </div>

        {node.resumIA && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Resum IA</p>
            <p className="text-[12px] text-gray-600 leading-relaxed">{node.resumIA}</p>
          </div>
        )}

        {node.paraulesClauIA && node.paraulesClauIA.length > 0 && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Paraules clau</p>
            <div className="flex flex-wrap gap-4">
              {node.paraulesClauIA.map((k) => (
                <span key={k} className="text-[10px] bg-gray-100 text-gray-500 px-6 py-2 rounded-full">{k}</span>
              ))}
            </div>
          </div>
        )}

        {node.tags && node.tags.length > 0 && (
          <div className="space-y-4">
            <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-gray-400">Etiquetes</p>
            <div className="flex flex-wrap gap-4">
              {node.tags.map((t) => (
                <span key={t} className="text-[10px] bg-blue-50 border border-blue-200 text-blue-600 px-6 py-2 rounded-full">{t}</span>
              ))}
            </div>
          </div>
        )}

        <a
          href={`/api/drive/download/${viewerNodeId}`}
          className="inline-flex items-center gap-6 text-[12px] px-14 py-8 bg-gray-900 text-white rounded-xl hover:bg-gray-700 transition-colors"
        >
          <Download size={13} /> Descarregar
        </a>
      </div>
    </div>
  );
}
