/**
 * Altaveu v3 (P6) — pre-render d'una transició amb altaveu-gl i RESERVA amb
 * xfade si falla. NOMÉS servidor. Separat de ./finestres-gl.ts perquè el
 * registre (registre/transicions/gl.ts) el pugui importar sense cicles.
 */

import { createHash } from "crypto";
import path from "path";
import { logger } from "../../logger";
import { executaFfmpeg, glDisponible, renderitzaTransicioGl, timeoutGlMs } from "./gl";
import type { CtxPrerenderTransicio, FitxerPrerender } from "./registre/tipus";
import { filtreReserva } from "./transicions-gl";

export const BASE_FF = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y"];
const BASE = BASE_FF;
/** Intermedi sense pèrdua (x264 qp 0, 4:4:4) */
export const INTERMEDI = ["-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv444p"];

export interface OpcionsTransicioGl {
  ref: string;
  frag: string;
  uniforms: Record<string, number | number[]>;
  ctx: CtxPrerenderTransicio;
}

/** Renderitza la finestra amb altaveu-gl; si falla, fa la reserva amb xfade (mai no llança per culpa del GL). */
export async function prerenderTransicioGl(o: OpcionsTransicioGl): Promise<FitxerPrerender> {
  const { ctx } = o;
  const nom = createHash("sha1").update(`${o.ref}|${ctx.a}|${ctx.b}|${JSON.stringify(o.uniforms)}`).digest("hex").slice(0, 12);
  const sortida = path.join(ctx.dirTmp, `finestra-${nom}.mkv`);
  const res: FitxerPrerender = { cami: sortida, amplada: ctx.w, alcada: ctx.h, durada: Math.max(1, Math.round(ctx.durada * ctx.fps)) / ctx.fps, teAudio: false };
  if (await glDisponible()) {
    try {
      await renderitzaTransicioGl({ frag: o.frag, uniforms: o.uniforms, a: ctx.a, b: ctx.b, durada: ctx.durada, w: ctx.w, h: ctx.h, fps: ctx.fps, dirTmp: ctx.dirTmp, sortida, signal: ctx.signal, timeoutMs: timeoutGlMs() });
      return res;
    } catch (err) {
      if (ctx.signal?.aborted) throw err;
      logger.warn({ err: String(err), transicio: o.ref }, "[altaveu] altaveu-gl ha fallat: es fa un fos de reserva");
    }
  } else logger.warn({ transicio: o.ref }, "[altaveu] altaveu-gl no és disponible: es fa un fos de reserva");
  const d = res.durada;
  await executaFfmpeg(
    [...BASE, "-i", ctx.a, "-i", ctx.b, "-filter_complex", `[0:v]fps=${ctx.fps},scale=${ctx.w}:${ctx.h},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1[a];[1:v]fps=${ctx.fps},scale=${ctx.w}:${ctx.h},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1[b];[a][b]${filtreReserva(o.ref, d, 0)},trim=duration=${d.toFixed(4)}[v]`, "-map", "[v]", ...INTERMEDI, "-r", String(ctx.fps), sortida],
    ctx.signal,
  );
  return res;
}

