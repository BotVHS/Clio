/**
 * Lògica compartida (client + servidor) per a les pujades del mòdul Drive.
 *
 * Aquest mòdul NO importa res de Node (fs, path...) perquè també el fa servir
 * el client (components/drive/DriveUploadZone.tsx). La part que toca disc és a
 * lib/drive-upload-session.ts.
 *
 * Flux de pujada per trossos (resumable):
 *   1. POST   /api/drive/upload/init                     → crea sessió + reserva quota
 *   2. GET    /api/drive/upload/<uploadId>               → trossos ja rebuts (per reprendre)
 *   3. PUT    /api/drive/upload/<uploadId>/chunk?index=N → cos binari (application/octet-stream)
 *   4. POST   /api/drive/upload/<uploadId>/complete      → munta el fitxer i crea el DriveNode
 *   5. DELETE /api/drive/upload/<uploadId>               → avorta i allibera la quota
 */

// ─── Límits ────────────────────────────────────────────────────────────────────

/** Mida màxima d'un fitxer (3 GB). */
export const MAX_FILE_SIZE = 3 * 1024 * 1024 * 1024;

/** Mida de tros per defecte que fa servir el client (8 MB). */
export const DEFAULT_CHUNK_SIZE = 8 * 1024 * 1024;

/** Límits acceptats pel servidor per a la mida de tros. */
export const MIN_CHUNK_SIZE = 1 * 1024 * 1024;
export const MAX_CHUNK_SIZE = 16 * 1024 * 1024;

/** Nombre màxim de trossos d'una sessió (salvaguarda contra metadades absurdes). */
export const MAX_CHUNKS = 10_000;

/**
 * Mida màxima (Content-Length total) acceptada per l'endpoint antic
 * POST /api/drive/upload (multipart). Per sobre cal usar la pujada per trossos.
 */
export const SIMPLE_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/** A partir d'aquesta mida el client fa servir la pujada per trossos. */
export const CHUNKED_UPLOAD_THRESHOLD = 8 * 1024 * 1024;

/** Temps de vida d'una sessió de pujada inactiva abans de netejar-la (24 h). */
export const UPLOAD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/** Longitud màxima del nom de fitxer. */
export const MAX_FILENAME_LENGTH = 255;

// ─── Extensions bloquejades (SEC-017) ─────────────────────────────────────────

/** Extensions executables / perilloses que no s'han d'acceptar mai. */
export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".exe", ".dll", ".bat", ".cmd", ".com", ".msi", ".ps1", ".psm1",
  ".sh", ".bash", ".zsh", ".fish",
  ".php", ".php3", ".php4", ".php5", ".phtml",
  ".asp", ".aspx", ".jsp", ".jspx", ".cfm",
  ".cgi", ".pl", ".py", ".rb",
  ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh",
  ".hta", ".scr", ".pif", ".reg",
  // Paquets / dreceres / complements executables de Windows i Java
  ".jar", ".lnk", ".msc", ".scf", ".msix", ".msixbundle", ".appx", ".appxbundle",
  ".xll", ".cpl", ".gadget", ".application", ".vbscript", ".ws",
  // NOTA: .html/.htm/.svg NO es bloquegen: són documents habituals i es serveixen
  // sempre com a adjunt o en sandbox (vegeu lib/drive-preview*.ts).
]);

/**
 * Retorna l'extensió en minúscules (amb punt) o "" si no en té.
 * Els punts i espais finals s'ignoren: Windows els elimina en desar el fitxer,
 * de manera que "virus.exe." o "virus.exe " acabarien sent "virus.exe".
 */
export function getExtension(filename: string): string {
  const base = (filename.split(/[\\/]/).pop() ?? "").replace(/[.\s]+$/, "");
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) {
    // Sense punt, fitxer ocult sense extensió (".bashrc") o acabat en punt
    return idx === 0 && base.length > 1 ? base.toLowerCase() : "";
  }
  return base.slice(idx).toLowerCase();
}

export function isBlockedExtension(filename: string): boolean {
  return BLOCKED_EXTENSIONS.has(getExtension(filename));
}

// ─── Validacions pures ────────────────────────────────────────────────────────

/**
 * Valida el nom de fitxer (sense separadors de ruta ni caràcters de control).
 * Retorna un missatge d'error o null si és vàlid.
 */
export function validateFileName(nom: unknown): string | null {
  if (typeof nom !== "string") return "Nom de fitxer requerit";
  const trimmed = nom.trim();
  if (!trimmed) return "Nom de fitxer requerit";
  if (trimmed.length > MAX_FILENAME_LENGTH) return "Nom de fitxer massa llarg (màxim 255 caràcters)";
  if (/[\\/]/.test(trimmed)) return "El nom de fitxer no pot contenir separadors de ruta";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return "El nom de fitxer conté caràcters no vàlids";
  if (trimmed === "." || trimmed === "..") return "Nom de fitxer no vàlid";
  // Windows elimina punts/espais finals ("informe.exe." → "informe.exe"): es
  // rebutgen per evitar saltar-se el filtre d'extensions.
  if (/[.\s]$/.test(trimmed)) return "El nom no pot acabar en punt ni en espai";
  return null;
}

/**
 * Validació comuna de noms de node (crear carpeta, reanomenar, duplicar).
 * Per a fitxers, a més, rebutja les extensions bloquejades (SEC-017).
 * Retorna un missatge d'error o null si és vàlid.
 */
export function validateNodeName(nom: unknown, tipus: "FITXER" | "CARPETA"): string | null {
  const err = validateFileName(nom);
  if (err) return err;
  if (tipus === "FITXER" && isBlockedExtension(nom as string)) {
    return `Extensió de fitxer no permesa: ${getExtension(nom as string)}`;
  }
  return null;
}

/** Valida la mida total d'un fitxer. Retorna missatge d'error o null. */
export function validateFileSize(mida: unknown): string | null {
  if (typeof mida !== "number" || !Number.isSafeInteger(mida)) return "Mida de fitxer no vàlida";
  if (mida <= 0) return "No es permeten fitxers buits";
  if (mida > MAX_FILE_SIZE) return "Fitxer massa gran (màxim 3 GB)";
  return null;
}

export function computeTotalChunks(totalSize: number, chunkSize: number): number {
  if (totalSize <= 0 || chunkSize <= 0) return 0;
  return Math.ceil(totalSize / chunkSize);
}

/** Mida exacta esperada del tros `index` (l'últim pot ser més petit). */
export function expectedChunkSize(index: number, totalSize: number, chunkSize: number): number {
  const total = computeTotalChunks(totalSize, chunkSize);
  if (!Number.isInteger(index) || index < 0 || index >= total) return -1;
  if (index < total - 1) return chunkSize;
  return totalSize - chunkSize * (total - 1);
}

export interface InitUploadInput {
  nom: string;
  mida: number;
  mimetype: string | null;
  chunkSize: number;
  parentId: string | null;
  esCompartit: boolean;
}

/**
 * Valida el cos de POST /api/drive/upload/init.
 * Retorna l'entrada normalitzada + el nombre de trossos, o un error.
 */
export function validateInitInput(
  body: unknown
): { ok: true; value: InitUploadInput & { totalChunks: number } } | { ok: false; error: string; status: number } {
  if (!body || typeof body !== "object") return { ok: false, error: "Cos invàlid", status: 400 };
  const b = body as Record<string, unknown>;

  const nameErr = validateFileName(b.nom);
  if (nameErr) return { ok: false, error: nameErr, status: 400 };
  const nom = (b.nom as string).trim();

  if (isBlockedExtension(nom)) {
    return { ok: false, error: `Extensió de fitxer no permesa: ${getExtension(nom)}`, status: 400 };
  }

  const sizeErr = validateFileSize(b.mida);
  if (sizeErr) return { ok: false, error: sizeErr, status: sizeErr.includes("massa gran") ? 413 : 400 };
  const mida = b.mida as number;

  const chunkSize = b.chunkSize === undefined ? DEFAULT_CHUNK_SIZE : b.chunkSize;
  if (
    typeof chunkSize !== "number" ||
    !Number.isSafeInteger(chunkSize) ||
    chunkSize < MIN_CHUNK_SIZE ||
    chunkSize > MAX_CHUNK_SIZE
  ) {
    return { ok: false, error: "Mida de tros no vàlida", status: 400 };
  }

  const totalChunks = computeTotalChunks(mida, chunkSize);
  if (totalChunks > MAX_CHUNKS) return { ok: false, error: "Massa trossos", status: 400 };

  let mimetype: string | null = null;
  if (typeof b.mimetype === "string" && b.mimetype.trim()) {
    const mt = b.mimetype.trim();
    if (mt.length > 255 || !/^[\w.+-]+\/[\w.+-]+(\s*;.*)?$/.test(mt)) {
      return { ok: false, error: "Tipus MIME no vàlid", status: 400 };
    }
    mimetype = mt;
  }

  let parentId: string | null = null;
  if (b.parentId !== undefined && b.parentId !== null && b.parentId !== "") {
    if (typeof b.parentId !== "string" || b.parentId.length > 100) {
      return { ok: false, error: "parentId no vàlid", status: 400 };
    }
    parentId = b.parentId;
  }

  const esCompartit = b.esCompartit === true || b.esCompartit === "true";

  return { ok: true, value: { nom, mida, mimetype, chunkSize, parentId, esCompartit, totalChunks } };
}

/** Valida l'índex de tros rebut per query string. */
export function parseChunkIndex(raw: string | null, totalChunks: number): number | null {
  if (raw === null || !/^\d{1,6}$/.test(raw)) return null;
  const n = parseInt(raw, 10);
  if (n < 0 || n >= totalChunks) return null;
  return n;
}

/** Retorna els índexs que encara falten (ordenats). */
export function missingChunks(received: Iterable<number>, totalChunks: number): number[] {
  const set = new Set(received);
  const out: number[] = [];
  for (let i = 0; i < totalChunks; i++) if (!set.has(i)) out.push(i);
  return out;
}

const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Els uploadId són UUID v4 generats pel servidor; qualsevol altra cosa es rebutja. */
export function isValidUploadId(id: unknown): id is string {
  return typeof id === "string" && UPLOAD_ID_RE.test(id);
}

/** Retard (ms) del reintent `attempt` (0-based) amb backoff exponencial + jitter. */
export function retryDelayMs(attempt: number, baseMs = 1000, maxMs = 15_000): number {
  const exp = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(exp / 2 + Math.random() * (exp / 2));
}

/** Profunditat màxima de subcarpetes en una pujada de carpeta. */
export const MAX_FOLDER_DEPTH = 32;

/**
 * Converteix la ruta relativa d'una pujada de carpeta (p.ex. webkitRelativePath
 * "Projecte/docs/informe.pdf") en la llista de carpetes intermèdies
 * (["Projecte", "docs"]). L'últim segment (el nom del fitxer) s'ignora.
 */
export function parseRelativeDirs(
  relativePath: unknown
): { ok: true; dirs: string[] } | { ok: false; error: string } {
  if (relativePath === undefined || relativePath === null || relativePath === "") {
    return { ok: true, dirs: [] };
  }
  if (typeof relativePath !== "string" || relativePath.length > 4096) {
    return { ok: false, error: "Ruta relativa no vàlida" };
  }
  const segments = relativePath.split(/[\\/]/).map((s) => s.trim()).filter(Boolean);
  const dirs = segments.slice(0, -1);
  if (dirs.length > MAX_FOLDER_DEPTH) return { ok: false, error: "Massa nivells de carpetes" };
  for (const d of dirs) {
    if (validateFileName(d)) return { ok: false, error: `Nom de carpeta no vàlid: ${d.slice(0, 50)}` };
  }
  return { ok: true, dirs };
}

/**
 * Per sobre d'aquesta mida no es llança automàticament el processament IA en
 * pujar (drive-ia llegeix el fitxer sencer en memòria; un vídeo de 3 GB
 * tombaria el procés).
 */
export const IA_AUTO_PROCESS_MAX_BYTES = 100 * 1024 * 1024;
