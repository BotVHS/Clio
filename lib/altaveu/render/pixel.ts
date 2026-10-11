/**
 * Altaveu v3 — CAMÍ DE RENDER PER PÍXEL (contracte v3 §3.1; implementació: P6).
 *
 * Per a transicions i efectes de la biblioteca que no tenen equivalent ffmpeg
 * (ni expressió d'xfade), i per a capes que es dibuixen millor per programa
 * (Lottie, text ric), el servidor (CPU, sense GPU) genera fotogrames RGBA i els
 * codifica amb ffmpeg (`-f rawvideo -pix_fmt rgba`) en un fitxer intermedi
 * (mov qtrle amb alfa o mp4) que entra al graf com un pre-render (./prerender.ts).
 *
 * DECISIÓ (P6, docs/altaveu/biblioteca-efectes.md §3-§4): el camí per píxel dels
 * SHADERS és el renderitzador GL per CPU `altaveu-gl` (Mesa llvmpipe, EGL
 * surfaceless, GLSL ES 3.00 = el dialecte de la previsualització): ./gl.ts.
 * És determinista (llvmpipe, float32), no necessita GPU ni X i va a 15-60 ms per
 * fotograma a 1080p. El port a JS es va descartar (7-11× més lent).
 * Aquest fitxer ofereix, a més, dos camins en Node per a qui genera píxels per
 * programa (P2, P5): `codificaFotogrames` (generador → fitxer) i
 * `transformaFotogrames` (mitjà → funció per fotograma → fitxer).
 * Límit de cost: fotogrames × píxels (`pressupostPixel`), dins de §9.4.
 */

import { spawn } from "child_process";
import type { Fotograma } from "./registre/tipus";

export { glDisponible, estatGl, renderitzaEfecteGl, renderitzaTransicioGl, ErrorGl } from "./gl";

export interface GeneradorFotogrames {
  w: number;
  h: number;
  fps: number;
  /** nombre de fotogrames */
  n: number;
  /** omple el fotograma i (RGBA no premultiplicat) */
  fotograma: (i: number, sortida: Fotograma) => void | Promise<void>;
}

export interface ResultatCodificacio {
  cami: string;
  durada: number;
  alfa: boolean;
}

/** Arguments d'ffmpeg per codificar fotogrames RGBA llegits de stdin (sense executar res). */
export function argsCodificaFotogrames(g: Pick<GeneradorFotogrames, "w" | "h" | "fps">, sortida: string, alfa: boolean): string[] {
  return [
    "-hide_banner",
    "-nostdin",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${g.w}x${g.h}`,
    "-r",
    String(g.fps),
    "-i",
    "pipe:0",
    ...(alfa ? ["-c:v", "qtrle", "-pix_fmt", "argb"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p"]),
    sortida,
  ];
}

/** Fotograma RGBA buit */
export function nouFotograma(w: number, h: number): Fotograma {
  return { w, h, dades: new Uint8ClampedArray(w * h * 4) };
}

/** Pressupost del camí per píxel en Node: megapíxels × fotogrames (ALTAVEU_MAX_PIXEL_MPX, defecte 4000) */
export function pressupostPixel(): number {
  const v = Number(process.env.ALTAVEU_MAX_PIXEL_MPX);
  return Number.isFinite(v) && v > 0 ? v : 4000;
}

export class ErrorPixel extends Error {}

function ffmpeg(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

function escriu(stream: NodeJS.WritableStream, buf: Uint8Array | Uint8ClampedArray): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), (err) => (err ? reject(err) : undefined));
    if (ok) resolve();
    else stream.once("drain", resolve);
  });
}

/** Genera els fotogrames en Node i els codifica amb ffmpeg. */
export async function codificaFotogrames(g: GeneradorFotogrames, sortida: string, alfa: boolean, signal?: AbortSignal): Promise<ResultatCodificacio> {
  if ((g.w * g.h * g.n) / 1e6 > pressupostPixel()) throw new ErrorPixel("El render per píxel supera el pressupost (ALTAVEU_MAX_PIXEL_MPX)");
  const p = spawn(ffmpeg(), argsCodificaFotogrames(g, sortida, alfa), { stdio: ["pipe", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
  const fi = new Promise<void>((resolve, reject) => {
    p.on("error", reject);
    p.on("close", (codi) => (codi === 0 ? resolve() : reject(new ErrorPixel(`ffmpeg ha fallat (codi ${codi}): ${err.trim().slice(-300)}`))));
  });
  p.stdin.on("error", () => undefined);
  const kill = () => p.kill("SIGKILL");
  signal?.addEventListener("abort", kill, { once: true });
  try {
    const f = nouFotograma(g.w, g.h);
    for (let i = 0; i < g.n; i++) {
      if (signal?.aborted) throw new ErrorPixel("Cancel·lat");
      f.dades.fill(0);
      await g.fotograma(i, f);
      await escriu(p.stdin, f.dades);
    }
    p.stdin.end();
    await fi;
  } catch (e) {
    kill();
    throw e;
  } finally {
    signal?.removeEventListener("abort", kill);
  }
  return { cami: sortida, durada: g.n / g.fps, alfa };
}

export interface OpcionsTransforma {
  /** arguments d'entrada d'ffmpeg (`-ss … -t … -i camí`) */
  entrada: string[];
  w: number;
  h: number;
  fps: number;
  n: number;
  /** transforma el fotograma i (in place o a `sortida`) */
  fn: (entrada: Fotograma, i: number, sortida: Fotograma) => void;
  sortida: string;
  alfa?: boolean;
  signal?: AbortSignal;
}

/** Llegeix un mitjà com a RGBA, aplica `fn` a cada fotograma i el codifica (efectes per píxel en JS). */
export async function transformaFotogrames(o: OpcionsTransforma): Promise<ResultatCodificacio> {
  const mida = o.w * o.h * 4;
  const dec = spawn(ffmpeg(), ["-hide_banner", "-nostdin", "-loglevel", "error", ...o.entrada, "-vf", `fps=${o.fps},scale=${o.w}:${o.h},setsar=1,format=rgba`, "-frames:v", String(o.n), "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"] });
  const killDec = () => dec.kill("SIGKILL");
  o.signal?.addEventListener("abort", killDec, { once: true });
  let pendent: Buffer = Buffer.alloc(0);
  let i = 0;
  const cua: Buffer[] = [];
  let acabat = false;
  let resol: (() => void) | null = null;
  dec.stdout.on("data", (d: Buffer) => {
    pendent = pendent.length ? Buffer.concat([pendent, d]) : d;
    while (pendent.length >= mida) {
      cua.push(Buffer.from(pendent.subarray(0, mida)));
      pendent = pendent.subarray(mida);
    }
    resol?.();
  });
  dec.on("close", () => {
    acabat = true;
    resol?.();
  });
  try {
    return await codificaFotogrames(
      {
        w: o.w,
        h: o.h,
        fps: o.fps,
        n: o.n,
        fotograma: async (_k, sortida) => {
          while (!cua.length && !acabat) await new Promise<void>((r) => (resol = r));
          resol = null;
          const b = cua.shift();
          if (!b) return; // el mitjà s'ha acabat: fotograma transparent
          const ent: Fotograma = { w: o.w, h: o.h, dades: new Uint8ClampedArray(b.buffer, b.byteOffset, b.length) };
          sortida.dades.set(ent.dades);
          o.fn(ent, i++, sortida);
        },
      },
      o.sortida,
      !!o.alfa,
      o.signal,
    );
  } finally {
    killDec();
    o.signal?.removeEventListener("abort", killDec);
  }
}
