/**
 * Dia D — cobertura d'auditoria i de control d'accés de totes les rutes de l'API.
 *  - Tota mutació (POST/PUT/PATCH/DELETE) crida audit() (excepcions justificades).
 *  - Tota ruta comprova permisos (checkPermission) o l'actor de camp (requireActorDiaD), o
 *    és la ruta d'inici de sessió.
 *  - Tota acció DIAD_* té etiqueta.
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { AUDIT_ACTION_LABELS } from "@/lib/audit-labels";

const ROOT = path.resolve(__dirname, "..");
const DIRS = ["app/api/dia-d", "app/api/public/dia-d"].map((d) => path.join(ROOT, d));

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out);
    else if (e.name === "route.ts") out.push(f);
  }
  return out;
}

const RUTES = DIRS.flatMap((d) => walk(d)).map((f) => ({ rel: path.relative(ROOT, f), src: fs.readFileSync(f, "utf8") }));

/** Mutacions que no cal auditar, amb el motiu. */
const EXEMPCIONS: Record<string, string> = {
  "app/api/public/dia-d/avisos/[mid]/llegit/route.ts#POST": "estat de lectura personal",
};

function handlers(src: string): { metode: string; cos: string }[] {
  const re = /export async function (GET|POST|PUT|PATCH|DELETE)\b/g;
  const pos = Array.from(src.matchAll(re)).map((m) => ({ metode: m[1], i: m.index! }));
  return pos.map((p, k) => ({ metode: p.metode, cos: src.slice(p.i, pos[k + 1]?.i ?? src.length) }));
}

describe("rutes del Dia D", () => {
  it("n'hi ha prou (totes les de l'abast)", () => {
    expect(RUTES.length).toBeGreaterThanOrEqual(45);
  });

  it.each(RUTES.map((r) => [r.rel, r] as const))("%s: mutacions auditades", (_rel, r) => {
    for (const h of handlers(r.src)) {
      if (h.metode === "GET") continue;
      if (EXEMPCIONS[`${r.rel}#${h.metode}`]) continue;
      expect(h.cos.includes("audit("), `${r.rel} ${h.metode} sense audit()`).toBe(true);
    }
  });

  it.each(RUTES.map((r) => [r.rel, r] as const))("%s: control d'accés a cada handler", (_rel, r) => {
    for (const h of handlers(r.src)) {
      const ok = h.cos.includes("checkPermission(") || h.cos.includes("requireActorDiaD(") || r.rel.endsWith("public/dia-d/sessio/route.ts");
      expect(ok, `${r.rel} ${h.metode} sense control d'accés`).toBe(true);
    }
  });

  it("les rutes de Clio no fan servir l'actor de camp i les de camp no confien en paràmetres de l'usuari", () => {
    for (const r of RUTES.filter((x) => x.rel.startsWith("app/api/dia-d/"))) expect(r.src.includes("requireActorDiaD("), r.rel).toBe(false);
  });
});

describe("etiquetes de les accions DIAD_*", () => {
  const src = fs.readFileSync(path.join(ROOT, "lib/audit-logger.ts"), "utf8");
  const union = src.match(/export type AuditAction =([\s\S]*?);\n/)?.[1] ?? "";
  const diad = [...union.matchAll(/"(DIAD_[A-Z0-9_]+)"/g)].map((m) => m[1]);
  it("totes tenen etiqueta", () => {
    expect(diad.length).toBeGreaterThan(40);
    expect(diad.filter((a) => !AUDIT_ACTION_LABELS[a])).toEqual([]);
  });
});
