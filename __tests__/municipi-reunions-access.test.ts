import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { calcularNivellReunio } from "@/lib/municipi-reunions-access";

describe("reunions — nivell d'accés", () => {
  const equip = { visibilitat: "EQUIP", autorId: "autor" };
  const restringida = { visibilitat: "RESTRINGIDA", autorId: "autor" };

  it("sense permís de rol, res", () => {
    expect(calcularNivellReunio({}, "u", equip, "EDIT")).toBe("NONE");
  });

  it("les reunions de l'equip segueixen el rol", () => {
    expect(calcularNivellReunio({ reunions: "VIEW" }, "u", equip, "NONE")).toBe("VIEW");
    expect(calcularNivellReunio({ reunions: "EDIT" }, "u", equip, "NONE")).toBe("EDIT");
  });

  it("les restringides: autor, llista d'accés o supervisió, mai per sobre del rol", () => {
    expect(calcularNivellReunio({ reunions: "EDIT" }, "autor", restringida, "NONE")).toBe("EDIT");
    expect(calcularNivellReunio({ reunions: "EDIT" }, "u", restringida, "NONE")).toBe("NONE");
    expect(calcularNivellReunio({ reunions: "EDIT" }, "u", restringida, "VIEW")).toBe("VIEW");
    expect(calcularNivellReunio({ reunions: "VIEW" }, "u", restringida, "EDIT")).toBe("VIEW");
    expect(calcularNivellReunio({ reunions: "EDIT", "reunions.totes": "VIEW" }, "u", restringida, "NONE")).toBe("VIEW");
    expect(calcularNivellReunio({ reunions: "VIEW", "reunions.totes": "EDIT" }, "u", restringida, "NONE")).toBe("VIEW");
  });
});
