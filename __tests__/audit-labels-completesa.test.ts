import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { AUDIT_ACTION_LABELS, MUNICIPI_AUDIT_CATEGORIES, auditCategoryOf } from "@/lib/audit-labels";

// Regressió (revisió global): les accions que es mostren a l'auditoria del
// municipi (Altaveu, programa, mocions, coneixement) han de tenir etiqueta i
// categoria; abans les ALTAVEU_EXPORT_* sortien com a codi en brut.
const src = fs.readFileSync(path.join(__dirname, "../lib/audit-logger.ts"), "utf8");
const union = src.match(/export type AuditAction =([\s\S]*?);\n/)?.[1] ?? "";
const accions = [...union.matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]);

describe("etiquetes d'auditoria de les seccions municipals noves", () => {
  const prefixos = ["ALTAVEU_", "MUNICIPI_PROGRAMA_", "MUNICIPI_MOCIO_", "MUNICIPI_CONEIXEMENT_"];
  const noves = accions.filter((a) => prefixos.some((p) => a.startsWith(p)));

  it("troba les accions a la unió AuditAction", () => {
    expect(noves.length).toBeGreaterThan(50);
  });

  it("totes tenen etiqueta", () => {
    expect(noves.filter((a) => !AUDIT_ACTION_LABELS[a])).toEqual([]);
  });

  it("totes tenen categoria municipal", () => {
    expect(noves.filter((a) => !auditCategoryOf(a, MUNICIPI_AUDIT_CATEGORIES))).toEqual([]);
  });
});
