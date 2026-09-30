/**
 * Cobertura del registre d'auditoria — ISO/IEC 27001:2022 A.8.15.
 *
 * Aquests tests eviten que la cobertura torni a degradar-se:
 *  - Cap acció emesa al codi pot faltar al tipus AuditAction (i a l'inrevés).
 *  - Les rutes que fan operacions sensibles han de deixar rastre d'auditoria.
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "lib", "services"].map((d) => path.join(ROOT, d));
/** Fitxers solts fora dels directoris escanejats que també emeten auditoria. */
const EXTRA_FILES = ["instrumentation.ts", "instrumentation-node.ts"].map((f) => path.join(ROOT, f));

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out);
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const ALL_FILES = [
  ...SCAN_DIRS.flatMap((d) => walk(d)),
  ...EXTRA_FILES.filter((f) => fs.existsSync(f)),
];

/** Accions declarades al tipus AuditAction. */
function declaredActions(): Set<string> {
  const src = fs.readFileSync(path.join(ROOT, "lib", "audit-logger.ts"), "utf-8");
  const start = src.indexOf("export type AuditAction");
  const end = src.indexOf("export interface AuditLogParams");
  const block = src.slice(start, end);
  return new Set(Array.from(block.matchAll(/"([A-Z][A-Z0-9_]+)"/g)).map((m) => m[1]));
}

/**
 * Accions emeses amb literal directe (action: "..."), per detectar codis
 * inventats que no existeixen al tipus.
 */
function emittedActions(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const file of ALL_FILES) {
    if (file.endsWith(path.join("lib", "audit-logger.ts"))) continue;
    const src = fs.readFileSync(file, "utf-8");
    for (const m of Array.from(src.matchAll(/action:\s*"([A-Z][A-Z0-9_]+)"/g))) {
      const rel = path.relative(ROOT, file);
      map.set(m[1], [...(map.get(m[1]) ?? []), rel]);
    }
  }
  return map;
}

/**
 * Accions referenciades de qualsevol manera als fitxers que usen l'auditoria.
 * Cal per als casos on l'acció s'assigna via variable o ternari
 * (p. ex. `action: isBaixa ? "JOVENT_MILITANT_BAIXA" : "JOVENT_MILITANT_UPDATE"`).
 */
function referencedActions(): Set<string> {
  const set = new Set<string>();
  for (const file of ALL_FILES) {
    if (file.endsWith(path.join("lib", "audit-logger.ts"))) continue;
    const src = fs.readFileSync(file, "utf-8");
    if (!src.includes("audit-logger") && !src.includes("audit(") && !src.includes("auditLog")) continue;
    for (const m of Array.from(src.matchAll(/"([A-Z][A-Z0-9_]{3,})"/g))) set.add(m[1]);
  }
  return set;
}

describe("Auditoria — coherència del catàleg d'accions", () => {
  it("tota acció emesa al codi està declarada al tipus AuditAction", () => {
    const declared = declaredActions();
    const emitted = emittedActions();
    const undeclared = Array.from(emitted.keys()).filter((a) => !declared.has(a));
    expect(undeclared, `Accions emeses però no declarades: ${undeclared.join(", ")}`).toEqual([]);
  });

  it("tota acció declarada s'emet realment en algun lloc", () => {
    const declared = declaredActions();
    const referenced = referencedActions();
    const unused = Array.from(declared).filter((a) => !referenced.has(a));
    expect(unused, `Accions declarades però mai emeses: ${unused.join(", ")}`).toEqual([]);
  });
});

describe("Auditoria — cobertura d'operacions sensibles", () => {
  // Rutes on tota operació de canvi d'estat ha de quedar registrada.
  const CRITICAL_ROUTES = [
    "app/api/register/route.ts",
    "app/api/users/[id]/route.ts",
    "app/api/users/[id]/permissions/route.ts",
    "app/api/drive/nodes/[id]/share/route.ts",
    "app/api/admin/grups/route.ts",
    "app/api/admin/grups/[id]/route.ts",
    "app/api/admin/grups/[id]/membres/route.ts",
    "app/api/propostes-resolucio/[id]/route.ts",
    "app/api/municipi/[slug]/decrets/[id]/route.ts",
    "app/api/municipi/[slug]/membres/route.ts",
    "app/api/municipi/[slug]/membres/[id]/route.ts",
    "app/api/municipi/[slug]/rols/route.ts",
    "app/api/municipi/[slug]/rols/[id]/route.ts",
    "app/api/municipi/[slug]/tauler/tasques/[id]/route.ts",
    "app/api/municipi/[slug]/tauler/sprints/route.ts",
    "app/api/municipi/[slug]/tauler/sprints/[id]/route.ts",
    "app/api/municipi/[slug]/tauler/columnes/route.ts",
    "app/api/admin/espais-municipals/route.ts",
    "app/api/admin/espais-municipals/[id]/route.ts",
    "app/api/parlament/sync/route.ts",
    "app/api/parlament/persons/route.ts",
    "app/api/parlament/persons/[id]/route.ts",
  ];

  it.each(CRITICAL_ROUTES)("%s registra auditoria", (rel) => {
    const full = path.join(ROOT, rel);
    expect(fs.existsSync(full), `No existeix: ${rel}`).toBe(true);
    const src = fs.readFileSync(full, "utf-8");
    const mutations = (src.match(/export async function (POST|PUT|PATCH|DELETE)/g) ?? []).length;
    if (mutations === 0) return; // ruta només de lectura
    expect(src.includes("audit("), `${rel} té ${mutations} mutacions sense cap crida a audit()`).toBe(true);
  });
});
