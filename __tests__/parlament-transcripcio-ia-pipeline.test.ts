/**
 * Pipeline de la transcripció amb IA (lib/parlament-transcripcio-ia.ts) amb la
 * BD i RunPod simulats: màquina d'estats ENVIAT → TRANSCRIVINT → COMPLETAT,
 * esborrat de l'àudio, errors i cancel·lació. L'àudio ja existeix (no es crida ffmpeg).
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

type Fila = Record<string, unknown> & { id: string; estat: string };
const files = new Map<string, Fila>();

function coincideix(f: Fila, where: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(where)) {
    if (k === "OR") {
      if (!(v as Array<Record<string, unknown>>).some((w) => coincideix(f, w))) return false;
    } else if (v && typeof v === "object" && !(v instanceof Date)) {
      const o = v as { in?: unknown[]; lt?: Date; gte?: Date };
      if (o.in && !o.in.includes(f[k])) return false;
      if (o.lt && !(f[k] instanceof Date && (f[k] as Date) < o.lt)) return false;
      if (o.gte && !(f[k] instanceof Date && (f[k] as Date) >= o.gte)) return false;
    } else if (v === null ? f[k] != null : f[k] !== v) return false;
  }
  return true;
}
const aplica = (f: Fila, data: Record<string, unknown>) => {
  for (const [k, v] of Object.entries(data)) f[k] = v === Prisma.DbNull ? null : v;
  f.updatedAt = new Date();
};

vi.mock("@/lib/prisma", () => ({
  prisma: {
    parlamentTranscripcioIa: {
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        files.forEach((f) => {
          if (coincideix(f, where)) {
            aplica(f, data);
            count++;
          }
        });
        return { count };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const f = files.get(where.id);
        if (!f) throw new Error("no trobat");
        aplica(f, data);
        return f;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (files.has(where.id) ? { ...files.get(where.id)! } : null)),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const f = files.get(where.id);
        if (!f) throw new Error("no trobat");
        return { ...f };
      }),
      aggregate: vi.fn(async () => ({ _sum: { audioSeg: 0 } })),
    },
  },
}));

const runpod = {
  submitJob: vi.fn(async () => ({ id: "job-1", status: "IN_QUEUE" })),
  getJobStatus: vi.fn(),
  cancelJob: vi.fn(async () => undefined),
};
vi.mock("@/lib/runpod", () => ({
  submitJob: (...a: unknown[]) => (runpod.submitJob as (...x: unknown[]) => unknown)(...a),
  getJobStatus: (...a: unknown[]) => (runpod.getJobStatus as (...x: unknown[]) => unknown)(...a),
  cancelJob: (...a: unknown[]) => (runpod.cancelJob as (...x: unknown[]) => unknown)(...a),
  RunpodError: class extends Error {
    status?: number;
  },
}));

const arrel = fs.mkdtempSync(path.join(os.tmpdir(), "clio-ia-"));
Object.assign(process.env, {
  DRIVE_ROOT_PATH: arrel,
  RUNPOD_API_KEY: "rpa_test",
  RUNPOD_PARLAMENT_ENDPOINT_ID: "endpoint123",
  PARLAMENT_IA_PUBLIC_BASE_URL: "https://clio.exemple.cat",
  PARLAMENT_IA_POLL_MS: "10",
});

let processaTranscripcio: typeof import("@/lib/parlament-transcripcio-ia").processaTranscripcio;
let cancella: typeof import("@/lib/parlament-transcripcio-ia").cancella;
beforeAll(async () => {
  ({ processaTranscripcio, cancella } = await import("@/lib/parlament-transcripcio-ia"));
});

function nova(id: string): Fila {
  const rel = path.join("parlament-audio", "e1", `${id}.mp3`);
  fs.mkdirSync(path.join(arrel, "parlament-audio", "e1"), { recursive: true });
  fs.writeFileSync(path.join(arrel, rel), Buffer.alloc(4096));
  const f: Fila = {
    id, espaiId: "e1", videoId: "v1", estat: "PENDENT", intents: 0, progres: 0, bloquejatFins: null, runpodJobId: null,
    audioPath: rel, audioSeg: 1800, audioToken: null, audioTokenExpira: null, transcripcio: null,
    video: { urlAudio: "https://x/audio.m3u8", urlHls: null, duradaSeg: 1800, videoId: "17692472", sessioId: null },
    updatedAt: new Date(),
  };
  files.set(id, f);
  return f;
}

const sortida = {
  segments: [
    { start: 0, end: 3, text: "Bon dia, comencem la sessió.", speaker: "SPEAKER_00", words: [{ word: "Bon", start: 0, end: 0.4 }] },
    { start: 3, end: 8, text: "Té la paraula la diputada Orriols.", speaker: "SPEAKER_00" },
    { start: 9, end: 20, text: "Gràcies, president.", speaker: "SPEAKER_01" },
  ],
  language: "ca", model: "large-v3", duration: 1800, diarized: true,
};

beforeEach(() => {
  files.clear();
  vi.clearAllMocks();
});
afterAll(() => fs.rmSync(arrel, { recursive: true, force: true }));

describe("pipeline amb RunPod simulat", () => {
  it("PENDENT → ENVIAT → TRANSCRIVINT → COMPLETAT, amb paraules i àudio esborrat", async () => {
    const f = nova("t1");
    const estats: string[] = [];
    runpod.getJobStatus
      .mockImplementationOnce(async () => (estats.push(f.estat), { id: "job-1", status: "IN_QUEUE" }))
      .mockImplementationOnce(async () => (estats.push(f.estat), { id: "job-1", status: "IN_PROGRESS", output: { fase: "Transcrivint", progres: 50 } }))
      .mockImplementationOnce(async () => (estats.push(f.estat), { id: "job-1", status: "COMPLETED", output: sortida }));
    await processaTranscripcio("t1");
    expect(estats).toEqual(["ENVIAT", "ENVIAT", "TRANSCRIVINT"]);
    expect(f.estat).toBe("COMPLETAT");
    expect(f.progres).toBe(100);
    expect(f.numSegments).toBe(3);
    expect(f.numParlants).toBe(2);
    expect((f.transcripcio as { segments: Array<{ words?: unknown[] }> }).segments[0].words).toHaveLength(1);
    // Contracte amb el worker: idioma, diarització, paraules i enllaç públic temporal
    const input = (runpod.submitJob.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(input).toMatchObject({ language: "ca", diarize: true, words: true, audio_format: "mp3" });
    expect(String(input.audio_url)).toMatch(/^https:\/\/clio\.exemple\.cat\/api\/public\/parlament\/audio\/[A-Za-z0-9_-]{43}$/);
    // Àudio esborrat (PARLAMENT_IA_ESBORRA_AUDIO per defecte) i bloqueig alliberat
    expect(f.audioPath).toBeNull();
    expect(fs.readdirSync(path.join(arrel, "parlament-audio", "e1"))).toEqual([]);
    expect(f.bloquejatFins).toBeNull();
  });

  it("error de RunPod → ERROR amb un intent més; l'àudio es conserva per reintentar", async () => {
    const f = nova("t2");
    runpod.getJobStatus.mockResolvedValueOnce({ id: "job-1", status: "FAILED", error: "CUDA out of memory" });
    await processaTranscripcio("t2");
    expect(f.estat).toBe("ERROR");
    expect(f.intents).toBe(1);
    expect(String(f.error)).toContain("CUDA out of memory");
    expect(f.runpodJobId).toBeNull();
    expect(f.audioPath).not.toBeNull();
  });

  it("límit diari d'hores: torna a PENDENT sense enviar res", async () => {
    const f = nova("t3");
    f.audioSeg = 20 * 3600;
    await processaTranscripcio("t3");
    expect(runpod.submitJob).not.toHaveBeenCalled();
    expect(f.estat).toBe("PENDENT");
    expect(String(f.fase)).toContain("límit diari");
  });

  it("no processa si un altre procés la té bloquejada", async () => {
    const f = nova("t4");
    f.bloquejatFins = new Date(Date.now() + 60_000);
    await processaTranscripcio("t4");
    expect(runpod.submitJob).not.toHaveBeenCalled();
    expect(f.estat).toBe("PENDENT");
  });

  it("cancel·lació: CANCELLAT i la feina de RunPod es cancel·la", async () => {
    const f = nova("t5");
    f.estat = "TRANSCRIVINT";
    f.runpodJobId = "job-9";
    expect(await cancella("t5")).toBe(true);
    expect(f.estat).toBe("CANCELLAT");
    expect(runpod.cancelJob).toHaveBeenCalledWith(expect.anything(), "job-9");
    expect(await cancella("t5")).toBe(false);
  });
});
