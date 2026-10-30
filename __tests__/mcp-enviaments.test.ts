import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "clio-env-"));
  process.env.DRIVE_ROOT_PATH = dir;
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("enviaments de text per parts (MCP)", () => {
  it("ajunta les parts en ordre, encara que arribin desordenades", async () => {
    const { rebrePartText } = await import("@/lib/mcp-enviaments");
    const p0 = await rebrePartText("u1", "enviar_preparacio", "prep1", { index: 1, total: 3, text: "BBB" });
    expect(p0.complet).toBe(false);
    const id = p0.enviamentId;
    const p1 = await rebrePartText("u1", "enviar_preparacio", "prep1", { enviamentId: id, index: 0, total: 3, text: "AAA" });
    expect(p1).toMatchObject({ complet: false, falten: [2] });
    const p2 = await rebrePartText("u1", "enviar_preparacio", "prep1", { enviamentId: id, index: 2, total: 3, text: "CCC" });
    expect(p2.complet).toBe(true);
    if (p2.complet) {
      expect(p2.text).toBe("AAABBBCCC");
      await p2.finalitza();
    }
  });

  it("l'enviament és de l'usuari, de l'eina i de l'objecte", async () => {
    const { rebrePartText } = await import("@/lib/mcp-enviaments");
    const p = await rebrePartText("u1", "enviar_preparacio", "prep1", { index: 0, total: 2, text: "x" });
    await expect(rebrePartText("u2", "enviar_preparacio", "prep1", { enviamentId: p.enviamentId, index: 1, total: 2, text: "y" })).rejects.toThrow(/no trobat/);
    await expect(rebrePartText("u1", "enviar_preparacio", "prep2", { enviamentId: p.enviamentId, index: 1, total: 2, text: "y" })).rejects.toThrow(/altre objecte/);
    await expect(rebrePartText("u1", "enviar_preparacio", "prep1", { enviamentId: p.enviamentId, index: 1, total: 3, text: "y" })).rejects.toThrow(/mateix/);
    await expect(rebrePartText("u1", "enviar_preparacio", "prep1", { index: 2, total: 2, text: "y" })).rejects.toThrow(/menor/);
  });
});
