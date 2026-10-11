/** Pintor de la capa «document» (E8): pàgina amb zoom/panoràmica i ressaltat. */

import type { PropsDocument } from "../document";
import { camiRectangle, facilita, progres, rgba } from "./comu";
import type { Ctx2D, EntornPintura, ImatgePintable, OpcionsPintura } from "./tipus";

function midaImatge(im: ImatgePintable): { w: number; h: number } {
  return { w: im.naturalWidth || im.videoWidth || im.width || 1, h: im.naturalHeight || im.videoHeight || im.height || 1 };
}

/** Vista (centre i escala) a l'instant tRel */
export function vistaDocument(p: PropsDocument, tRel: number): { x: number; y: number; escala: number } {
  const z = p.zoom;
  const f = facilita.suau(progres(tRel, z.inici, z.durada));
  // L'escala s'interpola en logaritme (el zoom es percep constant)
  const escala = Math.exp(Math.log(z.de.escala) + (Math.log(z.a.escala) - Math.log(z.de.escala)) * f);
  return { x: z.de.x + (z.a.x - z.de.x) * f, y: z.de.y + (z.a.y - z.de.y) * f, escala };
}

export function pintaDocument(ctx: Ctx2D, p: PropsDocument, o: OpcionsPintura, e: EntornPintura): boolean {
  const { w, h, escala: s } = o;
  ctx.clearRect(0, 0, w, h);
  const marge = p.ombra ? 24 * s : 0;
  const bx = marge;
  const by = marge;
  const bw = w - marge * 2;
  const bh = h - marge * 2;
  const radi = p.radi * s;
  if (p.ombra) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 18 * s;
    ctx.shadowOffsetY = 6 * s;
    camiRectangle(ctx, bx, by, bw, bh, radi);
    ctx.fillStyle = p.fons ?? "#FFFFFF";
    ctx.fill();
    ctx.restore();
  } else if (p.fons) {
    camiRectangle(ctx, bx, by, bw, bh, radi);
    ctx.fillStyle = p.fons;
    ctx.fill();
  }
  const im = p.recursId ? e.imatge(p.recursId) : null;
  ctx.save();
  camiRectangle(ctx, bx, by, bw, bh, radi);
  ctx.clip();
  if (!im) {
    ctx.fillStyle = "#E6E6E6";
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    return false;
  }
  const { w: iw, h: ih } = midaImatge(im);
  const v = vistaDocument(p, o.tRel);
  const k = Math.min(bw / iw, bh / ih) * v.escala;
  // El punt (x, y) de la pàgina va al centre de la caixa
  const ox = bx + bw / 2 - v.x * iw * k;
  const oy = by + bh / 2 - v.y * ih * k;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(im, ox, oy, iw * k, ih * k);

  const r = p.ressaltat;
  if (r) {
    const a = r.durada > 0 ? facilita.sortida(progres(o.tRel, r.aparicio, r.durada)) : o.tRel >= r.aparicio ? 1 : 0;
    if (a > 0) {
      const rx = ox + r.x * iw * k;
      const ry = oy + r.y * ih * k;
      const rw = r.w * iw * k;
      const rh = r.h * ih * k;
      if (r.mode === "focus") {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx, by, bw, bh);
        camiRectangle(ctx, rx, ry, rw, rh, 6 * s, false);
        ctx.fillStyle = `rgba(0,0,0,${0.55 * a})`;
        ctx.fill("evenodd");
        ctx.restore();
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = rgba(r.color, a);
        camiRectangle(ctx, rx, ry, rw, rh, 6 * s);
        ctx.stroke();
      } else if (r.mode === "marcador") {
        ctx.fillStyle = rgba(r.color, 0.42);
        ctx.fillRect(rx, ry, rw * a, rh);
      } else {
        // Marc que es dibuixa
        const g = 8 * s;
        const per = 2 * (rw + rh);
        ctx.lineWidth = g;
        ctx.strokeStyle = r.color;
        ctx.lineJoin = "round";
        ctx.setLineDash([per * a, per]);
        camiRectangle(ctx, rx - g / 2, ry - g / 2, rw + g, rh + g, 8 * s);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  ctx.restore();
  return true;
}
