/**
 * Mida del bundle de l'editor d'Altaveu (aproximació sense `next build`;
 * docs/altaveu/rendiment.md). Empaqueta `EditorAltaveu.tsx` amb esbuild
 * (minificat, ESM amb code-splitting; react, react-dom i next externs) i
 * informa de la mida del tros inicial (el que cal per obrir l'editor) i de la
 * dels trossos diferits (`import()` / `next/dynamic`).
 *
 *   node scripts/altaveu/mida-bundle.mjs [arrel-del-repo]
 */
import { build } from "esbuild";
import { mkdtempSync, readdirSync, statSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const arrel = resolve(process.argv[2] ?? ".");
const out = mkdtempSync(join(tmpdir(), "altaveu-bundle-"));
const r = await build({
  absWorkingDir: arrel,
  entryPoints: [join(arrel, "components/altaveu/editor/EditorAltaveu.tsx")],
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  metafile: true,
  outdir: out,
  platform: "browser",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  external: ["react", "react-dom", "react/jsx-runtime", "next", "next/*", "@sentry/*"],
  alias: { "@": arrel },
  loader: { ".json": "json", ".woff": "empty", ".png": "empty", ".svg": "empty", ".css": "empty" },
  logLevel: "error",
});
const sortides = r.metafile.outputs;
const entrada = Object.keys(sortides).find((k) => sortides[k].entryPoint?.endsWith("components/altaveu/editor/EditorAltaveu.tsx"));
// Trossos estàtics (import) de l'entrada, recursivament
const inicial = new Set();
const visita = (k) => {
  if (inicial.has(k)) return;
  inicial.add(k);
  for (const i of sortides[k].imports) if (i.kind === "import-statement" && sortides[i.path]) visita(i.path);
};
visita(entrada);
const kb = (n) => +(n / 1024).toFixed(1);
let ini = 0;
let iniGz = 0;
let dif = 0;
for (const k of Object.keys(sortides)) {
  if (!k.endsWith(".js")) continue;
  const f = join(arrel, k).startsWith(out) ? k : k;
  const bytes = statSync(resolve(arrel, f)).size;
  if (inicial.has(k)) {
    ini += bytes;
    iniGz += gzipSync(readFileSync(resolve(arrel, f))).length;
  } else dif += bytes;
}
console.log(JSON.stringify({ inicialKB: kb(ini), inicialGzKB: kb(iniGz), diferitKB: kb(dif), trossos: Object.keys(sortides).filter((k) => k.endsWith(".js")).length }, null, 1));
