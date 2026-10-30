import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { _oblidarEndpointsPausats, decretsLLM, netejaRaonament, parseSortidaLlm, runpodDecretsConfig, xatRunpod, type RunpodLlmConfig } from "@/lib/runpod-llm";

const cfg: RunpodLlmConfig = { apiKey: "rpa_test", endpointId: "endpoint123", model: "Qwen/Qwen3.5-9B" };

type Resposta = { status?: number; body: unknown };

/** fetch simulat: respon en ordre segons el camí (/run, /status, /cancel). */
function mockFetch(rutes: { run?: Resposta; status?: Resposta[]; cancel?: Resposta }) {
  const crides: { url: string; method: string; body: unknown }[] = [];
  let i = 0;
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    crides.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    let r: Resposta;
    if (url.endsWith("/run")) r = rutes.run ?? { body: { id: "job-1", status: "IN_QUEUE" } };
    else if (url.includes("/status/")) r = rutes.status?.[Math.min(i++, (rutes.status?.length ?? 1) - 1)] ?? { body: { status: "IN_QUEUE" } };
    else r = rutes.cancel ?? { body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return crides;
}

const sleep = async () => {};

beforeEach(() => {
  vi.unstubAllGlobals();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("netejaRaonament / parseSortidaLlm", () => {
  it("treu els blocs de raonament", () => {
    expect(netejaRaonament("<think>a\nb</think>\n{\"x\":1}")).toBe('{"x":1}');
    expect(netejaRaonament("raonament orfe</think> resposta")).toBe("resposta");
  });
  it("normalitza la sortida del worker", () => {
    expect(parseSortidaLlm({ content: "hola", usage: { prompt_tokens: 10, completion_tokens: 2 }, model: "m" }, "def")).toEqual({
      content: "hola",
      reasoning: null,
      usage: { promptTokens: 10, completionTokens: 2 },
      model: "m",
      maxModelLen: null,
    });
    expect(parseSortidaLlm({ content: "x", max_model_len: 262144 }, "def").maxModelLen).toBe(262144);
    expect(parseSortidaLlm(["ho", "la"], "def").content).toBe("hola");
    expect(parseSortidaLlm("text", "def").model).toBe("def");
    expect(() => parseSortidaLlm({ error: "CUDA OOM" }, "def")).toThrow(/CUDA OOM/);
    expect(() => parseSortidaLlm(null, "def")).toThrow();
  });
});

describe("runpodDecretsConfig", () => {
  it("cal clau i endpoint vàlid", () => {
    vi.stubEnv("RUNPOD_API_KEY", "k");
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "");
    expect(runpodDecretsConfig()).toBeNull();
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "abc/../x");
    expect(runpodDecretsConfig()).toBeNull();
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "abc123");
    vi.stubEnv("RUNPOD_DECRETS_MODEL", "");
    expect(runpodDecretsConfig()).toEqual({ apiKey: "k", endpointId: "abc123", model: "Qwen/Qwen3.5-9B" });
  });
});

describe("xatRunpod", () => {
  it("envia la feina i en fa el seguiment fins que acaba", async () => {
    const crides = mockFetch({
      status: [
        { body: { id: "job-1", status: "IN_QUEUE" } },
        { body: { id: "job-1", status: "IN_PROGRESS" } },
        { body: { id: "job-1", status: "COMPLETED", output: { content: "<think>x</think>{\"ok\":true}", usage: { prompt_tokens: 5, completion_tokens: 3 }, model: "Qwen/Qwen3.5-9B" } } },
      ],
    });
    const r = await xatRunpod(cfg, { messages: [{ role: "user", content: "hola" }], json: true, temperature: 0.2, maxTokens: 100 }, { sleep });
    expect(r.content).toBe('{"ok":true}');
    expect(r.usage).toEqual({ promptTokens: 5, completionTokens: 3 });
    const run = crides[0];
    expect(run.url).toMatch(/endpoint123\/run$/);
    expect(run.body).toMatchObject({
      input: { messages: [{ role: "user", content: "hola" }], max_tokens: 100, temperature: 0.2, enable_thinking: false, response_format: { type: "json_object" } },
      policy: { executionTimeout: expect.any(Number), ttl: expect.any(Number) },
    });
    expect(crides.filter((c) => c.url.includes("/status/"))).toHaveLength(3);
    expect(crides.some((c) => c.url.includes("/cancel/"))).toBe(false);
  });

  it("cancel·la la feina si se supera el temps màxim", async () => {
    const crides = mockFetch({ status: [{ body: { status: "IN_QUEUE" } }] });
    let t = 0;
    const now = () => t;
    const sleepAvanca = async () => {
      t += 60_000;
    };
    await expect(xatRunpod(cfg, { messages: [{ role: "user", content: "x" }] }, { timeoutMs: 120_000, sleep: sleepAvanca, now })).rejects.toThrow(/no ha respost/);
    expect(crides.some((c) => c.url.includes("/cancel/job-1"))).toBe(true);
  });

  it("propaga l'error d'una feina fallida sense cancel·lar-la", async () => {
    const crides = mockFetch({ status: [{ body: { status: "FAILED", error: "out of memory" } }] });
    await expect(xatRunpod(cfg, { messages: [{ role: "user", content: "x" }] }, { sleep })).rejects.toThrow(/failed.*out of memory/);
    expect(crides.some((c) => c.url.includes("/cancel/"))).toBe(false);
  });

  it("endpoint pausat: missatge clar i no torna a cridar RunPod durant un minut", async () => {
    _oblidarEndpointsPausats();
    const crides = mockFetch({ run: { status: 409, body: { status: 409, title: "Conflict", detail: "Endpoint is paused (max_workers=0).", code: "ENDPOINT_PAUSED" } } });
    await expect(xatRunpod(cfg, { messages: [{ role: "user", content: "x" }] }, { sleep })).rejects.toThrow(/està pausat \(Max workers = 0\)/);
    await expect(xatRunpod(cfg, { messages: [{ role: "user", content: "y" }] }, { sleep })).rejects.toMatchObject({ codi: "ENDPOINT_PAUSED" });
    expect(crides.filter((c) => c.url.endsWith("/run"))).toHaveLength(1);
    _oblidarEndpointsPausats();
  });

  it("tolera errors de xarxa puntuals en el seguiment", async () => {
    let n = 0;
    const fn = vi.fn(async (url: string) => {
      if (url.endsWith("/run")) return new Response(JSON.stringify({ id: "job-2" }));
      if (url.includes("/status/") && n++ < 2) throw new TypeError("fetch failed");
      return new Response(JSON.stringify({ status: "COMPLETED", output: { content: "ok" } }));
    });
    vi.stubGlobal("fetch", fn);
    const r = await xatRunpod(cfg, { messages: [{ role: "user", content: "x" }] }, { sleep });
    expect(r.content).toBe("ok");
  });
});

describe("decretsLLM", () => {
  it("fa servir RunPod si està configurat", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "k");
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "abc123");
    mockFetch({ status: [{ body: { status: "COMPLETED", output: { content: "resposta", model: "Qwen/Qwen3.5-9B" } } }] });
    // El primer seguiment espera 1,5 s: temporitzadors simulats
    vi.useFakeTimers();
    const p = decretsLLM("sys", "usr", { json: true });
    await vi.advanceTimersByTimeAsync(2000);
    const r = await p;
    vi.useRealTimers();
    expect(r).toMatchObject({ text: "resposta", proveidor: "runpod", model: "Qwen/Qwen3.5-9B" });
  });

  it("sense RunPod ni cap proveïdor, falla", async () => {
    vi.stubEnv("RUNPOD_API_KEY", "");
    vi.stubEnv("RUNPOD_DECRETS_ENDPOINT_ID", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("OLLAMA_API_KEY", "");
    vi.stubEnv("OLLAMA_HOST", "");
    await expect(decretsLLM("s", "u")).rejects.toThrow(/proveïdor/);
  });
});
