/**
 * Altaveu v2 — construcció del filter_complex i dels arguments d'ffmpeg a
 * partir del GrafRender (docs/altaveu/v2-pla.md §9.2). PUR (no executa res: els
 * fitxers auxiliars —ASS, sendcmd, FFMETADATA— es retornen perquè feina.ts els
 * escrigui al directori temporal).
 *
 * Model de cada capa (CapaVisual de lib/altaveu/escena.ts):
 *   font → [sendcmd] → crop(origen) → miralls → scale(destí) → efectes
 *        → [scale per fotograma + pad (escala animada)] → rotate → opacitat
 * Pista principal: cada clip es compon sobre el seu fons (color del projecte,
 * bandes de l'encaix «encaixat» o fons difuminat), sense afectar el fons per la
 * transformació, i s'hi apliquen les màscares; després `xfade`/`concat`.
 * Superposicions: `overlay` amb x/y en funció del temps; amb màscares, la capa
 * es posa abans en un llenç transparent de tot el quadre (les màscares són en
 * coordenades de sortida). Àudio: una corba de guany per clip (= avaluaAudio).
 */

import { FORMATS } from "../base";
import { defEfecte, defTransicio, paramsAmbDefectes, type PropAnimacio } from "../cataleg";
import type { ClipAdhesiu, ClipCapa, ClipVisual, Edicio, EfecteAplicat, Keyframes, Mascara, Transform } from "../edicio";
import { capaDeClip, estatAnimacio } from "../escena";
import { corbaDucking, valorAnimat } from "../temps";
import { EFECTES_FFMPEG, colorFfmpeg, escapaCamiFiltre, type CtxEfecte } from "./efectes-ffmpeg";
import { esAnimat, exprAnimacio, exprContinua, exprKeyframes, exprTrams, n, producte, q, suma, t3, varTemps, type TramExpr } from "./expressions";
import type { CapaPla, EntornRender, GrafRender, PartAudio } from "./planificador";
import { fitxerSendcmd, ordresMostrejades, type OrdreSendcmd } from "./sendcmd";
import { efecteAmbAlfa, implEfecteAudio, implEfecteVideo, implTransicio } from "./registre";
import { ErrorRender } from "./planificador";
import { fragmentTransicio } from "./transicions-gl";
import { aplicaMascaraV3, efecteLimitat, esMascaraV3, type ApiMascares } from "./registre/mascares";
import { fusioCapa } from "./registre/mascares/fusio";
import { fragVora } from "./muntatge/vora";
import { mesclaV3 } from "../audio/mescla-ffmpeg";
import { usaMesclaV3 } from "../audio/mescla";
import { filtreLimitadorMaster, filtreLoudnorm, filtreLoudnormMesura, type MesuraLoudnorm } from "../audio/loudnorm";

// ─── Constants compartides amb la previsualització (paquet C) ─────────────────

/**
 * Fons difuminat de l'encaix «difuminat»: el retall `fonsDifuminat.rect` de la
 * font s'escala a 1/reduccio del quadre, es desenfoca amb `sigma` (px del
 * quadre reduït), s'enfosqueix amb eq brightness i s'escala al quadre sencer.
 */
export const FONS_DIFUMINAT = { reduccio: 4, sigma: 8, brillantor: -0.08 } as const;

/** Resolució de les màscares (fracció del quadre de sortida): s'escalen amb bilineal. */
export const MASCARA_REDUCCIO = 8;

// ─── Constructor de filtergraph ───────────────────────────────────────────────

class Graf {
  readonly stmts: string[] = [];
  private comptador = 0;
  etiqueta(prefix: string): string {
    return `${prefix}${this.comptador++}`;
  }
  afegeix(s: string): void {
    this.stmts.push(s);
  }
}

/** Cadena lineal de filtres que es pot tallar per inserir fragments amb etiquetes. */
class Cadena {
  private filtres: string[] = [];
  constructor(
    private readonly g: Graf,
    /** "[0:v]" / "[x3]" o "" si el primer filtre és una font (color=…) */
    private ent: string,
  ) {}
  f(...xs: Array<string | null | undefined | false>): this {
    for (const x of xs) if (x) this.filtres.push(x);
    return this;
  }
  /** Fragment `(ent, sort) → "[ent]…[sort]"` (pot tenir split, blend…) */
  frag(fn: (ent: string, sort: string) => string): this {
    const ent = this.tanca();
    const sort = this.g.etiqueta("x");
    this.g.afegeix(fn(ent, sort));
    this.ent = `[${sort}]`;
    return this;
  }
  /** Tanca la cadena i en retorna l'etiqueta (sense claudàtors). */
  tanca(prefix = "x"): string {
    if (!this.filtres.length) {
      const m = /^\[([^\]]+)\]$/.exec(this.ent);
      if (m) return m[1];
      this.filtres.push("null");
    }
    const sort = this.g.etiqueta(prefix);
    this.g.afegeix(`${this.ent}${this.filtres.join(",")}[${sort}]`);
    this.filtres = [];
    this.ent = `[${sort}]`;
    return sort;
  }
}

const parell = (x: number) => Math.max(2, Math.round(x / 2) * 2);
const parellAmunt = (x: number) => Math.max(2, Math.ceil(x / 2 - 1e-9) * 2);

// ─── Mostreig de l'escena (per decidir què és animat i per als sendcmd) ───────

interface Mostra {
  cx: number;
  cy: number;
  /** escala respecte de la mida base (geo) */
  s: number;
  rot: number;
  op: number;
}

function mostresCapa(gr: GrafRender, capa: CapaPla): Mostra[] {
  const nf = Math.max(1, Math.ceil(capa.sortidaDurada * gr.fps - 1e-6));
  if (!capa.clip) {
    const l = capa.logo!;
    return [{ cx: l.x * gr.Wref, cy: l.y * gr.Href, s: l.escala, rot: 0, op: l.opacitat }];
  }
  const out: Mostra[] = [];
  for (let k = 0; k < nf; k++) {
    const t = capa.inici + capa.skip + k / gr.fps;
    const c = capaDeClip(capa.clip, capa.pistaId, capa.z, Math.min(t, capa.inici + capa.durada - 1e-6), gr.format, gr.recursos, capa.principal);
    if (!c) continue;
    out.push({ cx: c.desti.cx, cy: c.desti.cy, s: capa.geo.w > 0 ? c.desti.w / capa.geo.w : 1, rot: c.desti.rotacio, op: c.opacitat });
  }
  return out.length ? out : [{ cx: gr.Wref / 2, cy: gr.Href / 2, s: 1, rot: 0, op: 1 }];
}

function varia(ms: Mostra[], f: (m: Mostra) => number, tol: number): boolean {
  const a = f(ms[0]);
  return ms.some((m) => Math.abs(f(m) - a) > tol);
}

// ─── Expressions de la transformació (= capaDeClip) ───────────────────────────

export interface ExprTransform {
  /** centre (px de referència) */
  cx: string;
  cy: string;
  /** escala sobre la mida base */
  s: string;
  /** graus (horari) */
  rot: string;
  /** 0..1 */
  op: string;
}

/**
 * Expressions (temps relatiu al clip = `tVar`) del centre, l'escala, la
 * rotació i l'opacitat d'una capa, equivalents a `capaDeClip` de l'escena:
 * transformació per format + fotogrames clau, i (superposicions) animacions
 * d'entrada, sortida i contínues.
 */
export function exprTransformCapa(c: ClipVisual | ClipAdhesiu | ClipCapa, format: keyof typeof FORMATS, principal: boolean, durada: number, tVar: string): ExprTransform {
  const { w: W, h: H } = FORMATS[format];
  const kf: Keyframes | undefined = c.keyframes;
  const pf = (("transformPerFormat" in c ? c.transformPerFormat : undefined)?.[format] ?? {}) as Partial<Pick<Transform, "x" | "y" | "escala">>;
  if (c.tipus === "color" || c.tipus === "ajust") {
    return { cx: n(W / 2), cy: n(H / 2), s: "1", rot: "0", op: kf?.opacitat ? `clip(${exprKeyframes(kf.opacitat, 1, tVar)},0,1)` : "1" };
  }
  const t = c.transform;
  const x = exprKeyframes(kf?.x, pf.x ?? t.x, tVar);
  const y = exprKeyframes(kf?.y, pf.y ?? t.y, tVar);
  const s = exprKeyframes(kf?.escala, pf.escala ?? t.escala, tVar);
  const rot = exprKeyframes(kf?.rotacio, t.rotacio, tVar);
  const opBase = kf?.opacitat ? `clip(${exprKeyframes(kf.opacitat, t.opacitat, tVar)},0,1)` : n(Math.min(1, Math.max(0, t.opacitat)));
  const animat = !principal && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "adhesiu" || c.tipus === "capa" || c.tipus === "sequencia");
  if (!animat) return { cx: producte(n(W), x), cy: producte(n(H), y), s, rot, op: opBase };
  const ent = "animEntrada" in c ? c.animEntrada : undefined;
  const sor = "animSortida" in c ? c.animSortida : undefined;
  const cont = c.tipus === "adhesiu" || c.tipus === "capa" ? c.animContinua?.id ?? null : null;
  const a = (prop: PropAnimacio, sortida: boolean) => exprAnimacio(sortida ? sor : ent, prop, durada, sortida, tVar);
  return {
    cx: producte(n(W), suma(x, a("dx", false), a("dx", true))),
    cy: producte(n(H), suma(y, a("dy", false), a("dy", true), exprContinua(cont, "dy", tVar))),
    s: producte(s, a("escala", false), a("escala", true), exprContinua(cont, "escala", tVar)),
    rot: suma(rot, a("rotacio", false), a("rotacio", true)),
    op: producte(opBase, a("opacitat", false), a("opacitat", true)),
  };
}

// ─── Màscares (censura) ───────────────────────────────────────────────────────

/**
 * Valor de la màscara (0..1) en un punt de la sortida (u, v normalitzats),
 * amb la màscara ja avaluada (fotogrames clau). Referència per a la
 * previsualització: rectangle → distància amb signe a la vora; el·lipse →
 * (1 − r)·min(semieixos); vora suau centrada: clip(d/ploma + ½, 0, 1).
 */
export function valorMascara(m: Pick<Mascara, "forma" | "cx" | "cy" | "w" | "h" | "rotacio" | "ploma" | "invertida">, u: number, v: number, Wref: number, Href: number): number {
  const dx = (u - m.cx) * Wref;
  const dy = (v - m.cy) * Href;
  const a = (m.rotacio * Math.PI) / 180;
  const rx = dx * Math.cos(a) + dy * Math.sin(a);
  const ry = dy * Math.cos(a) - dx * Math.sin(a);
  const sa = Math.max((m.w * Wref) / 2, 0.5);
  const sb = Math.max((m.h * Href) / 2, 0.5);
  const d = m.forma === "rectangle" ? Math.min(sa - Math.abs(rx), sb - Math.abs(ry)) : (1 - Math.hypot(rx / sa, ry / sb)) * Math.min(sa, sb);
  const val = m.ploma > 0 ? Math.min(1, Math.max(0, d / m.ploma + 0.5)) : d >= 0 ? 1 : 0;
  return m.invertida ? 1 - val : val;
}

/** Expressió de geq (0..255) de `valorMascara` amb fotogrames clau `mask:*` (temps `tVar`). */
export function exprMascara(m: Mascara, kf: Keyframes | undefined, tVar: string, Wref: number, Href: number): string {
  const p = (prop: "cx" | "cy" | "w" | "h" | "rotacio", base: number) => exprKeyframes(kf?.[`mask:${m.id}:${prop}`], base, tVar);
  const parts = [
    `st(0,((X+0.5)/W-${p("cx", m.cx)})*${Wref})`,
    `st(1,((Y+0.5)/H-${p("cy", m.cy)})*${Href})`,
    `st(2,(${p("rotacio", m.rotacio)})*PI/180)`,
    "st(3,ld(0)*cos(ld(2))+ld(1)*sin(ld(2)))",
    "st(4,ld(1)*cos(ld(2))-ld(0)*sin(ld(2)))",
    `st(5,max(${p("w", m.w)}*${Wref / 2},0.5))`,
    `st(6,max(${p("h", m.h)}*${Href / 2},0.5))`,
    m.forma === "rectangle" ? "st(7,min(ld(5)-abs(ld(3)),ld(6)-abs(ld(4))))" : "st(7,(1-hypot(ld(3)/ld(5),ld(4)/ld(6)))*min(ld(5),ld(6)))",
    m.ploma > 0 ? `st(8,clip(ld(7)/${n(m.ploma)}+0.5,0,1))` : "st(8,gte(ld(7),0))",
    m.invertida ? "255*(1-ld(8))" : "255*ld(8)",
  ];
  return parts.join(";");
}

/** Màscares que el render base sap fer (v2): rectangle/el·lipse amb difuminat, pixelat, negre o color */
export function esMascaraV2(m: Mascara): boolean {
  return (m.forma === "rectangle" || m.forma === "el·lipse") && m.efecte !== "limita" && m.efecte !== "alfa";
}

function mascaraAnimada(m: Mascara, kf: Keyframes | undefined): boolean {
  return (["cx", "cy", "w", "h", "rotacio"] as const).some((p) => esAnimat(kf?.[`mask:${m.id}:${p}`]));
}

function aplicaMascares(
  g: Graf,
  ent: string,
  c: { mascares: Mascara[]; keyframes?: Keyframes },
  gr: GrafRender,
  durada: number,
  tVarT: string,
  alfa: boolean,
  lutsDir: string,
  v3?: MascaresV3,
): string {
  let cur = ent;
  const fmt = alfa ? "yuva420p" : "yuv420p";
  const mw = parellAmunt(gr.W / MASCARA_REDUCCIO);
  const mh = parellAmunt(gr.H / MASCARA_REDUCCIO);
  // v3 (P2): les formes «bezier»/«qualificador» i els efectes «limita»/«alfa» les fa el registre de màscares
  for (const m of c.mascares) {
    if (!esMascaraV2(m)) {
      if (v3 && esMascaraV3(m) && (m.efecte !== "limita" || v3.efectes.some((x) => x.actiu && x.mascaraId === m.id))) cur = aplicaMascaraV3Clip(v3, cur, m, durada, tVarT, alfa, c.keyframes);
      continue;
    }
    const expr = exprMascara(m, c.keyframes, tVarT, gr.Wref, gr.Href);
    const geq = `geq=lum='${expr}':cb='${expr}':cr='${expr}'${alfa ? `:a='${expr}'` : ""}`;
    const mk = g.etiqueta("mk");
    if (mascaraAnimada(m, c.keyframes)) {
      g.afegeix(`color=c=black:s=${mw}x${mh}:r=${gr.fps}:d=${t3(durada)},format=${fmt},${geq},scale=${gr.W}:${gr.H}:flags=bilinear[${mk}]`);
    } else {
      g.afegeix(`color=c=black:s=${mw}x${mh}:r=${gr.fps}:d=${t3(1 / gr.fps)},format=${fmt},${geq},scale=${gr.W}:${gr.H}:flags=bilinear,loop=loop=-1:size=1:start=0,setpts=N/${gr.fps}/TB,trim=duration=${t3(durada)}[${mk}]`);
    }
    const o = g.etiqueta("mo");
    const cc = g.etiqueta("mc");
    const fx = g.etiqueta("mf");
    g.afegeix(`[${cur}]split=2[${o}][${cc}]`);
    let efecte: string;
    if (m.efecte === "difuminat") {
      efecte = EFECTES_FFMPEG.desenfocament!({ sigma: Math.max(0.5, m.intensitat) }, { ent: cc, sort: fx, id: g.etiqueta("md"), w: gr.W, h: gr.H, k: gr.k, lutsDir, anim: {}, ordre: () => "gblur" });
    } else if (m.efecte === "pixelat") {
      const b = Math.max(2, Math.round(Math.max(2, m.intensitat) * gr.k));
      efecte = `[${cc}]pixelize=w=${b}:h=${b}[${fx}]`;
    } else {
      efecte = `[${cc}]drawbox=x=0:y=0:w=iw:h=ih:color=${m.efecte === "negre" ? "black" : colorFfmpeg(m.color)}:t=fill[${fx}]`;
    }
    g.afegeix(efecte);
    const sort = g.etiqueta("mm");
    g.afegeix(`[${o}][${fx}][${mk}]maskedmerge[${sort}]`);
    cur = sort;
  }
  return cur;
}

/** v3 (P2): context per a les màscares del registre (lib/altaveu/render/registre/mascares) */
interface MascaresV3 {
  ctx: Ctx;
  capa: CapaPla;
  /** efectes del clip (els limitats a una màscara s'apliquen aquí) */
  efectes: EfecteAplicat[];
  ext?: Record<string, unknown>;
}

function aplicaMascaraV3Clip(v3: MascaresV3, cur: string, m: Mascara, durada: number, tVarT: string, alfa: boolean, keyframes: Keyframes | undefined): string {
  const { ctx, capa } = v3;
  const { gr } = ctx;
  const api: ApiMascares = {
    g: ctx.g,
    W: gr.W,
    H: gr.H,
    Wref: gr.Wref,
    Href: gr.Href,
    fps: gr.fps,
    durada,
    tRelDe: (tau) => tau + capa.skip,
    tVarT,
    keyframes,
    ext: v3.ext,
    dirTmp: ctx.entorn.dirTmp,
    aux: (cami, contingut) => ctx.aux.push({ cami, contingut }),
    exprMascara,
  };
  return aplicaMascaraV3(api, cur, m, {
    alfa,
    fons: capa.geo.fonsColor ?? gr.edicio.fons,
    k: gr.k,
    efectes: (e, mm) => {
      const efs = v3.efectes.filter((x) => x.actiu && x.mascaraId === mm.id);
      return efs.length ? efectesSobreQuadre(ctx, capa, e, efs, keyframes, capa.skip) : e;
    },
  });
}

/** v3 (P2): el clip té màscares que fan alguna cosa (v2 o del registre) */
function teMascaresActives(clip: CapaPla["clip"]): boolean {
  if (!clip || !("mascares" in clip) || !clip.mascares?.length) return false;
  const efs = "efectes" in clip ? clip.efectes ?? [] : [];
  return clip.mascares.some((m) => esMascaraV2(m) || (esMascaraV3(m) && (m.efecte !== "limita" || efs.some((x) => x.actiu && x.mascaraId === m.id))));
}

function mascaresV3De(ctx: Ctx, capa: CapaPla): MascaresV3 | undefined {
  const clip = capa.clip;
  if (!clip || !("mascares" in clip) || !clip.mascares?.some(esMascaraV3)) return undefined;
  return { ctx, capa, efectes: "efectes" in clip ? clip.efectes ?? [] : [], ext: clip.ext };
}

// ─── Capes visuals ────────────────────────────────────────────────────────────

interface Ctx {
  g: Graf;
  gr: GrafRender;
  entorn: EntornRender;
  aux: Array<{ cami: string; contingut: string }>;
}

/** Font de la cadena d'una capa (temps local τ des de 0). */
function fontCapa(ctx: Ctx, capa: CapaPla, entrada?: string): Cadena {
  const { g, gr } = ctx;
  const ref = (i: number) => (entrada ? `[${entrada}]` : `[${i}:v]`);
  const F = gr.fps;
  const f = capa.font;
  if (f.tipus === "registre") return new Cadena(g, "").f(f.filtre);
  if (f.tipus === "composicio") throw new Error("Una capa de composició no té font");
  if (f.tipus === "color") {
    const d = t3(capa.sortidaDurada + 0.1);
    if (f.color2) {
      const a = /^#?([0-9a-f]{6})$/i.exec(f.color)?.[1] ?? "000000";
      const b = /^#?([0-9a-f]{6})$/i.exec(f.color2)?.[1] ?? a;
      const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
      const comp = (i: number) => `${ch(a, i)}+(${ch(b, i) - ch(a, i)})*Y/H`;
      return new Cadena(g, "").f(
        `color=c=black:s=${gr.W}x${gr.H}:r=${F}:d=${t3(1 / F)}`,
        "format=rgb24",
        `geq=r='${comp(0)}':g='${comp(2)}':b='${comp(4)}'`,
        "loop=loop=-1:size=1:start=0",
        `setpts=N/${F}/TB`,
        `trim=duration=${d}`,
      );
    }
    return new Cadena(g, "").f(`color=c=${colorFfmpeg(f.color)}:s=${gr.W}x${gr.H}:r=${F}:d=${d}`);
  }
  if (f.tipus === "video") {
    const v = f.velocitat;
    return new Cadena(g, ref(f.entrada)).f(Math.abs(v - 1) < 1e-6 ? "setpts=PTS-STARTPTS" : `setpts=(PTS-STARTPTS)/${n(v)}`, `fps=${F}`);
  }
  if (f.tipus === "fotograma") {
    return new Cadena(g, ref(f.entrada)).f("trim=end_frame=1", "setpts=PTS-STARTPTS", "loop=loop=-1:size=1:start=0", `setpts=N/${F}/TB`);
  }
  return new Cadena(g, ref(f.entrada)).f("setpts=PTS-STARTPTS", `fps=${F}`);
}

/** crop amb fraccions de la font (val igual per al mezzanine i per al proxy) */
function filtreCrop(capa: CapaPla): string | null {
  if (capa.font.tipus === "color" || capa.font.tipus === "registre" || capa.font.tipus === "composicio") return null;
  const o = capa.geo.origen;
  const fx = o.x / capa.sw;
  const fy = o.y / capa.sh;
  const fw = o.w / capa.sw;
  const fh = o.h / capa.sh;
  if (fx < 1e-6 && fy < 1e-6 && fw > 1 - 1e-6 && fh > 1 - 1e-6) return null;
  return `crop=w=iw*${n(fw)}:h=ih*${n(fh)}:x=iw*${n(fx)}:y=ih*${n(fy)}`;
}

function miralls(clip: CapaPla["clip"]): string[] {
  if (!clip || clip.tipus === "color" || clip.tipus === "ajust") return [];
  const t = clip.transform;
  if (!t) return [];
  return [t.mirallH ? "hflip" : "", t.mirallV ? "vflip" : ""].filter(Boolean);
}

/**
 * Aplica una llista d'efectes (registre del render) a una cadena. `tVar` és
 * l'expressió del temps relatiu a l'inici del clip a la cadena; `tRelDe(τ)` el
 * mateix temps per a un instant τ de la cadena (per als sendcmd mostrejats de
 * 0 a `duradaMostreig`).
 */
function aplicaLlistaEfectes(
  ctx: Ctx,
  cad: Cadena,
  o: { efectes: EfecteAplicat[]; keyframes?: Keyframes; tipus: string; idBase: string; w: number; h: number; tVar: string; tRelDe: (tau: number) => number; duradaMostreig: number },
  ordres: OrdreSendcmd[],
): void {
  o.efectes.forEach((ef: EfecteAplicat) => {
    const def = defEfecte(ef.efecte);
    const impl = implEfecteVideo(ef.efecte);
    if (!ef.actiu || !def || !impl || !(def.aplicaA as string[]).includes(o.tipus)) return;
    const params = paramsAmbDefectes(ef.efecte, ef.params);
    const anim: Record<string, string> = {};
    const maxim: Record<string, number> = {};
    const kfDe = (pid: string) => o.keyframes?.[`fx:${ef.id}:${pid}`];
    for (const p of def.params) {
      const kfs = kfDe(p.id);
      if (typeof params[p.id] !== "number" || !esAnimat(kfs)) continue;
      anim[p.id] = exprKeyframes(kfs, params[p.id] as number, o.tVar);
      maxim[p.id] = Math.max(...kfs!.map((x) => x.v));
    }
    const id = ctx.g.etiqueta(`e${o.idBase.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`);
    const ctxEf: CtxEfecte = {
      ent: "",
      sort: "",
      id,
      w: o.w,
      h: o.h,
      k: ctx.gr.k,
      lutsDir: ctx.entorn.lutsDir,
      anim,
      maxim,
      ordre: (filtre, opcio, param, valor) => {
        const objectiu = `${filtre}@${id}`;
        const base = params[param] as number;
        ordres.push(
          ...ordresMostrejades({
            durada: o.duradaMostreig,
            fps: ctx.gr.fps,
            objectiu,
            ordre: opcio,
            valor: (tau) => valor(valorAnimat(o.keyframes, `fx:${ef.id}:${param}`, o.tRelDe(tau), base)),
          }),
        );
        return objectiu;
      },
    };
    cad.frag((ent, sort) => impl.ffmpeg(params, { ...ctxEf, ent: ent.replace(/^\[|\]$/g, ""), sort }));
  });
}

/** Efectes del clip (amb paràmetres animats) aplicats a la cadena. */
function aplicaEfectes(ctx: Ctx, cad: Cadena, capa: CapaPla, w: number, h: number, ordres: OrdreSendcmd[]): void {
  const c = capa.clip;
  if (!c || c.tipus === "color" || c.tipus === "adhesiu" || c.tipus === "ajust" || !("efectes" in c) || !c.efectes) return;
  // v3 (P2): els efectes limitats a una màscara s'apliquen a l'etapa de màscares (coordenades de sortida)
  const efectes = "mascares" in c && c.mascares?.length ? c.efectes.filter((x) => !efecteLimitat(x, c.mascares)) : c.efectes;
  aplicaLlistaEfectes(ctx, cad, { efectes, keyframes: c.keyframes, tipus: c.tipus === "capa" ? "imatge" : c.tipus === "sequencia" || c.tipus === "multicam" ? "video" : c.tipus, idBase: capa.id, w, h, tVar: varTemps("t", capa.skip), tRelDe: (tau) => tau + capa.skip, duradaMostreig: capa.sortidaDurada }, ordres);
}

/**
 * v3: efectes sobre una etiqueta del quadre complet (W×H) per a les
 * implementacions «composicio» (capa d'ajust): el temps de la cadena és el de
 * sortida, així que tRel = t + T0 − inici.
 */
function efectesSobreQuadre(ctx: Ctx, capa: CapaPla, ent: string, efectes: EfecteAplicat[], keyframes: Keyframes | undefined, offset?: number): string {
  const ordres: OrdreSendcmd[] = [];
  const cad = new Cadena(ctx.g, `[${ent}]`);
  const indexSendcmd = ctx.g.etiqueta("sc");
  const camiSendcmd = `${ctx.entorn.dirTmp.replace(/\/+$/, "")}/sendcmd-${indexSendcmd}.txt`;
  const off = offset ?? ctx.gr.T0 - capa.inici;
  aplicaLlistaEfectes(ctx, cad, { efectes, keyframes, tipus: "video", idBase: capa.id, w: ctx.gr.W, h: ctx.gr.H, tVar: varTemps("t", off), tRelDe: (tau) => tau + off, duradaMostreig: ctx.gr.durada }, ordres);
  if (!ordres.length) return cad.tanca("aj");
  ctx.aux.push({ cami: camiSendcmd, contingut: fitxerSendcmd(ordres) });
  // El sendcmd ha d'anar abans dels filtres que reben ordres: cadena nova amb el sendcmd al davant
  const sortida = cad.tanca("aj");
  const i = ctx.g.stmts.findIndex((st) => st.startsWith(`[${ent}]`));
  if (i >= 0) ctx.g.stmts[i] = ctx.g.stmts[i].replace(`[${ent}]`, `[${ent}]sendcmd=f=${escapaCamiFiltre(camiSendcmd)},`);
  return sortida;
}

/** Desenfocament de les animacions «difumina-entra» (estat.difuminat), per sendcmd. */
function aplicaDifuminatAnimacio(ctx: Ctx, cad: Cadena, capa: CapaPla, ordres: OrdreSendcmd[]): void {
  const c = capa.clip;
  if (!c || capa.principal || (c.tipus !== "video" && c.tipus !== "imatge" && c.tipus !== "adhesiu")) return;
  const valor = (tau: number) => estatAnimacio(c, tau + capa.skip, capa.durada).difuminat ?? 0;
  const nf = Math.max(1, Math.ceil(capa.sortidaDurada * ctx.gr.fps));
  let max = 0;
  for (let i = 0; i < nf; i++) max = Math.max(max, valor(i / ctx.gr.fps));
  if (max <= 0.01) return;
  const id = ctx.g.etiqueta("df");
  const objectiu = `gblur@${id}`;
  ordres.push(...ordresMostrejades({ durada: capa.sortidaDurada, fps: ctx.gr.fps, objectiu, ordre: "sigma", valor: (tau) => n(Math.max(0, valor(tau)) * ctx.gr.k, 3) }));
  cad.f(`${objectiu}=sigma=${n(valor(0) * ctx.gr.k, 3)}`);
}

interface CapaConstruida {
  etiqueta: string;
  /** Posició de l'overlay (px de sortida; expressions si és animada) */
  x: string;
  y: string;
  /** La posició no canvia */
  estatica: boolean;
  /** La capa té canal alfa (rotació, opacitat, escala animada, superposició) */
  alfa: boolean;
  /** Mida de la caixa de la capa (px de sortida) */
  w: number;
  h: number;
}

/** La capa principal omple exactament el quadre sense cap transformació (no cal fons). */
function ompleQuadre(gr: GrafRender, capa: CapaPla): boolean {
  if (capa.clip && "vora" in capa.clip && capa.clip.vora) return false;
  const ms = mostresCapa(gr, capa);
  const m0 = ms[0];
  if (varia(ms, (m) => m.cx, 0.01) || varia(ms, (m) => m.cy, 0.01) || varia(ms, (m) => m.s, 1e-4) || varia(ms, (m) => m.rot, 0.01) || varia(ms, (m) => m.op, 1e-3)) return false;
  if (Math.abs(m0.s - 1) > 1e-6 || Math.abs(m0.rot) > 0.01 || m0.op < 0.999) return false;
  if (parell(capa.geo.w * gr.k) !== gr.W || parell(capa.geo.h * gr.k) !== gr.H) return false;
  if (Math.abs(m0.cx - gr.Wref / 2) > 0.5 || Math.abs(m0.cy - gr.Href / 2) > 0.5) return false;
  const c = capa.clip;
  return !(c && "efectes" in c && c.efectes?.some((x) => x.actiu && efecteAmbAlfa(x.efecte)));
}

/**
 * Construeix la cadena d'una capa fins a la mida i l'orientació finals (amb
 * alfa). Retorna l'etiqueta i les expressions x/y de l'overlay (temps `tOverlay`).
 */
function construeixCapa(ctx: Ctx, capa: CapaPla, tVarLocal: string, tVarOverlay: string, entrada?: string): CapaConstruida {
  const { g, gr } = ctx;
  const ordres: OrdreSendcmd[] = [];
  const ms = mostresCapa(gr, capa);
  const posAnim = varia(ms, (m) => m.cx, 0.01) || varia(ms, (m) => m.cy, 0.01);
  const escAnim = varia(ms, (m) => m.s, 1e-4);
  const rotAnim = varia(ms, (m) => m.rot, 0.01);
  const opAnim = varia(ms, (m) => m.op, 1e-3);
  const sMax = Math.max(...ms.map((m) => m.s));
  const m0 = ms[0];
  const k = gr.k;

  // Expressions (només si cal: si no, valors numèrics)
  const ex = capa.clip ? exprTransformCapa(capa.clip, gr.format, capa.principal, capa.durada, tVarLocal) : null;
  const exO = capa.clip ? exprTransformCapa(capa.clip, gr.format, capa.principal, capa.durada, tVarOverlay) : null;

  const cad = fontCapa(ctx, capa, entrada);
  const indexSendcmd = ctx.g.etiqueta("sc");
  const camiSendcmd = `${ctx.entorn.dirTmp.replace(/\/+$/, "")}/sendcmd-${indexSendcmd}.txt`;
  // El sendcmd s'insereix ara (abans dels filtres que en reben ordres); el contingut s'omple al final
  cad.f(`sendcmd=f=${escapaCamiFiltre(camiSendcmd)}`);
  cad.f(filtreCrop(capa), ...miralls(capa.clip));

  const wBase = capa.geo.w * k;
  const hBase = capa.geo.h * k;
  const wMax = parellAmunt(wBase * sMax);
  const hMax = parellAmunt(hBase * sMax);
  // Escala estàtica (o màxima, si és animada) amb lanczos
  const w0 = escAnim ? wMax : parell(wBase * m0.s);
  const h0 = escAnim ? hMax : parell(hBase * m0.s);
  if ((capa.font.tipus !== "color" && capa.font.tipus !== "registre") || w0 !== gr.W || h0 !== gr.H) cad.f(`scale=${w0}:${h0}:flags=lanczos`);
  cad.f("setsar=1");
  aplicaEfectes(ctx, cad, capa, w0, h0, ordres);
  aplicaDifuminatAnimacio(ctx, cad, capa, ordres);

  let wCaixa = w0;
  let hCaixa = h0;
  // v3 (C14, P3): vora de la capa (cantonades arrodonides i marc; render/muntatge/vora.ts)
  const vora = fragVora(capa, gr, w0, h0, escAnim);
  if (vora) {
    cad.frag((ent, sort) => vora.frag(ent.replace(/^\[|\]$/g, ""), sort, (p) => g.etiqueta(p)));
    wCaixa = vora.w;
    hCaixa = vora.h;
  }
  const c = capa.clip;
  const ambCroma = !!c && "efectes" in c && !!c.efectes?.some((x) => x.actiu && efecteAmbAlfa(x.efecte));
  const alfa = !capa.principal || rotAnim || opAnim || Math.abs(m0.rot) > 0.01 || m0.op < 0.999 || escAnim || posAnim || ambCroma || !!vora;
  if (alfa) cad.f("format=yuva420p");
  if (escAnim && ex) {
    cad.f(
      `scale=w=${q(`max(2,trunc(${n(wBase)}*(${ex.s})/2)*2)`)}:h=${q(`max(2,trunc(${n(hBase)}*(${ex.s})/2)*2)`)}:eval=frame:flags=bicubic`,
      `pad=${wMax}:${hMax}:(ow-iw)/2:(oh-ih)/2:color=black@0:eval=frame`,
    );
  }
  if (rotAnim || Math.abs(m0.rot) > 0.01) {
    const diag = parellAmunt(Math.hypot(wCaixa, hCaixa) + 2);
    const a = rotAnim && ex ? q(`(${ex.rot})*PI/180`) : n((m0.rot * Math.PI) / 180, 9);
    cad.f(`rotate=a=${a}:c=none:ow=${diag}:oh=${diag}`);
    wCaixa = diag;
    hCaixa = diag;
  }
  if (opAnim) {
    const id = g.etiqueta("op");
    const objectiu = `colorchannelmixer@${id}`;
    ordres.push(
      ...ordresMostrejades({
        durada: capa.sortidaDurada,
        fps: gr.fps,
        objectiu,
        ordre: "aa",
        valor: (tau) => {
          const i = Math.min(ms.length - 1, Math.max(0, Math.round(tau * gr.fps)));
          return n(Math.min(1, Math.max(0, ms[i].op)), 4);
        },
      }),
    );
    cad.f(`${objectiu}=aa=${n(m0.op, 4)}`);
  } else if (m0.op < 0.999) {
    cad.f(`colorchannelmixer=aa=${n(Math.max(0, m0.op), 4)}`);
  }

  // Posició a l'overlay: centre − mida/2 (la capa és una caixa centrada al contingut)
  let x: string;
  let y: string;
  if (posAnim && exO) {
    x = `${producte(n(k), exO.cx)}-w/2`;
    y = `${producte(n(k), exO.cy)}-h/2`;
  } else {
    x = n(Math.round(m0.cx * k - wCaixa / 2), 0);
    y = n(Math.round(m0.cy * k - hCaixa / 2), 0);
  }
  const etiqueta = cad.tanca("c");
  // Fitxer de sendcmd (buit si no hi ha cap ordre: es treu el filtre)
  if (ordres.length) ctx.aux.push({ cami: camiSendcmd, contingut: fitxerSendcmd(ordres) });
  else {
    const i = g.stmts.findIndex((s) => s.includes(`sendcmd=f=${escapaCamiFiltre(camiSendcmd)}`));
    if (i >= 0) g.stmts[i] = g.stmts[i].replace(`sendcmd=f=${escapaCamiFiltre(camiSendcmd)},`, "");
  }
  return { etiqueta, x, y, estatica: !posAnim, alfa, w: wCaixa, h: hCaixa };
}

/** Segment de la pista principal: quadre complet (W×H), yuv420p, durada exacta. */
function segmentPrincipal(ctx: Ctx, capa: CapaPla, durada: number): string {
  const { g, gr } = ctx;
  const e: Edicio = gr.edicio;
  const tLocal = varTemps("t", capa.skip);
  let cur: string;
  if (ompleQuadre(gr, capa)) {
    // Ràpid: «retall» que omple el quadre sense transformació (cap fons)
    cur = construeixCapa(ctx, capa, tLocal, tLocal).etiqueta;
  } else {
    // Fons: difuminat (de la mateixa font), bandes de color o color del projecte
    let fons: string;
    let entrada: string | undefined;
    if (capa.geo.fonsDifuminat && (capa.font.tipus === "video" || capa.font.tipus === "imatge" || capa.font.tipus === "fotograma")) {
      // La mateixa entrada alimenta el contingut i el fons: split
      const a = g.etiqueta("sp");
      const b = g.etiqueta("sp");
      g.afegeix(`[${capa.font.entrada}:v]split=2[${a}][${b}]`);
      entrada = a;
      const r = capa.geo.fonsDifuminat.rect;
      const fw = parell(gr.W / FONS_DIFUMINAT.reduccio);
      const fh = parell(gr.H / FONS_DIFUMINAT.reduccio);
      fons = fontCapa(ctx, capa, b)
        .f(
          `crop=w=iw*${n(r.w / capa.sw)}:h=ih*${n(r.h / capa.sh)}:x=iw*${n(r.x / capa.sw)}:y=ih*${n(r.y / capa.sh)}`,
          ...miralls(capa.clip),
          `scale=${fw}:${fh}:flags=bilinear`,
          `gblur=sigma=${n(FONS_DIFUMINAT.sigma)}`,
          `eq=brightness=${n(FONS_DIFUMINAT.brillantor)}`,
          `scale=${gr.W}:${gr.H}:flags=bilinear`,
          "setsar=1",
        )
        .tanca("fd");
    } else {
      fons = g.etiqueta("bg");
      g.afegeix(`color=c=${colorFfmpeg(capa.geo.fonsColor ?? e.fons)}:s=${gr.W}x${gr.H}:r=${gr.fps}:d=${t3(durada + 0.1)}[${fons}]`);
    }
    const capaC = construeixCapa(ctx, capa, tLocal, tLocal, entrada);
    cur = g.etiqueta("pc");
    g.afegeix(`[${fons}][${capaC.etiqueta}]overlay=x=${q(capaC.x)}:y=${q(capaC.y)}:eval=${capaC.estatica ? "init" : "frame"}:format=auto[${cur}]`);
  }
  const clip = capa.clip;
  if (clip && "mascares" in clip && clip.mascares?.length) cur = aplicaMascares(g, cur, { mascares: clip.mascares, keyframes: clip.keyframes }, gr, durada, varTemps("T", capa.skip), false, ctx.entorn.lutsDir, mascaresV3De(ctx, capa));
  const sort = g.etiqueta("p");
  g.afegeix(`[${cur}]fps=${gr.fps},format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=${t3(durada + 1)},trim=duration=${t3(durada)},setpts=PTS-STARTPTS,settb=AVTB[${sort}]`);
  return sort;
}

function segmentBuit(ctx: Ctx, durada: number): string {
  const s = ctx.g.etiqueta("p");
  ctx.g.afegeix(`color=c=${colorFfmpeg(ctx.gr.edicio.fons)}:s=${ctx.gr.W}x${ctx.gr.H}:r=${ctx.gr.fps}:d=${t3(durada)},format=yuv420p,setsar=1,settb=AVTB[${s}]`);
  return s;
}

/** Superposició (o adhesiu, o logo) sobre la composició `base`. */
function superposa(ctx: Ctx, base: string, capa: CapaPla): string {
  const { g, gr } = ctx;
  const tLocal = varTemps("t", capa.skip);
  // A l'overlay el temps és el de sortida: tRel = t + T0 − inici
  const tOverlay = varTemps("t", gr.T0 - capa.inici);
  const clip = capa.clip;
  const ambMascares = teMascaresActives(clip);
  const capaC = construeixCapa(ctx, capa, tLocal, ambMascares ? tLocal : tOverlay);
  let cur = capaC.etiqueta;
  let x = capaC.x;
  let y = capaC.y;
  let estatica = capaC.estatica;
  if (ambMascares && clip && "mascares" in clip && clip.mascares) {
    // Llenç transparent de tot el quadre: les màscares són en coordenades de sortida
    const llenc = g.etiqueta("ll");
    g.afegeix(`color=c=black@0:s=${gr.W}x${gr.H}:r=${gr.fps}:d=${t3(capa.sortidaDurada + 0.1)},format=yuva420p[${llenc}]`);
    const sobre = g.etiqueta("ls");
    g.afegeix(`[${llenc}][${cur}]overlay=x=${q(x)}:y=${q(y)}:eval=${estatica ? "init" : "frame"}:format=auto[${sobre}]`);
    cur = aplicaMascares(g, sobre, { mascares: clip.mascares, keyframes: clip.keyframes }, gr, capa.sortidaDurada, varTemps("T", capa.skip), true, ctx.entorn.lutsDir, mascaresV3De(ctx, capa));
    x = "0";
    y = "0";
    estatica = true;
  }
  const despl = g.etiqueta("o");
  g.afegeix(`[${cur}]trim=duration=${t3(capa.sortidaDurada)},setpts=PTS-STARTPTS+${t3(capa.sortidaInici)}/TB[${despl}]`);
  // v3 (P2, B6): mode de fusió de la capa amb el que té a sota
  const fusio = clip && "fusio" in clip && clip.fusio && clip.fusio !== "normal" ? fusioCapa(g, base, despl, { x, y, estatica }, clip.fusio, { W: gr.W, H: gr.H, fps: gr.fps, durada: gr.durada }) : null;
  if (fusio) return fusio;
  const sort = g.etiqueta("v");
  g.afegeix(`[${base}][${despl}]overlay=x=${q(x)}:y=${q(y)}:eval=${estatica ? "init" : "frame"}:eof_action=pass[${sort}]`);
  return sort;
}

// ─── Àudio ────────────────────────────────────────────────────────────────────

/**
 * Corba de guany lineal d'una part d'àudio (temps `tVar` = temps relatiu al
 * clip), igual que `avaluaAudio`: dB (fotogrames clau «volum» + bus de la pista
 * + ducking per a la música) → lineal (≤ −60 dB = 0) × foses × transició.
 */
export function exprGuany(e: Edicio, part: Pick<PartAudio, "clip" | "pista" | "rol" | "principal" | "inici" | "durada">, recursos: Map<string, { parla?: Array<[number, number]> | null }>, tVar: string): string {
  const c = part.clip;
  // Temps de la línia de temps = temps relatiu al clip + inici
  const tLinia = part.inici ? `(${tVar}+${n(part.inici)})` : tVar;
  const termesDb: string[] = [exprKeyframes(c.keyframes?.volum, c.audio.volum, tVar)];
  if (part.pista.tipus === "audio" && part.pista.volum) termesDb.push(n(part.pista.volum));
  if (part.rol === "musica" && e.ducking.activat) {
    const corba = corbaDucking(e, recursos);
    if (corba.length) {
      const trams: TramExpr[] = [];
      for (let i = 0; i < corba.length - 1; i++) trams.push({ a: corba[i].t, b: corba[i + 1].t, dv: corba[i + 1].db - corba[i].db, interp: "lineal" });
      termesDb.push(exprTrams(corba[0].db, trams, tLinia));
    }
  }
  const db = suma(...termesDb);
  const factors: string[] = [];
  const dur = part.durada;
  if (c.audio.fosaEntrada > 0) factors.push(`clip(${tVar}/${n(c.audio.fosaEntrada)},0,1)`);
  if (c.audio.fosaSortida > 0) factors.push(`clip((${n(dur)}-${tVar})/${n(c.audio.fosaSortida)},0,1)`);
  if (part.principal) {
    const pp = part.pista as { clips: Array<{ id: string; inici: number }> };
    const i = pp.clips.findIndex((x) => x.id === c.id);
    const seg = pp.clips[i + 1];
    const ant = pp.clips[i - 1];
    const trS = seg ? e.transicions.find((x) => x.clipA === c.id && x.clipB === seg.id) : undefined;
    const trE = ant ? e.transicions.find((x) => x.clipA === ant.id && x.clipB === c.id) : undefined;
    const tall = (tipus: string) => defTransicio(tipus)?.audio === "tall";
    if (trS && seg && trS.durada > 0) {
      // A partir de l'inici del següent (temps relatiu: seg.inici − inici)
      const a = seg.inici - part.inici;
      factors.push(tall(trS.tipus) ? `lt(${tVar},${n(a + trS.durada / 2)})` : `(1-clip((${tVar}-${n(a)})/${n(trS.durada)},0,1))`);
    }
    if (trE && trE.durada > 0) factors.push(tall(trE.tipus) ? `gte(${tVar},${n(trE.durada / 2)})` : `clip(${tVar}/${n(trE.durada)},0,1)`);
  }
  const lineal = esConstantNum(db) ? n(dbLineal(Number(db)), 6) : `if(lte(${db},-60),0,pow(10,(${db})/20))`;
  return producte(lineal, ...factors);
}

function esConstantNum(x: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(x);
}
function dbLineal(db: number): number {
  return db <= -60 ? 0 : Math.pow(10, db / 20);
}

function cadenaAtempo(v: number): string[] {
  const out: string[] = [];
  let r = v;
  while (r > 2 + 1e-9) {
    out.push("atempo=2");
    r /= 2;
  }
  while (r < 0.5 - 1e-9) {
    out.push("atempo=0.5");
    r /= 0.5;
  }
  if (Math.abs(r - 1) > 1e-6) out.push(`atempo=${n(r)}`);
  return out;
}

function partAudio(ctx: Ctx, part: PartAudio): string {
  const { g, gr } = ctx;
  const tVar = varTemps("t", part.skip);
  const guany = exprGuany(gr.edicio, part, gr.recursos, tVar);
  const cad = new Cadena(g, `[${part.entrada}:a]`).f("asetpts=PTS-STARTPTS", ...cadenaAtempo(part.velocitat), "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo");
  const c = part.clip;
  c.audio.efectes.forEach((ef) => {
    const def = defEfecte(ef.efecte);
    const impl = implEfecteAudio(ef.efecte);
    if (!ef.actiu || !def || !impl || !def.aplicaA.includes("audio")) return;
    const params = paramsAmbDefectes(ef.efecte, ef.params);
    cad.frag((ent, sort) => impl.ffmpeg(params, { ent: ent.replace(/^\[|\]$/g, ""), sort, id: g.etiqueta("ae"), sr: 48000, anim: {} }));
  });
  cad.f(
    guany === "1" ? null : `volume=${q(guany)}${esConstantNum(guany) ? "" : ":eval=frame"}`,
    `apad=whole_dur=${t3(part.sortidaDurada)}`,
    `atrim=duration=${t3(part.sortidaDurada)}`,
    part.sortidaInici > 0 ? `adelay=delays=${Math.round(part.sortidaInici * 48000)}S:all=1` : null,
  );
  return cad.tanca("a");
}

// ─── Graf complet ─────────────────────────────────────────────────────────────

export interface ResultatFiltre {
  filtre: string;
  /** Fitxers que cal escriure abans d'executar ffmpeg (ASS, sendcmd) */
  auxiliars: Array<{ cami: string; contingut: string }>;
  vout: string;
  aout: string | null;
}

/** Construeix el filter_complex d'un GrafRender. */
/** v3 (P4, D9): opcions de la secció d'àudio */
export interface OpcionsFiltre {
  /** Mesura de la primera passada de loudnorm (segona passada lineal) */
  loudnorm?: MesuraLoudnorm | null;
}

export function construeixFiltre(gr: GrafRender, entorn: EntornRender, opcions: OpcionsFiltre = {}): ResultatFiltre {
  const g = new Graf();
  const ctx: Ctx = { g, gr, entorn, aux: [] };

  // ── Pista principal ──
  const segs = gr.principal.map((s) => ({ s, etiqueta: s.capa && s.capa.font.tipus !== "composicio" ? segmentPrincipal(ctx, s.capa, s.durada) : segmentBuit(ctx, s.durada) }));
  let cur: string | null = null;
  let pendents: string[] = [];
  const flush = () => {
    if (!pendents.length) return;
    if (pendents.length === 1) cur = pendents[0];
    else {
      const sort = g.etiqueta("cc");
      g.afegeix(`${pendents.map((p) => `[${p}]`).join("")}concat=n=${pendents.length}:v=1:a=0[${sort}]`);
      cur = sort;
    }
    pendents = [];
  };
  for (const { s, etiqueta } of segs) {
    if (s.transicio && (pendents.length || cur)) {
      flush();
      const sort = g.etiqueta("xf");
      const impl = implTransicio(s.transicio.tipus);
      if (!impl) throw new ErrorRender(`Transició desconeguda: ${s.transicio.tipus}`, "RECURS");
      if (impl.cami !== "xfade") {
        // v3 (P6): finestra pre-renderitzada amb altaveu-gl o reserva dins del graf (render/transicions-gl.ts)
        cur = fragmentTransicio(g, entorn, gr, impl, s, cur as unknown as string, etiqueta);
        continue;
      }
      g.afegeix(`[${cur}][${etiqueta}]${impl.filtre(s.transicio.durada, s.transicio.offset, s.transicio.params)}[${sort}]`);
      cur = sort;
    } else {
      if (cur && !pendents.length) pendents.push(cur);
      pendents.push(etiqueta);
    }
  }
  flush();
  let base = cur as unknown as string;

  // ── Superposicions, adhesius i logo ──
  for (const capa of gr.capes) {
    if (capa.font.tipus === "composicio" && capa.impl?.composa && capa.clip) {
      // v3: implementació «composicio» del registre (capa d'ajust…)
      base = capa.impl.composa(capa.clip, { g, base, gr, capa, entorn, efectes: (ent, efs, kfs) => efectesSobreQuadre(ctx, capa, ent, efs, kfs) });
    } else base = superposa(ctx, base, capa);
  }

  // ── Gràfics (ASS) i finestra ──
  const fin: string[] = [];
  // Finestra: els temps passen a ser els de la línia de temps (l'ASS hi és)
  if (gr.finestra && gr.T0 > 0) fin.push(`setpts=PTS+${t3(gr.T0)}/TB`);
  if (gr.ass) {
    const cami = `${entorn.dirTmp.replace(/\/+$/, "")}/grafics.ass`;
    ctx.aux.push({ cami, contingut: gr.ass });
    fin.push(`ass=filename=${escapaCamiFiltre(cami)}${entorn.fontsDir ? `:fontsdir=${escapaCamiFiltre(entorn.fontsDir)}` : ""}`);
  }
  if (gr.finestra) fin.push(`trim=start=${t3(gr.finestra.de)}:end=${t3(gr.finestra.a)}`, "setpts=PTS-STARTPTS");
  fin.push("format=yuv420p");
  g.afegeix(`[${base}]${fin.join(",")}[vout]`);

  // ── Àudio ──
  const aout = gr.finestra ? null : audioIMaster(ctx, opcions);

  return { filtre: g.stmts.join(";\n"), auxiliars: ctx.aux, vout: "vout", aout };
}

/**
 * Àudio i màster (secció P4). Sense funcions del mesclador v3 el graf és el
 * mateix que a la v2; amb busos, panoràmica o efectes de pista, mesclaV3
 * (lib/altaveu/audio/mescla-ffmpeg.ts). `mesura`: primera passada de loudnorm.
 */
function audioIMaster(ctx: Ctx, opcions: OpcionsFiltre & { mesura?: boolean }): string {
  const { g, gr } = ctx;
  const parts = gr.audio.map((p) => partAudio(ctx, p));
  const D = t3(gr.durada);
  let mix: string | null;
  if (parts.length && usaMesclaV3(gr.edicio)) mix = mesclaV3(g, gr.edicio, parts.map((etiqueta, i) => ({ etiqueta, part: gr.audio[i] })));
  else if (parts.length === 1) mix = parts[0];
  else if (parts.length) {
    mix = g.etiqueta("am");
    g.afegeix(`${parts.map((p) => `[${p}]`).join("")}amix=inputs=${parts.length}:normalize=0:duration=longest:dropout_transition=0[${mix}]`);
  } else mix = null;
  if (!mix) {
    mix = g.etiqueta("am");
    g.afegeix(`anullsrc=r=48000:cl=stereo,atrim=duration=${D}[${mix}]`);
  }
  const m = gr.edicio.audioMaster;
  const master = [`apad=whole_dur=${D}`, `atrim=duration=${D}`];
  if (opcions.mesura) {
    master.push(filtreLoudnormMesura(m));
    g.afegeix(`[${mix}]${master.join(",")}[aout]`);
    return "aout";
  }
  if (m.normalitzar) master.push(filtreLoudnorm(m, opcions.loudnorm));
  if (m.limitador) master.push(filtreLimitadorMaster(m));
  master.push("aresample=48000", "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo");
  g.afegeix(`[${mix}]${master.join(",")}[aout]`);
  return "aout";
}

/**
 * v3 (P4, D9): filtre NOMÉS d'àudio per a la primera passada de loudnorm
 * (mesura; `ffmpeg … -map [aout] -f null -`). Null si no cal normalitzar.
 */
export function construeixFiltreMesuraAudio(gr: GrafRender, entorn: EntornRender): { filtre: string; aout: string } | null {
  if (gr.finestra || !gr.edicio.audioMaster.normalitzar || !gr.audio.length) return null;
  const g = new Graf();
  const ctx: Ctx = { g, gr, entorn, aux: [] };
  const aout = audioIMaster(ctx, { mesura: true });
  return { filtre: g.stmts.join(";\n"), aout };
}

// ─── Arguments d'ffmpeg ───────────────────────────────────────────────────────

export interface OpcionsSortida {
  sortida: string;
  /** mp4 (exportació) o png (fotograma de comprovació, a stdout si sortida = "-") */
  mode: "mp4" | "png";
  preset?: string;
  crf?: number;
  /** kbps màxims (VBV) */
  bitrateMax?: number | null;
  audioKbps?: number;
  threads?: number;
  /** v3 (G6): `descripcio` = procedència (lib/altaveu/render/procedencia.ts) */
  metadades?: { titol?: string; comentari?: string; descripcio?: string };
  /** Fitxer FFMETADATA amb capítols */
  capitols?: string | null;
  /** Escriu el filtre en un fitxer (-filter_complex_script) en lloc de la línia d'ordres */
  filtreScript?: string | null;
}

const BASE = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y"];

/** Arguments complets d'ffmpeg (sense el binari) per a un graf i un filtre. */
export function argsRender(gr: GrafRender, f: ResultatFiltre, op: OpcionsSortida): string[] {
  const args = [...BASE];
  if (op.mode === "mp4") args.push("-progress", "pipe:1");
  for (const e of gr.entrades) args.push(...e.args);
  const idxMeta = gr.entrades.length;
  if (op.mode === "mp4" && op.capitols) args.push("-f", "ffmetadata", "-i", op.capitols);
  if (op.filtreScript) args.push("-filter_complex_script", op.filtreScript);
  else args.push("-filter_complex", f.filtre);
  args.push("-map", `[${f.vout}]`);
  if (op.mode === "png") {
    args.push("-frames:v", "1", "-c:v", "png", "-f", "image2pipe", op.sortida);
    return args;
  }
  if (f.aout) args.push("-map", `[${f.aout}]`);
  if (op.capitols) args.push("-map_metadata", String(idxMeta), "-map_chapters", String(idxMeta));
  args.push("-c:v", "libx264", "-preset", op.preset ?? "veryfast", "-crf", String(op.crf ?? 20));
  if (op.bitrateMax) args.push("-maxrate", `${op.bitrateMax}k`, "-bufsize", `${op.bitrateMax * 2}k`);
  args.push("-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p", "-r", String(gr.fps), "-g", String(gr.fps * 2));
  if (f.aout) args.push("-c:a", "aac", "-b:a", `${op.audioKbps ?? 160}k`, "-ar", "48000", "-ac", "2");
  if (op.threads && op.threads > 0) args.push("-threads", String(op.threads));
  args.push("-t", t3(gr.durada), "-movflags", "+faststart");
  if (op.metadades?.titol) args.push("-metadata", `title=${op.metadades.titol.replace(/[\r\n]+/g, " ").slice(0, 200)}`);
  if (op.metadades?.comentari) args.push("-metadata", `comment=${op.metadades.comentari.replace(/[\r\n]+/g, " ").slice(0, 500)}`);
  if (op.metadades?.descripcio) args.push("-metadata", `description=${op.metadades.descripcio.replace(/[\r\n]+/g, " ").slice(0, 2000)}`);
  args.push(op.sortida);
  return args;
}

