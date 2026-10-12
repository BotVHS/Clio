/**
 * Detecció de tipus de fitxer per al mòdul Drive (compartit client + servidor).
 *
 * Sense dependències de Node: es pot importar des de components "use client".
 * La idea és que la decisió "com es previsualitza aquest fitxer" es faci en un
 * únic lloc, tant a l'API de preview com al visor, perquè no divergeixin.
 */

export type PreviewCategory =
  | "image"
  | "pdf"
  | "video"
  | "audio"
  | "docx"      // DOCX / ODT → HTML (mammoth / parser ODT)
  | "legacy-doc" // .doc binari (mammoth no el suporta) → només descàrrega
  | "xlsx"      // XLSX / XLS / ODS → taula
  | "pptx"      // PPTX → text per diapositiva
  | "csv"
  | "markdown"
  | "code"
  | "text"
  | "zip"
  | "unknown";

const EXT_MIME: Record<string, string> = {
  // Imatges
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", tif: "image/tiff", tiff: "image/tiff",
  // Documents
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf",
  // Vídeo
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg",
  mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo",
  "3gp": "video/3gpp", wmv: "video/x-ms-wmv", flv: "video/x-flv",
  // Àudio
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg",
  flac: "audio/flac", aac: "audio/aac", m4a: "audio/mp4", wma: "audio/x-ms-wma", weba: "audio/webm",
  // Text
  txt: "text/plain", log: "text/plain", md: "text/markdown", markdown: "text/markdown",
  csv: "text/csv", tsv: "text/tab-separated-values",
  json: "application/json", xml: "application/xml", yml: "text/yaml", yaml: "text/yaml",
  html: "text/html", htm: "text/html", css: "text/css",
  js: "text/javascript", mjs: "text/javascript", cjs: "text/javascript", jsx: "text/javascript",
  ts: "text/typescript", tsx: "text/typescript",
  // Arxius
  zip: "application/zip", rar: "application/vnd.rar", "7z": "application/x-7z-compressed",
  tar: "application/x-tar", gz: "application/gzip",
};

/** Extensions de codi font / configuració que es mostren com a codi */
const CODE_EXTS = new Set([
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java", "kt", "kts", "c", "h",
  "cpp", "hpp", "cc", "cs", "php", "swift", "scala", "sh", "bash", "zsh", "ps1", "bat", "sql",
  "json", "jsonc", "xml", "html", "htm", "css", "scss", "sass", "less", "yml", "yaml", "toml",
  "ini", "conf", "cfg", "env", "dockerfile", "makefile", "gradle", "vue", "svelte", "graphql", "gql",
  "lua", "pl", "r", "dart", "prisma", "tf",
]);

const TEXT_EXTS = new Set(["txt", "log", "text", "rtf", "srt", "vtt", "nfo", "properties", "gitignore", "editorconfig"]);

export function getExtension(filename: string | null | undefined): string {
  if (!filename) return "";
  const base = filename.split(/[\\/]/).pop() ?? "";
  const idx = base.lastIndexOf(".");
  if (idx <= 0 && !/^(dockerfile|makefile)$/i.test(base)) return "";
  if (idx <= 0) return base.toLowerCase();
  return base.slice(idx + 1).toLowerCase();
}

/**
 * Mimetype efectiu. Si l'extensió és coneguda, mana l'extensió (igual que
 * `trustedMimeType` al servidor): el desat ve del navegador i sovint és
 * enganyós (Firefox puja .ts com a video/mp2t; Windows desa .csv com a
 * application/vnd.ms-excel). Si no, el desat a BD, excepte si és genèric
 * (application/octet-stream).
 */
export function resolveMimeType(mime: string | null | undefined, filename?: string | null): string {
  const fromExt = EXT_MIME[getExtension(filename)];
  if (fromExt) return fromExt;
  const m = (mime ?? "").toLowerCase().split(";")[0].trim();
  return m || "application/octet-stream";
}

export function getPreviewCategory(mime: string | null | undefined, filename?: string | null): PreviewCategory {
  const m = resolveMimeType(mime, filename);
  const ext = getExtension(filename);

  if (m === "image/svg+xml") return "image";
  if (m.startsWith("image/")) {
    // Formats que els navegadors no pinten (el servidor els pot convertir a miniatura)
    return "image";
  }
  if (m === "application/pdf") return "pdf";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";

  if (m.includes("wordprocessingml") || m === "application/vnd.oasis.opendocument.text" ||
      m === "application/x-vnd.oasis.opendocument.text" || ext === "docx" || ext === "odt") return "docx";
  if (m === "application/msword" || ext === "doc") return "legacy-doc";
  if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel" ||
      m === "application/vnd.oasis.opendocument.spreadsheet" || ext === "xlsx" || ext === "xls" || ext === "ods") return "xlsx";
  if (m.includes("presentationml") || ext === "pptx" ||
      m === "application/vnd.oasis.opendocument.presentation" || ext === "odp") return "pptx";

  if (m === "application/zip" || m === "application/x-zip-compressed" || ext === "zip") return "zip";

  if (ext === "csv" || ext === "tsv" || m === "text/csv" || m === "text/tab-separated-values") return "csv";
  if (ext === "md" || ext === "markdown" || m === "text/markdown" || m === "text/x-markdown") return "markdown";
  if (CODE_EXTS.has(ext)) return "code";
  if (TEXT_EXTS.has(ext)) return "text";
  if (
    m.startsWith("text/") || m.includes("json") || m.includes("xml") ||
    m.includes("javascript") || m.includes("typescript") || m.includes("yaml") || m.includes("x-sh")
  ) return m === "text/plain" ? "text" : "code";

  return "unknown";
}

/** Categories que el servidor retorna com a JSON (no com a bytes crus) */
export function isJsonPreviewCategory(cat: PreviewCategory): boolean {
  return ["docx", "xlsx", "pptx", "csv", "markdown", "code", "text", "zip", "unknown", "legacy-doc"].includes(cat);
}

/** Categories que el navegador pot mostrar directament a partir de la URL inline */
export function isInlineMediaCategory(cat: PreviewCategory): boolean {
  return cat === "image" || cat === "pdf" || cat === "video" || cat === "audio";
}

/** Formats d'imatge que el navegador (en general) sap pintar sense conversió */
export function isBrowserRenderableImage(mime: string): boolean {
  return /^image\/(jpeg|png|gif|webp|svg\+xml|bmp|x-icon|vnd\.microsoft\.icon|avif)$/.test(mime);
}

/** Tipus que poden generar miniatura al servidor (sharp / pdf-to-img) */
export function canGenerateThumbnail(mime: string | null | undefined, filename?: string | null): boolean {
  const m = resolveMimeType(mime, filename);
  if (m === "application/pdf") return true;
  return m.startsWith("image/") && m !== "image/svg+xml" && m !== "image/x-icon";
}

export function formatBytes(bytes: number | string | bigint | null | undefined): string {
  if (bytes === null || bytes === undefined || bytes === "") return "";
  const n = typeof bytes === "number" ? bytes : Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

/** Etiqueta curta i llegible del tipus (p.ex. "PDF", "DOCX", "JPEG") */
export function shortTypeLabel(mime: string | null | undefined, filename?: string | null): string {
  const ext = getExtension(filename);
  if (ext && ext.length <= 5) return ext.toUpperCase();
  const m = resolveMimeType(mime, filename);
  const sub = m.split("/")[1] ?? m;
  return sub.replace(/^vnd\..*\./, "").replace(/^x-/, "").toUpperCase().slice(0, 10);
}

/** Editors in-browser del Drive */
export type EditorKind = "xlsx" | "docx" | "pptx" | "csv" | "text";

/**
 * Tipus d'editor in-browser per a un fitxer, o null si no és editable.
 * - docx: DOCX i ODT (cada un es desa en el seu format, lib/office/docx)
 * - xlsx: XLSX, XLS i ODS (lib/office/sheet)
 * - pptx: PPTX i ODP (l'ODP es desa com a còpia .pptx: no hi ha escriptor ODP)
 * El .doc / .ppt binaris antics no són editables.
 */
export function getEditorKind(mime: string | null | undefined, filename?: string | null): EditorKind | null {
  const m = resolveMimeType(mime, filename);
  const cat = getPreviewCategory(m, filename);
  if (cat === "xlsx") return "xlsx";
  if (cat === "docx") return "docx";
  if (cat === "pptx") return "pptx";
  if (cat === "csv") return "csv";
  if (cat === "text" || cat === "code" || cat === "markdown") return "text";
  return null;
}

/** Format concret d'un fitxer ofimàtic (per triar lector/escriptor), o null. */
export type OfficeFormat = "docx" | "odt" | "xlsx" | "xls" | "ods" | "pptx" | "odp";

export function getOfficeFormat(mime: string | null | undefined, filename?: string | null): OfficeFormat | null {
  const m = resolveMimeType(mime, filename);
  const ext = getExtension(filename);
  const cat = getPreviewCategory(m, filename);
  if (cat === "docx") return ext === "odt" || m.includes("opendocument") ? "odt" : "docx";
  if (cat === "xlsx") {
    if (ext === "ods" || m.includes("opendocument")) return "ods";
    if (ext === "xls" || m === "application/vnd.ms-excel") return "xls";
    return "xlsx";
  }
  if (cat === "pptx") return ext === "odp" || m.includes("opendocument") ? "odp" : "pptx";
  return null;
}

export const OFFICE_MIME: Record<OfficeFormat, string> = {
  docx: EXT_MIME.docx, odt: EXT_MIME.odt, xlsx: EXT_MIME.xlsx, xls: EXT_MIME.xls,
  ods: EXT_MIME.ods, pptx: EXT_MIME.pptx, odp: EXT_MIME.odp,
};

/** Mimetype segons l'extensió (o null si l'extensió és desconeguda) */
export function mimeFromExtension(filename: string | null | undefined): string | null {
  return EXT_MIME[getExtension(filename)] ?? null;
}

/**
 * Mimetype en què es pot confiar per servir bytes al navegador: el mimetype desat
 * ve del client (upload) i pot ser fals (p.ex. "image/png" per a un .html), així
 * que si l'extensió és coneguda i no hi coincideix, mana l'extensió.
 */
export function trustedMimeType(mime: string | null | undefined, filename?: string | null): string {
  const fromExt = mimeFromExtension(filename);
  const stored = (mime ?? "").toLowerCase().split(";")[0].trim();
  if (fromExt && fromExt !== stored) return fromExt;
  return stored || fromExt || "application/octet-stream";
}
