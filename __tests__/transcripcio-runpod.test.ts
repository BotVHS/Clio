import { describe, it, expect, vi, beforeEach } from "vitest";

const runpod = vi.hoisted(() => ({ submitJob: vi.fn(), getJobStatus: vi.fn(), cancelJob: vi.fn() }));
vi.mock("@/lib/runpod", async (orig) => ({ ...(await orig<typeof import("@/lib/runpod")>()), ...runpod }));

import { CancellatTranscripcio, enviarFeinaRunpod, nouTokenAudio, progresWorker, seguirFeinaRunpod, type ControlTranscripcio } from "@/lib/transcripcio-runpod";

const cfg = { apiKey: "k", endpointId: "ep-1234" };

function ctl(estats: string[]): ControlTranscripcio & { canvis: unknown[] } {
  const canvis: unknown[] = [];
  let i = 0;
  return {
    canvis,
    actualitzar: async (d) => {
      canvis.push(d);
      return true;
    },
    estat: async () => estats[Math.min(i++, estats.length - 1)],
  };
}

beforeEach(() => {
  runpod.submitJob.mockReset();
  runpod.getJobStatus.mockReset();
  runpod.cancelJob.mockReset().mockResolvedValue(undefined);
});

describe("transcripcio-runpod", () => {
  it("token de 43 caràcters i progrés del worker", () => {
    const { token, expira } = nouTokenAudio(24);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expira.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
    expect(progresWorker({ fase: "Diaritzant", progres: 150 })).toEqual({ fase: "Diaritzant", progres: 100 });
  });

  it("envia min/max de parlants i idioma", async () => {
    runpod.submitJob.mockResolvedValue({ id: "job1", status: "IN_QUEUE" });
    const c = ctl(["ENVIAT"]);
    const id = await enviarFeinaRunpod(cfg, c, { audioUrl: "https://x/a", audioFormat: "mp3", idioma: "ca", minParlants: 3, maxParlants: 2 }, { timeoutMin: 60 });
    expect(id).toBe("job1");
    const input = runpod.submitJob.mock.calls[0][1];
    expect(input).toMatchObject({ audio_url: "https://x/a", language: "ca", diarize: true, words: true, min_speakers: 3, max_speakers: 3 });
    expect(c.canvis[0]).toMatchObject({ runpodJobId: "job1" });
  });

  it("cancel·la la feina si s'ha cancel·lat mentre s'enviava", async () => {
    runpod.submitJob.mockResolvedValue({ id: "job2", status: "IN_QUEUE" });
    const c: ControlTranscripcio = { actualitzar: async () => false, estat: async () => "CANCELLAT" };
    await expect(enviarFeinaRunpod(cfg, c, { audioUrl: "u", audioFormat: "mp3", idioma: null }, { timeoutMin: 60 })).rejects.toBeInstanceOf(CancellatTranscripcio);
    expect(runpod.cancelJob).toHaveBeenCalledWith(cfg, "job2");
  });

  it("segueix fins a COMPLETED i retorna l'output", async () => {
    runpod.getJobStatus
      .mockResolvedValueOnce({ id: "j", status: "IN_PROGRESS", output: { fase: "Transcrivint", progres: 50 } })
      .mockResolvedValueOnce({ id: "j", status: "COMPLETED", output: { segments: [] } });
    const c = ctl(["ENVIAT", "TRANSCRIVINT"]);
    const out = await seguirFeinaRunpod(cfg, c, "j", new AbortController().signal, { timeoutMin: 60, progresBase: 40, progresRang: 57, pollMs: 1 });
    expect(out).toEqual({ segments: [] });
    expect(c.canvis[0]).toMatchObject({ estat: "TRANSCRIVINT", progres: 69, fase: "Transcrivint" });
  });

  it("si l'estat ja no és actiu, cancel·la a RunPod", async () => {
    const c = ctl(["CANCELLAT"]);
    await expect(seguirFeinaRunpod(cfg, c, "j", new AbortController().signal, { timeoutMin: 60, progresBase: 40, progresRang: 57, pollMs: 1 })).rejects.toBeInstanceOf(CancellatTranscripcio);
    expect(runpod.cancelJob).toHaveBeenCalled();
  });

  it("FAILED → error amb el missatge del worker", async () => {
    runpod.getJobStatus.mockResolvedValueOnce({ id: "j", status: "FAILED", error: "CUDA out of memory" });
    await expect(seguirFeinaRunpod(cfg, ctl(["ENVIAT"]), "j", new AbortController().signal, { timeoutMin: 60, progresBase: 40, progresRang: 57, pollMs: 1 })).rejects.toThrow(/CUDA out of memory/);
  });
});
