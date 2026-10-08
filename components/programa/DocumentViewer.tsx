"use client";

/**
 * Visor de documents imprimibles del Programa electoral (programa complet,
 * argumentari, informe de treball, document definitiu, fitxa de debat).
 *
 * Carrega un fragment HTML generat pel servidor (format=html&fragment=1) i el
 * mostra dins un "paper" A4. El servidor renderitza el Markdown amb html:false,
 * de manera que el contingut és segur per a dangerouslySetInnerHTML.
 *
 * API estable (la fan servir també les pàgines de document dels punts):
 *   <DocumentViewer src={url} toolbar={<>…</>} backHref="/…" backLabel="Tornar" />
 */

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, FileWarning, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { useMunicipi } from "@/components/municipi/MunicipiContext";

export interface DocumentViewerProps {
  /** URL que retorna el fragment HTML del document */
  src: string;
  /** Controls de la barra superior (selectors, botons d'impressió i descàrrega) */
  toolbar: ReactNode;
  backHref: string;
  backLabel: string;
}

type Estat = { tipus: "carregant" } | { tipus: "ok"; html: string } | { tipus: "error"; missatge: string };

export function DocumentViewer({ src, toolbar, backHref, backLabel }: DocumentViewerProps) {
  // Comptes exclusius de municipi: barra superior pròpia (52px) i marges de pàgina més amples
  const { clioUser } = useMunicipi();
  const [estat, setEstat] = useState<Estat>({ tipus: "carregant" });
  const [intent, setIntent] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setEstat({ tipus: "carregant" });
    fetch(src, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) {
          const e = await res.json().catch(() => ({ error: null }));
          throw new Error(e.error || (res.status === 403 ? "No tens permís per veure aquest document" : "No s'ha pogut generar el document"));
        }
        return res.text();
      })
      .then((html) => setEstat({ tipus: "ok", html }))
      .catch((e: unknown) => {
        if ((e as { name?: string })?.name === "AbortError") return;
        setEstat({ tipus: "error", missatge: e instanceof Error ? e.message : "Error carregant el document" });
      });
    return () => ctrl.abort();
  }, [src, intent]);

  return (
    <div className="space-y-16 print:space-y-0">
      <div
        className={`sticky z-20 -mx-16 px-16 py-10 bg-background/95 backdrop-blur-sm border-b border-border print:hidden ${
          clioUser ? "top-[48px] lg:top-[52px] lg:-mx-32 lg:px-32" : "top-[52px] lg:-mx-40 lg:px-40"
        }`}
      >
        <div className="max-w-[210mm] mx-auto flex flex-wrap items-center gap-x-12 gap-y-8">
          <Link
            href={backHref}
            className="flex items-center gap-6 text-[13px] text-text-tertiary hover:text-text-primary transition-colors mr-auto min-w-0"
          >
            <ArrowLeft size={14} className="flex-shrink-0" />
            <span className="truncate">{backLabel}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-8">{toolbar}</div>
        </div>
      </div>

      <article
        className="mx-auto max-w-[210mm] bg-surface border border-border rounded-card shadow-card-md px-[18mm] py-[20mm] print:max-w-none print:border-0 print:shadow-none print:p-0 print:rounded-none"
        aria-busy={estat.tipus === "carregant"}
      >
        {estat.tipus === "carregant" && (
          <div className="space-y-14" aria-label="Carregant el document">
            <Skeleton className="h-[28px] w-2/3" />
            <Skeleton className="h-[14px] w-1/3" />
            <div className="pt-16 space-y-8">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className={`h-[12px] ${i % 4 === 3 ? "w-3/5" : "w-full"}`} />
              ))}
            </div>
          </div>
        )}
        {estat.tipus === "error" && (
          <div className="flex flex-col items-center justify-center text-center gap-10 py-40">
            <div className="w-[48px] h-[48px] rounded-card border border-red-200 bg-red-50 text-red-600 flex items-center justify-center">
              <FileWarning size={22} aria-hidden />
            </div>
            <div>
              <p className="text-[14px] font-medium text-text-primary">No s&apos;ha pogut carregar el document</p>
              <p className="text-[12px] text-text-secondary mt-3">{estat.missatge}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setIntent((n) => n + 1)}>
              <RefreshCw size={12} /> Tornar-ho a provar
            </Button>
          </div>
        )}
        {estat.tipus === "ok" && <div className="doc-programa" dangerouslySetInnerHTML={{ __html: estat.html }} />}
      </article>
    </div>
  );
}

/** Classes compartides per als controls de la barra del visor. */
export const DOC_TOOLBAR_SELECT =
  "text-[12px] border border-border rounded-small px-8 py-5 bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand";
