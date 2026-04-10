"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, FileX } from "lucide-react";
import { DriveEditorExcel } from "@/components/drive/DriveEditorExcel";
import { DriveEditorWord } from "@/components/drive/DriveEditorWord";
import { DriveEditorText } from "@/components/drive/DriveEditorText";
import { DriveEditorCsv } from "@/components/drive/DriveEditorCsv";

interface NodeMeta {
  id: string;
  nom: string;
  mimetype?: string | null;
}

type ContentData =
  | { type: "xlsx"; sheets: { name: string; rows: string[][] }[] }
  | { type: "html"; content: string }
  | { type: "text"; content: string }
  | { type: "binary" | "error"; message?: string };

function getEditorType(mime: string | null | undefined, nom: string): "xlsx" | "docx" | "csv" | "text" | null {
  const nomLower = nom.toLowerCase();
  if (!mime) {
    if (nomLower.endsWith(".csv")) return "csv";
    if (nomLower.match(/\.(txt|md|js|ts|jsx|tsx|json|xml|yml|yaml|html|css|sh|py|rb|go)$/)) return "text";
    return null;
  }
  const m = mime.toLowerCase();
  if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel") return "xlsx";
  if (m.includes("wordprocessingml") || m === "application/msword" ||
      m === "application/vnd.oasis.opendocument.text") return "docx";
  if (m === "text/csv" || nomLower.endsWith(".csv")) return "csv";
  if (
    m.startsWith("text/") ||
    m.includes("json") ||
    m.includes("xml") ||
    m.includes("javascript") ||
    m.includes("typescript") ||
    nomLower.match(/\.(txt|md|js|ts|jsx|tsx|json|xml|yml|yaml|html|css|sh|py|rb|go)$/)
  ) return "text";
  return null;
}

export default function EditarPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [node, setNode] = useState<NodeMeta | null>(null);
  const [content, setContent] = useState<ContentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const metaRes = await fetch(`/api/drive/nodes/${id}`);
        if (!metaRes.ok) { setContent({ type: "error", message: "Fitxer no trobat" }); return; }
        const meta: NodeMeta = await metaRes.json();
        setNode(meta);

        const editorType = getEditorType(meta.mimetype, meta.nom);
        if (!editorType) {
          setContent({ type: "error", message: "Aquest tipus de fitxer no és editable" });
          return;
        }

        const contentRes = await fetch(`/api/drive/preview/${id}`);
        if (!contentRes.ok) { setContent({ type: "error", message: "Error carregant el contingut" }); return; }
        const data = await contentRes.json();
        setContent(data);
      } catch {
        setContent({ type: "error", message: "Error de xarxa" });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  function handleSaved() {
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  const editorType = node ? getEditorType(node.mimetype, node.nom) : null;

  // Pàgina d'edició com a overlay de pantalla completa
  // (cobreix el layout de l'app per ocupar tot l'espai disponible)
  return (
    <div className="fixed inset-0 z-[300] flex flex-col bg-white">
      {/* Top bar */}
      <div className="flex items-center gap-12 px-16 py-10 border-b border-gray-200 bg-white shrink-0">
        <button
          onClick={() => router.back()}
          className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          title="Tornar"
        >
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-[14px] font-semibold text-gray-800 truncate">
            {node?.nom ?? "Carregant..."}
          </h1>
          {node?.mimetype && (
            <p className="text-[11px] text-gray-400 mt-[2px]">{node.mimetype}</p>
          )}
        </div>
        {saved && (
          <span className="text-[12px] text-green-600 font-medium shrink-0">Desat ✓</span>
        )}
      </div>

      {/* Editor */}
      <div className="flex-1 overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full gap-12">
            <Loader2 size={24} className="animate-spin text-gray-300" />
            <p className="text-[13px] text-gray-400">Carregant fitxer...</p>
          </div>
        ) : content?.type === "error" ? (
          <div className="flex flex-col items-center justify-center h-full gap-12">
            <FileX size={32} className="text-gray-300" />
            <p className="text-[14px] text-gray-500">{(content as { type: "error"; message?: string }).message ?? "Error desconegut"}</p>
            <button
              onClick={() => router.back()}
              className="text-[13px] text-brand hover:underline"
            >
              Tornar enrere
            </button>
          </div>
        ) : editorType === "xlsx" && content?.type === "xlsx" ? (
          <DriveEditorExcel
            nodeId={id}
            initialSheets={content.sheets}
            onSaved={handleSaved}
          />
        ) : editorType === "docx" && content?.type === "html" ? (
          <DriveEditorWord
            nodeId={id}
            initialHtml={content.content}
            onSaved={handleSaved}
          />
        ) : editorType === "csv" && content?.type === "text" ? (
          <DriveEditorCsv
            nodeId={id}
            initialContent={content.content}
            onSaved={handleSaved}
          />
        ) : editorType === "text" && content?.type === "text" ? (
          <DriveEditorText
            nodeId={id}
            initialContent={content.content}
            onSaved={handleSaved}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-12">
            <FileX size={32} className="text-gray-300" />
            <p className="text-[14px] text-gray-500">No es pot editar aquest fitxer</p>
          </div>
        )}
      </div>
    </div>
  );
}
