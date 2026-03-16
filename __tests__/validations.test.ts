import { describe, it, expect } from "vitest";
import {
  loginSchema,
  intervencioCreateSchema,
  sessioCreateSchema,
  comissioCreateSchema,
  cercaSchema,
} from "@/lib/validations";

describe("loginSchema", () => {
  it("accepts valid credentials", () => {
    const result = loginSchema.safeParse({ email: "user@example.com", password: "secret" });
    expect(result.success).toBe(true);
  });

  it("rejects invalid email", () => {
    const result = loginSchema.safeParse({ email: "not-an-email", password: "secret" });
    expect(result.success).toBe(false);
  });

  it("rejects empty password", () => {
    const result = loginSchema.safeParse({ email: "user@example.com", password: "" });
    expect(result.success).toBe(false);
  });
});

describe("intervencioCreateSchema", () => {
  const base = {
    politic: "Joan Garcia",
    data: "2025-01-01T00:00:00.000Z",
    tipusIntervencio: "PREGUNTA_GOVERN" as const,
  };

  it("accepts minimal valid input", () => {
    const result = intervencioCreateSchema.safeParse(base);
    expect(result.success).toBe(true);
  });

  it("rejects empty politic", () => {
    const result = intervencioCreateSchema.safeParse({ ...base, politic: "" });
    expect(result.success).toBe(false);
  });

  it("accepts null comissioId (Ple sessions)", () => {
    const result = intervencioCreateSchema.safeParse({ ...base, comissioId: null });
    expect(result.success).toBe(true);
  });

  it("accepts valid votacio", () => {
    const result = intervencioCreateSchema.safeParse({ ...base, votacio: "APROVAT" });
    expect(result.success).toBe(true);
  });

  it("rejects invalid votacio", () => {
    const result = intervencioCreateSchema.safeParse({ ...base, votacio: "INVALID" });
    expect(result.success).toBe(false);
  });

  it("accepts valoracio 1-5", () => {
    for (const v of [1, 2, 3, 4, 5]) {
      const result = intervencioCreateSchema.safeParse({ ...base, valoracio: v });
      expect(result.success).toBe(true);
    }
  });

  it("rejects valoracio out of range", () => {
    expect(intervencioCreateSchema.safeParse({ ...base, valoracio: 0 }).success).toBe(false);
    expect(intervencioCreateSchema.safeParse({ ...base, valoracio: 6 }).success).toBe(false);
  });

  it("defaults temesPrincipals and tags to empty arrays", () => {
    const result = intervencioCreateSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.temesPrincipals).toEqual([]);
      expect(result.data.tags).toEqual([]);
    }
  });
});

describe("sessioCreateSchema", () => {
  it("accepts a Ple session without comissioId", () => {
    const result = sessioCreateSchema.safeParse({
      tipusSessio: "PLE",
      tipusPle: "ORDINARI",
      data: "2025-01-15",
      hora: "10:00",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a COMISSIO session with comissioId", () => {
    const result = sessioCreateSchema.safeParse({
      tipusSessio: "COMISSIO",
      comissioId: "abc123",
      data: "2025-01-20",
    });
    expect(result.success).toBe(true);
  });

  it("rejects missing data field", () => {
    const result = sessioCreateSchema.safeParse({ tipusSessio: "PLE" });
    expect(result.success).toBe(false);
  });

  it("defaults tipusSessio to PLE", () => {
    const result = sessioCreateSchema.safeParse({ data: "2025-03-10" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tipusSessio).toBe("PLE");
    }
  });
});

describe("comissioCreateSchema", () => {
  it("accepts valid name and hex color", () => {
    const result = comissioCreateSchema.safeParse({ nom: "Comissió de Salut", color: "#2563EB" });
    expect(result.success).toBe(true);
  });

  it("rejects empty name", () => {
    const result = comissioCreateSchema.safeParse({ nom: "", color: "#2563EB" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid color format", () => {
    expect(comissioCreateSchema.safeParse({ nom: "Test", color: "red" }).success).toBe(false);
    expect(comissioCreateSchema.safeParse({ nom: "Test", color: "2563EB" }).success).toBe(false);
  });
});

describe("cercaSchema", () => {
  it("defaults q to empty string", () => {
    const result = cercaSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.q).toBe("");
  });

  it("defaults limit to 20 and offset to 0", () => {
    const result = cercaSchema.safeParse({});
    if (result.success) {
      expect(result.data.limit).toBe(20);
      expect(result.data.offset).toBe(0);
    }
  });

  it("coerces string limit to number", () => {
    const result = cercaSchema.safeParse({ limit: "10" });
    if (result.success) expect(result.data.limit).toBe(10);
  });

  it("rejects limit above 100", () => {
    expect(cercaSchema.safeParse({ limit: 101 }).success).toBe(false);
  });
});
