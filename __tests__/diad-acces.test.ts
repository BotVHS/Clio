import { describe, expect, it } from "vitest";
import {
  BLOQUEIG_PIN_MS,
  MAX_INTENTS_PIN,
  despresDePinIncorrecte,
  estatAcces,
  generaPin,
  generaToken,
  hashDni,
  hashToken,
  hashUa,
  signaGaleta,
  verificaGaleta,
} from "@/lib/diad-acces-core";

const SECRET = "secret-de-prova-0123456789";

describe("enllaç màgic i PIN", () => {
  it("token de 32 bytes en base64url i hash SHA-256", () => {
    const t = generaToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generaToken()).not.toBe(t);
    expect(hashToken(t)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(t)).toBe(hashToken(t));
  });

  it("PIN de 6 xifres", () => {
    for (let i = 0; i < 50; i++) expect(generaPin()).toMatch(/^\d{6}$/);
  });

  it("bloqueig al cinquè PIN incorrecte", () => {
    const ara = new Date("2027-05-23T07:00:00Z");
    let estat = { intentsFallits: 0, bloquejatFins: null as Date | null };
    for (let i = 1; i < MAX_INTENTS_PIN; i++) {
      estat = despresDePinIncorrecte(estat.intentsFallits, ara);
      expect(estat).toEqual({ intentsFallits: i, bloquejatFins: null });
    }
    estat = despresDePinIncorrecte(estat.intentsFallits, ara);
    expect(estat.intentsFallits).toBe(0);
    expect(estat.bloquejatFins?.getTime()).toBe(ara.getTime() + BLOQUEIG_PIN_MS);
  });

  it("estat de l'accés", () => {
    const ara = new Date("2027-05-23T07:00:00Z");
    const futur = new Date(ara.getTime() + 3600_000);
    const passat = new Date(ara.getTime() - 1000);
    expect(estatAcces({ caducaAt: futur, revocatAt: null, bloquejatFins: null }, ara)).toBe("ACTIU");
    expect(estatAcces({ caducaAt: passat, revocatAt: null, bloquejatFins: null }, ara)).toBe("CADUCAT");
    expect(estatAcces({ caducaAt: futur, revocatAt: passat, bloquejatFins: null }, ara)).toBe("REVOCAT");
    expect(estatAcces({ caducaAt: futur, revocatAt: null, bloquejatFins: futur }, ara)).toBe("BLOQUEJAT");
    expect(estatAcces({ caducaAt: futur, revocatAt: null, bloquejatFins: passat }, ara)).toBe("ACTIU");
  });
});

describe("galeta de sessió clio_diad", () => {
  const ara = Date.parse("2027-05-23T07:00:00Z");
  const exp = ara + 3600_000;
  const sessio = "clx1234567890abcdef";

  it("verifica una galeta vàlida", () => {
    const g = signaGaleta(sessio, exp, SECRET);
    expect(g.startsWith("v1.")).toBe(true);
    expect(verificaGaleta(g, ara, SECRET)).toEqual({ sessioId: sessio, exp });
  });

  it("rebutja galetes caducades, manipulades o d'un altre secret", () => {
    const g = signaGaleta(sessio, exp, SECRET);
    expect(verificaGaleta(g, exp + 1, SECRET)).toBeNull();
    expect(verificaGaleta(g, ara, "un-altre-secret")).toBeNull();
    expect(verificaGaleta(g.replace(sessio, "clx0000000000abcdef"), ara, SECRET)).toBeNull();
    const parts = g.split(".");
    expect(verificaGaleta([parts[0], parts[1], String(exp + 999_999), parts[3]].join("."), ara, SECRET)).toBeNull();
    expect(verificaGaleta("v2." + g.slice(3), ara, SECRET)).toBeNull();
    expect(verificaGaleta("", ara, SECRET)).toBeNull();
    expect(verificaGaleta(null, ara, SECRET)).toBeNull();
    expect(verificaGaleta("x".repeat(400), ara, SECRET)).toBeNull();
  });
});

describe("hash de dades personals", () => {
  it("HMAC determinista i dependent del secret", () => {
    expect(hashDni("12345678Z", SECRET)).toBe(hashDni("12345678Z", SECRET));
    expect(hashDni("12345678Z", SECRET)).not.toBe(hashDni("12345678Z", "altre"));
    expect(hashDni("12345678Z", SECRET)).not.toContain("12345678");
    expect(hashUa(null, SECRET)).toBeNull();
    expect(hashUa("Mozilla/5.0", SECRET)).toHaveLength(22);
  });
});
