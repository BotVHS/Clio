import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

import { getJobStatus, runpodPlensConfig, submitJob } from "@/lib/runpod";
import { runpodParlamentConfig } from "@/lib/parlament-transcripcio-ia";
import { contextTokens, opcionsIA, resolProveidor, runpodLlmConfig } from "@/lib/runpod-llm";
import { _fixaValorsSistema, CLAUS_SISTEMA } from "@/lib/configuracio-sistema";

const LOCAL = "https://gpu.exemple.cat";

beforeEach(() => {
  vi.stubEnv("RUNPOD_API_KEY", "rpa_general");
  vi.stubEnv("RUNPOD_PLENS_ENDPOINT_ID", "abc123xyz");
  vi.stubEnv("RUNPOD_PARLAMENT_ENDPOINT_ID", "");
  vi.stubEnv("SERVEI_LOCAL_URL", `${LOCAL}/`);
  vi.stubEnv("SERVEI_LOCAL_API_KEY", "clau-local");
  vi.stubEnv("TRANSCRIPCIO_PROVEIDOR", "");
  _fixaValorsSistema({});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("servidor local de GPU: transcripció", () => {
  it("AUTO: RunPod si està configurat", () => {
    expect(runpodPlensConfig()).toEqual({ apiKey: "rpa_general", endpointId: "abc123xyz", transcripcio: true });
  });

  it("AUTO sense RunPod: el servidor local", () => {
    vi.stubEnv("RUNPOD_API_KEY", "");
    expect(runpodPlensConfig()).toMatchObject({ apiKey: "clau-local", endpointId: "local-plens", apiBase: `${LOCAL}/v2`, local: true });
  });

  it("Admin → Sistema LOCAL: plens i Parlament (sense endpoint propi) van al servidor local", () => {
    _fixaValorsSistema({ [CLAUS_SISTEMA.TRANSCRIPCIO]: "LOCAL" });
    expect(runpodPlensConfig()).toMatchObject({ endpointId: "local-plens", local: true });
    expect(runpodParlamentConfig()).toMatchObject({ endpointId: "local-plens", local: true });
  });

  it("LOCAL sense configurar: cap (no envia a RunPod d'amagat)", () => {
    vi.stubEnv("SERVEI_LOCAL_URL", "");
    _fixaValorsSistema({ [CLAUS_SISTEMA.TRANSCRIPCIO]: "LOCAL" });
    expect(runpodPlensConfig()).toBeNull();
  });

  it("una feina es consulta on es va enviar encara que s'hagi canviat la tria", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ id: "x", status: "IN_QUEUE" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    _fixaValorsSistema({ [CLAUS_SISTEMA.TRANSCRIPCIO]: "LOCAL" });
    const cfg = runpodPlensConfig()!;
    await getJobStatus(cfg, "local-abc");
    await getJobStatus(cfg, "rp-job-1");
    expect(fetchMock.mock.calls[0][0]).toBe(`${LOCAL}/v2/local-plens/status/local-abc`);
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.runpod.ai/v2/abc123xyz/status/rp-job-1");
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe("Bearer clau-local");
  });

  it("en enviar, fa servir la tria vigent", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "local-1", status: "IN_QUEUE" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const cfg = runpodPlensConfig()!; // RunPod (AUTO)
    _fixaValorsSistema({ [CLAUS_SISTEMA.TRANSCRIPCIO]: "LOCAL" });
    await submitJob(cfg, { audio_url: "https://x/a.mp3" });
    expect(fetchMock.mock.calls[0][0]).toBe(`${LOCAL}/v2/local-plens/run`);
  });
});

describe("servidor local de GPU: LLM", () => {
  it("proveïdor LOCAL al selector de Model d'IA", () => {
    const o = opcionsIA().find((x) => x.id === "LOCAL");
    expect(o).toMatchObject({ disponible: true, model: "qwen3.5:35b-a3b" });
    expect(resolProveidor("LOCAL", "REUNIONS")).toMatchObject({ id: "LOCAL", proveidor: "runpod", substitut: false });
    expect(runpodLlmConfig("LOCAL")).toMatchObject({ endpointId: "local-llm", apiBase: `${LOCAL}/v2`, local: true });
    expect(contextTokens("LOCAL")).toBe(32_768);
  });

  it("no entra a l'automàtic (cal triar-lo)", () => {
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("OLLAMA_HOST", "");
    vi.stubEnv("OLLAMA_API_KEY", "");
    vi.stubEnv("RUNPOD_PERFILS_ENDPOINT_ID", "");
    expect(resolProveidor("AUTO", "DECRETS")).toBeNull();
  });

  it("sense configurar: no disponible i diu què falta", () => {
    vi.stubEnv("SERVEI_LOCAL_API_KEY", "");
    expect(opcionsIA().find((x) => x.id === "LOCAL")).toMatchObject({ disponible: false, motiu: "Falta SERVEI_LOCAL_API_KEY a l'entorn del servidor" });
  });
});
