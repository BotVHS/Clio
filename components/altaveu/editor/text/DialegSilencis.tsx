"use client";

/**
 * A2 · Treu silencis: llindar (dB), durada mínima i marge, amb la
 * previsualització dels trams que es trauran sobre l'ona de cada clip de la
 * pista principal (o dels clips seleccionats).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { tramsDeSilencis, treuTrams } from "@/lib/altaveu/accions";
import { pistaPrincipal, trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { SILENCIS_DEFECTE, detectaSilencis, type OpcionsSilencis } from "@/lib/altaveu/text/silencis";
import type { Ona } from "../dades";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import { BotoPrimari, BotoText, Fila, Lliscador } from "../ui";
import { DialegP1 } from "./ui-text";

const CLAU_PREFS = "altaveu:p1:silencis";

function prefsInicials(): OpcionsSilencis {
  try {
    const d = JSON.parse(localStorage.getItem(CLAU_PREFS) ?? "null") as Partial<OpcionsSilencis> | null;
    return { ...SILENCIS_DEFECTE, ...(d ?? {}) };
  } catch {
    return SILENCIS_DEFECTE;
  }
}

export function DialegSilencis({ onTanca }: { onTanca: () => void }) {
  const { e, ed, recursos, dades, seleccio, avisa } = useEditor();
  const [op, setOp] = useState<OpcionsSilencis>(prefsInicials);
  const [ones, setOnes] = useState<Map<string, Ona | null>>(new Map());

  // Clips objectiu: els seleccionats amb àudio o, si no n'hi ha, tota la principal
  const clips = useMemo((): Clip[] => {
    const sel = seleccio.map((id) => trobaClip(e, id)?.clip).filter((c): c is Clip => !!c && (c.tipus === "video" || c.tipus === "audio"));
    return sel.length ? sel : ((pistaPrincipal(e)?.clips ?? []) as Clip[]).filter((c) => c.tipus === "video" || c.tipus === "audio");
  }, [e, seleccio]);
  const idsRecursos = useMemo(() => Array.from(new Set(clips.map((c) => ("recursId" in c ? c.recursId : null)).filter((x): x is string => !!x))), [clips]);

  useEffect(() => {
    let viu = true;
    for (const id of idsRecursos) {
      const r = recursos.get(id);
      if (!r) continue;
      void dades.ona(r).then((o) => viu && setOnes((m) => new Map(m).set(id, o)));
    }
    return () => {
      viu = false;
    };
  }, [idsRecursos, recursos, dades]);

  const silencis = useMemo(() => {
    const out: Record<string, Array<[number, number]>> = {};
    ones.forEach((o, id) => {
      if (o) out[id] = detectaSilencis(o, op, recursos.get(id)?.fitxerOffset ?? 0);
    });
    return out;
  }, [ones, op, recursos]);
  const trams = useMemo(() => tramsDeSilencis(e, silencis, clips.map((c) => c.id)), [e, silencis, clips]);
  const n = Object.values(trams).reduce((s, x) => s + x.length, 0);
  const estalvi = clips.reduce((s, c) => s + (trams[c.id] ?? []).reduce((a, [x, y]) => a + (y - x) / ("velocitat" in c ? c.velocitat || 1 : 1), 0), 0);
  const carregant = idsRecursos.some((id) => !ones.has(id));
  const senseOna = idsRecursos.filter((id) => ones.has(id) && !ones.get(id)).length;

  const canvia = (c: Partial<OpcionsSilencis>) => {
    const nou = { ...op, ...c };
    setOp(nou);
    try {
      localStorage.setItem(CLAU_PREFS, JSON.stringify(nou));
    } catch {
      /* sense localStorage */
    }
  };

  const aplica = () => {
    ed.canvia(`Treu ${n} silencis`, (x) => treuTrams(x, trams));
    avisa(`−${formatTC(estalvi)}`);
    onTanca();
  };

  return (
    <DialegP1
      titol="Treu silencis"
      onTanca={onTanca}
      peu={
        <>
          <BotoText onClick={onTanca}>Cancel·la</BotoText>
          <BotoPrimari onClick={aplica} disabled={!n}>
            {n ? `Treu ${n} trams` : "Cap tram"}
          </BotoPrimari>
        </>
      }
    >
      <div className="px-12 py-8">
        <Fila etiqueta="Llindar">
          <Lliscador label="Llindar" valor={op.llindarDb} min={-60} max={-15} pas={1} decimals={0} unitat="dB" onChange={(v) => canvia({ llindarDb: v })} />
        </Fila>
        <Fila etiqueta="Durada mínima">
          <Lliscador label="Durada mínima" valor={op.minDurada} min={0.2} max={3} pas={0.05} unitat="s" onChange={(v) => canvia({ minDurada: v })} />
        </Fila>
        <Fila etiqueta="Marge">
          <Lliscador label="Marge" valor={op.marge} min={0} max={0.5} pas={0.01} unitat="s" onChange={(v) => canvia({ marge: v })} />
        </Fila>
      </div>
      <div className="px-12 pb-12 space-y-6">
        <p className="font-mono text-[11px] text-studio-text-3">
          {carregant ? "Carregant l'ona…" : `${n} trams · −${formatTC(estalvi)}`}
          {senseOna > 0 && ` · ${senseOna} sense ona`}
        </p>
        {clips.map((c) =>
          c.tipus === "video" || c.tipus === "audio" ? <OnaClip key={c.id} clip={c} ona={c.recursId ? ones.get(c.recursId) ?? null : null} offset={c.recursId ? recursos.get(c.recursId)?.fitxerOffset ?? 0 : 0} trams={trams[c.id] ?? []} llindarDb={op.llindarDb} /> : null,
        )}
      </div>
    </DialegP1>
  );
}

function OnaClip({ clip, ona, offset, trams, llindarDb }: { clip: Extract<Clip, { tipus: "video" | "audio" }>; ona: Ona | null; offset: number; trams: Array<[number, number]>; llindarDb: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const a = clip.entrada;
    const d = Math.max(0.001, clip.sortida - clip.entrada);
    const x = (t: number) => ((t - a) / d) * w;
    g.fillStyle = "rgba(229,72,77,0.28)";
    for (const [s, f] of trams) g.fillRect(x(s), 0, Math.max(1, x(f) - x(s)), h);
    if (ona) {
      g.fillStyle = "#858585";
      for (let px = 0; px < w; px++) {
        const t0 = a + (px / w) * d - offset;
        const t1 = a + ((px + 1) / w) * d - offset;
        let m = 0;
        for (let i = Math.floor(t0 * ona.hz); i <= Math.floor(t1 * ona.hz); i++) m = Math.max(m, ona.pics[i] ?? 0);
        const y = (m / 127) * (h - 2);
        g.fillRect(px, (h - y) / 2, 1, Math.max(1, y));
      }
      const yl = (Math.pow(10, llindarDb / 20) * (h - 2)) / 2;
      g.fillStyle = "rgba(76,139,217,0.6)";
      g.fillRect(0, h / 2 - yl, w, 1);
      g.fillRect(0, h / 2 + yl, w, 1);
    }
  }, [clip, ona, offset, trams, llindarDb]);
  return (
    <div>
      <div className="flex items-center gap-6 text-[11px] text-studio-text-2">
        <span className="truncate flex-1">{clip.nom ?? "Clip"}</span>
        <span className="font-mono text-studio-text-3">{trams.length}</span>
      </div>
      <canvas ref={ref} className="w-full h-28 bg-studio-0 rounded-[2px]" aria-hidden />
    </div>
  );
}
