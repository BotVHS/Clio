import { describe, it, expect } from "vitest";
import {
  normalizeSubjecte,
  terminiDes,
  diesRestants,
  termesCerca,
  phoneToJidPrefix,
  snippets,
  buildPlaSupressio,
} from "@/lib/gdpr-core";

describe("gdpr-core", () => {
  it("normalizeSubjecte", () => {
    expect(normalizeSubjecte({ email: " Anna@Example.CAT ", dni: "12.345.678-z", nom: " Anna   Puig " })).toEqual({
      ok: true, value: { email: "anna@example.cat", dni: "12345678Z", nom: "Anna Puig" },
    });
    expect(normalizeSubjecte({ dni: "12345678A" }).ok).toBe(false);
    expect(normalizeSubjecte({ email: "no" }).ok).toBe(false);
    expect(normalizeSubjecte({}).ok).toBe(false);
    expect(normalizeSubjecte(null).ok).toBe(false);
    expect(normalizeSubjecte({ dni: "X1234567L" })).toEqual({ ok: true, value: { dni: "X1234567L" } });
  });

  it("termini de 30 dies", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const t = terminiDes(now);
    expect(t.toISOString()).toBe("2026-01-31T00:00:00.000Z");
    expect(diesRestants(t, now)).toBe(30);
    expect(diesRestants(t, new Date("2026-02-02T00:00:00Z"))).toBe(-2);
  });

  it("termesCerca i telèfons", () => {
    expect(termesCerca({ dni: "12345678Z", email: "a@b.cat" })).toEqual(["a@b.cat", "12345678Z", "12345678-Z"]);
    expect(phoneToJidPrefix("612 34 56 78")).toBe("34612345678");
    expect(phoneToJidPrefix("+34 612345678")).toBe("34612345678");
    expect(phoneToJidPrefix("0034612345678")).toBe("34612345678");
    expect(phoneToJidPrefix("123")).toBeNull();
    expect(phoneToJidPrefix(null)).toBeNull();
  });

  it("snippets", () => {
    const text = "x".repeat(300) + " Anna Puig va dir " + "y".repeat(300);
    const s = snippets(text, ["anna puig"], 3, 10);
    expect(s).toHaveLength(1);
    expect(s[0]).toBe("…xxxxxxxxx Anna Puig va dir yy…");
  });

  it("pla de supressió revisable", () => {
    const pla = buildPlaSupressio({
      usuaris: [],
      militants: [{ id: "m1", nom: "Anna", notes: [1], historial: [] }],
      whatsappContactes: [],
      whatsappMissatges: [{ id: "w1", jid: "j" }, { id: "w2", jid: "j" }],
      driveNodes: [{ id: "d1", nom: "a.docx", eliminat: false }, { id: "d2", nom: "b.pdf", eliminat: true }],
      auditLogs: [{ id: "a1" }],
    });
    expect(pla.map((p) => `${p.model}:${p.accio}`)).toEqual([
      "MilitantJove:ELIMINAR", "WhatsAppMessage:ELIMINAR", "DriveNode:ANONIMITZAR", "DriveNode:ELIMINAR", "AuditLog:CONSERVAR",
    ]);
  });
});
