/**
 * Altaveu v3 (P5, E11) — FONTS PUJADES del kit de marca (VideoActiu FONT).
 * Pur (client i servidor): validació del fitxer (TTF, OTF, WOFF2), lectura de
 * la família i les mètriques de la taula `name`/`OS/2`/`hhea`, i un registre
 * en memòria de les fonts carregades:
 *   - navegador: `@font-face` dinàmic amb la família CSS `familiaCss(id)`
 *     (components/altaveu/motor/registre/capes/fonts-actius.ts);
 *   - servidor: libass (fontsdir amb el fitxer i el nom intern de la família) i
 *     @napi-rs/canvas (el fitxer registrat amb l'àlies `familiaCss(id)`).
 *
 * `EstilText.fontActiu` = id de l'actiu; `EstilText.font` és la reserva si la
 * font no es pot carregar.
 */

export type FormatFont = "ttf" | "otf" | "woff2";

export interface MetadadesFont {
  format: FormatFont;
  /** nom de la família (nameID 16 o 1) tal com el veuen libass i fontconfig */
  familia: string;
  /** subfamília (nameID 17 o 2): «Bold», «Regular»… */
  subfamilia: string;
  /** pes (OS/2 usWeightClass) */
  pes: number;
  /** (usWinAscent + usWinDescent) / unitsPerEm: corregeix la mida a libass (vegeu FONTS.factorAss) */
  factorAss: number;
}

export interface FontActiuInfo extends MetadadesFont {
  id: string;
  /** servidor: camí absolut del fitxer */
  fitxer?: string | null;
  /** navegador: URL del fitxer */
  url?: string | null;
}

// ─── Validació ────────────────────────────────────────────────────────────────

function u16(b: Uint8Array, o: number): number {
  return (b[o] << 8) | b[o + 1];
}
function u32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) >>> 0) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
}
function tag(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
}

export function formatFont(b: Uint8Array): FormatFont | null {
  if (b.length < 12) return null;
  const t = tag(b, 0);
  if (t === "wOF2") return "woff2";
  if (t === "OTTO") return "otf";
  if (u32(b, 0) === 0x00010000 || t === "true") return "ttf";
  return null;
}

/** Taules d'un sfnt (TTF/OTF): tag → [offset, longitud] */
function taulesSfnt(b: Uint8Array): Map<string, [number, number]> {
  const n = u16(b, 4);
  if (n <= 0 || n > 200 || 12 + n * 16 > b.length) throw new Error("La font no té un directori de taules vàlid");
  const out = new Map<string, [number, number]>();
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const off = u32(b, o + 8);
    const len = u32(b, o + 12);
    if (off + len > b.length) throw new Error("La font està truncada");
    out.set(tag(b, o), [off, len]);
  }
  return out;
}

function llegeixNoms(b: Uint8Array, off: number, len: number): Map<number, string> {
  const millors = new Map<number, { s: string; prioritat: number }>();
  if (len < 6) return new Map();
  const n = u16(b, off + 2);
  const str = off + u16(b, off + 4);
  for (let i = 0; i < n; i++) {
    const r = off + 6 + i * 12;
    if (r + 12 > off + len) break;
    const plataforma = u16(b, r);
    const codificacio = u16(b, r + 2);
    const idioma = u16(b, r + 4);
    const id = u16(b, r + 6);
    const l = u16(b, r + 8);
    const o = str + u16(b, r + 10);
    if (o + l > b.length) continue;
    let s = "";
    if (plataforma === 3 || plataforma === 0) {
      for (let k = 0; k + 1 < l; k += 2) s += String.fromCharCode(u16(b, o + k));
    } else if (plataforma === 1 && codificacio === 0) {
      for (let k = 0; k < l; k++) s += String.fromCharCode(b[o + k]);
    } else continue;
    // Preferència: Windows anglès (0x409) > Unicode > Windows > Mac
    const prioritat = plataforma === 3 && idioma === 0x409 ? 3 : plataforma === 0 ? 2 : plataforma === 3 ? 1 : 0;
    const actual = millors.get(id);
    if (!actual || prioritat > actual.prioritat) millors.set(id, { s, prioritat });
  }
  return new Map(Array.from(millors.entries()).map(([k, v]) => [k, v.s]));
}

/** Metadades d'un sfnt descomprimit (TTF/OTF) */
export function metadadesSfnt(b: Uint8Array, format: FormatFont, comprovaGlifs = true): MetadadesFont {
  const t = taulesSfnt(b);
  const name = t.get("name");
  const head = t.get("head");
  if (!name || !head) throw new Error("A la font li falten taules obligatòries (name, head)");
  if (!t.has("cmap")) throw new Error("La font no té mapa de caràcters (cmap)");
  if (comprovaGlifs && !t.has("glyf") && !t.has("CFF ") && !t.has("CFF2")) throw new Error("La font no té glifs");
  const noms = llegeixNoms(b, name[0], name[1]);
  const familia = (noms.get(16) || noms.get(1) || "").replace(/[\u0000-\u001f]/g, "").trim();
  const subfamilia = (noms.get(17) || noms.get(2) || "Regular").replace(/[\u0000-\u001f]/g, "").trim();
  if (!familia) throw new Error("La font no té nom de família");
  const upm = u16(b, head[0] + 18) || 1000;
  const os2 = t.get("OS/2");
  let pes = 400;
  let factor = 1.2;
  if (os2 && os2[1] >= 78) {
    pes = u16(b, os2[0] + 4) || 400;
    const asc = u16(b, os2[0] + 74);
    const desc = u16(b, os2[0] + 76);
    if (asc + desc > 0) factor = (asc + desc) / upm;
  } else {
    const hhea = t.get("hhea");
    if (hhea) {
      const asc = u16(b, hhea[0] + 4);
      const desc = 65536 - u16(b, hhea[0] + 6);
      if (asc + desc > 0) factor = (asc + (desc % 65536)) / upm;
    }
  }
  return { format, familia: familia.slice(0, 80), subfamilia: subfamilia.slice(0, 60), pes: Math.max(100, Math.min(1000, pes)), factorAss: Math.round(Math.max(0.6, Math.min(3, factor)) * 1000) / 1000 };
}

/**
 * Valida una font (TTF/OTF/WOFF2) i en retorna les metadades. Per al WOFF2 cal
 * el descompressor Brotli (`brotli`, al servidor: zlib.brotliDecompressSync).
 */
export function validaFont(b: Uint8Array, brotli?: (x: Uint8Array) => Uint8Array): MetadadesFont {
  const f = formatFont(b);
  if (!f) throw new Error("No és una font TTF, OTF ni WOFF2");
  if (f !== "woff2") return metadadesSfnt(b, f);
  // WOFF2: capçalera de 48 bytes, directori de taules (tags de 6 bits + UIntBase128) i un bloc Brotli
  const nTaules = u16(b, 12);
  const totalComprimit = u32(b, 20);
  let o = 48;
  const ent: Array<{ tag: string; len: number; transformada: boolean }> = [];
  const base128 = (): number => {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const x = b[o++];
      v = v * 128 + (x & 0x7f);
      if (!(x & 0x80)) return v;
    }
    throw new Error("WOFF2 malmès");
  };
  const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill"];
  for (let i = 0; i < nTaules; i++) {
    const flags = b[o++];
    const idx = flags & 0x3f;
    let t: string;
    if (idx === 63) {
      t = tag(b, o);
      o += 4;
    } else t = KNOWN[idx] ?? "????";
    const versio = (flags >> 6) & 3;
    const origLen = base128();
    const transformada = t === "glyf" || t === "loca" ? versio !== 3 : versio !== 0;
    const len = transformada ? base128() : origLen;
    ent.push({ tag: t, len, transformada });
  }
  if (!brotli) throw new Error("No es pot validar el WOFF2 sense descompressor");
  if (o + totalComprimit > b.length) throw new Error("WOFF2 truncat");
  const dades = brotli(b.subarray(o, o + totalComprimit));
  // Reconstrueix un sfnt mínim amb les taules no transformades que calen per llegir les metadades
  const necessaries = ["name", "head", "OS/2", "hhea", "cmap"];
  let off = 0;
  const trossos: Array<{ tag: string; bytes: Uint8Array }> = [];
  let teGlifs = false;
  for (const e of ent) {
    if (e.tag === "glyf" || e.tag === "CFF " || e.tag === "CFF2") teGlifs = true;
    if (necessaries.includes(e.tag) && !e.transformada) trossos.push({ tag: e.tag, bytes: dades.subarray(off, off + e.len) });
    off += e.len;
  }
  if (off > dades.length) throw new Error("WOFF2 truncat");
  if (!teGlifs) throw new Error("La font no té glifs");
  const n = trossos.length;
  let total = 12 + n * 16;
  for (const t of trossos) total += (t.bytes.length + 3) & ~3;
  const sf = new Uint8Array(total + 4);
  const w16 = (p: number, v: number) => {
    sf[p] = (v >> 8) & 255;
    sf[p + 1] = v & 255;
  };
  const w32 = (p: number, v: number) => {
    w16(p, (v >>> 16) & 0xffff);
    w16(p + 2, v & 0xffff);
  };
  w32(0, 0x00010000);
  w16(4, n);
  let pos = 12 + n * 16;
  trossos.forEach((t, i) => {
    const d = 12 + i * 16;
    for (let k = 0; k < 4; k++) sf[d + k] = t.tag.charCodeAt(k);
    w32(d + 8, pos);
    w32(d + 12, t.bytes.length);
    sf.set(t.bytes, pos);
    pos += (t.bytes.length + 3) & ~3;
  });
  // Els glifs hi són (comprovat al directori del WOFF2)
  return metadadesSfnt(sf, "woff2", false);
}

// ─── Registre en memòria ──────────────────────────────────────────────────────

const REGISTRE = new Map<string, FontActiuInfo>();
const oients = new Set<() => void>();

/** Família CSS (àlies) d'una font pujada: la mateixa al navegador i a @napi-rs/canvas */
export function familiaCss(id: string): string {
  return `AltaveuFont-${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
}

export function registraFontActiu(info: FontActiuInfo): void {
  REGISTRE.set(info.id, info);
  oients.forEach((f) => f());
}

export function fontActiuInfo(id: string | null | undefined): FontActiuInfo | undefined {
  return id ? REGISTRE.get(id) : undefined;
}

export function fontsActiusRegistrades(): FontActiuInfo[] {
  return Array.from(REGISTRE.values());
}

/** Avisa quan es registra una font nova (per repintar) */
export function escoltaFontsActius(f: () => void): () => void {
  oients.add(f);
  return () => oients.delete(f);
}

/** Ids de fonts pujades que fa servir una edició (textos, trams, subtítols, capes) i la marca */
export function fontsActiusDeEdicio(e: unknown, marca?: { fontsActius?: string[] } | null): string[] {
  const out = new Set<string>();
  const visita = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      v.forEach(visita);
      return;
    }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k === "fontActiu" && typeof x === "string" && x) out.add(x);
      else if (x && typeof x === "object") visita(x);
    }
  };
  visita(e);
  for (const id of marca?.fontsActius ?? []) out.add(id);
  return Array.from(out).filter((x) => /^[A-Za-z0-9_-]{1,64}$/.test(x));
}

/**
 * Font pujada utilitzable per libass (subtítols, ASS): només al servidor,
 * amb el fitxer al fontsdir i en un format que FreeType llegeix sense Brotli
 * (TTF/OTF). Si no, null: l'ASS fa servir la font de reserva (`EstilText.font`).
 */
export function fontAssActiu(id: string | null | undefined): { nom: string; pes: number; factorAss: number } | null {
  const f = fontActiuInfo(id);
  if (!f || !f.fitxer || f.format === "woff2") return null;
  // Seguretat (S8): el nom de família ve del fitxer pujat; amb «,», «{», «}» o «\\» trencaria la línia
  // Style o un bloc d'override de l'ASS. En aquest cas es fa servir la font de reserva.
  if (/[,{}\\\r\n]/.test(f.familia) || f.familia.length > 120) return null;
  return { nom: f.familia, pes: f.pes, factorAss: f.factorAss };
}
