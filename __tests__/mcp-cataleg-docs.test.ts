/**
 * docs/mcp-eines.md (generat per `npm run mcp:cataleg`) ha d'estar al dia amb
 * les eines registrades: si falla, torna a generar-lo.
 */

import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null, isRedisConfigured: () => false, createQueueConnection: () => null }));

import { generarCataleg } from "../scripts/generar-cataleg-mcp";

describe("catàleg d'eines MCP (docs)", () => {
  it("docs/mcp-eines.md està al dia (npm run mcp:cataleg)", () => {
    const actual = fs.readFileSync(path.join(__dirname, "..", "docs", "mcp-eines.md"), "utf8");
    expect(actual).toBe(generarCataleg());
  });
});
