/**
 * Altaveu — generació del fitxer ASS (subtítols, rètols, títols/ganxos i barra
 * de progrés) que libass pinta sobre el vídeo en el render, i dels subtítols
 * tancats .srt/.vtt. Pur (sense Node ni BD): testejable i importable des del
 * client (p. ex. per mostrar l'SRT o fer servir les mateixes constants).
 *
 * Model (vegeu docs/altaveu/analisi-editor.md §5.6.1):
 *   - PlayResX/PlayResY = resolució de sortida del format → coordenades en px.
 *   - Temps de SORTIDA: els temps del ple es passen per intervalASortida(); un
 *     element que travessa un buit entre trams es divideix en diversos events.
 *   - WrapStyle 2 (sense ajust automàtic) per als subtítols: els salts «\n» els
 *     decideix generarLinies() i el navegador els respecta (white-space: pre).
 *   - Mides: px de referència (costat curt = 1080) × escalaFormat × factorAss.
 *   - Caixa: BorderStyle 4 (libass ≥ 0.17: una sola caixa per event amb
 *     BackColour; el farciment és l'Outline i el contorn del text es fa
 *     transparent).
 */

import {
  FONTS,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  duradaSortida,
  escalaFormat,
  intervalASortida,
  paraulesProporcionals,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  type EdicioClip,
  type EstilText,
  type FontId,
  type FormatClip,
  type LiniaSubtitol,
  type Retol,
  type TextSuperposat,
  type Tram,
} from "./altaveu";

// ─── Fonts per a libass ───────────────────────────────────────────────────────

/**
 * Nom de família tal com el veu libass (nameID 1 del TTF estàtic de
 * public/fonts/altaveu) i pes. Al navegador la família és FONTS[id].familia
 * amb el pes FONTS[id].pes (vegeu public/fonts/altaveu/fonts.css).
 */
export const FONTS_ASS: Record<FontId, { nom: string; pes: number }> = {
  inter: { nom: "Inter ExtraBold", pes: 800 },
  montserrat: { nom: "Montserrat Black", pes: 900 },
  "archivo-black": { nom: "Archivo Black", pes: 400 },
  atkinson: { nom: "Atkinson Hyperlegible", pes: 700 },
};

/** Variants d'Inter per als rètols (nom i segona línia). */
const INTER_SEMIBOLD = { nom: "Inter SemiBold", pes: 600 };
const INTER_BLACK = { nom: "Inter Black", pes: 900 };

/**
 * Rètol «barra» (lower third): mides de referència (px sobre 1080) i colors.
 * La previsualització del navegador ha de fer servir aquests mateixos valors.
 */
export const RETOL_BARRA = {
  /** Mida del nom (Inter 800) */
  midaNom: 54,
  /** Mida de la segona línia (Inter 600) */
  midaLinia2: 36,
  colorFons: "#FFFFFF",
  opacitatFons: 0.96,
  colorNom: "#0D1B2A",
  colorLinia2: "#6B7A8D",
  /** Farciment de la caixa (px) */
  farciment: 18,
  /** Amplada de la barra de color del grup (px) */
  barra: 14,
  /** Fosa d'entrada/sortida (ms) */
  fosa: 250,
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
  fosa: 250,
} as const;

// ─── Utilitats ────────────────────────────────────────────────────────────────

/** "#FFE500" (+ opacitat 0-1) → "&H0000E5FF" (ASS: &HAABBGGRR, alfa invertit). */
export function hexAAss(hex: string, opacitat = 1): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "FFFFFF";
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  const a = Math.round((1 - Math.min(1, Math.max(0, opacitat))) * 255);
  return `&H${`${a.toString(16).padStart(2, "0")}${b}${g}${r}`.toUpperCase()}`;
}

/** Color per a etiquetes en línia: \c&HBBGGRR& */
function colorTag(hex: string): string {
  return `&H${hexAAss(hex).slice(4)}&`;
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

/**
 * Escapa text d'usuari per a ASS: les claus obririen blocs d'etiquetes i la
 * barra invertida no té escapament vàlid (es substitueix per «＼»).
 */
export function escapaAss(text: string): string {
  return text
    .replace(/\\/g, "＼")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

/** Elimina emojis (libass no pinta emojis en color). */
// (constructor RegExp: el flag «u» en un literal no compila amb el target de tsconfig)
const RE_EMOJI = new RegExp("[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{FE0F}\\u{200D}]", "gu");
function senseEmojis(t: string): string {
  return t.replace(RE_EMOJI, "");
}

function majuscules(t: string, si: boolean): string {
  return si ? t.toLocaleUpperCase("ca") : t;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Mida de font ASS a partir de la mida de referència (px sobre 1080) i la font. */
export function midaAss(mida: number, font: FontId, format: FormatClip): number {
  return r1(mida * escalaFormat(format) * (FONTS[font]?.factorAss ?? 1));
}

/** Converteix un interval del ple en trossos de sortida (pot quedar dividit o buit). */
function trossos(trams: Pick<Tram, "inici" | "fi">[], a: number, b: number): Array<{ inici: number; fi: number }> {
  return intervalASortida(trams, a, b).filter((t) => t.fi - t.inici >= 0.01);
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
  spacing?: number;
}

function liniaStyle(s: Style): string {
  return [
    `Style: ${s.name}`,
    s.font,
    s.size,
    s.primary,
    s.secondary,
    s.outlineColour,
    s.back,
    s.bold,
    0, 0, 0,
    100, 100,
    s.spacing ?? 0,
    0,
    s.borderStyle,
    r1(s.outline),
    r1(s.shadow),
    s.alignment,
    0, 0, 0,
    1,
  ].join(",");
}

/** Estil ASS d'un EstilText (subtítols i textos superposats). */
function styleDe(name: string, estil: EstilText, format: FormatClip, alignment: number): Style {
  const k = escalaFormat(format);
  const f = FONTS_ASS[estil.font] ?? FONTS_ASS.inter;
  const caixa = estil.caixa;
  if (caixa) {
    return {
      name,
      font: f.nom,
      size: midaAss(estil.mida, estil.font, format),
      primary: hexAAss(estil.color),
      secondary: hexAAss(estil.color),
      // BorderStyle 4: la caixa és BackColour i l'Outline n'és el farciment
      outlineColour: "&HFF000000",
      back: hexAAss(caixa.color, caixa.opacitat),
      bold: f.pes,
      borderStyle: 4,
      outline: caixa.farciment * k,
      shadow: 0,
      alignment,
    };
  }
  return {
    name,
    font: f.nom,
    size: midaAss(estil.mida, estil.font, format),
    primary: hexAAss(estil.color),
    secondary: hexAAss(estil.color),
    outlineColour: hexAAss(estil.colorContorn),
    back: hexAAss("#000000", 0.6),
    bold: f.pes,
    borderStyle: 1,
    outline: estil.contorn * k,
    shadow: estil.ombra * k,
    alignment,
  };
}

/** \an segons l'alineació (centre del bloc a la posició). */
function anDe(alineacio: EstilText["alineacio"]): number {
  return alineacio === "esquerra" ? 4 : alineacio === "dreta" ? 6 : 5;
}

// ─── Subtítols ────────────────────────────────────────────────────────────────

/** Paraules d'una línia alineades amb els mots del text (amb els salts de línia). */
export function paraulesDeLinia(l: LiniaSubtitol): { mots: string[][]; temps: Array<{ inici: number; fi: number }> } {
  const mots = l.text.split("\n").map((fila) => fila.split(/\s+/).filter(Boolean));
  const n = mots.reduce((s, f) => s + f.length, 0);
  let temps: Array<{ inici: number; fi: number }>;
  if (l.paraules && l.paraules.length === n) {
    temps = l.paraules.map((p) => ({ inici: p.inici, fi: p.fi }));
  } else {
    temps = paraulesProporcionals(l.inici, l.fi, mots.flat().join(" ")).map((p) => ({ inici: p.inici, fi: p.fi }));
  }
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

function eventsSubtitols(e: EdicioClip, format: FormatClip): Event[] {
  const s = e.subtitols;
  if (!s.activat) return [];
  const { w: W, h: H } = FORMATS[format];
  const safe = FORMATS[format].safe;
  const plantilla = PLANTILLES_SUBTITOLS[s.plantilla];
  const karaoke = !!plantilla?.karaoke && !!s.estil.colorRessaltat;
  const pop = s.plantilla === "paraula";
  const y = (s.posicioY[format] ?? plantilla?.posicioY ?? 0.75) * H;
  const x = s.estil.alineacio === "esquerra" ? safe.esquerra * W : s.estil.alineacio === "dreta" ? (1 - safe.dreta) * W : W / 2;
  const pos = `\\an${anDe(s.estil.alineacio)}\\pos(${Math.round(x)},${Math.round(y)})`;
  const out: Event[] = [];

  for (const l of s.linies) {
    if (!l.text.trim()) continue;
    const colorBase = (l.parlant && s.colorPerParlant?.[l.parlant]) || null;
    const pre = `{${pos}${colorBase ? `\\1c${colorTag(colorBase)}` : ""}}`;
    if (!karaoke) {
      const text = escapaAss(majuscules(senseEmojis(l.text), s.estil.majuscules));
      for (const t of trossos(e.trams, l.inici, l.fi)) out.push({ layer: 0, inici: t.inici, fi: t.fi, style: "Sub", text: pre + text });
      continue;
    }
    // Karaoke: un event per paraula activa (la paraula dita es ressalta; la resta, color base)
    const { mots, temps } = paraulesDeLinia(l);
    const color = colorTag(s.estil.colorRessaltat!);
    for (let i = 0; i < temps.length; i++) {
      const a = i === 0 ? l.inici : temps[i].inici;
      const b = i === temps.length - 1 ? l.fi : temps[i + 1].inici;
      if (b - a < 0.01) continue;
      const text = textAmbActiva(mots, i, color, pop, s.estil.majuscules);
      // {\r} torna a l'estil base: cal tornar a aplicar el color del parlant
      const textFinal = colorBase ? text.replace(/\{\\r\}/g, `{\\r\\1c${colorTag(colorBase)}}`) : text;
      for (const t of trossos(e.trams, a, b)) out.push({ layer: 0, inici: t.inici, fi: t.fi, style: "Sub", text: pre + textFinal });
    }
  }
  return out;
}

// ─── Rètols ───────────────────────────────────────────────────────────────────

function eventsRetol(e: EdicioClip, r: Retol, format: FormatClip, idx: number): Event[] {
  const { w: W, h: H } = FORMATS[format];
  const k = escalaFormat(format);
  const cfg = r.plantilla === "targeta" ? RETOL_TARGETA : RETOL_BARRA;
  const p = r.posicio[format] ?? posicioRetolDefecte(format);
  const fNom = r1(cfg.midaNom * k * FONTS.inter.factorAss);
  const fL2 = r1(cfg.midaLinia2 * k * FONTS.inter.factorAss);
  const pad = cfg.farciment * k;
  const barra = cfg.barra * k;
  const nom = escapaAss(senseEmojis(r.nom.trim()));
  const l2 = r.linia2?.trim() ? escapaAss(senseEmojis(r.linia2.trim())) : "";
  if (!nom && !l2) return [];
  // Alçada de la caixa: una línia ASS fa l'alçada de la mida (mètriques win)
  const altText = (nom ? fNom : 0) + (l2 ? fL2 : 0);
  const altCaixa = altText + 2 * pad;
  const x0 = Math.round(p.x * W);
  const y0 = Math.round(p.y * H);
  const fad = `\\fad(${cfg.fosa},${cfg.fosa})`;
  const nomTag = `{\\fn${INTER_BLACK.nom}\\b${INTER_BLACK.pes}\\fs${fNom}\\1c${colorTag(cfg.colorNom)}}`;
  const l2Tag = `{\\fn${INTER_SEMIBOLD.nom}\\b${INTER_SEMIBOLD.pes}\\fs${fL2}\\1c${colorTag(cfg.colorLinia2)}}`;
  const text = [nom && `${nomTag}${nom}`, l2 && `${l2Tag}${l2}`].filter(Boolean).join("\\N");
  const caixa = `{\\an1\\pos(${Math.round(x0 + barra + pad)},${Math.round(y0 - pad)})${fad}}${text}`;
  const rect = `{\\an7\\pos(${x0},${Math.round(y0 - altCaixa)})\\bord0\\shad0\\1c${colorTag(r.color)}\\1a&H00&${fad}\\p1}m 0 0 l ${r1(barra)} 0 l ${r1(barra)} ${r1(altCaixa)} l 0 ${r1(altCaixa)}{\\p0}`;
  const out: Event[] = [];
  for (const t of trossos(e.trams, r.inici, r.fi)) {
    out.push({ layer: 10 + idx * 2, inici: t.inici, fi: t.fi, style: r.plantilla === "targeta" ? "RetolTargeta" : "RetolBarra", text: caixa });
    out.push({ layer: 11 + idx * 2, inici: t.inici, fi: t.fi, style: "Dibuix", text: rect });
  }
  return out;
}

// ─── Textos (ganxo, títol, cita, lliure) ──────────────────────────────────────

function eventsText(e: EdicioClip, x: TextSuperposat, format: FormatClip, idx: number): Event[] {
  const { w: W, h: H } = FORMATS[format];
  const safe = FORMATS[format].safe;
  const text = escapaAss(majuscules(senseEmojis(x.text.trim()), x.estil.majuscules));
  if (!text) return [];
  const p = x.posicio[format] ?? posicioGanxoDefecte(format);
  const px = Math.round(p.x * W);
  const py = Math.round(p.y * H);
  // Amplada màxima: fracció de l'amplada útil (entre les zones segures), centrada a la posició
  const util = W * (1 - safe.esquerra - safe.dreta);
  const ample = Math.max(100, x.ampladaMax * util);
  const marginL = Math.max(0, px - ample / 2);
  const marginR = Math.max(0, W - (px + ample / 2));
  let anim = "";
  if (x.animacio === "fosa") anim = "\\fad(200,300)";
  else if (x.animacio === "puja") anim = `\\move(${px},${Math.round(py + 0.02 * H)},${px},${py},0,250)\\fad(200,300)`;
  const posTag = x.animacio === "puja" ? "" : `\\pos(${px},${py})`;
  const out: Event[] = [];
  for (const t of trossos(e.trams, x.inici, x.fi)) {
    out.push({ layer: 30 + idx, inici: t.inici, fi: t.fi, style: `Text${idx}`, text: `{\\q1\\an5${posTag}${anim}}${text}`, marginL, marginR });
  }
  return out;
}

// ─── Barra de progrés ─────────────────────────────────────────────────────────

function eventsBarra(e: EdicioClip, format: FormatClip): Event[] {
  const b = e.barraProgres;
  if (!b.activat) return [];
  const { w: W, h: H } = FORMATS[format];
  const D = duradaSortida(e.trams);
  if (D <= 0) return [];
  const g = Math.max(2, Math.round(b.gruix * escalaFormat(format)));
  const y = b.posicio === "dalt" ? 0 : H - g;
  // Rectangle de tota l'amplada amb un \clip que creix linealment de 0 a W
  const text = `{\\an7\\pos(0,${y})\\bord0\\shad0\\1c${colorTag(b.color)}\\clip(0,0,0,${H})\\t(0,${Math.round(D * 1000)},\\clip(0,0,${W},${H}))\\p1}m 0 0 l ${W} 0 l ${W} ${g} l 0 ${g}{\\p0}`;
  return [{ layer: 50, inici: 0, fi: D, style: "Dibuix", text }];
}

// ─── Fitxer ───────────────────────────────────────────────────────────────────

/** Fitxer ASS complet d'una edició en un format. */
export function generarAss(e: EdicioClip, format: FormatClip, opts: { titol?: string } = {}): string {
  const { w: W, h: H } = FORMATS[format];
  const k = escalaFormat(format);
  const s = e.subtitols;

  const styles: Style[] = [
    styleDe("Sub", s.estil, format, anDe(s.estil.alineacio)),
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
    {
      name: "Dibuix", font: FONTS_ASS.inter.nom, size: 20, primary: "&H00FFFFFF", secondary: "&H00FFFFFF",
      outlineColour: "&H00000000", back: "&H00000000", bold: 0, borderStyle: 1, outline: 0, shadow: 0, alignment: 7,
    },
    ...e.textos.map((x, i) => styleDe(`Text${i}`, x.estil, format, 5)),
  ];

  const events: Event[] = [
    ...eventsSubtitols(e, format),
    ...e.retols.flatMap((r, i) => eventsRetol(e, r, format, i)),
    ...e.textos.flatMap((x, i) => eventsText(e, x, format, i)),
    ...eventsBarra(e, format),
  ].sort((a, b) => a.inici - b.inici || a.layer - b.layer);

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

// ─── Subtítols tancats (.srt / .vtt) ──────────────────────────────────────────

/** Cues de subtítols en temps de sortida (ordenades, sense solapaments). */
export function cuesSubtitols(e: EdicioClip): Array<{ inici: number; fi: number; text: string }> {
  const out: Array<{ inici: number; fi: number; text: string }> = [];
  for (const l of e.subtitols.linies) {
    const text = senseEmojis(l.text).split("\n").map((f) => f.trim()).filter(Boolean).join("\n");
    if (!text) continue;
    for (const t of trossos(e.trams, l.inici, l.fi)) out.push({ inici: t.inici, fi: t.fi, text });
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

/** Subtítols .srt de l'edició (temps de sortida). */
export function srtDe(e: EdicioClip): string {
  return cuesSubtitols(e)
    .map((c, i) => `${i + 1}\n${tempsSrt(c.inici, ",")} --> ${tempsSrt(c.fi, ",")}\n${c.text}\n`)
    .join("\n");
}

/** Subtítols WebVTT de l'edició (temps de sortida). */
export function vttDe(e: EdicioClip): string {
  const cues = cuesSubtitols(e).map((c) => `${tempsSrt(c.inici, ".")} --> ${tempsSrt(c.fi, ".")}\n${c.text.replace(/-->/g, "->")}\n`);
  return `WEBVTT\n\n${cues.join("\n")}`;
}
