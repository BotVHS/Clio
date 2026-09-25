"use client";

/**
 * Suggeriments IA al panell de detalls del Drive:
 *  - Xips d'etiquetes suggerides (✓ acceptar, ✕ rebutjar, "Acceptar totes").
 *  - Bàner "Moure a X?" quan la IA ha suggerit una carpeta destí.
 * Parlen amb /api/drive/nodes/[id]/tags-suggerits i /carpeta-suggerida.
 */

import { useEffect, useState } from "react";
import { Check, X, Folder, Loader2 } from "lucide-react";
import { btn } from "./preview/ui";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null) as { error?: string; message?: string } | null;
  return data?.error || data?.message || fallback;
}

export function SuggestedTagsChips({
  nodeId,
  suggerits,
  onChange,
  onError,
}: {
  nodeId: string;
  suggerits: string[];
  /** Nou estat després de respondre (etiquetes i suggeriments pendents) */
  onChange: (next: { tags: string[]; tagsSuggerits: string[] }) => void;
  onError?: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!suggerits.length) return null;

  async function respon(accepta: string[], rebutja: string[] = []) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/tags-suggerits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepta, rebutja }),
      });
      if (res.ok) onChange(await res.json());
      else onError?.(await readError(res, "Error desant les etiquetes"));
    } catch {
      onError?.("Error de connexió");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between gap-8 mb-4">
        <p className="text-[11px] text-text-secondary">Suggerides per IA</p>
        {suggerits.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => respon(suggerits)}
            className="text-[11px] font-medium text-brand hover:underline disabled:opacity-50"
          >
            Acceptar totes
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-4" aria-busy={busy}>
        {suggerits.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-2 text-[11px] border border-dashed border-brand/40 text-brand pl-8 pr-2 py-2 rounded-pill"
          >
            {tag}
            <button
              type="button"
              disabled={busy}
              onClick={() => respon([tag])}
              aria-label={`Acceptar l'etiqueta ${tag}`}
              title="Acceptar"
              className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full hover:bg-brand-light transition-colors disabled:opacity-50"
            >
              <Check size={10} />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => respon([], [tag])}
              aria-label={`Rebutjar l'etiqueta ${tag}`}
              title="Rebutjar"
              className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full text-text-tertiary hover:bg-background hover:text-text-primary transition-colors disabled:opacity-50"
            >
              <X size={10} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

export function SuggestedFolderBanner({
  nodeId,
  carpetaSuggeridaId,
  onMoved,
  onDismissed,
  onError,
}: {
  nodeId: string;
  carpetaSuggeridaId: string;
  onMoved: (carpeta: { id: string; nom: string }) => void;
  onDismissed: () => void;
  onError?: (msg: string) => void;
}) {
  const [carpeta, setCarpeta] = useState<{ id: string; nom: string; canEdit?: boolean } | null>(null);
  const [busy, setBusy] = useState<"moure" | "descartar" | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCarpeta(null);
    fetch(`/api/drive/nodes/${nodeId}/carpeta-suggerida`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setCarpeta(d?.carpeta ?? null); })
      .catch(() => null);
    return () => { cancelled = true; };
  }, [nodeId, carpetaSuggeridaId]);

  if (!carpeta) return null;

  async function actua(accio: "moure" | "descartar") {
    if (busy || !carpeta) return;
    setBusy(accio);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/carpeta-suggerida`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accio }),
      });
      if (!res.ok) {
        onError?.(await readError(res, accio === "moure" ? "Error movent" : "Error descartant el suggeriment"));
        return;
      }
      if (accio === "moure") onMoved(carpeta);
      else onDismissed();
    } catch {
      onError?.("Error de connexió");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div role="status" className="flex flex-col gap-8 px-12 py-10 bg-brand-light/60 border border-brand/15 rounded-small">
      <p className="flex items-center gap-8 text-[12px] text-text-primary min-w-0">
        <Folder size={14} className="text-brand shrink-0" />
        <span className="min-w-0 truncate">
          Moure a <strong className="font-semibold text-brand">{carpeta.nom}</strong>?
        </span>
      </p>
      <div className="flex gap-6">
        {carpeta.canEdit !== false && (
          <button type="button" disabled={!!busy} onClick={() => actua("moure")} className={`${btn.primary} flex-1 !min-h-[32px] !text-[12px]`}>
            {busy === "moure" && <Loader2 size={13} className="animate-spin" />} Moure
          </button>
        )}
        <button type="button" disabled={!!busy} onClick={() => actua("descartar")} className={`${btn.secondary} flex-1 !min-h-[32px] !text-[12px]`}>
          {busy === "descartar" && <Loader2 size={13} className="animate-spin" />} Descartar
        </button>
      </div>
    </div>
  );
}
