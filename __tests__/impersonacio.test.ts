import { describe, it, expect } from "vitest";
import {
  accioBloquejadaEnImpersonacio, caducitatImpersonacio, impersonacioVigent, IMPERSONACIO_DURADA_MS,
  minutsRestants, RUTA_IMPERSONACIO, sincronitzaImpersonacio, usuariEfectiu, validaIniciImpersonacio,
  type ImpersonacioToken,
} from "@/lib/impersonacio";

const NOW = 1_800_000_000_000;

function imp(over: Partial<ImpersonacioToken> = {}): ImpersonacioToken {
  return {
    targetId: "u-target", targetName: "Anna", targetEmail: "anna@x.cat", targetRole: "ASSESSOR",
    targetMcpOnly: false, targetMunicipiOnly: false, iniciAt: NOW - 1000, expiraAt: NOW + 30 * 60_000, ...over,
  };
}

describe("Impersonació — guarda d'inici", () => {
  const master = { id: "m1", role: "MASTER", impersonant: false };
  const target = { id: "u2", role: "ASSESSOR", active: true };

  it("un MASTER pot impersonar un usuari actiu no MASTER", () => {
    expect(validaIniciImpersonacio(master, target)).toEqual({ ok: true });
    expect(validaIniciImpersonacio(master, { ...target, role: "ADMIN" })).toEqual({ ok: true });
  });

  it("rebutja no-MASTER (també ADMIN)", () => {
    expect(validaIniciImpersonacio({ ...master, role: "ADMIN" }, target)).toEqual({ ok: false, motiu: "NO_MASTER" });
    expect(validaIniciImpersonacio({ ...master, role: null }, target)).toEqual({ ok: false, motiu: "NO_MASTER" });
  });

  it("rebutja impersonar-se a si mateix, un MASTER, un compte inactiu o inexistent", () => {
    expect(validaIniciImpersonacio(master, { ...target, id: "m1" })).toEqual({ ok: false, motiu: "MATEIX_USUARI" });
    expect(validaIniciImpersonacio(master, { ...target, role: "MASTER" })).toEqual({ ok: false, motiu: "DESTI_MASTER" });
    expect(validaIniciImpersonacio(master, { ...target, active: false })).toEqual({ ok: false, motiu: "DESTI_INACTIU" });
    expect(validaIniciImpersonacio(master, null)).toEqual({ ok: false, motiu: "DESTI_NO_TROBAT" });
  });

  it("no es pot encadenar una impersonació", () => {
    expect(validaIniciImpersonacio({ ...master, impersonant: true }, target)).toEqual({ ok: false, motiu: "JA_IMPERSONANT" });
  });
});

describe("Impersonació — caducitat", () => {
  it("dura 60 minuts", () => {
    expect(IMPERSONACIO_DURADA_MS).toBe(60 * 60_000);
    expect(caducitatImpersonacio(NOW)).toBe(NOW + 60 * 60_000);
    expect(minutsRestants(NOW + 90_001, NOW)).toBe(2);
    expect(minutsRestants(NOW - 1, NOW)).toBe(0);
  });

  it("vigent només si no ha caducat i el destí no és MASTER", () => {
    expect(impersonacioVigent(imp(), NOW)).toBe(true);
    expect(impersonacioVigent(imp({ expiraAt: NOW }), NOW)).toBe(false);
    expect(impersonacioVigent(imp({ targetRole: "MASTER" }), NOW)).toBe(false);
    expect(impersonacioVigent(null, NOW)).toBe(false);
    expect(impersonacioVigent({ targetId: "x" }, NOW)).toBe(false);
  });
});

describe("Impersonació — sincronització cookie ↔ BD", () => {
  it("una cookie sense imp no adopta la de la BD (excepte refresc explícit)", () => {
    expect(sincronitzaImpersonacio(undefined, imp(), false, NOW)).toBeNull();
    expect(sincronitzaImpersonacio(undefined, imp(), true, NOW)).toEqual(imp());
  });

  it("es conserva si coincideix amb la BD i desapareix si la BD l'ha tancada o és d'un altre destí", () => {
    expect(sincronitzaImpersonacio(imp(), imp(), false, NOW)).toEqual(imp());
    expect(sincronitzaImpersonacio(imp(), null, false, NOW)).toBeNull();
    expect(sincronitzaImpersonacio(imp(), null, true, NOW)).toBeNull();
    expect(sincronitzaImpersonacio(imp({ targetId: "altre" }), imp(), false, NOW)).toBeNull();
    expect(sincronitzaImpersonacio(imp(), imp({ expiraAt: NOW - 1 }), true, NOW)).toBeNull();
  });
});

describe("Impersonació — usuari efectiu de la sessió", () => {
  const base = { id: "m1", name: "Master", email: "m@x.cat", role: "MASTER", mcpOnly: false, municipiOnly: false, twoFactorEnabled: true };

  it("un MASTER sense impersonar és ADMIN + master", () => {
    const u = usuariEfectiu(base, NOW);
    expect(u).toMatchObject({ id: "m1", role: "ADMIN", master: true, impersonador: null });
  });

  it("un MASTER mai és restringit (MCP / municipi)", () => {
    const u = usuariEfectiu({ ...base, mcpOnly: true, municipiOnly: true }, NOW);
    expect(u.mcpOnly).toBe(false);
    expect(u.municipiOnly).toBe(false);
  });

  it("amb impersonació vigent, totes les comprovacions veuen l'usuari destí", () => {
    const u = usuariEfectiu({ ...base, imp: imp({ targetRole: "COLLABORADOR", targetMunicipiOnly: true }) }, NOW);
    expect(u).toMatchObject({
      id: "u-target", name: "Anna", email: "anna@x.cat", role: "COLLABORADOR", municipiOnly: true, master: false,
    });
    expect(u.impersonador).toEqual({ id: "m1", name: "Master", email: "m@x.cat", expiraAt: imp().expiraAt });
  });

  it("una impersonació caducada torna a l'usuari real", () => {
    const u = usuariEfectiu({ ...base, imp: imp({ expiraAt: NOW - 1 }) }, NOW);
    expect(u).toMatchObject({ id: "m1", master: true, impersonador: null });
  });

  it("un no-MASTER amb un imp al token (forjat o antic) no impersona", () => {
    const u = usuariEfectiu({ ...base, role: "ADMIN", imp: imp() }, NOW);
    expect(u).toMatchObject({ id: "m1", role: "ADMIN", master: false, impersonador: null });
  });

  it("els usuaris normals no canvien", () => {
    expect(usuariEfectiu({ ...base, role: "ASSESSOR" }, NOW)).toMatchObject({ role: "ASSESSOR", master: false });
  });
});

describe("Impersonació — accions sensibles bloquejades", () => {
  const bloquejades: Array<[string, string]> = [
    ["POST", "/api/me/password"],
    ["POST", "/api/me/2fa/totp/setup"],
    ["POST", "/api/me/2fa/disable"],
    ["DELETE", "/api/me/2fa/webauthn/abc"],
    ["POST", "/api/me/mcp-keys"],
    ["DELETE", "/api/me/mcp-oauth-grants/x"],
    ["DELETE", "/api/me/sessions"],
    ["POST", "/api/admin/mcp-keys"],
    ["PUT", "/api/users/u1"],
    ["PUT", "/api/users/u1/permissions"],
    ["POST", "/api/register"],
    ["PATCH", "/api/municipi/girona/membres/m1"],
    ["POST", "/api/municipi/girona/rols"],
    ["POST", "/api/parlament/espais/pc/membres"],
    ["POST", "/api/mcp/oauth/consent"],
    ["POST", RUTA_IMPERSONACIO],
  ];
  it.each(bloquejades)("%s %s", (m, p) => {
    expect(accioBloquejadaEnImpersonacio(m, p)).toBe(true);
  });

  it("sortir de la impersonació sempre és possible", () => {
    expect(accioBloquejadaEnImpersonacio("DELETE", RUTA_IMPERSONACIO)).toBe(false);
  });

  it("les lectures i l'ús normal no es bloquegen", () => {
    expect(accioBloquejadaEnImpersonacio("GET", "/api/me/permissions")).toBe(false);
    expect(accioBloquejadaEnImpersonacio("GET", "/api/users")).toBe(false);
    expect(accioBloquejadaEnImpersonacio("POST", "/api/intervencions")).toBe(false);
    expect(accioBloquejadaEnImpersonacio("PATCH", "/api/municipi/girona/tauler/tasques/t1")).toBe(false);
    expect(accioBloquejadaEnImpersonacio("POST", "/api/mediator")).toBe(false);
    expect(accioBloquejadaEnImpersonacio("POST", "/api/usersx")).toBe(false);
  });
});
