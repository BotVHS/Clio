/**
 * Client de pujades del Drive (navegador), sense dependències de React.
 *
 *  - uploadFileChunked(file, opts): puja un fitxer per trossos (resumable) amb
 *    reintents amb backoff, trossos en paral·lel, progrés i cancel·lació.
 *  - UploadQueue: cua de fitxers amb concurrència limitada (3 per defecte),
 *    progrés per fitxer, cancel·lar, reintentar i treure de la llista.
 *
 * Protocol: vegeu lib/drive-upload.ts. Totes les peticions són same-origin
 * (fetch/XHR relatius), per tant passen el check CSRF del middleware (Origin).
 */

import {
  DEFAULT_CHUNK_SIZE,
  MAX_FILE_SIZE,
  getExtension,
  isBlockedExtension,
  retryDelayMs,
} from "./drive-upload";

// ─── Tipus ────────────────────────────────────────────────────────────────────

export interface UploadedNode {
  id: string;
  nom: string;
  mida: string;
}

export class UploadError extends Error {
  constructor(
    message: string,
    public readonly status = 0,
    public readonly code?: string,
    public readonly retryable = false,
    public readonly body?: Record<string, unknown>
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export class UploadAbortedError extends Error {
  constructor() {
    super("Pujada cancel·lada");
    this.name = "AbortError";
  }
}

export interface UploadFileOptions {
  parentId: string | null;
  esCompartit: boolean;
  /** Ruta relativa (p.ex. file.webkitRelativePath) per recrear carpetes */
  relativePath?: string | null;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
  /** Rep l'uploadId un cop creada la sessió (per poder reprendre-la) */
  onSession?: (uploadId: string) => void;
  /** Reprendre una sessió existent en lloc de crear-ne una de nova */
  resumeUploadId?: string | null;
  chunkSize?: number;
  /** Trossos en paral·lel per fitxer (per defecte 3) */
  chunkConcurrency?: number;
  /** Reintents per petició (per defecte 5) */
  maxRetries?: number;
  /**
   * Base de l'API de pujada (per defecte /api/drive/upload). Les sol·licituds de
   * fitxers fan servir /api/share/<token>/upload, amb el mateix protocol.
   */
  baseUrl?: string;
  /** Camps extra del cos de `init` (p.ex. uploaderNom/uploaderEmail) */
  initExtra?: Record<string, unknown>;
}

const DEFAULT_BASE = "/api/drive/upload";
const CHUNK_TIMEOUT_MS = 10 * 60 * 1000;

// ─── Helpers de xarxa ─────────────────────────────────────────────────────────

function isRetryableStatus(status: number): boolean {
  // 0 = error de xarxa / timeout; 408 timeout; 429 rate limit; 5xx servidor/proxy
  // (507 = disc ple: no té sentit reintentar)
  return status === 0 || status === 408 || status === 429 || (status >= 500 && status !== 507 && status !== 501);
}

function friendlyStatusMessage(status: number): string {
  if (status === 0) return "Error de xarxa";
  if (status === 401) return "Sessió caducada: torna a iniciar sessió";
  if (status === 403) return "Sense permisos";
  if (status === 413) return "Fitxer o tros massa gran per al servidor";
  if (status === 507) return "No queda espai al disc del servidor";
  if (status === 502 || status === 503 || status === 504 || status === 524) return "El servidor no respon";
  return `Error del servidor (${status})`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadAbortedError());
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new UploadAbortedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

interface RawResponse {
  status: number;
  body: Record<string, unknown> | null;
}

function parseBody(text: string): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Petició amb XHR (per tenir progrés de pujada). Mai rebutja per status HTTP. */
function xhrRequest(
  method: string,
  url: string,
  body: Blob | string | null,
  opts: { signal?: AbortSignal; onUploadProgress?: (loaded: number) => void; contentType?: string; timeoutMs?: number }
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new UploadAbortedError());
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => opts.signal?.removeEventListener("abort", onAbort);

    xhr.open(method, url);
    if (opts.contentType) xhr.setRequestHeader("Content-Type", opts.contentType);
    if (opts.timeoutMs) xhr.timeout = opts.timeoutMs;
    if (opts.onUploadProgress) {
      const cb = opts.onUploadProgress;
      xhr.upload.addEventListener("progress", (e) => cb(e.loaded));
    }
    xhr.addEventListener("load", () => {
      cleanup();
      resolve({ status: xhr.status, body: parseBody(xhr.responseText) });
    });
    xhr.addEventListener("error", () => { cleanup(); resolve({ status: 0, body: null }); });
    xhr.addEventListener("timeout", () => { cleanup(); resolve({ status: 0, body: null }); });
    xhr.addEventListener("abort", () => { cleanup(); reject(new UploadAbortedError()); });
    xhr.send(body);
  });
}

function toError(res: RawResponse): UploadError {
  const msg = typeof res.body?.error === "string" ? res.body.error : friendlyStatusMessage(res.status);
  const code = typeof res.body?.code === "string" ? res.body.code : undefined;
  return new UploadError(msg, res.status, code, isRetryableStatus(res.status), res.body ?? undefined);
}

/** Executa una petició amb reintents i backoff exponencial per errors transitoris. */
async function withRetries(
  fn: () => Promise<RawResponse>,
  opts: { signal?: AbortSignal; maxRetries: number; okStatuses?: number[] }
): Promise<RawResponse> {
  for (let attempt = 0; ; attempt++) {
    const res = await fn();
    const ok = opts.okStatuses ? opts.okStatuses.includes(res.status) : res.status >= 200 && res.status < 300;
    if (ok) return res;
    const err = toError(res);
    if (!err.retryable || attempt >= opts.maxRetries) throw err;
    await sleep(retryDelayMs(attempt), opts.signal);
  }
}

/** Avorta una sessió al servidor (allibera la quota). No llança mai. */
export async function abortUploadSession(uploadId: string, baseUrl: string = DEFAULT_BASE): Promise<void> {
  try {
    await fetch(`${baseUrl}/${encodeURIComponent(uploadId)}`, { method: "DELETE", keepalive: true });
  } catch {
    // ignorar: la neteja periòdica del servidor l'acabarà esborrant
  }
}

// ─── Pujada d'un fitxer per trossos ───────────────────────────────────────────

/** Validació ràpida al client (el servidor torna a validar-ho tot). */
export function validateFileForUpload(file: File): string | null {
  if (file.size === 0) return "No es permeten fitxers buits";
  if (file.size > MAX_FILE_SIZE) return "Fitxer massa gran (màxim 3 GB)";
  if (isBlockedExtension(file.name)) return `Extensió de fitxer no permesa: ${getExtension(file.name)}`;
  return null;
}

/**
 * Puja un fitxer per trossos. Resol amb el node creat; rebutja amb
 * UploadError (amb missatge per mostrar a l'usuari) o UploadAbortedError.
 *
 * Si es cancel·la (signal) s'esborra la sessió al servidor. Si falla
 * definitivament, la sessió es conserva perquè es pugui reprendre amb
 * `resumeUploadId` (o esborrar-la amb abortUploadSession).
 */
export async function uploadFileChunked(file: File, opts: UploadFileOptions): Promise<UploadedNode> {
  const maxRetries = opts.maxRetries ?? 5;
  const concurrency = Math.max(1, Math.min(opts.chunkConcurrency ?? 3, 6));
  const signal = opts.signal;
  const BASE = opts.baseUrl ?? DEFAULT_BASE;

  const invalid = validateFileForUpload(file);
  if (invalid) throw new UploadError(invalid, 400, "VALIDATION_ERROR");
  if (signal?.aborted) throw new UploadAbortedError();

  // 1. Crear o reprendre la sessió
  let uploadId = "";
  let chunkSize = 0;
  let totalChunks = 0;
  let received = new Set<number>();

  let resumed = false;
  if (opts.resumeUploadId) {
    try {
      const st = await withRetries(
        () => xhrRequest("GET", `${BASE}/${encodeURIComponent(opts.resumeUploadId!)}`, null, { signal }),
        { signal, maxRetries }
      );
      const b = st.body ?? {};
      if (b.completed && typeof b.completed === "object") {
        const c = b.completed as { nodeId: string; nom: string; mida: string };
        opts.onProgress?.(file.size, file.size);
        return { id: c.nodeId, nom: c.nom, mida: c.mida };
      }
      if (b.mida === file.size) {
        uploadId = opts.resumeUploadId;
        chunkSize = Number(b.chunkSize);
        totalChunks = Number(b.totalChunks);
        received = new Set(Array.isArray(b.received) ? (b.received as number[]) : []);
        resumed = true;
      }
    } catch (err) {
      if (err instanceof UploadAbortedError) throw err;
      // Sessió caducada o inexistent: se'n crea una de nova
    }
  }

  if (!resumed) {
    const init = await withRetries(
      () =>
        xhrRequest(
          "POST",
          `${BASE}/init`,
          JSON.stringify({
            ...opts.initExtra,
            nom: file.name,
            mida: file.size,
            mimetype: file.type || null,
            chunkSize: opts.chunkSize ?? DEFAULT_CHUNK_SIZE,
            parentId: opts.parentId,
            esCompartit: opts.esCompartit,
            relativePath: opts.relativePath || null,
          }),
          { signal, contentType: "application/json" }
        ),
      { signal, maxRetries }
    );
    const b = init.body ?? {};
    uploadId = typeof b.uploadId === "string" ? b.uploadId : "";
    chunkSize = Number(b.chunkSize);
    totalChunks = Number(b.totalChunks);
  }
  if (!uploadId || !(chunkSize > 0) || !(totalChunks > 0)) {
    throw new UploadError("Resposta del servidor no vàlida en iniciar la pujada");
  }
  opts.onSession?.(uploadId);

  // Un cop confirmats tots els trossos, la fase de /complete és NO cancel·lable:
  // si s'enviés el DELETE aquí, rebria 409 (el complete té el lock) i el node
  // quedaria creat igualment, però el client el marcaria com a cancel·lat.
  let completing = false;
  const onAbortCleanup = () => { if (!completing) void abortUploadSession(uploadId, BASE); };
  signal?.addEventListener("abort", onAbortCleanup, { once: true });

  try {
    // 2. Pujar els trossos que falten
    const sizeOf = (i: number) => Math.min(chunkSize, file.size - i * chunkSize);
    let confirmedBytes = 0;
    received.forEach((i) => { confirmedBytes += sizeOf(i); });
    const inFlight = new Map<number, number>();
    const report = () => {
      let loaded = confirmedBytes;
      inFlight.forEach((v) => { loaded += v; });
      opts.onProgress?.(Math.min(loaded, file.size), file.size);
    };
    report();

    const uploadChunks = async (indices: number[]) => {
      const queue = indices.slice();
      // Controlador intern: si un tros falla definitivament, s'aturen els altres
      const inner = new AbortController();
      const onOuterAbort = () => inner.abort();
      signal?.addEventListener("abort", onOuterAbort, { once: true });
      let firstError: unknown = null;

      const worker = async () => {
        while (queue.length && !firstError) {
          const index = queue.shift()!;
          const blob = file.slice(index * chunkSize, index * chunkSize + sizeOf(index));
          try {
            await withRetries(
              () => {
                inFlight.set(index, 0);
                return xhrRequest(
                  "PUT",
                  `${BASE}/${encodeURIComponent(uploadId)}/chunk?index=${index}`,
                  blob,
                  {
                    signal: inner.signal,
                    contentType: "application/octet-stream",
                    timeoutMs: CHUNK_TIMEOUT_MS,
                    onUploadProgress: (l) => { inFlight.set(index, Math.min(l, blob.size)); report(); },
                  }
                );
              },
              { signal: inner.signal, maxRetries }
            );
            inFlight.delete(index);
            confirmedBytes += blob.size;
            received.add(index);
            report();
          } catch (err) {
            inFlight.delete(index);
            if (!firstError) firstError = err;
            inner.abort();
          }
        }
      };

      try {
        await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
      } finally {
        signal?.removeEventListener("abort", onOuterAbort);
      }
      if (signal?.aborted) throw new UploadAbortedError();
      if (firstError) {
        if (firstError instanceof UploadError && firstError.status === 404) {
          throw new UploadError("La sessió de pujada ha caducat; torna-ho a provar", 404, "NOT_FOUND");
        }
        throw firstError;
      }
    };

    const pending: number[] = [];
    for (let i = 0; i < totalChunks; i++) if (!received.has(i)) pending.push(i);
    await uploadChunks(pending);

    // 3. Completar (idempotent al servidor). Si la resposta es perd o el
    //    servidor està ocupat, es consulta l'estat abans de tornar-ho a provar.
    //    Aquesta fase ignora el `signal`: el fitxer ja és al servidor sencer.
    if (signal?.aborted) throw new UploadAbortedError();
    completing = true;
    let missingRounds = 0;
    for (let attempt = 0; ; attempt++) {
      const res = await xhrRequest("POST", `${BASE}/${encodeURIComponent(uploadId)}/complete`, null, {});
      if (res.status >= 200 && res.status < 300) {
        const up = (res.body?.uploaded as UploadedNode[] | undefined)?.[0];
        if (!up) throw new UploadError("Resposta del servidor no vàlida", res.status);
        signal?.removeEventListener("abort", onAbortCleanup);
        opts.onProgress?.(file.size, file.size);
        return up;
      }

      const err = toError(res);
      if (res.status === 409 && err.code === "MISSING_CHUNKS" && missingRounds < 2) {
        missingRounds++;
        // Tornem a pujar trossos: la pujada torna a ser cancel·lable
        completing = false;
        if (signal?.aborted) {
          void abortUploadSession(uploadId, BASE);
          throw new UploadAbortedError();
        }
        const missing = Array.isArray(res.body?.missing) ? (res.body!.missing as number[]) : [];
        missing.forEach((i) => {
          if (received.delete(i)) confirmedBytes -= sizeOf(i);
        });
        await uploadChunks(missing);
        completing = true;
        continue;
      }
      const busy = res.status === 409 && err.code === "UPLOAD_BUSY";
      if (!(busy || err.retryable) || attempt >= maxRetries + 5) throw err;

      await sleep(retryDelayMs(Math.min(attempt, 4)));
      // Potser una petició anterior ja l'ha completat
      const st = await xhrRequest("GET", `${BASE}/${encodeURIComponent(uploadId)}`, null, {});
      const completed = st.body?.completed as { nodeId: string; nom: string; mida: string } | null | undefined;
      if (st.status === 200 && completed) {
        signal?.removeEventListener("abort", onAbortCleanup);
        opts.onProgress?.(file.size, file.size);
        return { id: completed.nodeId, nom: completed.nom, mida: completed.mida };
      }
    }
  } catch (err) {
    signal?.removeEventListener("abort", onAbortCleanup);
    if (err instanceof UploadAbortedError || (signal?.aborted && !completing)) {
      // abortUploadSession ja s'ha cridat des del listener d'abort
      throw new UploadAbortedError();
    }
    throw err;
  }
}

// ─── Cua de pujades ───────────────────────────────────────────────────────────

export type UploadItemStatus = "pending" | "uploading" | "done" | "error" | "cancelled";

export interface UploadItem {
  id: string;
  file: File;
  name: string;
  size: number;
  relativePath: string | null;
  parentId: string | null;
  esCompartit: boolean;
  /** 0–100 */
  progress: number;
  loaded: number;
  status: UploadItemStatus;
  error?: string;
  /**
   * Status HTTP de l'últim error (0 = error de xarxa / timeout). undefined si no
   * n'hi ha o si l'error no ve del servidor (p. ex. validació local). Permet a la
   * UI distingir 403/404/507… sense haver de comparar el text del missatge.
   */
  errorStatus?: number;
  /** Codi d'error de l'API (`code` del cos JSON), si n'hi ha */
  errorCode?: string;
  node?: UploadedNode;
  uploadId?: string;
}

export interface UploadQueueOptions {
  /** Fitxers en paral·lel (per defecte 3) */
  concurrency?: number;
  /** Rep una còpia nova de la llista cada cop que canvia (apta per a setState) */
  onChange: (items: UploadItem[]) => void;
  /** Cada cop que un fitxer es completa */
  onFileUploaded?: (node: UploadedNode, item: UploadItem) => void;
  /** Quan la cua queda buida (no queda res pendent ni pujant) */
  onIdle?: (summary: { done: number; failed: number; cancelled: number }) => void;
  chunkConcurrency?: number;
  maxRetries?: number;
  /** Base de l'API de pujada (vegeu UploadFileOptions.baseUrl) */
  baseUrl?: string;
  /** Camps extra del cos de `init`, llegits en començar cada fitxer */
  getInitExtra?: () => Record<string, unknown>;
}

let itemSeq = 0;

export class UploadQueue {
  private items: UploadItem[] = [];
  private controllers = new Map<string, AbortController>();
  private active = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: UploadQueueOptions) {}

  getItems(): UploadItem[] {
    return this.items.map((i) => ({ ...i }));
  }

  get isBusy(): boolean {
    return this.items.some((i) => i.status === "pending" || i.status === "uploading");
  }

  /**
   * Afegeix fitxers a la cua. Si el fitxer ve d'un <input webkitdirectory>,
   * es fa servir file.webkitRelativePath per recrear l'estructura de carpetes.
   */
  add(
    files: FileList | File[],
    target: { parentId: string | null; esCompartit: boolean; relativePaths?: (string | null)[] }
  ): UploadItem[] {
    const arr = Array.from(files);
    const added: UploadItem[] = arr.map((file, idx) => {
      const rel = target.relativePaths?.[idx] ?? (file.webkitRelativePath || null);
      const invalid = validateFileForUpload(file);
      return {
        id: `up-${Date.now().toString(36)}-${++itemSeq}`,
        file,
        name: file.name,
        size: file.size,
        relativePath: rel,
        parentId: target.parentId,
        esCompartit: target.esCompartit,
        progress: 0,
        loaded: 0,
        status: invalid ? "error" : "pending",
        error: invalid ?? undefined,
      };
    });
    this.items = [...this.items, ...added];
    this.emit(true);
    this.pump();
    return added;
  }

  /** Cancel·la un fitxer (pendent o pujant). */
  cancel(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    if (item.status === "pending") {
      this.update(id, { status: "cancelled" });
    } else if (item.status === "uploading") {
      this.controllers.get(id)?.abort();
    } else if (item.status === "error" && item.uploadId) {
      void abortUploadSession(item.uploadId, this.opts.baseUrl);
      this.update(id, { status: "cancelled", uploadId: undefined });
    }
    this.maybeIdle();
  }

  cancelAll(): void {
    for (const i of this.items) {
      if (i.status === "pending" || i.status === "uploading") this.cancel(i.id);
    }
  }

  /** Torna a posar a la cua un fitxer que ha fallat (reprenent la sessió si existeix). */
  retry(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (!item || (item.status !== "error" && item.status !== "cancelled")) return;
    if (validateFileForUpload(item.file)) return;
    this.update(id, { status: "pending", error: undefined, errorStatus: undefined, errorCode: undefined });
    this.pump();
  }

  retryFailed(): void {
    for (const i of this.items) if (i.status === "error") this.retry(i.id);
  }

  /** Treu de la llista els fitxers acabats (fets, fallits o cancel·lats). */
  clearFinished(): void {
    for (const i of this.items) {
      // Alliberar la quota reservada de les sessions fallides que no es reprendran
      if (i.status === "error" && i.uploadId) void abortUploadSession(i.uploadId, this.opts.baseUrl);
    }
    this.items = this.items.filter((i) => i.status === "pending" || i.status === "uploading");
    this.emit(true);
  }

  /** Cancel·la-ho tot i allibera recursos (p.ex. en desmuntar el component). */
  dispose(): void {
    this.cancelAll();
    if (this.emitTimer) clearTimeout(this.emitTimer);
  }

  // ── intern ──

  private update(id: string, patch: Partial<UploadItem>, immediate = true): void {
    this.items = this.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
    this.emit(immediate);
  }

  private emit(immediate: boolean): void {
    if (immediate) {
      if (this.emitTimer) { clearTimeout(this.emitTimer); this.emitTimer = null; }
      this.opts.onChange(this.getItems());
      return;
    }
    // Progrés: agrupar notificacions (com a molt ~10/s)
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.opts.onChange(this.getItems());
    }, 100);
  }

  private pump(): void {
    const limit = Math.max(1, this.opts.concurrency ?? 3);
    while (this.active < limit) {
      const next = this.items.find((i) => i.status === "pending");
      if (!next) break;
      this.start(next);
    }
    this.maybeIdle();
  }

  private maybeIdle(): void {
    if (this.active > 0 || this.items.some((i) => i.status === "pending")) return;
    const count = (s: UploadItemStatus) => this.items.filter((i) => i.status === s).length;
    if (!this.items.length) return;
    this.opts.onIdle?.({ done: count("done"), failed: count("error"), cancelled: count("cancelled") });
  }

  private start(item: UploadItem): void {
    this.active++;
    const ctrl = new AbortController();
    this.controllers.set(item.id, ctrl);
    this.update(item.id, { status: "uploading", error: undefined, errorStatus: undefined, errorCode: undefined });

    uploadFileChunked(item.file, {
      parentId: item.parentId,
      esCompartit: item.esCompartit,
      relativePath: item.relativePath,
      signal: ctrl.signal,
      resumeUploadId: item.uploadId ?? null,
      chunkConcurrency: this.opts.chunkConcurrency,
      maxRetries: this.opts.maxRetries,
      baseUrl: this.opts.baseUrl,
      initExtra: this.opts.getInitExtra?.(),
      onSession: (uploadId) => this.update(item.id, { uploadId }, false),
      onProgress: (loaded, total) =>
        this.update(item.id, { loaded, progress: total ? Math.floor((loaded / total) * 100) : 0 }, false),
    })
      .then((node) => {
        this.update(item.id, { status: "done", progress: 100, loaded: item.size, node, uploadId: undefined });
        const done = this.items.find((i) => i.id === item.id);
        if (done) this.opts.onFileUploaded?.(node, done);
      })
      .catch((err: unknown) => {
        if (err instanceof UploadAbortedError || (err as Error)?.name === "AbortError") {
          // Es conserva l'uploadId: si la sessió s'havia completat igualment,
          // "Reintentar" la reprèn (GET → completed) en lloc de duplicar el fitxer.
          this.update(item.id, { status: "cancelled" });
        } else {
          const msg = err instanceof Error && err.message ? err.message : "Error pujant el fitxer";
          this.update(item.id, {
            status: "error",
            error: msg,
            errorStatus: err instanceof UploadError ? err.status : undefined,
            errorCode: err instanceof UploadError ? err.code : undefined,
          });
        }
      })
      .finally(() => {
        this.controllers.delete(item.id);
        this.active--;
        this.pump();
      });
  }
}
