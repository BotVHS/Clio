/**
 * Atles — regressions de la revisió funcional a les rutes (BD falsa): òrgans duplicats
 * (409 ORGAN_DUPLICAT) i substitució de persones als càrrecs amb historial.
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
import { POST as postOrgan } from "@/app/api/atles/organs/route";
import { PATCH as patchOrgan } from "@/app/api/atles/organs/[id]/route";
import { PATCH as patchCarrec } from "@/app/api/atles/carrecs/[id]/route";
import { PATCH as patchRegidor } from "@/app/api/atles/regidors/[id]/route";
import { sincronitzaRegidors } from "@/lib/atles-integracions";

const req = (url: string, init?: { method?: string; body?: unknown }) =>
  new NextRequest(new URL(url, "http://localhost"), { method: init?.method ?? "GET", ...(init?.body !== undefined ? { body: JSON.stringify(init.body), headers: { "content-type": "application/json" } } : {}) });

beforeEach(() => {
  invalidaAtles();
  audit.mockClear();
  st.calls = [];
  st.overrides = {};
  st.assignacions = [];
  st.perms = { atles: "EDIT", "atles.organs": "EDIT" };
});

const crides = (model: string, op: string) => st.calls.filter(([m, o]) => m === model && o === op).map(([, , a]) => a as Record<string, unknown>);

describe("òrgans: un sol òrgan vigent de cada tipus per àmbit", () => {
  const tipusLocal = { id: "t1", clau: "COMITE_EXECUTIU_LOCAL", nom: "Comitè executiu local", nivell: "LOCAL", actiu: true };

  it("POST: 409 ORGAN_DUPLICAT si ja n'hi ha un de vigent (i no crea res)", async () => {
    st.overrides.atlesTipusOrgan = { findUnique: async () => tipusLocal };
    st.overrides.atlesOrgan = { findFirst: async () => ({ id: "o1", nom: "Comitè executiu local de Vic" }) };
    const r = await postOrgan(req("/api/atles/organs", { method: "POST", body: { tipusId: "t1", ambitId: "M08298" } }));
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j.code).toBe("ORGAN_DUPLICAT");
    expect(j.error).toContain("Comitè executiu local de Vic");
    expect(crides("atlesOrgan", "create")).toHaveLength(0);
    // La consulta exclou els dissolts
    expect(JSON.stringify(crides("atlesOrgan", "findFirst")[0])).toContain("DISSOLT");
  });

  it("POST: els òrgans sectorials poden conviure (no es consulta el duplicat)", async () => {
    st.overrides.atlesTipusOrgan = { findUnique: async () => ({ ...tipusLocal, nivell: "SECTORIAL", clau: "CLUB", nom: "Club" }) };
    st.overrides.atlesOrgan = { findFirst: async () => ({ id: "o1", nom: "Club" }), findUnique: async () => null };
    const r = await postOrgan(req("/api/atles/organs", { method: "POST", body: { tipusId: "t1", ambitId: "CAT" } }));
    expect(r.status).not.toBe(409);
    expect(crides("atlesOrgan", "create")).toHaveLength(1);
  });

  it("PATCH: no es pot reactivar un dissolt si ja n'hi ha un altre de vigent", async () => {
    st.overrides.atlesOrgan = {
      findUnique: async () => ({ id: "o2", ambitId: "M08298", tipusId: "t1", estat: "DISSOLT", revisio: 4, ambitsCoberts: [], tipus: { id: "t1", nivell: "LOCAL" } }),
      findFirst: async () => ({ id: "o1", nom: "Comitè executiu local de Vic" }),
    };
    const r = await patchOrgan(req("/api/atles/organs/o2", { method: "PATCH", body: { revisio: 4, estat: "CONSTITUIT" } }), { params: { id: "o2" } });
    expect(r.status).toBe(409);
    expect((await r.json()).code).toBe("ORGAN_DUPLICAT");
    expect(crides("atlesOrgan", "updateMany")).toHaveLength(0);
  });
});

describe("càrrecs: canviar la persona conserva l'historial", () => {
  const ple = (a: unknown) => ({ id: "cx", organId: "o1", ambitId: null, personaId: null, estat: "OCUPAT", origen: null, dataInici: null, dataFi: null, motiuFi: null, vacantDes: null, mandatNum: null, ordre: 0, notes: null, persona: null, tipusCarrec: { id: "tc1", clau: "PRESIDENT", nom: "President/a", categoria: "ORGANIC", public: false }, ...((a as { data: object }).data ?? {}) });
  const carrec = { id: "c1", tipusCarrecId: "tc1", organId: "o1", ambitId: null, personaId: "pA", estat: "OCUPAT", dataFi: null, ordre: 2, organ: { ambitId: "M08298", ambitsCoberts: [] } };

  it("tanca el mandat anterior (Substitució) i crea una assignació nova", async () => {
    st.overrides.atlesCarrec = { findUnique: async () => carrec, findFirst: async () => null, create: async (a: unknown) => ple(a), update: async (a: unknown) => ple(a) };
    st.overrides.atlesPersona = { findUnique: async () => ({ id: "pB", anonimitzada: false }), count: async () => 1 };
    const r = await patchCarrec(req("/api/atles/carrecs/c1", { method: "PATCH", body: { personaId: "pB" } }), { params: { id: "c1" } });
    expect(r.status).toBe(200);
    const tancat = crides("atlesCarrec", "update").find((a) => (a.where as { id: string }).id === "c1")!;
    expect((tancat.data as { motiuFi: string }).motiuFi).toBe("Substitució");
    expect((tancat.data as { dataFi: Date }).dataFi).toBeInstanceOf(Date);
    const nou = crides("atlesCarrec", "create")[0].data as Record<string, unknown>;
    expect(nou).toMatchObject({ personaId: "pB", tipusCarrecId: "tc1", organId: "o1", ordre: 2, estat: "OCUPAT" });
  });

  it("omplir una vacant actualitza la mateixa fila", async () => {
    st.overrides.atlesCarrec = { findUnique: async () => ({ ...carrec, personaId: null, estat: "VACANT" }), findFirst: async () => null, create: async (a: unknown) => ple(a), update: async (a: unknown) => ple(a) };
    st.overrides.atlesPersona = { findUnique: async () => ({ id: "pB", anonimitzada: false }), count: async () => 1 };
    const r = await patchCarrec(req("/api/atles/carrecs/c1", { method: "PATCH", body: { personaId: "pB" } }), { params: { id: "c1" } });
    expect(r.status).toBe(200);
    expect(crides("atlesCarrec", "create")).toHaveLength(0);
    expect(crides("atlesCarrec", "update")).toHaveLength(1);
  });

  it("400 si la persona ja ocupa aquest càrrec a l'òrgan", async () => {
    st.overrides.atlesCarrec = { findUnique: async () => carrec, findFirst: async () => ({ id: "c9" }) };
    st.overrides.atlesPersona = { findUnique: async () => ({ id: "pB", anonimitzada: false }), count: async () => 1 };
    const r = await patchCarrec(req("/api/atles/carrecs/c1", { method: "PATCH", body: { personaId: "pB" } }), { params: { id: "c1" } });
    expect(r.status).toBe(400);
  });
});

describe("regidors", () => {
  const ple = (a: unknown) => ({ id: "r1", ambitId: "M08298", personaId: null, nom: "Joana", govern: false, estat: "ACTIU", mandatNum: 1, dataAlta: null, dataBaixa: null, motiuBaixa: null, municipiRegidorId: null, notes: null, ambit: { id: "M08298", tipus: "MUNICIPI", codi: "08298", nom: "Vic" }, tipusCarrec: null, eleccio: null, ...((a as { data: object }).data ?? {}) });

  it("reactivar (ACTIU) esborra la data de baixa", async () => {
    st.overrides.atlesRegidor = { findUnique: async () => ({ ambitId: "M08298" }), update: async (a: unknown) => ple(a) };
    const r = await patchRegidor(req("/api/atles/regidors/r1", { method: "PATCH", body: { estat: "ACTIU" } }), { params: { id: "r1" } });
    expect(r.status).toBe(200);
    expect(crides("atlesRegidor", "update")[0].data).toMatchObject({ estat: "ACTIU", dataBaixa: null, motiuBaixa: null });
  });

  it("la sincronització trasllada els registres d'un espai revinculat a un altre municipi", async () => {
    st.overrides.espaiMunicipal = { findMany: async () => [{ id: "e1", nom: "Ajuntament", municipiIne: "17147" }] };
    st.overrides.atlesTipusCarrec = { findMany: async () => [{ id: "tR", clau: "REGIDOR" }] };
    st.overrides.municipiRegidor = { findMany: async () => [{ id: "mr1", nom: "Joana", rol: "REGIDOR", actiu: true, noAdscrit: false, dataAlta: null, dataBaixa: null, motiuBaixa: null, grup: { govern: false } }] };
    st.overrides.atlesRegidor = {
      findUnique: async () => ({ id: "r1", ambitId: "M08298", nom: "Joana", estat: "ACTIU", govern: false, tipusCarrecId: "tR", dataBaixa: null }),
      findMany: async () => [],
    };
    const res = await sincronitzaRegidors(() => true);
    expect(crides("atlesRegidor", "update")[0].data).toMatchObject({ ambitId: "M17147" });
    expect(res.ambits.sort()).toEqual(["M08298", "M17147"]);
  });
});
