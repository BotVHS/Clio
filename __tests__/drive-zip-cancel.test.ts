/**
 * Cancel·lació d'una descàrrega ZIP en streaming: no ha de llençar excepcions
 * no capturades, `cancel()` s'ha de resoldre i tots els FileHandle s'han de tancar.
 */
import { describe, it, expect, vi, afterAll, beforeAll } from "vitest";
import os from "os";
import path from "path";
import { promises as realFs } from "fs";

// Comptador de FileHandle oberts/tancats pels streams mandrosos
const handles = vi.hoisted(() => ({ open: 0, closed: 0 }));

vi.mock("fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs/promises")>();
  const open = async (...args: Parameters<typeof actual.open>) => {
    const fh = await actual.open(...args);
    handles.open++;
    const origClose = fh.close.bind(fh);
    let closed = false;
    fh.close = async () => {
      if (!closed) {
        closed = true;
        handles.closed++;
      }
      return origClose();
    };
    return fh;
  };
  return { ...actual, default: { ...actual, open }, open };
});

// api-utils importa auth (next-auth); no cal per a aquest test
vi.mock("@/lib/api-utils", () => ({ errorResponse: vi.fn() }));

import { createZipStream } from "@/lib/drive-zip";

let dir: string;
const files: { path: string; abs: string }[] = [];

beforeAll(async () => {
  dir = await realFs.mkdtemp(path.join(os.tmpdir(), "drive-zip-test-"));
  for (const name of ["a.bin", "b.bin"]) {
    const abs = path.join(dir, name);
    // Dades aleatòries (poc comprimibles) de ~5 MB
    const buf = Buffer.alloc(5 * 1024 * 1024);
    for (let i = 0; i < buf.length; i += 4) buf.writeUInt32LE((Math.random() * 0xffffffff) >>> 0, i);
    await realFs.writeFile(abs, buf);
    files.push({ path: name, abs });
  }
});

afterAll(async () => {
  await realFs.rm(dir, { recursive: true, force: true });
});

describe("createZipStream", () => {
  it("genera un ZIP complet", async () => {
    const stream = await createZipStream(files);
    const reader = stream.getReader();
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
    }
    expect(total).toBeGreaterThan(10 * 1024 * 1024);
  });

  it("cancel·lar a mig camí resol, no llença i tanca els FileHandle", async () => {
    const uncaught = vi.fn();
    process.on("uncaughtException", uncaught);
    process.on("unhandledRejection", uncaught);
    const before = { ...handles };
    try {
      const stream = await createZipStream(files);
      const reader = stream.getReader();
      let read = 0;
      while (read < 1024 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        read += value.byteLength;
      }
      expect(read).toBeGreaterThan(0);

      const result = await Promise.race([
        reader.cancel().then(() => "resolved"),
        new Promise((r) => setTimeout(() => r("timeout"), 2000)),
      ]);
      expect(result).toBe("resolved");

      // Deixar que els close() asíncrons i qualsevol callback pendent s'executin
      await new Promise((r) => setTimeout(r, 300));

      const opened = handles.open - before.open;
      const closed = handles.closed - before.closed;
      expect(opened).toBeGreaterThan(0);
      expect(closed).toBe(opened);
      expect(uncaught).not.toHaveBeenCalled();
    } finally {
      process.off("uncaughtException", uncaught);
      process.off("unhandledRejection", uncaught);
    }
  });
});
