"use client";

/**
 * Document imprimible d'un punt: informe de treball, document definitiu o fitxa de debat.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileCheck, FileText, MessagesSquare, Printer } from "lucide-react";
import { DocumentViewer } from "@/components/programa/DocumentViewer";
import { Segmented } from "@/components/programa/ui";
import { useRutesPrograma } from "@/components/programa/programa/shared";
import { urlExportPunt, useApiPrograma, usePunt, type DocumentPunt } from "@/lib/hooks-programa";

const DOCUMENTS: { key: DocumentPunt; label: string; icon: typeof FileText }[] = [
  { key: "informe_treball", label: "Informe de treball", icon: FileText },
  { key: "document_definitiu", label: "Document definitiu", icon: FileCheck },
  { key: "fitxa_debat", label: "Fitxa de debat", icon: MessagesSquare },
];

const BTN = "inline-flex items-center gap-6 px-10 py-5 text-[12px] font-medium rounded-small transition-colors";

export default function DocumentPuntPage({ params }: { params: { slug: string; programaId: string; puntId: string } }) {
  const { programaId, puntId } = params;
  const api = useApiPrograma();
  const rutes = useRutesPrograma();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data: punt } = usePunt(puntId);

  const docParam = sp.get("document");
  const document: DocumentPunt = DOCUMENTS.some((d) => d.key === docParam) ? (docParam as DocumentPunt) : "informe_treball";
  const exportar = punt?.capacitats.exportar ?? true;
  const esborrany = document === "document_definitiu" && punt && punt.estat !== "APROVAT";

  const toolbar = (
    <>
      <div className="overflow-x-auto max-w-full hide-scrollbar">
        <Segmented
          size="xs"
          value={document}
          onChange={(k) => router.replace(`${pathname}?document=${k}`, { scroll: false })}
          options={DOCUMENTS.map((d) => ({ key: d.key, label: d.label, icon: d.icon }))}
        />
      </div>
      {esborrany && (
        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 rounded px-6 py-[2px]" title="El punt encara no està aprovat">Esborrany</span>
      )}
      <button type="button" onClick={() => window.print()} className={`${BTN} bg-brand text-white hover:bg-brand-hover shadow-sm`}>
        <Printer size={12} aria-hidden /> Imprimir / PDF
      </button>
      {exportar && (
        <>
          <a href={urlExportPunt(api, puntId, document, "docx")} download className={`${BTN} bg-surface border border-border text-text-primary hover:bg-background shadow-card`}>
            <Download size={12} aria-hidden /> DOCX
          </a>
          <a href={urlExportPunt(api, puntId, document, "md")} download className={`${BTN} text-text-secondary hover:text-text-primary hover:bg-surface`}>
            <Download size={12} aria-hidden /> Markdown
          </a>
        </>
      )}
    </>
  );

  return (
    <DocumentViewer
      src={urlExportPunt(api, puntId, document, "html", { fragment: "1" })}
      toolbar={toolbar}
      backHref={rutes.punt(programaId, puntId)}
      backLabel={punt ? punt.titol : "Tornar al punt"}
    />
  );
}
