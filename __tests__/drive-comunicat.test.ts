import { describe, it, expect } from "vitest";
import {
  planTransition, parseEmbargo, isEmbargoed, normalizeMitja, formatRestant, MAX_EMBARGO_MS,
} from "@/lib/drive-comunicat-core";
import { shareGate, signMitja, verifyMitja, MITJA_COOKIE } from "@/lib/drive-embargo";

const NOW = Date.UTC(2026, 8, 25, 10, 0, 0);
const owner = { isAdmin: false, canEdit: true, canManage: true };
const editor = { isAdmin: false, canEdit: true, canManage: false };
const reader = { isAdmin: false, canEdit: false, canManage: false };
const admin = { isAdmin: true, canEdit: false, canManage: false };

describe("planTransition", () => {
  it("crea un esborrany amb permís d'edició", () => {
    expect(planTransition(null, "ESBORRANY", undefined, editor, NOW)).toMatchObject({ ok: true, to: "ESBORRANY", share: "none" });
    expect(planTransition(null, "ESBORRANY", undefined, reader, NOW)).toMatchObject({ ok: false, status: 403 });
  });

  it("aprovar requereix canManage o admin", () => {
    expect(planTransition("ESBORRANY", "APROVAT", undefined, editor, NOW)).toMatchObject({ ok: false, status: 403 });
    expect(planTransition("ESBORRANY", "APROVAT", undefined, owner, NOW)).toMatchObject({ ok: true, to: "APROVAT" });
    expect(planTransition("ESBORRANY", "APROVAT", undefined, admin, NOW)).toMatchObject({ ok: true });
  });

  it("no permet saltar-se l'aprovació", () => {
    expect(planTransition("ESBORRANY", "PUBLICAT", undefined, owner, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(planTransition("ESBORRANY", "EMBARGAT", new Date(NOW + 1e6).toISOString(), owner, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(planTransition("PUBLICAT", "ESBORRANY", undefined, owner, NOW)).toMatchObject({ ok: false, status: 409 });
  });

  it("embargar exigeix una data futura i crea l'enllaç embargat", () => {
    const fut = new Date(NOW + 3600_000).toISOString();
    const r = planTransition("APROVAT", "EMBARGAT", fut, owner, NOW);
    expect(r).toMatchObject({ ok: true, share: "embargo" });
    if (r.ok) expect(r.embargoFins?.toISOString()).toBe(fut);
    expect(planTransition("APROVAT", "EMBARGAT", new Date(NOW - 1000).toISOString(), owner, NOW)).toMatchObject({ ok: false, status: 400 });
    expect(planTransition("APROVAT", "EMBARGAT", undefined, owner, NOW)).toMatchObject({ ok: false, status: 400 });
    // canviar la data d'un comunicat ja embargat
    expect(planTransition("EMBARGAT", "EMBARGAT", fut, owner, NOW)).toMatchObject({ ok: true, share: "embargo" });
  });

  it("efectes sobre l'enllaç", () => {
    expect(planTransition("APROVAT", "PUBLICAT", undefined, owner, NOW)).toMatchObject({ ok: true, share: "publish" });
    expect(planTransition("EMBARGAT", "APROVAT", undefined, owner, NOW)).toMatchObject({ ok: true, share: "remove" });
    expect(planTransition("PUBLICAT", "RETIRAT", undefined, owner, NOW)).toMatchObject({ ok: true, share: "remove" });
    expect(planTransition("ESBORRANY", "RETIRAT", undefined, owner, NOW)).toMatchObject({ ok: true, share: "none" });
    expect(planTransition("APROVAT", "ESBORRANY", undefined, editor, NOW)).toMatchObject({ ok: true, share: "none" });
  });

  it("estat invàlid", () => {
    expect(planTransition(null, "FOO", undefined, owner, NOW)).toMatchObject({ ok: false, status: 400 });
  });
});

describe("parseEmbargo / isEmbargoed / formatRestant", () => {
  it("límits", () => {
    expect(parseEmbargo("no", NOW).ok).toBe(false);
    expect(parseEmbargo(NOW + MAX_EMBARGO_MS + 1, NOW).ok).toBe(false);
    expect(parseEmbargo(NOW + 60_000, NOW).ok).toBe(true);
  });
  it("isEmbargoed", () => {
    expect(isEmbargoed(null, NOW)).toBe(false);
    expect(isEmbargoed(new Date(NOW + 1), NOW)).toBe(true);
    expect(isEmbargoed(new Date(NOW), NOW)).toBe(false);
  });
  it("formatRestant", () => {
    expect(formatRestant(NOW + 90_061_000, NOW)).toBe("1 d 1 h");
    expect(formatRestant(NOW + 125_000, NOW)).toBe("2 min 5 s");
    expect(formatRestant(NOW - 5, NOW)).toBe("0 s");
  });
});

describe("mitjà", () => {
  it("normalitza", () => {
    expect(normalizeMitja("  La   Vanguardia \n")).toBe("La Vanguardia");
    expect(normalizeMitja("x")).toBeNull();
    expect(normalizeMitja(42)).toBeNull();
    expect(normalizeMitja("a".repeat(200))?.length).toBe(80);
  });

  it("signa i verifica la galeta", () => {
    const tok = signMitja("s1", "Ara", NOW + 1000, "k");
    expect(verifyMitja(tok, "s1", NOW, "k")).toBe("Ara");
    expect(verifyMitja(tok, "s2", NOW, "k")).toBeNull();
    expect(verifyMitja(tok, "s1", NOW + 2000, "k")).toBeNull();
    expect(verifyMitja(tok, "s1", NOW, "altra")).toBeNull();
    const parts = tok.split(".");
    parts[2] = Buffer.from("El Punt", "utf8").toString("base64url");
    expect(verifyMitja(parts.join("."), "s1", NOW, "k")).toBeNull();
  });
});

describe("shareGate", () => {
  const req = (cookie?: string) => new Request("http://x/api/share/t/download", { headers: cookie ? { cookie } : {} });

  it("bloqueja amb 403 mentre dura l'embargament", async () => {
    const res = shareGate(req(), { id: "s", actiuDes: new Date(NOW + 60_000) }, "DOWNLOAD", NOW);
    expect(res?.status).toBe(403);
    expect(await res!.json()).toMatchObject({ code: "EMBARGAT" });
    expect(shareGate(req(), { id: "s", actiuDes: new Date(NOW - 1) }, "DOWNLOAD", NOW)).toBeNull();
    expect(shareGate(req(), { id: "s", actiuDes: null }, "BROWSE", NOW)).toBeNull();
  });

  it("kit amb mitjà obligatori: cal la galeta per descarregar", () => {
    process.env.NEXTAUTH_SECRET = "test-secret";
    const share = { id: "s", actiuDes: null, kitPremsa: true, demanaMitja: true };
    expect(shareGate(req(), share, "ZIP", NOW)?.status).toBe(403);
    expect(shareGate(req(), share, "PREVIEW", NOW)).toBeNull();
    const tok = signMitja("s", "Ara", NOW + 60_000);
    expect(shareGate(req(`${MITJA_COOKIE}=${tok}`), share, "DOWNLOAD", NOW)).toBeNull();
  });
});
