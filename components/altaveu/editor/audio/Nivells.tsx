"use client";

/**
 * D3, D6 — vúmetres i mesurador de sonoritat de l'editor. Llegeixen el graf de
 * mescla de la previsualització (`grafMesclaActiu`) amb requestAnimationFrame
 * limitat (~15 Hz) mentre el component és muntat.
 */

import { useEffect, useState } from "react";
import { textLufs } from "@/lib/altaveu/audio/lufs";
import { grafMesclaActiu, type NivellCanal } from "../../motor/audio/GrafMescla";
import type { LecturaSonoritat } from "../../motor/audio/Mesurador";

type Nivells = ReturnType<NonNullable<ReturnType<typeof grafMesclaActiu>>["nivells"]>;

/** Llegeix periòdicament nivells i sonoritat (null si l'àudio encara no s'ha activat) */
export function useMesures(ambSonoritat: boolean): { nivells: Nivells | null; sonoritat: LecturaSonoritat | null } {
  const [m, setM] = useState<{ nivells: Nivells | null; sonoritat: LecturaSonoritat | null }>({ nivells: null, sonoritat: null });
  useEffect(() => {
    let raf = 0;
    let ultim = 0;
    const pas = (t: number) => {
      raf = requestAnimationFrame(pas);
      if (t - ultim < 66) return;
      ultim = t;
      const g = grafMesclaActiu();
      if (!g) return;
      setM({ nivells: g.nivells(), sonoritat: ambSonoritat ? g.sonoritat() : null });
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [ambSonoritat]);
  return m;
}

const MIN_DB = -60;
const fraccio = (db: number) => Math.max(0, Math.min(1, (db - MIN_DB) / -MIN_DB));

/** Vúmetre vertical (pic + RMS), escala −60..0 dBFS */
export function Vumetre({ n, alcada = 120, label }: { n: NivellCanal | undefined; alcada?: number; label: string }) {
  const pic = n?.pic ?? -Infinity;
  const rms = n?.rms ?? -Infinity;
  return (
    <div className="relative w-[6px] bg-studio-0 rounded-[1px] overflow-hidden" style={{ height: alcada }} role="meter" aria-label={label} aria-valuemin={MIN_DB} aria-valuemax={0} aria-valuenow={Number.isFinite(pic) ? Math.round(pic) : MIN_DB}>
      <div className="absolute bottom-0 left-0 right-0 bg-[#7FA597]" style={{ height: `${fraccio(rms) * 100}%` }} />
      <div className={`absolute left-0 right-0 h-[2px] ${pic > -1 ? "bg-danger" : "bg-studio-text-2"}`} style={{ bottom: `calc(${fraccio(pic) * 100}% - 1px)` }} />
    </div>
  );
}

/** Lectura compacta de sonoritat (LUFS M/S/I, LRA, pic real) amb l'objectiu */
export function LecturaLufs({ s, objectiu, picMaxim }: { s: LecturaSonoritat | null; objectiu?: number | null; picMaxim?: number | null }) {
  if (!s) return <p className="text-[11px] text-studio-text-3">Reprodueix per mesurar.</p>;
  const picAlt = Number.isFinite(s.picReal) && s.picReal > (picMaxim ?? -1);
  const cel = (et: string, v: string, avis = false, title?: string) => (
    <div className="min-w-0" title={title}>
      <div className="text-[10px] text-studio-text-3">{et}</div>
      <div className={`font-mono tabular-nums text-[12px] ${avis ? "text-warn" : "text-studio-text"}`}>{v}</div>
    </div>
  );
  return (
    <div className="grid grid-cols-5 gap-x-6" aria-live="off">
      {cel("Moment.", textLufs(s.momentani), false, "Sonoritat momentània (400 ms), LUFS")}
      {cel("Curt", textLufs(s.curt), false, "Sonoritat a curt termini (3 s), LUFS")}
      {cel("Integrat", textLufs(s.integrat), false, objectiu != null ? `Integrat des de l'inici de la reproducció (objectiu ${objectiu} LUFS)` : "Integrat, LUFS")}
      {cel("LRA", textLufs(s.lra), false, "Rang de sonoritat, LU")}
      {cel("Pic real", textLufs(s.picReal), picAlt, `Pic real màxim, dBTP${s.mode === "reserva" ? " (aproximat: sense AudioWorklet)" : ""}`)}
      {objectiu != null && Number.isFinite(s.integrat) && (
        <p className="col-span-5 pt-4 font-mono text-[11px] text-studio-text-3" title="Guany aproximat que aplicarà la normalització de l'exportació">
          exportació {objectiu} LUFS · {objectiu - s.integrat >= 0 ? "+" : "−"}
          {Math.abs(objectiu - s.integrat).toFixed(1).replace(".", ",")} dB
        </p>
      )}
    </div>
  );
}
