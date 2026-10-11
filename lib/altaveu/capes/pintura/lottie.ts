/** Pintor de la capa «lottie» (E3): navegador i servidor. */

import type { PropsLottie } from "../lottie";
import { lottieDeColeccio } from "../lottie/coleccio";
import { fotogramaLottie, pintaLottie } from "../lottie/reproductor";
import type { AnimacioLottie } from "../lottie/tipus";
import type { Ctx2D, EntornPintura, OpcionsPintura } from "./tipus";

export function animacioDe(p: PropsLottie, e: EntornPintura): AnimacioLottie | null {
  return p.origen === "coleccio" ? (lottieDeColeccio(p.ref)?.anim ?? null) : e.lottie(p.ref);
}

export function pintaCapaLottie(ctx: Ctx2D, p: PropsLottie, o: OpcionsPintura, e: EntornPintura): boolean {
  ctx.clearRect(0, 0, o.w, o.h);
  const a = animacioDe(p, e);
  if (!a) return false;
  pintaLottie(ctx, a, { fotograma: fotogramaLottie(a, o.tRel, p.velocitat, p.bucle), w: o.w, h: o.h, color: p.color });
  return true;
}
