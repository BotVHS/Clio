/**
 * Altaveu — S15 (docs/altaveu/revisio-seguretat.md): restaurar una versió torna
 * a validar els mitjans (visibles o ja al projecte) i la no-barreja de municipis.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  videoProjecte: { findUnique: vi.fn(), updateMany: vi.fn() },
  videoRecurs: { findMany: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined), getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));
vi.mock("@/lib/altaveu/cua", () => ({ encuarRender: vi.fn(), posicionsCua: vi.fn(async () => new Map()), abortar: vi.fn() }));
const versions = vi.hoisted(() => ({ detallVersio: vi.fn(), creaVersio: vi.fn(async () => null) }));
vi.mock("@/lib/altaveu/versions", () => versions);
const acc = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("@/lib/altaveu/acces", async (orig) => {
  const m = await orig<typeof import("@/lib/altaveu/acces")>();
  return { ...m, requireProjecte: vi.fn(async () => ({ ok: true, ctx: acc.ctx, session: { user: { id: "u1" } }, projecte: { id: "p1" }, nivell: "EDIT" })) };
});

import { NextRequest } from "next/server";
import { construeixContext } from "@/lib/altaveu/acces";
import { fullMunicipiPermisos } from "@/lib/municipi-permissions";
import { edicioPerDefecte, nouClipVideo } from "@/lib/altaveu/edicio";
import { POST } from "@/app/api/altaveu/projectes/[id]/versions/[vid]/restaura/route";

const edicio = (...ids: string[]) => {
  const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
  (e.pistes[0].clips as unknown[]).push(...ids.map((id) => nouClipVideo(id, 0, 2)));
  return e;
};
const req = () => new NextRequest("http://x/api", { method: "POST", body: JSON.stringify({ revisio: 1 }) });
const P = { params: { id: "p1", vid: "v1" } };

beforeEach(() => {
  vi.clearAllMocks();
  acc.ctx = construeixContext({ id: "u1", role: "USER" as never, municipiOnly: false }, { altaveu: "EDIT" }, [
    { id: "espaiA", slug: "a", permisos: fullMunicipiPermisos() },
    { id: "espaiB", slug: "b", permisos: fullMunicipiPermisos() },
  ]);
  db.videoProjecte.findUnique.mockResolvedValue({ espaiMunicipalId: "espaiA", visibilitat: "ESPAI", recursos: [], revisio: 2 });
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({ videoProjecte: { updateMany: async () => ({ count: 1 }), findUnique: async () => ({ estat: "ESBORRANY" }) }, videoProjecteRecurs: { deleteMany: async () => ({}), createMany: async () => ({}) } }));
});

describe("S15 · restaurar una versió", () => {
  it("rebutja mitjans que l'usuari no veu", async () => {
    versions.detallVersio.mockResolvedValue({ edicio: edicio("alie"), revisio: 1 });
    db.videoRecurs.findMany.mockImplementation(async ({ where }: { where: { OR?: unknown } }) => (where.OR ? [] : [{ id: "alie" }]));
    const r = await POST(req(), P);
    expect(r.status).toBe(422);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("rebutja barrejar dos municipis", async () => {
    versions.detallVersio.mockResolvedValue({ edicio: edicio("deB"), revisio: 1 });
    db.videoRecurs.findMany.mockImplementation(async ({ where }: { where: { OR?: unknown } }) => (where.OR ? [{ id: "deB", espaiMunicipalId: "espaiB" }] : [{ id: "deB" }]));
    const r = await POST(req(), P);
    expect(r.status).toBe(422);
    expect(((await r.json()) as { code: string }).code).toBe("AMBIT_INCOMPATIBLE");
  });
  it("restaura amb mitjans visibles del mateix municipi", async () => {
    versions.detallVersio.mockResolvedValue({ edicio: edicio("deA"), revisio: 1 });
    db.videoRecurs.findMany.mockImplementation(async ({ where }: { where: { OR?: unknown } }) => (where.OR ? [{ id: "deA", espaiMunicipalId: "espaiA" }] : [{ id: "deA" }]));
    const r = await POST(req(), P);
    expect(r.status).toBe(200);
  });
});
