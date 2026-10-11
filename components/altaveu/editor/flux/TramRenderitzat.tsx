"use client";

/**
 * Altaveu v3 (F13, F14; P6) — RENDIMENT de la previsualització.
 *   F14 previsualització renderitzada de trams complexos: el servidor renderitza
 *       el tram (selecció o 5 s des del capçal) a la resolució del proxy amb el
 *       mateix motor que l'exportació (POST …/previsualitzacio/tram) i el visor
 *       reprodueix aquest fitxer sincronitzat amb el capçal mentre és dins del
 *       tram. Qualsevol edició que canviï el render (clauRender) l'invalida.
 *   F13 mode rendiment: preferència per usuari (proxys de 360p, llenç a
 *       resolució reduïda, efectes cars desactivats a la previsualització).
 */

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { clauRender } from "@/lib/altaveu/edicio";
import { configuraRendiment, rendimentActiu } from "@/lib/altaveu/expansors/rendiment";
import { carregaPreferencies, usePreferencies } from "./preferencies";
import type { CtxOrdre } from "../registre/tipus";
import { useEditor, useEstatReproductor, useTemps } from "../EditorContext";
import { rangSeleccio } from "./Exportacions";

export interface EstatTram {
  estat: "renderitzant" | "llest" | "error";
  de: number;
  a: number;
  url?: string;
  /** clau local (edició + format) amb què s'ha demanat: si canvia, el tram no és vàlid */
  clauLocal: string;
  projecteId: string;
  error?: string;
}

let tram: EstatTram | null = null;
const oients = new Set<() => void>();
function posa(t: EstatTram | null) {
  tram = t;
  oients.forEach((f) => f());
}
const subscriu = (f: () => void) => {
  oients.add(f);
  return () => oients.delete(f);
};
export function useTram(): EstatTram | null {
  return useSyncExternalStore(subscriu, () => tram, () => null);
}
export function descartaTram(): void {
  posa(null);
}

/** Ordre «Renderitza el tram» (F14) */
export async function renderitzaTramOrdre({ c }: CtxOrdre): Promise<void> {
  if (c.dades.mode !== "api") {
    c.avisa("No disponible en mode de demostració", "error");
    return;
  }
  const r = rangSeleccio(c.e, c.seleccio) ?? { de: c.rep.t, a: Math.min(c.rep.durada, c.rep.t + 5) };
  const a = Math.min(r.a, r.de + 30);
  if (a - r.de < 0.1) return;
  const clauLocal = `${clauRender(c.edicioCompleta, c.format, {})}|${c.sequenciaActiva}`;
  posa({ estat: "renderitzant", de: r.de, a, clauLocal, projecteId: c.projecte.id });
  try {
    const revisio = await c.ed.desaAra();
    const res = await fetch(`/api/altaveu/projectes/${encodeURIComponent(c.projecte.id)}/previsualitzacio/tram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisio, format: c.format, de: r.de, a, ...(c.sequenciaActiva !== "principal" ? { sequenciaId: c.sequenciaActiva } : {}) }),
    });
    const d = (await res.json().catch(() => null)) as { url?: string; de?: number; a?: number; error?: string } | null;
    if (!res.ok || !d?.url) throw new Error(d?.error ?? "No s'ha pogut renderitzar el tram");
    if (tram?.clauLocal !== clauLocal) return; // s'ha editat mentrestant
    posa({ estat: "llest", de: d.de ?? r.de, a: d.a ?? a, url: d.url, clauLocal, projecteId: c.projecte.id });
    c.avisa("Tram renderitzat: es reprodueix el render del servidor");
    c.rep.seek(d.de ?? r.de);
  } catch (err) {
    posa({ estat: "error", de: r.de, a, clauLocal, projecteId: c.projecte.id, error: err instanceof Error ? err.message : "Error" });
    c.avisa(err instanceof Error ? err.message : "No s'ha pogut renderitzar el tram", "error");
  }
}

/** Capa del visor: reprodueix el tram renderitzat sobre el llenç mentre el capçal hi és dins */
export function CapaTram(p: { k: number; w: number; h: number }) {
  const t = useTram();
  return t ? <CapaTramActiu {...p} t={t} /> : null;
}

function CapaTramActiu({ k, w, h, t }: { k: number; w: number; h: number; t: EstatTram }) {
  const c = useEditor();
  const temps = useTemps(c.rep, 30);
  const estat = useEstatReproductor(c.rep);
  const video = useRef<HTMLVideoElement>(null);
  const clauLocal = useMemo(() => `${clauRender(c.edicioCompleta, c.format, {})}|${c.sequenciaActiva}`, [c.edicioCompleta, c.format, c.sequenciaActiva]);
  const valid = t.projecteId === c.projecte.id && t.clauLocal === clauLocal;

  // Invalidació en editar
  useEffect(() => {
    if (t.projecteId === c.projecte.id && t.clauLocal !== clauLocal && t.estat !== "error") posa(null);
  }, [t, clauLocal, c.projecte.id]);

  const dins = valid && t.estat === "llest" && temps >= t.de - 1e-3 && temps < t.a;
  useEffect(() => {
    const v = video.current;
    if (!v || !dins) return;
    const objectiu = temps - t.de;
    if (estat.reproduint && estat.rate > 0) {
      v.playbackRate = Math.min(4, Math.max(0.25, estat.rate));
      if (Math.abs(v.currentTime - objectiu) > 0.15) v.currentTime = objectiu;
      if (v.paused) v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - objectiu) > 1 / 60) v.currentTime = objectiu;
    }
  }, [dins, temps, estat.reproduint, estat.rate, t]);

  if (!valid) return null;
  return (
    <>
      {t.estat === "llest" && t.url && (
        <video ref={video} src={t.url} muted playsInline preload="auto" className="absolute left-0 top-0 pointer-events-none" style={{ width: w * k, height: h * k, visibility: dins ? "visible" : "hidden" }} aria-hidden />
      )}
      <div className="absolute right-6 top-6 flex items-center gap-4 h-20 pl-6 pr-2 rounded-[3px] bg-black/60 text-[10px] text-white" role="status">
        {t.estat === "renderitzant" ? "Renderitzant el tram…" : t.estat === "error" ? "Error en el tram" : dins ? "Render del servidor" : "Tram renderitzat"}
        <button type="button" aria-label="Descarta el tram renderitzat" onClick={descartaTram} className="w-16 h-16 inline-flex items-center justify-center rounded-[2px] hover:bg-white/20 pointer-events-auto">
          <X size={10} aria-hidden />
        </button>
      </div>
    </>
  );
}

/**
 * F13: aplica el mode rendiment (preferència) al motor: l'expansor de
 * previsualització «rendiment» desactiva els efectes cars i el Reproductor es
 * torna a expandir. Capa invisible del visor (sempre muntada amb l'editor).
 */
export function SincronitzaRendiment() {
  const c = useEditor();
  const actiu = usePreferencies().modeRendiment;
  useEffect(() => {
    void carregaPreferencies();
  }, []);
  useEffect(() => {
    if (rendimentActiu() === actiu) return;
    configuraRendiment(actiu);
    c.rep.setRecursos(c.metes);
  }, [actiu, c.rep, c.metes]);
  return null;
}
