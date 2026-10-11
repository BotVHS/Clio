"use client";

/**
 * Continguts dels blocs de la línia de temps: miniatures (sprite), ona d'àudio
 * (canvas), corba de volum (fotogrames clau «volum», arrossegable) i corba de
 * ducking ombrejada a les pistes de música.
 */

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RecursDetall } from "@/lib/altaveu/api";
import type { Clip, ClipAudio, ClipVideo, Keyframe } from "@/lib/altaveu/edicio";
import { duradaClip } from "@/lib/altaveu/temps";
import { avaluaCorba, avaluaKeyframes, type PuntCorba } from "@/lib/altaveu/temps";
import { useEditor } from "../EditorContext";
import type { Ona } from "../dades";

/** Amplada màxima (px CSS) d'un llenç de bloc: els llenços enormes costen memòria de GPU */
const MAX_LLENC = 8192;

/** Imatges de sprite compartides (una descàrrega i una descodificació per URL) */
const imatges = new Map<string, { img: HTMLImageElement; llesta: boolean; oients: Set<() => void> }>();

/** Imatge carregada (o null; `avisa` es crida quan acaba de carregar) */
function imatgeLlesta(url: string, avisa: () => void): HTMLImageElement | null {
  let x = imatges.get(url);
  if (!x) {
    const img = new Image();
    img.decoding = "async";
    const nou = { img, llesta: false, oients: new Set<() => void>() };
    img.onload = () => {
      nou.llesta = true;
      nou.oients.forEach((f) => f());
      nou.oients.clear();
    };
    img.src = url;
    imatges.set(url, nou);
    x = nou;
  }
  if (x.llesta) return x.img;
  x.oients.add(avisa);
  return null;
}
function useImatge(url: string | null): HTMLImageElement | null {
  const [, forca] = useState(0);
  const e = url ? imatges.get(url) : undefined;
  useEffect(() => {
    if (!url) return;
    let x = imatges.get(url);
    if (!x) {
      const img = new Image();
      img.decoding = "async";
      const nou = { img, llesta: false, oients: new Set<() => void>() };
      img.onload = () => {
        nou.llesta = true;
        nou.oients.forEach((f) => f());
      };
      img.src = url;
      imatges.set(url, nou);
      x = nou;
    }
    if (x.llesta) return;
    const f = () => forca((n) => n + 1);
    x.oients.add(f);
    return () => {
      x!.oients.delete(f);
    };
  }, [url]);
  return e?.llesta ? e.img : null;
}

/** Interval visible [a, b] (px locals del bloc) limitat a la mida màxima d'un llenç */
function trosVisible(ample: number, vis0: number, vis1: number): [number, number] {
  const a = Math.max(0, Math.min(ample, vis0));
  const b = Math.max(a, Math.min(ample, vis1, a + MAX_LLENC));
  return [a, b];
}

/**
 * Tira de fotogrames d'un clip de vídeo (o d'un fotograma congelat). Rendiment:
 * un sol llenç que només cobreix el tros visible del bloc (`vis0`..`vis1`, px
 * locals) en lloc d'un element DOM per cel·la.
 */
export const Miniatures = memo(function Miniatures({
  recurs,
  entrada,
  velocitat,
  durada,
  pps,
  h,
  fix,
  vis0 = 0,
  vis1 = Infinity,
}: {
  recurs: RecursDetall;
  entrada: number;
  velocitat: number;
  durada: number;
  pps: number;
  h: number;
  fix?: number;
  vis0?: number;
  vis1?: number;
}) {
  const { dades } = useEditor();
  const s = dades.sprite(recurs);
  const img = useImatge(s && s.meta.n ? s.url : null);
  const ref = useRef<HTMLCanvasElement>(null);
  const ample = durada * pps;
  const [a, b] = trosVisible(ample, vis0, vis1);
  const m = s?.meta;
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !img || !m || !m.n || b <= a) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round((b - a) * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, -a * dpr, 0);
    ctx.clearRect(a, 0, b - a, h);
    const tw = (h * m.cw) / m.ch;
    // Abans el nombre de cel·les tenia un màxim (MAX_CELES) perquè cada una era un element DOM
    const n = Math.max(1, Math.ceil(ample / tw));
    const pas = ample / n;
    const amp = Math.min(tw, pas + 1);
    const esc = h / m.ch;
    const i0 = Math.max(0, Math.floor((a - amp) / pas));
    const i1 = Math.min(n - 1, Math.ceil(b / pas));
    for (let i = i0; i <= i1; i++) {
      const tLinia = (i * pas + Math.min(tw, pas) / 2) / pps;
      const tRec = fix ?? entrada + tLinia * velocitat;
      const idx = Math.max(0, Math.min(m.n - 1, Math.round((tRec - recurs.fitxerOffset) / m.interval)));
      const col = idx % m.columnes;
      const fil = Math.floor(idx / m.columnes);
      ctx.drawImage(img, col * m.cw, fil * m.ch, amp / esc, m.ch, i * pas, 0, amp, h);
    }
  }, [img, m, a, b, h, ample, pps, fix, entrada, velocitat, recurs.fitxerOffset]);
  if (!s || !s.meta.n || b <= a) return null;
  return <canvas ref={ref} className="absolute top-0 opacity-90 pointer-events-none" style={{ left: a, width: b - a, height: h }} aria-hidden />;
});

/** Ona del tros [entrada, sortida] d'un recurs (temps del recurs); només es pinta el tros visible */
export const OnaClip = memo(function OnaClip({
  recurs,
  clip,
  ample,
  h,
  color = "#7FA597",
  vis0 = 0,
  vis1 = Infinity,
}: {
  recurs: RecursDetall;
  clip: ClipVideo | ClipAudio;
  ample: number;
  h: number;
  color?: string;
  vis0?: number;
  vis1?: number;
}) {
  const { dades } = useEditor();
  const [ona, setOna] = useState<Ona | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [a, b] = trosVisible(ample, vis0, vis1);
  useEffect(() => {
    let viu = true;
    dades.ona(recurs).then((o) => viu && setOna(o));
    return () => {
      viu = false;
    };
  }, [dades, recurs]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !ona || b <= a) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round((b - a) * dpr));
    const H = Math.round(h * dpr);
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, -a * dpr, 0);
    ctx.clearRect(a, 0, b - a, h);
    ctx.fillStyle = color;
    const w = Math.max(1, ample);
    const durRec = clip.sortida - clip.entrada;
    const mig = h / 2;
    // Mateixa graella de 2 px que abans (x parells des de l'inici del bloc)
    for (let x = Math.max(0, Math.floor(a / 2) * 2); x < b; x += 2) {
      const ta = clip.entrada + (x / w) * durRec - recurs.fitxerOffset;
      const tb = clip.entrada + ((x + 2) / w) * durRec - recurs.fitxerOffset;
      const i0 = Math.max(0, Math.floor(ta * ona.hz));
      const i1 = Math.min(ona.pics.length - 1, Math.max(i0, Math.ceil(tb * ona.hz)));
      let mx = 0;
      for (let i = i0; i <= i1; i++) mx = Math.max(mx, ona.pics[i] ?? 0);
      const al = Math.max(1, (mx / 127) * (h - 4));
      ctx.fillRect(x, mig - al / 2, 1, al);
    }
  }, [ona, ample, a, b, h, clip.entrada, clip.sortida, recurs.fitxerOffset, color]);
  if (!ona || b <= a) return null;
  return <canvas ref={ref} className="absolute top-0 pointer-events-none" style={{ left: a, width: b - a, height: h }} aria-hidden />;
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

// ─── Llenç de pista (rendiment) ───────────────────────────────────────────────

/** Color del cos d'un bloc (to apagat, revisio-ui §2.2) */
export function fonsBloc(c: Clip): string {
  switch (c.tipus) {
    case "audio":
      return c.audio.rol === "musica" ? "#1F2A26" : c.audio.rol === "veu" ? "#22282F" : "#2A2622";
    case "text":
      return "#2F4440";
    case "retol":
    case "adhesiu":
      return "#3A3550";
    case "color":
      return "#2B2B2B";
    default:
      return "#262626";
  }
}

export function colorOna(c: ClipAudio): string {
  return c.audio.rol === "musica" ? "#7FA597" : c.audio.rol === "veu" ? "#8DA2B8" : "#B39C7F";
}

/** El llenç de la pista pinta el cos d'aquest clip (miniatures o ona); el bloc DOM és transparent */
export function pintatAlLlenc(c: Clip, recurs: RecursDetall | undefined): boolean {
  return !!recurs && (c.tipus === "video" || c.tipus === "fotograma" || c.tipus === "audio");
}

const ones = new Map<string, Ona | null | "pendent">();

/**
 * Miniatures i ones de TOTS els clips d'una pista en un sol llenç de la mida de
 * la vista (enganxat amb `sticky`): es repinta en fer scroll (un cop per
 * fotograma) o zoom, només amb el que es veu. Abans hi havia un llenç per bloc
 * (fins a 8.192 px cadascun) que el zoom havia de tornar a assignar i pujar a la
 * GPU a cada pas. (Mesurat: un llenç que cobreixi tota la finestra renderitzada,
 * sense repintar en fer scroll, és més lent: textures 3 vegades més grans.)
 */
export const LlencPista = memo(function LlencPista({
  clips,
  pps,
  h,
  ample,
  recursos,
  scroll,
}: {
  clips: Clip[];
  pps: number;
  /** alçada dels blocs (fila − 4) */
  h: number;
  /** amplada visible de la zona de pistes (px CSS) */
  ample: number;
  recursos: Map<string, RecursDetall>;
  scroll: React.RefObject<HTMLDivElement>;
}) {
  const { dades } = useEditor();
  const ref = useRef<HTMLCanvasElement>(null);
  const [versio, setVersio] = useState(0);
  const W = Math.max(1, Math.round(ample));
  const H = h + 4;
  // Marge a cada costat: en fer scroll dins del marge no es repinta (el llenç el mou el compositor)
  const M = Math.round(W / 2);
  const CW = W + 2 * M;
  useLayoutEffect(() => {
    const el = scroll.current;
    const cv = ref.current;
    if (!el || !cv) return;
    let viu = true;
    let x0 = 0;
    const refresca = () => viu && setVersio((v) => v + 1);
    const pinta = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(CW * dpr)) cv.width = Math.round(CW * dpr);
      if (cv.height !== Math.round(H * dpr)) cv.height = Math.round(H * dpr);
      x0 = Math.max(0, el.scrollLeft - M);
      cv.style.left = `${x0}px`;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CW, H);
      const sl = x0;
      for (const cl of clips) {
        const recurs = "recursId" in cl && cl.recursId ? recursos.get(cl.recursId) : undefined;
        if (!recurs || !pintatAlLlenc(cl, recurs)) continue;
        const d = duradaClip(cl);
        const x = cl.inici * pps - sl;
        const w = Math.max(2, d * pps);
        if (x > CW || x + w < 0) continue;
        const a = Math.max(0, x);
        const b = Math.min(CW, x + w);
        ctx.save();
        ctx.beginPath();
        ctx.rect(a, 2, b - a, h);
        ctx.clip();
        ctx.fillStyle = cl.tipus === "color" ? cl.color : fonsBloc(cl);
        ctx.fillRect(a, 2, b - a, h);
        if (cl.tipus === "video" || cl.tipus === "fotograma") {
          const s = dades.sprite(recurs);
          const img = s && s.meta.n ? imatgeLlesta(s.url, refresca) : null;
          if (s && img) {
            const m = s.meta;
            const tw = (h * m.cw) / m.ch;
            const ampleClip = d * pps;
            const n = Math.max(1, Math.ceil(ampleClip / tw));
            const pas = ampleClip / n;
            const amp = Math.min(tw, pas + 1);
            const esc = h / m.ch;
            const entrada = cl.tipus === "video" ? cl.entrada : cl.tRecurs;
            const velocitat = cl.tipus === "video" ? cl.velocitat : 1;
            const i0 = Math.max(0, Math.floor((a - x - amp) / pas));
            const i1 = Math.min(n - 1, Math.ceil((b - x) / pas));
            ctx.globalAlpha = 0.9;
            for (let i = i0; i <= i1; i++) {
              const tLinia = (i * pas + Math.min(tw, pas) / 2) / pps;
              const tRec = cl.tipus === "fotograma" ? cl.tRecurs : entrada + tLinia * velocitat;
              const idx = Math.max(0, Math.min(m.n - 1, Math.round((tRec - recurs.fitxerOffset) / m.interval)));
              ctx.drawImage(img, (idx % m.columnes) * m.cw, Math.floor(idx / m.columnes) * m.ch, amp / esc, m.ch, x + i * pas, 2, amp, h);
            }
            ctx.globalAlpha = 1;
          }
        } else if (cl.tipus === "audio") {
          let ona = ones.get(recurs.id + "#" + recurs.fitxerRevisio);
          if (ona === undefined) {
            ones.set(recurs.id + "#" + recurs.fitxerRevisio, "pendent");
            dades.ona(recurs).then((o) => {
              ones.set(recurs.id + "#" + recurs.fitxerRevisio, o);
              refresca();
            });
            ona = "pendent";
          }
          if (ona && ona !== "pendent") {
            ctx.fillStyle = colorOna(cl);
            const durRec = cl.sortida - cl.entrada;
            const mig = 2 + h / 2;
            // Mateixa graella de 2 px que abans (columnes parelles des de l'inici del bloc)
            for (let lx = Math.max(0, Math.floor((a - x) / 2) * 2); lx < b - x; lx += 2) {
              const ta = cl.entrada + (lx / w) * durRec - recurs.fitxerOffset;
              const tb = cl.entrada + ((lx + 2) / w) * durRec - recurs.fitxerOffset;
              const j0 = Math.max(0, Math.floor(ta * ona.hz));
              const j1 = Math.min(ona.pics.length - 1, Math.max(j0, Math.ceil(tb * ona.hz)));
              let mx = 0;
              for (let j = j0; j <= j1; j++) mx = Math.max(mx, ona.pics[j] ?? 0);
              const al = Math.max(1, (mx / 127) * (h - 4));
              ctx.fillRect(x + lx, mig - al / 2, 1, al);
            }
          }
        }
        ctx.restore();
      }
    };
    // Scroll: només es repinta quan la vista surt del tros pintat (síncron: sense forats)
    const onScroll = () => {
      const sl = el.scrollLeft;
      if (sl < x0 || sl + W > x0 + CW) pinta();
    };
    // Canvis de dades: síncron (efecte de disseny), al mateix fotograma que els blocs DOM
    pinta();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      viu = false;
      el.removeEventListener("scroll", onScroll);
    };
  }, [clips, pps, h, H, W, M, CW, recursos, scroll, dades, versio]);
  return <canvas ref={ref} className="absolute top-0 left-0 pointer-events-none" style={{ width: CW, height: H }} aria-hidden />;
});
