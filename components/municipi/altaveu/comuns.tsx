"use client";

/**
 * Peces petites compartides per la cua, la biblioteca i l'editor d'Altaveu:
 * miniatura d'un clip, xip de format, diàleg de confirmació.
 */

import { useState } from "react";
import { Video } from "lucide-react";
import { FORMATS, type FormatClip } from "@/lib/altaveu";
import { miniaturaUrl } from "@/components/municipi/plens/ui";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";

/** Miniatura d'un clip: pòster del servidor o, mentre no n'hi ha, la de YouTube. */
export function MiniaturaClip({
  posterUrl,
  youtubeId,
  className = "",
  aspect = "aspect-video",
  children,
}: {
  posterUrl: string | null;
  youtubeId: string;
  className?: string;
  aspect?: string;
  children?: React.ReactNode;
}) {
  const [intent, setIntent] = useState(0);
  const fonts = [posterUrl, youtubeId ? miniaturaUrl(youtubeId) : null].filter(Boolean) as string[];
  const src = fonts[intent];
  return (
    <span className={`relative block overflow-hidden bg-slate-200 shrink-0 ${aspect} ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setIntent((i) => i + 1)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-slate-400">
          <Video size={18} aria-hidden />
        </span>
      )}
      {children}
    </span>
  );
}

/** Rectangle que dibuixa la proporció d'un format (icona). */
export function IconaFormat({ format, className = "" }: { format: FormatClip; className?: string }) {
  const mida: Record<FormatClip, string> = { "9:16": "w-[8px] h-[14px]", "1:1": "w-[12px] h-[12px]", "4:5": "w-[10px] h-[12px]", "16:9": "w-[14px] h-[8px]" };
  return <span aria-hidden className={`inline-block border-[1.5px] border-current rounded-[2px] shrink-0 ${mida[format]} ${className}`} />;
}

export function XipFormat({ format, fosc = false, className = "" }: { format: FormatClip; fosc?: boolean; className?: string }) {
  return (
    <span
      title={FORMATS[format].label}
      className={`inline-flex items-center gap-4 h-[20px] px-6 rounded-[5px] border text-[10px] font-semibold tabular-nums ${
        fosc ? "border-slate-700 bg-slate-800 text-slate-300" : "border-border bg-background text-text-secondary"
      } ${className}`}
    >
      <IconaFormat format={format} className="scale-[0.8]" />
      {format}
    </span>
  );
}

/** Diàleg de confirmació per a accions destructives (estil clar, per sobre de tot). */
export function ConfirmaDialog({
  open,
  title,
  text,
  confirmLabel = "Elimina",
  cancelLabel = "Cancel·la",
  danger = true,
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} width={440}>
      {text && <div className="text-[13px] text-text-secondary leading-relaxed">{text}</div>}
      <div className="flex flex-wrap justify-end gap-8 mt-18">
        <ActionButton variant="secondary" onClick={onClose}>
          {cancelLabel}
        </ActionButton>
        <ActionButton variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm} autoFocus>
          {confirmLabel}
        </ActionButton>
      </div>
    </Modal>
  );
}
