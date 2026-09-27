import { describe, it, expect } from "vitest";
import {
  isAprovacio,
  isDriveEstat,
  ordenarInbox,
  parseTascaText,
  parseVenciment,
  posposarFins,
  recordatoriPendent,
  type InboxItem,
} from "@/lib/drive-tasques-core";

const NOW = Date.UTC(2026, 8, 26, 12);
const H = 3600_000;

describe("estats", () => {
  it("valida els estats", () => {
    expect(isDriveEstat("REVISIO")).toBe(true);
    expect(isDriveEstat("revisio")).toBe(false);
    expect(isDriveEstat(null)).toBe(false);
  });
  it("detecta l'aprovació només des de REVISIO", () => {
    expect(isAprovacio("REVISIO", "APROVAT")).toBe(true);
    expect(isAprovacio("ESBORRANY", "APROVAT")).toBe(false);
    expect(isAprovacio(null, "APROVAT")).toBe(false);
    expect(isAprovacio("REVISIO", "ARXIVAT")).toBe(false);
  });
});

describe("validació de tasques", () => {
  it("text", () => {
    expect(parseTascaText("  Revisar   esmenes ")).toBe("Revisar esmenes");
    expect(parseTascaText("")).toBeNull();
    expect(parseTascaText("x".repeat(501))).toBeNull();
    expect(parseTascaText(3)).toBeNull();
  });
  it("venciment", () => {
    expect(parseVenciment(undefined, NOW)).toBeUndefined();
    expect(parseVenciment(null, NOW)).toBeNull();
    expect(parseVenciment("", NOW)).toBeNull();
    expect(parseVenciment("no-data", NOW)).toBe("invalid");
    expect(parseVenciment({}, NOW)).toBe("invalid");
    expect(parseVenciment(new Date(NOW + 10 * 365 * 24 * H).toISOString(), NOW)).toBe("invalid");
    const d = parseVenciment(new Date(NOW + 48 * H).toISOString(), NOW);
    expect(d instanceof Date && d.getTime()).toBe(NOW + 48 * H);
  });
});

describe("recordatoriPendent", () => {
  const base = { fetaAt: null, recordatoriEnviatAt: null, vencudaAvisadaAt: null };
  it("sense venciment o feta → res", () => {
    expect(recordatoriPendent({ ...base, venciment: null }, NOW)).toBeNull();
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW + H), fetaAt: new Date(NOW) }, NOW)).toBeNull();
  });
  it("lluny → res; <24 h → aviat (un cop)", () => {
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW + 30 * H) }, NOW)).toBeNull();
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW + 5 * H) }, NOW)).toBe("aviat");
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW + 5 * H), recordatoriEnviatAt: new Date(NOW) }, NOW)).toBeNull();
  });
  it("vençuda → vencuda (un cop), encara que ja s'hagi enviat el recordatori", () => {
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW - H), recordatoriEnviatAt: new Date(NOW - 20 * H) }, NOW)).toBe("vencuda");
    expect(recordatoriPendent({ ...base, venciment: new Date(NOW - H), vencudaAvisadaAt: new Date(NOW) }, NOW)).toBeNull();
  });
});

describe("safata", () => {
  const item = (key: string, data: string, extra: Partial<InboxItem> = {}): InboxItem => ({
    key, tipus: "notificacio", id: key, nodeId: null, titol: key, detall: null, data, ...extra,
  });
  it("vençudes primer, després per venciment, després per data desc", () => {
    const out = ordenarInbox([
      item("vell", "2026-09-01T00:00:00Z"),
      item("nou", "2026-09-20T00:00:00Z"),
      item("v2", "2026-09-01T00:00:00Z", { venciment: "2026-10-05T00:00:00Z" }),
      item("v1", "2026-09-01T00:00:00Z", { venciment: "2026-10-01T00:00:00Z" }),
      item("venc", "2026-09-01T00:00:00Z", { venciment: "2026-09-02T00:00:00Z", vencuda: true }),
    ]);
    expect(out.map((i) => i.key)).toEqual(["venc", "v1", "v2", "nou", "vell"]);
  });
  it("posposar", () => {
    expect(posposarFins("1d", NOW)?.getTime()).toBe(NOW + 24 * H);
    expect(posposarFins("1w", NOW)?.getTime()).toBe(NOW + 7 * 24 * H);
    expect(posposarFins("2d", NOW)).toBeNull();
  });
});
