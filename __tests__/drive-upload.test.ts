/**
 * Tests de la pujada per trossos del Drive:
 *  - lògica pura (lib/drive-upload.ts)
 *  - sessions al sistema de fitxers (lib/drive-upload-server.ts) amb BD/quota simulades
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import os from "os";
import path from "path";
import fs from "fs/promises";
import {
  BLOCKED_EXTENSIONS,
  DEFAULT_CHUNK_SIZE,
  MAX_CHUNK_SIZE,
  MAX_FILE_SIZE,
  MIN_CHUNK_SIZE,
  computeTotalChunks,
  expectedChunkSize,
  getExtension,
  isBlockedExtension,
  isValidUploadId,
  missingChunks,
  parseChunkIndex,
  parseRelativeDirs,
  retryDelayMs,
  validateFileName,
  validateInitInput,
  validateNodeName,
} from "@/lib/drive-upload";

// ─── Mocks per al mòdul de servidor ───────────────────────────────────────────
const quota = vi.hoisted(() => ({ used: BigInt(0), limit: BigInt(100 * 1024 * 1024) }));
const created = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("@/lib/prisma", () => ({ prisma: {
  driveNode: {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const node = { id: `node-${created.length + 1}`, ...data };
      created.push(node);
      return node;
    }),
    findUnique: vi.fn(async () => null),
    findFirst: vi.fn(async () => null),
  },
} }));
vi.mock("@/lib/drive-quota", () => ({
  reserveAndIncrementQuota: vi.fn(async (_u: string, b: bigint) => {
    if (quota.used + b > quota.limit) {
      const e = new Error("Quota"); e.name = "QuotaExceededError"; throw e;
    }
    quota.used += b;
  }),
  decrementUsed: vi.fn(async (_u: string, b: bigint) => {
    quota.used = quota.used > b ? quota.used - b : BigInt(0);
  }),
}));
vi.mock("@/lib/drive-ia", () => ({ processNodeAsync: vi.fn(async () => undefined) }));
vi.mock("@/lib/drive-search", () => ({ indexDriveNode: vi.fn(async () => undefined) }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined) }));

// ─── Lògica pura ──────────────────────────────────────────────────────────────

describe("drive-upload: extensions", () => {
  it("detecta extensions bloquejades sense distingir majúscules", () => {
    expect(isBlockedExtension("virus.EXE")).toBe(true);
    expect(isBlockedExtension("script.sh")).toBe(true);
    expect(isBlockedExtension("arxiu.tar.gz")).toBe(false);
    expect(isBlockedExtension("informe.pdf")).toBe(false);
    expect(isBlockedExtension(".bashrc")).toBe(false);
    expect(isBlockedExtension(".sh")).toBe(true);
  });
  it("getExtension", () => {
    expect(getExtension("a.PDF")).toBe(".pdf");
    expect(getExtension("sense_extensio")).toBe("");
    expect(getExtension("acabat.")).toBe("");
  });
  it("manté la llista SEC-017", () => {
    for (const e of [".exe", ".php", ".js", ".ps1", ".reg"]) expect(BLOCKED_EXTENSIONS.has(e)).toBe(true);
  });
  it("ignora punts i espais finals (Windows els elimina)", () => {
    expect(getExtension("virus.exe.")).toBe(".exe");
    expect(getExtension("virus.exe . .")).toBe(".exe");
    expect(getExtension("virus.EXE   ")).toBe(".exe");
    expect(isBlockedExtension("virus.exe.")).toBe(true);
    expect(isBlockedExtension("virus.exe ")).toBe(true);
    expect(isBlockedExtension(".sh.")).toBe(true);
    expect(isBlockedExtension("informe.pdf.")).toBe(false);
  });
  it("bloqueja extensions executables addicionals", () => {
    for (const n of ["a.jar", "a.LNK", "a.msc", "a.scf", "a.msix", "a.appx", "a.appxbundle", "a.xll", "a.cpl", "a.gadget", "a.application", "a.vbscript", "a.ws"]) {
      expect(isBlockedExtension(n)).toBe(true);
    }
    // Documents habituals: es serveixen sandboxejats / com a adjunt
    for (const n of ["web.html", "web.htm", "logo.svg", "doc.xhtml"]) expect(isBlockedExtension(n)).toBe(false);
  });
  it("validateFileName rebutja noms acabats en punt o espai", () => {
    expect(validateFileName("virus.exe.")).not.toBeNull();
    expect(validateFileName("informe.")).not.toBeNull();
    expect(validateFileName("informe.pdf")).toBeNull();
    // Els espais exteriors es retallen abans de validar
    expect(validateFileName("  informe.pdf  ")).toBeNull();
  });
  it("validateNodeName aplica extensions només a fitxers", () => {
    expect(validateNodeName("script.sh", "FITXER")).not.toBeNull();
    expect(validateNodeName("script.sh", "CARPETA")).toBeNull();
    expect(validateNodeName("carpeta.", "CARPETA")).not.toBeNull();
    expect(validateNodeName("a/b", "CARPETA")).not.toBeNull();
    expect(validateNodeName("informe.docx", "FITXER")).toBeNull();
  });
  it("validateInitInput rebutja extensions amb punt final", () => {
    const r = validateInitInput({ nom: "x.exe.", mida: 10 });
    expect(r.ok).toBe(false);
  });
});

describe("drive-upload: trossos", () => {
  const MB = 1024 * 1024;
  it("calcula el nombre de trossos i la mida de cadascun", () => {
    expect(computeTotalChunks(20 * MB, 8 * MB)).toBe(3);
    expect(computeTotalChunks(16 * MB, 8 * MB)).toBe(2);
    expect(expectedChunkSize(0, 20 * MB, 8 * MB)).toBe(8 * MB);
    expect(expectedChunkSize(2, 20 * MB, 8 * MB)).toBe(4 * MB);
    expect(expectedChunkSize(1, 16 * MB, 8 * MB)).toBe(8 * MB);
    expect(expectedChunkSize(3, 20 * MB, 8 * MB)).toBe(-1);
    expect(expectedChunkSize(-1, 20 * MB, 8 * MB)).toBe(-1);
  });
  it("un fitxer de 3 GB amb trossos de 8 MB queda dins els límits", () => {
    const r = validateInitInput({ nom: "video.mp4", mida: MAX_FILE_SIZE, chunkSize: DEFAULT_CHUNK_SIZE });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.totalChunks).toBe(384);
  });
  it("parseChunkIndex valida límits i format", () => {
    expect(parseChunkIndex("0", 3)).toBe(0);
    expect(parseChunkIndex("2", 3)).toBe(2);
    expect(parseChunkIndex("3", 3)).toBeNull();
    expect(parseChunkIndex("-1", 3)).toBeNull();
    expect(parseChunkIndex("1.5", 3)).toBeNull();
    expect(parseChunkIndex("abc", 3)).toBeNull();
    expect(parseChunkIndex(null, 3)).toBeNull();
  });
  it("missingChunks", () => {
    expect(missingChunks([0, 2], 4)).toEqual([1, 3]);
    expect(missingChunks([0, 1, 2], 3)).toEqual([]);
  });
  it("retryDelayMs creix i té sostre", () => {
    for (let a = 0; a < 10; a++) {
      const d = retryDelayMs(a, 1000, 15000);
      expect(d).toBeGreaterThanOrEqual(Math.min(15000, 1000 * 2 ** a) / 2);
      expect(d).toBeLessThanOrEqual(15000);
    }
  });
});

describe("drive-upload: validateInitInput", () => {
  it("rebutja entrades invàlides", () => {
    expect(validateInitInput(null).ok).toBe(false);
    expect(validateInitInput({ nom: "", mida: 10 }).ok).toBe(false);
    expect(validateInitInput({ nom: "../x.pdf", mida: 10 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.exe", mida: 10 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 0 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: -5 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 1.5 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: "10" }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 10, chunkSize: MIN_CHUNK_SIZE - 1 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 10, chunkSize: MAX_CHUNK_SIZE + 1 }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 10, mimetype: "no valid" }).ok).toBe(false);
    expect(validateInitInput({ nom: "a.pdf", mida: 10, parentId: 5 }).ok).toBe(false);
  });
  it("mida > 3 GB retorna 413", () => {
    const r = validateInitInput({ nom: "a.pdf", mida: MAX_FILE_SIZE + 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(413);
  });
  it("normalitza una entrada vàlida", () => {
    const r = validateInitInput({ nom: " doc.pdf ", mida: 10, mimetype: "application/pdf", parentId: "", esCompartit: "true" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.nom).toBe("doc.pdf");
      expect(r.value.parentId).toBeNull();
      expect(r.value.esCompartit).toBe(true);
      expect(r.value.chunkSize).toBe(DEFAULT_CHUNK_SIZE);
      expect(r.value.totalChunks).toBe(1);
    }
  });
  it("validateFileName", () => {
    expect(validateFileName("ok.txt")).toBeNull();
    expect(validateFileName("a/b.txt")).not.toBeNull();
    expect(validateFileName("a\\b.txt")).not.toBeNull();
    expect(validateFileName("..")).not.toBeNull();
    expect(validateFileName("x".repeat(256))).not.toBeNull();
    expect(validateFileName("bad\u0000.txt")).not.toBeNull();
  });
  it("parseRelativeDirs", () => {
    expect(parseRelativeDirs(undefined)).toEqual({ ok: true, dirs: [] });
    expect(parseRelativeDirs("fitxer.txt")).toEqual({ ok: true, dirs: [] });
    expect(parseRelativeDirs("Projecte/docs/fitxer.txt")).toEqual({ ok: true, dirs: ["Projecte", "docs"] });
    expect(parseRelativeDirs("Projecte/../fitxer.txt").ok).toBe(false);
    expect(parseRelativeDirs(123).ok).toBe(false);
  });
  it("isValidUploadId només accepta UUID", () => {
    expect(isValidUploadId("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isValidUploadId("../../etc")).toBe(false);
    expect(isValidUploadId("")).toBe(false);
  });
});

// ─── Sessions al sistema de fitxers ───────────────────────────────────────────

describe("drive-upload-server: sessions", () => {
  let root: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let srv: any;
  const user = { id: "user-1", email: "u@example.com", role: "USER" } as never;

  function streamOf(buf: Buffer): ReadableStream<Uint8Array> {
    return new ReadableStream({ start(c) { c.enqueue(new Uint8Array(buf)); c.close(); } });
  }

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "clio-drive-test-"));
    process.env.DRIVE_ROOT_PATH = root;
    srv = await import("@/lib/drive-upload-server");
  });
  afterAll(async () => { await fs.rm(root, { recursive: true, force: true }); });
  beforeEach(async () => {
    quota.used = BigInt(0);
    created.length = 0;
    await fs.rm(path.join(root, ".uploads"), { recursive: true, force: true });
  });

  const MB = 1024 * 1024;
  const baseInput = (mida: number) => ({
    userId: "user-1", nom: "dades.bin", mimetype: null, mida, chunkSize: MB,
    totalChunks: computeTotalChunks(mida, MB), parentId: null, esCompartit: false, dirs: [],
  });

  it("puja trossos desordenats, completa i crea el node", async () => {
    const mida = 2 * MB + 123;
    const data = Buffer.alloc(mida);
    for (let i = 0; i < mida; i++) data[i] = i % 251;

    const res = await srv.createUploadSession(baseInput(mida));
    expect(res.ok).toBe(true);
    const meta = res.meta;
    expect(quota.used).toBe(BigInt(mida));

    // Ordre invers + un tros repetit
    for (const idx of [2, 0, 1, 1]) {
      const size = expectedChunkSize(idx, mida, MB);
      const w = await srv.writeChunk(meta, idx, streamOf(data.subarray(idx * MB, idx * MB + size)));
      expect(w.ok).toBe(true);
    }
    expect(await srv.listReceivedChunks(meta)).toEqual([0, 1, 2]);

    const done = await srv.completeUploadSession(meta, user, {});
    expect(done.ok).toBe(true);
    expect(created).toHaveLength(1);
    const ruta = created[0].rutaFisica as string;
    expect(ruta.startsWith(path.join("users", "user-1"))).toBe(true);
    const onDisk = await fs.readFile(path.join(root, ruta));
    expect(onDisk.equals(data)).toBe(true);
    expect(quota.used).toBe(BigInt(mida)); // consumida, no alliberada

    // Idempotent: tornar a completar retorna el mateix node sense crear-ne cap altre
    const again = await srv.completeUploadSession(await srv.readSessionMeta(meta.uploadId), user, {});
    expect(again.ok).toBe(true);
    expect(again.node.nodeId).toBe(done.node.nodeId);
    expect(created).toHaveLength(1);
  });

  it("rebutja trossos de mida incorrecta i no els marca com rebuts", async () => {
    const mida = 2 * MB;
    const { meta } = await srv.createUploadSession(baseInput(mida));
    const big = await srv.writeChunk(meta, 0, streamOf(Buffer.alloc(MB + 1)));
    expect(big.ok).toBe(false);
    expect(big.status).toBe(413);
    const small = await srv.writeChunk(meta, 1, streamOf(Buffer.alloc(10)));
    expect(small.ok).toBe(false);
    expect(await srv.listReceivedChunks(meta)).toEqual([]);

    const r = await srv.completeUploadSession(meta, user, {});
    expect(r.ok).toBe(false);
    expect(r.code).toBe("MISSING_CHUNKS");
    expect(r.missing).toEqual([0, 1]);
  });

  it("no crea la sessió si no hi ha quota", async () => {
    quota.used = quota.limit;
    const r = await srv.createUploadSession(baseInput(MB));
    expect(r.ok).toBe(false);
    expect(r.status).toBe(413);
  });

  it("destroySession allibera la quota reservada", async () => {
    const { meta } = await srv.createUploadSession(baseInput(3 * MB));
    expect(quota.used).toBe(BigInt(3 * MB));
    await srv.destroySession(meta, true);
    expect(quota.used).toBe(BigInt(0));
    expect(await srv.readSessionMeta(meta.uploadId)).toBeNull();
  });

  it("getSessionForUser no exposa sessions d'altres usuaris", async () => {
    const { meta } = await srv.createUploadSession(baseInput(MB));
    expect(await srv.getSessionForUser(meta.uploadId, "user-1")).not.toBeNull();
    expect(await srv.getSessionForUser(meta.uploadId, "user-2")).toBeNull();
    expect(await srv.getSessionForUser("../../etc/passwd", "user-1")).toBeNull();
  });

  it("el bloqueig impedeix completar i avortar alhora", async () => {
    const { meta } = await srv.createUploadSession(baseInput(MB));
    expect(await srv.acquireLock(meta.uploadId)).toBe(true);
    expect(await srv.acquireLock(meta.uploadId)).toBe(false);
    const r = await srv.completeUploadSession(meta, user, {});
    expect(r.ok).toBe(false);
    expect(r.code).toBe("UPLOAD_BUSY");
    await srv.releaseLock(meta.uploadId);
  });

  it("neteja sessions caducades i n'allibera la quota", async () => {
    // Deixar només aquesta sessió
    await fs.rm(path.join(root, ".uploads"), { recursive: true, force: true });
    quota.used = BigInt(0);
    const { meta } = await srv.createUploadSession(baseInput(2 * MB));
    expect(await srv.cleanupStaleSessions(Date.now())).toBe(0);
    const future = Date.now() + 25 * 60 * 60 * 1000;
    expect(await srv.cleanupStaleSessions(future)).toBe(1);
    expect(quota.used).toBe(BigInt(0));
    expect(await srv.readSessionMeta(meta.uploadId)).toBeNull();
  });

  it("limita les sessions simultànies per usuari", async () => {
    for (let i = 0; i < srv.MAX_ACTIVE_SESSIONS_PER_USER; i++) {
      expect((await srv.createUploadSession(baseInput(MB))).ok).toBe(true);
    }
    const r = await srv.createUploadSession(baseInput(MB));
    expect(r.ok).toBe(false);
    expect(r.status).toBe(429);
    // Un altre usuari no es veu afectat
    expect((await srv.createUploadSession({ ...baseInput(MB), userId: "user-2" })).ok).toBe(true);
  });

  it("reserva quota també a l'Espai Comú (a qui puja)", async () => {
    const r = await srv.createUploadSession({ ...baseInput(2 * MB), esCompartit: true, quotaUserId: "user-1" });
    expect(r.ok).toBe(true);
    expect(r.meta.quotaReserved).toBe(true);
    expect(quota.used).toBe(BigInt(2 * MB));
  });

  it("només admin pot pujar a l'arrel de l'Espai Comú", async () => {
    const nonAdmin = await srv.resolveUploadTarget({ id: "user-1", role: "USER" } as never, null, true);
    expect(nonAdmin.ok).toBe(false);
    expect(nonAdmin.status).toBe(403);
    const admin = await srv.resolveUploadTarget({ id: "admin-1", role: "ADMIN" } as never, null, true);
    expect(admin.ok).toBe(true);
    expect(admin.value.ownerId).toBeNull();
    expect(admin.value.quotaUserId).toBe("admin-1");
    const priv = await srv.resolveUploadTarget({ id: "user-1", role: "USER" } as never, null, false);
    expect(priv.ok && priv.value.ownerId).toBe("user-1");
  });

  it("la ruta temporal és oculta i al mateix directori", () => {
    const tmp = srv.hiddenTempPathFor(path.join("users", "u1", "abc.pdf"));
    expect(path.dirname(tmp)).toBe(path.join("users", "u1"));
    expect(path.basename(tmp).startsWith(".")).toBe(true);
  });
});
