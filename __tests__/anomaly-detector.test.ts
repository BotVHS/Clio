import { describe, it, expect } from "vitest";
import {
  anomalyConfig,
  evaluateRules,
  ipPrefix,
  uaFamily,
  isNightHour,
  localParts,
  shouldAutoRevoke,
  type AnomalyEvent,
  type Baseline,
} from "../lib/anomaly-detector-core";
import { filterPurgeableRows, parseRetencioBody, pickExpired, driveAuditRetentionDays } from "../lib/drive-retencio-core";

const cfg = anomalyConfig({});
const NOW = new Date("2026-09-25T12:00:00Z"); // 14:00 a Madrid
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";

function ev(p: Partial<AnomalyEvent>): AnomalyEvent {
  return {
    timestamp: new Date(NOW.getTime() - 60_000), userId: "u1", action: "DRIVE_FILE_DOWNLOAD", outcome: "SUCCESS",
    resourceId: null, details: null, ipAddress: "10.0.0.5", userAgent: CHROME, bytes: null, ...p,
  };
}

describe("anomaly-detector-core — utilitats", () => {
  it("ipPrefix", () => {
    expect(ipPrefix("192.168.1.77")).toBe("192.168.1.0/24");
    expect(ipPrefix("::ffff:10.1.2.3")).toBe("10.1.2.0/24");
    expect(ipPrefix("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::/48");
    expect(ipPrefix("2001:db8::1")).toBe("2001:db8:0::/48");
    expect(ipPrefix("unknown")).toBeNull();
    expect(ipPrefix(null)).toBeNull();
  });
  it("uaFamily", () => {
    expect(uaFamily(CHROME)).toBe("Chrome/Windows");
    expect(uaFamily("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605 Version/17 Safari/605")).toBe("Safari/macOS");
    expect(uaFamily("Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0")).toBe("Firefox/Linux");
    expect(uaFamily("curl/8.4.0")).toBe("eina:curl");
    expect(uaFamily("python-requests/2.31")).toBe("eina:python");
  });
  it("hora local de Madrid i franja nocturna", () => {
    expect(localParts(new Date("2026-01-15T22:30:00Z"), "Europe/Madrid").hour).toBe(23); // CET
    expect(localParts(new Date("2026-07-15T21:30:00Z"), "Europe/Madrid").hour).toBe(23); // CEST
    expect(isNightHour(23, 23, 7)).toBe(true);
    expect(isNightHour(3, 23, 7)).toBe(true);
    expect(isNightHour(7, 23, 7)).toBe(false);
    expect(isNightHour(14, 23, 7)).toBe(false);
  });
});

describe("anomaly-detector-core — regles", () => {
  it("descàrregues massives per nombre de fitxers (ZIP compta els fitxers)", () => {
    const events = [ev({ details: { zip: true, count: 40 } }), ...Array.from({ length: 11 }, (_, i) => ev({ resourceId: `n${i}` }))];
    const out = evaluateRules(events, new Map(), cfg, NOW);
    const a = out.find((x) => x.regla === "DESCARREGUES_MASSIVES")!;
    expect(a).toBeTruthy();
    expect(a.detalls.fitxers).toBe(51);
    expect(a.severitat).toBe("ERROR");
    expect(a.dedupeKey).toBe("DESCARREGUES_MASSIVES:u1:2026-09-25T12");
  });
  it("descàrregues massives per MB i CRITICAL a 3x", () => {
    const events = Array.from({ length: 4 }, (_, i) => ev({ resourceId: `n${i}`, bytes: 400 * 1024 * 1024 }));
    const a = evaluateRules(events, new Map(), cfg, NOW).find((x) => x.regla === "DESCARREGUES_MASSIVES")!;
    expect(a.severitat).toBe("CRITICAL");
    expect(shouldAutoRevoke(a, {})).toBe(false);
    expect(shouldAutoRevoke(a, { ANOMALY_AUTO_REVOKE_SESSIONS: "1" })).toBe(true);
  });
  it("ignora descàrregues fora de la finestra, fallides o per sota del llindar", () => {
    const events = [
      ...Array.from({ length: 60 }, () => ev({ timestamp: new Date(NOW.getTime() - 20 * 60_000) })),
      ...Array.from({ length: 60 }, () => ev({ outcome: "FAILURE" })),
      ...Array.from({ length: 50 }, () => ev({})),
    ];
    expect(evaluateRules(events, new Map(), cfg, NOW).filter((x) => x.regla === "DESCARREGUES_MASSIVES")).toHaveLength(0);
  });
  it("accés fora d'horari a molts fitxers", () => {
    const night = new Date("2026-09-25T00:30:00Z"); // 02:30 Madrid
    const events = Array.from({ length: 25 }, (_, i) =>
      ev({ action: "DRIVE_NODE_VIEW", resourceId: `f${i}`, timestamp: new Date(night.getTime() - i * 60_000) })
    );
    const a = evaluateRules(events, new Map(), cfg, night).find((x) => x.regla === "ACCES_FORA_HORARI")!;
    expect(a.detalls.fitxers).toBe(25);
    expect(a.dedupeKey).toBe("ACCES_FORA_HORARI:u1:2026-09-24");
    // De dia no
    const day = events.map((e) => ({ ...e, timestamp: new Date(e.timestamp.getTime() + 10 * 3_600_000) }));
    expect(evaluateRules(day, new Map(), cfg, new Date(night.getTime() + 10 * 3_600_000)).some((x) => x.regla === "ACCES_FORA_HORARI")).toBe(false);
  });
  it("IP i agent nous respecte de l'historial (i res sense historial)", () => {
    const base: Baseline = { prefixes: new Set(["10.0.0.0/24"]), families: new Set(["Chrome/Windows"]) };
    const events = [ev({ ipAddress: "10.0.0.9" }), ev({ ipAddress: "85.1.2.3", userAgent: "curl/8.0" }), ev({ ipAddress: "85.1.2.4" })];
    const out = evaluateRules(events, new Map([["u1", base]]), cfg, NOW);
    const ip = out.filter((x) => x.regla === "IP_NOVA");
    expect(ip).toHaveLength(1);
    expect(ip[0].dedupeKey).toBe("IP_NOVA:u1:85.1.2.0/24");
    const ua = out.filter((x) => x.regla === "AGENT_NOU");
    expect(ua).toHaveLength(1);
    expect(ua[0].severitat).toBe("ERROR");
    expect(evaluateRules(events, new Map(), cfg, NOW).some((x) => x.regla === "IP_NOVA")).toBe(false);
  });
  it("ràfega d'intents fallits a enllaços per IP i per enllaç", () => {
    const events = Array.from({ length: 20 }, (_, i) =>
      ev({ userId: null, action: "DRIVE_SHARE_ACCESS_FAILED", outcome: "FAILURE", ipAddress: "6.6.6.6", resourceId: i % 2 ? "nodeA" : null })
    );
    const out = evaluateRules(events, new Map(), cfg, NOW).filter((x) => x.regla === "FALLADES_ENLLAC");
    expect(out).toHaveLength(1);
    expect(out[0].detalls.ip).toBe("6.6.6.6");
    expect(out[0].userId).toBeNull();
  });
  it("configuració per entorn", () => {
    const c = anomalyConfig({ ANOMALY_DOWNLOAD_MAX_FILES: "5", ANOMALY_DOWNLOAD_MAX_MB: "x" });
    expect(c.downloadMaxFiles).toBe(5);
    expect(c.downloadMaxMb).toBe(500);
  });
});

describe("drive-retencio-core", () => {
  const rows = [
    { id: "root", parentId: null },
    { id: "a", parentId: "root" },
    { id: "a1", parentId: "a" },
    { id: "b", parentId: "root" },
    { id: "b1", parentId: "b" },
  ];
  it("no purga els retinguts, els seus descendents ni els avantpassats", () => {
    expect(filterPurgeableRows(rows, new Set(["a"])).map((r) => r.id).sort()).toEqual(["b", "b1"]);
    expect(filterPurgeableRows(rows, new Set()).length).toBe(5);
    expect(filterPurgeableRows(rows, new Set(["b1"])).map((r) => r.id).sort()).toEqual(["a", "a1"]);
  });
  it("valida el cos", () => {
    expect(parseRetencioBody({ legalHold: true }).ok).toBe(false);
    expect(parseRetencioBody({ legalHold: true, holdMotiu: " Jutjat 3 " })).toEqual({ ok: true, value: { legalHold: true, holdMotiu: "Jutjat 3" } });
    expect(parseRetencioBody({ eliminarDespresDies: 0 }).ok).toBe(false);
    expect(parseRetencioBody({ eliminarDespresDies: 1.5 }).ok).toBe(false);
    expect(parseRetencioBody({ eliminarDespresDies: null }).ok).toBe(true);
    expect(parseRetencioBody({}).ok).toBe(false);
  });
  it("fitxers caducats", () => {
    const now = new Date("2026-09-25T00:00:00Z");
    const out = pickExpired([
      { id: "x", tipus: "FITXER", createdAt: new Date("2026-09-01T00:00:00Z"), root: "r", dies: 10 },
      { id: "y", tipus: "FITXER", createdAt: new Date("2026-09-20T00:00:00Z"), root: "r", dies: 10 },
      { id: "z", tipus: "CARPETA", createdAt: new Date("2020-01-01T00:00:00Z"), root: "r", dies: 10 },
    ], now);
    expect(out.map((r) => r.id)).toEqual(["x"]);
  });
  it("retenció d'auditoria DRIVE_*", () => {
    expect(driveAuditRetentionDays({})).toBe(730);
    expect(driveAuditRetentionDays({ AUDIT_LOG_DRIVE_RETENTION_DAYS: "100" })).toBe(100);
  });
});
