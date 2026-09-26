import { describe, it, expect } from "vitest";
import { canTransition, esNomesLectura, parseTramitInput } from "@/lib/drive-tramit-core";
import { normalizeTram } from "@/lib/parlament-refs";

describe("parseTramitInput", () => {
  it("valida i normalitza", () => {
    const r = parseTramitInput({ tipus: "MOCIO", estat: "ESBORRANY", numTram: "302-12/15", dataRegistre: "2026-09-25", legislatura: "15", numRegistre: " 12345 " }, normalizeTram);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.numTram).toBe("302-00012/15");
      expect(r.value.numRegistre).toBe("12345");
      expect(r.value.dataRegistre?.toISOString().slice(0, 10)).toBe("2026-09-25");
      expect(r.value.comissioId).toBeNull();
    }
  });
  it("rebutja valors invàlids", () => {
    expect(parseTramitInput({ tipus: "X", estat: "ESBORRANY" }, normalizeTram).ok).toBe(false);
    expect(parseTramitInput({ tipus: "MOCIO", estat: "NO" }, normalizeTram).ok).toBe(false);
    expect(parseTramitInput({ tipus: "MOCIO", estat: "ESBORRANY", numTram: "abc" }, normalizeTram).ok).toBe(false);
    expect(parseTramitInput({ tipus: "MOCIO", estat: "ESBORRANY", dataRegistre: "no-data" }, normalizeTram).ok).toBe(false);
    expect(parseTramitInput({ tipus: "MOCIO", estat: "ESBORRANY", comissioId: "a b" }, normalizeTram).ok).toBe(false);
    expect(parseTramitInput(null, normalizeTram).ok).toBe(false);
  });
});

describe("transicions", () => {
  it("només admin reobre un document registrat", () => {
    expect(esNomesLectura("REGISTRAT")).toBe(true);
    expect(esNomesLectura("ESBORRANY")).toBe(false);
    expect(canTransition("REGISTRAT", "ESBORRANY", false)).toBe(false);
    expect(canTransition("REGISTRAT", "ESBORRANY", true)).toBe(true);
    expect(canTransition("REGISTRAT", "TRAMITAT", false)).toBe(true);
    expect(canTransition("ESBORRANY", "REGISTRAT", false)).toBe(true);
    expect(canTransition(null, "REGISTRAT", false)).toBe(true);
  });
});
