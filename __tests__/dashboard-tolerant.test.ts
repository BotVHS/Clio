import { describe, it, expect, vi, beforeEach } from "vitest";

// Regressió (revisió global): /api/dashboard no ha de donar 500 si Redis no
// respon o si una consulta d'un bloc falla; la cache no ha d'esperar Redis caigut.

const redis = { status: "reconnecting", get: vi.fn(), set: vi.fn() };
vi.mock("@/lib/redis", () => ({ getRedis: () => redis }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api-permissions", () => ({
  checkPermission: vi.fn(async () => ({ ok: true, session: { user: { id: "u1", role: "ADMIN" } } })),
}));
const prisma = {
  intervencio: { count: vi.fn(async () => 7) },
  alertaNoticia: { count: vi.fn(), findMany: vi.fn() },
  driveNode: { findMany: vi.fn(async () => [{ id: "f1" }]) },
};
vi.mock("@/lib/prisma", () => ({ prisma }));

beforeEach(() => {
  vi.clearAllMocks();
  redis.status = "reconnecting";
});

describe("getOrSetCache", () => {
  it("amb Redis no a punt calcula en directe sense fer-hi crides", async () => {
    const { getOrSetCache } = await import("@/lib/cache");
    const v = await getOrSetCache("k", 10, async () => 42);
    expect(v).toBe(42);
    expect(redis.get).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it("amb Redis a punt fa servir la cache", async () => {
    redis.status = "ready";
    redis.get.mockResolvedValueOnce(JSON.stringify(5));
    const { getOrSetCache } = await import("@/lib/cache");
    expect(await getOrSetCache("k", 10, async () => 42)).toBe(5);
  });
});

describe("GET /api/dashboard", () => {
  it("un bloc que falla no tomba la resposta (200 parcial)", async () => {
    prisma.alertaNoticia.count.mockRejectedValueOnce(new Error('relation "AlertaNoticia" does not exist'));
    prisma.alertaNoticia.findMany.mockRejectedValueOnce(new Error('relation "AlertaNoticia" does not exist'));
    const { GET } = await import("@/app/api/dashboard/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ statsTotal: 7, unreadAlerts: 0, recentAlerts: [], recentFiles: [{ id: "f1" }], parcial: true });
    expect(body.blocsNoDisponibles).toEqual(["unreadAlerts", "recentAlerts"]);
  });

  it("sense errors no marca la resposta com a parcial", async () => {
    prisma.alertaNoticia.count.mockResolvedValueOnce(2);
    prisma.alertaNoticia.findMany.mockResolvedValueOnce([]);
    const { GET } = await import("@/app/api/dashboard/route");
    const body = await (await GET()).json();
    expect(body.unreadAlerts).toBe(2);
    expect(body.parcial).toBeUndefined();
  });

  it("la mida BigInt dels fitxers es serialitza com a número (resposta i cache)", async () => {
    redis.status = "ready";
    redis.get.mockResolvedValueOnce(null);
    prisma.alertaNoticia.count.mockResolvedValueOnce(0);
    prisma.alertaNoticia.findMany.mockResolvedValueOnce([]);
    prisma.driveNode.findMany.mockResolvedValueOnce([{ id: "f1", mida: BigInt(2048) }] as never);
    const { GET } = await import("@/app/api/dashboard/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).recentFiles).toEqual([{ id: "f1", mida: 2048 }]);
    expect(JSON.parse(redis.set.mock.calls[0][1]).recentFiles[0].mida).toBe(2048);
  });
});
