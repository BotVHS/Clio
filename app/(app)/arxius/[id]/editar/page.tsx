"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, FileX, Download, Check, Lock, RotateCcw, ShieldAlert } from "lucide-react";
import { DriveEditorSaveContext, type DriveEditorSaveContextValue } from "@/components/drive/useUnsavedChangesWarning";
import { useDriveEditLock } from "@/components/drive/useDriveEditLock";
import { DriveSaveConflictDialog, type SaveConflictChoice } from "@/components/drive/DriveSaveConflictDialog";
import dynamic from "next/dynamic";
import { DriveEditorExcel } from "@/components/drive/DriveEditorExcel";
import { DriveEditorText } from "@/components/drive/DriveEditorText";
import { DriveEditorCsv } from "@/components/drive/DriveEditorCsv";
import { DriveIcon } from "@/components/drive/DriveIcon";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { getEditorKind, getOfficeFormat, shortTypeLabel, type EditorKind } from "@/lib/drive-file-types";
import type { EditorDoc } from "@/lib/office/docx/types";
import type { WorkbookModel } from "@/lib/office/sheet/model";
import type { DeckModel } from "@/lib/office/slides/model";

// Editors ofimàtics: paquets grans (TipTap, motor de fórmules, llenç de diapositives) → càrrega diferida
const WordEditor = dynamic(() => import("@/components/office/word/WordEditor").then((m) => m.WordEditor), { ssr: false, loading: () => <EditorSkeleton /> });
const SheetEditor = dynamic(() => import("@/components/office/sheet/SheetEditor").then((m) => m.SheetEditor), { ssr: false, loading: () => <EditorSkeleton /> });
const SlideEditor = dynamic(() => import("@/components/office/slides/SlideEditor").then((m) => m.SlideEditor), { ssr: false, loading: () => <EditorSkeleton /> });

interface NodeMeta {
  id: string;
  nom: string;
  mimetype?: string | null;
}

type ContentData =
  | { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }
  | { type: "workbook"; workbook: WorkbookModel; warnings?: string[] }
  | { type: "presentation"; deck: DeckModel; warnings?: string[] }
  | { type: "html"; content: string; doc?: EditorDoc }
  | { type: "text"; content: string; encoding?: string; bom?: boolean }
  | { type: "binary" | "error"; message?: string };

/**
 * Tipus d'editor segons el fitxer (mateixa detecció que el visor: lib/drive-file-types).
 * DOCX/ODT, XLSX/XLS/ODS i PPTX/ODP s'editen amb els editors ofimàtics (components/office);
 * el .doc / .ppt binaris antics no són editables.
 */
function getEditorType(mime: string | null | undefined, nom: string): EditorKind | null {
  return getEditorKind(mime, nom);
}

const NOTICE_KEY = "clio-editor-avis";

/** Per sobre d'aquesta mida, els CSV s'editen com a text pla en lloc de la graella */
const CSV_GRID_MAX_CHARS = 512 * 1024;

const EDITOR_LABEL: Record<EditorKind, string> = {
  xlsx: "Full de càlcul",
  docx: "Document",
  pptx: "Presentació",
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
  /** Avís informatiu (p.ex. després de «Desar com a», que torna a muntar la pàgina) */
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    try {
      const n = sessionStorage.getItem(NOTICE_KEY);
      if (n) { sessionStorage.removeItem(NOTICE_KEY); setNotice(n); }
    } catch { /* sense storage */ }
  }, [id]);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { data: sessionData } = useSession();
  const isAdmin = sessionData?.user?.role === "ADMIN";
  // Bloqueig d'edició (un sol editor alhora) i detecció de conflictes en desar
  const lock = useDriveEditLock(id);
  const readOnly = lock.state.status === "blocked";
  /** updatedAt de la versió carregada/desada: es torna al servidor com a baseUpdatedAt */
  const baseRef = useRef<string | null>(null);
  /** Incrementar-lo torna a carregar el contingut (i remunta l'editor) */
  const [reloadKey, setReloadKey] = useState(0);
  const [conflict, setConflict] = useState<{
    per: { id: string; nom: string } | null;
    actual: string | null;
    resolve: (c: SaveConflictChoice) => void;
  } | null>(null);

  // En recuperar el bloqueig després d'estar en només lectura, el contingut pot haver canviat
  const prevLockStatusRef = useRef(lock.state.status);
  useEffect(() => {
    if (prevLockStatusRef.current === "blocked" && lock.state.status === "held") setReloadKey((k) => k + 1);
    prevLockStatusRef.current = lock.state.status;
  }, [lock.state.status]);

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
        baseRef.current = typeof data?.updatedAt === "string" ? data.updatedAt : null;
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
  }, [id, reloadKey]);

  // Desat dels editors: afegeix baseUpdatedAt i gestiona 423 (bloquejat) i 409 (conflicte)
  const lockStateRef = useRef(lock.state);
  lockStateRef.current = lock.state;
  const { markBlocked } = lock;
  const saveWithLock = useCallback<DriveEditorSaveContextValue["save"]>(async (nodeId, body) => {
    const st = lockStateRef.current;
    if (st.status === "blocked") throw new Error(`${st.per.nom} està editant aquest document`);
    const put = async (targetId: string, payload: Record<string, unknown>) => {
      const res = await fetch(`/api/drive/nodes/${targetId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      return { res, data };
    };
    const errMsg = (status: number, data: Record<string, unknown> | null) =>
      (typeof data?.error === "string" && data.error) || `Error ${status} desant el fitxer`;

    let { res, data } = await put(nodeId, { ...body, ...(baseRef.current ? { baseUpdatedAt: baseRef.current } : {}) });

    if (res.status === 409 && data?.code === "CONFLICT") {
      const choice = await new Promise<SaveConflictChoice>((resolve) => setConflict({
        per: (data?.per as { id: string; nom: string } | null) ?? null,
        actual: typeof data?.actual === "string" ? data.actual : null,
        resolve,
      }));
      setConflict(null);
      if (choice === "cancel") throw new Error("No s'ha desat: el document ha canviat mentrestant");
      if (choice === "reload") {
        setReloadKey((k) => k + 1);
        throw new Error("Canvis descartats");
      }
      if (choice === "copy") {
        // Còpia del fitxer (mateixa carpeta) i els canvis es desen a la còpia
        const dup = await fetch(`/api/drive/nodes/${nodeId}/duplicate`, { method: "POST" });
        const copy = (await dup.json().catch(() => null)) as { id?: string; error?: string } | null;
        if (!dup.ok || !copy?.id) throw new Error(copy?.error ?? "No s'ha pogut crear la còpia");
        const r = await put(copy.id, body);
        if (!r.res.ok) throw new Error(errMsg(r.res.status, r.data));
        router.replace(`/arxius/${copy.id}/editar`);
        return;
      }
      // Sobreescriure: només ho accepta el servidor si tenim el bloqueig
      ({ res, data } = await put(nodeId, { ...body, forcar: true }));
    }

    if (res.status === 423 && data?.bloquejatPer) {
      markBlocked(data.bloquejatPer as { id: string; nom: string }, String(data.fins ?? ""));
    }
    if (!res.ok) throw new Error(errMsg(res.status, data));
    if (typeof data?.updatedAt === "string") baseRef.current = data.updatedAt;
  }, [markBlocked, router]);

  // Desar una còpia en un altre format (mateixa carpeta) i obrir-ne l'editor
  const saveAs = useCallback<NonNullable<DriveEditorSaveContextValue["saveAs"]>>(async (nodeId, format, body) => {
    const res = await fetch(`/api/drive/nodes/${nodeId}/desar-com`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, format }),
    });
    const data = (await res.json().catch(() => null)) as { id?: string; nom?: string; error?: string } | null;
    if (!res.ok || !data?.id) throw new Error(data?.error ?? `Error ${res.status} desant la còpia`);
    setDirty(false);
    // La pàgina es torna a muntar amb el nou id: l'avís es passa per sessionStorage
    try { sessionStorage.setItem(NOTICE_KEY, `S'ha desat «${data.nom ?? "la còpia"}». Ara estàs editant la còpia.`); } catch { /* sense storage */ }
    router.replace(`/arxius/${data.id}/editar`);
  }, [router]);

  // ODP: no hi ha escriptor ODP → cada desat crea (la primera vegada) una còpia .pptx i s'hi continua
  const isOdp = node ? getOfficeFormat(node.mimetype, node.nom) === "odp" : false;
  const saveCtx = useMemo<DriveEditorSaveContextValue>(
    () => ({
      save: isOdp ? (nodeId, body) => saveAs(nodeId, "pptx", body) : saveWithLock,
      readOnly,
      saveAs,
    }),
    [saveWithLock, readOnly, saveAs, isOdp]
  );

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
  const officeFormat = node ? getOfficeFormat(node.mimetype, node.nom) : null;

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
                {editorType ? `${readOnly ? "Només lectura" : "Editant"} · ${EDITOR_LABEL[editorType]}` : shortTypeLabel(node.mimetype, node.nom)}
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

      {/* Algú altre edita el document: mode només lectura */}
      {lock.state.status === "blocked" && (
        <div role="status" className="flex flex-wrap items-center gap-8 sm:gap-12 px-12 sm:px-16 py-8 bg-amber-50 border-b border-amber-100 text-[13px] text-amber-900 shrink-0">
          <Lock size={14} className="shrink-0" aria-hidden />
          <span className="flex-1 min-w-[180px] leading-snug">
            <strong className="font-semibold">{lock.state.per.nom}</strong> està editant aquest document.
            <span className="text-amber-800"> El pots consultar, però no desar-hi canvis fins que acabi.</span>
          </span>
          <div className="flex items-center gap-8 shrink-0">
            <button type="button" onClick={() => { lock.retry(); }} className={`${btn.secondary} !py-4 !text-[12px]`}>
              <RotateCcw size={13} /> Tornar a intentar
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Segur que vols prendre el control del document? ${lock.state.status === "blocked" ? lock.state.per.nom : "L'altre usuari"} podria perdre els canvis que no hagi desat.`)) lock.force();
                }}
                className={`${btn.danger} !py-4 !text-[12px]`}
              >
                <ShieldAlert size={13} /> Forçar
              </button>
            )}
          </div>
        </div>
      )}

      {conflict && (
        <DriveSaveConflictDialog per={conflict.per} actual={conflict.actual} onChoose={conflict.resolve} />
      )}

      {notice && (
        <div role="status" className="flex items-center gap-8 px-12 sm:px-16 py-6 bg-brand-light border-b border-brand/10 text-[12.5px] text-brand shrink-0">
          <Check size={14} className="shrink-0" aria-hidden />
          <span className="flex-1 min-w-0">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-[12px] font-medium hover:underline">D&apos;acord</button>
        </div>
      )}

      {/* Editor */}
      <DriveEditorSaveContext.Provider value={saveCtx}>
      <main className="flex-1 min-h-0 overflow-hidden">
        {/* Només lectura: desactiva tots els controls dels editors (TipTap ho fa via readOnly del context) */}
        {/* Els editors ofimàtics gestionen el mode només lectura ells mateixos (deixen fer zoom, cercar, descarregar…) */}
        <fieldset
          disabled={readOnly && !loading && content?.type !== "error" && content?.type !== "workbook" && content?.type !== "presentation" && !(editorType === "docx" && content?.type === "html")}
          className="h-full min-w-0 m-0 p-0 border-0"
        >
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
        ) : editorType === "xlsx" && content?.type === "workbook" && node ? (
          <SheetEditor
            key={`${id}:${reloadKey}`}
            nodeId={id}
            nom={node.nom}
            format={officeFormat === "xls" || officeFormat === "ods" ? officeFormat : "xlsx"}
            initialWorkbook={content.workbook}
            warnings={content.warnings}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
          />
        ) : editorType === "xlsx" && content?.type === "xlsx" && officeFormat === "xlsx" ? (
          // Reserva: el lector complet ha fallat → editor bàsic de valors (només .xlsx)
          <DriveEditorExcel
            nodeId={id}
            initialSheets={content.sheets}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
          />
        ) : editorType === "docx" && content?.type === "html" && node ? (
          <WordEditor
            key={`${id}:${reloadKey}`}
            nodeId={id}
            nom={node.nom}
            format={officeFormat === "odt" ? "odt" : "docx"}
            initialDoc={content.doc ?? { html: content.content }}
            onSaved={handleSaved}
            onDirtyChange={handleDirtyChange}
          />
        ) : editorType === "pptx" && content?.type === "presentation" && node ? (
          <SlideEditor
            key={`${id}:${reloadKey}`}
            nodeId={id}
            nom={node.nom}
            format={officeFormat === "odp" ? "odp" : "pptx"}
            initialDeck={content.deck}
            warnings={content.warnings}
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
                action={
                  <div className="flex flex-wrap justify-center gap-8">
                    <button type="button" onClick={goBack} className={btn.secondary}><ArrowLeft size={14} /> Tornar</button>
                    {node && <a href={`/api/drive/download/${node.id}`} className={btn.primary}><Download size={14} /> Descarregar</a>}
                  </div>
                }
              />
            </div>
          </div>
        )}
        </fieldset>
      </main>
      </DriveEditorSaveContext.Provider>
    </div>
  );
}
