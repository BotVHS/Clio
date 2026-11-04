/**
 * MCP · anàlisi de personalitat dels regidors (lib/mcp-municipis-perfils.ts):
 *  - consultar: plens.personalitat VIEW o administrador; darrera completada o `perfilId`;
 *  - llançar: només administradors, model configurat, una en curs, límit per hora.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  permisos: {} as Record<string, "NONE" | "VIEW" | "EDIT">,
  disponible: true,
  enCurs: false,
  rlAllowed: true,
  llancats: [] as Array<{ espaiId: string; regidorId: string; autorId: string }>,
  desats: [] as Array<Record<string, unknown>>,
  editats: [] as Array<Record<string, unknown>>,
  audits: [] as Array<{ action: string; outcome: string }>,
}));

const NIVELL = { NONE: 0, VIEW: 1, EDIT: 2 } as const;
const can = (clau: string, min: "VIEW" | "EDIT") => NIVELL[st.permisos[clau] ?? "NONE"] >= NIVELL[min];

vi.mock("@/lib/municipi-access", () => ({
  canEnterMunicipi: vi.fn(() => true),
  canMunicipi: vi.fn((_a: unknown, clau: string, min: "VIEW" | "EDIT") => can(clau, min)),
}));
vi.mock("@/lib/mcp-acces", () => ({
  getMunicipiAccess: vi.fn(async (_u: unknown, slug: string) => (slug === "vila" ? { espai: { id: "e1", slug }, membre: { id: "m1" } } : null)),
}));
vi.mock("@/lib/mcp-municipis", () => ({ auditDenegacioMcp: vi.fn(async () => undefined) }));
vi.mock("@/lib/audit-logger", () => ({
  audit: vi.fn(async (a: { action: string; outcome: string }) => {
    st.audits.push({ action: a.action, outcome: a.outcome });
  }),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => ({ allowed: st.rlAllowed, resetAt: Date.now() + 30 * 60_000 })) }));
vi.mock("@/lib/municipi-ia-config", () => ({ preferenciaIaEspai: vi.fn(async () => "AUTO") }));
vi.mock("@/lib/municipi-regidor-fitxa-server", () => ({
  potAnalitzarPerfil: vi.fn(() => can("plens", "VIEW") && can("permisos", "EDIT")),
  potVeurePerfil: vi.fn(() => (can("plens", "VIEW") && can("permisos", "EDIT")) || can("plens.personalitat", "VIEW")),
}));
const perfil = (id: string, estat: string) => ({
  id, estat, contingut: estat === "COMPLETAT" ? { resum: `perfil ${id}` } : null, error: null, model: "m",
  fonts: null, autorNom: "Admin", createdAt: "2026-10-01T00:00:00.000Z", completatAt: null,
});
vi.mock("@/lib/municipi-regidor-perfil-server", () => ({
  perfilDisponible: vi.fn(() => ({ disponible: st.disponible, model: st.disponible ? "m" : null })),
  perfilEnCurs: vi.fn(async () => st.enCurs),
  llistarPerfils: vi.fn(async () => [perfil("p3", "PROCESSANT"), perfil("p2", "COMPLETAT"), perfil("p1", "COMPLETAT")]),
  PerfilInvalidError: class extends Error {},
  promptPerfilExtern: vi.fn(async () => ({ prompt: { system: "SYS", user: "x".repeat(250_000), fonts: { tornsTotals: 3 } } })),
  desarPerfilExtern: vi.fn(async (o: Record<string, unknown>) => {
    const { PerfilInvalidError } = await import("@/lib/municipi-regidor-perfil-server");
    if (!(o.contingut as { resum?: string }).resum) throw new PerfilInvalidError("L'anàlisi no és vàlida: com a mínim cal `resum`");
    st.desats.push(o);
    return { row: { id: "ext" }, avisos: [] };
  }),
  editarPerfil: vi.fn(async (o: Record<string, unknown>) => {
    if (o.perfilId !== "p2") return null;
    st.editats.push(o);
    return { row: { id: "p2" }, avisos: ["av"] };
  }),
  llancarPerfil: vi.fn(async (o: { espaiId: string; regidorId: string; autorId: string }) => {
    st.llancats.push(o);
    return { id: "nou", estat: "PENDENT", model: "m" };
  }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => ({ role: "ASSESSOR", municipiOnly: false })) },
    municipiRegidor: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; espaiId: string } }) =>
        where.id === "r1" && where.espaiId === "e1" ? { id: "r1", nom: "Anna Puig" } : null
      ),
    },
  },
}));

import {
  actualitzarPerfilRegidorMcp, enviarPerfilRegidorMcp, llancarPerfilRegidorMcp, obtenirContextPerfilRegidorMcp, obtenirPerfilsRegidorMcp,
} from "@/lib/mcp-municipis-perfils";

const USER = { id: "u1", email: "u@x.cat", name: "U", role: "ASSESSOR" as const };
const ADMIN = { plens: "EDIT", permisos: "EDIT" } as const;

beforeEach(() => {
  st.permisos = {};
  st.disponible = true;
  st.enCurs = false;
  st.rlAllowed = true;
  st.llancats = [];
  st.desats = [];
  st.editats = [];
  st.audits = [];
});

describe("obtenir_perfils_regidor", () => {
  it("cal plens.personalitat o ser administrador", async () => {
    st.permisos = { plens: "VIEW" };
    await expect(obtenirPerfilsRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(st.audits.at(-1)).toEqual({ action: "MUNICIPI_REGIDOR_PERFIL_VIEW", outcome: "FAILURE" });

    st.permisos = { plens: "VIEW", "plens.personalitat": "VIEW" };
    const r = await obtenirPerfilsRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" });
    expect(r.potAnalitzar).toBe(false);
    expect(r.enCurs).toBe(true);
    // Darrera completada amb contingut; l'historial sense
    expect(r.perfil?.id).toBe("p2");
    expect(r.perfil?.contingut).toEqual({ resum: "perfil p2" });
    expect(r.historial.map((h) => h.id)).toEqual(["p3", "p2", "p1"]);
    expect(r.historial[0]).not.toHaveProperty("contingut");
    expect(st.audits.at(-1)).toEqual({ action: "MUNICIPI_REGIDOR_PERFIL_VIEW", outcome: "SUCCESS" });
  });

  it("retorna una anàlisi concreta i rebutja ids desconeguts", async () => {
    st.permisos = { ...ADMIN };
    expect((await obtenirPerfilsRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "p1" })).perfil?.id).toBe("p1");
    await expect(obtenirPerfilsRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(obtenirPerfilsRegidorMcp(USER, "k", { slug: "vila", regidorId: "altre" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(obtenirPerfilsRegidorMcp(USER, "k", { slug: "cap", regidorId: "r1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("llancar_perfil_regidor", () => {
  it("només els administradors del municipi", async () => {
    st.permisos = { plens: "EDIT", "plens.personalitat": "VIEW" };
    await expect(llancarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(st.llancats).toEqual([]);
  });

  it("encua l'anàlisi amb l'usuari com a autor", async () => {
    st.permisos = { ...ADMIN };
    const r = await llancarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" });
    expect(r).toMatchObject({ perfilId: "nou", estat: "PENDENT", regidor: { id: "r1", nom: "Anna Puig" } });
    expect(st.llancats).toEqual([{ espaiId: "e1", regidorId: "r1", autorId: "u1" }]);
    expect(st.audits.at(-1)).toEqual({ action: "MUNICIPI_REGIDOR_PERFIL_IA", outcome: "SUCCESS" });
  });

  it("sense model, amb una en curs o passat el límit, no encua res", async () => {
    st.permisos = { ...ADMIN };
    st.disponible = false;
    await expect(llancarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "BAD_INPUT" });
    st.disponible = true;
    st.enCurs = true;
    await expect(llancarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "CONFLICT" });
    st.enCurs = false;
    st.rlAllowed = false;
    await expect(llancarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(st.llancats).toEqual([]);
  });
});

describe("anàlisi feta pel client MCP", () => {
  it("context, desar i editar: només administradors", async () => {
    st.permisos = { plens: "EDIT", "plens.personalitat": "VIEW" };
    await expect(obtenirContextPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(enviarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", contingut: { resum: "x" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(actualitzarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "p2", canvis: { resum: "x" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(st.desats).toEqual([]);
    expect(st.editats).toEqual([]);
  });

  it("el context va paginat i la primera pàgina porta instruccions i format", async () => {
    st.permisos = { ...ADMIN };
    const p1 = await obtenirContextPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1" });
    expect(p1).toMatchObject({ pagina: 1, pagines: 3, instruccions: "SYS" });
    expect(p1.format).toMatch(/estrategiaAtac/);
    expect(p1.material).toHaveLength(120_000);
    const p3 = await obtenirContextPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", pagina: 9 });
    expect(p3).toMatchObject({ pagina: 3 });
    expect(p3).not.toHaveProperty("instruccions");
    expect(p3.material).toHaveLength(10_000);
  });

  it("desa una versió nova (també des de text JSON) amb el model indicat", async () => {
    st.permisos = { ...ADMIN };
    const r = await enviarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", contingut: '```json\n{"resum":"Perfil"}\n```', model: "Claude" });
    expect(r).toMatchObject({ perfilId: "ext", estat: "COMPLETAT", model: "MCP: Claude" });
    expect(st.desats[0]).toMatchObject({ espaiId: "e1", regidorId: "r1", autorId: "u1", contingut: { resum: "Perfil" } });
    await expect(enviarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", contingut: { temes: [] } })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(enviarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", contingut: "no és json" })).rejects.toMatchObject({ code: "BAD_INPUT" });
  });

  it("edita seccions d'una anàlisi existent", async () => {
    st.permisos = { ...ADMIN };
    const r = await actualitzarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "p2", canvis: { versio: 1, estrategiaAtac: { linies: [] } } });
    expect(r).toMatchObject({ perfilId: "p2", seccionsSubstituides: ["estrategiaAtac"], avisos: ["av"] });
    expect(st.editats[0]).toMatchObject({ canvis: { estrategiaAtac: { linies: [] } }, model: "MCP" });
    await expect(actualitzarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "x", canvis: { resum: "y" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(actualitzarPerfilRegidorMcp(USER, "k", { slug: "vila", regidorId: "r1", perfilId: "p2", canvis: { versio: 1 } })).rejects.toMatchObject({ code: "BAD_INPUT" });
  });
});
