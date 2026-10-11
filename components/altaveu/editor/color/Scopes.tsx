"use client";

/**
 * B2 · Scopes al visor (capa del registre): histograma RGB, forma d'ona de
 * luma i vectorscopi. Es calculen sobre una còpia reduïda del llenç WebGL
 * (drawImage a ≤ 160 px d'amplada, `preserveDrawingBuffer`) a ≤ 10 fps i
 * només amb el panell obert i la pestanya visible (lib/altaveu/color/scopes.ts).
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { formaOna, histograma, posVectorscopi, vectorscopi } from "@/lib/altaveu/color/scopes";
import { BotoIcona, FOCUS, Segmentat } from "../ui";
import { canviaEstatColor, useEstatColor } from "./estat";

type Vista = "histograma" | "ona" | "vector";
const W = 200;
const H = 120;
const MOSTRA = 160;
const INTERVAL_MS = 100;

function pintaHistograma(ctx: CanvasRenderingContext2D, px: Uint8ClampedArray) {
  const h = histograma(px);
  const max = Math.max(1, ...[h.r, h.g, h.b].map((a) => Math.max(...Array.from(a.subarray(2, 254)))));
  ctx.globalCompositeOperation = "lighter";
  (
    [
      [h.r, "rgba(229,72,77,0.75)"],
      [h.g, "rgba(70,167,88,0.75)"],
      [h.b, "rgba(76,139,217,0.75)"],
    ] as const
  ).forEach(([a, c]) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < 256; i++) ctx.lineTo((i / 255) * W, H - Math.min(1, a[i] / max) * (H - 4));
    ctx.lineTo(W, H);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";
}

function pintaOna(ctx: CanvasRenderingContext2D, px: Uint8ClampedArray, w: number, h: number) {
  const cols = W;
  const d = formaOna(px, w, h, cols);
  const img = ctx.createImageData(W, H);
  const escala = 255 / Math.max(1, (h / 256) * 4);
  for (let c = 0; c < cols; c++)
    for (let l = 0; l < 256; l++) {
      const v = d[c * 256 + l];
      if (!v) continue;
      const y = H - 1 - Math.round((l / 255) * (H - 1));
      const o = (y * W + c) * 4;
      const a = Math.min(255, img.data[o + 3] + v * escala);
      img.data.set([200, 230, 200, a], o);
    }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  for (const p of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(0, H * p);
    ctx.lineTo(W, H * p);
    ctx.stroke();
  }
}

function pintaVector(ctx: CanvasRenderingContext2D, px: Uint8ClampedArray) {
  const n = H;
  const v = vectorscopi(px, n);
  const img = ctx.createImageData(W, H);
  const ox = Math.round((W - n) / 2);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const c = v[y * n + x];
      if (!c) continue;
      const o = (y * W + x + ox) * 4;
      img.data.set([210, 210, 210, Math.min(255, 40 + c * 30)], o);
    }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, n / 2 - 1, 0, Math.PI * 2);
  ctx.moveTo(ox, H / 2);
  ctx.lineTo(ox + n, H / 2);
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  // Marques dels primaris al 75 % i línia de to de pell
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "8px ui-monospace, monospace";
  for (const [nom, rgb] of [
    ["R", [0.75, 0, 0]],
    ["G", [0, 0.75, 0]],
    ["B", [0, 0, 0.75]],
    ["C", [0, 0.75, 0.75]],
    ["M", [0.75, 0, 0.75]],
    ["Y", [0.75, 0.75, 0]],
  ] as const) {
    const [x, y] = posVectorscopi(rgb[0], rgb[1], rgb[2]);
    ctx.fillText(nom, ox + x * (n - 1) - 2, y * (n - 1) + 3);
  }
  const [px0, py0] = posVectorscopi(0.87, 0.67, 0.55);
  ctx.strokeStyle = "rgba(226,185,59,0.5)";
  ctx.beginPath();
  ctx.moveTo(W / 2, H / 2);
  ctx.lineTo(W / 2 + (ox + px0 * (n - 1) - W / 2) * 3, H / 2 + (py0 * (n - 1) - H / 2) * 3);
  ctx.stroke();
}

export function Scopes() {
  const estat = useEstatColor();
  const arrel = useRef<HTMLDivElement>(null);
  const sortida = useRef<HTMLCanvasElement>(null);
  const [vista, setVista] = useState<Vista>("histograma");
  const [plegat, setPlegat] = useState(false);

  useEffect(() => {
    if (!estat.scopes || plegat) return;
    const mostra = document.createElement("canvas");
    const ctxM = mostra.getContext("2d", { willReadFrequently: true });
    let viu = true;
    const tick = () => {
      if (!viu || document.hidden) return;
      const llenç = arrel.current?.parentElement?.querySelector("canvas[aria-label='Previsualització']") as HTMLCanvasElement | null;
      const out = sortida.current?.getContext("2d");
      if (!llenç || !ctxM || !out || !llenç.width) return;
      const w = Math.min(MOSTRA, llenç.width);
      const h = Math.max(1, Math.round((w * llenç.height) / llenç.width));
      if (mostra.width !== w) mostra.width = w;
      if (mostra.height !== h) mostra.height = h;
      try {
        ctxM.drawImage(llenç, 0, 0, w, h);
        const px = ctxM.getImageData(0, 0, w, h).data;
        out.clearRect(0, 0, W, H);
        if (vista === "histograma") pintaHistograma(out, px);
        else if (vista === "ona") pintaOna(out, px, w, h);
        else pintaVector(out, px);
      } catch {
        /* llenç perdut o en canvi de mida */
      }
    };
    const id = window.setInterval(tick, INTERVAL_MS);
    tick();
    return () => {
      viu = false;
      window.clearInterval(id);
    };
  }, [estat.scopes, plegat, vista]);

  if (!estat.scopes) return <div ref={arrel} hidden />;
  return (
    <div ref={arrel} className="absolute right-6 top-6 z-20 w-[212px] bg-studio-1/95 border border-studio-line-strong rounded-[6px] shadow-[0_6px_20px_rgba(0,0,0,0.45)] pointer-events-auto" onPointerDown={(ev) => ev.stopPropagation()}>
      <div className="h-28 px-4 flex items-center gap-2 border-b border-studio-line">
        <button type="button" aria-expanded={!plegat} onClick={() => setPlegat((p) => !p)} className={`flex items-center gap-4 text-[11px] font-semibold text-studio-text-2 hover:text-studio-text ${FOCUS}`}>
          <ChevronDown size={10} strokeWidth={2} className={plegat ? "-rotate-90" : ""} aria-hidden />
          Scopes
        </button>
        <span className="flex-1" />
        <BotoIcona icona={X} label="Tanca els scopes" onClick={() => canviaEstatColor({ scopes: false })} />
      </div>
      {!plegat && (
        <div className="p-6 space-y-4">
          <Segmentat
            label="Tipus de scope"
            valor={vista}
            onChange={setVista}
            opcions={[
              { id: "histograma", nom: "Histograma" },
              { id: "ona", nom: "Ona" },
              { id: "vector", nom: "Vector" },
            ]}
          />
          <canvas ref={sortida} width={W} height={H} className="block w-[200px] h-[120px] bg-studio-0 rounded-[2px]" role="img" aria-label={`Scope: ${vista}`} />
        </div>
      )}
    </div>
  );
}
