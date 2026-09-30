import { describe, it, expect } from "vitest";
import {
  IA_MODELS,
  IA_MODEL_DEFECTE,
  esperaRetryAfter,
  iaModelDisponible,
  iaModelId,
  isIaModelId,
  maxTokensPer,
  resolIaModel,
} from "@/lib/ia-models";

describe("catàleg de models d'IA dels decrets", () => {
  it("ids únics, URLs https i clau per proveïdor", () => {
    expect(new Set(IA_MODELS.map((m) => m.id)).size).toBe(IA_MODELS.length);
    for (const m of IA_MODELS) {
      expect(m.baseUrl).toMatch(/^https:\/\//);
      expect(m.urlClau).toMatch(/^https:\/\//);
      expect(m.envKey).toMatch(/_API_KEY$/);
    }
    expect(IA_MODELS[0].id).toBe("gemini-flash");
  });
  it("valida identificadors", () => {
    expect(isIaModelId(IA_MODEL_DEFECTE)).toBe(true);
    expect(isIaModelId("gemini-flash")).toBe(true);
    expect(isIaModelId("gpt-5")).toBe(false);
    expect(isIaModelId(null)).toBe(false);
  });
  it("disponibilitat segons la clau", () => {
    const g = IA_MODELS[0];
    expect(iaModelDisponible(g, {})).toBe(false);
    expect(iaModelDisponible(g, { GEMINI_API_KEY: "  " })).toBe(false);
    expect(iaModelDisponible(g, { GEMINI_API_KEY: "k" })).toBe(true);
  });
  it("resol el model efectiu amb retorn al per defecte", () => {
    expect(resolIaModel(null, { GEMINI_API_KEY: "k" })).toBeNull();
    expect(resolIaModel(IA_MODEL_DEFECTE, { GEMINI_API_KEY: "k" })).toBeNull();
    expect(resolIaModel("gemini-flash", {})).toBeNull(); // sense clau
    expect(resolIaModel("desconegut", { GEMINI_API_KEY: "k" })).toBeNull();
    expect(resolIaModel("gemini-flash", { GEMINI_API_KEY: "k" })?.id).toBe("gemini-flash");
  });
  it("l'id del model es pot sobreescriure per entorn", () => {
    const g = IA_MODELS[0];
    expect(iaModelId(g, {})).toBe("gemini-3.8-flash");
    expect(iaModelId(g, { GEMINI_MODEL: "gemini-3.9-flash" })).toBe("gemini-3.9-flash");
  });
  it("marge de tokens per als models de raonament", () => {
    const groq = IA_MODELS.find((m) => m.proveidor === "groq")!;
    const mistral = IA_MODELS.find((m) => m.proveidor === "mistral")!;
    expect(maxTokensPer(groq, 500)).toBe(4096);
    expect(maxTokensPer(groq, 2048)).toBe(8192);
    expect(maxTokensPer(mistral, 500)).toBe(500);
  });
  it("interpreta Retry-After", () => {
    expect(esperaRetryAfter(null)).toBe(5000);
    expect(esperaRetryAfter("3")).toBe(3000);
    expect(esperaRetryAfter("0")).toBe(1000);
    expect(esperaRetryAfter("600")).toBe(20000);
    const ara = Date.parse("2026-10-01T10:00:00Z");
    expect(esperaRetryAfter("Thu, 01 Oct 2026 10:00:08 GMT", 20000, ara)).toBe(8000);
    expect(esperaRetryAfter("no-sé")).toBe(5000);
  });
});
