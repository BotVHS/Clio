"use client";

/**
 * Actes i documents adjunts d'un ple. Qui pot editar plens en pot pujar (PDF,
 * DOCX, TXT); qui té permís d'esborrar plens els pot esborrar. Clio n'extreu
 * el text perquè la IA (MCP) llegeixi les votacions i els acords de l'acta.
 */

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, ExternalLink, FileText, Loader2, Paperclip, ScrollText, Sparkles, Trash2, Upload } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, IconButton, Modal, controlCls } from "@/components/municipi/tauler/ui";
import {
  DOCUMENT_EXTENSIONS, DOCUMENT_MAX_BYTES, TIPUS_DOCUMENT, TIPUS_DOCUMENT_LABEL, urlDocument,
  type PleDetall, type PleDocument, type TipusDocument,
} from "@/lib/municipi-plens";
import { pleKey, plensKey } from "./usePlens";
import { formatMida } from "./ui";

export function PleDocuments({ ple }: { ple: PleDetall }) {
  const { slug, apiBase, can } = useMunicipi();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const potEditar = can("plens", "EDIT");
  const potEsborrar = can("plens.eliminar", "EDIT");
  const input = useRef<HTMLInputElement>(null);
  const [tipus, setTipus] = useState<TipusDocument>(ple.documents.some((d) => d.tipus === "ACTA") ? "ALTRE" : "ACTA");
  const [pujant, setPujant] = useState<string | null>(null);
  const [esborrant, setEsborrant] = useState<PleDocument | null>(null);
  const [ocupat, setOcupat] = useState(false);

  const docs = ple.documents;
  if (!docs.length && !potEditar) return null;

  const refresca = () => {
    qc.invalidateQueries({ queryKey: pleKey(slug, ple.id) });
    qc.invalidateQueries({ queryKey: plensKey(slug) });
  };

  async function puja(fitxer: File) {
    const ext = fitxer.name.toLowerCase().slice(fitxer.name.lastIndexOf("."));
    if (!(DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) {
      toastError(`Format no suportat. Accepta: ${DOCUMENT_EXTENSIONS.join(", ")}`);
      return;
    }
    if (fitxer.size > DOCUMENT_MAX_BYTES) {
      toastError(`El fitxer supera ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB`);
      return;
    }
    setPujant(fitxer.name);
    try {
      const form = new FormData();
      form.append("fitxer", fitxer);
      form.append("tipus", tipus);
      const res = await fetch(`${apiBase}/plens/${encodeURIComponent(ple.id)}/documents`, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as Partial<PleDocument> & { error?: string };
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      refresca();
      if (tipus === "ACTA") setTipus("ALTRE");
      if (data.caracters === 0) toastError("Desat, però no s'ha pogut llegir el text (PDF escanejat?). La IA rebrà el PDF original.");
      else toastOk(`${TIPUS_DOCUMENT_LABEL[tipus]} adjuntada`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut pujar el document");
    } finally {
      setPujant(null);
      if (input.current) input.current.value = "";
    }
  }

  async function canviaTipus(d: PleDocument, nou: TipusDocument) {
    try {
      const res = await fetch(`${apiBase}/plens/${encodeURIComponent(ple.id)}/documents/${d.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipus: nou }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      refresca();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut canviar el tipus");
    }
  }

  async function esborra() {
    if (!esborrant) return;
    setOcupat(true);
    try {
      const res = await fetch(`${apiBase}/plens/${encodeURIComponent(ple.id)}/documents/${esborrant.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      refresca();
      toastOk("Document esborrat");
      setEsborrant(null);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut esborrar el document");
    } finally {
      setOcupat(false);
    }
  }

  const teActa = docs.some((d) => d.tipus === "ACTA");

  return (
    <section aria-labelledby="ple-docs-titol" className="max-w-[72ch] rounded-small border border-border bg-background/60 px-12 py-10">
      <div className="flex flex-wrap items-center gap-6">
        <h3 id="ple-docs-titol" className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
          <Paperclip size={12} aria-hidden /> Acta i documents
          {docs.length > 0 && <span className="tabular-nums font-semibold normal-case tracking-normal">· {docs.length}</span>}
        </h3>
        {teActa && (
          <span className="ml-auto inline-flex items-center gap-4 text-[11px] font-medium px-8 py-[2px] rounded-pill border border-indigo-200 bg-indigo-50 text-indigo-800">
            <Sparkles size={11} aria-hidden /> La IA hi té accés per MCP
          </span>
        )}
      </div>

      {docs.length > 0 && (
        <ul className="mt-8 divide-y divide-border">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-8 gap-y-4 py-6 first:pt-0 last:pb-0">
              {d.tipus === "ACTA" ? (
                <ScrollText size={16} className="text-brand shrink-0" aria-hidden />
              ) : (
                <FileText size={16} className="text-text-tertiary shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <a
                  href={urlDocument(slug, ple.id, d.id, d.mimeType === "application/pdf")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-4 max-w-full text-[13px] font-semibold text-text-primary hover:text-brand"
                >
                  <span className="truncate">{d.nom}</span>
                  {d.mimeType === "application/pdf" && <ExternalLink size={11} className="shrink-0 text-text-tertiary" aria-hidden />}
                </a>
                <p className="flex flex-wrap items-center gap-x-6 text-[11px] text-text-tertiary">
                  {potEditar ? (
                    <label className="inline-flex items-center">
                      <span className="sr-only">Tipus de document</span>
                      <select
                        value={d.tipus}
                        onChange={(e) => canviaTipus(d, e.target.value as TipusDocument)}
                        className="bg-transparent text-[11px] font-medium text-text-secondary hover:text-text-primary cursor-pointer -ml-2"
                      >
                        {TIPUS_DOCUMENT.map((t) => <option key={t} value={t}>{TIPUS_DOCUMENT_LABEL[t]}</option>)}
                      </select>
                    </label>
                  ) : (
                    <span className="font-medium text-text-secondary">{TIPUS_DOCUMENT_LABEL[d.tipus]}</span>
                  )}
                  <span aria-hidden>·</span>
                  <span className="tabular-nums">{formatMida(d.mida)}</span>
                  {d.pagines != null && <><span aria-hidden>·</span><span className="tabular-nums">{d.pagines} pàg.</span></>}
                  {d.caracters === 0 && (
                    <span className="inline-flex items-center gap-3 text-amber-700" title="No s'ha pogut extreure el text: la IA rebrà el fitxer original">
                      <AlertTriangle size={11} aria-hidden /> sense text
                    </span>
                  )}
                </p>
              </div>
              <a
                href={urlDocument(slug, ple.id, d.id)}
                aria-label={`Descarrega ${d.nom}`}
                title="Descarrega"
                className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background shrink-0"
              >
                <Download size={14} />
              </a>
              {potEsborrar && (
                <IconButton label={`Esborra ${d.nom}`} onClick={() => setEsborrant(d)} size={30}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}

      {potEditar && (
        <div
          className={`${docs.length ? "mt-10" : "mt-8"} flex flex-wrap items-center gap-6`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && !pujant) puja(f);
          }}
        >
          <label className="inline-flex">
            <span className="sr-only">Tipus del document que pujaràs</span>
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocument)} className={`${controlCls} h-[30px] w-auto text-[12px] py-0`} disabled={!!pujant}>
              {TIPUS_DOCUMENT.map((t) => <option key={t} value={t}>{TIPUS_DOCUMENT_LABEL[t]}</option>)}
            </select>
          </label>
          <input
            ref={input}
            type="file"
            accept={DOCUMENT_EXTENSIONS.join(",")}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) puja(f);
            }}
          />
          <ActionButton size="sm" variant="secondary" onClick={() => input.current?.click()} disabled={!!pujant}>
            {pujant ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Upload size={13} aria-hidden />}
            {pujant ? "Pujant i llegint..." : "Adjunta un fitxer"}
          </ActionButton>
          <span className="text-[11px] text-text-tertiary" role="status" aria-live="polite">
            {pujant ? <span className="truncate">{pujant}</span> : `PDF, DOCX o TXT · màx. ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB`}
          </span>
          {!teActa && !pujant && (
            <p className="basis-full text-[11px] text-text-tertiary leading-relaxed">
              Adjunta l&apos;acta oficial: la IA la farà servir com a font de les votacions, els acords i l&apos;assistència.
            </p>
          )}
        </div>
      )}

      <Modal open={!!esborrant} onClose={() => !ocupat && setEsborrant(null)} title="Esborrar el document?" width={440}>
        <div className="space-y-12 text-[13px] text-text-secondary leading-relaxed">
          <p>
            S&apos;esborrarà <strong className="font-semibold text-text-primary break-words">{esborrant?.nom}</strong> del ple i del servidor. La IA deixarà de tenir-hi
            accés. Aquesta acció no es pot desfer.
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
            <ActionButton variant="secondary" onClick={() => setEsborrant(null)} disabled={ocupat}>Cancel·la</ActionButton>
            <ActionButton variant="danger" onClick={esborra} loading={ocupat}>
              {!ocupat && <Trash2 size={14} aria-hidden />} Esborra
            </ActionButton>
          </div>
        </div>
      </Modal>
    </section>
  );
}
