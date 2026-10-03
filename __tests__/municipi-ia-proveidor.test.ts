import { afterEach, describe, expect, it, vi } from "vitest";
import { opcionsIA, resolProveidor } from "@/lib/runpod-llm";

const VARS = ["RUNPOD_API_KEY", "RUNPOD_DECRETS_API_KEY", "RUNPOD_PERFILS_ENDPOINT_ID", "RUNPOD_PERFILS_API_KEY", "RUNPOD_DECRETS_ENDPOINT_ID", "ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY", "OLLAMA_API_KEY", "OLLAMA_HOST"];

function entorn(v: Record<string, string>) {
  for (const k of VARS) vi.stubEnv(k, v[k] ?? "");
}

describe("resolProveidor (Configuració → Model d'IA)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("AUTO: RunPod si està configurat; si no, el primer general", () => {
    entorn({ RUNPOD_API_KEY: "k", RUNPOD_DECRETS_ENDPOINT_ID: "abc123", OLLAMA_HOST: "http://ollama:11434" });
    expect(resolProveidor("AUTO")).toMatchObject({ id: "RUNPOD", proveidor: "runpod", substitut: false });
    entorn({ OLLAMA_HOST: "http://ollama:11434" });
    expect(resolProveidor(null)).toMatchObject({ id: "OLLAMA", proveidor: "reserva", substitut: false });
  });

  it("respecta el proveïdor triat si està disponible", () => {
    entorn({ RUNPOD_API_KEY: "k", RUNPOD_DECRETS_ENDPOINT_ID: "abc123", ANTHROPIC_API_KEY: "a" });
    expect(resolProveidor("ANTHROPIC")).toMatchObject({ id: "ANTHROPIC", proveidor: "reserva", substitut: false });
  });

  it("si el triat no està configurat, fa servir l'automàtic i ho indica", () => {
    entorn({ OLLAMA_HOST: "http://ollama:11434" });
    expect(resolProveidor("RUNPOD")).toMatchObject({ id: "OLLAMA", substitut: true });
    expect(opcionsIA().find((o) => o.id === "RUNPOD")).toMatchObject({ disponible: false });
  });

  it("fa servir la clau pròpia de decrets abans que la de les transcripcions", async () => {
    entorn({ RUNPOD_API_KEY: "transcripcions", RUNPOD_DECRETS_API_KEY: "decrets", RUNPOD_DECRETS_ENDPOINT_ID: "abc123" });
    const { runpodDecretsConfig } = await import("@/lib/runpod-llm");
    expect(runpodDecretsConfig()?.apiKey).toBe("decrets");
    entorn({ RUNPOD_API_KEY: "transcripcions", RUNPOD_DECRETS_ENDPOINT_ID: "abc123" });
    expect(runpodDecretsConfig()?.apiKey).toBe("transcripcions");
  });

  it("fitxes: l'automàtic prefereix l'endpoint d'alta qualitat i, si no, Anthropic", () => {
    entorn({ RUNPOD_API_KEY: "k", RUNPOD_DECRETS_ENDPOINT_ID: "decrets1", RUNPOD_PERFILS_ENDPOINT_ID: "perfils1", ANTHROPIC_API_KEY: "a" });
    expect(resolProveidor("AUTO", "PERFILS")).toMatchObject({ id: "RUNPOD_QUALITAT", proveidor: "runpod" });
    expect(resolProveidor("AUTO", "DECRETS")).toMatchObject({ id: "RUNPOD" });
    entorn({ RUNPOD_API_KEY: "k", RUNPOD_DECRETS_ENDPOINT_ID: "decrets1", ANTHROPIC_API_KEY: "a" });
    expect(resolProveidor("AUTO", "PERFILS")).toMatchObject({ id: "ANTHROPIC" });
    entorn({ RUNPOD_API_KEY: "k", RUNPOD_DECRETS_ENDPOINT_ID: "decrets1" });
    expect(resolProveidor("AUTO", "PERFILS")).toMatchObject({ id: "RUNPOD" });
  });

  it("l'endpoint d'alta qualitat fa servir la seva clau, o la dels decrets", async () => {
    const { runpodLlmConfig } = await import("@/lib/runpod-llm");
    entorn({ RUNPOD_DECRETS_API_KEY: "dec", RUNPOD_PERFILS_ENDPOINT_ID: "perfils1" });
    expect(runpodLlmConfig("RUNPOD_QUALITAT")).toMatchObject({ apiKey: "dec", endpointId: "perfils1", model: "Qwen/Qwen3.8-27B-FP8" });
    entorn({ RUNPOD_DECRETS_API_KEY: "dec", RUNPOD_PERFILS_API_KEY: "per", RUNPOD_PERFILS_ENDPOINT_ID: "perfils1" });
    expect(runpodLlmConfig("RUNPOD_QUALITAT")?.apiKey).toBe("per");
  });

  it("sense cap proveïdor, null", () => {
    entorn({});
    expect(resolProveidor("AUTO")).toBeNull();
  });
});

describe("context i pressupost de text", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("amb el worker per defecte (262K tokens) hi caben ~800.000 caràcters", async () => {
    vi.stubEnv("RUNPOD_DECRETS_MAX_CONTEXT", "");
    const { pressupostCaracters } = await import("@/lib/runpod-llm");
    expect(pressupostCaracters("RUNPOD", 12_000)).toBeGreaterThan(780_000);
  });

  it("respecta RUNPOD_DECRETS_MAX_CONTEXT si el worker té menys context", async () => {
    vi.stubEnv("RUNPOD_DECRETS_MAX_CONTEXT", "65536");
    const { pressupostCaracters } = await import("@/lib/runpod-llm");
    // 65536 - 12000 - 4000 tokens ≈ 158.000 caràcters: per sota de l'error que donava (53.537 tokens d'entrada)
    expect(pressupostCaracters("RUNPOD", 12_000)).toBeLessThan(160_000);
  });

  it("tradueix l'error de context de vLLM", async () => {
    const { missatgeErrorContext } = await import("@/lib/runpod-llm");
    const err = 'Error del model: vLLM HTTP 400: {"error":{"message":"This model\'s maximum context length is 65536 tokens. However, you requested 12000 output tokens and your prompt contains at least 53537 input tokens"}}';
    expect(missatgeErrorContext(err)).toMatch(/MAX_MODEL_LEN/);
    expect(missatgeErrorContext("altre error")).toBeNull();
  });
});
