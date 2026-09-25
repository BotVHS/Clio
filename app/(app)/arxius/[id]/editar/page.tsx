"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FileX, Download, Check } from "lucide-react";
import { DriveEditorExcel } from "@/components/drive/DriveEditorExcel";
import { DriveEditorWord } from "@/components/drive/DriveEditorWord";
import { DriveEditorText } from "@/components/drive/DriveEditorText";
import { DriveEditorCsv } from "@/components/drive/DriveEditorCsv";
import { DriveIcon } from "@/components/drive/DriveIcon";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { getEditorKind, shortTypeLabel } from "@/lib/drive-file-types";

interface NodeMeta {
  id: string;
  nom: string;
  mimetype?: string | null;
}

type ContentData =
  | { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }
  | { type: "html"; content: string }
  | { type: "text"; content: string; encoding?: string; bom?: boolean }
  | { type: "binary" | "error"; message?: string };

/**
 * Tipus d'editor segons el fitxer (mateixa detecció que el visor: lib/drive-file-types).
 * Nota: el .doc binari antic i els ODT/ODS NO són editables (desar-los els corrompria).
 */
function getEditorType(mime: string | null | undefined, nom: string): "xlsx" | "docx" | "csv" | "text" | null {
  return getEditorKind(mime, nom);
}

/** Per sobre d'aquesta mida, els CSV s'editen com a text pla en lloc de la graella */
const CSV_GRID_MAX_CHARS = 512 * 1024;

const EDITOR_LABEL: Record<"xlsx" | "docx" | "csv" | "text", string> = {
  xlsx: "Full de càlcul",
  docx: "Document",
  csv: "CSV",
  text: "Text",
};

function EditorSkeleton() {
  return (
    <div className="flex flex-col h-full" aria-busy="true" aria-label="Carregant fitxer">
      <div className="flex items-center gap-8 px-16 py-8 border-b border-border bg-surface">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="w-[30px] h-[30px]" />)}
        <div className="flex-1" />
        <Skeleton className="w-[84px] h-[34px]" />
      </div>
      <div className="flex-1 bg-background p-16 sm:p-24">
        <div className="max-w-[850px] mx-auto bg-surface border border-border rounded-small shadow-card p-24 sm:p-48 space-y-14">
          <Skeleton className="h-[22px] w-1/2" />
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className={`h-[12px] ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function EditarPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [node, setNode] = useState<NodeMeta | null>(null);
  const [content, setContent] = useState<ContentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      try {
        const metaRes = await fetch(`/api/drive/nodes/${id}`, { signal });
        if (!metaRes.ok) { setContent({ type: "error", message: metaRes.status === 403 ? "No tens permís per obrir aquest fitxer" : "Fitxer no trobat" }); return; }
        const meta: NodeMeta = await metaRes.json();
        setNode(meta);

        const editorType = getEditorType(meta.mimetype, meta.nom);
        if (!editorType) {
          setContent({ type: "error", message: "Aquest tipus de fitxer no és editable" });
          return;
        }

        // mode=edit: contingut COMPLET (la previsualització normal es trunca a 1 MB i
        // desar-la hauria esborrat la resta del fitxer)
        const contentRes = await fetch(`/api/drive/preview/${id}?mode=edit`, { signal, cache: "no-store" });
        if (!contentRes.ok) {
          const body = await contentRes.json().catch(() => null) as { error?: string } | null;
          setContent({
            type: "error",
            message: contentRes.status === 413
              ? (body?.error ?? "El fitxer és massa gran per editar-lo al navegador. Descarrega'l per editar-lo.")
              : "Error carregant el contingut",
          });
          return;
        }
        const data = await contentRes.json();
        if (data?.type === "text" && data.truncated) {
          setContent({ type: "error", message: "El fitxer és massa gran per editar-lo al navegador. Descarrega'l per editar-lo." });
          return;
        }
        if (data?.type === "binary") {
          setContent({ type: "error", message: data.reason ?? "No s'ha pogut llegir el contingut del fitxer" });
          return;
        }
        setContent(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setContent({ type: "error", message: "Error de xarxa" });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [id]);

  useEffect(() => () => { if (savedTimerRef.current) clearTimeout(savedTimerRef.current); }, []);

  const handleSaved = useCallback(() => {
    setSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSaved(false), 3000);
  }, []);

  // Els editors notifiquen els canvis sense desar: cal confirmar abans de sortir
  // (useUnsavedChangesWarning només cobreix tancar/recarregar la pestanya)
  const handleDirtyChange = useCallback((d: boolean) => setDirty(d), []);

  const goBack = useCallback(() => {
    if (dirty && !window.confirm("Tens canvis sense desar. Vols sortir igualment i descartar-los?")) return;
    // Si s'ha obert directament (sense historial), torna a /arxius
    if (window.history.length > 1) router.back();
    else router.push("/arxius");
  }, [dirty, router]);

  const editorType = node ? getEditorType(node.mimetype, node.nom) : null;

  // Pàgina d'edició com a overlay de pantalla completa
  // (cobreix el layout de l'app per ocupar tot l'espai disponible)
  return (
    <div className="fixed inset-0 z-[300] flex flex-col bg-background">
      {/* Top bar */}
      <header className="flex items-center gap-8 sm:gap-12 px-8 sm:px-16 h-[56px] pt-[env(safe-area-inset-top)] box-content border-b border-border bg-surface shrink-0">
        <button type="button" onClick={goBack} className={btn.icon} title="Tornar" aria-label="Tornar">
          <ArrowLeft size={18} />
        </button>
        {node ? (
          <span className="hidden sm:flex w-[34px] h-[34px] rounded-small bg-background border border-border items-center justify-center shrink-0">
            <DriveIcon tipus="FITXER" mimetype={node.mimetype} nom={node.nom} size={17} />
          </span>
        ) : loading ? (
          <Skeleton className="hidden sm:block w-[34px] h-[34px] shrink-0" />
        ) : null}
        <div className="flex-1 min-w-0">
          {node ? (
            <>
              <h1 className="text-[14px] font-semibold text-text-primary truncate leading-tight" title={node.nom}>{node.nom}</h1>
              <p className="text-[11px] text-text-secondary mt-2 leading-tight truncate">
                {editorType ? `Editant · ${EDITOR_LABEL[editorType]}` : shortTypeLabel(node.mimetype, node.nom)}
                {dirty && <span className="text-amber-700 font-medium"> · Canvis sense desar</span>}
              </p>
            </>
          ) : loading ? (
            <div className="space-y-6">
              <Skeleton className="h-[13px] w-[200px] max-w-full" />
              <Skeleton className="h-[10px] w-[120px]" />
            </div>
          ) : (
            <h1 className="text-[14px] font-semibold text-text-primary">Editor</h1>
          )}
        </div>
        {saved && (
          <span role="status" className="hidden sm:inline-flex items-center gap-4 text-[12px] font-medium text-green-700 bg-green-50 border border-green-100 px-8 py-3 rounded-pill shrink-0">
            <Check size={12} /> Desat
          </span>
        )}
        {node && (
          <a href={`/api/drive/download/${node.id}`} className={btn.icon} title="Descarregar la versió desada" aria-label="Descarregar">
            <Download size={16} />
          </a>
        )}
      </header>

      {/* Editor */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {loading ? (
          <EditorSkeleton />
        ) : content?.type === "error" ? (
          <div className="flex items-center justify-center h-full p-16">
            <div className="bg-surface border border-border rounded-card shadow-card w-full max-w-[440px]">
              <EmptyState
                tone="error"
                icon={<FileX size={24} />}
                title="No es pot editar aquest fitxer"
                description={(content as { type: "error"; message?: string }).message ?? "Error desconegut"}
                action={
                  <div className="flex flex-wrap justify-center gap-8">
                    <button type="button" onClick={goBack} className={btn.secondary}><ArrowLeft size={14} /> Tornar</button>
                    {node && (
                      <a href={`/api/drive/download/${node.id}`} className={btn.primary}><Download size={14} /> Descarregar</a>
                    )}
                  </div>
                }
              />
            </div>
          </div>
        ) : editorType === "xlsx" && content?.type === "xlsx" ? (
          <DriveEditorExcel
            nodeId={id}
            initialSheets={content.sheets}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
          />
        ) : editorType === "docx" && content?.type === "html" ? (
          <DriveEditorWord
            nodeId={id}
            initialHtml={content.content}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
          />
        ) : editorType === "csv" && content?.type === "text" && content.content.length <= CSV_GRID_MAX_CHARS ? (
          <DriveEditorCsv
            nodeId={id}
            initialContent={content.content}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
            encoding={content.encoding}
            bom={content.bom}
          />
        ) : (editorType === "text" || editorType === "csv") && content?.type === "text" ? (
          // CSV molt grans: la graella (un <input> per cel·la) penjaria el navegador → editor de text
          <DriveEditorText
            nodeId={id}
            initialContent={content.content}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
            encoding={content.encoding}
            bom={content.bom}
          />
        ) : (
          <div className="flex items-center justify-center h-full p-16">
            <div className="bg-surface border border-border rounded-card shadow-card w-full max-w-[440px]">
              <EmptyState
                icon={<FileX size={24} />}
                title="No es pot editar aquest fitxer"
                description="El format no és compatible amb l'editor del navegador."
                action={<button type="button" onClick={goBack} className={btn.secondary}><ArrowLeft size={14} /> Tornar</button>}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
