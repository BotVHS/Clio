/**
 * Descodificació Windows-1252 independent del runtime.
 *
 * Per l'estàndard WHATWG, les etiquetes "windows-1252", "iso-8859-1", "latin1",
 * "ascii"... són totes Windows-1252: els bytes 0x80–0x9F són €, ‚, ƒ, „, …
 * Algunes versions de Node 22 (camí ràpid de simdutf) les descodifiquen com a
 * ISO-8859-1 pur i retornen caràcters de control C1 (p. ex. 0x80 → U+0080 en
 * lloc de €). Aquí ho fem a mà perquè el resultat no depengui de la versió.
 */

/** Punts de codi Unicode dels bytes 0x80–0x9F a Windows-1252 (els no definits es mapen a ells mateixos). */
const CP1252_ALT: readonly number[] = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008d, 0x017d, 0x008f,
  0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

/** Etiquetes WHATWG que corresponen a l'encoding Windows-1252. */
const ETIQUETES_1252 = new Set([
  "ansi_x3.4-1968", "ascii", "cp1252", "cp819", "csisolatin1", "ibm819", "iso-8859-1", "iso-ir-100",
  "iso8859-1", "iso88591", "iso_8859-1", "iso_8859-1:1987", "l1", "latin1", "us-ascii", "windows-1252", "x-cp1252",
]);

export function esEtiquetaWindows1252(etiqueta: string): boolean {
  return ETIQUETES_1252.has(etiqueta.trim().toLowerCase());
}

/** Descodifica bytes Windows-1252 a text. */
export function decodeWindows1252(bytes: Uint8Array): string {
  let out = "";
  const TROS = 8192;
  for (let i = 0; i < bytes.length; i += TROS) {
    const fi = Math.min(bytes.length, i + TROS);
    const cps = new Array<number>(fi - i);
    for (let j = i; j < fi; j++) {
      const b = bytes[j];
      cps[j - i] = b >= 0x80 && b <= 0x9f ? CP1252_ALT[b - 0x80] : b;
    }
    out += String.fromCharCode(...cps);
  }
  return out;
}

/**
 * Com `new TextDecoder(etiqueta).decode(bytes)`, però amb Windows-1252 correcte.
 * Llança RangeError (igual que TextDecoder) si l'etiqueta no és vàlida.
 */
export function decodeAmbEtiqueta(bytes: Uint8Array, etiqueta: string): string {
  if (esEtiquetaWindows1252(etiqueta)) return decodeWindows1252(bytes);
  return new TextDecoder(etiqueta).decode(bytes);
}
