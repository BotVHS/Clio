"use client";

/**
 * Peces compartides de les pantalles clares d'Altaveu (projectes, exportacions,
 * marca): miniatura, estat (punt + text), formats de temps i diàleg de
 * confirmació. Direcció visual: docs/altaveu/revisio-ui.md §2.6 i §3.3.
 */

import { useState } from "react";
import { MoreHorizontal, RotateCw } from "lucide-react";
import { ActionButton, Modal, Popover } from "@/components/municipi/tauler/ui";
import { PUNT, TEXT, type EstatVisual } from "./estats";

// ─── Temps (un sol format a tota la secció) ───────────────────────────────────

/** Durades a llistes: `m:ss` («0:46», «12:05»; amb hores, «1:02:03»). */
export function formatDurada(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "–";
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Referència a l'origen: `h:mm:ss` («0:30:22»). */
export function formatHms(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "–";
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** «ara», «fa 5 min», «fa 17 h», «fa 3 d», «12 de set.» */
export function formatFa(iso: string | null | undefined, ara = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (ara - t) / 1000);
  if (s < 60) return "ara";
  if (s < 3600) return `fa ${Math.floor(s / 60)} min`;
  if (s < 86400) return `fa ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `fa ${Math.floor(s / 86400)} d`;
  return new Date(t).toLocaleDateString("ca", { day: "numeric", month: "short" });
}

/** Mida en MB amb coma decimal. */
export function formatMida(bytes: number | null | undefined): string {
  if (!bytes) return "";
  const mb = bytes / 1024 ** 2;
  return `${mb.toLocaleString("ca", { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

export function formatData(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("ca", { month: "short", year: "numeric" }) : "";
}

// ─── Miniatura ────────────────────────────────────────────────────────────────

/** Miniatura 16:9 de 64 px amb la durada a baix a la dreta. Sense icona mentre no n'hi ha. */
export function Miniatura({ src, durada, className = "w-[64px]" }: { src: string | null | undefined; durada?: number | null; className?: string }) {
  const [error, setError] = useState(false);
  return (
    <span className={`relative block shrink-0 aspect-video rounded-[4px] overflow-hidden bg-slate-100 ${className}`}>
      {src && !error && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setError(true)} className="absolute inset-0 w-full h-full object-cover" />
      )}
      {durada != null && durada > 0 && (
        <span className="absolute right-[2px] bottom-[2px] px-[3px] rounded-[2px] bg-black/70 text-white font-mono tabular-nums text-[10px] leading-[14px]">{formatDurada(durada)}</span>
      )}
    </span>
  );
}

// ─── Estat ────────────────────────────────────────────────────────────────────

/** Barra de progrés de 2 px (sense animació: el número que canvia ja és el senyal). */
export function Barra({ valor, className = "w-[64px]" }: { valor: number | null; className?: string }) {
  const v = valor == null ? null : Math.max(0, Math.min(100, valor));
  return (
    <span
      className={`block h-[2px] bg-slate-200 overflow-hidden ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v ?? undefined}
    >
      <span className="block h-full bg-brand transition-[width] duration-500 motion-reduce:transition-none" style={{ width: v == null ? "15%" : `${v}%` }} />
    </span>
  );
}

/** Punt de 6 px + text de 12 px; en curs, percentatge mono i barra de 2 px. */
export function EstatPunt({ estat, ambBarra = true, onReintenta }: { estat: EstatVisual; ambBarra?: boolean; onReintenta?: () => void }) {
  return (
    <span className="flex items-center gap-6 min-w-0 text-[12px]" title={estat.detall ?? undefined}>
      <span className={`w-[6px] h-[6px] rounded-full shrink-0 ${PUNT[estat.nivell]}`} aria-hidden />
      <span className={`shrink-0 ${estat.destacat ? "font-medium text-text-primary" : TEXT[estat.nivell]}`}>{estat.text}</span>
      {estat.nivell === "curs" && estat.progres != null && <span className="font-mono tabular-nums text-text-secondary shrink-0">{Math.round(estat.progres)} %</span>}
      {estat.nivell === "curs" && ambBarra && <Barra valor={estat.progres} className="w-[48px] shrink-0" />}
      {estat.error && (
        <span className="truncate text-red-700" title={estat.detall ?? estat.error}>
          {estat.error}
        </span>
      )}
      {estat.nivell === "error" && onReintenta && (
        // Icona: el text «Torna-ho a provar» deixava el motiu de l'error en «N…» (també és al menú ···)
        <button
          type="button"
          aria-label="Torna-ho a provar"
          title="Torna-ho a provar"
          onClick={(ev) => (ev.stopPropagation(), onReintenta())}
          className="shrink-0 w-[24px] h-[24px] -my-4 inline-flex items-center justify-center rounded-[4px] text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [@media(pointer:coarse)]:w-[32px] [@media(pointer:coarse)]:h-[32px]"
        >
          <RotateCw size={13} aria-hidden />
        </button>
      )}
    </span>
  );
}

// ─── Menú «···» ───────────────────────────────────────────────────────────────

export interface ItemMenu {
  label: string;
  onClick: () => void;
  perill?: boolean;
  disabled?: boolean;
}

export function MenuFila({ items, label = "Més accions" }: { items: ItemMenu[]; label?: string }) {
  const visibles = items.filter(Boolean);
  if (!visibles.length) return <span className="w-[28px]" />;
  return (
    <Popover
      align="right"
      width={200}
      trigger={(open, toggle) => (
        <button
          type="button"
          aria-label={label}
          title={label}
          aria-expanded={open}
          onClick={(ev) => (ev.stopPropagation(), toggle())}
          className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[4px] text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [@media(pointer:coarse)]:w-[40px] [@media(pointer:coarse)]:h-[40px]"
        >
          <MoreHorizontal size={16} aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <div role="menu" className="py-2" onClick={(ev) => ev.stopPropagation()}>
          {visibles.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                close();
                it.onClick();
              }}
              className={`w-full h-[28px] px-8 rounded-[4px] text-left text-[13px] disabled:opacity-40 ${it.perill ? "text-red-700 hover:bg-red-50" : "text-text-primary hover:bg-background"}`}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

// ─── Confirmació ──────────────────────────────────────────────────────────────

export function ConfirmaDialog({
  open,
  title,
  text,
  confirmLabel = "Elimina",
  danger = true,
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  text?: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} width={420}>
      {text && <div className="text-[13px] text-text-secondary">{text}</div>}
      <div className="flex justify-end gap-8 mt-16">
        <ActionButton variant="secondary" size="bar" onClick={onClose}>
          Cancel·la
        </ActionButton>
        <ActionButton variant={danger ? "danger" : "primary"} size="bar" loading={loading} onClick={onConfirm} autoFocus>
          {confirmLabel}
        </ActionButton>
      </div>
    </Modal>
  );
}

// ─── Pestanyes de filtre (subratllades, amb comptador mono) ───────────────────

export function PestanyesFiltre<T extends string>({
  valor,
  opcions,
  onChange,
  label,
}: {
  valor: T;
  opcions: Array<{ id: T; label: string; n?: number; error?: boolean }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-16 overflow-x-auto hide-scrollbar">
      {opcions.map((o) => {
        const on = o.id === valor;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.id)}
            className={`relative h-[32px] inline-flex items-center gap-5 whitespace-nowrap text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[2px] ${
              on ? "font-semibold text-text-primary" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {o.label}
            {o.n != null && <span className={`font-mono tabular-nums text-[11px] ${o.error && o.n > 0 ? "text-red-700" : "text-text-tertiary"}`}>{o.n}</span>}
            {on && <span className="absolute left-0 right-0 -bottom-px h-[2px] bg-brand" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
