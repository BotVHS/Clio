/** Conversions d'unitats i utilitats de CSS / colors (pur, client + servidor). */

export const PX_PER_PT = 96 / 72;
export const PT_PER_MM = 72 / 25.4;

export const mmToPx = (mm: number) => (mm / 25.4) * 96;
export const pxToMm = (px: number) => (px / 96) * 25.4;
export const twipToPt = (tw: number) => tw / 20;
export const ptToTwip = (pt: number) => Math.round(pt * 20);
export const twipToPx = (tw: number) => tw / 15;
export const pxToTwip = (px: number) => Math.round(px * 15);
export const twipToMm = (tw: number) => (tw / 1440) * 25.4;
export const mmToTwip = (mm: number) => Math.round((mm / 25.4) * 1440);
export const emuToPx = (emu: number) => emu / 9525;

/** Arrodoneix a `d` decimals i treu zeros sobrers. */
export function round(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/**
 * Converteix una longitud CSS a punts. `emBasePt` és la mida de lletra per a em/%.
 * Retorna null si no es pot interpretar.
 */
export function cssLengthToPt(v: string | undefined | null, emBasePt = 11): number | null {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s) return null;
  if (s === "0") return 0;
  const m = /^(-?[\d.]+)\s*(px|pt|cm|mm|in|em|rem|pc|%)?$/.exec(s);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  switch (m[2]) {
    case "pt": return n;
    case "px": case undefined: return n * 0.75;
    case "cm": return n * 28.3465;
    case "mm": return n * 2.83465;
    case "in": return n * 72;
    case "pc": return n * 12;
    case "em": case "rem": return n * emBasePt;
    case "%": return (n / 100) * emBasePt;
  }
  return null;
}

/** Parse `style="a: b; c: d"` → { a: "b", c: "d" } (claus en minúscules). */
export function parseStyle(style: string | undefined | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const part of style.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim().replace(/\s*!important$/i, "");
    if (k && v) out[k] = v;
  }
  return out;
}

export function styleString(obj: Record<string, string | number | null | undefined | false>): string {
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && v !== false && v !== "")
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");
}

const NAMED: Record<string, string> = {
  black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000", lime: "#00FF00", blue: "#0000FF",
  yellow: "#FFFF00", cyan: "#00FFFF", aqua: "#00FFFF", magenta: "#FF00FF", fuchsia: "#FF00FF", gray: "#808080",
  grey: "#808080", silver: "#C0C0C0", maroon: "#800000", olive: "#808000", navy: "#000080", purple: "#800080",
  teal: "#008080", orange: "#FFA500", pink: "#FFC0CB", brown: "#A52A2A", gold: "#FFD700", darkblue: "#00008B",
  darkred: "#8B0000", darkgreen: "#006400", lightgray: "#D3D3D3", lightgrey: "#D3D3D3", darkgray: "#A9A9A9",
};

/** Normalitza un color CSS a #RRGGBB (o null si és transparent / no vàlid). */
export function normalizeColor(c: string | undefined | null): string | null {
  if (!c) return null;
  const s = String(c).trim().toLowerCase();
  if (!s || s === "transparent" || s === "inherit" || s === "initial" || s === "auto" || s === "none" || s === "currentcolor") return null;
  let m = /^#?([0-9a-f]{6})$/.exec(s);
  if (m) return "#" + m[1].toUpperCase();
  m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return "#" + m[1].split("").map((x) => x + x).join("").toUpperCase();
  m = /^#([0-9a-f]{6})[0-9a-f]{2}$/.exec(s);
  if (m) return "#" + m[1].toUpperCase();
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    if (m[4] !== undefined) {
      const a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (a === 0) return null;
    }
    return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, parseInt(x, 10)).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  return NAMED[s] ?? null;
}

/** Colors de ressaltat de Word (w:highlight) → hex. */
export const HIGHLIGHT_HEX: Record<string, string> = {
  yellow: "#FFFF00", green: "#00FF00", cyan: "#00FFFF", magenta: "#FF00FF", blue: "#0000FF", red: "#FF0000",
  darkBlue: "#000080", darkCyan: "#008080", darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000",
  darkYellow: "#808000", darkGray: "#808080", lightGray: "#C0C0C0", black: "#000000", white: "#FFFFFF",
};

/** Hex → nom de ressaltat de Word si coincideix exactament. */
export function hexToHighlightName(hex: string): string | null {
  const h = hex.toUpperCase();
  for (const [k, v] of Object.entries(HIGHLIGHT_HEX)) if (v === h) return k;
  return null;
}

/** Primer nom de família d'un `font-family` CSS, sense cometes. */
export function firstFontFamily(ff: string | undefined | null): string | null {
  if (!ff) return null;
  const first = ff.split(",")[0]?.trim().replace(/^["']|["']$/g, "").trim();
  if (!first) return null;
  const generic = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-monospace", "inherit", "initial"];
  return generic.includes(first.toLowerCase()) ? null : first;
}

/** Valor CSS per a una família (amb cometes i alternativa genèrica). */
export function cssFontFamily(name: string): string {
  const clean = name.replace(/["'<>;{}]/g, "");
  const lower = clean.toLowerCase();
  const generic = /mono|courier|consolas|code/.test(lower) ? "monospace"
    : /times|georgia|garamond|cambria|palatino|book antiqua|serif/.test(lower) ? "serif" : "sans-serif";
  const alias: Record<string, string> = { calibri: "Calibri, Carlito", cambria: "Cambria, Caladea", "calibri light": "'Calibri Light', Calibri, Carlito" };
  const base = alias[lower] ?? (/\s/.test(clean) ? `'${clean}'` : clean);
  return `${base}, ${generic}`;
}

// ─── Base64 / data URIs (isomòrfic) ─────────────────────────────────────────

declare const Buffer: { from(data: string | Uint8Array, enc?: string): Uint8Array & { toString(enc?: string): string } } | undefined;

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)));
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(clean, "base64"));
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function parseDataUri(uri: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([\w/+.-]+)?(?:;[\w=-]+)*;base64,([\s\S]*)$/i.exec(uri.trim());
  if (!m) return null;
  try {
    return { mime: (m[1] || "application/octet-stream").toLowerCase(), bytes: base64ToBytes(m[2]) };
  } catch {
    return null;
  }
}

export const MIME_BY_EXT: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp",
  svg: "image/svg+xml", webp: "image/webp", tif: "image/tiff", tiff: "image/tiff", emf: "image/x-emf", wmf: "image/x-wmf",
};

export function extOfMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
  if (m.includes("gif")) return "gif";
  if (m.includes("bmp")) return "bmp";
  if (m.includes("svg")) return "svg";
  if (m.includes("webp")) return "webp";
  return "bin";
}

/** Mida intrínseca d'una imatge PNG / JPEG / GIF / BMP a partir dels bytes. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = bytes;
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const w = (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19];
    const h = (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23];
    return { width: w >>> 0, height: h >>> 0 };
  }
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) };
  }
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) {
    const w = b[18] | (b[19] << 8) | (b[20] << 16) | (b[21] << 24);
    const h = b[22] | (b[23] << 8) | (b[24] << 16) | (b[25] << 24);
    return { width: Math.abs(w), height: Math.abs(h) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
      }
      i += 2 + len;
    }
  }
  return null;
}
