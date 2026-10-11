"use client";

/**
 * E8: documents PDF del Drive. Es tria el document i la pàgina; el servidor la
 * converteix en imatge (pdf-to-img) i s'afegeix una capa «document» amb zoom i
 * ressaltat editables a l'inspector.
 */

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import type { RecursDetall } from "@/lib/altaveu/api";
import { capaDocument } from "@/lib/altaveu/capes/document";
import { esperaRecurs } from "../../mitjans/api";
import { useEditor } from "../EditorContext";
import { BotoPrimari, CampNumeric, CampText, FOCUS, Fila } from "../ui";
import { altaveuFetch, insereixCapa, missatge } from "./comuns";

interface DocumentDrive {
  nodeId: string;
  nom: string;
  mida: number | null;
  data: string;
}

export function Documents() {
  const c = useEditor();
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  const [sel, setSel] = useState<DocumentDrive | null>(null);
  const [pagina, setPagina] = useState(1);
  const [creant, setCreant] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const docs = useQuery({ queryKey: ["altaveu", "documents", deb], queryFn: () => altaveuFetch<{ documents: DocumentDrive[] }>(`/api/altaveu/documents?q=${encodeURIComponent(deb)}`).then((r) => r.documents), retry: false });
  const info = useQuery({ queryKey: ["altaveu", "documents", "info", sel?.nodeId], queryFn: () => altaveuFetch<{ nom: string; pagines: number }>(`/api/altaveu/documents?nodeId=${encodeURIComponent(sel!.nodeId)}`), enabled: !!sel, retry: false });

  async function afegeix() {
    if (!sel) return;
    setCreant(true);
    try {
      const { recurs } = await altaveuFetch<{ recurs: RecursDetall }>("/api/altaveu/documents", { method: "POST", body: JSON.stringify({ nodeId: sel.nodeId, pagina, projecteId: c.projecte.id }) });
      c.afegeixRecurs(recurs);
      insereixCapa(c, "document", { ...capaDocument.defecte(c.format), recursId: recurs.id, nom: sel.nom, pagina }, { nom: `${sel.nom.replace(/\.pdf$/i, "")} · p. ${pagina}` });
      // La imatge es prepara al servidor: quan estigui llesta, el visor la pinta
      void esperaRecurs(recurs.id, { projecteId: c.projecte.id, onCanvi: (r) => c.afegeixRecurs(r) }).catch(() => null);
    } catch (err) {
      c.avisa(missatge(err), "error");
    } finally {
      setCreant(false);
    }
  }

  if (docs.isError) return <p className="px-10 py-8 text-[12px] text-studio-text-3">{missatge(docs.error)}</p>;
  return (
    <div className="pb-10">
      <div className="px-10 py-8">
        <CampText label="Cerca documents PDF al Drive" placeholder="Cerca PDF al Drive" valor={q} onChange={setQ} />
      </div>
      <ul className="px-10 space-y-1 max-h-[280px] overflow-y-auto">
        {(docs.data ?? []).map((d) => (
          <li key={d.nodeId}>
            <button
              type="button"
              onClick={() => {
                setSel(d);
                setPagina(1);
              }}
              aria-pressed={sel?.nodeId === d.nodeId}
              className={`w-full h-28 px-6 flex items-center gap-8 rounded-[4px] text-left ${sel?.nodeId === d.nodeId ? "bg-studio-4 text-studio-text" : "hover:bg-studio-4 text-studio-text-2"} ${FOCUS}`}
            >
              <FileText size={14} strokeWidth={1.75} className="shrink-0 text-studio-mute" aria-hidden />
              <span className="flex-1 min-w-0 truncate text-[12px]">{d.nom}</span>
            </button>
          </li>
        ))}
        {docs.data && !docs.data.length && <li className="text-[12px] text-studio-text-3 px-6">Cap PDF.</li>}
      </ul>
      {sel && (
        <div className="px-10 pt-8 mt-6 border-t border-studio-line space-y-4">
          <Fila etiqueta="Pàgina">
            <CampNumeric label="Pàgina" valor={pagina} min={1} max={info.data?.pagines ?? 5000} pas={1} decimals={0} onChange={(v) => setPagina(Math.round(v))} />
            <span className="font-mono text-[11px] text-studio-text-3 shrink-0">/ {info.data?.pagines ?? "…"}</span>
          </Fila>
          {info.isError && <p className="text-[12px] text-danger">{missatge(info.error)}</p>}
          <BotoPrimari onClick={afegeix} disabled={creant || !c.editable || info.isError}>
            {creant ? "Preparant…" : "Afegeix la pàgina"}
          </BotoPrimari>
        </div>
      )}
    </div>
  );
}
