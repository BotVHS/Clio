/**
 * Previsualització de reserva sense WebGL2 (docs/altaveu/v2-pla.md §10.1):
 * Canvas 2D amb `ctx.filter` (equivalències `cssReserva` del catàleg),
 * transicions de fos i lliscament (la resta, tall a la meitat) i màscares
 * aproximades. La UI mostra «Previsualització aproximada».
 */

import { defEfecte } from "@/lib/altaveu/cataleg";
import type { CapaVisual, Escena } from "@/lib/altaveu/escena";
import type { ResolFontCapa } from "./Compositor";

export class Reserva2D {
  private ctx: CanvasRenderingContext2D;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible");
    this.ctx = ctx;
  }

  private capa(c: CapaVisual, resol: ResolFontCapa, k: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, c.opacitat));
    if (c.fonsColor) {
      ctx.fillStyle = c.fonsColor;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    ctx.translate(c.desti.cx * k, c.desti.cy * k);
    ctx.rotate((c.desti.rotacio * Math.PI) / 180);
    ctx.scale(c.mirallH ? -1 : 1, c.mirallV ? -1 : 1);
    const w = c.desti.w * k;
    const h = c.desti.h * k;
    if (c.font.tipus === "color") {
      if (c.font.color2) {
        const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        g.addColorStop(0, c.font.color);
        g.addColorStop(1, c.font.color2);
        ctx.fillStyle = g;
      } else ctx.fillStyle = c.font.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    const f = resol(c);
    if (!f) {
      ctx.fillStyle = "#1E1E1E";
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    const filtres = c.efectes
      .map((e) => defEfecte(e.efecte)?.cssReserva?.(e.params))
      .filter(Boolean)
      .join(" ");
    if (filtres) ctx.filter = filtres;
    const sx = (c.origen.x / f.w) * (f.font as { width: number }).width;
    const sy = (c.origen.y / f.h) * (f.font as { height: number }).height;
    const sw = (c.origen.w / f.w) * (f.font as { width: number }).width;
    const sh = (c.origen.h / f.h) * (f.font as { height: number }).height;
    const src = f.font as CanvasImageSource & { videoWidth?: number; videoHeight?: number };
    // Els vídeos tenen width/height de l'element, no del fitxer
    const ample = src.videoWidth ? src.videoWidth / f.w : null;
    const alt = src.videoHeight ? src.videoHeight / f.h : null;
    try {
      if (ample && alt) ctx.drawImage(src, c.origen.x * ample, c.origen.y * alt, c.origen.w * ample, c.origen.h * alt, -w / 2, -h / 2, w, h);
      else ctx.drawImage(src, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
    } catch {
      /* font encara no pintable */
    }
    ctx.restore();
    // Màscares: només negre/color (els difuminats i pixelats es veuen a l'exportació)
    for (const m of c.mascares) {
      if (m.efecte !== "negre" && m.efecte !== "color") continue;
      ctx.save();
      ctx.fillStyle = m.efecte === "negre" ? "#000" : (m.color ?? "#000");
      ctx.translate(m.cx * this.canvas.width, m.cy * this.canvas.height);
      ctx.rotate((m.rotacio * Math.PI) / 180);
      const mw = m.w * this.canvas.width;
      const mh = m.h * this.canvas.height;
      ctx.beginPath();
      if (m.forma === "rectangle") ctx.rect(-mw / 2, -mh / 2, mw, mh);
      else ctx.ellipse(0, 0, mw / 2, mh / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  pinta(escena: Escena, resol: ResolFontCapa): void {
    const ctx = this.ctx;
    const k = this.canvas.width / escena.w;
    ctx.save();
    ctx.fillStyle = escena.fons;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const pr = escena.principal;
    if (pr.tipus === "simple") this.capa(pr.capa, resol, k);
    else if (pr.tipus === "transicio") {
      const p = pr.progres;
      if (pr.transicio.startsWith("llisca")) {
        const dir = pr.transicio === "llisca-e" ? [-1, 0] : pr.transicio === "llisca-d" ? [1, 0] : pr.transicio === "llisca-a" ? [0, -1] : [0, 1];
        ctx.save();
        ctx.translate(dir[0] * p * this.canvas.width, dir[1] * p * this.canvas.height);
        this.capa(pr.a, resol, k);
        ctx.translate(-dir[0] * this.canvas.width, -dir[1] * this.canvas.height);
        this.capa(pr.b, resol, k);
        ctx.restore();
      } else if (pr.transicio.startsWith("fos") || pr.transicio === "dissol" || pr.transicio === "desenfoca") {
        this.capa(pr.a, resol, k);
        ctx.save();
        ctx.globalAlpha = p;
        this.capa(pr.b, resol, k);
        ctx.restore();
      } else this.capa(p < 0.5 ? pr.a : pr.b, resol, k);
    }
    for (const c of escena.superposicions) this.capa(c, resol, k);
    if (escena.logo) this.capa(escena.logo, resol, k);
    ctx.restore();
  }

  destrueix(): void {}
}
