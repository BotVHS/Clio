import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";

// Regressió (revisió global): /api/mcp registra al mateix McpServer les eines
// de la ruta i les de lib/mcp-tools-{programa,mocions,altaveu}.ts. Un nom
// repetit fa petar registerTool() i deixa tot l'MCP sense servei.
const ARREL = path.join(__dirname, "..");
const FITXERS = [...fs.readdirSync(path.join(ARREL, "lib")).filter((f) => /^mcp-.*\.ts$/.test(f)).map((f) => `lib/${f}`)];

function nomsEines(): Array<{ nom: string; fitxer: string }> {
  const out: Array<{ nom: string; fitxer: string }> = [];
  for (const fitxer of FITXERS) {
    const src = fs.readFileSync(path.join(ARREL, fitxer), "utf8");
    for (const m of src.matchAll(/registerTool\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)) out.push({ nom: m[1], fitxer });
    // Investigació registra amb un ajudant `eina("nom", ...)` que crida registerTool(nom, ...)
    const ambAjudant = /registerTool\(\s*nom,/.test(src);
    if (ambAjudant) for (const m of src.matchAll(/\beina\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)) out.push({ nom: m[1], fitxer });
    // Cap altre registre amb nom dinàmic (no es podria comprovar aquí)
    expect((src.match(/registerTool\(\s*[A-Za-z_$]/g) ?? []).filter((x) => !(ambAjudant && /\(\s*n$/.test(x))), fitxer).toEqual([]);
  }
  return out;
}

describe("eines MCP globals", () => {
  it("no hi ha noms d'eina repetits entre mòduls", () => {
    const eines = nomsEines();
    expect(eines.length).toBeGreaterThan(80);
    const vistos = new Map<string, string>();
    const repetits: string[] = [];
    for (const { nom, fitxer } of eines) {
      if (vistos.has(nom)) repetits.push(`${nom} (${vistos.get(nom)} i ${fitxer})`);
      else vistos.set(nom, fitxer);
    }
    expect(repetits).toEqual([]);
  });

  it("els noms segueixen el patró que accepten els clients MCP", () => {
    for (const { nom } of nomsEines()) expect(nom).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});
