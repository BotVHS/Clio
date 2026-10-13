import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { ATLES_API, ATLES_GEOMETRIA, ATLES_MAPA_COLUMNES } from "@/lib/atles-contracte";

const ROOT = path.resolve(__dirname, "..");

/** URL del contracte → fitxer de ruta (els segments dinàmics es casen amb [x]). */
function fitxer(url: string): string | null {
  const segs = url.replace(/^\/api\//, "").split("/");
  let dir = path.join(ROOT, "app", "api");
  for (const s of segs) {
    const directe = path.join(dir, s);
    if (fs.existsSync(directe)) {
      dir = directe;
      continue;
    }
    const dinamic = fs.readdirSync(dir).find((d) => /^\[.+\]$/.test(d));
    if (!dinamic) return null;
    dir = path.join(dir, dinamic);
  }
  const f = path.join(dir, "route.ts");
  return fs.existsSync(f) ? f : null;
}

describe("contracte de l'Atles (lib/atles-contracte.ts)", () => {
  it("cada ruta del contracte té el seu route.ts", () => {
    const falten: string[] = [];
    for (const [nom, v] of Object.entries(ATLES_API)) {
      const url = typeof v === "function" ? (v as (a: string, b?: string) => string)("parametres", "x__id") : v;
      if (!fitxer(url)) falten.push(`${nom}: ${url}`);
    }
    expect(falten).toEqual([]);
  });

  it("cada route.ts de /api/atles és al contracte", () => {
    const urls = Object.values(ATLES_API).map((v) => (typeof v === "function" ? (v as (a: string, b?: string) => string)("parametres", "x__id") : v));
    const fitxers = new Set(urls.map(fitxer));
    const tots: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(d, e.name));
        else if (e.name === "route.ts") tots.push(path.join(d, e.name));
      }
    };
    walk(path.join(ROOT, "app/api/atles"));
    expect(tots.filter((f) => !fitxers.has(f)).map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("geometria i columnes del mapa", () => {
    for (const f of Object.values(ATLES_GEOMETRIA)) expect(fs.existsSync(path.join(ROOT, "public", f))).toBe(true);
    expect(ATLES_MAPA_COLUMNES).toHaveLength(21);
  });
});
