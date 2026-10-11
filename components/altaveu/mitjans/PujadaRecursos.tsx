"use client";

/**
 * Pujada de fitxers a Altaveu (vídeo, àudio, imatge) per trossos, amb el
 * progrés de cada fitxer en una línia (mono) i barra de 2 px. Arrossegar fitxers
 * a la zona o triar-los. Dues pujades alhora com a màxim.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import type { RecursDetall } from "@/lib/altaveu/api";
import { clausMitjans, missatgeError, pujaFitxer } from "./api";
import { TEMA, mida, type Tema } from "./comuns";

export const ACCEPT_MITJANS = "video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska,.mkv,audio/*,.m4a,.flac,image/jpeg,image/png,image/webp,image/gif,image/heic,.heic";

interface Pujada {
  id: string;
  fitxer: File;
  pct: number;
  estat: "espera" | "pujant" | "fet" | "error";
  error?: string;
  ctrl: AbortController;
}

const CONCURRENCIA = 2;

export function PujadaRecursos({
  tema,
  espaiSlug,
  onPujat,
  className = "",
}: {
  tema: Tema;
  /** Àmbit municipal dels recursos pujats */
  espaiSlug?: string | null;
  /** Cada fitxer pujat (el recurs encara es pot estar preparant) */
  onPujat?: (recurs: RecursDetall) => void;
  className?: string;
}) {
  const t = TEMA[tema];
  const qc = useQueryClient();
  const [pujades, setPujades] = useState<Pujada[]>([]);
  const [sobre, setSobre] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const onPujatRef = useRef(onPujat);
  onPujatRef.current = onPujat;

  const actualitza = useCallback((id: string, canvi: Partial<Pujada>) => setPujades((ps) => ps.map((p) => (p.id === id ? { ...p, ...canvi } : p))), []);

  // Bomba: arrenca les pujades en espera fins a la concurrència
  useEffect(() => {
    const enCurs = pujades.filter((p) => p.estat === "pujant").length;
    const seguents = pujades.filter((p) => p.estat === "espera").slice(0, Math.max(0, CONCURRENCIA - enCurs));
    for (const p of seguents) {
      actualitza(p.id, { estat: "pujant" });
      pujaFitxer(p.fitxer, { espaiSlug, signal: p.ctrl.signal, onProgres: (pct) => actualitza(p.id, { pct }) })
        .then(({ recurs }) => {
          actualitza(p.id, { estat: "fet", pct: 100 });
          qc.invalidateQueries({ queryKey: clausMitjans.arrel() });
          onPujatRef.current?.(recurs);
          // Les fetes desapareixen al cap d'una estona
          setTimeout(() => setPujades((ps) => ps.filter((x) => x.id !== p.id)), 4000);
        })
        .catch((e) => {
          if (p.ctrl.signal.aborted) setPujades((ps) => ps.filter((x) => x.id !== p.id));
          else actualitza(p.id, { estat: "error", error: missatgeError(e, "No s'ha pogut pujar") });
        });
    }
  }, [pujades, espaiSlug, actualitza, qc]);

  useEffect(() => () => pujades.forEach((p) => p.estat === "pujant" && p.ctrl.abort()), []); // eslint-disable-line react-hooks/exhaustive-deps

  function afegeix(llista: FileList | File[] | null) {
    if (!llista) return;
    const nous = Array.from(llista).map((fitxer) => ({ id: `${fitxer.name}-${fitxer.size}-${Math.random().toString(36).slice(2, 8)}`, fitxer, pct: 0, estat: "espera" as const, ctrl: new AbortController() }));
    if (nous.length) setPujades((ps) => [...ps, ...nous]);
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setSobre(true);
          }
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          afegeix(e.dataTransfer.files);
        }}
        className={`w-full flex flex-col items-center justify-center gap-4 ${tema === "fosc" ? "py-16" : "py-24"} ${t.zona} ${t.focus} ${sobre ? (tema === "fosc" ? "border-accent bg-studio-2" : "border-brand bg-brand-light/40") : ""}`}
      >
        <Upload size={tema === "fosc" ? 14 : 16} strokeWidth={1.75} className={t.text3} aria-hidden />
        <span className={`text-[12px] ${t.text}`}>Puja fitxers</span>
        <span className={`text-[11px] ${t.text3}`} title="mp4, mov, webm, mkv · mp3, m4a, wav, ogg, flac · jpg, png, webp, gif, heic">
          Vídeo, àudio o imatge · fins a 4 GB
        </span>
      </button>
      <input ref={input} type="file" multiple accept={ACCEPT_MITJANS} className="hidden" onChange={(e) => (afegeix(e.target.files), (e.target.value = ""))} />

      {pujades.length > 0 && (
        <ul className={`mt-8 divide-y ${t.divisio}`} aria-live="polite">
          {pujades.map((p) => (
            <li key={p.id} className="py-6">
              <div className="flex items-center gap-8 min-w-0">
                <span className={`flex-1 min-w-0 truncate text-[12px] ${t.text}`} title={p.fitxer.name}>
                  {p.fitxer.name}
                </span>
                <span className={`shrink-0 font-mono tabular-nums text-[11px] ${p.estat === "error" ? t.error : t.text3}`}>
                  {p.estat === "espera" ? "A la cua" : p.estat === "pujant" ? `${p.pct} %` : p.estat === "fet" ? mida(p.fitxer.size) : "Error"}
                </span>
                {(p.estat === "pujant" || p.estat === "espera" || p.estat === "error") && (
                  <button
                    type="button"
                    aria-label={p.estat === "error" ? "Treu" : "Cancel·la la pujada"}
                    title={p.estat === "error" ? "Treu" : "Cancel·la"}
                    onClick={() => (p.estat === "error" || p.estat === "espera" ? setPujades((ps) => ps.filter((x) => x.id !== p.id)) : p.ctrl.abort())}
                    className={`${t.icona} ${t.focus}`}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              {p.estat === "pujant" && (
                <div className={`mt-4 h-[2px] w-full ${tema === "fosc" ? "bg-studio-3" : "bg-slate-100"}`} role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Pujant ${p.fitxer.name}`}>
                  <div className={`h-full ${t.barra}`} style={{ width: `${p.pct}%` }} />
                </div>
              )}
              {p.error && <p className={`mt-2 text-[11px] ${t.error}`}>{p.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
