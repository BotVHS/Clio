/**
 * Altaveu v3 (P5) — RASTERITZACIÓ PER CPU al servidor amb @napi-rs/canvas
 * (Skia per programari, sense GPU; ja és al projecte per pdf-to-img). Els
 * pintors de lib/altaveu/capes/pintura/** hi dibuixen exactament igual que al
 * Canvas 2D del navegador. NOMÉS servidor.
 *
 *   - Fonts: es registren els TTF de public/fonts/altaveu amb àlies propis
 *     («Altaveu Inter»…) perquè no es barregin amb les fonts del sistema; les
 *     fonts pujades (E11) amb l'àlies `familiaCss(id)`.
 *   - Sortida: un PNG (capa estàtica) o una seqüència qtrle amb alfa
 *     (render/pixel.ts: argsCodificaFotogrames) que entra al graf com un
 *     pre-render (render/prerender.ts).
 */

import { spawn } from "child_process";
import { existsSync, readdirSync } from "fs";
import fs from "fs/promises";
import path from "path";
import type { FontId } from "../../../base";
import { PESOS_FONTS } from "../../../capes/pintura/comu";
import type { Ctx2D, EntornPintura, ImatgePintable } from "../../../capes/pintura/tipus";
import { lottieActiu } from "../../../grafics/actius-render";
import { familiaCss, fontActiuInfo, fontsActiusRegistrades } from "../../../grafics/fonts";
import { argsCodificaFotogrames } from "../../pixel";
import type { EntornRender } from "../../planificador";

type Napi = typeof import("@napi-rs/canvas");

/** Àlies de les famílies incloses al servidor */
export const ALIES_FONTS: Record<FontId, string> = {
  inter: "Altaveu Inter",
  montserrat: "Altaveu Montserrat",
  "archivo-black": "Altaveu Archivo Black",
  atkinson: "Altaveu Atkinson",
};

const PREFIX_FITXER: Array<[RegExp, FontId]> = [
  [/^Inter-/i, "inter"],
  [/^Montserrat-/i, "montserrat"],
  [/^ArchivoBlack-/i, "archivo-black"],
  [/^AtkinsonHyperlegible-/i, "atkinson"],
];

export function dirFontsBase(): string | null {
  for (const c of [process.env.ALTAVEU_FONTS_DIR, "/app/public/fonts/altaveu", path.join(process.cwd(), "public", "fonts", "altaveu")]) if (c && existsSync(c)) return c;
  return null;
}

const g = globalThis as unknown as { __altaveuNapi?: Promise<Napi>; __altaveuFontsNode?: Set<string> };

/** @napi-rs/canvas amb les fonts incloses registrades (un cop per procés) */
export function napi(): Promise<Napi> {
  if (!g.__altaveuNapi) {
    g.__altaveuNapi = import("@napi-rs/canvas").then((m) => {
      const mod = ((m as unknown as { default?: Napi }).default ?? m) as Napi;
      const dir = dirFontsBase();
      if (dir) {
        for (const f of readdirSync(dir)) {
          if (!/\.(ttf|otf)$/i.test(f)) continue;
          const font = PREFIX_FITXER.find(([re]) => re.test(f))?.[1];
          if (font) mod.GlobalFonts.registerFromPath(path.join(dir, f), ALIES_FONTS[font]);
        }
      }
      return mod;
    });
    g.__altaveuNapi.catch(() => {
      g.__altaveuNapi = undefined;
    });
  }
  return g.__altaveuNapi;
}

/** Registra a Skia les fonts pujades que el servidor ja té al registre (./grafics/fonts.ts) */
function registraFontsActius(m: Napi): void {
  const fetes = (g.__altaveuFontsNode ??= new Set());
  for (const f of fontsActiusRegistrades()) {
    if (!f.fitxer || fetes.has(f.id) || !existsSync(f.fitxer)) continue;
    if (m.GlobalFonts.registerFromPath(f.fitxer, familiaCss(f.id))) fetes.add(f.id);
  }
}

function fontActiuDisponible(id: string | null | undefined): boolean {
  return !!id && !!g.__altaveuFontsNode?.has(id);
}

/** Entorn de pintura del servidor */
export function entornPinturaNode(imatges: Map<string, ImatgePintable>): EntornPintura {
  return {
    familia: (font, actiu) => (fontActiuDisponible(actiu) ? `"${familiaCss(actiu!)}", "${ALIES_FONTS[font] ?? ALIES_FONTS.inter}"` : `"${ALIES_FONTS[font] ?? ALIES_FONTS.inter}"`),
    pesos: (font, actiu) => {
      const info = fontActiuDisponible(actiu) ? fontActiuInfo(actiu) : undefined;
      return info ? [info.pes] : (PESOS_FONTS[font] ?? [400]);
    },
    imatge: (id) => imatges.get(id) ?? null,
    lottie: (id) => lottieActiu(id),
  };
}

/** Prepara Skia (fonts) i carrega les imatges dels recursos indicats */
export async function preparaCanvas(entorn: EntornRender, recursIds: string[]): Promise<{ m: Napi; entorn: EntornPintura }> {
  const m = await napi();
  registraFontsActius(m);
  const imatges = new Map<string, ImatgePintable>();
  for (const id of recursIds) {
    const cami = entorn.fitxer(id);
    if (!cami) continue;
    try {
      imatges.set(id, (await m.loadImage(await fs.readFile(cami))) as unknown as ImatgePintable);
    } catch {
      /* el pintor dibuixa el marcador de «sense imatge» */
    }
  }
  return { m, entorn: entornPinturaNode(imatges) };
}

export interface LlencNode {
  ctx: Ctx2D;
  /** el llenç (dibuixable amb drawImage) */
  canvas: ImatgePintable;
  /** PNG del llenç */
  png: () => Buffer;
  /** píxels RGBA no premultiplicats */
  rgba: () => Uint8ClampedArray;
}

export function llenc(m: Napi, w: number, h: number): LlencNode {
  const c = m.createCanvas(w, h);
  const ctx = c.getContext("2d") as unknown as Ctx2D;
  return { ctx, canvas: c as unknown as ImatgePintable, png: () => c.toBuffer("image/png"), rgba: () => ctx.getImageData(0, 0, w, h).data };
}

/**
 * Codifica `n` fotogrames RGBA (w×h, fps) a `cami` (.mov qtrle amb alfa)
 * llegint-los de `fotograma(i)`. Respecta la contrapressió de la canonada.
 */
export async function codificaSequencia(op: { cami: string; w: number; h: number; fps: number; n: number; fotograma: (i: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>; signal?: AbortSignal }): Promise<void> {
  const bin = process.env.FFMPEG_PATH || "ffmpeg";
  const args = argsCodificaFotogrames({ w: op.w, h: op.h, fps: op.fps }, op.cami, true);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    let acabat = false;
    const mata = () => child.kill("SIGKILL");
    op.signal?.addEventListener("abort", mata, { once: true });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    child.on("error", (err) => {
      acabat = true;
      reject(err);
    });
    child.on("close", (code) => {
      op.signal?.removeEventListener("abort", mata);
      if (acabat) return;
      acabat = true;
      if (op.signal?.aborted) reject(new Error("Cancel·lat"));
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg (pre-render de capa) ha acabat amb el codi ${code}: ${stderr.trim().split("\n").pop() ?? ""}`));
    });
    child.stdin.on("error", () => {
      /* el procés ha acabat: el codi de sortida ja ho dirà */
    });
    (async () => {
      for (let i = 0; i < op.n; i++) {
        if (op.signal?.aborted || acabat) break;
        const px = await op.fotograma(i);
        const buf = Buffer.from(px.buffer, px.byteOffset, px.byteLength);
        if (!child.stdin.write(buf)) await new Promise<void>((r) => child.stdin.once("drain", () => r()));
      }
      child.stdin.end();
    })().catch((err) => {
      mata();
      if (!acabat) {
        acabat = true;
        reject(err);
      }
    });
  });
}

/**
 * Lector de fotogrames RGBA d'un fitxer amb ffmpeg (per al farciment de text
 * amb vídeo, E7): escala «cover» a w×h, a `fps`, des de `inici` (s del fitxer).
 */
export class LectorFotogrames {
  private trossos: Buffer[] = [];
  private bytes = 0;
  private esperant: (() => void) | null = null;
  private acabat = false;
  private readonly mida: number;
  private readonly child: ReturnType<typeof spawn>;
  private darrer: Uint8ClampedArray | null = null;

  constructor(cami: string, op: { w: number; h: number; fps: number; inici: number; durada: number; signal?: AbortSignal }) {
    this.mida = op.w * op.h * 4;
    const bin = process.env.FFMPEG_PATH || "ffmpeg";
    const vf = `fps=${op.fps},scale=${op.w}:${op.h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${op.w}:${op.h},format=rgba`;
    this.child = spawn(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-ss", Math.max(0, op.inici).toFixed(3), "-t", (op.durada + 0.5).toFixed(3), "-i", cami, "-an", "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"] });
    const mata = () => this.child.kill("SIGKILL");
    op.signal?.addEventListener("abort", mata, { once: true });
    this.child.stdout!.on("data", (d: Buffer) => {
      this.trossos.push(d);
      this.bytes += d.length;
      if (this.bytes > this.mida * 4) this.child.stdout!.pause();
      this.esperant?.();
    });
    const fi = () => {
      this.acabat = true;
      this.esperant?.();
    };
    this.child.on("close", fi);
    this.child.on("error", fi);
  }

  /** Següent fotograma (o el darrer, si el vídeo s'ha acabat) */
  async seguent(): Promise<Uint8ClampedArray | null> {
    while (this.bytes < this.mida && !this.acabat) {
      this.child.stdout!.resume();
      await new Promise<void>((r) => (this.esperant = r));
      this.esperant = null;
    }
    if (this.bytes < this.mida) return this.darrer;
    const tot = Buffer.concat(this.trossos);
    const f = new Uint8ClampedArray(tot.buffer.slice(tot.byteOffset, tot.byteOffset + this.mida));
    const resta = tot.subarray(this.mida);
    this.trossos = resta.length ? [Buffer.from(resta)] : [];
    this.bytes = resta.length;
    if (this.bytes <= this.mida * 2) this.child.stdout!.resume();
    this.darrer = f;
    return f;
  }

  tanca(): void {
    if (!this.acabat) this.child.kill("SIGKILL");
  }
}
