/**
 * Altaveu v2 — fitxer ASS (textos, rètols, subtítols i barra de progrés) que
 * libass pinta sobre el vídeo al render, subtítols tancats (.srt/.vtt) i
 * capítols. Port i extensió de lib/altaveu-ass.ts (V1). Pur (sense Node ni BD):
 * importable des del client per compartir constants (RETOL_BARRA, FONTS_ASS…).
 *
 * Model:
 *   - PlayResX/PlayResY = resolució de referència del format (FORMATS) → px.
 *   - Temps de la LÍNIA DE TEMPS (Edicio). Els subtítols lligats a clips es
 *     projecten amb `liniesALaLiniaDeTemps` (temps.ts).
 *   - Les animacions (entrada, sortida, contínues i fotogrames clau) NO es
 *     tradueixen a \t/\move aproximats: es MOSTREGEN a cada fotograma amb
 *     `estatGrafic` (escena.ts), la mateixa funció que fa servir la
 *     previsualització, i els fotogrames consecutius amb el mateix estat es
 *     fusionen en un sol event. Així el render coincideix amb l'escena.
 *   - Els límits dels events cauen a mig fotograma ((k − ½)/fps): libass
 *     trunca el temps del fotograma a ms i un event que comencés exactament al
 *     fotograma es podria perdre.
 *   - WrapStyle 2 per als subtítols (salts «\n» de generarLinies); \q1 per als
 *     textos (ajust a l'amplada útil, com a la V1).
 *   - Mides: px de referència (costat curt = 1080) × escalaFormat × factorAss.
 *   - Caixa: BorderStyle 4 (libass ≥ 0.17: una caixa per event amb BackColour).
 */

import {
  FONTS,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  escalaFormat,
  paraulesProporcionals,
  posicioRetolDefecte,
  type EstilText,
  type FontId,
  type FormatClip,
} from "../base";
import type { Clip, ClipRetol, ClipText, Edicio, LiniaSubtitolV2 } from "../edicio";
import { estatGrafic, type EstatGrafic } from "../escena";
import { duradaProjecte, fiClip, liniesALaLiniaDeTemps, pistaVisible } from "../temps";
import { fontAssActiu } from "../grafics/fonts";
import { disposicioSubtitols, escalaRetol, intervalSubtitols } from "../disposicio";

// ─── Fonts per a libass ───────────────────────────────────────────────────────

/**
 * Nom de família tal com el veu libass (nameID 1 del TTF estàtic de
 * public/fonts/altaveu) i pes. Al navegador la família és FONTS[id].familia
 * amb el pes FONTS[id].pes (public/fonts/altaveu/fonts.css).
 */
export const FONTS_ASS: Record<FontId, { nom: string; pes: number }> = {
  inter: { nom: "Inter ExtraBold", pes: 800 },
  montserrat: { nom: "Montserrat Black", pes: 900 },
  "archivo-black": { nom: "Archivo Black", pes: 400 },
  atkinson: { nom: "Atkinson Hyperlegible", pes: 700 },
};

const INTER_SEMIBOLD = { nom: "Inter SemiBold", pes: 600 };
const INTER_BLACK = { nom: "Inter Black", pes: 900 };

/** Rètol «barra» (lower third): mides de referència (px sobre 1080) i colors. */
export const RETOL_BARRA = {
  midaNom: 54,
  midaLinia2: 36,
  colorFons: "#FFFFFF",
  opacitatFons: 0.96,
  colorNom: "#0D1B2A",
  colorLinia2: "#6B7A8D",
  farciment: 18,
  barra: 14,
} as const;

/** Rètol «targeta»: fons fosc, text blanc i xip amb el color del grup. */
export const RETOL_TARGETA = {
  midaNom: 50,
  midaLinia2: 34,
  colorFons: "#020617",
  opacitatFons: 0.85,
  colorNom: "#FFFFFF",
  colorLinia2: "#CBD5E1",
  farciment: 20,
  barra: 10,
} as const;

/** Capes ASS (ordre de dibuix): gràfics per pista, subtítols i barra a dalt de tot */
export const CAPES_ASS = { grafics: 10, perPista: 20, subtitols: 900, barra: 950 } as const;

// ─── Utilitats ────────────────────────────────────────────────────────────────

/** "#FFE500" (+ opacitat 0-1) → "&H0000E5FF" (ASS: &HAABBGGRR, alfa invertit). */
export function hexAAss(hex: string, opacitat = 1): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "FFFFFF";
  const a = Math.round((1 - Math.min(1, Math.max(0, opacitat))) * 255);
  return `&H${`${a.toString(16).padStart(2, "0")}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase()}`;
}

/** Color per a etiquetes en línia: &HBBGGRR& */
function colorTag(hex: string): string {
  return `&H${hexAAss(hex).slice(4)}&`;
}

/** Alfa per a etiquetes en línia (\1a, \3a, \4a): &HAA& */
function alfaTag(opacitat: number): string {
  return `&H${Math.round((1 - Math.min(1, Math.max(0, opacitat))) * 255).toString(16).padStart(2, "0").toUpperCase()}&`;
}

/** Temps ASS: H:MM:SS.cc */
export function tempsAss(s: number): string {
  const cs = Math.max(0, Math.round(s * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

/** Escapa text d'usuari per a ASS (claus i barra invertida). */
export function escapaAss(text: string): string {
  return text.replace(/\\/g, "＼").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

// (constructor RegExp: el flag «u» en un literal no compila amb el target de tsconfig)
const RE_EMOJI = new RegExp("[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{FE0F}\\u{200D}]", "gu");
/** Elimina emojis (libass no pinta emojis en color: els adhesius són capes d'imatge). */
export function senseEmojis(t: string): string {
  return t.replace(RE_EMOJI, "");
}

function majuscules(t: string, si: boolean): string {
  return si ? t.toLocaleUpperCase("ca") : t;
}

function r1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Mida de font ASS a partir de la mida de referència (px sobre 1080) i la font. */
export function midaAss(mida: number, font: FontId, format: FormatClip): number {
  return r1(mida * escalaFormat(format) * (FONTS[font]?.factorAss ?? 1));
}

/** Instant de la línia de temps → límit d'event a mig fotograma (primer fotograma amb t ≥ a). */
export function limitFotograma(a: number, fps: number): number {
  return Math.max(0, (Math.ceil(a * fps - 1e-6) - 0.5) / fps);
}

/** Índexs dels fotogrames amb temps dins de [a, b). */
function fotogrames(a: number, b: number, fps: number): { k0: number; k1: number } {
  return { k0: Math.max(0, Math.ceil(a * fps - 1e-6)), k1: Math.ceil(b * fps - 1e-6) };
}

interface Event {
  layer: number;
  inici: number;
  fi: number;
  style: string;
  text: string;
  marginL?: number;
  marginR?: number;
}

function liniaEvent(e: Event): string {
  return `Dialogue: ${e.layer},${tempsAss(e.inici)},${tempsAss(e.fi)},${e.style},,${Math.round(e.marginL ?? 0)},${Math.round(e.marginR ?? 0)},0,,${e.text}`;
}

interface Style {
  name: string;
  font: string;
  size: number;
  primary: string;
  secondary: string;
  outlineColour: string;
  back: string;
  bold: number;
  borderStyle: 1 | 3 | 4;
  outline: number;
  shadow: number;
  alignment: number;
}

function liniaStyle(s: Style): string {
  return [`Style: ${s.name}`, s.font, s.size, s.primary, s.secondary, s.outlineColour, s.back, s.bold, 0, 0, 0, 100, 100, 0, 0, s.borderStyle, r1(s.outline), r1(s.shadow), s.alignment, 0, 0, 0, 1].join(",");
}

/** Opacitat de l'ombra (BackColour) dels textos sense caixa */
const OPACITAT_OMBRA = 0.6;

/** Estil ASS d'un EstilText (subtítols i textos). */
function styleDe(name: string, estil: EstilText, format: FormatClip, alignment: number): Style {
  const k = escalaFormat(format);
  // v3 (P5, E11): font pujada del kit (fontsdir preparat per feina.ts); si no n'hi ha, la de reserva
  const fa = fontAssActiu(estil.fontActiu);
  const f = fa ?? FONTS_ASS[estil.font] ?? FONTS_ASS.inter;
  const caixa = estil.caixa;
  const base = { name, font: f.nom, size: fa ? r1(estil.mida * k * fa.factorAss) : midaAss(estil.mida, estil.font, format), primary: hexAAss(estil.color), secondary: hexAAss(estil.color), bold: f.pes, alignment };
  if (caixa) return { ...base, outlineColour: "&HFF000000", back: hexAAss(caixa.color, caixa.opacitat), borderStyle: 4, outline: caixa.farciment * k, shadow: 0 };
  return { ...base, outlineColour: hexAAss(estil.colorContorn), back: hexAAss("#000000", OPACITAT_OMBRA), borderStyle: 1, outline: estil.contorn * k, shadow: estil.ombra * k };
}

/** \an segons l'alineació (centre del bloc a la posició). */
function anDe(alineacio: EstilText["alineacio"]): number {
  return alineacio === "esquerra" ? 4 : alineacio === "dreta" ? 6 : 5;
}

/** Etiquetes d'opacitat d'un estil (l'alfa de cada color multiplicat per `op`). */
function tagsOpacitat(estil: EstilText, op: number): string {
  if (op >= 0.999) return "";
  if (estil.caixa) return `\\1a${alfaTag(op)}\\4a${alfaTag(estil.caixa.opacitat * op)}`;
  return `\\1a${alfaTag(op)}\\3a${alfaTag(op)}\\4a${alfaTag(OPACITAT_OMBRA * op)}`;
}

// ─── Subtítols ────────────────────────────────────────────────────────────────

/** Paraules d'una línia alineades amb els mots del text (amb els salts de línia). */
export function paraulesDeLinia(l: Pick<LiniaSubtitolV2, "text" | "inici" | "fi" | "paraules">): { mots: string[][]; temps: Array<{ inici: number; fi: number }> } {
  const mots = l.text.split("\n").map((fila) => fila.split(/\s+/).filter(Boolean));
  const nm = mots.reduce((s, f) => s + f.length, 0);
  const temps =
    l.paraules && l.paraules.length === nm
      ? l.paraules.map((p) => ({ inici: p.inici, fi: p.fi }))
      : paraulesProporcionals(l.inici, l.fi, mots.flat().join(" ")).map((p) => ({ inici: p.inici, fi: p.fi }));
  return { mots, temps };
}

function textAmbActiva(mots: string[][], activa: number, color: string, pop: boolean, maj: boolean): string {
  let i = 0;
  return mots
    .map((fila) =>
      fila
        .map((m) => {
          const t = escapaAss(majuscules(senseEmojis(m), maj));
          const out = i === activa ? `{\\1c${color}${pop ? "\\t(0,80,\\fscx108\\fscy108)\\t(80,160,\\fscx100\\fscy100)" : ""}}${t}{\\r}` : t;
          i++;
          return out;
        })
        .join(" "),
    )
    .join("\\N");
}

function eventsSubtitols(e: Edicio, format: FormatClip, fps: number): Event[] {
  const s = e.subtitols;
  if (!s.activat) return [];
  const { w: W, h: H } = FORMATS[format];
  const plantilla = PLANTILLES_SUBTITOLS[s.plantilla];
  const karaoke = !!plantilla?.karaoke && !!s.estil.colorRessaltat;
  const pop = s.plantilla === "paraula";
  // Disposició per format (posició, mida i amplada màxima manipulades al visor: lib/altaveu/disposicio.ts)
  const d = disposicioSubtitols(s, format);
  const y = d.y * H;
  const x = d.x * W;
  // Amplada màxima: ajust automàtic (\q1) dins dels marges L/R, com els textos
  const interval = intervalSubtitols(d, format);
  const pos = `${interval ? "\\q1" : ""}\\an${anDe(s.estil.alineacio)}\\pos(${Math.round(x)},${Math.round(y)})`;
  const marges = interval ? { marginL: Math.max(0, interval.esquerra), marginR: Math.max(0, W - interval.dreta) } : {};
  const out: Event[] = [];
  const ev = (a: number, b: number, text: string) => {
    const ia = limitFotograma(a, fps);
    const ib = limitFotograma(b, fps);
    if (ib - ia > 1e-6) out.push({ layer: CAPES_ASS.subtitols, inici: ia, fi: ib, style: "Sub", text, ...marges });
  };
  for (const l of liniesALaLiniaDeTemps(e)) {
    if (!l.text.trim()) continue;
    const colorBase = (l.parlant && s.colorPerParlant?.[l.parlant]) || null;
    const pre = `{${pos}${colorBase ? `\\1c${colorTag(colorBase)}` : ""}}`;
    if (!karaoke) {
      ev(l.inici, l.fi, pre + escapaAss(majuscules(senseEmojis(l.text), s.estil.majuscules)));
      continue;
    }
    // Karaoke: un event per paraula activa (la paraula dita es ressalta)
    const { mots, temps } = paraulesDeLinia(l);
    const color = colorTag(s.estil.colorRessaltat!);
    for (let i = 0; i < temps.length; i++) {
      const a = i === 0 ? l.inici : temps[i].inici;
      const b = i === temps.length - 1 ? l.fi : temps[i + 1].inici;
      if (b - a < 0.01) continue;
      const text = textAmbActiva(mots, i, color, pop, s.estil.majuscules);
      // {\r} torna a l'estil base: cal tornar a aplicar el color del parlant
      ev(a, b, pre + (colorBase ? text.replace(/\{\\r\}/g, `{\\r\\1c${colorTag(colorBase)}}`) : text));
    }
  }
  return out;
}

// ─── Mostreig per fotograma ───────────────────────────────────────────────────

/**
 * Mostreja `estat(t)` a cada fotograma de [a, b) i fusiona els fotogrames
 * consecutius amb la mateixa clau en un sol tram (límits a mig fotograma).
 */
function trams<T>(a: number, b: number, fps: number, estat: (t: number) => T, clau: (x: T) => string): Array<{ inici: number; fi: number; estat: T }> {
  const { k0, k1 } = fotogrames(a, b, fps);
  const out: Array<{ inici: number; fi: number; estat: T; clau: string }> = [];
  for (let k = k0; k < k1; k++) {
    const x = estat(k / fps);
    const c = clau(x);
    const ult = out[out.length - 1];
    if (ult && ult.clau === c) ult.fi = (k + 0.5) / fps;
    else out.push({ inici: Math.max(0, (k - 0.5) / fps), fi: (k + 0.5) / fps, estat: x, clau: c });
  }
  return out;
}

// ─── Rètols ───────────────────────────────────────────────────────────────────

function eventsRetol(c: ClipRetol, format: FormatClip, layer: number, fps: number): Event[] {
  const { w: W, h: H } = FORMATS[format];
  // Escala del rètol al format (manipulada al visor): multiplica totes les mides
  const esc = escalaRetol(c, format);
  const k = escalaFormat(format) * esc;
  const cfg = c.plantilla === "targeta" ? RETOL_TARGETA : RETOL_BARRA;
  const p = c.posicio[format] ?? posicioRetolDefecte(format);
  const fNom = r1(cfg.midaNom * k * FONTS.inter.factorAss);
  const fL2 = r1(cfg.midaLinia2 * k * FONTS.inter.factorAss);
  const pad = cfg.farciment * k;
  const barra = cfg.barra * k;
  const nom = escapaAss(senseEmojis(c.nom.trim()));
  const l2 = c.linia2?.trim() ? escapaAss(senseEmojis(c.linia2.trim())) : "";
  if (!nom && !l2) return [];
  // Alçada de la caixa: una línia ASS fa l'alçada de la mida (mètriques win)
  const altCaixa = (nom ? fNom : 0) + (l2 ? fL2 : 0) + 2 * pad;
  const x0 = Math.round(p.x * W);
  const y0 = Math.round(p.y * H);
  const nomTag = `{\\fn${INTER_BLACK.nom}\\b${INTER_BLACK.pes}\\fs${fNom}\\1c${colorTag(cfg.colorNom)}}`;
  const l2Tag = `{\\fn${INTER_SEMIBOLD.nom}\\b${INTER_SEMIBOLD.pes}\\fs${fL2}\\1c${colorTag(cfg.colorLinia2)}}`;
  const text = [nom && `${nomTag}${nom}`, l2 && `${l2Tag}${l2}`].filter(Boolean).join("\\N");
  const out: Event[] = [];
  const style = c.plantilla === "targeta" ? "RetolTargeta" : "RetolBarra";
  for (const tr of trams(c.inici, fiClip(c), fps, (t) => estatGrafic(c, t, format).opacitat, (o) => alfaTag(o))) {
    const op = tr.estat;
    if (op <= 0.001) continue;
    const a = op < 0.999 ? `\\1a${alfaTag(op)}\\4a${alfaTag(cfg.opacitatFons * op)}` : "";
    // \1c no toca l'alfa: el \1a del primer bloc val per a tot l'event
    // Amb escala ≠ 1 el farciment de la caixa (Outline de l'estil, BorderStyle 4) es reescriu amb \bord
    const bord = Math.abs(esc - 1) > 1e-6 ? `\\bord${r1(pad)}` : "";
    const caixa = `{\\an1\\pos(${Math.round(x0 + barra + pad)},${Math.round(y0 - pad)})${bord}${a}}${text}`;
    const rect = `{\\an7\\pos(${x0},${Math.round(y0 - altCaixa)})\\bord0\\shad0\\1c${colorTag(c.color)}\\1a${alfaTag(op)}\\p1}m 0 0 l ${r1(barra)} 0 l ${r1(barra)} ${r1(altCaixa)} l 0 ${r1(altCaixa)}{\\p0}`;
    out.push({ layer, inici: tr.inici, fi: tr.fi, style, text: caixa });
    out.push({ layer: layer + 1, inici: tr.inici, fi: tr.fi, style: "Dibuix", text: rect });
  }
  return out;
}

// ─── Textos (ganxo, títol, cita, lliure, capítol) ─────────────────────────────

/** Nombre de caràcters visibles amb «revela» (animació escriu): floor(revela · n). */
export function caractersVisibles(revela: number, total: number): number {
  return Math.max(0, Math.min(total, Math.floor(revela * total + 1e-9)));
}

/** Text ASS amb els primers `visibles` caràcters (sense comptar salts de línia) i la resta transparent. */
function textRevelat(text: string, visibles: number | null): string {
  if (visibles === null) return escapaAss(text);
  let out = "";
  let i = 0;
  let amagat = false;
  for (const ch of Array.from(text)) {
    if (ch !== "\n") {
      if (i === visibles && !amagat) {
        out += "{\\alpha&HFF&}";
        amagat = true;
      }
      i++;
    }
    out += escapaAss(ch);
  }
  return out;
}

function eventsText(c: ClipText, format: FormatClip, style: string, layer: number, fps: number): Event[] {
  const { w: W, h: H } = FORMATS[format];
  const safe = FORMATS[format].safe;
  const text = majuscules(senseEmojis(c.text.trim()), c.estil.majuscules);
  if (!text) return [];
  const total = Array.from(text).filter((ch) => ch !== "\n").length;
  const pf = c.transformPerFormat?.[format] ?? {};
  const bx = pf.x ?? c.transform.x;
  const by = pf.y ?? c.transform.y;
  // Amplada màxima: fracció de l'amplada útil (entre zones segures), centrada a la posició base
  const util = W * (1 - safe.esquerra - safe.dreta);
  const ample = Math.max(100, c.ampladaMax * util);
  const px = bx * W;
  const marginL = Math.max(0, px - ample / 2);
  const marginR = Math.max(0, W - (px + ample / 2));
  const clau = (s: EstatGrafic) =>
    [r1((bx + s.dx) * W), r1((by + s.dy) * H), r1(s.escala * 100), r1(s.rotacio), alfaTag(s.opacitat), r1(s.difuminat ?? 0), caractersVisibles(s.revela, total)].join("|");
  const out: Event[] = [];
  for (const tr of trams(c.inici, fiClip(c), fps, (t) => estatGrafic(c, t, format), clau)) {
    const s = tr.estat;
    if (s.opacitat <= 0.001) continue;
    const tags = [
      `\\q1\\an5\\pos(${r1((bx + s.dx) * W)},${r1((by + s.dy) * H)})`,
      Math.abs(s.escala - 1) > 0.0005 ? `\\fscx${r1(s.escala * 100)}\\fscy${r1(s.escala * 100)}` : "",
      // ASS: \frz positiu = antihorari; a l'edició (i CSS) la rotació és horària
      Math.abs(s.rotacio) > 0.05 ? `\\frz${r1(-s.rotacio)}` : "",
      tagsOpacitat(c.estil, s.opacitat),
      s.difuminat && s.difuminat > 0.05 ? `\\blur${r1(s.difuminat)}` : "",
    ].join("");
    const vis = s.revela < 1 ? caractersVisibles(s.revela, total) : null;
    if (vis === 0) continue;
    out.push({ layer, inici: tr.inici, fi: tr.fi, style, text: `{${tags}}${textRevelat(text, vis)}`, marginL, marginR });
  }
  return out;
}

// ─── Barra de progrés ─────────────────────────────────────────────────────────

function eventsBarra(e: Edicio, format: FormatClip): Event[] {
  const b = e.barraProgres;
  if (!b.activat) return [];
  const { w: W, h: H } = FORMATS[format];
  const D = duradaProjecte(e);
  if (D <= 0) return [];
  const g = Math.max(2, Math.round(b.gruix * escalaFormat(format)));
  const y = b.posicio === "dalt" ? 0 : H - g;
  // Rectangle de tota l'amplada amb un \clip que creix linealment de 0 a W (progres = t / D)
  const text = `{\\an7\\pos(0,${y})\\bord0\\shad0\\1c${colorTag(b.color)}\\clip(0,0,0,${H})\\t(0,${Math.round(D * 1000)},\\clip(0,0,${W},${H}))\\p1}m 0 0 l ${W} 0 l ${W} ${g} l 0 ${g}{\\p0}`;
  return [{ layer: CAPES_ASS.barra, inici: 0, fi: D, style: "Dibuix", text }];
}

// ─── Fitxer ───────────────────────────────────────────────────────────────────

export interface OpcionsAss {
  titol?: string;
  /** v3: clips que pinta un altre camí (registre del render): no surten a l'ASS */
  ometClip?: (c: Clip) => boolean;
}

/** Fitxer ASS complet d'una edició en un format (temps de la línia de temps). */
export function generarAssV2(e: Edicio, format: FormatClip, opts: OpcionsAss = {}): string {
  const { w: W, h: H } = FORMATS[format];
  const k = escalaFormat(format);
  const fps = e.fps || 30;
  const s = e.subtitols;

  const styles: Style[] = [
    styleDe("Sub", disposicioSubtitols(s, format).estil, format, anDe(s.estil.alineacio)),
    {
      name: "RetolBarra", font: INTER_BLACK.nom, size: r1(RETOL_BARRA.midaNom * k * FONTS.inter.factorAss),
      primary: hexAAss(RETOL_BARRA.colorNom), secondary: hexAAss(RETOL_BARRA.colorNom), outlineColour: "&HFF000000",
      back: hexAAss(RETOL_BARRA.colorFons, RETOL_BARRA.opacitatFons), bold: INTER_BLACK.pes, borderStyle: 4,
      outline: RETOL_BARRA.farciment * k, shadow: 0, alignment: 1,
    },
    {
      name: "RetolTargeta", font: INTER_BLACK.nom, size: r1(RETOL_TARGETA.midaNom * k * FONTS.inter.factorAss),
      primary: hexAAss(RETOL_TARGETA.colorNom), secondary: hexAAss(RETOL_TARGETA.colorNom), outlineColour: "&HFF000000",
      back: hexAAss(RETOL_TARGETA.colorFons, RETOL_TARGETA.opacitatFons), bold: INTER_BLACK.pes, borderStyle: 4,
      outline: RETOL_TARGETA.farciment * k, shadow: 0, alignment: 1,
    },
    { name: "Dibuix", font: FONTS_ASS.inter.nom, size: 20, primary: "&H00FFFFFF", secondary: "&H00FFFFFF", outlineColour: "&H00000000", back: "&H00000000", bold: 0, borderStyle: 1, outline: 0, shadow: 0, alignment: 7 },
  ];

  const events: Event[] = [];
  let nText = 0;
  let iPista = 0;
  for (const pista of e.pistes) {
    if (pista.tipus !== "grafics") continue;
    const capa = CAPES_ASS.grafics + iPista * CAPES_ASS.perPista;
    iPista++;
    if (!pistaVisible(e, pista)) continue;
    for (const c of pista.clips) {
      if (opts.ometClip?.(c)) continue;
      if (c.tipus === "text") {
        const nom = `Text${nText++}`;
        styles.push(styleDe(nom, c.estil, format, 5));
        events.push(...eventsText(c, format, nom, capa, fps));
      } else if (c.tipus === "retol") {
        events.push(...eventsRetol(c, format, capa + 2, fps));
      }
    }
  }
  events.push(...eventsSubtitols(e, format, fps), ...eventsBarra(e, format));
  events.sort((a, b) => a.inici - b.inici || a.layer - b.layer);

  return [
    "[Script Info]",
    "; Generat per Clio · Altaveu",
    ...(opts.titol ? [`Title: ${opts.titol.replace(/[\r\n]+/g, " ").slice(0, 120)}`] : []),
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles.map(liniaStyle),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events.map(liniaEvent),
    "",
  ].join("\n");
}

/** L'edició té algun gràfic que cal pintar amb libass (si no, no cal el filtre ass). */
export function teGraficsAss(e: Edicio, ometClip?: (c: Clip) => boolean): boolean {
  if (e.barraProgres.activat && duradaProjecte(e) > 0) return true;
  if (e.subtitols.activat && liniesALaLiniaDeTemps(e).some((l) => l.text.trim())) return true;
  return e.pistes.some((p) => p.tipus === "grafics" && pistaVisible(e, p) && p.clips.some((c) => (c.tipus === "text" || c.tipus === "retol") && !ometClip?.(c)));
}

// ─── Subtítols tancats (.srt / .vtt) ──────────────────────────────────────────

/** Cues de subtítols a la línia de temps (ordenades, sense solapaments). */
export function cuesSubtitols(e: Edicio): Array<{ inici: number; fi: number; text: string }> {
  const out: Array<{ inici: number; fi: number; text: string }> = [];
  for (const l of liniesALaLiniaDeTemps(e)) {
    const text = senseEmojis(l.text).split("\n").map((f) => f.trim()).filter(Boolean).join("\n");
    if (text && l.fi - l.inici >= 0.01) out.push({ inici: l.inici, fi: l.fi, text });
  }
  out.sort((a, b) => a.inici - b.inici);
  for (let i = 0; i < out.length - 1; i++) if (out[i].fi > out[i + 1].inici) out[i].fi = out[i + 1].inici;
  return out.filter((c) => c.fi - c.inici >= 0.01);
}

function tempsSrt(s: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}${sep}${String(ms % 1000).padStart(3, "0")}`;
}

/** Subtítols .srt de l'edició (temps de la línia de temps). */
export function srtV2(e: Edicio): string {
  return cuesSubtitols(e)
    .map((c, i) => `${i + 1}\n${tempsSrt(c.inici, ",")} --> ${tempsSrt(c.fi, ",")}\n${c.text}\n`)
    .join("\n");
}

/** Subtítols WebVTT de l'edició. */
export function vttV2(e: Edicio): string {
  const cues = cuesSubtitols(e).map((c) => `${tempsSrt(c.inici, ".")} --> ${tempsSrt(c.fi, ".")}\n${c.text.replace(/-->/g, "->")}\n`);
  return `WEBVTT\n\n${cues.join("\n")}`;
}

/** SRT → VTT (per servir el .vtt a partir de l'.srt desat). */
export function srtAVtt(srt: string): string {
  const blocs = srt
    .split(/\r?\n\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const ls = b.split(/\r?\n/);
      const i = ls.findIndex((l) => l.includes("-->"));
      if (i < 0) return null;
      return `${ls[i].replace(/,/g, ".")}\n${ls.slice(i + 1).join("\n").replace(/-->/g, "->")}\n`;
    })
    .filter(Boolean);
  return `WEBVTT\n\n${blocs.join("\n")}`;
}

// ─── Capítols ─────────────────────────────────────────────────────────────────

export interface Capitol {
  t: number;
  nom: string;
}

/** Capítols (marcadors «capitol») ordenats, dins de la durada. */
export function capitolsDe(e: Edicio): Capitol[] {
  const D = duradaProjecte(e);
  return e.marcadors
    .filter((m) => m.tipus === "capitol" && m.t < D)
    .map((m) => ({ t: m.t, nom: m.nom.trim() || "Capítol" }))
    .sort((a, b) => a.t - b.t);
}

function escapaMeta(s: string): string {
  return s.replace(/[\\=;#\n]/g, (c) => (c === "\n" ? " " : `\\${c}`));
}

/** Fitxer FFMETADATA amb els capítols (`-i fitxer -map_chapters N`). */
export function ffmetadata(capitols: Capitol[], durada: number, titol?: string): string {
  const out = [";FFMETADATA1"];
  if (titol) out.push(`title=${escapaMeta(titol.slice(0, 200))}`);
  capitols.forEach((c, i) => {
    const fi = i < capitols.length - 1 ? capitols[i + 1].t : durada;
    if (fi - c.t < 0.001) return;
    out.push("", "[CHAPTER]", "TIMEBASE=1/1000", `START=${Math.round(c.t * 1000)}`, `END=${Math.round(fi * 1000)}`, `title=${escapaMeta(c.nom.slice(0, 200))}`);
  });
  return `${out.join("\n")}\n`;
}

/** Text de capítols per a la descripció de YouTube («0:00 Títol»). */
export function textCapitols(capitols: Capitol[]): string {
  const fmt = (s: number) => {
    const t = Math.floor(s);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = t % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  };
  return capitols.map((c) => `${fmt(c.t)} ${c.nom}`).join("\n");
}
