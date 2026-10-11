"use client";

/**
 * Continguts dels blocs de la línia de temps: miniatures (sprite), ona d'àudio
 * (canvas), corba de volum (fotogrames clau «volum», arrossegable) i corba de
 * ducking ombrejada a les pistes de música.
 */

import { memo, useEffect, useRef, useState } from "react";
import type { RecursDetall } from "@/lib/altaveu/api";
import type { ClipAudio, ClipVideo, Keyframe } from "@/lib/altaveu/edicio";
import { avaluaCorba, avaluaKeyframes, type PuntCorba } from "@/lib/altaveu/temps";
import { useEditor } from "../EditorContext";
import type { Ona } from "../dades";
import { MAX_CELES } from "./util";

/** Tira de fotogrames d'un clip de vídeo (o d'un fotograma congelat) */
export const Miniatures = memo(function Miniatures({ recurs, entrada, velocitat, durada, pps, h, fix }: { recurs: RecursDetall; entrada: number; velocitat: number; durada: number; pps: number; h: number; fix?: number }) {
  const { dades } = useEditor();
  const s = dades.sprite(recurs);
  if (!s || !s.meta.n) return null;
  const m = s.meta;
  const tw = (h * m.cw) / m.ch;
  const ample = durada * pps;
  const n = Math.min(MAX_CELES, Math.max(1, Math.ceil(ample / tw)));
  const pas = ample / n;
  const esc = h / m.ch;
  const cel = [];
  for (let i = 0; i < n; i++) {
    const tLinia = (i * pas + Math.min(tw, pas) / 2) / pps;
    const tRec = fix ?? entrada + tLinia * velocitat;
    const tFitxer = tRec - recurs.fitxerOffset;
    const idx = Math.max(0, Math.min(m.n - 1, Math.round(tFitxer / m.interval)));
    const col = idx % m.columnes;
    const fil = Math.floor(idx / m.columnes);
    cel.push(
      <span
        key={i}
        className="absolute top-0"
        style={{
          left: i * pas,
          width: Math.min(tw, pas + 1),
          height: h,
          backgroundImage: `url("${s.url}")`,
          backgroundSize: `${m.columnes * m.cw * esc}px ${m.files * m.ch * esc}px`,
          backgroundPosition: `${-col * m.cw * esc}px ${-fil * m.ch * esc}px`,
        }}
      />,
    );
  }
  return (
    <div className="absolute inset-0 overflow-hidden opacity-90" aria-hidden>
      {cel}
    </div>
  );
});

/** Ona del tros [entrada, sortida] d'un recurs (temps del recurs) */
export const OnaClip = memo(function OnaClip({ recurs, clip, ample, h, color = "#7FA597" }: { recurs: RecursDetall; clip: ClipVideo | ClipAudio; ample: number; h: number; color?: string }) {
  const { dades } = useEditor();
  const [ona, setOna] = useState<Ona | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let viu = true;
    dades.ona(recurs).then((o) => viu && setOna(o));
    return () => {
      viu = false;
    };
  }, [dades, recurs]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !ona) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.min(8000, Math.round(ample)));
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    const durRec = clip.sortida - clip.entrada;
    const mig = h / 2;
    for (let x = 0; x < w; x += 2) {
      const ta = clip.entrada + (x / w) * durRec - recurs.fitxerOffset;
      const tb = clip.entrada + ((x + 2) / w) * durRec - recurs.fitxerOffset;
      const i0 = Math.max(0, Math.floor(ta * ona.hz));
      const i1 = Math.min(ona.pics.length - 1, Math.max(i0, Math.ceil(tb * ona.hz)));
      let mx = 0;
      for (let i = i0; i <= i1; i++) mx = Math.max(mx, ona.pics[i] ?? 0);
      const a = Math.max(1, (mx / 127) * (h - 4));
      ctx.fillRect(x, mig - a / 2, 1, a);
    }
  }, [ona, ample, h, clip.entrada, clip.sortida, recurs.fitxerOffset, color]);
  if (!ona) return null;
  return <canvas ref={ref} className="absolute left-0 top-0 pointer-events-none" style={{ width: Math.min(8000, ample), height: h }} aria-hidden />;
});

/** dB → y dins del bloc (de +12 dB a dalt a −36 dB a baix) */
export function yDeDb(db: number, h: number): number {
  const v = Math.min(12, Math.max(-36, db));
  return ((12 - v) / 48) * (h - 4) + 2;
}
export function dbDeY(y: number, h: number): number {
  return Math.round((12 - ((y - 2) / (h - 4)) * 48) * 10) / 10;
}

/** Corba de volum d'un clip (fotogrames clau «volum» o el volum base) amb punts arrossegables */
export function CorbaVolum({
  kfs,
  base,
  durada,
  pps,
  h,
  editable,
  onMou,
  onFinal,
}: {
  kfs: Keyframe[] | undefined;
  base: number;
  durada: number;
  pps: number;
  h: number;
  editable: boolean;
  onMou: (de: { t: number }, a: { t: number; v: number }) => void;
  onFinal: () => void;
}) {
  const w = durada * pps;
  const punts: Array<{ x: number; y: number }> = [];
  const n = Math.min(200, Math.max(2, Math.ceil(w / 4)));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * durada;
    punts.push({ x: t * pps, y: yDeDb(avaluaKeyframes(kfs, t, base), h) });
  }
  const arr = useRef<{ t0: number; x0: number; y0: number; tActual: number } | null>(null);
  return (
    <svg className="absolute inset-0 overflow-visible pointer-events-none" width={w} height={h} aria-hidden>
      <polyline points={punts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#E6E6E6" strokeOpacity={0.7} strokeWidth={1} />
      {(kfs ?? []).map((k) => (
        <circle
          key={k.t}
          cx={k.t * pps}
          cy={yDeDb(k.v, h)}
          r={3.5}
          fill="#E6E6E6"
          className={editable ? "pointer-events-auto cursor-move" : undefined}
          onPointerDown={(ev) => {
            if (!editable) return;
            ev.stopPropagation();
            (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
            arr.current = { t0: k.t, x0: ev.clientX, y0: ev.clientY, tActual: k.t };
          }}
          onPointerMove={(ev) => {
            const a = arr.current;
            if (!a) return;
            const t = Math.min(durada, Math.max(0, a.t0 + (ev.clientX - a.x0) / pps));
            const y = yDeDb(k.v, h) + (ev.clientY - a.y0);
            onMou({ t: a.tActual }, { t, v: dbDeY(y, h) });
            a.tActual = Math.round(t * 1000) / 1000;
            a.y0 = ev.clientY;
          }}
          onPointerUp={() => {
            arr.current = null;
            onFinal();
          }}
        />
      ))}
    </svg>
  );
}

/** Corba de ducking ombrejada (bus de música) per a l'interval [inici, fi] de la línia de temps */
export function CorbaDucking({ corba, inici, durada, pps, h }: { corba: PuntCorba[]; inici: number; durada: number; pps: number; h: number }) {
  if (!corba.length) return null;
  const w = durada * pps;
  const n = Math.min(400, Math.max(2, Math.ceil(w / 3)));
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = inici + (i / n) * durada;
    const db = avaluaCorba(corba, t);
    const y = (Math.min(30, -Math.min(0, db)) / 30) * (h - 2);
    pts.push(`${(i / n) * w},${y}`);
  }
  return (
    <svg className="absolute inset-0 pointer-events-none" width={w} height={h} aria-hidden>
      <polygon points={`0,0 ${pts.join(" ")} ${w},0`} fill="#4C8BD9" fillOpacity={0.16} />
      <polyline points={pts.join(" ")} fill="none" stroke="#4C8BD9" strokeOpacity={0.7} strokeWidth={1} />
    </svg>
  );
}
