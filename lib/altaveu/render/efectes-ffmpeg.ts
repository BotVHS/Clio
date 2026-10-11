/**
 * Altaveu v2 — implementació ffmpeg dels efectes del catàleg
 * (lib/altaveu/cataleg.ts: EFECTES; docs/altaveu/v2-pla.md §6.1). Pur.
 *
 * Cada efecte és una funció `(params, ctx) → fragment de filtergraph` que
 * consumeix l'etiqueta `[ctx.ent]` i produeix `[ctx.sort]`. Els paràmetres
 * numèrics animats arriben com a expressió del temps de la cadena
 * (`ctx.anim[param]`) si el filtre admet expressions per fotograma; si no,
 * l'efecte demana un `sendcmd` amb `ctx.ordre(…)` (un valor per fotograma).
 *
 * Els efectes visuals s'apliquen a la capa JA ESCALADA a la mida de destí (px
 * de sortida), abans de la rotació i l'opacitat: els paràmetres en px
 * (desenfocament, desplaçament RGB) són px de sortida (× ctx.k a la
 * previsualització de 360p). La previsualització (paquet C) ha de fer el mateix.
 */

import { EFECTES, type EfecteId, type LutId, LUTS } from "../cataleg";
import type { ValorParam } from "../edicio";
import { n, q } from "./expressions";

export interface CtxEfecte {
  /** Etiquetes d'entrada i sortida del fragment */
  ent: string;
  sort: string;
  /** Prefix únic per a les etiquetes internes i les instàncies de sendcmd */
  id: string;
  /** Mida del fotograma on s'aplica (px) */
  w: number;
  h: number;
  /** Escala de la sortida respecte de la de referència (previsualització: 1/3) */
  k: number;
  /** Directori absolut de les LUTs (public/altaveu/luts) */
  lutsDir: string;
  /** Expressió del temps de la cadena per als paràmetres numèrics animats */
  anim: Record<string, string | undefined>;
  /** Valor màxim dels paràmetres animats dins del clip (p. ex. per decidir la reducció del desenfocament) */
  maxim?: Record<string, number | undefined>;
  /**
   * Demana un sendcmd per a un paràmetre animat que el filtre no admet com a
   * expressió. Retorna el nom amb instància (`filtre@id`) que cal fer servir.
   * `valor` converteix el valor del paràmetre (a cada fotograma) en l'argument.
   */
  ordre: (filtre: string, opcio: string, param: string, valor: (v: number) => string) => string;
}

export type ImplEfecte = (p: Record<string, ValorParam>, ctx: CtxEfecte) => string;

const num = (p: Record<string, ValorParam>, k: string, d: number): number => (typeof p[k] === "number" && Number.isFinite(p[k] as number) ? (p[k] as number) : d);
const lineal = (ctx: CtxEfecte, cadena: string) => `[${ctx.ent}]${cadena}[${ctx.sort}]`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Escapa un camí per a una opció d'un filtre dins de -filter_complex. */
export function escapaCamiFiltre(p: string): string {
  if (/['\n\r]/.test(p)) throw new Error("Camí no vàlid per a ffmpeg");
  // Dins de cometes simples ':' i ',' són literals; la barra invertida s'escapa
  return `'${p.replace(/\\/g, "\\\\")}'`;
}

/** "#RRGGBB" → "0xRRGGBB" */
export function colorFfmpeg(hex: string | undefined | null, def = "000000"): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex ?? "")?.[1] ?? def;
  return `0x${h.toUpperCase()}`;
}

/** Sèpia (matriu clàssica) barrejada amb la identitat segons la intensitat. */
export const MATRIU_SEPIA = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131] as const;
const IDENTITAT = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;
const COEFS = ["rr", "rg", "rb", "gr", "gg", "gb", "br", "bg", "bb"] as const;
export function matriuSepia(intensitat: number): number[] {
  const i = clamp(intensitat, 0, 1);
  return MATRIU_SEPIA.map((s, j) => (1 - i) * IDENTITAT[j] + i * s);
}

/**
 * Desenfocament: per sobre de sigma 10 px es redueix ×4, es desenfoca amb
 * sigma/4 i es torna a escalar (gblur a 1080×1920 és car). La decisió es pren
 * amb el sigma MÀXIM del clip (no canvia a mig clip).
 */
export const DESENFOCAMENT_REDUCCIO = { llindar: 10, factor: 4 } as const;

export const EFECTES_FFMPEG: Record<EfecteId, ImplEfecte> = {
  ajustos: (p, ctx) => {
    const animat = ["brillantor", "contrast", "saturacio"].some((k) => ctx.anim[k]);
    const b = ctx.anim.brillantor ? q(ctx.anim.brillantor) : n(num(p, "brillantor", 0));
    const c = ctx.anim.contrast ? q(ctx.anim.contrast) : n(num(p, "contrast", 1));
    const s = ctx.anim.saturacio ? q(ctx.anim.saturacio) : n(num(p, "saturacio", 1));
    const g = n(num(p, "gamma", 1));
    return lineal(ctx, `eq=brightness=${b}:contrast=${c}:saturation=${s}:gamma=${g}${animat ? ":eval=frame" : ""}`);
  },

  temperatura: (p, ctx) => {
    const k = clamp(num(p, "kelvin", 6500), 1000, 40000);
    const nom = ctx.anim.kelvin ? ctx.ordre("colortemperature", "temperature", "kelvin", (x) => n(clamp(x, 1000, 40000), 0)) : "colortemperature";
    return lineal(ctx, `${nom}=temperature=${n(k, 0)}:mix=${n(clamp(num(p, "barreja", 1), 0, 1))}`);
  },

  lut: (p, ctx) => {
    const id = (typeof p.lut === "string" && p.lut in LUTS ? p.lut : "calid") as LutId;
    const fitxer = `${ctx.lutsDir.replace(/\/+$/, "")}/${LUTS[id].fitxer.split("/").pop()}`;
    const lut = `lut3d=file=${escapaCamiFiltre(fitxer)}:interp=tetrahedral`;
    const animat = ctx.anim.intensitat;
    const i = clamp(num(p, "intensitat", 1), 0, 1);
    if (!animat && i >= 0.999) return lineal(ctx, lut);
    if (!animat && i <= 0.001) return lineal(ctx, "null");
    const a = `${ctx.id}la`;
    const b = `${ctx.id}lb`;
    const l = `${ctx.id}ll`;
    // blend: sortida = superior·opacitat + inferior·(1 − opacitat) → [LUT][original]
    const barreja = animat ? `blend=all_expr='A*clip(${animat},0,1)+B*(1-clip(${animat},0,1))'` : `blend=all_mode=normal:all_opacity=${n(i)}`;
    return `[${ctx.ent}]split=2[${a}][${b}];[${b}]${lut}[${l}];[${l}][${a}]${barreja}[${ctx.sort}]`;
  },

  bn: (p, ctx) => lineal(ctx, `hue=s=${ctx.anim.intensitat ? q(`1-clip(${ctx.anim.intensitat},0,1)`) : n(1 - clamp(num(p, "intensitat", 1), 0, 1))}`),

  sepia: (p, ctx) => {
    const m = matriuSepia(num(p, "intensitat", 1));
    let nom = "colorchannelmixer";
    if (ctx.anim.intensitat) {
      COEFS.forEach((c, j) => {
        nom = ctx.ordre("colorchannelmixer", c, "intensitat", (x) => n(matriuSepia(x)[j], 4));
      });
    }
    return lineal(ctx, `${nom}=${COEFS.map((c, j) => `${c}=${n(m[j], 4)}`).join(":")}`);
  },

  desenfocament: (p, ctx) => {
    const sigma = Math.max(0, num(p, "sigma", 8)) * ctx.k;
    const maxim = Math.max(sigma, (ctx.maxim?.sigma ?? 0) * ctx.k);
    const redueix = maxim > DESENFOCAMENT_REDUCCIO.llindar;
    const f = redueix ? DESENFOCAMENT_REDUCCIO.factor : 1;
    const nom = ctx.anim.sigma ? ctx.ordre("gblur", "sigma", "sigma", (x) => n(Math.max(0, x) * ctx.k / f, 3)) : "gblur";
    const blur = `${nom}=sigma=${n(sigma / f, 3)}`;
    if (!redueix) return lineal(ctx, blur);
    const w = Math.max(2, Math.round(ctx.w / f / 2) * 2);
    const h = Math.max(2, Math.round(ctx.h / f / 2) * 2);
    return lineal(ctx, `scale=${w}:${h}:flags=bilinear,${blur},scale=${ctx.w}:${ctx.h}:flags=bilinear`);
  },

  vinyeta: (p, ctx) => {
    const animat = !!ctx.anim.angle;
    const a = animat ? q(`clip(${ctx.anim.angle},0,${n(Math.PI / 2)})`) : n(clamp(num(p, "angle", Math.PI / 5), 0, Math.PI / 2));
    return lineal(ctx, `vignette=angle=${a}:x0=${q(`w*${n(num(p, "x0", 0.5))}`)}:y0=${q(`h*${n(num(p, "y0", 0.5))}`)}${animat ? ":eval=frame" : ""}`);
  },

  nitidesa: (p, ctx) => lineal(ctx, `unsharp=5:5:${n(clamp(num(p, "quantitat", 1), -2, 5), 3)}:5:5:0`),

  soroll: (p, ctx) => lineal(ctx, `noise=alls=${Math.round(clamp(num(p, "quantitat", 12), 0, 100))}:allf=t`),

  rgbshift: (p, ctx) => {
    const px = Math.round(num(p, "px", 6) * ctx.k);
    let nom = "rgbashift";
    if (ctx.anim.px) {
      ctx.ordre("rgbashift", "rh", "px", (x) => String(Math.round(x * ctx.k)));
      nom = ctx.ordre("rgbashift", "bh", "px", (x) => String(-Math.round(x * ctx.k)));
    }
    return lineal(ctx, `${nom}=rh=${px}:bh=${-px}`);
  },

  // Fase 2: la feina «derivar» (vidstab) genera un recurs DERIVAT; aquí no fa res
  estabilitza: (_p, ctx) => lineal(ctx, "null"),

  corbes: (p, ctx) => {
    const preset = String(p.preset ?? "contrast-suau");
    const corba: Record<string, string> = {
      "contrast-suau": "preset=medium_contrast",
      "contrast-fort": "preset=strong_contrast",
      esvaeix: "all='0/0.08 0.5/0.5 1/0.92'",
      aclareix: "preset=lighter",
      enfosqueix: "preset=darker",
    };
    return lineal(ctx, `curves=${corba[preset] ?? corba["contrast-suau"]}`);
  },

  croma: (p, ctx) => {
    const color = colorFfmpeg(typeof p.color === "string" ? p.color : "#00FF00", "00FF00");
    return lineal(ctx, `format=yuva420p,chromakey=color=${color}:similarity=${n(clamp(num(p, "similitud", 0.1), 0.01, 1))}:blend=${n(clamp(num(p, "suavitat", 0.08), 0, 1))}`);
  },

  // ─── Àudio ────────────────────────────────────────────────────────────────
  "passa-alts": (p, ctx) => lineal(ctx, `highpass=f=${n(clamp(num(p, "f", 80), 20, 1000), 0)}`),
  "veu-clara": (_p, ctx) => lineal(ctx, "highpass=f=80,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=3"),
  "redueix-soroll": (p, ctx) => lineal(ctx, `afftdn=nr=${n(clamp(num(p, "nr", 12), 0.01, 97), 1)}`),
};

/** Efectes que fan servir canal alfa (la capa principal s'ha de compondre sobre el fons). */
export function necessitaAlfa(id: EfecteId): boolean {
  return id === "croma";
}

/** Cost relatiu (§9.4) d'un conjunt d'efectes actius. */
export function costEfectes(ids: EfecteId[]): number {
  return ids.reduce((s, id) => s + (EFECTES[id]?.cost ?? 1), 0);
}
