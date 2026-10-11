/**
 * Altaveu v3 · P7 — matriu d'accés de la col·laboració amb BD en memòria:
 *  - comentaris (G1): qui els veu i n'escriu, 404 a un altre municipi, mencions
 *    i autocompletat restringits a qui veu el projecte (mai d'un altre municipi);
 *  - aprovació (G2): permisos per acció i exportació bloquejada si cal aprovació;
 *  - enllaços públics (G3): només l'exportació de l'enllaç, cap dada del
 *    projecte ni del municipi, revocació/caducitat a cada petició, un token no
 *    obre res més, comentaris externs amb límit de freqüència;
 *  - bloqueig (G4) i calendari (G5) filtrats per accés.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { normalizeMunicipiPermisos } from "@/lib/municipi-permissions";

type Fila = Record<string, unknown> & { id: string };

const st = vi.hoisted(() => ({
  userId: "u1",
  ip: "10.0.0.1",
  usuaris: {} as Record<string, { id: string; name: string; role: string; municipiOnly: boolean; active: boolean; mcpOnly?: boolean; email?: string }>,
  globals: {} as Record<string, Record<string, string>>,
  membres: {} as Record<string, Array<{ espaiId: string; slug: string; permisos: Record<string, string> }>>,
  taules: {} as Record<string, Map<string, Record<string, unknown> & { id: string }>>,
  comptador: 0,
}));

const audit = vi.hoisted(() => vi.fn(async (p: Record<string, unknown>) => void p));
const notify = vi.hoisted(() => vi.fn(async (ids: string[], p: Record<string, unknown>) => (void p, ids.length)));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => (st.userId ? { user: { id: st.userId, name: st.usuaris[st.userId]?.name, email: `${st.userId}@x.cat`, role: "ASSESSOR", municipiOnly: st.usuaris[st.userId]?.municipiOnly ?? false } } : null)) }));
vi.mock("@/lib/permissions", () => ({ getEffectivePermissions: vi.fn(async (id: string) => st.globals[id] ?? {}) }));
vi.mock("@/lib/municipi-access", () => ({
  currentMunicipiUser: vi.fn(async (s: { user: { id: string } }) => ({ id: s.user.id, role: "ASSESSOR", municipiOnly: st.usuaris[s.user.id]?.municipiOnly ?? false })),
  isMasterMunicipi: vi.fn(() => false),
  rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos),
}));
vi.mock("@/lib/municipi-db", () => ({ rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos) }));
vi.mock("@/lib/audit-logger", () => ({ audit, getClientIp: () => st.ip, getUserAgent: () => null }));
// Seguretat (S14): els límits per IP de la revisió pública fan servir ipClientLimit (proxy de confiança)
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), ipClientLimit: () => st.ip }));
vi.mock("@/lib/notificacions", () => ({ notify }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/altaveu-p7-test/${p}`, ensureDir: vi.fn() }));
vi.mock("@/lib/drive-preview", () => ({
  FileNotFoundError: class extends Error {},
  serveFile: vi.fn(async (_req: Request, o: { absPath: string }) => new Response(`MP4:${o.absPath}`, { status: 200, headers: { "Content-Type": "video/mp4" } })),
}));
vi.mock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(async () => undefined), abortar: vi.fn() }));
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({
  carregarConsistori: vi.fn(async () => ({ regidors: new Map(), grups: new Map() })),
  dataPleDe: vi.fn(() => null),
  regidorsContext: vi.fn(() => []),
  regidorsRetol: vi.fn(() => []),
  segmentsContext: vi.fn(async () => ({ segments: [], paraulesReals: false })),
}));

// ─── BD en memòria (subconjunt de Prisma) ─────────────────────────────────────

vi.mock("@/lib/prisma", () => {
  const T = (n: string) => (st.taules[n] ??= new Map());
  const rel: Record<string, Record<string, (r: Record<string, unknown>) => unknown>> = {
    videoProjecte: {
      membres: (r) => (r.membresL as unknown[]) ?? [],
      espaiMunicipal: (r) => (r.espaiMunicipalId ? { id: r.espaiMunicipalId, slug: `slug-${r.espaiMunicipalId}`, nom: `Mun ${r.espaiMunicipalId}` } : null),
      ple: () => null,
      recursos: () => [],
    },
    videoExport: { projecte: (r) => fila("videoProjecte", r.projecteId as string), autor: () => null },
    videoEnllacRevisio: { export: (r) => fila("videoExport", r.exportId as string) },
    videoPublicacio: { projecte: (r) => fila("videoProjecte", r.projecteId as string) },
    municipiMembre: {
      user: (r) => st.usuaris[r.userId as string],
      espai: (r) => ({ id: r.espaiId, slug: r.slug, actiu: true }),
      rol: (r) => ({ sistema: false, permisos: r.permisos }),
    },
  };
  function fila(taula: string, id: string): Record<string, unknown> | null {
    const r = T(taula).get(id);
    if (!r) return null;
    const out: Record<string, unknown> = { ...r };
    for (const [k, f] of Object.entries(rel[taula] ?? {})) {
      if (taula === "videoProjecte" && k === "membres") out.membres = f(r);
      else Object.defineProperty(out, k, { get: () => f(r), enumerable: false, configurable: true });
    }
    return out;
  }
  function cond(v: unknown, c: unknown): boolean {
    if (c === null) return v === null || v === undefined;
    if (typeof c !== "object" || c instanceof Date) return c instanceof Date ? v instanceof Date && v.getTime() === c.getTime() : v === c;
    const o = c as Record<string, unknown>;
    if ("in" in o) return (o.in as unknown[]).includes(v);
    if ("notIn" in o) return !(o.notIn as unknown[]).includes(v);
    if ("not" in o) return !cond(v, o.not);
    if ("contains" in o) return typeof v === "string" && v.toLowerCase().includes(String(o.contains).toLowerCase());
    if ("gt" in o || "gte" in o || "lt" in o || "lte" in o) {
      const n = v instanceof Date ? v.getTime() : (v as number);
      const x = (k: string) => (o[k] instanceof Date ? (o[k] as Date).getTime() : (o[k] as number));
      return (!("gt" in o) || n > x("gt")) && (!("gte" in o) || n >= x("gte")) && (!("lt" in o) || n < x("lt")) && (!("lte" in o) || n <= x("lte"));
    }
    if ("some" in o) return Array.isArray(v) && v.some((x) => coincideix(x as Record<string, unknown>, o.some as Record<string, unknown>));
    if (v && typeof v === "object") return coincideix(v as Record<string, unknown>, o);
    return false;
  }
  function coincideix(r: Record<string, unknown>, w: Record<string, unknown> | undefined): boolean {
    if (!w) return true;
    return Object.entries(w).every(([k, c]) => {
      if (c === undefined) return true;
      if (k === "AND") return (c as Record<string, unknown>[]).every((x) => coincideix(r, x));
      if (k === "OR") return (c as Record<string, unknown>[]).some((x) => coincideix(r, x));
      if (k === "NOT") return !coincideix(r, c as Record<string, unknown>);
      return cond(r[k], c);
    });
  }
  function aplica(r: Record<string, unknown>, data: Record<string, unknown>) {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object" && "increment" in (v as object)) r[k] = ((r[k] as number) ?? 0) + (v as { increment: number }).increment;
      else r[k] = v;
    }
    r.updatedAt = new Date();
  }
  function model(taula: string) {
    const files = () => Array.from(T(taula).keys()).map((id) => fila(taula, id)!);
    const ordena = (l: Record<string, unknown>[], orderBy?: Record<string, string>) => {
      if (!orderBy) return l;
      const [k, dir] = Object.entries(orderBy)[0];
      return l.slice().sort((a, b) => ((a[k] as number | Date) < (b[k] as number | Date) ? -1 : 1) * (dir === "desc" ? -1 : 1));
    };
    return {
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => files().find((r) => coincideix(r, where)) ?? null),
      findFirst: vi.fn(async ({ where, orderBy }: { where?: Record<string, unknown>; orderBy?: Record<string, string> }) => ordena(files().filter((r) => coincideix(r, where)), orderBy)[0] ?? null),
      findMany: vi.fn(async ({ where, orderBy, take }: { where?: Record<string, unknown>; orderBy?: Record<string, string>; take?: number } = {}) => ordena(files().filter((r) => coincideix(r, where)), orderBy).slice(0, take ?? 1e9)),
      count: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => files().filter((r) => coincideix(r, where)).length),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) ?? `${taula.slice(5, 8)}${++st.comptador}`;
        T(taula).set(id, { createdAt: new Date(Date.now() + st.comptador), updatedAt: new Date(), ...data, id });
        return fila(taula, id);
      }),
      update: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const r = Array.from(T(taula).values()).find((x) => coincideix(fila(taula, x.id)!, where))!;
        aplica(r, data);
        return fila(taula, r.id);
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const l = Array.from(T(taula).values()).filter((x) => coincideix(fila(taula, x.id)!, where));
        l.forEach((r) => aplica(r, data));
        return { count: l.length };
      }),
      upsert: vi.fn(),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => T(taula).delete(where.id)),
      deleteMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const l = Array.from(T(taula).values()).filter((x) => coincideix(fila(taula, x.id)!, where));
        l.forEach((r) => T(taula).delete(r.id));
        return { count: l.length };
      }),
    };
  }
  const prisma: Record<string, unknown> = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => st.usuaris[where.id] ?? null),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => Object.values(st.usuaris).filter((u) => coincideix(u, where))),
    },
    municipiMembre: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const rows = Object.entries(st.membres).flatMap(([userId, l]) => l.map((m) => ({ userId, espaiId: m.espaiId, slug: m.slug, permisos: m.permisos })));
        return rows
          .filter((r) => (where.userId === undefined || r.userId === where.userId) && (where.espaiId === undefined || r.espaiId === where.espaiId))
          .filter((r) => !where.user || coincideix(st.usuaris[r.userId], where.user as Record<string, unknown>))
          .map((r) => ({ userId: r.userId, espai: { id: r.espaiId, slug: r.slug }, rol: { sistema: false, permisos: r.permisos } }));
      }),
    },
    espaiMunicipal: { findMany: vi.fn(async () => []), findUnique: vi.fn(async () => null) },
    videoProjecte: model("videoProjecte"),
    videoExport: model("videoExport"),
    videoComentari: model("videoComentari"),
    videoAprovacio: model("videoAprovacio"),
    videoEnllacRevisio: model("videoEnllacRevisio"),
    videoConfiguracio: model("videoConfiguracio"),
    videoPublicacio: model("videoPublicacio"),
    videoRecurs: model("videoRecurs"),
  };
  prisma.$transaction = vi.fn(async (arg: unknown) => (typeof arg === "function" ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[])));
  return { prisma };
});

import { GET as comentarisGET, POST as comentarisPOST } from "@/app/api/altaveu/projectes/[id]/comentaris/route";
import { DELETE as comentariDELETE, PATCH as comentariPATCH } from "@/app/api/altaveu/projectes/[id]/comentaris/[cid]/route";
import { GET as mencionsGET } from "@/app/api/altaveu/projectes/[id]/comentaris/mencions/route";
import { GET as aprovacioGET, POST as aprovacioPOST } from "@/app/api/altaveu/projectes/[id]/aprovacio/route";
import { POST as bloqueigPOST } from "@/app/api/altaveu/projectes/[id]/bloqueig/route";
import { GET as enllacosGET, POST as enllacosPOST } from "@/app/api/altaveu/exportacions/[id]/enllacos/route";
import { DELETE as enllacDELETE } from "@/app/api/altaveu/exportacions/[id]/enllacos/[eid]/route";
import { GET as publicGET } from "@/app/api/public/altaveu/revisio/[token]/route";
import { GET as publicVideoGET } from "@/app/api/public/altaveu/revisio/[token]/video/route";
import { POST as publicComentariPOST } from "@/app/api/public/altaveu/revisio/[token]/comentaris/route";
import { GET as calendariGET, POST as calendariPOST } from "@/app/api/altaveu/calendari/route";
import { comprovaAprovacioExport } from "@/lib/altaveu/colaboracio/exportacio";

// ─── Escenari ─────────────────────────────────────────────────────────────────

const PERM = (altaveu: string, extra: Record<string, string> = {}) => normalizeMunicipiPermisos({ plens: "VIEW", altaveu, ...extra });

function usuari(id: string, name: string, extra: Partial<{ municipiOnly: boolean }> = {}) {
  st.usuaris[id] = { id, name, role: "ASSESSOR", municipiOnly: false, active: true, mcpOnly: false, email: `${id}@x.cat`, ...extra };
}

function req(url: string, init?: { method?: string; body?: unknown }) {
  return new NextRequest(`http://localhost${url}`, { method: init?.method ?? "GET", body: init?.body !== undefined ? JSON.stringify(init.body) : undefined, headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined });
}

const P = (id: string) => ({ params: { id } });
let tokenA = "";

beforeEach(() => {
  st.taules = {};
  st.usuaris = {};
  st.globals = {};
  st.membres = {};
  st.comptador = 0;
  st.ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  audit.mockClear();
  notify.mockClear();
  // Municipi A: editora (u1), lectora (u2), aprovadora (u3). Municipi B: editor (u4). Sense Altaveu a A: u5 (membre amb NONE).
  usuari("u1", "Anna Editora");
  usuari("u2", "Berta Lectora");
  usuari("u3", "Carla Aprovadora");
  usuari("u4", "Dani de B", { municipiOnly: true });
  usuari("u5", "Eva sense permís");
  st.membres.u1 = [{ espaiId: "A", slug: "slug-A", permisos: PERM("EDIT") }];
  st.membres.u2 = [{ espaiId: "A", slug: "slug-A", permisos: PERM("VIEW") }];
  st.membres.u3 = [{ espaiId: "A", slug: "slug-A", permisos: PERM("VIEW", { "altaveu.aprovar": "EDIT" }) }];
  st.membres.u4 = [{ espaiId: "B", slug: "slug-B", permisos: PERM("EDIT", { "altaveu.aprovar": "EDIT" }) }];
  st.membres.u5 = [{ espaiId: "A", slug: "slug-A", permisos: PERM("NONE") }];
  const T = (n: string) => (st.taules[n] ??= new Map());
  const ara = new Date();
  T("videoProjecte").set("pA", { id: "pA", titol: "Projecte A", propietariId: "u1", espaiMunicipalId: "A", visibilitat: "ESPAI", membresL: [], estat: "ESBORRANY", revisio: 3, aprovatRevisio: null, aprovatPerId: null, aprovatAt: null, bloqueigUsuariId: null, bloqueigSessio: null, bloqueigFins: null, edicio: { secret: "EDICIO-SECRETA" }, createdAt: ara, updatedAt: ara });
  T("videoProjecte").set("pB", { id: "pB", titol: "Projecte B", propietariId: "u4", espaiMunicipalId: "B", visibilitat: "ESPAI", membresL: [], estat: "ESBORRANY", revisio: 1, edicio: {}, createdAt: ara, updatedAt: ara });
  const exp = (id: string, projecteId: string, extra: Record<string, unknown> = {}) =>
    T("videoExport").set(id, { id, projecteId, autorId: "u1", format: "9:16", preset: "web", tipus: "FINAL", estat: "COMPLETAT", path: `altaveu/projectes/${projecteId}/exports/${id}.mp4`, posterPath: null, srtPath: null, durada: 30, edicio: { secret: "EDICIO-SECRETA" }, edicioHash: "h", recursosRevisio: {}, procedencia: null, manifestPath: null, createdAt: ara, ...extra });
  exp("eA", "pA");
  exp("eA2", "pA");
  exp("eB", "pB");
  exp("eApend", "pA", { estat: "RENDERITZANT", path: null });
  tokenA = crypto.randomBytes(32).toString("base64url");
  T("videoEnllacRevisio").set("lA", { id: "lA", exportId: "eA", projecteId: "pA", tokenHash: crypto.createHash("sha256").update(tokenA).digest("hex"), nom: "Per a l'alcaldia", creatPerId: "u1", caducaAt: new Date(Date.now() + 86_400_000), revocatAt: null, permetComentaris: true, accessos: 0, darrerAccesAt: null, createdAt: ara });
  T("videoComentari").set("cIntern", { id: "cIntern", projecteId: "pA", exportId: null, pareId: null, autorId: "u1", nomExtern: null, enllacId: null, sequenciaId: null, t: 1, tFi: null, text: "Comentari intern de l'equip", mencions: [], resolt: false, resoltPerId: null, resoltAt: null, createdAt: ara, updatedAt: ara });
  st.userId = "u1";
});

// ─── G1 Comentaris ────────────────────────────────────────────────────────────

describe("G1 · comentaris: matriu d'accés", () => {
  it.each([
    ["u1", 200],
    ["u2", 200],
    ["u3", 200],
    ["u4", 404],
    ["u5", 404],
  ])("%s llegeix els comentaris de pA → %s", async (u, status) => {
    st.userId = u;
    const r = await comentarisGET(req("/api/altaveu/projectes/pA/comentaris"), P("pA"));
    expect(r.status).toBe(status);
  });

  it("un lector pot comentar; un usuari d'un altre municipi no (404, no 403)", async () => {
    st.userId = "u2";
    const ok = await comentarisPOST(req("/x", { method: "POST", body: { t: 2.5, tFi: 4, text: "Revisa aquí" } }), P("pA"));
    expect(ok.status).toBe(201);
    st.userId = "u4";
    const no = await comentarisPOST(req("/x", { method: "POST", body: { t: 1, text: "intrús" } }), P("pA"));
    expect(no.status).toBe(404);
    expect(Array.from(st.taules.videoComentari.values()).some((c) => c.text === "intrús")).toBe(false);
  });

  it("les mencions d'usuaris sense accés (altre municipi, sense permís) es descarten i no es notifiquen", async () => {
    const r = await comentarisPOST(req("/x", { method: "POST", body: { t: 1, text: "@Berta @Dani @Eva", mencions: ["u2", "u4", "u5"] } }), P("pA"));
    expect(r.status).toBe(201);
    const { comentari } = (await r.json()) as { comentari: { mencions: Array<{ id: string }> } };
    expect(comentari.mencions.map((m) => m.id)).toEqual(["u2"]);
    const notificats = notify.mock.calls.flatMap((c) => c[0] as string[]);
    expect(notificats).toEqual(["u2"]);
    expect(notify.mock.calls[0][1]).toMatchObject({ tipus: "ALTAVEU" });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ALTAVEU_COMENTARI_CREATE", espaiId: "A" }));
  });

  it("l'autocompletat de mencions només ofereix qui veu el projecte", async () => {
    const r = await mencionsGET(req("/api/altaveu/projectes/pA/comentaris/mencions?q="), P("pA"));
    const { usuaris } = (await r.json()) as { usuaris: Array<{ id: string }> };
    const ids = usuaris.map((u) => u.id).sort();
    expect(ids).toEqual(["u2", "u3"]);
    st.userId = "u4";
    expect((await mencionsGET(req("/api/altaveu/projectes/pA/comentaris/mencions?q=a"), P("pA"))).status).toBe(404);
  });

  it("resoldre i eliminar: el lector no pot tocar el comentari d'una altra persona", async () => {
    st.userId = "u2";
    const p = await comentariPATCH(req("/x", { method: "PATCH", body: { resolt: true } }), { params: { id: "pA", cid: "cIntern" } });
    expect(p.status).toBe(403);
    const d = await comentariDELETE(req("/x", { method: "DELETE" }), { params: { id: "pA", cid: "cIntern" } });
    expect(d.status).toBe(403);
    st.userId = "u1";
    const ok = await comentariPATCH(req("/x", { method: "PATCH", body: { resolt: true } }), { params: { id: "pA", cid: "cIntern" } });
    expect(ok.status).toBe(200);
    expect(st.taules.videoComentari.get("cIntern")!.resolt).toBe(true);
  });

  it("un comentari no es pot tocar a través d'un altre projecte", async () => {
    st.userId = "u4";
    const r = await comentariPATCH(req("/x", { method: "PATCH", body: { resolt: true } }), { params: { id: "pB", cid: "cIntern" } });
    expect(r.status).toBe(404);
  });
});

// ─── G2 Aprovació ─────────────────────────────────────────────────────────────

describe("G2 · aprovació", () => {
  it("flux complet: enviar (editora) → aprovar (aprovadora) amb historial i auditoria", async () => {
    const env = await aprovacioPOST(req("/x", { method: "POST", body: { accio: "ENVIA", revisio: 3, revisors: ["u3", "u2", "u4"] } }), P("pA"));
    expect(env.status).toBe(200);
    expect(st.taules.videoProjecte.get("pA")!.estat).toBe("EN_REVISIO");
    // només la revisora que pot aprovar (u3) rep la sol·licitud; mai la de B
    expect(notify.mock.calls.flatMap((c) => c[0] as string[])).toEqual(["u3"]);
    st.userId = "u2";
    expect((await aprovacioPOST(req("/x", { method: "POST", body: { accio: "APROVA", revisio: 3 } }), P("pA"))).status).toBe(403);
    st.userId = "u4";
    expect((await aprovacioPOST(req("/x", { method: "POST", body: { accio: "APROVA", revisio: 3 } }), P("pA"))).status).toBe(404);
    st.userId = "u3";
    const ap = await aprovacioPOST(req("/x", { method: "POST", body: { accio: "APROVA", revisio: 3, comentari: "Endavant" } }), P("pA"));
    expect(ap.status).toBe(200);
    const body = (await ap.json()) as { estat: string; historial: Array<{ accio: string }>; aprovatRevisio: number };
    expect(body.estat).toBe("APROVAT");
    expect(body.aprovatRevisio).toBe(3);
    expect(body.historial.map((h) => h.accio)).toEqual(["APROVA", "ENVIA"]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ALTAVEU_APROVACIO", espaiId: "A" }));
  });

  it("demanar canvis exigeix comentari; una revisió antiga dona conflicte", async () => {
    st.taules.videoProjecte.get("pA")!.estat = "EN_REVISIO";
    st.userId = "u3";
    expect((await aprovacioPOST(req("/x", { method: "POST", body: { accio: "DEMANA_CANVIS", revisio: 3 } }), P("pA"))).status).toBe(422);
    expect((await aprovacioPOST(req("/x", { method: "POST", body: { accio: "APROVA", revisio: 2 } }), P("pA"))).status).toBe(409);
  });

  it("GET informa si l'usuari pot aprovar", async () => {
    st.userId = "u3";
    const a = (await (await aprovacioGET(req("/x"), P("pA"))).json()) as { potAprovar: boolean };
    expect(a.potAprovar).toBe(true);
    st.userId = "u2";
    const b = (await (await aprovacioGET(req("/x"), P("pA"))).json()) as { potAprovar: boolean };
    expect(b.potAprovar).toBe(false);
  });

  it("exportació FINAL bloquejada si l'espai exigeix aprovació (i la revisió aprovada no és l'actual)", async () => {
    const sessio = { user: { id: "u1", email: "u1@x.cat" } } as never;
    expect(await comprovaAprovacioExport({ id: "pA", espaiMunicipalId: "A" }, sessio, null)).toBeNull();
    st.taules.videoConfiguracio = new Map([["cfg", { id: "cfg", ambit: "ESPAI", espaiMunicipalId: "A", exigirAprovacio: true, dades: null }]]);
    const r = await comprovaAprovacioExport({ id: "pA", espaiMunicipalId: "A" }, sessio, null);
    expect(r?.status).toBe(409);
    expect(((await r!.json()) as { code: string }).code).toBe("APROVACIO_REQUERIDA");
    Object.assign(st.taules.videoProjecte.get("pA")!, { estat: "APROVAT", aprovatRevisio: 3 });
    expect(await comprovaAprovacioExport({ id: "pA", espaiMunicipalId: "A" }, sessio, null)).toBeNull();
    st.taules.videoProjecte.get("pA")!.revisio = 4;
    expect((await comprovaAprovacioExport({ id: "pA", espaiMunicipalId: "A" }, sessio, null))?.status).toBe(409);
    // La configuració d'un municipi no afecta un altre
    expect(await comprovaAprovacioExport({ id: "pB", espaiMunicipalId: "B" }, sessio, null)).toBeNull();
  });
});

// ─── G3 Enllaços públics ──────────────────────────────────────────────────────

describe("G3 · enllaços de revisió", () => {
  it("crear i llistar enllaços requereix poder editar el projecte; d'un altre municipi, 404", async () => {
    st.userId = "u2";
    expect((await enllacosPOST(req("/x", { method: "POST", body: { dies: 3 } }), P("eA"))).status).toBe(403);
    expect((await enllacosGET(req("/x"), P("eA"))).status).toBe(403);
    st.userId = "u4";
    expect((await enllacosPOST(req("/x", { method: "POST", body: { dies: 3 } }), P("eA"))).status).toBe(404);
    st.userId = "u1";
    expect((await enllacosPOST(req("/x", { method: "POST", body: { dies: 3 } }), P("eApend"))).status).toBe(409);
    const r = await enllacosPOST(req("/x", { method: "POST", body: { dies: 3, nom: "Premsa" } }), P("eA"));
    expect(r.status).toBe(201);
    const { enllac } = (await r.json()) as { enllac: { url: string; id: string } };
    const token = enllac.url.split("/").pop()!;
    // a la BD només hi ha el hash
    const fila = st.taules.videoEnllacRevisio.get(enllac.id)!;
    expect(fila.tokenHash).toBe(crypto.createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(fila)).not.toContain(token);
    const llista = (await (await enllacosGET(req("/x"), P("eA"))).json()) as { enllacos: Array<{ url?: string }> };
    expect(llista.enllacos.every((e) => !e.url)).toBe(true);
  });

  it("la revisió pública només exposa l'exportació (cap edició, recurs, municipi ni comentari intern)", async () => {
    st.userId = "";
    const r = await publicGET(req(`/api/public/altaveu/revisio/${tokenA}?visita=1`), { params: { token: tokenA } });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const d = (await r.json()) as Record<string, unknown>;
    expect(Object.keys(d).sort()).toEqual(["caducaAt", "comentaris", "durada", "format", "permetComentaris", "posterUrl", "procedencia", "titol", "videoUrl"]);
    const json = JSON.stringify(d);
    for (const prohibit of ["EDICIO-SECRETA", "pA", "eA", "slug-A", "Mun A", "u1", "Anna", "Comentari intern", "Per a l'alcaldia", "lA"]) expect(json).not.toContain(prohibit);
    expect(d.videoUrl).toBe(`/api/public/altaveu/revisio/${tokenA}/video`);
    expect(st.taules.videoEnllacRevisio.get("lA")!.accessos).toBe(1);
  });

  it("el vídeo públic serveix NOMÉS el fitxer de l'exportació de l'enllaç", async () => {
    st.userId = "";
    const r = await publicVideoGET(req(`/x`), { params: { token: tokenA } });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("MP4:/tmp/altaveu-p7-test/altaveu/projectes/pA/exports/eA.mp4");
  });

  it("token inventat, revocat o caducat → 404 a cada petició (també al vídeo i als comentaris)", async () => {
    st.userId = "";
    const fals = crypto.randomBytes(32).toString("base64url");
    expect((await publicGET(req("/x"), { params: { token: fals } })).status).toBe(404);
    expect((await publicGET(req("/x"), { params: { token: "../../etc" } })).status).toBe(404);
    // revoca (com a editora)
    st.userId = "u1";
    expect((await enllacDELETE(req("/x", { method: "DELETE" }), { params: { id: "eA", eid: "lA" } })).status).toBe(200);
    st.userId = "";
    expect((await publicGET(req("/x"), { params: { token: tokenA } })).status).toBe(404);
    expect((await publicVideoGET(req("/x"), { params: { token: tokenA } })).status).toBe(404);
    expect((await publicComentariPOST(req("/x", { method: "POST", body: { nom: "X", t: 1, text: "hola" } }), { params: { token: tokenA } })).status).toBe(404);
    // caducat
    Object.assign(st.taules.videoEnllacRevisio.get("lA")!, { revocatAt: null, caducaAt: new Date(Date.now() - 1000) });
    expect((await publicVideoGET(req("/x"), { params: { token: tokenA } })).status).toBe(404);
  });

  it("revocar un enllaç a través d'una altra exportació no funciona", async () => {
    expect((await enllacDELETE(req("/x", { method: "DELETE" }), { params: { id: "eA2", eid: "lA" } })).status).toBe(404);
    st.userId = "u4";
    expect((await enllacDELETE(req("/x", { method: "DELETE" }), { params: { id: "eB", eid: "lA" } })).status).toBe(404);
    expect(st.taules.videoEnllacRevisio.get("lA")!.revocatAt).toBeNull();
  });

  it("si l'exportació deixa de ser vàlida (p. ex. es torna a renderitzar), l'enllaç no serveix res", async () => {
    Object.assign(st.taules.videoExport.get("eA")!, { estat: "RENDERITZANT", path: null });
    expect((await publicVideoGET(req("/x"), { params: { token: tokenA } })).status).toBe(404);
  });

  it("comentaris externs: queden a l'exportació, es veuen només amb el seu enllaç i tenen límit", async () => {
    st.userId = "";
    const r = await publicComentariPOST(req("/x", { method: "POST", body: { nom: "Periodista", t: 3, tFi: 5, text: "Aquí s'entén malament" } }), { params: { token: tokenA } });
    expect(r.status).toBe(201);
    const c = Array.from(st.taules.videoComentari.values()).find((x) => x.nomExtern === "Periodista")!;
    expect(c).toMatchObject({ projecteId: "pA", exportId: "eA", enllacId: "lA" });
    expect(c.autorId ?? null).toBeNull();
    const d = (await r.json()) as { comentaris: Array<{ text: string }> };
    expect(d.comentaris.map((x) => x.text)).toEqual(["Aquí s'entén malament"]);
    // l'equip el veu a l'editor
    st.userId = "u2";
    const intern = (await (await comentarisGET(req("/x"), P("pA"))).json()) as { comentaris: Array<{ nomExtern: string | null }> };
    expect(intern.comentaris.some((x) => x.nomExtern === "Periodista")).toBe(true);
    // límit per IP
    st.userId = "";
    let darrer = 0;
    for (let i = 0; i < 8; i++) darrer = (await publicComentariPOST(req("/x", { method: "POST", body: { nom: "Bot", t: 1, text: `spam ${i}` } }), { params: { token: tokenA } })).status;
    expect(darrer).toBe(429);
    // parany: es respon 201 però no es desa
    st.ip = "10.9.9.9";
    const n = st.taules.videoComentari.size;
    expect((await publicComentariPOST(req("/x", { method: "POST", body: { nom: "Bot", t: 1, text: "x", web: "http://spam" } }), { params: { token: tokenA } })).status).toBe(201);
    expect(st.taules.videoComentari.size).toBe(n);
  });

  it("enllaç sense comentaris: 403", async () => {
    st.taules.videoEnllacRevisio.get("lA")!.permetComentaris = false;
    st.userId = "";
    expect((await publicComentariPOST(req("/x", { method: "POST", body: { nom: "X", t: 1, text: "hola" } }), { params: { token: tokenA } })).status).toBe(403);
  });
});

// ─── G4 i G5 ──────────────────────────────────────────────────────────────────

describe("G4 · bloqueig", () => {
  it("una editora el pren; una altra sessió queda en lectura; prendre el control queda auditat; lectors i altres municipis no", async () => {
    const s1 = { sessio: "sessio-u1-xxxxxx" };
    const a = (await (await bloqueigPOST(req("/x", { method: "POST", body: s1 }), P("pA"))).json()) as { meu: boolean };
    expect(a.meu).toBe(true);
    const b = (await (await bloqueigPOST(req("/x", { method: "POST", body: { sessio: "una-altra-pestanya" } }), P("pA"))).json()) as { meu: boolean; usuari: { id: string } };
    expect(b).toMatchObject({ meu: false, usuari: { id: "u1" } });
    const c = (await (await bloqueigPOST(req("/x", { method: "POST", body: { sessio: "una-altra-pestanya", pren: true } }), P("pA"))).json()) as { meu: boolean };
    expect(c.meu).toBe(true);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ALTAVEU_BLOQUEIG_PREN" }));
    st.userId = "u2";
    expect((await bloqueigPOST(req("/x", { method: "POST", body: s1 }), P("pA"))).status).toBe(403);
    st.userId = "u4";
    expect((await bloqueigPOST(req("/x", { method: "POST", body: s1 }), P("pA"))).status).toBe(404);
  });
});

describe("G5 · calendari", () => {
  it("cada municipi només veu les entrades dels seus projectes", async () => {
    const dataHora = new Date(Date.now() + 86_400_000).toISOString();
    expect((await calendariPOST(req("/x", { method: "POST", body: { projecteId: "pA", exportId: "eA", xarxa: "instagram", dataHora } }))).status).toBe(201);
    // no es pot vincular una exportació d'un altre projecte
    expect((await calendariPOST(req("/x", { method: "POST", body: { projecteId: "pA", exportId: "eB", xarxa: "x", dataHora } }))).status).toBe(404);
    st.userId = "u4";
    expect((await calendariPOST(req("/x", { method: "POST", body: { projecteId: "pA", xarxa: "x", dataHora } }))).status).toBe(404);
    expect((await calendariPOST(req("/x", { method: "POST", body: { projecteId: "pB", xarxa: "tiktok", dataHora } }))).status).toBe(201);
    const deB = (await (await calendariGET(req("/api/altaveu/calendari"))).json()) as { publicacions: Array<{ projecteId: string }> };
    expect(deB.publicacions.map((p) => p.projecteId)).toEqual(["pB"]);
    st.userId = "u2";
    const deA = (await (await calendariGET(req("/api/altaveu/calendari"))).json()) as { publicacions: Array<{ projecteId: string; espai?: unknown }> };
    expect(deA.publicacions.map((p) => p.projecteId)).toEqual(["pA"]);
    const filtrat = (await (await calendariGET(req("/api/altaveu/calendari?ambit=mun:slug-B"))).json()) as { publicacions: unknown[] };
    expect(filtrat.publicacions).toEqual([]);
  });
});

describe("G3 · middleware i superfície pública", () => {
  const ROOT = path.resolve(__dirname, "..");

  it("el middleware deixa passar la pàgina i l'API públiques sense sessió (també al subdomini)", () => {
    const src = fs.readFileSync(path.join(ROOT, "middleware.ts"), "utf8");
    const publics = src.match(/const PUBLIC_PATHS = \[([^\]]+)\]/)?.[1] ?? "";
    expect(publics).toContain('"/share/"');
    expect(publics).toContain('"/api/public/"');
    expect(src.match(/const MUNICIPI_HOST_PASSTHROUGH = \[([^\]]+)\]/)?.[1]).toContain('"/share/altaveu/"');
  });

  it("les rutes públiques no fan servir els guards de sessió ni llegeixen l'edició o els recursos", () => {
    const dir = path.join(ROOT, "app/api/public/altaveu");
    const fitxers: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : fitxers.push(path.join(d, e.name))));
    walk(dir);
    walk(path.join(ROOT, "app/share/altaveu"));
    expect(fitxers.length).toBeGreaterThanOrEqual(5);
    for (const f of fitxers) {
      const src = fs.readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/requireProjecte|requireExport|requireAltaveuApi|videoRecurs|edicio:/);
    }
    const lib = fs.readFileSync(path.join(ROOT, "lib/altaveu/colaboracio/revisio-publica.ts"), "utf8");
    expect(lib).not.toMatch(/edicio: true|videoRecurs|recursos:/);
  });
});
