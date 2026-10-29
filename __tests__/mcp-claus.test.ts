/** Claus i accessos OAuth MCP: validació de l'abast, caducitat i serialització (lib/mcp-claus.ts). */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null, isRedisConfigured: () => false, createQueueConnection: () => null }));

import { ClauMcpError, caducitatDeDies, scopeAmbPermisos, serialitzarAccesOAuth, serialitzarClau, validarPermisosUsuari } from "@/lib/mcp-claus";
import type { CapacitatsMcp } from "@/lib/mcp-capacitats";

const USER = { id: "u1", email: "u@x.cat", name: "U", role: "ASSESSOR" as const };
const CAP: CapacitatsMcp = { municipal: { decrets: "EDIT" }, espais: ["vic", "masnou"], global: {}, clioAdmin: false };

describe("claus MCP", () => {
  it("només deixa limitar a municipis on l'usuari és membre", async () => {
    await expect(validarPermisosUsuari(USER, { ambits: { decrets: "LECTURA" }, municipis: ["vic"] }, CAP)).resolves.toEqual({ ambits: { decrets: "LECTURA" }, municipis: ["vic"] });
    await expect(validarPermisosUsuari(USER, { ambits: { decrets: "LECTURA" }, municipis: ["girona"] }, CAP)).rejects.toThrow(/girona/);
    await expect(validarPermisosUsuari(USER, { ambits: { decrets: "LECTURA" }, municipis: [] }, CAP)).rejects.toThrow(ClauMcpError);
    await expect(validarPermisosUsuari(USER, { ambits: {} }, CAP)).rejects.toThrow(/com a mínim/);
  });

  it("caducitat en dies", () => {
    expect(caducitatDeDies(null)).toBeNull();
    expect(caducitatDeDies(0)).toBeNull();
    const d = caducitatDeDies(30)!;
    expect(Math.round((d.getTime() - Date.now()) / 86_400_000)).toBe(30);
    expect(() => caducitatDeDies(1000)).toThrow(/730/);
    expect(() => caducitatDeDies(1.5)).toThrow();
  });

  it("serialitza claus anteriors (complet excepte reunions), caducades i restringides", () => {
    const base = { id: "k", name: "n", keyPrefix: "clio_mcp_x", createdAt: new Date(), lastUsedAt: null, revokedAt: null, permisosAt: null };
    const antiga = serialitzarClau({ ...base, expiresAt: null, permisos: null });
    expect(antiga).toMatchObject({ anterior: true, complet: false, resum: "Accés complet excepte les reunions", caducada: false });
    const nova = serialitzarClau({ ...base, expiresAt: new Date(Date.now() - 1), permisos: { ambits: { plens: "LECTURA" }, municipis: null } });
    expect(nova).toMatchObject({ anterior: false, complet: false, caducada: true, resum: "lectura a 1 àmbit · tots els municipis" });
  });

  it("OAuth: desa l'abast al scope conservant els scopes del client", () => {
    expect(scopeAmbPermisos("mcp clio:plens:write", { ambits: { decrets: "LECTURA" }, municipis: ["vic"] })).toBe("mcp clio:decrets:read clio:municipi:vic");
    const g = serialitzarAccesOAuth({ id: "t", createdAt: new Date(), accessTokenExpiresAt: new Date(), refreshTokenExpiresAt: null, scope: "mcp", client: { id: "c", clientName: "claude.ai" } });
    expect(g).toMatchObject({ complet: false, resum: "Accés complet excepte les reunions" });
  });
});
