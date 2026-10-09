"use client";

/** Transparència: el dossier JSON que rep la IA, amb cada apartat plegable. */

import { Download, Loader2 } from "lucide-react";
import { Modal } from "@/components/municipi/tauler/ui";
import { BotoCopia } from "@/components/municipi/decrets/detall/comu";
import { Desplegable } from "@/components/municipi/preparacio/ui";
import { ErrorCarrega } from "@/components/municipi/coneixement/ui";
import { useDossier } from "../useMocions";

function resum(v: unknown): string {
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? "element" : "elements"}`;
  if (v && typeof v === "object") return `${Object.keys(v).length} camps`;
  if (typeof v === "string") return v.length > 60 ? `${v.length.toLocaleString("ca-ES")} caràcters` : v;
  return String(v);
}

export function DossierModal({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const q = useDossier(id, open);
  const dades = q.data;
  const json = dades === undefined ? "" : JSON.stringify(dades, null, 2);
  const entrades = dades && typeof dades === "object" && !Array.isArray(dades) ? Object.entries(dades as Record<string, unknown>) : null;

  return (
    <Modal open={open} onClose={onClose} title="El dossier que rep la IA" subtitle="Tot el context que s'envia al model quan redacta o analitza aquesta moció." width={820}>
      {q.isLoading ? (
        <p className="flex items-center gap-8 text-[12px] text-text-secondary" aria-live="polite">
          <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden /> Preparant el dossier…
        </p>
      ) : q.isError ? (
        <ErrorCarrega text="No s'ha pogut obtenir el dossier" error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-10">
          <div className="flex flex-wrap items-center gap-8">
            <p className="flex-1 text-[12px] text-text-secondary">{(json.length / 1000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} mil caràcters</p>
            <BotoCopia text={json} label="Copia el JSON" />
            <a
              href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}
              download={`dossier-mocio-${id}.json`}
              className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              aria-label="Descarrega el JSON"
              title="Descarrega el JSON"
            >
              <Download size={14} aria-hidden />
            </a>
          </div>
          {entrades ? (
            <div className="space-y-6">
              {entrades.map(([k, v]) => (
                <Desplegable
                  key={k}
                  titol={
                    <span className="flex items-center gap-8 min-w-0">
                      <code className="font-mono text-[12px]">{k}</code>
                      <span className="text-[11px] font-normal text-text-tertiary truncate">{resum(v)}</span>
                    </span>
                  }
                >
                  <pre className="max-h-[360px] overflow-auto text-[11px] leading-relaxed font-mono whitespace-pre-wrap break-words bg-surface border border-border rounded-small p-10">{JSON.stringify(v, null, 2)}</pre>
                </Desplegable>
              ))}
            </div>
          ) : (
            <pre className="max-h-[60vh] overflow-auto text-[11px] leading-relaxed font-mono whitespace-pre-wrap break-words bg-background border border-border rounded-small p-10">{json}</pre>
          )}
        </div>
      )}
    </Modal>
  );
}
