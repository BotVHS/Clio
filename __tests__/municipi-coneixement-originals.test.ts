/**
 * Base de Coneixement · fitxers originals (lib/municipi-coneixement-server.ts):
 *  - crearText amb fitxer desa l'original al disc (i `prefereixText` mana sobre
 *    el text extret, per a l'MCP);
 *  - adjuntarFitxerText afegeix l'original a un text que no en tenia sense tocar
 *    el text, i en substituir-lo esborra l'anterior del disc.
 */

import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const ARREL = fs.mkdtempSync(path.join(os.tmpdir(), "clio-coneixement-"));
process.env.DRIVE_ROOT_PATH = ARREL;

const st = vi.hoisted(() => ({ textos: new Map<string, Record<string, unknown>>() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    municipiConeixementText: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `t${st.textos.size + 1}`;
        st.textos.set(id, { ...data, id, etiquetes: data.etiquetes ?? [], createdAt: new Date(), updatedAt: new Date() });
        return { id };
      }),
      findFirst: vi.fn(async ({ where }: { where: { id: string; espaiId: string } }) => {
        const t = st.textos.get(where.id);
        return t && t.espaiId === where.espaiId ? t : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const t = st.textos.get(where.id)!;
        Object.assign(t, data);
        return t;
      }),
    },
    municipiMocio: { findMany: vi.fn(async () => []) },
    user: { findMany: vi.fn(async () => []) },
  },
}));

import { adjuntarFitxerText, crearText, fitxerText } from "@/lib/municipi-coneixement-server";

const txt = (s: string) => Buffer.from(s, "utf8");
const existeix = (rel: unknown) => fs.existsSync(path.join(ARREL, String(rel)));

beforeEach(() => st.textos.clear());
afterAll(() => fs.rmSync(ARREL, { recursive: true, force: true }));

describe("originals de la Base de Coneixement", () => {
  it("crearText amb fitxer desa l'original i en treu el text", async () => {
    const t = await crearText({ espaiId: "e1", autorId: "u1", origen: "APP", input: { titol: "Ordenança" }, fitxer: { nom: "ordenanca.txt", buffer: txt("Text de l'ordenança") } });
    expect(t.teFitxer).toBe(true);
    expect(t.text).toBe("Text de l'ordenança");
    expect(existeix(st.textos.get(t.id)!.path)).toBe(true);
    const f = await fitxerText("e1", t.id);
    expect(f?.buffer.toString("utf8")).toBe("Text de l'ordenança");
  });

  it("amb prefereixText es desa el text enviat i també l'original", async () => {
    const t = await crearText({
      espaiId: "e1", autorId: "u1", origen: "MCP", input: { titol: "Informe", text: "Text revisat" },
      fitxer: { nom: "informe.txt", buffer: txt("Text brut del fitxer") }, prefereixText: true,
    });
    expect(t.text).toBe("Text revisat");
    expect(t.teFitxer).toBe(true);
  });

  it("adjuntarFitxerText afegeix l'original sense tocar el text i substitueix l'anterior", async () => {
    const t = await crearText({ espaiId: "e1", autorId: "u1", origen: "MCP", input: { titol: "Només text", text: "Text original per MCP" } });
    expect(t.teFitxer).toBe(false);

    const r1 = await adjuntarFitxerText("e1", t.id, { nom: "doc.txt", buffer: txt("Contingut del PDF") });
    expect(r1).toMatchObject({ substituit: false, textSubstituit: false, nomFitxer: "doc.txt" });
    const fila = st.textos.get(t.id)!;
    expect(fila.text).toBe("Text original per MCP");
    const primer = fila.path;
    expect(existeix(primer)).toBe(true);

    const r2 = await adjuntarFitxerText("e1", t.id, { nom: "doc2.txt", buffer: txt("Versió nova") }, { substituirText: true });
    expect(r2).toMatchObject({ substituit: true, textSubstituit: true, caracters: "Versió nova".length });
    expect(fila.text).toBe("Versió nova");
    expect(existeix(primer)).toBe(false);
    expect(existeix(fila.path)).toBe(true);
  });

  it("no adjunta a textos d'un altre espai ni formats no suportats", async () => {
    const t = await crearText({ espaiId: "e1", autorId: "u1", origen: "MCP", input: { titol: "X", text: "Y" } });
    expect(await adjuntarFitxerText("e2", t.id, { nom: "a.txt", buffer: txt("z") })).toBeNull();
    await expect(adjuntarFitxerText("e1", t.id, { nom: "a.exe", buffer: txt("z") })).rejects.toThrow(/Format no suportat/);
    expect(st.textos.get(t.id)!.path).toBeNull();
  });
});
