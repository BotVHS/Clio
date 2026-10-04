import { describe, it, expect, vi, beforeEach } from "vitest";

const create = vi.fn<(a: unknown) => Promise<{ id: string }>>(async () => ({ id: "log1" }));
const update = vi.fn<(a: unknown) => Promise<object>>(async () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { auditLog: { create: (a: unknown) => create(a), update: (a: unknown) => update(a), findFirst: async () => null } },
}));
const sign = vi.fn<(e: Record<string, unknown>) => string>(() => "sig");
vi.mock("@/lib/audit-log-integrity", () => ({ generateLogSignature: (e: Record<string, unknown>) => sign(e) }));

import { audit, resolveAuditEspaiId, sanitizeDetails } from "@/lib/audit-logger";

describe("audit() — columna espaiId", () => {
  beforeEach(() => {
    create.mockClear();
    sign.mockClear();
  });

  it("resol l'espai del paràmetre explícit o de details.espaiId", () => {
    expect(resolveAuditEspaiId({ espaiId: "e1", details: { espaiId: "e2" } })).toBe("e1");
    expect(resolveAuditEspaiId({ details: { espaiId: "e2" } })).toBe("e2");
    expect(resolveAuditEspaiId({ details: { espaiId: 42 } })).toBeNull();
    expect(resolveAuditEspaiId({})).toBeNull();
  });

  it("desa espaiId a la fila però NO el signa (la cadena HMAC no canvia)", async () => {
    await audit({ userId: "u1", action: "MUNICIPI_CERCA", resource: "Cerca", details: { espaiId: "e9" } });
    const data = (create.mock.calls[0][0] as { data: Record<string, unknown> }).data;
    expect(data.espaiId).toBe("e9");
    expect(sign).toHaveBeenCalledTimes(1);
    expect(Object.keys(sign.mock.calls[0][0]).sort()).toEqual(
      ["action", "id", "outcome", "previousSignature", "resource", "resourceId", "severity", "timestamp", "userId"].sort()
    );
  });

  it("sense espai, la columna queda a null", async () => {
    await audit({ action: "AUTH_LOGIN", resource: "Session" });
    expect((create.mock.calls[0][0] as { data: Record<string, unknown> }).data.espaiId).toBeNull();
  });
});

describe("sanitizeDetails", () => {
  it("conserva la llista de camps canviats com a text; la resta de llistes, només la mida", () => {
    expect(sanitizeDetails({ camps: ["titol", "estat"], ids: ["a", "b", "c"], email: "x@y.cat" })).toEqual({
      camps: "titol,estat", ids: 3, email: "[REDACTED]",
    });
  });
});
