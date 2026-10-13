import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { ATLES_AUDIT_CATEGORIES, AUDIT_ACTION_LABELS, auditCategoryOf } from "@/lib/audit-labels";

const ROOT = path.resolve(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "lib/audit-logger.ts"), "utf8");
const union = src.match(/export type AuditAction =([\s\S]*?);\n/)?.[1] ?? "";
const accions = [...union.matchAll(/"(ATLES_[A-Z0-9_]+)"/g)].map((m) => m[1]);

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out);
    else if (e.name === "route.ts") out.push(f);
  }
  return out;
}

describe("auditoria de l'Atles", () => {
  it("les accions ATLES_* tenen etiqueta i categoria", () => {
    expect(accions.length).toBeGreaterThan(30);
    expect(accions.filter((a) => !AUDIT_ACTION_LABELS[a])).toEqual([]);
    expect(accions.filter((a) => !auditCategoryOf(a, ATLES_AUDIT_CATEGORIES))).toEqual([]);
  });

  const rutes = walk(path.join(ROOT, "app/api/atles"));
  const handlers = rutes.flatMap((f) => {
    const s = fs.readFileSync(f, "utf8");
    const marks = Array.from(s.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)).map((m) => ({ metode: m[1], i: m.index ?? 0 }));
    return marks.map((m, k) => ({ id: `${path.relative(ROOT, f)}#${m.metode}`, metode: m.metode, cos: s.slice(m.i, marks[k + 1]?.i ?? s.length) }));
  });

  it("cada mutació de /api/atles deixa rastre d'auditoria", () => {
    // Simulador: només valida, no desa res.
    const exempcions = new Set(["app/api/atles/simulador/route.ts#POST", "app/api/atles/escenaris/route.ts#POST"]);
    const sense = handlers.filter((h) => h.metode !== "GET" && !exempcions.has(h.id) && !/auditAtles\(/.test(h.cos)).map((h) => h.id);
    expect(sense).toEqual([]);
  });

  it("cada handler comprova permisos (guarda o checkPermission)", () => {
    expect(handlers.filter((h) => !/guarda\(|checkPermission\(/.test(h.cos)).map((h) => h.id)).toEqual([]);
  });

  it("les descàrregues i les dades de contacte queden auditades", () => {
    const desc = rutes.filter((f) => /Content-Disposition/.test(fs.readFileSync(f, "utf8")));
    expect(desc.length).toBeGreaterThanOrEqual(3);
    const plantilla = path.join(ROOT, "app/api/atles/importar/plantilla/route.ts");
    // La plantilla no conté dades (només capçalera i un exemple): no cal auditar-la.
    expect(desc.filter((f) => f !== plantilla && !/auditAtles\(/.test(fs.readFileSync(f, "utf8")))).toEqual([]);
    expect(fs.readFileSync(path.join(ROOT, "app/api/atles/persones/[id]/contacte/route.ts"), "utf8")).toMatch(/ATLES_PERSONA_CONTACTE_VIEW/);
  });

  it("cap resposta de llistat inclou camps de contacte", () => {
    const llistats = ["app/api/atles/persones/route.ts", "app/api/atles/mapa/route.ts", "app/api/atles/taula/route.ts", "app/api/atles/exportar/route.ts"];
    for (const f of llistats) expect(fs.readFileSync(path.join(ROOT, f), "utf8"), f).not.toMatch(/telefon: true|email: true/);
  });
});
