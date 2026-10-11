"use client";

/**
 * Peces comunes de Mitjans: tema (fosc a l'editor, clar a la biblioteca),
 * miniatura amb sprite en passar-hi el ratolí, fila d'un recurs arrossegable i
 * format de temps. Direcció visual: docs/altaveu/revisio-ui.md §2 (silenci per
 * defecte, números en mono, estat = punt + text, sense pastilles).
 */

import { useState } from "react";
import { AudioLines, Image as ImageIcon, Plus, RotateCw, Video } from "lucide-react";
import type { RecursResum } from "@/lib/altaveu/api";
import { recursActiu, type TipusRecurs } from "@/lib/altaveu/base";
import { PUNT } from "../exportacions/estats";
import { estatRecurs, etiquetaOrigen } from "./api";
import { MIME_RECURS, type DragRecurs } from "./tipus";

export type Tema = "fosc" | "clar";

export const TEMA = {
  fosc: {
    text: "text-studio-text",
    text2: "text-studio-text-2",
    text3: "text-studio-text-3",
    fons: "bg-studio-1",
    linia: "border-studio-line",
    divisio: "divide-studio-line",
    fila: "hover:bg-studio-3",
    camp: "h-[24px] px-6 bg-studio-3 border border-studio-line-strong rounded-[4px] text-[12px] text-studio-text placeholder:text-studio-mute focus:outline-none focus:border-accent",
    boto: "inline-flex items-center justify-center gap-4 h-[24px] px-8 rounded-[4px] text-[12px] text-studio-text bg-studio-3 hover:bg-studio-4 disabled:opacity-40",
    primari: "inline-flex items-center justify-center gap-4 h-[24px] px-8 rounded-[4px] text-[12px] font-medium text-white bg-accent-fill hover:bg-accent-fill-hover disabled:opacity-40",
    icona: "inline-flex items-center justify-center w-[24px] h-[24px] rounded-[4px] text-studio-text-2 hover:text-studio-text hover:bg-studio-4 disabled:opacity-40",
    focus: "focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent focus-visible:outline-offset-1",
    mini: "bg-studio-3",
    barra: "bg-accent",
    error: "text-danger",
    zona: "border border-dashed border-studio-line-strong hover:border-accent rounded-[4px]",
  },
  clar: {
    text: "text-text-primary",
    text2: "text-text-secondary",
    text3: "text-text-tertiary",
    fons: "bg-surface",
    linia: "border-border",
    divisio: "divide-border",
    fila: "hover:bg-background",
    camp: "h-[32px] px-8 bg-surface border border-border rounded-small text-[13px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-brand/60",
    boto: "inline-flex items-center justify-center gap-6 h-[32px] px-10 rounded-small text-[13px] font-medium text-text-primary bg-surface border border-border hover:bg-background disabled:opacity-40",
    primari: "inline-flex items-center justify-center gap-6 h-[32px] px-12 rounded-small text-[13px] font-medium text-white bg-brand hover:bg-brand-hover disabled:opacity-40",
    icona: "inline-flex items-center justify-center w-[28px] h-[28px] rounded-[4px] text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-40",
    focus: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
    mini: "bg-slate-100",
    barra: "bg-brand",
    error: "text-red-700",
    zona: "border border-dashed border-border hover:border-brand/60 rounded-card",
  },
} as const;

// ─── Temps ────────────────────────────────────────────────────────────────────

/** Durada a llistes: «0:46», «1:02:03». */
export function durada(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Referència a l'origen: «0:30:22». */
export function hms(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** «1:23», «83», «0:30:22», «1:23,4» → segons */
export function llegeixTemps(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function mida(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} kB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0).replace(".", ",")} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
}

// ─── Arrossegament ────────────────────────────────────────────────────────────

export function iniciaDrag(e: React.DragEvent, d: DragRecurs): void {
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData(MIME_RECURS, JSON.stringify(d));
  if (d.nom) e.dataTransfer.setData("text/plain", d.nom);
}

// ─── Miniatura amb sprite ─────────────────────────────────────────────────────

/** Mateixos paràmetres que la preparació (lib/altaveu/preparacio/ffmpeg.ts: parametresSprite). */
function geometriaSprite(d: number, amplada: number | null, alcada: number | null) {
  let interval = d <= 60 ? 1 : 2;
  while (Math.ceil(d / interval) > 400) interval *= 2;
  const n = Math.max(1, Math.ceil(d / interval));
  const columnes = Math.min(20, n);
  const ch = 90;
  const cw = amplada && alcada ? Math.max(2, Math.round((ch * amplada) / alcada / 2) * 2) : 160;
  return { interval, n, columnes, files: Math.ceil(n / columnes), cw, ch };
}

const ICONA: Record<TipusRecurs, React.ElementType> = { VIDEO: Video, AUDIO: AudioLines, IMATGE: ImageIcon };

export function MiniaturaRecurs({ r, tema, className = "w-[56px]" }: { r: Pick<RecursResum, "tipus" | "posterUrl" | "spriteUrl" | "durada" | "amplada" | "alcada">; tema: Tema; className?: string }) {
  const [error, setError] = useState(false);
  const [punter, setPunter] = useState<{ f: number; w: number; h: number } | null>(null);
  const t = TEMA[tema];
  const Icona = ICONA[r.tipus] ?? Video;
  const g = r.spriteUrl && r.durada ? geometriaSprite(r.durada, r.amplada, r.alcada) : null;
  let estilSprite: React.CSSProperties | null = null;
  if (g && punter) {
    const { w, h } = punter;
    const i = Math.min(g.n - 1, Math.floor(punter.f * g.n));
    const escala = Math.max(w / g.cw, h / g.ch);
    estilSprite = {
      backgroundImage: `url(${r.spriteUrl})`,
      backgroundSize: `${g.columnes * g.cw * escala}px ${g.files * g.ch * escala}px`,
      backgroundPosition: `${-(i % g.columnes) * g.cw * escala + (w - g.cw * escala) / 2}px ${-Math.floor(i / g.columnes) * g.ch * escala + (h - g.ch * escala) / 2}px`,
    };
  }
  return (
    <span
      className={`relative block shrink-0 aspect-video rounded-[2px] overflow-hidden ${t.mini} ${className}`}
      onMouseMove={
        g
          ? (e) => {
              const el = e.currentTarget;
              const f = Math.min(0.999, Math.max(0, (e.clientX - el.getBoundingClientRect().left) / el.clientWidth));
              setPunter({ f, w: el.clientWidth, h: el.clientHeight });
            }
          : undefined
      }
      onMouseLeave={g ? () => setPunter(null) : undefined}
    >
      {r.posterUrl && !error ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.posterUrl} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setError(true)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className={`absolute inset-0 flex items-center justify-center ${tema === "fosc" ? "text-studio-mute" : "text-slate-300"}`} aria-hidden>
          <Icona size={14} strokeWidth={1.75} />
        </span>
      )}
      {estilSprite && <span className="absolute inset-0 bg-no-repeat" style={estilSprite} aria-hidden />}
    </span>
  );
}

// ─── Fila d'un recurs ─────────────────────────────────────────────────────────

export function EstatRecurs({ r, tema, onReintenta }: { r: Pick<RecursResum, "estat" | "progres" | "posicioCua" | "error" | "fase">; tema: Tema; onReintenta?: () => void }) {
  const e = estatRecurs(r);
  const t = TEMA[tema];
  if (!e.text && !e.error) return null;
  const punt = tema === "fosc" ? { curs: "bg-accent", error: "bg-danger", neutre: "bg-studio-mute" }[e.nivell] : PUNT[e.nivell];
  return (
    <span className={`flex items-center gap-4 min-w-0 text-[11px] ${t.text2}`} title={e.detall ?? undefined}>
      <span className={`w-[6px] h-[6px] rounded-full shrink-0 ${punt}`} aria-hidden />
      <span className="shrink-0">{e.text}</span>
      {e.nivell === "curs" && e.progres != null && <span className="font-mono tabular-nums shrink-0">{Math.round(e.progres)} %</span>}
      {e.error && <span className={`truncate ${e.nivell === "error" ? t.error : ""}`}>{e.error}</span>}
      {e.nivell === "error" && onReintenta && (
        <button
          type="button"
          aria-label="Torna-ho a provar"
          title="Torna-ho a provar"
          onClick={(ev) => (ev.stopPropagation(), onReintenta())}
          className={`shrink-0 w-[22px] h-[22px] -my-4 inline-flex items-center justify-center rounded-[4px] ${tema === "fosc" ? "text-accent hover:bg-studio-4 focus-visible:ring-accent" : "text-brand hover:bg-brand-light focus-visible:ring-brand/40"} focus-visible:outline-none focus-visible:ring-2 [@media(pointer:coarse)]:w-[32px] [@media(pointer:coarse)]:h-[32px]`}
        >
          <RotateCw size={12} aria-hidden />
        </button>
      )}
    </span>
  );
}

/**
 * Fila compacta d'un recurs (panell de l'editor): miniatura, nom, tipus i
 * durada en mono, estat només si cal. Arrossegable cap a la línia de temps
 * (`application/x-altaveu-recurs`) i «+» per afegir-lo al capçal.
 */
export function FilaRecurs({
  r,
  tema,
  onAfegeix,
  onReintenta,
  afegint,
  extra,
}: {
  r: RecursResum;
  tema: Tema;
  onAfegeix?: () => void;
  onReintenta?: () => void;
  afegint?: boolean;
  extra?: React.ReactNode;
}) {
  const t = TEMA[tema];
  const arrossegable = r.estat !== "ERROR" && r.estat !== "CANCELLAT";
  return (
    <li
      draggable={arrossegable}
      onDragStart={arrossegable ? (e) => iniciaDrag(e, { recursId: r.id, tipus: r.tipus, durada: r.durada, nom: r.nom }) : undefined}
      onDoubleClick={onAfegeix}
      className={`group flex items-center gap-8 px-8 py-4 min-h-[40px] ${t.fila} ${arrossegable ? "cursor-grab active:cursor-grabbing" : ""}`}
      title={arrossegable ? "Arrossega-ho a la línia de temps" : undefined}
    >
      <MiniaturaRecurs r={r} tema={tema} className="w-[48px]" />
      <span className="flex-1 min-w-0">
        <span className={`block truncate text-[12px] ${t.text}`}>{r.nom}</span>
        <span className={`flex items-center gap-6 min-w-0 text-[11px] ${t.text3}`}>
          <span className="shrink-0">{etiquetaOrigen(r.origenTipus)}</span>
          {r.durada != null && r.tipus !== "IMATGE" && <span className="font-mono tabular-nums shrink-0">{durada(r.durada)}</span>}
          {(recursActiu(r.estat) || r.estat === "ERROR") && <EstatRecurs r={r} tema={tema} onReintenta={onReintenta} />}
        </span>
      </span>
      {extra}
      {onAfegeix && (
        <button
          type="button"
          onClick={onAfegeix}
          disabled={afegint || r.estat === "ERROR"}
          aria-label={`Afegeix «${r.nom}» al capçal`}
          title="Afegeix al capçal"
          className={`${t.icona} ${t.focus} opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100`}
        >
          <Plus size={14} strokeWidth={1.75} />
        </button>
      )}
    </li>
  );
}

/** Missatge buit o d'error d'una pestanya (una línia, sense il·lustracions). */
export function Buit({ tema, children, accio }: { tema: Tema; children: React.ReactNode; accio?: React.ReactNode }) {
  const t = TEMA[tema];
  return (
    <div className={`px-12 py-16 text-[12px] ${t.text3}`}>
      <p>{children}</p>
      {accio && <div className="mt-8">{accio}</div>}
    </div>
  );
}

/** Cerca compacta (mateix estil que els camps del tema). */
export function Cerca({ valor, onChange, placeholder, tema, className = "" }: { valor: string; onChange: (v: string) => void; placeholder: string; tema: Tema; className?: string }) {
  const t = TEMA[tema];
  return <input type="search" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={`${t.camp} ${t.focus} w-full min-w-0 ${className}`} />;
}
