/**
 * Pintor del TEXT RIC (E1, E7, E11): estils per tram (font, pes, color, mida),
 * degradat, contorns i ombres múltiples, fons, animació per lletra / paraula /
 * línia amb retard escalonat, text en camí (arc, cercle, ona) i farciment amb
 * un vídeo o imatge (el vídeo es veu dins de les lletres).
 *
 * Mateix codi al navegador (CapaGrafics → motor/registre/capes/text-ric.tsx) i
 * al servidor (render/registre/clips/text-ric.ts, @napi-rs/canvas).
 *
 * Ordre de pintura (un sol camí per a tots els casos):
 *   1. farciment dels glifs (color del tram; o blanc i, a sobre amb
 *      «source-in», el degradat o el vídeo en coordenades del bloc);
 *   2. amb «destination-over» (per sota del que ja hi ha): contorns del més
 *      prim al més gruixut, ombres i, finalment, el fons (caixa).
 * Les ombres es pinten amb el truc del desplaçament: el glif es dibuixa fora del
 * llenç i l'ombra (shadowOffset, en px del dispositiu) torna al seu lloc.
 */

import { FONTS, FORMATS, escalaFormat, type EstilText, type FormatClip } from "../../base";
import type { ClipText } from "../../edicio";
import { estatGrafic } from "../../escena";
import { estilDeCaracter, tipografiaDe } from "../text-ric";
import { camiRectangle, clamp01, facilita, fontCss, rgba } from "./comu";
import type { Ctx2D, EntornPintura, ImatgePintable } from "./tipus";

interface Glif {
  ch: string;
  /** índex (UTF-16) dins del text */
  i: number;
  /** ordre entre els caràcters visibles (sense «\n»), per a l'animació «escriu» */
  ordre: number;
  estil: EstilText;
  font: string;
  /** px del llenç */
  mida: number;
  amp: number;
  /** centre del glif i angle (coordenades del bloc, origen al centre del bloc) */
  cx: number;
  cy: number;
  angle: number;
  /** desplaçament de la línia de base respecte del centre del glif */
  base: number;
  linia: number;
  paraula: number;
  /** índex entre les lletres (sense espais) */
  lletra: number;
  espai: boolean;
}

export interface DisposicioText {
  glifs: Glif[];
  /** caixa del text (sense marges), centrada a l'origen */
  w: number;
  h: number;
  /** marge per contorns, ombres i fons */
  marge: number;
  /** caixa de fons (px) */
  caixa: { pad: number; radi: number; color: string; opacitat: number } | null;
  total: number;
  unitats: { lletra: number; paraula: number; linia: number };
}

export interface OpcionsTextRic {
  format: FormatClip;
  tRel: number;
  /** px del llenç per px de sortida */
  kOut: number;
  /** centre del bloc al llenç (per defecte, el centre del llenç) */
  centre?: { x: number; y: number };
  /** imatge o fotograma de vídeo per al farciment (E7) */
  farciment?: ImatgePintable | null;
  /** força la proporció revelada (si no, la de l'animació «escriu») */
  revela?: number;
}

const OFF_OMBRA = 20000;

function midaImatge(im: ImatgePintable): { w: number; h: number } {
  return { w: im.videoWidth || im.naturalWidth || im.width || 1, h: im.videoHeight || im.naturalHeight || im.height || 1 };
}

function majuscula(ch: string, si: boolean): string {
  if (!si) return ch;
  const u = ch.toLocaleUpperCase("ca");
  return u.length === ch.length ? u : ch;
}

const cache = new Map<string, DisposicioText>();

/** Disposició dels glifs (cau a memòria: només depèn del text, l'estil, el format i l'escala) */
export function disposaTextRic(ctx: Ctx2D, c: ClipText, entorn: EntornPintura, format: FormatClip, kOut: number): DisposicioText {
  const clau = JSON.stringify([c.text, c.estil, c.trams, c.estilRic, c.ampladaMax, c.cami, c.ext, format, Math.round(kOut * 1000), entorn.familia("inter")]);
  const hit = cache.get(clau);
  if (hit) return hit;
  const s = kOut * escalaFormat(format);
  const F = FORMATS[format];
  const maxW = Math.max(100, c.ampladaMax * F.w * (1 - F.safe.esquerra - F.safe.dreta)) * kOut;
  const tip = tipografiaDe(c);
  const espaiat = (tip?.espaiat ?? 0) * s;
  const pesDe = (i: number, e: EstilText) => {
    let p = tip?.pes ?? FONTS[e.font]?.pes ?? 400;
    for (const t of tip?.trams ?? []) if (i >= t.inici && i < t.fi) p = t.pes;
    return p;
  };

  // 1. Caràcters amb estil i font
  interface Car {
    ch: string;
    i: number;
    estil: EstilText;
    font: string;
    mida: number;
  }
  const cars: Car[] = [];
  let j = 0;
  for (const ch0 of Array.from(c.text || " ")) {
    const estil = estilDeCaracter(c, j);
    const ch = majuscula(ch0, estil.majuscules);
    cars.push({ ch, i: j, estil, font: fontCss(entorn, estil.font, estil.mida * s, pesDe(j, estil), estil.fontActiu), mida: estil.mida * s });
    j += ch0.length;
  }

  // 2. Avanços: trams consecutius amb la mateixa font, mesurats per prefix (conserva el kerning)
  const amp: number[] = new Array(cars.length).fill(0);
  const metriques = new Map<string, { asc: number; desc: number }>();
  let k = 0;
  while (k < cars.length) {
    let fi = k;
    while (fi < cars.length && cars[fi].font === cars[k].font && cars[fi].ch !== "\n") fi++;
    if (fi === k) {
      k++;
      continue;
    }
    ctx.font = cars[k].font;
    let prev = 0;
    let acum = "";
    for (let q = k; q < fi; q++) {
      acum += cars[q].ch;
      const w = ctx.measureText(acum).width;
      amp[q] = w - prev + espaiat;
      prev = w;
    }
    if (!metriques.has(cars[k].font)) {
      const m = ctx.measureText("Hg");
      const asc = Number.isFinite(m.fontBoundingBoxAscent) && m.fontBoundingBoxAscent > 0 ? m.fontBoundingBoxAscent : cars[k].mida * 0.95;
      const desc = Number.isFinite(m.fontBoundingBoxDescent) && m.fontBoundingBoxDescent > 0 ? m.fontBoundingBoxDescent : cars[k].mida * 0.25;
      metriques.set(cars[k].font, { asc, desc });
    }
    k = fi;
  }

  // 3. Línies (salts explícits i ajust per paraules; al camí, sense ajust)
  const linies: number[][] = [[]];
  const ambAjust = !c.cami;
  let ample = 0;
  let paraula: number[] = [];
  const tancaParaula = () => {
    if (!paraula.length) return;
    const wp = paraula.reduce((a, q) => a + amp[q], 0);
    const l = linies[linies.length - 1];
    if (ambAjust && l.length && ample + wp > maxW + 0.5) {
      // l'espai final no compta
      while (l.length && cars[l[l.length - 1]].ch === " ") l.pop();
      linies.push([...paraula]);
      ample = wp;
    } else {
      l.push(...paraula);
      ample += wp;
    }
    paraula = [];
  };
  cars.forEach((car, q) => {
    if (car.ch === "\n") {
      tancaParaula();
      linies.push([]);
      ample = 0;
      return;
    }
    if (car.ch === " ") {
      tancaParaula();
      const l = linies[linies.length - 1];
      if (l.length) {
        l.push(q);
        ample += amp[q];
      }
      return;
    }
    paraula.push(q);
  });
  tancaParaula();

  // 4. Mides de línia i posicions (caixa centrada a l'origen)
  const interlineat = Math.max(0.7, Math.min(1.7, c.estil.interlineat / 1.2));
  const infoLinies = linies.map((l) => {
    const visibles = l.filter((q, n) => !(cars[q].ch === " " && n === l.length - 1));
    const w = visibles.reduce((a, q) => a + amp[q], 0) - (visibles.length ? espaiat : 0);
    let asc = 0;
    let desc = 0;
    for (const q of l.length ? l : []) {
      const m = metriques.get(cars[q].font) ?? { asc: cars[q].mida * 0.95, desc: cars[q].mida * 0.25 };
      asc = Math.max(asc, m.asc);
      desc = Math.max(desc, m.desc);
    }
    if (!l.length) {
      const m = c.estil.mida * s;
      asc = m * 0.95;
      desc = m * 0.25;
    }
    return { q: l, w, asc, desc, h: (asc + desc) * interlineat };
  });
  const textW = Math.max(1, ...infoLinies.map((l) => l.w));
  const textH = infoLinies.reduce((a, l) => a + l.h, 0);
  const glifs: Glif[] = [];
  let y = -textH / 2;
  let nParaula = -1;
  let nLletra = 0;
  let ordre = 0;
  infoLinies.forEach((l, li) => {
    const x0 = c.estil.alineacio === "esquerra" ? -textW / 2 : c.estil.alineacio === "dreta" ? textW / 2 - l.w : -l.w / 2;
    const baseY = y + (l.h - (l.asc + l.desc)) / 2 + l.asc;
    const centreY = y + l.h / 2;
    let x = x0;
    let anteriorEspai = true;
    for (const q of l.q) {
      const car = cars[q];
      const espai = car.ch === " ";
      if (!espai && anteriorEspai) nParaula++;
      anteriorEspai = espai;
      const m = metriques.get(car.font) ?? { asc: car.mida * 0.95, desc: car.mida * 0.25 };
      glifs.push({
        ch: car.ch,
        i: car.i,
        ordre: 0,
        estil: car.estil,
        font: car.font,
        mida: car.mida,
        amp: amp[q],
        cx: x + (amp[q] - espaiat) / 2,
        cy: centreY,
        angle: 0,
        base: c.cami ? (m.asc - m.desc) / 2 : baseY - centreY,
        linia: li,
        paraula: Math.max(0, nParaula),
        lletra: espai ? nLletra : nLletra++,
        espai,
      });
      x += amp[q];
    }
    y += l.h;
  });
  // ordre de revelat: com TextEstilitzat (tots els caràcters menys «\n»)
  const perIndex = [...glifs].sort((a, b) => a.i - b.i);
  perIndex.forEach((g) => (g.ordre = ordre++));

  // 5. Camí (E7)
  let w = textW;
  let h = textH;
  const cami = c.cami;
  if (cami) {
    const maxMida = Math.max(...cars.map((x) => x.mida), 1);
    const corba = Math.max(-1, Math.min(1, cami.corba));
    infoLinies.forEach((l, li) => {
      const gl = glifs.filter((g) => g.linia === li);
      const L = Math.max(1, l.w);
      const dy = (li - (infoLinies.length - 1) / 2) * l.h;
      for (const g of gl) {
        const sx = g.cx - (c.estil.alineacio === "esquerra" ? -textW / 2 + L / 2 : c.estil.alineacio === "dreta" ? textW / 2 - L / 2 : 0);
        if (cami.tipus === "ona") {
          const A = corba * maxMida * 0.6;
          const lambda = Math.max(L / 2, maxMida * 4);
          g.cx = sx;
          g.cy = dy + A * Math.sin((2 * Math.PI * sx) / lambda);
          g.angle = Math.atan(((A * 2 * Math.PI) / lambda) * Math.cos((2 * Math.PI * sx) / lambda));
        } else if (cami.tipus === "cercle") {
          const R = Math.max(L / (2 * Math.PI * 0.92), maxMida) - li * l.h;
          const phi = sx / Math.max(1, R);
          const sgn = corba < 0 ? -1 : 1;
          g.cx = R * Math.sin(phi);
          g.cy = -sgn * R * Math.cos(phi);
          g.angle = sgn * phi;
        } else {
          const theta = corba * Math.PI;
          if (Math.abs(theta) < 1e-3) {
            g.cx = sx;
            g.cy = dy;
            g.angle = 0;
          } else {
            const R = L / Math.abs(theta);
            const phi = sx / R;
            const sgn = theta > 0 ? 1 : -1;
            g.cx = R * Math.sin(phi);
            g.cy = dy - sgn * R * (1 - Math.cos(phi));
            g.angle = sgn * phi;
          }
        }
      }
    });
    // caixa envolupant (centrada)
    const xs = glifs.map((g) => g.cx);
    const ys = glifs.map((g) => g.cy);
    const minX = Math.min(...xs) - maxMida * 0.7;
    const maxX = Math.max(...xs) + maxMida * 0.7;
    const minY = Math.min(...ys) - maxMida * 0.7;
    const maxY = Math.max(...ys) + maxMida * 0.7;
    const mx = (minX + maxX) / 2;
    const my = (minY + maxY) / 2;
    for (const g of glifs) {
      g.cx -= mx;
      g.cy -= my;
    }
    w = maxX - minX;
    h = maxY - minY;
  }

  // 6. Marges: contorns, ombres i fons
  const r = c.estilRic;
  const caixaE = c.estil.caixa;
  const contorns = r?.contorns?.length ? r.contorns : !caixaE && c.estil.contorn > 0 ? [{ color: c.estil.colorContorn, gruix: c.estil.contorn }] : [];
  const ombres = r?.ombres?.length ? r.ombres : !caixaE && c.estil.ombra > 0 ? [{ color: "#000000", dx: c.estil.ombra, dy: c.estil.ombra, difuminat: 0, opacitat: 0.6 }] : [];
  const maxContorn = Math.max(0, ...contorns.map((x) => x.gruix)) * s;
  const maxOmbra = Math.max(0, ...ombres.map((x) => Math.max(Math.abs(x.dx), Math.abs(x.dy)) + x.difuminat * 1.5)) * s;
  const caixa = caixaE ? { pad: caixaE.farciment * s, radi: caixaE.radi * s, color: caixaE.color, opacitat: caixaE.opacitat } : null;
  const anima = c.animLletra;
  const margeAnim = anima && (anima.id === "onada" || anima.id === "cau" || anima.id === "pop-lletra" || anima.id === "llisca-lletra") ? Math.max(...cars.map((x) => x.mida), 0) * 0.9 : 0;
  const d: DisposicioText = {
    glifs,
    w,
    h,
    marge: Math.ceil(maxContorn + maxOmbra + (caixa?.pad ?? 0) + margeAnim + 2 * s),
    caixa,
    total: glifs.length,
    unitats: { lletra: nLletra, paraula: nParaula + 1, linia: infoLinies.length },
  };
  if (cache.size > 64) cache.clear();
  cache.set(clau, d);
  return d;
}

/** Mida del llenç (px) que cal per pintar el text sencer amb marges */
export function mesuraTextRic(ctx: Ctx2D, c: ClipText, entorn: EntornPintura, format: FormatClip, kOut: number): { w: number; h: number } {
  const d = disposaTextRic(ctx, c, entorn, format, kOut);
  return { w: Math.ceil(d.w + d.marge * 2), h: Math.ceil(d.h + d.marge * 2) };
}

interface EstatUnitat {
  alfa: number;
  dx: number;
  dy: number;
  rot: number;
  esc: number;
}

/** Estat d'una unitat (lletra, paraula o línia) de l'animació per lletra */
export function estatUnitat(id: string, tRel: number, inici: number, durada: number, mida: number): EstatUnitat {
  const p = durada > 0 ? clamp01((tRel - inici) / durada) : tRel >= inici ? 1 : 0;
  const e = facilita.sortida(p);
  switch (id) {
    case "onada":
      return { alfa: clamp01(p * 2), dx: 0, dy: (1 - e) * 0.6 * mida, rot: 0, esc: 1 };
    case "apareix":
      return { alfa: facilita.suau(p), dx: 0, dy: 0, rot: 0, esc: 1 };
    case "pop-lletra":
      return { alfa: clamp01(p * 4), dx: 0, dy: 0, rot: 0, esc: p <= 0 ? 0.01 : Math.max(0.01, facilita.rebot(p)) };
    case "maquina":
      return { alfa: tRel >= inici ? 1 : 0, dx: 0, dy: 0, rot: 0, esc: 1 };
    case "cau":
      return { alfa: e, dx: 0, dy: -(1 - e) * 0.8 * mida, rot: 0, esc: 1 };
    case "gira-lletra":
      return { alfa: e, dx: 0, dy: 0, rot: (1 - e) * (-Math.PI / 2), esc: 0.6 + 0.4 * e };
    case "llisca-lletra":
      return { alfa: e, dx: -(1 - e) * 0.7 * mida, dy: 0, rot: 0, esc: 1 };
    default:
      return { alfa: 1, dx: 0, dy: 0, rot: 0, esc: 1 };
  }
}

/** Pinta el text ric al llenç (no el neteja: el crida qui en gestiona el llenç) */
export function pintaTextRic(ctx: Ctx2D, c: ClipText, entorn: EntornPintura, o: OpcionsTextRic): void {
  const d = disposaTextRic(ctx, c, entorn, o.format, o.kOut);
  const W = ctx.canvas?.width ?? 0;
  const H = ctx.canvas?.height ?? 0;
  const cx0 = o.centre?.x ?? W / 2;
  const cy0 = o.centre?.y ?? H / 2;
  const s = o.kOut * escalaFormat(o.format);
  const revela = o.revela ?? estatGrafic(c, c.inici + o.tRel, o.format).revela;
  const visibles = revela >= 1 ? Infinity : Math.floor(Math.max(0, revela) * d.total);
  const anim = c.animLletra;

  // Estat de cada unitat d'animació
  const unitatDe = (g: Glif) => (anim?.unitat === "paraula" ? g.paraula : anim?.unitat === "linia" ? g.linia : g.lletra);
  const centresUnitat = new Map<number, { x: number; y: number; n: number; mida: number }>();
  if (anim) {
    for (const g of d.glifs) {
      if (g.espai) continue;
      const u = unitatDe(g);
      const e = centresUnitat.get(u) ?? { x: 0, y: 0, n: 0, mida: 0 };
      e.x += g.cx;
      e.y += g.cy;
      e.n++;
      e.mida = Math.max(e.mida, g.mida);
      centresUnitat.set(u, e);
    }
  }
  const estats = new Map<number, EstatUnitat>();
  const estatDe = (g: Glif): EstatUnitat | null => {
    if (!anim) return null;
    const u = unitatDe(g);
    let e = estats.get(u);
    if (!e) {
      const cu = centresUnitat.get(u);
      e = estatUnitat(anim.id, o.tRel, u * anim.retard, anim.durada, cu?.mida ?? g.mida);
      estats.set(u, e);
    }
    return e;
  };

  /** Recorre els glifs visibles amb la seva transformació */
  const perGlif = (f: (g: Glif) => void, desplacaX = 0) => {
    for (const g of d.glifs) {
      if (g.espai || g.ordre >= visibles) continue;
      const e = estatDe(g);
      if (e && e.alfa <= 0.001) continue;
      ctx.save();
      ctx.translate(cx0 + desplacaX, cy0);
      if (e) {
        const cu = centresUnitat.get(unitatDe(g))!;
        const ux = cu.x / cu.n;
        const uy = cu.y / cu.n;
        ctx.translate(ux + e.dx, uy + e.dy);
        if (e.rot) ctx.rotate(e.rot);
        if (e.esc !== 1) ctx.scale(e.esc, e.esc);
        ctx.translate(-ux, -uy);
        ctx.globalAlpha = e.alfa;
      }
      ctx.translate(g.cx, g.cy);
      if (g.angle) ctx.rotate(g.angle);
      ctx.font = g.font;
      f(g);
      ctx.restore();
    }
  };

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  // 1. Farciment
  const r = c.estilRic;
  const degradat = r?.degradat?.colors?.length ? r.degradat : null;
  const amb = !!(degradat || o.farciment);
  perGlif((g) => {
    ctx.fillStyle = amb ? "#FFFFFF" : g.estil.color;
    ctx.fillText(g.ch, -ctx.measureText(g.ch).width / 2, g.base);
  });
  if (amb) {
    ctx.save();
    ctx.globalCompositeOperation = "source-in";
    const bx = cx0 - d.w / 2;
    const by = cy0 - d.h / 2;
    if (o.farciment) {
      // El vídeo cobreix la caixa del text (cover)
      const m = midaImatge(o.farciment);
      const k = Math.max(d.w / m.w, d.h / m.h);
      ctx.drawImage(o.farciment, cx0 - (m.w * k) / 2, cy0 - (m.h * k) / 2, m.w * k, m.h * k);
    } else if (degradat) {
      const a = (degradat.angle * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const half = Math.abs((d.w / 2) * dx) + Math.abs((d.h / 2) * dy);
      const gr = ctx.createLinearGradient(cx0 - dx * half, cy0 - dy * half, cx0 + dx * half, cy0 + dy * half);
      const cols = degradat.colors.length === 1 ? [degradat.colors[0], degradat.colors[0]] : degradat.colors;
      cols.forEach((col, q) => gr.addColorStop(q / (cols.length - 1), col));
      ctx.fillStyle = gr;
      ctx.fillRect(bx - d.marge, by - d.marge, d.w + d.marge * 2, d.h + d.marge * 2);
    }
    ctx.restore();
  }

  // 2. Per sota: contorns (del més prim al més gruixut), ombres i fons
  ctx.globalCompositeOperation = "destination-over";
  const caixaE = c.estil.caixa;
  const contorns = (r?.contorns?.length ? r.contorns : !caixaE && c.estil.contorn > 0 ? [{ color: c.estil.colorContorn, gruix: c.estil.contorn }] : []).slice().sort((a, b) => a.gruix - b.gruix);
  for (const k of contorns) {
    if (k.gruix <= 0) continue;
    perGlif((g) => {
      ctx.lineWidth = k.gruix * 2 * s;
      ctx.strokeStyle = k.color;
      ctx.strokeText(g.ch, -ctx.measureText(g.ch).width / 2, g.base);
    });
  }
  const ombres = r?.ombres?.length ? r.ombres : !caixaE && c.estil.ombra > 0 ? [{ color: "#000000", dx: c.estil.ombra, dy: c.estil.ombra, difuminat: 0, opacitat: 0.6 }] : [];
  const gruixMax = Math.max(0, ...contorns.map((k) => k.gruix));
  for (const om of ombres) {
    ctx.save();
    ctx.shadowColor = rgba(om.color, om.opacitat);
    ctx.shadowBlur = om.difuminat * s;
    ctx.shadowOffsetX = om.dx * s + OFF_OMBRA;
    ctx.shadowOffsetY = om.dy * s;
    perGlif((g) => {
      ctx.fillStyle = "#000000";
      ctx.fillText(g.ch, -ctx.measureText(g.ch).width / 2, g.base);
      if (gruixMax > 0) {
        ctx.lineWidth = gruixMax * 2 * s;
        ctx.strokeStyle = "#000000";
        ctx.strokeText(g.ch, -ctx.measureText(g.ch).width / 2, g.base);
      }
    }, -OFF_OMBRA);
    ctx.restore();
  }
  if (d.caixa && d.caixa.opacitat > 0) {
    // El fons apareix amb el primer caràcter visible
    const algun = d.glifs.some((g) => !g.espai && g.ordre < visibles);
    if (algun) {
      camiRectangle(ctx, cx0 - d.w / 2 - d.caixa.pad, cy0 - d.h / 2 - d.caixa.pad, d.w + d.caixa.pad * 2, d.h + d.caixa.pad * 2, d.caixa.radi);
      ctx.fillStyle = rgba(d.caixa.color, d.caixa.opacitat);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** El text canvia amb el temps (animació per lletra o escriu) */
export function textRicDinamic(c: ClipText): boolean {
  return !!c.animLletra || c.animEntrada?.id === "escriu" || c.animEntrada?.id === "esborra" || c.animSortida?.id === "escriu" || c.animSortida?.id === "esborra" || !!c.farcimentRecurs?.recursId;
}

/** Instant a partir del qual l'animació per lletra s'ha acabat */
export function fiAnimacioLletra(c: ClipText, d: DisposicioText): number {
  const a = c.animLletra;
  if (!a) return 0;
  const n = a.unitat === "paraula" ? d.unitats.paraula : a.unitat === "linia" ? d.unitats.linia : d.unitats.lletra;
  return Math.max(0, n - 1) * a.retard + a.durada;
}
