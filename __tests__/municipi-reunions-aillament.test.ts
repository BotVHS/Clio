/**
 * Aïllament de les reunions: el que es parla en una reunió (compromisos,
 * contradiccions, perfils) no surt de la reunió. Cap mòdul fora de la llista
 * blanca no pot importar els mòduls de reunions ni llegir-ne les taules, i els
 * mòduls de reunions no poden escriure a taules d'altres mòduls.
 *
 * Única excepció: afegir una reunió als documents d'una preparació del ple és
 * una acció explícita de l'usuari que en COPIA un resum (sense les seccions
 * confidencials si no es demanen): lib/municipi-preparacio-reunions.ts.
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const ARREL = path.resolve(__dirname, "..");

function fitxers(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      out.push(...fitxers(p));
    } else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const rel = (p: string) => path.relative(ARREL, p).split(path.sep).join("/");
const permes = (r: string) =>
  /^lib\/municipi-reunions/.test(r) ||
  r === "lib/mcp-tools-reunions.ts" ||
  r === "lib/mcp-servidor.ts" ||
  r === "lib/transcripcio-runpod.ts" ||
  r === "lib/http-range.ts" ||
  /^app\/api\/municipi\/\[slug\]\/reunions\//.test(r) ||
  /^app\/api\/public\/reunions\//.test(r) ||
  /^app\/\(app\)\/municipi\/\[slug\]\/reunions\//.test(r) ||
  /^components\/municipi\/reunions\//.test(r) ||
  r === "components/municipi/MunicipiTabs.tsx" ||
  // Exportació explícita d'una reunió a la preparació del ple (còpia del resum)
  r === "lib/municipi-preparacio-reunions.ts" ||
  r === "lib/mcp-municipis-preparacio.ts" ||
  r === "app/api/municipi/[slug]/preparacions/[id]/documents/reunions/route.ts" ||
  r === "components/municipi/preparacio/SelectorReunions.tsx" ||
  r === "instrumentation-node.ts";

describe("reunions — aïllament", () => {
  const tots = [...fitxers(path.join(ARREL, "lib")), ...fitxers(path.join(ARREL, "app")), ...fitxers(path.join(ARREL, "components")), path.join(ARREL, "instrumentation-node.ts")].filter((f) => fs.existsSync(f));

  it("cap mòdul aliè importa les reunions ni en llegeix les taules", () => {
    const infractors = tots
      .filter((f) => !permes(rel(f)))
      .filter((f) => {
        const s = fs.readFileSync(f, "utf8");
        return /from\s+["'][^"']*municipi-reunions/.test(s) || /mcp-tools-reunions/.test(s) || /\.municipiReunio[A-Z]?\w*\./.test(s);
      })
      .map(rel);
    expect(infractors).toEqual([]);
  });

  it("els mòduls de reunions no escriuen a taules d'altres mòduls", () => {
    const prohibit = /\.(municipiCompromis|municipiAnalisiProposta|municipiRegidorPerfil|municipiRegidorDocument|municipiPleFragment|municipiConeixementText|municipiPle|municipiRegidor|municipiDecret|municipiJuntaAcord)\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\b/;
    const infractors = tots
      .filter((f) => /lib\/municipi-reunions|mcp-tools-reunions|reunions\//.test(rel(f)))
      .filter((f) => prohibit.test(fs.readFileSync(f, "utf8")))
      .map(rel);
    expect(infractors).toEqual([]);
  });
});

describe("reunions — exportació a la preparació", () => {
  it("la preparació només rep la còpia via municipi-reunions-exportacio, mai llegint les taules de reunions", () => {
    const s = fs.readFileSync(path.join(ARREL, "lib/municipi-preparacio-reunions.ts"), "utf8");
    expect(s).toMatch(/exportarReunioPerPreparacio/);
    expect(s).not.toMatch(/\.municipiReunio/);
    const mcp = fs.readFileSync(path.join(ARREL, "lib/mcp-municipis-preparacio.ts"), "utf8");
    expect(mcp).not.toMatch(/\.municipiReunio/);
    expect(mcp).not.toMatch(/from\s+["'][^"']*municipi-reunions/);
  });
});
