/**
 * MCP · pujades per parts (lib/mcp-pujades.ts): reconstrucció en ordre,
 * reintents, comprovació de mida i SHA-256, propietat per usuari i consum.
 */

import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";

const ARREL = fs.mkdtempSync(path.join(os.tmpdir(), "clio-pujades-"));
process.env.DRIVE_ROOT_PATH = ARREL;

import { estatPujada, fitxerEinaMcp, iniciarPujada, llegirPujada, pujarPart } from "@/lib/mcp-pujades";

afterAll(() => fs.rmSync(ARREL, { recursive: true, force: true }));

const b64 = (b: Buffer) => b.toString("base64");
const FITXER = Buffer.from(Array.from({ length: 10_000 }, (_, i) => i % 251));
const trossos = (b: Buffer, n: number) => Array.from({ length: Math.ceil(b.length / n) }, (_, i) => b.subarray(i * n, (i + 1) * n));

describe("pujades per parts", () => {
  it("reconstrueix el fitxer amb parts desordenades i reintents, i el consumeix", async () => {
    const sha256 = crypto.createHash("sha256").update(FITXER).digest("hex");
    const p = await iniciarPujada("u1", { nomFitxer: "informe.pdf", mida: FITXER.length, sha256 });
    const ts = trossos(FITXER, 3000);
    await pujarPart("u1", { pujadaId: p.pujadaId, index: 2, dadesBase64: b64(ts[2]) });
    await pujarPart("u1", { pujadaId: p.pujadaId, index: 0, dadesBase64: b64(Buffer.from("dolent")) });
    await pujarPart("u1", { pujadaId: p.pujadaId, index: 0, dadesBase64: b64(ts[0]) }); // reintent: substitueix
    await pujarPart("u1", { pujadaId: p.pujadaId, index: 3, dadesBase64: b64(ts[3]) });
    expect((await estatPujada("u1", { pujadaId: p.pujadaId })).completa).toBe(false);
    await expect(llegirPujada("u1", p.pujadaId)).rejects.toThrow(/falten les parts 1/);

    const e = await pujarPart("u1", { pujadaId: p.pujadaId, index: 1, dadesBase64: `data:application/pdf;base64,${b64(ts[1])}` });
    expect(e).toMatchObject({ completa: true, rebuts: FITXER.length, partsRebudes: [0, 1, 2, 3] });

    const f = await fitxerEinaMcp("u1", { pujadaId: p.pujadaId }, 1024 * 1024);
    expect(f!.nom).toBe("informe.pdf");
    expect(f!.buffer.equals(FITXER)).toBe(true);
    await f!.finalitza();
    await expect(estatPujada("u1", { pujadaId: p.pujadaId })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("una pujada només la pot fer servir qui l'ha iniciada", async () => {
    const p = await iniciarPujada("u1", { nomFitxer: "a.txt", mida: 4 });
    await expect(pujarPart("u2", { pujadaId: p.pujadaId, index: 0, dadesBase64: b64(Buffer.from("abcd")) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(estatPujada("u2", { pujadaId: p.pujadaId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(estatPujada("u1", { pujadaId: "../../etc" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rebutja parts que superen la mida declarada i SHA-256 que no coincideixen", async () => {
    const p = await iniciarPujada("u1", { nomFitxer: "a.txt", mida: 4, sha256: "0".repeat(64) });
    await expect(pujarPart("u1", { pujadaId: p.pujadaId, index: 0, dadesBase64: b64(Buffer.from("abcdef")) })).rejects.toThrow(/mida declarada/);
    await pujarPart("u1", { pujadaId: p.pujadaId, index: 0, dadesBase64: b64(Buffer.from("abcd")) });
    await expect(llegirPujada("u1", p.pujadaId)).rejects.toThrow(/SHA-256/);
    await expect(pujarPart("u1", { pujadaId: p.pujadaId, index: 1, dadesBase64: "no és base64!" })).rejects.toThrow(/base64/);
  });

  it("valida els paràmetres d'inici i del fitxer de l'eina", async () => {
    await expect(iniciarPujada("u1", { nomFitxer: "sense-extensio", mida: 10 })).rejects.toThrow(/extensió/);
    await expect(iniciarPujada("u1", { nomFitxer: "a.pdf", mida: 0 })).rejects.toThrow(/mida/);
    await expect(fitxerEinaMcp("u1", { fitxerBase64: b64(Buffer.from("x")) }, 100)).rejects.toThrow(/nomFitxer/);
    await expect(fitxerEinaMcp("u1", { fitxerBase64: "eA==", pujadaId: "x" }, 100)).rejects.toThrow(/no tots dos/);
    await expect(fitxerEinaMcp("u1", { fitxerBase64: b64(Buffer.alloc(200, 1)), nomFitxer: "a.pdf" }, 100)).rejects.toThrow(/màxim/);
    expect(await fitxerEinaMcp("u1", {}, 100)).toBeNull();
    const d = await fitxerEinaMcp("u1", { fitxerBase64: b64(Buffer.from("hola")), nomFitxer: "dir/a.txt" }, 100);
    expect(d).toMatchObject({ nom: "a.txt" });
  });
});
