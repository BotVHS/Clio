/**
 * Integració amb PostgreSQL REAL (s'omet si no hi ha CLIO_TEST_DATABASE_URL):
 *  - cerca vectorial amb pgvector i amb la cache en memòria: mateix ordre, filtre
 *    per model, dimensió i tipus;
 *  - autenticació de claus MCP: prefix nou i antic, caducitat, revocació i abast.
 *
 *   CLIO_TEST_DATABASE_URL=postgresql://... npx vitest run __tests__/mcp-integracio-bd.test.ts
 * (la BD ha de tenir l'esquema aplicat: npx prisma db push)
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const URL_BD = process.env.CLIO_TEST_DATABASE_URL;
if (URL_BD) process.env.DATABASE_URL = URL_BD;

vi.mock("@/lib/redis", () => ({ getRedis: () => null, isRedisConfigured: () => false, createQueueConnection: () => null }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined), getClientIp: () => null, getUserAgent: () => null }));

describe.skipIf(!URL_BD)("MCP amb BD real", () => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  let prisma: typeof import("@/lib/prisma").prisma;
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  let vect: typeof import("@/lib/cerca-vectorial");
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  let auth: typeof import("@/lib/mcp-auth");
  const userId = "u-test-mcp";

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    vect = await import("@/lib/cerca-vectorial");
    auth = await import("@/lib/mcp-auth");
    await prisma.documentConeixement.deleteMany({ where: { id: { startsWith: "dv-" } } });
    await prisma.mcpApiKey.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.user.create({ data: { id: userId, email: "mcp-test@clio.cat", name: "Test MCP", passwordHash: "x", role: "ASSESSOR" } });
    const docs: Array<[string, number[], string, string]> = [
      ["dv-a", [1, 0, 0], "m1", "ALTRE"],
      ["dv-b", [0.9, 0.1, 0], "m1", "NOTA_PREMSA"],
      ["dv-c", [0, 1, 0], "m1", "ALTRE"],
      ["dv-d", [1, 0, 0], "m2", "ALTRE"], // altre model: mai comparable
      ["dv-e", [1, 0, 0, 0], "m1", "ALTRE"], // altra dimensió
    ];
    for (const [id, embedding, embeddingModel, tipus] of docs) {
      await prisma.documentConeixement.create({
        data: { id, nom: id, fitxerNom: `${id}.txt`, mimetype: "text/plain", mida: 1, rutaFisica: "x", tipus, contingut: "x", embedding, embeddingModel, embeddingAt: new Date(), autorId: userId } as never,
      });
    }
  });

  afterAll(async () => {
    await prisma.documentConeixement.deleteMany({ where: { id: { startsWith: "dv-" } } });
    await prisma.mcpApiKey.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  for (const pg of [true, false]) {
    it(`cerca vectorial ${pg ? "amb pgvector" : "amb la cache en memòria"}`, async () => {
      const { logger } = await import("@/lib/logger");
      const avis = vi.spyOn(logger, "warn");
      if (pg) {
        // Cal l'extensió instal·lada al servidor PostgreSQL de proves
        const ok = await prisma.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS vector").then(() => true, () => false);
        if (!ok) return;
      }
      vect._reiniciarCercaVectorial(pg);
      const r = await vect.cercaVectorial("DocumentConeixement", [1, 0, 0], { limit: 10, model: "m1" });
      expect(r.map((x) => x.id)).toEqual(["dv-a", "dv-b", "dv-c"]);
      expect(r[0].score).toBeCloseTo(1, 5);
      expect(r[2].score).toBeCloseTo(0, 5);
      const t = await vect.cercaVectorial("DocumentConeixement", [1, 0, 0], { limit: 10, model: "m1", filtre: { tipus: "NOTA_PREMSA" } });
      expect(t.map((x) => x.id)).toEqual(["dv-b"]);
      // Sense recaure en la cache per un error de pgvector
      expect(avis.mock.calls.filter((c) => String(c[1]).includes("pgvector ha fallat"))).toEqual([]);
      avis.mockRestore();
    });
  }

  it("detecta pgvector a la BD", async () => {
    vect._reiniciarCercaVectorial(null);
    const r = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM pg_available_extensions WHERE name = 'vector'`;
    expect(await vect.pgvectorDisponible()).toBe(Number(r[0].n) > 0);
  });

  it("autentica claus amb prefix nou i antic, respecta caducitat, revocació i abast", async () => {
    const req = (k: string) => new Request("https://clio.test/api/mcp", { headers: { authorization: `Bearer ${k}` } });
    const nova = auth.generateMcpApiKey();
    const antiga = auth.generateMcpApiKey();
    const caducada = auth.generateMcpApiKey();
    await prisma.mcpApiKey.createMany({
      data: [
        { id: "k-nova", userId, name: "nova", keyPrefix: auth.mcpApiKeyPrefix(nova), keyHash: await auth.hashMcpApiKey(nova), permisos: { ambits: { decrets: "LECTURA" }, municipis: ["vic"] } },
        { id: "k-antiga", userId, name: "antiga", keyPrefix: antiga.slice(0, 16), keyHash: await auth.hashMcpApiKey(antiga) },
        { id: "k-caducada", userId, name: "caducada", keyPrefix: auth.mcpApiKeyPrefix(caducada), keyHash: await auth.hashMcpApiKey(caducada), expiresAt: new Date(Date.now() - 1000) },
      ],
    });
    expect(auth.mcpApiKeyPrefix(nova)).toHaveLength(25);

    const a = await auth.authenticateMcpRequest(req(nova));
    expect(a).toMatchObject({ apiKeyId: "k-nova", tipus: "CLAU", permisos: { ambits: { decrets: "LECTURA" }, municipis: ["vic"] } });
    const b = await auth.authenticateMcpRequest(req(antiga));
    expect(b?.apiKeyId).toBe("k-antiga");
    expect(Object.keys(b!.permisos.ambits).length).toBeGreaterThan(10); // anterior a l'abast: complet
    expect(await auth.authenticateMcpRequest(req(caducada))).toBeNull();
    await prisma.mcpApiKey.update({ where: { id: "k-nova" }, data: { revokedAt: new Date() } });
    expect(await auth.authenticateMcpRequest(req(nova))).toBeNull();
  });
});
