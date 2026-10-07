/**
 * Cobertura del guard de permisos: cada ruta /api/parlament/espais/[slug]/**
 * ha de cridar requireParlamentApi (amb accions del catàleg) o
 * requireParlamentEntrada a cada handler exportat; la resta de rutes
 * /api/parlament/** han de comprovar la sessió.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ACCIO_PER_CLAU } from "@/lib/parlament-permisos-contracte";
import { LEGACY_A_ACCIONS } from "@/lib/parlament-permisos-motor";

const ARREL = join(__dirname, "..", "app", "api", "parlament");

function rutes(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return rutes(p);
    return n === "route.ts" ? [p] : [];
  });
}

/** Cos de cada handler HTTP exportat (fins al següent export o final). */
function handlers(src: string): Array<{ metode: string; cos: string }> {
  const re = /export\s+async\s+function\s+(GET|HEAD|POST|PUT|PATCH|DELETE)\s*\(/g;
  const idx: Array<{ metode: string; i: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) idx.push({ metode: m[1], i: m.index });
  return idx.map((h, k) => ({ metode: h.metode, cos: src.slice(h.i, idx[k + 1]?.i ?? src.length) }));
}

const totes = rutes(ARREL);
const espais = totes.filter((p) => p.includes(join("espais", "[slug]")));
const globals = totes.filter((p) => !espais.includes(p));

describe("guard de les rutes del Parlament", () => {
  it("hi ha rutes", () => {
    expect(espais.length).toBeGreaterThan(30);
  });

  it.each(espais.map((p) => [relative(ARREL, p), p]))("%s: cada handler passa pel guard", (_nom, p) => {
    const src = readFileSync(p, "utf8");
    const hs = handlers(src);
    expect(hs.length).toBeGreaterThan(0);
    for (const h of hs) {
      expect(/requireParlamentApi\(|requireParlamentEntrada\(/.test(h.cos), `${h.metode} sense guard`).toBe(true);
    }
  });

  it.each(espais.map((p) => [relative(ARREL, p), p]))("%s: les accions literals existeixen al catàleg", (_nom, p) => {
    const src = readFileSync(p, "utf8");
    const literals = Array.from(src.matchAll(/"([a-z_]+\.[a-z_]+)"/g)).map((m) => m[1]);
    const funcs = new Set(Object.keys(ACCIO_PER_CLAU).map((a) => a.split(".")[0]));
    for (const l of literals) {
      if (!funcs.has(l.split(".")[0])) continue; // no és una clau de permís (p. ex. noms de fitxer)
      expect(l in ACCIO_PER_CLAU || l in LEGACY_A_ACCIONS, `${l} no és una acció del catàleg`).toBe(true);
    }
  });

  it.each(espais.map((p) => [relative(ARREL, p), p]))("%s: sense comprovacions antigues (clau, nivell)", (_nom, p) => {
    const src = readFileSync(p, "utf8");
    expect(/requireParlamentApi\([^)]*"(VIEW|EDIT)"/.test(src)).toBe(false);
    expect(/\bcanParlament\(/.test(src)).toBe(false);
  });

  it.each(globals.map((p) => [relative(ARREL, p), p]))("%s: comprova la sessió", (_nom, p) => {
    const src = readFileSync(p, "utf8");
    for (const h of handlers(src)) {
      expect(/\bauth\(\)|requireParlamentApi\(|requireParlamentEntrada\(|requireAuth|getServerSession/.test(h.cos), `${h.metode} sense autenticació`).toBe(true);
    }
  });
});
