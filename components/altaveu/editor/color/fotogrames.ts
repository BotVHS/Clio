"use client";

/**
 * B3 · Fotograma reduït d'un clip per calcular-ne les estadístiques de color
 * (iguala): el proxy del vídeo a la meitat del tram, o la imatge. Es llegeix
 * en un canvas de 64×64 (sense GPU compute) i es passa a lib/altaveu/color/iguala.ts.
 */

import type { RecursDetall } from "@/lib/altaveu/api";
import type { Clip } from "@/lib/altaveu/edicio";
import { estadistiques, type EstadistiquesColor } from "@/lib/altaveu/color/iguala";

const MIDA = 64;

function llegeix(font: CanvasImageSource): Uint8ClampedArray | null {
  const cv = document.createElement("canvas");
  cv.width = MIDA;
  cv.height = MIDA;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(font, 0, 0, MIDA, MIDA);
  return ctx.getImageData(0, 0, MIDA, MIDA).data;
}

function imatge(url: string): Promise<Uint8ClampedArray | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(llegeix(img));
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function video(url: string, t: number): Promise<Uint8ClampedArray | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    const fi = (x: Uint8ClampedArray | null) => {
      v.removeAttribute("src");
      v.load();
      resolve(x);
    };
    const temps = setTimeout(() => fi(null), 8000);
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.05));
    };
    v.onseeked = () => {
      clearTimeout(temps);
      fi(llegeix(v));
    };
    v.onerror = () => {
      clearTimeout(temps);
      fi(null);
    };
    v.src = url;
  });
}

/** Estadístiques de color d'un clip (fotograma central del recurs), o null */
export async function estadistiquesClip(c: Clip, recursos: Map<string, RecursDetall>): Promise<EstadistiquesColor | null> {
  const rid = "recursId" in c ? c.recursId : null;
  const r = rid ? recursos.get(rid) : undefined;
  if (!r) return null;
  let px: Uint8ClampedArray | null = null;
  if (c.tipus === "video") {
    const url = r.urls.proxy ?? r.urls["proxy-360"] ?? r.urls.font;
    if (url) px = await video(url, (c.entrada + c.sortida) / 2 - (r.fitxerOffset ?? 0));
  } else if (c.tipus === "fotograma") {
    const url = r.urls.proxy ?? r.urls["proxy-360"];
    if (url) px = await video(url, c.tRecurs - (r.fitxerOffset ?? 0));
  } else {
    const url = r.urls["proxy-imatge"] ?? r.urls.imatge ?? r.urls.poster;
    if (url) px = await imatge(url);
  }
  if (!px && r.urls.poster) px = await imatge(r.urls.poster);
  return px ? estadistiques(px) : null;
}
