import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// LanguageTool simulat: marca cada «tambe» del text rebut
function ltSimulat(maxMida = Infinity, estat = 200) {
  return vi.fn(async (_url: string, init: { body: string }) => {
    const text = new URLSearchParams(init.body).get("text") ?? "";
    if (text.length > maxMida) return new Response("massa gran", { status: 413 });
    if (estat !== 200) return new Response("error", { status: estat });
    const matches = Array.from(text.matchAll(/tambe/g)).map((m) => ({
      message: "Falta", offset: m.index, length: 5, replacements: [{ value: "també" }],
      rule: { id: "R", issueType: "misspelling", category: { id: "TYPOS" } },
    }));
    return new Response(JSON.stringify({ matches }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

describe("ortografia: servidor (LanguageTool)", () => {
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("API pública: parteix els textos llargs i conserva els offsets", async () => {
    vi.stubEnv("LANGUAGETOOL_URL", "");
    vi.stubEnv("LANGUAGETOOL_PUBLIC_API", "1");
    const fetch = ltSimulat(18_000);
    vi.stubGlobal("fetch", fetch);
    const { revisaText } = await import("@/lib/office/ortografia");
    const para = "Aixo es una frase llarga ".repeat(40) + "tambe\n";
    const text = para.repeat(30); // ~30 KB
    const r = await revisaText(text, "ca");
    expect(r.motor).toBe("languagetool");
    expect(fetch.mock.calls.length).toBeGreaterThan(1);
    expect(r.faltes).toHaveLength(30);
    for (const f of r.faltes) expect(text.slice(f.offset, f.offset + f.length)).toBe("tambe");
  });

  it("un 4xx no desactiva LanguageTool; un 5xx sí (temporalment)", async () => {
    vi.stubEnv("LANGUAGETOOL_URL", "http://lt:8010");
    vi.stubGlobal("fetch", ltSimulat(Infinity, 400));
    const mod = await import("@/lib/office/ortografia");
    expect((await mod.revisaText("tambe", "ca")).motor).toBe("local");
    expect(mod.estatMotor().motor).toBe("languagetool");
    vi.stubGlobal("fetch", ltSimulat(Infinity, 503));
    expect((await mod.revisaText("tambe aqui", "ca")).motor).toBe("local");
    expect(mod.estatMotor().motor).toBe("local");
  });
});
