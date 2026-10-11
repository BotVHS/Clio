/**
 * Altaveu v2 — API de projectes (app/api/altaveu/projectes/**) amb BD en memòria:
 * accés (404 i no 403 a qui no el veu), creació amb àmbit, no-barreja, conflictes
 * de revisió, adopció d'àmbit, eliminació, compartir i auditoria.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { normalizeMunicipiPermisos } from "@/lib/municipi-permissions";
import { edicioPerDefecte, nouClipVideo, type EdicioV2, type PistaVideo } from "@/lib/altaveu/edicio";

// ─── Estat i BD falsa ─────────────────────────────────────────────────────────

type Nivell = "NONE" | "VIEW" | "EDIT";
interface Membre {
  espaiId: string;
  slug: string;
  altaveu: Nivell;
  eliminar?: boolean;
}
type Fila = Record<string, unknown> & { id: string };

const st = vi.hoisted(() => ({
  userId: "u1",
  usuaris: {} as Record<string, { id: string; name: string; role: string; municipiOnly: boolean; active: boolean }>,
  globals: {} as Record<string, Record<string, string>>,
  membres: {} as Record<string, Array<{ espaiId: string; slug: string; altaveu: string; eliminar?: boolean }>>,
  espais: {} as Record<string, { id: string; slug: string; nom: string }>,
  projectes: new Map<string, Record<string, unknown> & { id: string }>(),
  recursos: new Map<string, Record<string, unknown> & { id: string }>(),
  findManyArgs: [] as unknown[],
  comptador: 0,
}));

const audit = vi.hoisted(() => vi.fn(async (p: Record<string, unknown>) => void p));
const crearRecurs = vi.hoisted(() => vi.fn(async () => {
  throw new Error("NotImplemented: crearRecurs(PLE_MUNICIPAL) (paquet D)");
}));

function permisosDe(m: { altaveu: string; eliminar?: boolean }) {
  return normalizeMunicipiPermisos({ plens: "VIEW", altaveu: m.altaveu, ...(m.eliminar ? { "altaveu.eliminar": "EDIT" } : {}) });
}

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: st.userId, email: `${st.userId}@x.cat`, role: st.usuaris[st.userId]?.role ?? "ASSESSOR", municipiOnly: st.usuaris[st.userId]?.municipiOnly ?? false } })) }));
vi.mock("@/lib/permissions", () => ({ getEffectivePermissions: vi.fn(async (id: string) => st.globals[id] ?? {}) }));
vi.mock("@/lib/municipi-access", () => ({
  currentMunicipiUser: vi.fn(async (s: { user: { id: string } }) => ({ id: s.user.id, role: st.usuaris[s.user.id]?.role ?? "ASSESSOR", municipiOnly: st.usuaris[s.user.id]?.municipiOnly ?? false })),
  isMasterMunicipi: vi.fn(() => false),
  rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos),
}));
vi.mock("@/lib/municipi-db", () => ({ rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos) }));
vi.mock("@/lib/audit-logger", () => ({ audit, getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: () => "/tmp/altaveu-test-inexistent" }));
vi.mock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(async () => undefined), abortar: vi.fn() }));
vi.mock("@/lib/altaveu/fonts", () => ({ crearRecurs }));
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({
  carregarConsistori: vi.fn(async () => ({ regidors: new Map(), grups: new Map() })),
  dataPleDe: vi.fn(() => null),
  regidorsContext: vi.fn(() => []),
  regidorsRetol: vi.fn(() => []),
  segmentsContext: vi.fn(async () => ({ segments: [], paraulesReals: false })),
}));

function clona<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/** Fila completa d'un projecte (cobreix els select/include de les rutes). */
function filaProjecte(p: Fila) {
  const espai = p.espaiMunicipalId ? st.espais[p.espaiMunicipalId as string] : null;
  const membres = (p.membres as Array<{ userId: string; rol: string }>).map((m) => ({ ...m, user: { id: m.userId, name: st.usuaris[m.userId]?.name ?? m.userId } }));
  const recursos = (p.recursIds as string[]).map((rid) => {
    const r = st.recursos.get(rid)!;
    return { recursId: rid, recurs: { ...r, createdAt: new Date(r.createdAt as string), updatedAt: new Date(r.updatedAt as string), propietari: null, espaiMunicipal: r.espaiMunicipalId ? st.espais[r.espaiMunicipalId as string] : null, _count: { projectes: 1 } } };
  });
  return {
    ...clona(p),
    edicio: clona(p.edicio),
    propietari: p.propietariId ? { id: p.propietariId, name: st.usuaris[p.propietariId as string]?.name ?? "" } : null,
    espaiMunicipal: espai,
    ple: null,
    marca: null,
    membres,
    recursos,
    exportacions: [],
    createdAt: new Date("2026-10-01T10:00:00Z"),
    updatedAt: new Date("2026-10-01T10:00:00Z"),
    editatAt: p.editatAt ? new Date(p.editatAt as string) : null,
  };
}

function idsDe(where: unknown): string[] | null {
  const w = where as Record<string, unknown> | undefined;
  if (!w) return null;
  const id = w.id as { in?: string[] } | undefined;
  if (id?.in) return id.in;
  for (const k of ["AND", "OR"]) {
    const l = w[k] as unknown[] | undefined;
    if (Array.isArray(l)) for (const x of l) {
      const r = idsDe(x);
      if (r) return r;
    }
  }
  return null;
}

vi.mock("@/lib/prisma", () => {
  const prisma: Record<string, unknown> = {
    municipiMembre: {
      findMany: vi.fn(async ({ where }: { where: { userId?: string } }) =>
        (st.membres[where.userId ?? ""] ?? []).map((m) => ({ espai: { id: m.espaiId, slug: m.slug }, rol: { sistema: false, permisos: permisosDe(m) } })),
      ),
      findFirst: vi.fn(async ({ where }: { where: { espaiId: string; userId: string } }) => {
        const m = (st.membres[where.userId] ?? []).find((x) => x.espaiId === where.espaiId);
        return m ? { rol: { sistema: false, permisos: permisosDe(m) } } : null;
      }),
    },
    user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => st.usuaris[where.id] ?? null) },
    espaiMunicipal: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => st.espais[where.id] ?? null) },
    videoProjecte: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (st.projectes.has(where.id) ? filaProjecte(st.projectes.get(where.id)!) : null)),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => filaProjecte(st.projectes.get(where.id)!)),
      findMany: vi.fn(async (args: unknown) => {
        st.findManyArgs.push(args);
        return [];
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `p${++st.comptador}`;
        st.projectes.set(id, { id, revisio: 0, estat: "ESBORRANY", membres: [], recursIds: [], descripcio: null, posterPath: null, marcaId: null, ...data });
        return { id };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; revisio?: number }; data: Record<string, unknown> }) => {
        const p = st.projectes.get(where.id);
        if (!p || (where.revisio !== undefined && p.revisio !== where.revisio)) return { count: 0 };
        for (const [k, v] of Object.entries(data)) {
          if (k === "revisio") p.revisio = (p.revisio as number) + 1;
          else p[k] = v;
        }
        return { count: 1 };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(st.projectes.get(where.id)!, data)),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => st.projectes.delete(where.id)),
    },
    videoProjecteRecurs: {
      deleteMany: vi.fn(async ({ where }: { where: { projecteId: string; recursId: { notIn: string[] } } }) => {
        const p = st.projectes.get(where.projecteId);
        if (p) p.recursIds = (p.recursIds as string[]).filter((r) => where.recursId.notIn.includes(r));
        return { count: 0 };
      }),
      createMany: vi.fn(async ({ data }: { data: Array<{ projecteId: string; recursId: string }> }) => {
        for (const d of data) {
          const p = st.projectes.get(d.projecteId);
          if (p && !(p.recursIds as string[]).includes(d.recursId)) (p.recursIds as string[]).push(d.recursId);
        }
        return { count: data.length };
      }),
    },
    videoProjecteMembre: {
      deleteMany: vi.fn(async ({ where }: { where: { projecteId: string; userId: { in: string[] } | string } }) => {
        const p = st.projectes.get(where.projecteId)!;
        const fora = typeof where.userId === "string" ? [where.userId] : where.userId.in;
        p.membres = (p.membres as Array<{ userId: string }>).filter((m) => !fora.includes(m.userId));
        return { count: 0 };
      }),
      update: vi.fn(async ({ where, data }: { where: { projecteId_userId: { projecteId: string; userId: string } }; data: { rol: string } }) => {
        const p = st.projectes.get(where.projecteId_userId.projecteId)!;
        const m = (p.membres as Array<{ userId: string; rol: string }>).find((x) => x.userId === where.projecteId_userId.userId)!;
        m.rol = data.rol;
        return m;
      }),
      createMany: vi.fn(async ({ data }: { data: Array<{ projecteId: string; userId: string; rol: string }> }) => {
        for (const d of data) (st.projectes.get(d.projecteId)!.membres as unknown[]).push({ userId: d.userId, rol: d.rol });
        return { count: data.length };
      }),
      findMany: vi.fn(async ({ where }: { where: { projecteId: string } }) =>
        (st.projectes.get(where.projecteId)!.membres as Array<{ userId: string; rol: string }>).map((m) => ({ ...m, user: { name: st.usuaris[m.userId]?.name ?? "" } })),
      ),
    },
    videoRecurs: {
      findMany: vi.fn(async ({ where }: { where: unknown }) => {
        const ids = idsDe(where);
        return Array.from(st.recursos.values()).filter((r) => !ids || ids.includes(r.id)).map(clona);
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    videoExport: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })), create: vi.fn() },
  };
  prisma.$transaction = vi.fn(async (arg: unknown) => (typeof arg === "function" ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[])));
  return { prisma };
});

import { GET as llistaGET, POST as crearPOST } from "@/app/api/altaveu/projectes/route";
import { DELETE as projecteDELETE, GET as projecteGET, PATCH as projectePATCH } from "@/app/api/altaveu/projectes/[id]/route";
import { PUT as membresPUT } from "@/app/api/altaveu/projectes/[id]/membres/route";

// ─── Ajuts ────────────────────────────────────────────────────────────────────

const E1 = "espai1";
const E2 = "espai2";

function usuari(id: string, o: { globals?: Record<string, string>; espais?: Membre[]; municipiOnly?: boolean } = {}) {
  st.usuaris[id] = { id, name: id.toUpperCase(), role: "ASSESSOR", municipiOnly: !!o.municipiOnly, active: true };
  st.globals[id] = o.globals ?? {};
  st.membres[id] = o.espais ?? [];
}

function com(id: string) {
  st.userId = id;
}

function req(url: string, metode = "GET", body?: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, { method: metode, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
}

function recurs(id: string, espaiMunicipalId: string | null) {
  st.recursos.set(id, {
    id,
    tipus: "VIDEO",
    nom: id,
    propietariId: "u1",
    espaiMunicipalId,
    espaiParlamentId: null,
    visibilitat: espaiMunicipalId ? "ESPAI" : "PRIVAT",
    origenTipus: "PUJADA",
    origenRef: null,
    origenInici: null,
    origenFi: null,
    origenMeta: null,
    pleId: null,
    estat: "LLEST",
    progres: 100,
    fase: null,
    error: null,
    durada: 60,
    amplada: 1920,
    alcada: 1080,
    fps: 25,
    teVideo: true,
    teAudio: true,
    fitxerOffset: 0,
    fitxerRevisio: 0,
    fontPath: null,
    proxyPath: null,
    proxyMobilPath: null,
    spritePath: null,
    spriteMeta: null,
    onaPath: null,
    posterPath: null,
    plans: null,
    parla: null,
    transcripcio: null,
    mida: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    updatedAt: "2026-10-01T10:00:00.000Z",
  });
}

function edicioAmb(recursId?: string): EdicioV2 {
  const e = edicioPerDefecte({ tipus: "buit" });
  if (recursId) (e.pistes[0] as PistaVideo).clips.push(nouClipVideo(recursId, 0, 10));
  return e;
}

function projecte(id: string, p: Partial<Fila> = {}) {
  const edicio = (p.edicio as EdicioV2 | undefined) ?? edicioAmb();
  st.projectes.set(id, {
    id,
    titol: `Projecte ${id}`,
    descripcio: null,
    propietariId: "u1",
    espaiMunicipalId: null,
    visibilitat: "PRIVAT",
    estat: "ESBORRANY",
    origenTipus: "MANUAL",
    origenRef: null,
    pleId: null,
    regidorId: null,
    revisio: 3,
    editorId: null,
    editatAt: null,
    formatPrincipal: "9:16",
    duradaSegons: 0,
    posterPath: null,
    marcaId: null,
    plantillaId: null,
    exportarEnLlest: [],
    membres: [],
    recursIds: [],
    ...p,
    edicio,
  });
}

const accions = () => audit.mock.calls.map((c) => (c[0] as { action: string }).action);

beforeEach(() => {
  st.usuaris = {};
  st.globals = {};
  st.membres = {};
  st.projectes.clear();
  st.recursos.clear();
  st.findManyArgs = [];
  st.comptador = 0;
  st.espais = { [E1]: { id: E1, slug: "vila", nom: "Vila" }, [E2]: { id: E2, slug: "poble", nom: "Poble" } };
  audit.mockClear();
  crearRecurs.mockClear();
});

// ─── Llista ───────────────────────────────────────────────────────────────────

describe("GET /api/altaveu/projectes", () => {
  it("404 a qui no té cap accés a Altaveu (no es revela la secció)", async () => {
    usuari("u1");
    com("u1");
    const r = await llistaGET(req("/api/altaveu/projectes"));
    expect(r.status).toBe(404);
  });

  it("filtra per visibilitat i, amb un espai aliè, no consulta res", async () => {
    usuari("u1", { globals: { altaveu: "VIEW", "altaveu.organitzacio": "VIEW" } });
    com("u1");
    const r = await llistaGET(req("/api/altaveu/projectes?ambit=mun:poble"));
    expect(r.status).toBe(200);
    expect((await r.json()).projectes).toEqual([]);
    expect(st.findManyArgs).toHaveLength(0);

    const r2 = await llistaGET(req("/api/altaveu/projectes?ambit=meus&q=pressupost"));
    expect(r2.status).toBe(200);
    const where = (st.findManyArgs[0] as { where: { AND: unknown[] } }).where.AND;
    expect(JSON.stringify(where)).toContain('"propietariId":"u1"');
    expect(JSON.stringify(where[0])).toContain('"espaiMunicipalId":null');
  });
});

// ─── Creació ──────────────────────────────────────────────────────────────────

describe("POST /api/altaveu/projectes", () => {
  it("crea un projecte buit privat i l'audita", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" } });
    com("u1");
    const r = await crearPOST(req("/api/altaveu/projectes", "POST", { titol: "Prova" }));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.projecte).toMatchObject({ titol: "Prova", visibilitat: "PRIVAT", rol: "PROPIETARI", ambit: null });
    expect(body.projecte.permisos).toMatchObject({ editar: true, compartir: true, eliminar: true });
    expect(accions()).toEqual(["ALTAVEU_PROJECTE_CREATE"]);
  });

  it("un compte municipiOnly crea dins el seu espai (visibilitat ESPAI) i l'auditoria porta l'espai", async () => {
    usuari("u1", { municipiOnly: true, globals: { altaveu: "EDIT" }, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    com("u1");
    const r = await crearPOST(req("/api/altaveu/projectes", "POST", { espaiSlug: "vila" }));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.projecte.ambit).toMatchObject({ espaiId: E1, slug: "vila" });
    expect(body.projecte.visibilitat).toBe("ESPAI");
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "ALTAVEU_PROJECTE_CREATE", espaiId: E1 });
    // Sense espai: un municipiOnly no pot crear res fora dels seus espais
    const r2 = await crearPOST(req("/api/altaveu/projectes", "POST", {}));
    expect(r2.status).toBe(403);
  });

  it("404 amb l'espai d'un altre municipi i 403 amb només lectura", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" }, espais: [{ espaiId: E1, slug: "vila", altaveu: "VIEW" }] });
    com("u1");
    expect((await crearPOST(req("/api/altaveu/projectes", "POST", { espaiSlug: "poble" }))).status).toBe(404);
    expect((await crearPOST(req("/api/altaveu/projectes", "POST", { espaiSlug: "vila" }))).status).toBe(403);
    usuari("u2", { globals: { altaveu: "VIEW" } });
    com("u2");
    expect((await crearPOST(req("/api/altaveu/projectes", "POST", {}))).status).toBe(403);
  });

  it("422 AMBIT_INCOMPATIBLE amb mitjans de dos municipis", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" }, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }, { espaiId: E2, slug: "poble", altaveu: "EDIT" }] });
    com("u1");
    recurs("rA", E1);
    recurs("rB", E2);
    const r = await crearPOST(req("/api/altaveu/projectes", "POST", { des: { recursos: ["rA", "rB"] } }));
    expect(r.status).toBe(422);
    expect((await r.json()).codi).toBe("AMBIT_INCOMPATIBLE");
    expect(st.projectes.size).toBe(0);
  });

  it("des de mitjans d'un espai: adopta l'àmbit i enllaça els recursos", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" }, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    com("u1");
    recurs("rA", E1);
    recurs("rL", null);
    const r = await crearPOST(req("/api/altaveu/projectes", "POST", { des: { recursos: ["rA", "rL"] } }));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.projecte.ambit?.espaiId).toBe(E1);
    expect(body.projecte.recursos.map((x: { id: string }) => x.id).sort()).toEqual(["rA", "rL"]);
    // Les URL de media passen pel projecte
    expect(body.projecte.edicio.pistes[0].clips).toHaveLength(2);
  });

  it("tros de ple: si la font encara no existeix (stub de D) respon 501 sense crear res", async () => {
    usuari("u1", { municipiOnly: true, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    com("u1");
    const r = await crearPOST(
      req("/api/altaveu/projectes", "POST", { des: { pleMunicipal: { slug: "vila", pleId: "ple1", inici: 10, fi: 40, origen: { tipus: "TORN" } } } }),
    );
    expect(crearRecurs).toHaveBeenCalledTimes(1);
    expect(r.status).toBe(501);
    expect(st.projectes.size).toBe(0);
  });

  it("tros de ple d'un altre municipi: 404 sense cridar crearRecurs", async () => {
    usuari("u1", { municipiOnly: true, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    com("u1");
    const r = await crearPOST(req("/api/altaveu/projectes", "POST", { des: { pleMunicipal: { slug: "poble", pleId: "ple1", inici: 10, fi: 40, origen: { tipus: "TORN" } } } }));
    expect(r.status).toBe(404);
    expect(crearRecurs).not.toHaveBeenCalled();
  });
});

// ─── Detall, desat i eliminació ───────────────────────────────────────────────

describe("/api/altaveu/projectes/[id]", () => {
  it("404 (mai 403) a qui no el veu, també al propietari que ha perdut l'accés a l'espai", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" }, espais: [{ espaiId: E2, slug: "poble", altaveu: "EDIT" }] });
    com("u1");
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI", propietariId: "u1" });
    projecte("p2", { propietariId: "altre" });
    expect((await projecteGET(req("/api/altaveu/projectes/p1"), { params: { id: "p1" } })).status).toBe(404);
    expect((await projecteGET(req("/api/altaveu/projectes/p2"), { params: { id: "p2" } })).status).toBe(404);
    expect((await projecteGET(req("/api/altaveu/projectes/x"), { params: { id: "../x" } })).status).toBe(404);
  });

  it("GET retorna el detall amb permisos i rol", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "VIEW" }] });
    com("u1");
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI", propietariId: "altre" });
    const r = await projecteGET(req("/api/altaveu/projectes/p1"), { params: { id: "p1" } });
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.rol).toBe("ESPAI");
    expect(b.permisos).toEqual({ editar: false, eliminar: false, compartir: false });
  });

  it("PATCH: 409 amb una revisió antiga", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" } });
    com("u1");
    projecte("p1");
    const r = await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 1, titol: "Nou" }), { params: { id: "p1" } });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ codi: "CONFLICTE", revisio: 3 });
  });

  it("PATCH: adopta l'àmbit del primer mitjà municipal i ORGANITZACIO passa a ESPAI", async () => {
    usuari("u1", { globals: { altaveu: "EDIT", "altaveu.organitzacio": "EDIT" }, espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    com("u1");
    recurs("rA", E1);
    projecte("p1", { visibilitat: "ORGANITZACIO" });
    const r = await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 3, edicio: edicioAmb("rA") }), { params: { id: "p1" } });
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b).toMatchObject({ revisio: 4, visibilitat: "ESPAI", ambit: { espaiId: E1 } });
    expect(st.projectes.get("p1")).toMatchObject({ espaiMunicipalId: E1, visibilitat: "ESPAI", recursIds: ["rA"] });
    expect(audit.mock.calls[0][0]).toMatchObject({ action: "ALTAVEU_PROJECTE_UPDATE", espaiId: E1 });
  });

  it("PATCH: 422 AMBIT_INCOMPATIBLE si s'hi afegeix un mitjà d'un altre municipi", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }, { espaiId: E2, slug: "poble", altaveu: "EDIT" }] });
    com("u1");
    recurs("rB", E2);
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI" });
    const r = await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 3, edicio: edicioAmb("rB") }), { params: { id: "p1" } });
    expect(r.status).toBe(422);
    expect((await r.json()).codi).toBe("AMBIT_INCOMPATIBLE");
    expect(st.projectes.get("p1")!.revisio).toBe(3);
  });

  it("PATCH: només el propietari canvia la visibilitat; un lector no pot desar", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    usuari("u3", { espais: [{ espaiId: E1, slug: "vila", altaveu: "VIEW" }] });
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI", propietariId: "altre" });
    com("u1");
    expect((await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 3, visibilitat: "PRIVAT" }), { params: { id: "p1" } })).status).toBe(403);
    expect((await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 3, titol: "Canvi" }), { params: { id: "p1" } })).status).toBe(200);
    com("u3");
    expect((await projectePATCH(req("/api/altaveu/projectes/p1", "PATCH", { revisio: 4, titol: "Lector" }), { params: { id: "p1" } })).status).toBe(403);
  });

  it("DELETE: 403 a un membre de l'espai sense altaveu.eliminar; el propietari sí", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    usuari("u2", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI", propietariId: "u1" });
    com("u2");
    expect((await projecteDELETE(req("/api/altaveu/projectes/p1", "DELETE"), { params: { id: "p1" } })).status).toBe(403);
    com("u1");
    const r = await projecteDELETE(req("/api/altaveu/projectes/p1", "DELETE"), { params: { id: "p1" } });
    expect(r.status).toBe(204);
    expect(st.projectes.has("p1")).toBe(false);
    expect(audit.mock.calls.at(-1)![0]).toMatchObject({ action: "ALTAVEU_PROJECTE_DELETE", espaiId: E1 });
  });
});

// ─── Compartir ────────────────────────────────────────────────────────────────

describe("PUT /api/altaveu/projectes/[id]/membres", () => {
  it("amb àmbit, només amb membres de l'espai amb Altaveu", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    usuari("u2", { espais: [{ espaiId: E1, slug: "vila", altaveu: "VIEW" }] });
    usuari("u3", { globals: { altaveu: "EDIT" }, espais: [{ espaiId: E2, slug: "poble", altaveu: "EDIT" }] });
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "PRIVAT", propietariId: "u1" });
    com("u1");
    const fora = await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [{ userId: "u3", rol: "EDITOR" }] }), { params: { id: "p1" } });
    expect(fora.status).toBe(422);
    const ok = await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [{ userId: "u2", rol: "LECTOR" }] }), { params: { id: "p1" } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).membres).toEqual([{ userId: "u2", name: "U2", rol: "LECTOR" }]);
    expect(accions()).toContain("ALTAVEU_PROJECTE_MEMBRES_UPDATE");
  });

  it("només el propietari pot compartir; qui no el veu rep 404", async () => {
    usuari("u1", { espais: [{ espaiId: E1, slug: "vila", altaveu: "EDIT" }] });
    usuari("u4", { globals: { altaveu: "EDIT" } });
    projecte("p1", { espaiMunicipalId: E1, visibilitat: "ESPAI", propietariId: "altre" });
    com("u1");
    expect((await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [] }), { params: { id: "p1" } })).status).toBe(403);
    com("u4");
    expect((await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [] }), { params: { id: "p1" } })).status).toBe(404);
  });

  it("sense àmbit, només comptes de Clio amb la secció Altaveu", async () => {
    usuari("u1", { globals: { altaveu: "EDIT" } });
    usuari("u5", { globals: { altaveu: "NONE" } });
    usuari("u6", { municipiOnly: true, globals: { altaveu: "EDIT" } });
    usuari("u7", { globals: { altaveu: "VIEW" } });
    projecte("p1", { propietariId: "u1" });
    com("u1");
    for (const u of ["u5", "u6"]) {
      expect((await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [{ userId: u, rol: "EDITOR" }] }), { params: { id: "p1" } })).status).toBe(422);
    }
    expect((await membresPUT(req("/api/altaveu/projectes/p1/membres", "PUT", { membres: [{ userId: "u7", rol: "EDITOR" }] }), { params: { id: "p1" } })).status).toBe(200);
  });
});
