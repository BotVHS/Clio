import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  municipiConeixementText: { findMany: vi.fn() },
  municipiMocioArxiu: { findMany: vi.fn() },
  municipiPreparacioDocument: { findMany: vi.fn(), create: vi.fn() },
  municipiPreparacio: { update: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

import { afegirDesDeConeixement } from "@/lib/municipi-preparacio-server";

describe("afegirDesDeConeixement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.municipiPreparacioDocument.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: `doc-${String(data.nom)}`, tipus: data.tipus, nom: data.nom, grupId: data.grupId, mimeType: data.mimeType, mida: data.mida,
      caracters: data.caracters, pagines: null, path: null, createdAt: new Date("2026-10-01T00:00:00Z"),
    }));
    prismaMock.municipiPreparacio.update.mockResolvedValue({});
  });

  it("copia textos i mocions de l'arxiu com a documents, amb tipus i grup", async () => {
    prismaMock.municipiConeixementText.findMany.mockResolvedValue([{ id: "t1", titol: "Ordenança de civisme", tipus: "ORDENANCA", text: "Article 1..." }]);
    prismaMock.municipiMocioArxiu.findMany.mockResolvedValue([{ id: "m1", titol: "Moció sobre habitatge", presentant: "ERC", grupId: "g-erc", text: "Exposició de motius..." }]);
    prismaMock.municipiPreparacioDocument.findMany.mockResolvedValue([]);

    const r = await afegirDesDeConeixement({ espaiId: "e1", preparacioId: "p1", autorId: "u1", textIds: ["t1"], mocioArxiuIds: ["m1"] });

    expect(r.omesos).toEqual([]);
    expect(r.documents.map((d) => [d.nom, d.tipus, d.grupId])).toEqual([
      ["Ordenança de civisme", "INFORME", null],
      ["Moció sobre habitatge", "MOCIO", "g-erc"],
    ]);
    // Només ids de l'espai
    expect(prismaMock.municipiConeixementText.findMany.mock.calls[0][0].where).toMatchObject({ espaiId: "e1" });
    expect(prismaMock.municipiMocioArxiu.findMany.mock.calls[0][0].where).toMatchObject({ espaiId: "e1" });
  });

  it("omet els que no existeixen, els que no tenen text i els que ja hi són", async () => {
    prismaMock.municipiConeixementText.findMany.mockResolvedValue([
      { id: "t1", titol: "Ja afegit", tipus: "ALTRE", text: "x" },
      { id: "t2", titol: "Buit", tipus: "ALTRE", text: "  " },
    ]);
    prismaMock.municipiMocioArxiu.findMany.mockResolvedValue([]);
    prismaMock.municipiPreparacioDocument.findMany.mockResolvedValue([{ nom: "Ja afegit" }]);

    const r = await afegirDesDeConeixement({ espaiId: "e1", preparacioId: "p1", autorId: "u1", textIds: ["t1", "t2", "t9"] });

    expect(r.documents).toEqual([]);
    expect(Object.fromEntries(r.omesos.map((o) => [o.id, o.motiu]))).toEqual({
      t9: "No trobat a la Base de Coneixement del municipi",
      t2: "No té text",
      t1: "Ja és als documents del projecte",
    });
    expect(prismaMock.municipiPreparacioDocument.create).not.toHaveBeenCalled();
  });
});
