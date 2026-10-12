/**
 * Límits de complexitat dels convertidors (protecció contra documents maliciosos:
 * colspan/gridSpan enormes, files/cel·les repetides i niades, taules molt profundes…).
 */

export const MAX_SPAN = 64;          // colspan / rowspan / gridSpan / number-columns-spanned
export const MAX_COLS = 1000;        // columnes d'una taula
export const MAX_REPEAT = 200;       // number-rows-repeated / number-columns-repeated
export const MAX_TABLE_DEPTH = 8;    // taules dins de taules
export const MAX_CELLS = 100_000;    // cel·les generades en total
export const MAX_HTML_CHARS = 150_000_000; // mida de l'HTML generat (sense comptar res més)
export const MAX_IMAGE_PX = 5000;    // amplada/alçada d'una imatge

export class DocumentTooComplexError extends Error {
  constructor(message = "El document és massa complex per obrir-lo al navegador") {
    super(message);
    this.name = "DocumentTooComplexError";
  }
}

export class Budget {
  cells = 0;
  chars = 0;
  addCells(n = 1) {
    this.cells += n;
    if (this.cells > MAX_CELLS) throw new DocumentTooComplexError("El document té massa cel·les de taula");
  }
  addChars(n: number) {
    this.chars += n;
    if (this.chars > MAX_HTML_CHARS) throw new DocumentTooComplexError("El document és massa gran");
  }
}

export const clampInt = (v: unknown, min: number, max: number, def = min): number => {
  const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.floor(n)));
};
