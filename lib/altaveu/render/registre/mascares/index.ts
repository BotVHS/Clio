/**
 * B8/B9 · REGISTRE DE MÀSCARES del render (P2). filtres.ts (secció
 * «màscares», coordinada) hi delega les màscares v3:
 *
 *   - formes «bezier» (B9) i «qualificador» (B8), i les formes v2
 *     (rectangle/el·lipse) amb els efectes nous «limita» i «alfa»;
 *   - els efectes del clip limitats a una màscara (`EfecteAplicat.mascaraId`).
 *
 * Cada màscara és un flux GRIS de W×H (0 = fora, 255 = dins) amb els mateixos
 * temps que la cadena:
 *   bezier       → rasteritzada amb lib/altaveu/color/mascares.ts (la MATEIXA
 *                  funció que la previsualització) a 1/MASCARA_REDUCCIO, PGM
 *                  ASCII auxiliar llegit amb `movie=` (seqüència si és animada);
 *   qualificador → `lut3d` generada amb `valorQualificador` sobre la mateixa capa;
 *   rect/el·lipse → `geq` amb l'expressió v2 (exprMascara de filtres.ts).
 * Les barreges es fan en RGB pla (gbrp/gbrap), on el gris es copia igual a
 * tots els plans; a la sortida es torna a yuv420p (o yuva420p).
 */

import { existsSync, writeFileSync } from "node:fs";
import type { Keyframes, Mascara } from "../../../edicio";
import { valorQualificador } from "../../../color/hsl";
import { fitxerCache, fitxerLut3d } from "../../../color/lut-fitxer";
import { esMascaraV3, expansioDe, mascaraAvaluada, mascaraBezierAnimada, pgmAscii, rasteritzaBezier } from "../../../color/mascares";
import { colorFfmpeg, escapaCamiFiltre } from "../../efectes-ffmpeg";
import { n, t3 } from "../../expressions";
import type { GrafApi } from "../tipus";

/** Resolució de les màscares (fracció del quadre): = MASCARA_REDUCCIO de filtres.ts */
export const REDUCCIO_MASCARA_V3 = 8;
/** Fotogrames màxims d'una màscara Bézier animada (fitxers auxiliars) */
export const MAX_FOTOGRAMES_MASCARA = 300;

const parellAmunt = (x: number) => Math.max(2, Math.ceil(x / 2 - 1e-9) * 2);

export interface ApiMascares {
  g: GrafApi;
  /** px de sortida */
  W: number;
  H: number;
  /** px de referència (coordenades de la ploma i l'expansió) */
  Wref: number;
  Href: number;
  fps: number;
  /** durada del flux (s) */
  durada: number;
  /** temps relatiu al clip per a un instant τ del flux */
  tRelDe: (tau: number) => number;
  /** variable de temps de geq (T) equivalent a tRel */
  tVarT: string;
  keyframes?: Keyframes;
  ext?: Record<string, unknown>;
  dirTmp: string;
  /** fitxers auxiliars (feina.ts els escriu a dirTmp); sense: memòria cau per contingut */
  aux?: (cami: string, contingut: string) => void;
  /** expressió de geq d'una màscara v2 (filtres.ts) */
  exprMascara: (m: Mascara, kf: Keyframes | undefined, tVar: string, Wref: number, Href: number) => string;
}

/** La màscara la gestiona aquest registre (no el codi base v2 de filtres.ts) */
export { esMascaraV3 };

/** Efectes del clip limitats a una màscara EXISTENT (s'apliquen a l'etapa de màscares, en coordenades de sortida) */
export function efecteLimitat(ef: { mascaraId?: string | null; actiu: boolean }, mascares: Mascara[] | undefined): boolean {
  return !!ef.mascaraId && !!mascares?.some((m) => m.id === ef.mascaraId && esMascaraV3(m));
}

/**
 * Flux gris W×H d'una màscara. `font` és l'etiqueta d'una còpia de la capa
 * (només el qualificador la consumeix; si no, es descarta amb `nullsink`).
 */
export function fluxMascara(api: ApiMascares, m: Mascara, font?: string): string {
  const { g } = api;
  const mw = parellAmunt(api.W / REDUCCIO_MASCARA_V3);
  const mh = parellAmunt(api.H / REDUCCIO_MASCARA_V3);
  const sort = g.etiqueta("mq");
  const fi = (static_: boolean) =>
    static_
      ? `scale=${api.W}:${api.H}:flags=bilinear,loop=loop=-1:size=1:start=0,setpts=N/${api.fps}/TB,trim=duration=${t3(api.durada)}`
      : `scale=${api.W}:${api.H}:flags=bilinear,trim=duration=${t3(api.durada)}`;

  if (m.forma === "qualificador" && m.qualificador && font) {
    const q = m.qualificador;
    const cami = fitxerLut3d(`qual:${JSON.stringify(q)}:${m.invertida}`, (c) => {
      const v = valorQualificador(c, q);
      const x = m.invertida ? 1 - v : v;
      return [x, x, x];
    });
    g.afegeix(`[${font}]format=gbrp,lut3d=file=${escapaCamiFiltre(cami)}:interp=tetrahedral,format=gbrp,extractplanes=g[${sort}]`);
    return sort;
  }
  if (font) g.afegeix(`[${font}]nullsink`);

  if (m.forma === "bezier") {
    const exp = expansioDe(api.ext, m.id);
    if (!mascaraBezierAnimada(m, api.keyframes)) {
      const mm = mascaraAvaluada(m, api.keyframes, api.tRelDe(0));
      const pgm = pgmAscii(rasteritzaBezier(mm, mw, mh, api.Wref, api.Href, exp), mw, mh);
      let cami = `${api.dirTmp.replace(/\/+$/, "")}/${sort}.pgm`;
      if (api.aux) api.aux(cami, pgm);
      else cami = fitxerCache(pgm, ".pgm");
      g.afegeix(`movie=filename=${escapaCamiFiltre(cami)},format=gray,${fi(true)}[${sort}]`);
      return sort;
    }
    // Animada: seqüència de PGM mostrejada a fpsM (≤ fps, ≤ MAX_FOTOGRAMES_MASCARA fotogrames)
    const fpsM = Math.max(1, Math.min(api.fps, Math.floor(MAX_FOTOGRAMES_MASCARA / Math.max(api.durada, 1e-3))));
    const nf = Math.max(1, Math.ceil(api.durada * fpsM - 1e-6));
    const pgms: string[] = [];
    for (let i = 0; i < nf; i++) pgms.push(pgmAscii(rasteritzaBezier(mascaraAvaluada(m, api.keyframes, api.tRelDe(i / fpsM)), mw, mh, api.Wref, api.Href, exp), mw, mh));
    let base = `${api.dirTmp.replace(/\/+$/, "")}/${sort}-`;
    if (!api.aux) base = `${fitxerCache(pgms.join("\n#\n"), ".seq").replace(/\.seq$/, "")}-`;
    pgms.forEach((pgm, i) => {
      const cami = `${base}${String(i).padStart(5, "0")}.pgm`;
      if (api.aux) api.aux(cami, pgm);
      else if (!existsSync(cami)) writeFileSync(cami, pgm, "utf8");
    });
    g.afegeix(`movie=filename=${escapaCamiFiltre(`${base}%05d.pgm`)}:f=image2,format=gray,setpts=N/${fpsM}/TB,fps=${api.fps},tpad=stop_mode=clone:stop_duration=1,${fi(false)}[${sort}]`);
    return sort;
  }
  // Rectangle / el·lipse amb l'expressió v2
  const expr = api.exprMascara(m, api.keyframes, api.tVarT, api.Wref, api.Href);
  const animada = (["cx", "cy", "w", "h", "rotacio"] as const).some((p) => {
    const k = api.keyframes?.[`mask:${m.id}:${p}`];
    return !!k && k.length > 1 && k.some((x) => Math.abs(x.v - k[0].v) > 1e-9);
  });
  if (animada) g.afegeix(`color=c=black:s=${mw}x${mh}:r=${api.fps}:d=${t3(api.durada)},format=gray,geq=lum='${expr}',${fi(false)}[${sort}]`);
  else g.afegeix(`color=c=black:s=${mw}x${mh}:r=${api.fps}:d=${t3(1 / api.fps)},format=gray,geq=lum='${expr}',${fi(true)}[${sort}]`);
  return sort;
}

export interface OpcionsMascaraV3 {
  /** el flux té alfa (superposició en un llenç transparent) */
  alfa: boolean;
  /** color de fons per a «alfa» sense canal alfa (pista principal) */
  fons: string;
  /** aplica els efectes limitats a aquesta màscara sobre una etiqueta W×H; retorna l'etiqueta nova (o la mateixa si no n'hi ha) */
  efectes: (ent: string, m: Mascara) => string;
  /** sigma del desenfocament en px de sortida (k inclòs) */
  k: number;
}

/** Aplica una màscara v3 a `cur` (W×H) i en retorna l'etiqueta. */
export function aplicaMascaraV3(api: ApiMascares, cur: string, m: Mascara, o: OpcionsMascaraV3): string {
  const { g } = api;
  const fmtRgb = o.alfa ? "gbrap" : "gbrp";
  const fmtYuv = o.alfa ? "yuva420p" : "yuv420p";
  const qual = m.forma === "qualificador";

  if (m.efecte === "alfa") {
    const [a, b, q] = [g.etiqueta("ma"), g.etiqueta("mb"), g.etiqueta("mq")];
    g.afegeix(`[${cur}]split=${qual ? 3 : 2}[${a}][${b}]${qual ? `[${q}]` : ""}`);
    const mk = fluxMascara(api, m, qual ? q : undefined);
    if (o.alfa) {
      const [al, al2, sort] = [g.etiqueta("mal"), g.etiqueta("mam"), g.etiqueta("mm")];
      g.afegeix(`[${b}]alphaextract[${al}]`);
      g.afegeix(`[${al}][${mk}]blend=all_mode=multiply[${al2}]`);
      g.afegeix(`[${a}][${al2}]alphamerge,format=${fmtYuv}[${sort}]`);
      return sort;
    }
    // Sense alfa: fora de la màscara queda el color de fons
    const [fons, o1, mk2, sort] = [g.etiqueta("mfo"), g.etiqueta("mo"), g.etiqueta("mk"), g.etiqueta("mm")];
    g.afegeix(`[${b}]format=gbrp,drawbox=x=0:y=0:w=iw:h=ih:color=${colorFfmpeg(o.fons)}:t=fill[${fons}]`);
    g.afegeix(`[${a}]format=gbrp[${o1}]`);
    g.afegeix(`[${mk}]format=gbrp[${mk2}]`);
    g.afegeix(`[${fons}][${o1}][${mk2}]maskedmerge,format=${fmtYuv}[${sort}]`);
    return sort;
  }

  // Efecte processat: limita (efectes del clip) o difuminat/pixelat/negre/color
  const [orig, proc, q] = [g.etiqueta("mo"), g.etiqueta("mc"), g.etiqueta("mq")];
  g.afegeix(`[${cur}]split=${qual ? 3 : 2}[${orig}][${proc}]${qual ? `[${q}]` : ""}`);
  let fx: string;
  if (m.efecte === "limita") fx = o.efectes(proc, m);
  else {
    fx = g.etiqueta("mf");
    if (m.efecte === "difuminat") g.afegeix(`[${proc}]gblur=sigma=${n(Math.max(0.5, m.intensitat) * o.k, 3)}[${fx}]`);
    else if (m.efecte === "pixelat") {
      const b = Math.max(2, Math.round(Math.max(2, m.intensitat) * o.k));
      g.afegeix(`[${proc}]pixelize=w=${b}:h=${b}[${fx}]`);
    } else g.afegeix(`[${proc}]drawbox=x=0:y=0:w=iw:h=ih:color=${m.efecte === "negre" ? "black" : colorFfmpeg(m.color)}:t=fill[${fx}]`);
  }
  const mk = fluxMascara(api, m, qual ? q : undefined);
  const [o1, f1, mk2, sort] = [g.etiqueta("mo"), g.etiqueta("mf"), g.etiqueta("mk"), g.etiqueta("mm")];
  g.afegeix(`[${orig}]format=${fmtRgb}[${o1}]`);
  g.afegeix(`[${fx}]format=${fmtRgb}[${f1}]`);
  g.afegeix(`[${mk}]format=${fmtRgb}[${mk2}]`);
  g.afegeix(`[${o1}][${f1}][${mk2}]maskedmerge,format=${fmtYuv}[${sort}]`);
  return sort;
}
