import { afterEach, describe, expect, it, vi } from "vitest";
import { opcionsIA, resolProveidor } from "@/lib/runpod-llm";

const VARS = ["RUNPOD_API_KEY", "RUNPOD_DECRETS_API_KEY", "RUNPOD_DECRETS_ENDPOINT_ID", "ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY", "OLLAMA_API_KEY", "OLLAMA_HOST"];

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

  it("sense cap proveïdor, null", () => {
    entorn({});
    expect(resolProveidor("AUTO")).toBeNull();
  });
});
