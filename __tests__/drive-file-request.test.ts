import { describe, it, expect } from "vitest";
import {
  parseFileRequestConfig,
  parseUploaderInfo,
  uploadSubfolderName,
  checkFileRequestLimits,
  isAllowedOrigin,
  serializeShare,
  stripControlChars,
  MAX_BYTES_LIMIT,
  MISSATGE_MAX_LENGTH,
} from "@/lib/drive-file-request";
import {
  signUploadGrant,
  verifyUploadGrant,
  passwordFingerprint,
  hashIp,
  fileRequestSessionOwner,
  fileRequestSessionPrefix,
} from "@/lib/drive-file-request-crypto";

const NOW = Date.parse("2026-01-01T00:00:00Z");
const SECRET = "x".repeat(40);

describe("parseFileRequestConfig", () => {
  it("accepta un cos buit (sense límits ni contrasenya)", () => {
    const r = parseFileRequestConfig({}, NOW);
    expect(r).toEqual({
      ok: true,
      value: { password: undefined, maxBytes: null, maxFitxers: null, missatge: null, expiresAt: null },
    });
  });

  it("normalitza límits, missatge i caducitat", () => {
    const r = parseFileRequestConfig(
      { maxBytes: "1048576", maxFitxers: 5, missatge: "  Hola\nmón\u0000  ", expiresAt: "2026-02-01T00:00:00Z", password: "secret1" },
      NOW
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.maxBytes).toBe(BigInt(1048576));
    expect(r.value.maxFitxers).toBe(5);
    expect(r.value.missatge).toBe("Hola\nmón");
    expect(r.value.expiresAt?.toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(r.value.password).toBe("secret1");
  });

  it("password null o buida → treure la contrasenya", () => {
    const a = parseFileRequestConfig({ password: null }, NOW);
    const b = parseFileRequestConfig({ password: "" }, NOW);
    expect(a.ok && a.value.password).toBeNull();
    expect(b.ok && b.value.password).toBeNull();
  });

  it("rebutja contrasenyes curtes, llargues o de tipus incorrecte", () => {
    expect(parseFileRequestConfig({ password: "abc" }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ password: "a".repeat(129) }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ password: 123456 }, NOW).ok).toBe(false);
  });

  it("rebutja límits no vàlids", () => {
    for (const v of [0, -1, 1.5, "abc", "1e9", NaN, Infinity, {}, MAX_BYTES_LIMIT + 1]) {
      expect(parseFileRequestConfig({ maxBytes: v }, NOW).ok).toBe(false);
    }
    expect(parseFileRequestConfig({ maxFitxers: 10_001 }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ maxFitxers: 0 }, NOW).ok).toBe(false);
  });

  it("rebutja missatges massa llargs i caducitats passades", () => {
    expect(parseFileRequestConfig({ missatge: "a".repeat(MISSATGE_MAX_LENGTH + 1) }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ missatge: 5 }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ expiresAt: "2025-01-01T00:00:00Z" }, NOW).ok).toBe(false);
    expect(parseFileRequestConfig({ expiresAt: "no-date" }, NOW).ok).toBe(false);
  });

  it("rebutja cossos que no són objectes", () => {
    expect(parseFileRequestConfig(null, NOW).ok).toBe(false);
    expect(parseFileRequestConfig("x", NOW).ok).toBe(false);
  });
});

describe("parseUploaderInfo", () => {
  it("tots dos camps són opcionals", () => {
    expect(parseUploaderInfo(undefined, undefined)).toEqual({ ok: true, value: { nom: null, email: null } });
    expect(parseUploaderInfo("", "")).toEqual({ ok: true, value: { nom: null, email: null } });
  });

  it("normalitza nom i email", () => {
    const r = parseUploaderInfo("  Anna \u0007 Puig  ", " Anna.Puig@Exemple.CAT ");
    expect(r).toEqual({ ok: true, value: { nom: "Anna Puig", email: "anna.puig@exemple.cat" } });
  });

  it("rebutja emails no vàlids o amb injeccions", () => {
    for (const e of ["no-arroba", "a@b", "a b@c.cat", "<x>@y.cat", "a@b.cat\r\nBcc: z@z.cat", `${"a".repeat(250)}@b.cat`, 5]) {
      expect(parseUploaderInfo(null, e).ok).toBe(false);
    }
  });

  it("rebutja noms massa llargs o que no són text", () => {
    expect(parseUploaderInfo("a".repeat(81), null).ok).toBe(false);
    expect(parseUploaderInfo({}, null).ok).toBe(false);
  });
});

describe("uploadSubfolderName", () => {
  it("sense nom → directament a la carpeta", () => {
    expect(uploadSubfolderName(null)).toBeNull();
    expect(uploadSubfolderName("")).toBeNull();
    expect(uploadSubfolderName("  ...  ")).toBeNull();
  });

  it("\"Pujades de <nom>\" amb el nom sanititzat", () => {
    expect(uploadSubfolderName("Anna Puig")).toBe("Pujades de Anna Puig");
    expect(uploadSubfolderName("../../etc/passwd")).toBe("Pujades de .. .. etc passwd");
    expect(uploadSubfolderName("a/b\\c:d*e?f\"g<h>i|j")).toBe("Pujades de a b c d e f g h i j");
    expect(uploadSubfolderName("nom.")).toBe("Pujades de nom");
    expect(uploadSubfolderName("x‮evil")).toBe("Pujades de xevil");
  });

  it("limita la longitud", () => {
    const n = uploadSubfolderName("a".repeat(500));
    expect(n).not.toBeNull();
    expect(n!.length).toBeLessThanOrEqual("Pujades de ".length + 80);
  });
});

describe("checkFileRequestLimits", () => {
  const base = { maxBytes: null, maxFitxers: null, usos: 0, bytesRebuts: BigInt(0), pendingFiles: 0, pendingBytes: 0 };

  it("sense límits sempre accepta", () => {
    expect(checkFileRequestLimits(base, 10 ** 12)).toBeNull();
  });

  it("compta fitxers rebuts i en curs", () => {
    expect(checkFileRequestLimits({ ...base, maxFitxers: 3, usos: 2 }, 1)).toBeNull();
    expect(checkFileRequestLimits({ ...base, maxFitxers: 3, usos: 2, pendingFiles: 1 }, 1)).toMatch(/nombre màxim/);
    expect(checkFileRequestLimits({ ...base, maxFitxers: 3, usos: 3 }, 1)).toMatch(/nombre màxim/);
  });

  it("compta bytes rebuts i en curs (límit inclusiu)", () => {
    expect(checkFileRequestLimits({ ...base, maxBytes: BigInt(100), bytesRebuts: BigInt(50), pendingBytes: 20 }, 30)).toBeNull();
    expect(checkFileRequestLimits({ ...base, maxBytes: BigInt(100), bytesRebuts: BigInt(50), pendingBytes: 20 }, 31)).toMatch(/espai/);
  });
});

describe("isAllowedOrigin", () => {
  const hosts = ["clio.example.cat"];

  it("accepta POST del mateix origen", () => {
    expect(isAllowedOrigin({ method: "POST", origin: "https://clio.example.cat", secFetchSite: "same-origin", allowedHosts: hosts })).toBe(true);
    expect(isAllowedOrigin({ method: "PUT", origin: "https://CLIO.example.cat", secFetchSite: null, allowedHosts: hosts })).toBe(true);
  });

  it("rebutja orígens aliens, subdominis, 'null' i protocols estranys", () => {
    expect(isAllowedOrigin({ method: "POST", origin: "https://evil.cat", secFetchSite: null, allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "POST", origin: "https://clio.example.cat.evil.cat", secFetchSite: null, allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "POST", origin: "null", secFetchSite: null, allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "POST", origin: "file://clio.example.cat", secFetchSite: null, allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "POST", origin: "not a url", secFetchSite: null, allowedHosts: hosts })).toBe(false);
  });

  it("exigeix Origin en mètodes que canvien estat", () => {
    expect(isAllowedOrigin({ method: "POST", origin: null, secFetchSite: null, allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "DELETE", origin: null, secFetchSite: "same-origin", allowedHosts: hosts })).toBe(false);
  });

  it("GET sense Origin és vàlid, però no si ve d'un altre lloc", () => {
    expect(isAllowedOrigin({ method: "GET", origin: null, secFetchSite: null, allowedHosts: hosts })).toBe(true);
    expect(isAllowedOrigin({ method: "GET", origin: null, secFetchSite: "same-origin", allowedHosts: hosts })).toBe(true);
    expect(isAllowedOrigin({ method: "GET", origin: null, secFetchSite: "cross-site", allowedHosts: hosts })).toBe(false);
  });

  it("Sec-Fetch-Site cross-site o same-site sempre es rebutja", () => {
    expect(isAllowedOrigin({ method: "POST", origin: "https://clio.example.cat", secFetchSite: "cross-site", allowedHosts: hosts })).toBe(false);
    expect(isAllowedOrigin({ method: "POST", origin: "https://clio.example.cat", secFetchSite: "same-site", allowedHosts: hosts })).toBe(false);
  });

  it("sense hosts permesos no accepta res", () => {
    expect(isAllowedOrigin({ method: "POST", origin: "https://clio.example.cat", secFetchSite: null, allowedHosts: [null, undefined, ""] })).toBe(false);
  });
});

describe("serializeShare", () => {
  it("converteix BigInt a text i no exposa mai passwordHash", () => {
    const out = serializeShare({ id: "s1", maxBytes: BigInt(10), bytesRebuts: BigInt(0), passwordHash: "$2a$12$abc", usos: 1 });
    expect(out).toEqual({ id: "s1", maxBytes: "10", bytesRebuts: "0", usos: 1, hasPassword: true });
    expect(JSON.stringify(out)).not.toContain("$2a$");
  });

  it("hasPassword false si no n'hi ha; sense el camp, no s'afegeix", () => {
    expect(serializeShare({ id: "s", passwordHash: null })).toEqual({ id: "s", hasPassword: false });
    expect(serializeShare({ id: "s" })).toEqual({ id: "s" });
  });
});

describe("stripControlChars", () => {
  it("conserva salts de línia només en mode multilínia", () => {
    expect(stripControlChars("a\nb\u0000c")).toBe("abc");
    expect(stripControlChars("a\nb\u0000c", true)).toBe("a\nbc");
  });
});

describe("galeta de contrasenya (grant)", () => {
  const fp = passwordFingerprint("$2a$12$hash");
  const exp = NOW + 60_000;

  it("verifica una galeta vàlida", () => {
    const t = signUploadGrant("share1", fp, exp, SECRET);
    expect(verifyUploadGrant(t, "share1", fp, SECRET, NOW)).toBe(true);
  });

  it("rebutja galetes caducades, d'una altra compartició o amb una altra contrasenya", () => {
    const t = signUploadGrant("share1", fp, exp, SECRET);
    expect(verifyUploadGrant(t, "share1", fp, SECRET, exp)).toBe(false);
    expect(verifyUploadGrant(t, "share2", fp, SECRET, NOW)).toBe(false);
    expect(verifyUploadGrant(t, "share1", passwordFingerprint("$2a$12$altre"), SECRET, NOW)).toBe(false);
    expect(verifyUploadGrant(t, "share1", fp, "y".repeat(40), NOW)).toBe(false);
  });

  it("rebutja galetes manipulades o mal formades", () => {
    const t = signUploadGrant("share1", fp, exp, SECRET);
    const [v, , mac] = t.split(".");
    expect(verifyUploadGrant(`${v}.${exp + 1_000_000}.${mac}`, "share1", fp, SECRET, NOW)).toBe(false);
    expect(verifyUploadGrant(t.slice(0, -2) + "AA", "share1", fp, SECRET, NOW)).toBe(false);
    for (const bad of [null, undefined, "", "v1", "v2.1.x", `v1.abc.${mac}`, "x".repeat(300)]) {
      expect(verifyUploadGrant(bad, "share1", fp, SECRET, NOW)).toBe(false);
    }
  });

  it("l'empremta canvia amb el hash i és constant sense contrasenya", () => {
    expect(passwordFingerprint("a")).not.toBe(passwordFingerprint("b"));
    expect(passwordFingerprint(null)).toBe("-");
  });
});

describe("sessions lligades a compartició + IP", () => {
  it("el hash d'IP és estable, depèn del secret i no conté la IP", () => {
    const h = hashIp("1.2.3.4", SECRET);
    expect(h).toBe(hashIp("1.2.3.4", SECRET));
    expect(h).not.toBe(hashIp("1.2.3.5", SECRET));
    expect(h).not.toBe(hashIp("1.2.3.4", "z".repeat(40)));
    expect(h).not.toContain("1.2.3.4");
    expect(h).toMatch(/^[0-9a-f]{32}$/);
  });

  it("el propietari de la sessió comença pel prefix de la compartició", () => {
    const owner = fileRequestSessionOwner("share1", "abc");
    expect(owner.startsWith(fileRequestSessionPrefix("share1"))).toBe(true);
    expect(owner.startsWith(fileRequestSessionPrefix("share"))).toBe(false);
  });
});
