"use client";

/**
 * Insígnia de l'estat d'un document (Esborrany / En revisió / Aprovat / Arxivat)
 * amb selector desplegable. Autònoma: fa el PATCH a /api/drive/nodes/[id]/estat
 * i manté l'estat localment (avisa amb `onChange` si cal refrescar res més).
 */

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { DRIVE_ESTATS, ESTAT_INFO, type DriveEstatValue } from "@/lib/drive-tasques-core";

export const DRIVE_ESTAT_CHANGED_EVENT = "drive:estat-changed";

export async function patchEstat(nodeId: string, estat: DriveEstatValue | null): Promise<string | null> {
  try {
    const res = await fetch(`/api/drive/nodes/${encodeURIComponent(nodeId)}/estat`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ estat }),
    });
    if (res.ok) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(DRIVE_ESTAT_CHANGED_EVENT, { detail: { nodeId, estat } }));
      }
      return null;
    }
    const d = await res.json().catch(() => null);
    return (d && typeof d.error === "string" && d.error) || "No s'ha pogut canviar l'estat";
  } catch {
    return "Error de connexió";
  }
}

interface Props {
  nodeId: string;
  estat: DriveEstatValue | null | undefined;
  /** Mostra un botó "Estat" encara que no n'hi hagi cap (p. ex. al panell) */
  showEmpty?: boolean;
  editable?: boolean;
  onChange?: (estat: DriveEstatValue | null) => void;
  className?: string;
}

export function DriveEstatBadge({ nodeId, estat: initial, showEmpty = false, editable = true, onChange, className = "" }: Props) {
  const { error: toastError } = useToast();
  const [estat, setEstat] = useState<DriveEstatValue | null>(initial ?? null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => { setEstat(initial ?? null); }, [initial, nodeId]);

  // Sincronia amb altres vistes (kanban, panell) del mateix node
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ nodeId: string; estat: DriveEstatValue | null }>).detail;
      if (d?.nodeId === nodeId) setEstat(d.estat);
    };
    window.addEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
    return () => window.removeEventListener(DRIVE_ESTAT_CHANGED_EVENT, h);
  }, [nodeId]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!estat && !showEmpty) return null;

  async function choose(next: DriveEstatValue | null) {
    setOpen(false);
    if (next === estat) return;
    const prev = estat;
    setEstat(next);
    setBusy(true);
    const err = await patchEstat(nodeId, next);
    setBusy(false);
    if (err) { setEstat(prev); toastError(err); return; }
    onChange?.(next);
  }

  const info = estat ? ESTAT_INFO[estat] : null;
  const pill = `inline-flex items-center gap-4 h-[20px] px-6 rounded-pill text-[11px] font-medium whitespace-nowrap ${
    info ? info.badge : "bg-background text-text-tertiary border border-dashed border-border"
  }`;

  return (
    <span ref={ref} className={`relative inline-flex ${className}`} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {editable ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          title="Canviar l'estat"
          className={`${pill} focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-60`}
        >
          {info && <span className={`w-[6px] h-[6px] rounded-full ${info.dot}`} aria-hidden />}
          {info ? info.label : "Estat"}
          <ChevronDown size={11} aria-hidden />
        </button>
      ) : (
        <span className={pill}>
          {info && <span className={`w-[6px] h-[6px] rounded-full ${info.dot}`} aria-hidden />}
          {info?.label ?? "Sense estat"}
        </span>
      )}
      {open && (
        <ul role="listbox" aria-label="Estat del document"
          className="absolute z-50 top-full left-0 mt-4 min-w-[150px] py-4 bg-surface border border-border rounded-small shadow-card-hover">
          {[...DRIVE_ESTATS, null].map((e) => (
            <li key={e ?? "cap"}>
              <button type="button" role="option" aria-selected={estat === e} onClick={() => choose(e)}
                className="w-full flex items-center gap-8 px-10 h-[32px] text-[13px] text-left text-text-primary hover:bg-background">
                <span className={`w-[8px] h-[8px] rounded-full ${e ? ESTAT_INFO[e].dot : "border border-border"}`} aria-hidden />
                <span className="flex-1">{e ? ESTAT_INFO[e].label : "Sense estat"}</span>
                {estat === e && <Check size={13} className="text-brand" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
