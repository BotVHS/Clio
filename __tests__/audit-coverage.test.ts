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
    if (!src.includes("audit-logger") && !src.includes("audit(") && !src.includes("auditLog") && !src.includes("municipi-audit") && !src.includes("parlament-espai-audit") && !src.includes("jovent-tauler-access") && !src.includes("auditAtles(")) continue;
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

describe("Auditoria — espais municipals (cobertura per handler)", () => {
  const MUNICIPI_API = path.join(ROOT, "app", "api", "municipi");
  /**
   * Mutacions que no cal auditar, amb el motiu. Qualsevol altra ruta POST/PUT/
   * PATCH/DELETE de /api/municipi ha de cridar audit() o auditMunicipi().
   */
  const EXEMPCIONS: Record<string, string> = {
    // Marca els avisos com a llegits per a l'usuari: estat personal, no canvia dades de l'espai
    "app/api/municipi/[slug]/tauler/avisos/route.ts#POST": "estat de lectura personal",
    // Reunions: les parts d'una pujada d'àudio són temporals; s'audita en completar-la (MUNICIPI_REUNIO_AUDIO_UPLOAD)
    "app/api/municipi/[slug]/reunions/[id]/audio/pujades/route.ts#POST": "inici de pujada temporal",
    "app/api/municipi/[slug]/reunions/[id]/audio/pujades/[pid]/route.ts#PUT": "part d'una pujada temporal",
    "app/api/municipi/[slug]/reunions/[id]/audio/pujades/[pid]/route.ts#DELETE": "avortar una pujada temporal",
    // Proposta de blocs: no desa res
    "app/api/municipi/[slug]/reunions/[id]/grups/suggerir/route.ts#POST": "només calcula una proposta",
  };

  /**
   * El Programa electoral audita a la capa de servei (lib/programa/servei.ts →
   * auditPrograma, compartida amb l'MCP): les rutes només hi deleguen amb
   * ambActor(). Que el servei audita cada mutació es comprova a part.
   */
  const PROGRAMA_PREFIX = "app/api/municipi/[slug]/programa/";
  const auditadaPelServei = (id: string, body: string) => id.startsWith(PROGRAMA_PREFIX) && /ambActor\(/.test(body);

  function handlers(src: string): Array<{ method: string; body: string }> {
    const re = /export async function (GET|POST|PUT|PATCH|DELETE)\b/g;
    const marks = Array.from(src.matchAll(re)).map((m) => ({ method: m[1], index: m.index ?? 0 }));
    return marks.map((m, i) => ({ method: m.method, body: src.slice(m.index, marks[i + 1]?.index ?? src.length) }));
  }

  const routes = walk(MUNICIPI_API).filter((f) => f.endsWith("route.ts"));
  const mutacions = routes.flatMap((full) => {
    const rel = path.relative(ROOT, full).split(path.sep).join("/");
    return handlers(fs.readFileSync(full, "utf-8"))
      .filter((h) => h.method !== "GET")
      .map((h) => ({ id: `${rel}#${h.method}`, body: h.body }));
  });

  it("hi ha rutes municipals per comprovar", () => {
    expect(mutacions.length).toBeGreaterThan(40);
  });

  it("cada mutació de /api/municipi deixa rastre d'auditoria", () => {
    const sense = mutacions
      .filter((m) => !EXEMPCIONS[m.id])
      .filter((m) => !auditadaPelServei(m.id, m.body))
      .filter((m) => !/audit\(|auditMunicipi\(/.test(m.body))
      .map((m) => m.id);
    expect(sense, `Mutacions municipals sense auditoria: ${sense.join(", ")}`).toEqual([]);
  });

  it("les descàrregues de fitxers municipals queden auditades", () => {
    const descarregues = routes.filter((f) => {
      const src = fs.readFileSync(f, "utf-8");
      return /Content-Disposition/.test(src);
    });
    const sense = descarregues
      .filter((f) => !/audit\(|auditMunicipi\(|registrarDescarregaFitxer\(/.test(fs.readFileSync(f, "utf-8")))
      .map((f) => path.relative(ROOT, f));
    expect(sense, `Descàrregues sense auditoria: ${sense.join(", ")}`).toEqual([]);
  });

  it("el servei del Programa electoral audita totes les mutacions", () => {
    const src = fs.readFileSync(path.join(ROOT, "lib", "programa", "servei.ts"), "utf-8");
    const fns = Array.from(src.matchAll(/export async function (\w+)/g)).map((m) => ({ nom: m[1], index: m.index ?? 0 }));
    // Delegació a funcions que ja auditen (els lots i les conversions creen elements amb crearElement)
    const DELEGA: Record<string, RegExp> = { crearElementsLot: /crearElement\(/, convertirAMesura: /crearElement\(/ };
    // Desament intern de resultats (IA, extracció de text): l'acció ja s'ha auditat (registrarIA, pujada)
    const INTERNES = new Set(["desarAnalisiPunt", "desarAnalisiPrograma", "desarTextExtret"]);
    const sense = fns
      .map((f, i) => ({ ...f, body: src.slice(f.index, fns[i + 1]?.index ?? src.length) }))
      .filter((f) => /^(crear|actualitzar|eliminar|canviar|ordenar|desar|restaurar|votar|convertir|fusionar|registrar)/.test(f.nom))
      .filter((f) => !INTERNES.has(f.nom))
      .filter((f) => !/auditPrograma\(/.test(f.body) && !(DELEGA[f.nom]?.test(f.body) ?? false))
      .map((f) => f.nom);
    expect(sense, `Mutacions del programa sense auditoria: ${sense.join(", ")}`).toEqual([]);
  });
});
