import { describe, it, expect } from "vitest";
import {
  newTraceId, isValidTraceId, normalizeTraceId, findTraceIds, mergeCandidates, toWinAnsi,
  buildWatermarkLine, watermarkKind, decideWatermark, hashIp,
} from "@/lib/drive-watermark-core";

describe("drive-watermark-core", () => {
  it("genera identificadors base32 de 10 caràcters", () => {
    const ids = new Set(Array.from({ length: 200 }, newTraceId));
    expect(ids.size).toBe(200);
    ids.forEach((id) => expect(isValidTraceId(id)).toBe(true));
    expect(isValidTraceId("ABCDEFGH1J")).toBe(false); // "1" no és base32
    expect(isValidTraceId("abcdefghij")).toBe(false);
  });

  it("normalitza entrades manuals", () => {
    expect(normalizeTraceId("#k3j7 q2mz 4a")).toBe("K3J7Q2MZ4A");
    expect(normalizeTraceId("CLIO-TRACE:K3J7Q2MZ4A")).toBe("K3J7Q2MZ4A");
    expect(normalizeTraceId("massa curt")).toBeNull();
    expect(normalizeTraceId(42)).toBeNull();
  });

  it("troba marcadors i identificadors visibles", () => {
    const text = "bla CLIO-TRACE:AAAAABBBBB i també #CCCCCDDDDD · #AAAAABBBBB i #TOOLONGIDXX";
    const found = findTraceIds(text, "metadata");
    expect(found).toEqual([
      { traceId: "AAAAABBBBB", source: "metadata" },
      { traceId: "CCCCCDDDDD", source: "visible-text" },
    ]);
    expect(mergeCandidates(found, [{ traceId: "CCCCCDDDDD", source: "raw" }, { traceId: "EEEEEFFFFF", source: "raw" }]))
      .toHaveLength(3);
  });

  it("text WinAnsi conserva el català", () => {
    expect(toWinAnsi("Núria Puig·l·là Ŀl ç")).toBe("Núria Puig·l·là L·l ç");
    expect(toWinAnsi("Łukasz 😀")).toBe("?ukasz ?");
  });

  it("línia visible", () => {
    const line = buildWatermarkLine({
      nom: "Joan Garcia", email: "joan@exemple.cat", ip: "1.2.3.4",
      date: new Date("2026-09-25T12:03:00Z"), traceId: "K3J7Q2MZ4A",
    });
    expect(line).toBe("Joan Garcia · joan@exemple.cat · 25/09/2026 14:03 · 1.2.3.4 · #K3J7Q2MZ4A");
    const anon = buildWatermarkLine({ nom: "Enllaç públic", date: new Date(), traceId: "K3J7Q2MZ4A" });
    expect(anon.startsWith("Enllaç públic · ")).toBe(true);
    expect(anon.endsWith(" · #K3J7Q2MZ4A")).toBe(true);
  });

  it("tipus suportats", () => {
    expect(watermarkKind("application/pdf")).toBe("pdf");
    expect(watermarkKind("image/png")).toBe("image");
    expect(watermarkKind("IMAGE/JPEG")).toBe("image");
    expect(watermarkKind("image/gif")).toBeNull();
    expect(watermarkKind("video/mp4")).toBeNull();
    expect(watermarkKind(null)).toBeNull();
  });

  it("política", () => {
    expect(decideWatermark({ inheritedFlag: true }, {})).toBe(true);
    expect(decideWatermark({ inheritedFlag: false }, {})).toBe(false);
    expect(decideWatermark({ inheritedFlag: false, publicShare: true }, {})).toBe(false);
    expect(decideWatermark({ inheritedFlag: false, publicShare: true }, { DRIVE_WATERMARK_PUBLIC_SHARES: "1" })).toBe(true);
    expect(decideWatermark({ inheritedFlag: false, publicShare: false }, { DRIVE_WATERMARK_PUBLIC_SHARES: "1" })).toBe(false);
    expect(decideWatermark({ inheritedFlag: false, pluginVotes: [false, true] }, {})).toBe(true);
  });

  it("hash d'IP estable i sense la IP en clar", () => {
    const h = hashIp("83.45.12.9", "s");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(hashIp(" 83.45.12.9 ", "s"));
    expect(h).not.toBe(hashIp("83.45.12.9", "t"));
    expect(hashIp(null)).toBeNull();
  });
});
