/**
 * Altaveu V1 — arguments del render d'ffmpeg (pur, testejable). La part de
 * preparació (yt-dlp, mezzanine, proxy, sprite, ona, plans, pòster) s'ha mogut
 * a lib/altaveu/preparacio/ffmpeg.ts (paquet D). El render el reescriu el
 * paquet B a lib/altaveu/render/*; aquest fitxer s'eliminarà amb la V1.
 */

import {
  FORMATS,
  duradaSortida,
  enquadreDe,
  geometriaEncaixat,
  geometriaRetall,
  type EdicioClip,
  type FormatClip,
} from "./altaveu";

// ─── Comú ─────────────────────────────────────────────────────────────────────

const BASE = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y"];

function threadsArgs(threads: number): string[] {
  return threads > 0 ? ["-threads", String(threads)] : [];
}

function t3(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(3);
}

// ─── Render ───────────────────────────────────────────────────────────────────

/** Escapa un camí per a una opció d'un filtre dins de -filter_complex. */
export function escapaCamiFiltre(p: string): string {
  if (/['\n\r]/.test(p)) throw new Error("Camí no vàlid per a ffmpeg");
  // Dins de cometes simples, el ':' i la ',' són literals; la barra invertida s'escapa
  return `'${p.replace(/\\/g, "\\\\")}'`;
}

function colorFfmpeg(hex: string | undefined, def = "0F172A"): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex ?? "")?.[1] ?? def;
  return `0x${h.toUpperCase()}`;
}

export interface EntradaRender {
  edicio: EdicioClip;
  format: FormatClip;
  /** Segon del ple on comença el fitxer font */
  fontInici: number;
  fontAmplada: number;
  fontAlcada: number;
  fontFps: number | null;
  entrada: string;
  assPath: string | null;
  fontsDir: string | null;
  sortida: string;
  preset: string;
  threads: number;
  crf?: number;
  metadades?: { titol?: string; comentari?: string };
}

export interface ComandaRender {
  args: string[];
  /** Durada de la sortida (s): per calcular el progrés */
  durada: number;
  filtre: string;
}

/**
 * Arguments del render final: trams (trim/atrim + concat), enquadrament
 * (retall / encaixat / difuminat), subtítols i gràfics (filtre ass amb
 * fontsdir; la barra de progrés també va a l'ASS), àudio (passa-alts,
 * loudnorm, volum, foses) i H.264 High + AAC amb +faststart.
 */
export function construeixRender(p: EntradaRender): ComandaRender {
  const e = p.edicio;
  const { w: W, h: H } = FORMATS[p.format];
  const trams = e.trams;
  if (!trams.length) throw new Error("L'edició no té cap tram");
  const D = duradaSortida(trams);
  const f: string[] = [];
  const n = trams.length;
  const micro = n > 1 ? 0.02 : 0;

  trams.forEach((t, i) => {
    const s = Math.max(0, t.inici - p.fontInici);
    const fi = Math.max(s, t.fi - p.fontInici);
    const d = fi - s;
    f.push(`[0:v]trim=start=${t3(s)}:end=${t3(fi)},setpts=PTS-STARTPTS[v${i}]`);
    const fades = micro && d > 0.1 ? `,afade=t=in:d=${micro},afade=t=out:st=${t3(d - micro)}:d=${micro}` : "";
    f.push(`[0:a]atrim=start=${t3(s)}:end=${t3(fi)},asetpts=PTS-STARTPTS${fades}[a${i}]`);
  });
  if (n > 1) {
    f.push(`${trams.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${n}:v=1:a=1[vc][ac]`);
  } else {
    f.push("[v0]null[vc]", "[a0]anull[ac]");
  }

  // Enquadrament
  const enq = enquadreDe(e, p.format);
  const sw = p.fontAmplada;
  const sh = p.fontAlcada;
  if (enq.mode === "retall") {
    const r = geometriaRetall(sw, sh, p.format, enq);
    f.push(`[vc]crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${W}:${H}:flags=lanczos,setsar=1[vf]`);
  } else {
    const g = geometriaEncaixat(sw, sh, p.format);
    if (enq.mode === "encaixat") {
      f.push(`[vc]scale=${g.w}:${g.h}:flags=lanczos,pad=${W}:${H}:${g.x}:${g.y}:color=${colorFfmpeg(enq.fons)},setsar=1[vf]`);
    } else {
      // Fons difuminat a 1/4 de resolució (gblur a 1080×1920 és car) i escalat
      const bw = Math.round(W / 8) * 2;
      const bh = Math.round(H / 8) * 2;
      f.push(
        "[vc]split=2[bga][fga]",
        `[bga]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=8,eq=brightness=-0.08,scale=${W}:${H}[bg]`,
        `[fga]scale=${g.w}:${g.h}:flags=lanczos[fg]`,
        `[bg][fg]overlay=x=${g.x}:y=${g.y},setsar=1[vf]`,
      );
    }
  }

  // Gràfics (ASS) i foses de vídeo
  const vfx: string[] = [];
  if (p.assPath) vfx.push(`ass=filename=${escapaCamiFiltre(p.assPath)}${p.fontsDir ? `:fontsdir=${escapaCamiFiltre(p.fontsDir)}` : ""}`);
  const fe = Math.min(e.audio.fosaEntrada, D / 3);
  const fs = Math.min(e.audio.fosaSortida, D / 3);
  if (fe >= 0.05) vfx.push(`fade=t=in:st=0:d=${t3(fe)}`);
  if (fs >= 0.05) vfx.push(`fade=t=out:st=${t3(D - fs)}:d=${t3(fs)}`);
  vfx.push("format=yuv420p");
  f.push(`[vf]${vfx.join(",")}[vout]`);

  // Àudio
  const afx: string[] = ["highpass=f=80"];
  if (e.audio.normalitzar) afx.push("loudnorm=I=-14:TP=-1.5:LRA=11");
  if (e.audio.volum) afx.push(`volume=${e.audio.volum.toFixed(1)}dB`);
  if (fe >= 0.01) afx.push(`afade=t=in:st=0:d=${t3(fe)}`);
  if (fs >= 0.01) afx.push(`afade=t=out:st=${t3(D - fs)}:d=${t3(fs)}`);
  afx.push("aresample=48000");
  f.push(`[ac]${afx.join(",")}[aout]`);

  const fps = Math.min(30, Math.max(10, Math.round(p.fontFps ?? 25)));
  const filtre = f.join(";");
  const meta: string[] = [];
  if (p.metadades?.titol) meta.push("-metadata", `title=${p.metadades.titol.slice(0, 200)}`);
  if (p.metadades?.comentari) meta.push("-metadata", `comment=${p.metadades.comentari.slice(0, 500)}`);

  const args = [
    ...BASE, "-progress", "pipe:1",
    "-i", p.entrada,
    "-filter_complex", filtre,
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", p.preset, "-crf", String(p.crf ?? 20), "-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p", "-r", String(fps),
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000",
    ...threadsArgs(p.threads),
    "-t", t3(D),
    "-movflags", "+faststart",
    ...meta,
    p.sortida,
  ];
  return { args, durada: D, filtre };
}
