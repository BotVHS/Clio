import { describe, it, expect } from "vitest";
import {
  highestPermis,
  parseExpiresAt,
  isExpired,
  parseRecentParams,
  parsePurgeBody,
  isShareTipus,
} from "@/lib/drive-share-management";

const NOW = Date.parse("2026-01-01T00:00:00Z");

describe("highestPermis", () => {
  it("retorna null per a llistes buides o invàlides", () => {
    expect(highestPermis([])).toBeNull();
    expect(highestPermis(["X"])).toBeNull();
  });
  it("tria ESCRIPTURA si n'hi ha", () => {
    expect(highestPermis(["LECTURA", "ESCRIPTURA", "LECTURA"])).toBe("ESCRIPTURA");
    expect(highestPermis(["LECTURA"])).toBe("LECTURA");
  });
});

describe("parseExpiresAt", () => {
  it("null i cadena buida → sense caducitat", () => {
    expect(parseExpiresAt(null, NOW)).toEqual({ ok: true, value: null });
    expect(parseExpiresAt("", NOW)).toEqual({ ok: true, value: null });
  });
  it("rebutja undefined, dates invàlides i passades", () => {
    expect(parseExpiresAt(undefined, NOW).ok).toBe(false);
    expect(parseExpiresAt("no-data", NOW).ok).toBe(false);
    expect(parseExpiresAt("2025-12-31T00:00:00Z", NOW).ok).toBe(false);
    expect(parseExpiresAt(new Date(NOW).toISOString(), NOW).ok).toBe(false);
  });
  it("accepta dates futures", () => {
    const r = parseExpiresAt("2026-02-01T00:00:00Z", NOW);
    expect(r.ok && r.value?.toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });
});

describe("isExpired", () => {
  it("funciona amb null, passat i futur", () => {
    expect(isExpired(null, NOW)).toBe(false);
    expect(isExpired("2025-01-01T00:00:00Z", NOW)).toBe(true);
    expect(isExpired(new Date(NOW + 1000), NOW)).toBe(false);
  });
});

describe("parseRecentParams", () => {
  it("valors per defecte", () => {
    expect(parseRecentParams(new URLSearchParams())).toEqual({ ok: true, value: { before: null, limit: 20 } });
  });
  it("limita el límit a 1..100", () => {
    const hi = parseRecentParams(new URLSearchParams("limit=500"));
    const lo = parseRecentParams(new URLSearchParams("limit=0"));
    expect(hi.ok && hi.value.limit).toBe(100);
    expect(lo.ok && lo.value.limit).toBe(1);
  });
  it("valida before", () => {
    expect(parseRecentParams(new URLSearchParams("before=xx")).ok).toBe(false);
    expect(parseRecentParams(new URLSearchParams("limit=abc")).ok).toBe(false);
    const r = parseRecentParams(new URLSearchParams("before=2026-01-01T00:00:00Z&limit=5"));
    expect(r.ok && r.value.before?.getTime()).toBe(NOW);
  });
});

describe("parsePurgeBody", () => {
  it("rebutja valors invàlids", () => {
    expect(parsePurgeBody(null).ok).toBe(false);
    expect(parsePurgeBody({}).ok).toBe(false);
    expect(parsePurgeBody({ olderThanDays: 0 }).ok).toBe(false);
    expect(parsePurgeBody({ olderThanDays: "abc" }).ok).toBe(false);
  });
  it("accepta números >= 1 i all només si és true", () => {
    expect(parsePurgeBody({ olderThanDays: 30 })).toEqual({ ok: true, value: { olderThanDays: 30, all: false } });
    expect(parsePurgeBody({ olderThanDays: 7.9, all: true })).toEqual({ ok: true, value: { olderThanDays: 7, all: true } });
    expect(parsePurgeBody({ olderThanDays: 7, all: "true" })).toEqual({ ok: true, value: { olderThanDays: 7, all: false } });
  });
});

describe("isShareTipus", () => {
  it("valida tipus", () => {
    expect(isShareTipus("PUBLIC")).toBe(true);
    expect(isShareTipus("GRUP")).toBe(true);
    expect(isShareTipus("public")).toBe(false);
  });
});
