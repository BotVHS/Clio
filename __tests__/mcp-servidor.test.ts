/**
 * Servidor MCP sencer (lib/mcp-servidor.ts + lib/mcp-registre.ts) amb un client
 * MCP en memòria:
 *  - cada eina registrada és al catàleg (lib/mcp-cataleg.ts) i viceversa;
 *  - totes tenen anotacions coherents amb el catàleg i esquema d'entrada;
 *  - l'abast de la clau amaga eines (tools/list) i rebutja crides (SCOPE);
 *  - els errors porten codi i pista, i les respostes JSON, structuredContent;
 *  - els permisos de Clio de l'usuari també amaguen eines.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => {
  const buit = () => new Proxy({}, { get: () => vi.fn(async () => null) });
  return { prisma: new Proxy({}, { get: (_t, k) => (k === "$transaction" ? vi.fn() : buit()) }) };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined), getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null, isRedisConfigured: () => false, createQueueConnection: () => null }));
vi.mock("@/lib/mcp-municipis", async (orig) => {
  const real = await orig<typeof import("@/lib/mcp-municipis")>();
  return {
    ...real,
    llistarMunicipis: vi.fn(async () => [{ slug: "vic", nom: "Vic" }, { slug: "masnou", nom: "Masnou" }]),
    obtenirMunicipi: vi.fn(async (_u: unknown, _k: string, slug: string) => ({ slug, grups: [] })),
    llistarDecrets: vi.fn(async () => {
      const { McpToolError } = await import("@/lib/mcp-tools");
      throw new McpToolError("Decret no trobat", "NOT_FOUND");
    }),
  };
});

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "@/lib/mcp-servidor";
import { CATALEG_EINES, CATALEG_PROMPTS } from "@/lib/mcp-cataleg";
import { PERMISOS_COMPLETS, PLANTILLES_PERMISOS, type PermisosMcp } from "@/lib/mcp-permisos";
import type { CapacitatsMcp } from "@/lib/mcp-capacitats";
import { _buidarMetriques, llegirMetriques } from "@/lib/mcp-metriques";

const USER = { id: "u1", email: "u@x.cat", name: "U", role: "ASSESSOR" as const };

async function connecta(permisos: PermisosMcp, capacitats: CapacitatsMcp | null = null) {
  const { server, estat } = buildServer({
    auth: { user: USER, apiKeyId: `k-${Math.round(Math.abs(JSON.stringify(permisos).length * 7919))}-${Object.keys(permisos.ambits).join("")}`, permisos, tipus: "CLAU" },
    capacitats,
    peticio: { origin: "https://clio.test", ipAddress: null, userAgent: null },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, estat };
}

const text = (r: unknown) => (((r as { content?: unknown }).content as Array<{ type: string; text?: string }>)[0]?.text ?? "");

beforeEach(() => _buidarMetriques());

describe("servidor MCP", () => {
  it("totes les eines són al catàleg, amb anotacions coherents, i el catàleg no té entrades òrfenes", async () => {
    const { client, estat } = await connecta(PERMISOS_COMPLETS);
    expect(estat.senseCataleg).toEqual([]);
    const { tools } = await client.listTools();
    const noms = tools.map((t) => t.name);
    expect(new Set(noms).size).toBe(noms.length);
    expect(noms.length).toBeGreaterThan(120);
    expect(Object.keys(CATALEG_EINES).filter((n) => !noms.includes(n))).toEqual([]);
    for (const t of tools) {
      const info = CATALEG_EINES[t.name];
      expect(t.annotations?.readOnlyHint, t.name).toBe(info.acces === "LECTURA");
      if (info.acces === "ESCRIPTURA") expect(t.annotations?.destructiveHint, t.name).toBe(!!info.destructiva);
      expect(t.inputSchema?.type, t.name).toBe("object");
      expect(t.description?.length ?? 0, t.name).toBeGreaterThan(20);
    }
  });

  it("una clau de només lectura no veu cap eina d'escriptura", async () => {
    const lectura = PLANTILLES_PERMISOS.find((p) => p.id === "lectura")!.permisos;
    const { client } = await connecta(lectura);
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(50);
    expect(tools.filter((t) => t.annotations?.readOnlyHint === false).map((t) => t.name)).toEqual([]);
    // Ni les de pujada (no hi ha cap escriptura on fer-les servir)
    expect(tools.map((t) => t.name)).not.toContain("iniciar_pujada");
  });

  it("l'abast per àmbit amaga la resta i les crides fora d'abast reben SCOPE", async () => {
    const { client } = await connecta({ ambits: { plens: "LECTURA", decrets: "ESCRIPTURA" }, municipis: ["vic"] });
    const noms = (await client.listTools()).tools.map((t) => t.name);
    expect(noms).toContain("crear_decret");
    expect(noms).toContain("iniciar_pujada");
    expect(noms).toContain("obtenir_municipi");
    expect(noms).not.toContain("enviar_analisi_junta");
    expect(noms).not.toContain("cerca_intervencions");

    // llistar_municipis només retorna els municipis de l'abast
    const l = await client.callTool({ name: "llistar_municipis", arguments: {} });
    expect(l.isError).toBeFalsy();
    expect(l.structuredContent).toEqual({ items: [{ slug: "vic", nom: "Vic" }] });

    const fora = await client.callTool({ name: "obtenir_municipi", arguments: { slug: "masnou" } });
    expect(fora.isError).toBe(true);
    expect(text(fora)).toMatch(/^\[SCOPE\].*masnou/);
    expect(fora.structuredContent).toMatchObject({ error: { codi: "SCOPE" } });

    // analitzar_ia_clio: l'àmbit depèn de l'argument
    const junta = await client.callTool({ name: "analitzar_ia_clio", arguments: { slug: "vic", tipus: "JUNTA", ids: ["x"] } });
    expect(text(junta)).toMatch(/^\[SCOPE\].*Junta de Govern/);
  });

  it("els errors dels mòduls arriben amb codi i pista, i es registren a les mètriques", async () => {
    const { client } = await connecta(PERMISOS_COMPLETS);
    const r = await client.callTool({ name: "llistar_decrets", arguments: { slug: "vic" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/^\[NOT_FOUND\] Decret no trobat\nPista:/);
    const ok = await client.callTool({ name: "obtenir_municipi", arguments: { slug: "vic" } });
    expect(ok.structuredContent).toEqual({ slug: "vic", grups: [] });

    const m = await llegirMetriques(1);
    expect(m.eines.find((e) => e.eina === "llistar_decrets")).toMatchObject({ crides: 1, errors: 1, perCodi: { NOT_FOUND: 1 } });
    expect(m.eines.find((e) => e.eina === "obtenir_municipi")).toMatchObject({ crides: 1, errors: 0 });
  });

  it("amaga les eines que l'usuari no pot fer servir pels seus permisos de Clio", async () => {
    const capacitats: CapacitatsMcp = { municipal: { plens: "VIEW", decrets: "EDIT" }, espais: ["vic"], global: {}, clioAdmin: false };
    const { client } = await connecta(PERMISOS_COMPLETS, capacitats);
    const noms = (await client.listTools()).tools.map((t) => t.name);
    expect(noms).toContain("obtenir_ple");
    expect(noms).toContain("crear_decret");
    expect(noms).not.toContain("enviar_analisi_decret"); // cal decrets.analisi
    expect(noms).not.toContain("enviar_analisi"); // només administradors
    expect(noms).toContain("obtenir_perfils_regidor"); // l'eina comprova plens.personalitat
    expect(noms).not.toContain("llancar_perfil_regidor"); // cal gestionar els permisos de l'espai
    expect(noms).not.toContain("llistar_juntes");
    expect(noms).not.toContain("investigacio_llistar");
    expect(noms).not.toContain("cerca_arxius");
  });

  it("publica prompts i instruccions del servidor", async () => {
    const { client } = await connecta(PERMISOS_COMPLETS);
    expect(client.getInstructions()).toMatch(/llistar_municipis/);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name).sort()).toEqual(Object.keys(CATALEG_PROMPTS).sort());
    const p = await client.getPrompt({ name: "fiscalitzar_decrets", arguments: { slug: "vic" } });
    expect(JSON.stringify(p.messages)).toMatch(/llistar_decrets/);
  });

  it("els prompts i recursos segueixen l'abast", async () => {
    const { client } = await connecta({ ambits: { decrets: "LECTURA" }, municipis: ["vic"] });
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(["fiscalitzar_decrets"]);
    const plantilles = (await client.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate);
    expect(plantilles).toContain("clio://municipi/{slug}/decret/{decretId}");
    expect(plantilles).not.toContain("clio://municipi/{slug}/junta/{juntaId}");
    await expect(client.readResource({ uri: "clio://municipi/masnou/decret/d1" })).rejects.toThrow(/abast/);
  });
});
