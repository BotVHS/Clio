/**
 * Pintor de la capa «grafic-dades» (E2, E10). Mateix codi al navegador i al
 * servidor (vegeu ./tipus.ts). Tot es dibuixa en px del llenç a partir de px
 * de referència × `escala`.
 */

import type { FontId } from "../../base";
import { esComptadorTemps, type PropsGraficDades, type SentitVot } from "../grafic-dades";
import { camiRectangle, clamp01, facilita, fontCss, formatNumero, formatTemps, progres, retalla, rgba } from "./comu";
import type { Ctx2D, EntornPintura, OpcionsPintura } from "./tipus";

export const COLORS_VOT: Record<SentitVot, string> = { FAVOR: "#3FA37A", CONTRA: "#E5484D", ABSTENCIO: "#A3A3A3", ABSENT: "#5C5C5C" };
export const NOMS_VOT: Record<SentitVot, string> = { FAVOR: "A favor", CONTRA: "En contra", ABSTENCIO: "Abstenció", ABSENT: "Absent" };
const NOMS_RESULTAT = { APROVAT: "Aprovada", REBUTJAT: "Rebutjada", RETIRAT: "Retirada", ALTRE: "" } as const;

interface Ctx {
  ctx: Ctx2D;
  p: PropsGraficDades;
  e: EntornPintura;
  s: number;
  w: number;
  h: number;
  t: number;
}

function font(c: Ctx, mida: number, pes = 800, f: FontId = c.p.font): string {
  return fontCss(c.e, f, mida * c.s, pes, c.p.fontActiu);
}

function colorSerie(p: PropsGraficDades, i: number): string {
  return p.dades[i]?.color ?? p.paleta[i % p.paleta.length] ?? "#4C8BD9";
}

/** Progrés animat de l'element i (retard escalonat) */
function anim(c: Ctx, i: number): number {
  const { durAnim, retard } = c.p;
  if (durAnim <= 0) return 1;
  return facilita.sortida(progres(c.t, i * retard, durAnim));
}

function valor(p: PropsGraficDades, v: number, decimals = p.decimals): string {
  return `${p.prefix}${formatNumero(v, decimals)}${p.sufix}`;
}

/** Fons i títol; retorna la zona útil (px) */
function marc(c: Ctx): { x: number; y: number; w: number; h: number } {
  const { ctx, p, s, w, h } = c;
  const pad = (p.fons ? 36 : 8) * s;
  if (p.fons && p.opacitatFons > 0) {
    camiRectangle(ctx, 0, 0, w, h, 24 * s);
    ctx.fillStyle = rgba(p.fons, p.opacitatFons);
    ctx.fill();
  }
  let y = pad;
  if (p.titol.trim()) {
    ctx.font = font(c, 44);
    ctx.fillStyle = p.colorText;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(retalla(ctx, p.titol.trim(), w - pad * 2), pad, y);
    y += 64 * s;
  }
  return { x: pad, y, w: w - pad * 2, h: h - y - pad };
}

function columnes(c: Ctx, horitzontal: boolean): void {
  const { ctx, p, s } = c;
  const z = marc(c);
  const n = p.dades.length;
  if (!n) return;
  const max = p.maxim ?? Math.max(1e-9, ...p.dades.map((d) => Math.abs(d.valor)));
  ctx.textBaseline = "middle";
  if (!horitzontal) {
    const etiquetes = 44 * s;
    const valors = p.mostraValors ? 46 * s : 0;
    const altMax = Math.max(1, z.h - etiquetes - valors);
    const pas = z.w / n;
    const amp = pas * 0.62;
    for (let i = 0; i < n; i++) {
      const d = p.dades[i];
      const a = anim(c, i);
      const hb = (Math.abs(d.valor) / max) * altMax * a;
      const x = z.x + pas * i + (pas - amp) / 2;
      const base = z.y + valors + altMax;
      camiRectangle(ctx, x, base - hb, amp, Math.max(0, hb), Math.min(10 * s, amp / 4));
      ctx.fillStyle = colorSerie(p, i);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = p.colorText;
      ctx.font = font(c, 30, 600);
      ctx.fillText(retalla(ctx, d.etiqueta, pas * 0.95), x + amp / 2, base + etiquetes / 2 + 4 * s);
      if (p.mostraValors && a > 0.02) {
        ctx.globalAlpha = clamp01(a * 1.5);
        ctx.font = font(c, 34, 800);
        ctx.fillText(valor(p, d.valor * a), x + amp / 2, base - hb - 26 * s);
        ctx.globalAlpha = 1;
      }
    }
    return;
  }
  const fila = z.h / n;
  const gruix = Math.min(fila * 0.62, 70 * s);
  ctx.font = font(c, 30, 600);
  const etiqueta = Math.min(z.w * 0.32, Math.max(...p.dades.map((d) => ctx.measureText(d.etiqueta).width)) + 16 * s);
  const valors = p.mostraValors ? 150 * s : 0;
  const ampMax = Math.max(1, z.w - etiqueta - valors);
  for (let i = 0; i < n; i++) {
    const d = p.dades[i];
    const a = anim(c, i);
    const y = z.y + fila * i + fila / 2;
    const wb = (Math.abs(d.valor) / max) * ampMax * a;
    ctx.textAlign = "left";
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 30, 600);
    ctx.fillText(retalla(ctx, d.etiqueta, etiqueta - 12 * s), z.x, y);
    camiRectangle(ctx, z.x + etiqueta, y - gruix / 2, Math.max(0, wb), gruix, Math.min(8 * s, gruix / 4));
    ctx.fillStyle = colorSerie(p, i);
    ctx.fill();
    if (p.mostraValors && a > 0.02) {
      ctx.fillStyle = p.colorText;
      ctx.font = font(c, 32, 800);
      ctx.globalAlpha = clamp01(a * 1.5);
      ctx.fillText(valor(p, d.valor * a), z.x + etiqueta + wb + 12 * s, y);
      ctx.globalAlpha = 1;
    }
  }
}

function sectors(c: Ctx, donut: boolean): void {
  const { ctx, p, s } = c;
  const z = marc(c);
  const total = p.dades.reduce((a, d) => a + Math.max(0, d.valor), 0) || 1;
  const llegenda = Math.min(z.w * 0.42, 320 * s);
  const r = Math.max(4, Math.min((z.w - llegenda) / 2, z.h / 2) - 4 * s);
  const cx = z.x + r + 2 * s;
  const cy = z.y + z.h / 2;
  const a = c.p.durAnim > 0 ? facilita.sortida(progres(c.t, 0, c.p.durAnim)) : 1;
  let ang = -Math.PI / 2;
  p.dades.forEach((d, i) => {
    const frac = Math.max(0, d.valor) / total;
    const da = frac * Math.PI * 2 * a;
    ctx.beginPath();
    if (donut) {
      ctx.arc(cx, cy, r, ang, ang + da);
      ctx.arc(cx, cy, r * 0.58, ang + da, ang, true);
    } else {
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, ang, ang + da);
    }
    ctx.closePath();
    ctx.fillStyle = colorSerie(p, i);
    ctx.fill();
    ang += da;
  });
  if (donut && p.dades.length) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, Math.max(20, (r / s) * 0.36), 900);
    const pct = (Math.max(0, p.dades[0].valor) / total) * 100 * a;
    ctx.fillText(`${formatNumero(pct, 0)} %`, cx, cy);
  }
  // Llegenda
  const lx = z.x + z.w - llegenda + 12 * s;
  const fila = Math.min(56 * s, z.h / Math.max(1, p.dades.length));
  const y0 = cy - (fila * p.dades.length) / 2 + fila / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  p.dades.forEach((d, i) => {
    const y = y0 + i * fila;
    ctx.globalAlpha = clamp01(anim(c, i) * 1.4);
    camiRectangle(ctx, lx, y - 12 * s, 24 * s, 24 * s, 4 * s);
    ctx.fillStyle = colorSerie(p, i);
    ctx.fill();
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 28, 600);
    const txt = p.mostraValors ? `${d.etiqueta} · ${formatNumero((Math.max(0, d.valor) / total) * 100, 0)} %` : d.etiqueta;
    ctx.fillText(retalla(ctx, txt, llegenda - 48 * s), lx + 36 * s, y);
    ctx.globalAlpha = 1;
  });
}

function comptador(c: Ctx, percentatge: boolean): void {
  const { ctx, p, s, w, h } = c;
  if (p.fons && p.opacitatFons > 0) {
    camiRectangle(ctx, 0, 0, w, h, 24 * s);
    ctx.fillStyle = rgba(p.fons, p.opacitatFons);
    ctx.fill();
  }
  const a = p.durAnim > 0 ? facilita.sortida(progres(c.t, 0, p.durAnim)) : 1;
  const v = p.de + (p.a - p.de) * a;
  const teTitol = !!p.titol.trim();
  let x = w / 2;
  if (percentatge) {
    const r = Math.min(h * 0.38, w * 0.2);
    const cx = r + 24 * s;
    const cy = h / 2;
    ctx.lineWidth = r * 0.22;
    ctx.lineCap = "round";
    ctx.strokeStyle = rgba(p.colorText, 0.18);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = p.paleta[0] ?? "#4C8BD9";
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(v / 100));
    ctx.stroke();
    x = cx + r + 32 * s + (w - (cx + r + 32 * s)) / 2;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = p.colorText;
  const midaNum = Math.min(h / s * (teTitol ? 0.5 : 0.7), 220);
  ctx.font = font(c, midaNum, 900);
  const zona = percentatge ? w - (x - (w - x)) : w;
  let txt = valor(p, v);
  if (ctx.measureText(txt).width > zona * 0.94) {
    ctx.font = font(c, (midaNum * zona * 0.94) / Math.max(1, ctx.measureText(txt).width), 900);
    txt = valor(p, v);
  }
  ctx.fillText(txt, x, teTitol ? h * 0.42 : h / 2);
  if (teTitol) {
    ctx.font = font(c, Math.min(midaNum * 0.3, 48), 600);
    ctx.fillStyle = rgba(p.colorText, 0.85);
    ctx.fillText(retalla(ctx, p.titol.trim(), zona * 0.94), x, h * 0.78);
  }
}

function votacio(c: Ctx): void {
  const { ctx, p, s } = c;
  const v = p.votacio;
  const z = marc(c);
  if (!v) return;
  const comptes: Record<SentitVot, number> = { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0 };
  for (const g of v.grups) comptes[g.vot] += g.vots ?? 1;
  const resultat = NOMS_RESULTAT[v.resultat];
  let y = z.y;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  if (v.punt.trim()) {
    ctx.font = font(c, 30, 600);
    ctx.fillStyle = rgba(p.colorText, 0.8);
    ctx.fillText(retalla(ctx, v.punt.trim(), z.w), z.x, y);
    y += 46 * s;
  }
  if (resultat) {
    const ar = facilita.rebot(progres(c.t, 0.2, 0.5));
    ctx.font = font(c, 40, 900);
    const tw = ctx.measureText(resultat).width + 36 * s;
    ctx.save();
    ctx.translate(z.x + tw / 2, y + 30 * s);
    ctx.scale(Math.max(0.01, ar), Math.max(0.01, ar));
    camiRectangle(ctx, -tw / 2, -30 * s, tw, 60 * s, 8 * s);
    ctx.fillStyle = v.resultat === "APROVAT" ? COLORS_VOT.FAVOR : v.resultat === "REBUTJAT" ? COLORS_VOT.CONTRA : "#5C5C5C";
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(resultat, 0, 2 * s);
    ctx.restore();
    y += 84 * s;
  }
  // Barres per sentit
  const sentits: SentitVot[] = ["FAVOR", "CONTRA", "ABSTENCIO"];
  const total = Math.max(1, sentits.reduce((a, k) => a + comptes[k], 0));
  const fila = 58 * s;
  ctx.textBaseline = "middle";
  sentits.forEach((k, i) => {
    const a = anim(c, i);
    const yy = y + i * fila + fila / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 30, 600);
    ctx.fillText(NOMS_VOT[k], z.x, yy);
    const x0 = z.x + 200 * s;
    const amp = Math.max(1, z.w - 200 * s - 80 * s);
    camiRectangle(ctx, x0, yy - 18 * s, amp, 36 * s, 6 * s);
    ctx.fillStyle = rgba(p.colorText, 0.12);
    ctx.fill();
    camiRectangle(ctx, x0, yy - 18 * s, (amp * comptes[k] * a) / total, 36 * s, 6 * s);
    ctx.fillStyle = COLORS_VOT[k];
    ctx.fill();
    ctx.textAlign = "right";
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 34, 900);
    ctx.fillText(String(Math.round(comptes[k] * a)), z.x + z.w, yy);
  });
  y += sentits.length * fila + 20 * s;
  // Grups amb el seu color i el sentit del vot
  const cols = 2;
  const ampCol = z.w / cols;
  const filaG = 48 * s;
  ctx.textAlign = "left";
  v.grups.forEach((g, i) => {
    const a = clamp01(anim(c, i + 3) * 1.4);
    if (a <= 0) return;
    const col = i % cols;
    const fi = Math.floor(i / cols);
    const xx = z.x + col * ampCol;
    const yy = y + fi * filaG + filaG / 2;
    if (yy > z.y + z.h + 8 * s) return;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(xx + 12 * s, yy, 12 * s, 0, Math.PI * 2);
    ctx.fillStyle = g.color;
    ctx.fill();
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 28, 600);
    const etiqueta = NOMS_VOT[g.vot];
    ctx.font = font(c, 26, 800);
    const we = ctx.measureText(etiqueta).width;
    ctx.fillStyle = COLORS_VOT[g.vot];
    ctx.fillText(etiqueta, xx + ampCol - we - 16 * s, yy);
    ctx.fillStyle = p.colorText;
    ctx.font = font(c, 28, 600);
    ctx.fillText(retalla(ctx, g.nom, ampCol - we - 72 * s), xx + 34 * s, yy);
    ctx.globalAlpha = 1;
  });
}

/** Segons que mostra un comptador de temps a tRel */
export function segonsComptador(p: PropsGraficDades, tRel: number): number {
  const t = p.temps ?? { inici: 0, limit: 0, format: "mm:ss" as const, colorAvis: "#E5484D" };
  switch (p.tipus) {
    case "compte-enrere":
      return Math.max(0, t.inici - tRel);
    case "rellotge":
      return ((t.hora ?? 0) + tRel) % 86400;
    default:
      return t.inici + Math.max(0, tRel);
  }
}

function temps(c: Ctx): void {
  const { ctx, p, s, w, h } = c;
  const t = p.temps ?? { inici: 0, limit: 0, format: "mm:ss" as const, colorAvis: "#E5484D" };
  if (p.fons && p.opacitatFons > 0) {
    camiRectangle(ctx, 0, 0, w, h, 24 * s);
    ctx.fillStyle = rgba(p.fons, p.opacitatFons);
    ctx.fill();
  }
  const seg = segonsComptador(p, c.t);
  const passat = p.tipus === "intervencio" && t.limit > 0 && seg > t.limit;
  const avis = passat || (p.tipus === "compte-enrere" && seg <= 3 && t.inici > 3);
  const teTitol = !!p.titol.trim();
  const intervencio = p.tipus === "intervencio" && t.limit > 0;
  const zonaNum = h - (teTitol ? 64 * s : 0) - (intervencio ? 40 * s : 0);
  const txt = p.tipus === "rellotge" ? formatTemps(seg, "hh:mm:ss") : passat ? `+${formatTemps(seg - t.limit, t.format)}` : formatTemps(seg, t.format);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let mida = (zonaNum / s) * 0.72;
  ctx.font = font(c, mida, 800, "inter");
  const amp = ctx.measureText(txt.replace(/\d/g, "0")).width;
  if (amp > w * 0.9) {
    mida = (mida * w * 0.9) / amp;
    ctx.font = font(c, mida, 800, "inter");
  }
  ctx.fillStyle = avis ? t.colorAvis : p.colorText;
  // Xifres d'amplada fixa: cada caràcter centrat a la seva cel·la (no balla)
  const cel = ctx.measureText("0").width;
  const amples = Array.from(txt).map((ch) => (/\d/.test(ch) ? cel : ctx.measureText(ch).width));
  const total = amples.reduce((a, b) => a + b, 0);
  let x = w / 2 - total / 2;
  const y = (teTitol ? 64 * s : 0) + zonaNum / 2;
  Array.from(txt).forEach((ch, i) => {
    ctx.fillText(ch, x + amples[i] / 2, y);
    x += amples[i];
  });
  if (teTitol) {
    ctx.font = font(c, 32, 600);
    ctx.fillStyle = rgba(p.colorText, 0.8);
    ctx.fillText(retalla(ctx, p.titol.trim(), w * 0.92), w / 2, 36 * s);
  }
  if (intervencio) {
    const by = h - 30 * s;
    const bx = 32 * s;
    const bw = w - 64 * s;
    camiRectangle(ctx, bx, by - 6 * s, bw, 12 * s, 6 * s);
    ctx.fillStyle = rgba(p.colorText, 0.15);
    ctx.fill();
    camiRectangle(ctx, bx, by - 6 * s, bw * clamp01(seg / t.limit), 12 * s, 6 * s);
    ctx.fillStyle = passat ? t.colorAvis : (p.paleta[0] ?? "#4C8BD9");
    ctx.fill();
  }
}

export function pintaGraficDades(ctx: Ctx2D, p: PropsGraficDades, o: OpcionsPintura, e: EntornPintura): void {
  ctx.clearRect(0, 0, o.w, o.h);
  const c: Ctx = { ctx, p, e, s: o.escala, w: o.w, h: o.h, t: o.tRel };
  ctx.save();
  switch (p.tipus) {
    case "columnes":
      columnes(c, false);
      break;
    case "barres":
      columnes(c, true);
      break;
    case "donut":
      sectors(c, true);
      break;
    case "pastis":
      sectors(c, false);
      break;
    case "comptador":
      comptador(c, false);
      break;
    case "percentatge":
      comptador(c, true);
      break;
    case "votacio":
      votacio(c);
      break;
    default:
      if (esComptadorTemps(p.tipus)) temps(c);
  }
  ctx.restore();
}

/** Instant a partir del qual el gràfic ja no canvia (null = sempre canvia: comptadors de temps) */
export function fiAnimacioGrafic(p: PropsGraficDades): number | null {
  if (esComptadorTemps(p.tipus)) return null;
  const n = p.tipus === "votacio" ? 3 + (p.votacio?.grups.length ?? 0) : Math.max(1, p.dades.length);
  return Math.max(0.7, p.durAnim + p.retard * n);
}
