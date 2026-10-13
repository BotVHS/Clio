/**
 * Atles — rutes de l'API amb BD falsa (Proxy): permisos (403), abast territorial
 * (FORA_ABAST), concurrència (409), minimització al mapa i auditoria.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Fn = (...a: unknown[]) => unknown;

const st = vi.hoisted(() => ({
  userId: "u1",
  role: "ASSESSOR",
  perms: {} as Record<string, string>,
  assignacions: [] as Array<{ ambitId: string; edicio: boolean }>,
  overrides: {} as Record<string, Record<string, (...a: unknown[]) => unknown>>,
  calls: [] as Array<[string, string, unknown]>,
}));
const audit = vi.hoisted(() => vi.fn(async (p: Record<string, unknown>) => void p));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: st.userId, email: "u1@x.cat", role: st.role } })) }));
vi.mock("@/lib/audit-logger", () => ({ audit, getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/permissions", () => {
  const ordre = { NONE: 0, VIEW: 1, EDIT: 2 } as Record<string, number>;
  return {
    hasPermission: vi.fn(async (_u: string, _r: string, key: string, min = "VIEW") => {
      const sec = key.split(".")[0];
      if ((ordre[st.perms[sec] ?? "NONE"] ?? 0) < 1) return false;
      return (ordre[st.perms[key] ?? "NONE"] ?? 0) >= ordre[min];
    }),
    getEffectivePermissions: vi.fn(async () => ({ ...st.perms })),
  };
});
vi.mock("@/lib/prisma", () => {
  const defaults: Record<string, Fn> = {
    findMany: async () => [],
    groupBy: async () => [],
    count: async () => 0,
    findUnique: async () => null,
    findFirst: async () => null,
    create: async (a: unknown) => ({ id: "nou", ...((a as { data: object }).data ?? {}) }),
    update: async (a: unknown) => ({ id: "x", ...((a as { data: object }).data ?? {}) }),
    updateMany: async () => ({ count: 1 }),
    upsert: async (a: unknown) => ({ id: "u", ...((a as { create: object }).create ?? {}) }),
    delete: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
    createMany: async () => ({ count: 0 }),
  };
  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, m: string) => async (...args: unknown[]) => {
        st.calls.push([name, m, args[0]]);
        const o = st.overrides[name]?.[m];
        if (o) return o(...args);
        if (name === "user" && m === "findUnique") return { mcpOnly: false, municipiOnly: false, name: "Usuari" };
        if (name === "atlesAmbitUsuari" && m === "findMany") return st.assignacions;
        return defaults[m]?.(...args);
      },
    });
  const prisma: Record<string, unknown> = new Proxy({}, {
    get: (_t, k: string) => (k === "$transaction" ? async (x: unknown) => (Array.isArray(x) ? Promise.all(x) : (x as (p: unknown) => unknown)(prisma)) : model(k)),
  });
  return { prisma };
});

import { invalidaAtles } from "@/lib/atles-dades";
import { PATCH as patchImplantacio } from "@/app/api/atles/ambits/[id]/implantacio/route";
import { GET as getMapa } from "@/app/api/atles/mapa/route";
import { GET as getContacte } from "@/app/api/atles/persones/[id]/contacte/route";
import { GET as getPersones } from "@/app/api/atles/persones/route";
import { PUT as putCandidats } from "@/app/api/atles/candidatures/[id]/candidats/route";
import type { AtlesMapaResposta } from "@/lib/atles-contracte";

const req = (url: string, init?: { method?: string; body?: unknown }) =>
  new NextRequest(new URL(url, "http://localhost"), { method: init?.method ?? "GET", ...(init?.body !== undefined ? { body: JSON.stringify(init.body), headers: { "content-type": "application/json" } } : {}) });

beforeEach(() => {
  invalidaAtles();
  audit.mockClear();
  st.calls = [];
  st.overrides = {};
  st.assignacions = [];
  st.perms = { atles: "EDIT", "atles.organs": "VIEW", "atles.candidatures": "EDIT", "atles.persones": "NONE" };
});

const accions = () => audit.mock.calls.map((c) => (c[0] as { action: string }).action);

describe("PATCH /api/atles/ambits/[id]/implantacio", () => {
  const cos = { revisio: 0, prioritat: "ALTA", estatManual: "AGRUPACIO", motiu: "Acta del 12/3" };
  beforeEach(() => {
    st.overrides.atlesEstatImplantacio = { findUnique: async () => ({ id: "e5", actiu: true }) };
  });

  it("403 sense permís d'edició (i queda auditat)", async () => {
    st.perms.atles = "VIEW";
    const r = await patchImplantacio(req("/api/atles/ambits/M08298/implantacio", { method: "PATCH", body: cos }), { params: { id: "M08298" } });
    expect(r.status).toBe(403);
    expect(accions()).toContain("PERMISSION_DENIED");
  });

  it("403 FORA_ABAST fora de l'abast territorial d'edició", async () => {
    st.assignacions = [{ ambitId: "D24", edicio: true }];
    const r = await patchImplantacio(req("/api/atles/ambits/M17147/implantacio", { method: "PATCH", body: cos }), { params: { id: "M17147" } });
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe("FORA_ABAST");
  });

  it("409 si la revisió no quadra", async () => {
    st.overrides.atlesImplantacio = { findUnique: async () => ({ ambitId: "M08298", revisio: 3, resum: null, motiuManual: null, responsableUserId: null, updatedAt: new Date() }) };
    const r = await patchImplantacio(req("/api/atles/ambits/M08298/implantacio", { method: "PATCH", body: cos }), { params: { id: "M08298" } });
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j.code).toBe("CONFLICT");
    expect(j.actual.revisio).toBe(3);
  });

  it("400 si es fixa l'estat sense motiu", async () => {
    const r = await patchImplantacio(req("/api/atles/ambits/M08298/implantacio", { method: "PATCH", body: { revisio: 0, estatManual: "AGRUPACIO" } }), { params: { id: "M08298" } });
    expect(r.status).toBe(400);
  });

  it("desa, audita i registra a l'historial", async () => {
    st.assignacions = [{ ambitId: "D24", edicio: true }];
    const r = await patchImplantacio(req("/api/atles/ambits/M08298/implantacio", { method: "PATCH", body: cos }), { params: { id: "M08298" } });
    expect(r.status).toBe(200);
    expect(accions()).toContain("ATLES_IMPLANTACIO_UPDATE");
    expect(st.calls.some(([m, op, a]) => m === "atlesImplantacio" && op === "create" && (a as { data: { prioritat: string; estatManualId: string } }).data.estatManualId === "e5")).toBe(true);
  });
});

describe("GET /api/atles/mapa", () => {
  it("una fila per municipi, districte i barri; fora d'abast en gris; permisos", async () => {
    st.assignacions = [{ ambitId: "DBCN", edicio: false }];
    const r = await getMapa(req("/api/atles/mapa"));
    expect(r.status).toBe(200);
    const j = (await r.json()) as AtlesMapaResposta;
    expect(j.files).toHaveLength(947 + 83);
    expect(j.files.find((f) => f[0] === "17147")![20]).toBe(1);
    expect(j.files.find((f) => f[0] === "08019")![20]).toBe(0);
    expect(j.files.find((f) => f[0] === "08019-B07")![20]).toBe(0);
    expect(j.estats.map((e) => e.clau)[0]).toBe("SENSE_PRESENCIA");
    expect(j.permisos.abast).toEqual([{ ambitId: "DBCN", nom: "Barcelona ciutat", edicio: false }]);
    expect(j.kpi.municipis).toBe(1);
  });

  it("403 sense el mòdul", async () => {
    st.perms = {};
    expect((await getMapa(req("/api/atles/mapa"))).status).toBe(403);
  });
});

describe("persones: minimització i contacte auditat", () => {
  beforeEach(() => {
    st.overrides.atlesPersona = { findUnique: async () => ({ ambitId: "M08298", telefon: "600000000", email: "a@b.cat", anonimitzada: false }) };
  });

  it("el contacte requereix atles.persones", async () => {
    expect((await getContacte(req("/api/atles/persones/p1/contacte"), { params: { id: "p1" } })).status).toBe(403);
  });

  it("amb permís retorna el contacte i n'audita la consulta", async () => {
    st.perms["atles.persones"] = "VIEW";
    const r = await getContacte(req("/api/atles/persones/p1/contacte"), { params: { id: "p1" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ telefon: "600000000", email: "a@b.cat" });
    expect(accions()).toContain("ATLES_PERSONA_CONTACTE_VIEW");
  });

  it("sense atles.persones, la llista és només una cerca mínima i exigeix text", async () => {
    st.perms["atles.organs"] = "EDIT";
    expect((await getPersones(req("/api/atles/persones"))).status).toBe(400);
    st.overrides.atlesPersona = {
      findMany: async () => [{ id: "p1", nom: "Maria", cognoms: "Puig", sexe: "D", afiliat: true, baixa: null, anonimitzada: false, ambit: null, carrecs: [] }],
    };
    const r = await getPersones(req("/api/atles/persones?q=mar"));
    const j = await r.json();
    expect(j.mode).toBe("CERCA");
    expect(j.persones[0]).toMatchObject({ nom: "Maria Puig", afiliat: false });
    expect(JSON.stringify(j)).not.toContain("600000000");
  });

  it("sense cap permís de persones, òrgans ni candidatures: 403", async () => {
    st.perms = { atles: "VIEW" };
    expect((await getPersones(req("/api/atles/persones?q=mar"))).status).toBe(403);
  });
});

describe("PUT /api/atles/candidatures/[id]/candidats", () => {
  beforeEach(() => {
    st.overrides.atlesCandidatura = {
      findUnique: async () => ({
        id: "c1", ambitId: "M08298", eleccioId: "e1", revisio: 2, capConfirmat: false, dataDesignacio: null, marca: null, primaries: null, notes: null, capDeLlista: null, candidats: [],
        ambit: { id: "M08298", tipus: "MUNICIPI", codi: "08298", nom: "Vic", poblacio: 47000 },
        eleccio: { id: "e1", tipus: "MUNICIPALS", nom: "Municipals 2027", data: new Date("2027-05-23T00:00:00Z"), reglaParitat: null },
        estat: { clau: "ESBORRANY", nom: "En preparació", ordre: 2, color: "#A3C2E6", fase: "PREPARACIO", transicions: [], terminiDies: null },
      }),
    };
    st.overrides.atlesPersona = { findMany: async () => [{ id: "p1", sexe: "D", anonimitzada: false }, { id: "p2", sexe: "D", anonimitzada: false }] };
  });

  it("409 amb revisió obsoleta", async () => {
    const r = await putCandidats(req("/api/atles/candidatures/c1/candidats", { method: "PUT", body: { revisio: 1, candidats: [] } }), { params: { id: "c1" } });
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j.actual.revisio).toBe(2);
    expect(j.actual.validacio.ple).toBeGreaterThanOrEqual(21);
  });

  it("rebutja persones repetides i, amb permetreInvalida=false, llistes no vàlides", async () => {
    const dup = await putCandidats(req("/api/atles/candidatures/c1/candidats", { method: "PUT", body: { revisio: 2, candidats: [{ personaId: "p1", ordre: 1, suplent: false }, { personaId: "p1", ordre: 2, suplent: false }] } }), { params: { id: "c1" } });
    expect(dup.status).toBe(400);
    const inv = await putCandidats(req("/api/atles/candidatures/c1/candidats", { method: "PUT", body: { revisio: 2, permetreInvalida: false, candidats: [{ personaId: "p1", ordre: 1, suplent: false }, { personaId: "p2", ordre: 2, suplent: false }] } }), { params: { id: "c1" } });
    expect(inv.status).toBe(400);
    const j = await inv.json();
    expect(j.validacio.paritat.ok).toBe(false); // dues dones seguides en un municipi de més de 5.000 hab.
    expect(j.validacio.titulars).toBe(2);
    expect(accions()).not.toContain("ATLES_CANDIDATS_UPDATE");
  });
});
