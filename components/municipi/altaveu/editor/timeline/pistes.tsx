"use client";

/**
 * Pistes de la línia de temps: regle, tira de miniatures (sprite), ona
 * (canvas, només el rang visible), parlants. Tot es pinta en coordenades del
 * contingut desplaçable: x(t) = padL + (t − D0)·pps.
 */

import { memo, useEffect, useRef, useState } from "react";
import type { ClipFont, Tram } from "@/lib/altaveu";
import { ambVersio, formatTC, formatPle } from "../util";

export interface Geo {
  D0: number;
  D1: number;
  pps: number;
  padL: number;
  /** Rang visible en x de contingut */
  vx0: number;
  vx1: number;
}

export const xDe = (g: Geo, t: number) => g.padL + (t - g.D0) * g.pps;
export const tDe = (g: Geo, x: number) => g.D0 + (x - g.padL) / g.pps;

const PASSOS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** Regle amb marques majors/menors, temps relatius a l'entrada del tall. */
export const Regle = memo(function Regle({ g, h, origen, compacte }: { g: Geo; h: number; origen: number; compacte?: boolean }) {
  const major = PASSOS.find((p) => p * g.pps >= (compacte ? 56 : 72)) ?? 600;
  const menor = PASSOS.slice()
    .reverse()
    .find((p) => p < major && p * g.pps >= 10 && (major / p) % 1 === 0) ?? major;
  const t0 = tDe(g, g.vx0) - major;
  const t1 = tDe(g, g.vx1) + major;
  const marques: Array<{ t: number; major: boolean }> = [];
  // Marques alineades amb l'origen (entrada), per llegir «0:00» a l'entrada
  const k0 = Math.ceil((t0 - origen) / menor);
  const k1 = Math.floor((t1 - origen) / menor);
  for (let kk = k0; kk <= k1 && marques.length < 600; kk++) {
    const t = origen + kk * menor;
    if (t < g.D0 - 0.001 || t > g.D1 + 0.001) continue;
    const esMajor = Math.abs(((t - origen) / major) - Math.round((t - origen) / major)) < 1e-6;
    marques.push({ t, major: esMajor });
  }
  return (
    <div className="absolute left-0 right-0 top-0 border-b border-slate-800" style={{ height: h }} aria-hidden>
      {marques.map(({ t, major: mj }) => (
        <span key={t.toFixed(3)} className="absolute bottom-0" style={{ left: xDe(g, t) }}>
          <span className={`absolute bottom-0 w-px ${mj ? "h-[8px] bg-slate-500" : "h-[4px] bg-slate-700"}`} />
          {mj && (
            <span className="absolute bottom-[8px] left-[3px] text-[10px] text-slate-400 tabular-nums whitespace-nowrap" title={`${formatPle(t)} al ple`}>
              {formatTC(t - origen, major < 1 ? 1 : 0)}
            </span>
          )}
        </span>
      ))}
    </div>
  );
});

/** Tira de fotogrames del sprite (només les cel·les visibles). */
export const PistaSprite = memo(function PistaSprite({ g, font, top, h }: { g: Geo; font: ClipFont; top: number; h: number }) {
  const m = font.spriteMeta;
  if (!font.spriteUrl || !m || !m.n) return null;
  const urlSprite = ambVersio(font.spriteUrl, font);
  const esc = h / m.ch;
  const tw = m.cw * esc;
  const xm0 = Math.max(xDe(g, font.inici), g.vx0 - tw);
  const xm1 = Math.min(xDe(g, font.fi), g.vx1 + tw);
  const cel: Array<{ x: number; i: number }> = [];
  const inici = Math.floor((xm0 - xDe(g, font.inici)) / tw);
  for (let n = inici; ; n++) {
    const x = xDe(g, font.inici) + n * tw;
    if (x > xm1 || cel.length > 200) break;
    const t = tDe(g, x + tw / 2);
    const i = Math.max(0, Math.min(m.n - 1, Math.round((t - font.inici) / m.interval)));
    cel.push({ x, i });
  }
  const amplePista = xDe(g, font.fi) - xDe(g, font.inici);
  return (
    <div className="absolute overflow-hidden rounded-[4px]" style={{ left: xDe(g, font.inici), top, width: amplePista, height: h }} aria-hidden>
      {cel.map(({ x, i }) => (
        <span
          key={x}
          className="absolute top-0"
          style={{
            left: x - xDe(g, font.inici),
            width: tw,
            height: h,
            backgroundImage: `url(${urlSprite})`,
            backgroundSize: `${m.columnes * m.cw * esc}px ${m.files * m.ch * esc}px`,
            backgroundPosition: `${-(i % m.columnes) * m.cw * esc}px ${-Math.floor(i / m.columnes) * m.ch * esc}px`,
          }}
        />
      ))}
    </div>
  );
});

interface Ona {
  hz: number;
  pics: number[];
}

/** Ona dibuixada en un canvas de la mida de la vista (posició enganxada al scroll). */
export function PistaOna({ g, font, trams, top, h }: { g: Geo; font: ClipFont; trams: Tram[]; top: number; h: number }) {
  const [ona, setOna] = useState<Ona | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const urlOna = font.onaUrl ? ambVersio(font.onaUrl, font) : null;
  useEffect(() => {
    if (!urlOna) return;
    let viu = true;
    fetch(urlOna, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Ona | null) => viu && d && Array.isArray(d.pics) && setOna(d))
      .catch(() => null);
    return () => {
      viu = false;
    };
  }, [urlOna]);

  const w = Math.max(0, g.vx1 - g.vx0);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !ona) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const cx = cv.getContext("2d");
    if (!cx) return;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, w, h);
    const mig = h / 2;
    const pas = 2;
    for (let px = 0; px < w; px += pas) {
      const ta = tDe(g, g.vx0 + px);
      const tb = tDe(g, g.vx0 + px + pas);
      if (tb < font.inici || ta > font.fi) continue;
      const i0 = Math.max(0, Math.floor((ta - font.inici) * ona.hz));
      const i1 = Math.min(ona.pics.length - 1, Math.max(i0, Math.ceil((tb - font.inici) * ona.hz)));
      let mx = 0;
      for (let i = i0; i <= i1; i++) mx = Math.max(mx, ona.pics[i] ?? 0);
      const a = Math.max(1, (mx / 127) * (h - 4)) / 2;
      const tm = (ta + tb) / 2;
      const dins = trams.some((t) => tm >= t.inici && tm < t.fi);
      cx.fillStyle = dins ? "rgba(125,211,252,0.75)" : "rgba(100,116,139,0.5)";
      cx.fillRect(px, mig - a, pas - 0.5, a * 2);
    }
  }, [ona, g, w, h, font.inici, font.fi, trams]);

  if (!font.onaUrl) return null;
  return <canvas ref={ref} aria-hidden className="absolute pointer-events-none" style={{ left: g.vx0, top, width: w, height: h }} />;
}

/** Blocs de parlant per torn, amb el color del grup. */
export const PistaParlants = memo(function PistaParlants({
  g,
  torns,
  info,
  top,
  h,
  banda = false,
}: {
  g: Geo;
  torns: Array<{ inici: number; fi: number; parlant: string | null }>;
  info: (p: string | null) => { nom: string; color: string };
  top: number;
  h: number;
  /** Mòbil: banda inferior fina sense noms */
  banda?: boolean;
}) {
  return (
    <>
      {torns.map((t, i) => {
        const x0 = xDe(g, t.inici);
        const x1 = xDe(g, t.fi);
        if (x1 < g.vx0 - 50 || x0 > g.vx1 + 50) return null;
        const p = info(t.parlant);
        const ample = Math.max(2, x1 - x0 - 1);
        return (
          <span
            key={i}
            className={`absolute overflow-hidden ${banda ? "" : "rounded-[3px] px-4 text-[10px] font-semibold leading-[20px] whitespace-nowrap"}`}
            style={{ left: x0, top, width: ample, height: h, background: p.color, color: textSobreHex(p.color) }}
            title={`${p.nom} · ${formatPle(t.inici)}`}
          >
            {!banda && ample >= 60 ? p.nom : null}
          </span>
        );
      })}
    </>
  );
});

function textSobreHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? "#0d1b2a" : "#ffffff";
}
