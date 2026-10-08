"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { DocumentViewer, DOC_TOOLBAR_SELECT } from "@/components/programa/DocumentViewer";
import { ABAST_OPCIONS, abastDeParams, extraAbast, useRutesPrograma, type AbastDocument } from "@/components/programa/programa/shared";
import { urlExportPrograma, useApiPrograma, usePrograma, type DocumentPrograma } from "@/lib/hooks-programa";

const DOCUMENTS: { key: DocumentPrograma; label: string }[] = [
  { key: "programa_complet", label: "Programa complet" },
  { key: "argumentari", label: "Argumentari de campanya" },
];

const BTN = "inline-flex items-center gap-6 px-10 py-5 text-[12px] font-medium rounded-small transition-colors";

export default function DocumentProgramaPage({ params }: { params: { slug: string; programaId: string } }) {
  const { programaId } = params;
  const api = useApiPrograma();
  const rutes = useRutesPrograma();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data: programa } = usePrograma(programaId);

  const docParam = sp.get("document") as DocumentPrograma | null;
  const document: DocumentPrograma = DOCUMENTS.some((d) => d.key === docParam) ? (docParam as DocumentPrograma) : "programa_complet";
  const abast: AbastDocument = abastDeParams(sp);
  const extra = extraAbast(abast);
  const exportar = programa?.capacitats.exportar ?? false;

  const set = (doc: DocumentPrograma, a: AbastDocument) => {
    const q = new URLSearchParams({ document: doc, ...extraAbast(a) });
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const toolbar = (
    <>
      <label className="sr-only" htmlFor="doc-tipus">Document</label>
      <select id="doc-tipus" className={DOC_TOOLBAR_SELECT} value={document} onChange={(e) => set(e.target.value as DocumentPrograma, abast)}>
        {DOCUMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
      </select>
      <label className="sr-only" htmlFor="doc-abast">Punts inclosos</label>
      <select id="doc-abast" className={DOC_TOOLBAR_SELECT} value={abast} onChange={(e) => set(document, e.target.value as AbastDocument)}>
        {ABAST_OPCIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <button type="button" onClick={() => window.print()} className={`${BTN} bg-brand text-white hover:bg-brand-hover shadow-sm`}>
        <Printer size={12} aria-hidden /> Imprimir / PDF
      </button>
      {exportar && (
        <>
          <a href={urlExportPrograma(api, programaId, document, "docx", extra)} className={`${BTN} bg-surface border border-border text-text-primary hover:bg-background shadow-card`}>
            <Download size={12} aria-hidden /> DOCX
          </a>
          <a href={urlExportPrograma(api, programaId, document, "md", extra)} className={`${BTN} text-text-secondary hover:text-text-primary hover:bg-surface`}>
            <Download size={12} aria-hidden /> Markdown
          </a>
        </>
      )}
    </>
  );

  return (
    <DocumentViewer
      src={urlExportPrograma(api, programaId, document, "html", { fragment: "1", ...extra })}
      toolbar={toolbar}
      backHref={rutes.programa(programaId, "documents")}
      backLabel={programa ? programa.titol : "Tornar al programa"}
    />
  );
}
