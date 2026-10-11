/** Pintor de la capa «targeta» (E9): titular, publicació, cita de premsa i dada. */

import type { FontId } from "../../base";
import type { PropsTargeta } from "../targeta";
import { camiRectangle, clamp01, facilita, fontCss, formatNumero, partirLinies, progres, retalla, rgba, textSobre } from "./comu";
import type { Ctx2D, EntornPintura, OpcionsPintura } from "./tipus";

interface C {
  ctx: Ctx2D;
  p: PropsTargeta;
  e: EntornPintura;
  s: number;
  t: number;
}

function f(c: C, mida: number, pes: number, font: FontId = c.p.font): string {
  return fontCss(c.e, font, mida * c.s, pes, font === c.p.font ? c.p.fontActiu : null);
}

/** Opacitat i desplaçament de l'element i (aparició escalonada) */
function aparicio(c: C, i: number): number {
  if (c.p.entrada <= 0) return 1;
  return facilita.sortida(progres(c.t, i * c.p.entrada * 0.25, c.p.entrada));
}

function blocText(c: C, text: string, x: number, y: number, max: number, mida: number, pes: number, interlinia: number, maxLinies: number, color: string, i: number): number {
  const { ctx } = c;
  const a = aparicio(c, i);
  ctx.font = f(c, mida, pes);
  const linies = partirLinies(ctx, text, max, maxLinies);
  ctx.fillStyle = color;
  ctx.globalAlpha = a;
  const lh = mida * interlinia * c.s;
  linies.forEach((l, k) => ctx.fillText(l, x, y + (1 - a) * 20 * c.s + k * lh));
  ctx.globalAlpha = 1;
  return y + linies.length * lh;
}

export function pintaTargeta(ctx: Ctx2D, p: PropsTargeta, o: OpcionsPintura, e: EntornPintura): void {
  const { w, h, escala: s } = o;
  ctx.clearRect(0, 0, w, h);
  const c: C = { ctx, p, e, s, t: o.tRel };
  const a0 = aparicio(c, 0);
  ctx.save();
  ctx.globalAlpha = clamp01(a0 * 1.5);
  camiRectangle(ctx, 0, 0, w, h, 22 * s);
  ctx.fillStyle = p.fons;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.clip();
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const pad = 44 * s;
  const max = w - pad * 2;
  const secundari = rgba(p.colorText, 0.65);

  switch (p.plantilla) {
    case "titular": {
      ctx.fillStyle = p.accent;
      ctx.fillRect(0, 0, 12 * s, h * a0);
      let y = pad;
      if (p.mitja) {
        ctx.font = f(c, 28, 800);
        ctx.fillStyle = p.accent;
        ctx.globalAlpha = aparicio(c, 1);
        ctx.fillText(retalla(ctx, p.mitja.toLocaleUpperCase("ca"), max), pad, y);
        ctx.globalAlpha = 1;
        y += 52 * s;
      }
      y = blocText(c, p.titol, pad, y, max, 54, 900, 1.12, 4, p.colorText, 2) + 18 * s;
      if (p.text) blocText(c, p.text, pad, y, max, 30, 400, 1.35, 3, secundari, 3);
      peu(c, [p.data, p.url].filter(Boolean).join(" · "), pad, h - pad - 26 * s, max, 4);
      break;
    }
    case "tuit": {
      const r = 34 * s;
      ctx.globalAlpha = aparicio(c, 1);
      ctx.beginPath();
      ctx.arc(pad + r, pad + r, r, 0, Math.PI * 2);
      ctx.fillStyle = p.accent;
      ctx.fill();
      ctx.fillStyle = textSobre(p.accent);
      ctx.font = f(c, 32, 800);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText((p.mitja.trim()[0] ?? "·").toLocaleUpperCase("ca"), pad + r, pad + r + 1 * s);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = f(c, 32, 800);
      ctx.fillStyle = p.colorText;
      ctx.fillText(retalla(ctx, p.mitja, max - r * 2 - 20 * s), pad + r * 2 + 20 * s, pad + 4 * s);
      ctx.font = f(c, 26, 400);
      ctx.fillStyle = secundari;
      ctx.fillText(retalla(ctx, p.autor, max - r * 2 - 20 * s), pad + r * 2 + 20 * s, pad + 42 * s);
      ctx.globalAlpha = 1;
      const y = pad + r * 2 + 28 * s;
      blocText(c, p.titol, pad, y, max, 38, 400, 1.32, 6, p.colorText, 2);
      const m = p.metriques;
      const txt = [p.data, m ? `${formatNumero(m.respostes)} respostes · ${formatNumero(m.comparticions)} comparticions · ${formatNumero(m.likes)} m'agrada` : ""].filter(Boolean).join("   ");
      peu(c, txt, pad, h - pad - 26 * s, max, 3);
      break;
    }
    case "cita-premsa": {
      ctx.globalAlpha = aparicio(c, 1);
      ctx.font = f(c, 160, 900, "montserrat");
      ctx.fillStyle = p.accent;
      ctx.fillText("«", pad - 8 * s, pad - 36 * s);
      ctx.globalAlpha = 1;
      const y = blocText(c, p.titol.replace(/^[«"“]+|[»"”]+$/g, ""), pad, pad + 120 * s, max, 46, 800, 1.2, 5, p.colorText, 2);
      ctx.font = f(c, 28, 600);
      ctx.fillStyle = p.accent;
      ctx.globalAlpha = aparicio(c, 3);
      const peuTxt = [p.mitja, p.autor].filter(Boolean).join(" · ");
      if (peuTxt) ctx.fillText(retalla(ctx, `— ${peuTxt}`, max), pad, Math.min(h - pad - 30 * s, y + 24 * s));
      ctx.globalAlpha = 1;
      break;
    }
    case "dada": {
      const a = aparicio(c, 1);
      // Si la xifra és un número, compta fins al valor
      const net = p.titol.replace(/\./g, "").replace(",", ".");
      const n = Number(net);
      const xifra = Number.isFinite(n) && /^-?[\d.,]+$/.test(p.titol.trim()) ? formatNumero(n * a, (net.split(".")[1] ?? "").length) : p.titol;
      ctx.font = f(c, 150, 900);
      let mida = 150;
      const amp = ctx.measureText(xifra).width;
      if (amp > max) mida = (150 * max) / amp;
      ctx.font = f(c, mida, 900);
      ctx.fillStyle = p.accent;
      ctx.globalAlpha = clamp01(a * 2);
      ctx.fillText(xifra, pad, pad);
      ctx.globalAlpha = 1;
      blocText(c, p.text, pad, pad + mida * 1.08 * s, max, 42, 800, 1.2, 3, p.colorText, 2);
      peu(c, p.mitja, pad, h - pad - 26 * s, max, 3);
      break;
    }
  }
  ctx.restore();
}

function peu(c: C, text: string, x: number, y: number, max: number, i: number): void {
  if (!text) return;
  const { ctx } = c;
  ctx.font = f(c, 24, 600);
  ctx.fillStyle = rgba(c.p.colorText, 0.55);
  ctx.globalAlpha = aparicio(c, i);
  ctx.fillText(retalla(ctx, text, max), x, y);
  ctx.globalAlpha = 1;
}
