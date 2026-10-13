#!/usr/bin/env node
/**
 * casa-noms.mjs — Prova de conciliació: municipis del seed actual (per nom, scripts/seed-comarques.ts)
 * contra els 947 municipis oficials (codi INE) del fitxer de l'atles.
 *
 * Ús: node casa-noms.mjs <ruta seed-comarques.ts> <ruta atles-catalunya.v1.json>
 * Només llegeix; no toca la BD. La mateixa funció normalitza() és la que es proposa per a lib/atles-noms.ts.
 */
import fs from "node:fs";

const [seedPath, atlesPath] = process.argv.slice(2);
const src = fs.readFileSync(seedPath, "utf8");
const lit = src.slice(src.indexOf("const COMARQUES: ComarcaData[] = ") + "const COMARQUES: ComarcaData[] = ".length, src.indexOf("];\n\nasync") + 1);
const COMARQUES = new Function(`return ${lit}`)();
const atles = JSON.parse(fs.readFileSync(atlesPath, "utf8"));

/** Normalitza un nom de municipi: minúscules, sense accents, apòstrofs unificats,
 *  article postposat "Garriga (la)" → "la garriga", sense article inicial, espais/guions. */
export function normalitza(nom) {
  let s = nom.trim().replace(/[’`´]/g, "'");
  const post = s.match(/^(.*)\s*\((el|la|els|les|l'|es|lo)\)$/i);
  if (post) s = `${post[2]}${post[2].endsWith("'") ? "" : " "}${post[1].trim()}`;
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/·/g, ".").replace(/l\.l/g, "ll");
  s = s.replace(/^(el|la|els|les|es|lo)\s+/, "").replace(/^l'/, "");
  return s.replace(/[-\s]+/g, " ").trim();
}

const perNom = new Map();
for (const m of atles.municipis) {
  const k = normalitza(m.nom);
  if (!perNom.has(k)) perNom.set(k, []);
  perNom.get(k).push(m);
}
const nomComarca = new Map(atles.comarques.map((c) => [c.codi, c.nom]));
const normCom = (n) => normalitza(n).replace(/^selva$/, "selva");

let total = 0, exactes = 0, comarcaDiferent = 0, ambigus = 0;
const noTrobats = [], malComarca = [], duplicats = new Map();
for (const c of COMARQUES) for (const e of c.municipis) {
  const nom = typeof e === "string" ? e : e.nom;
  total++;
  duplicats.set(nom + "|" + c.nom, (duplicats.get(nom + "|" + c.nom) ?? 0) + 1);
  const cands = perNom.get(normalitza(nom)) ?? [];
  if (!cands.length) { noTrobats.push(`${nom} (${c.nom})`); continue; }
  if (cands.length > 1) ambigus++;
  const ok = cands.find((m) => normCom(nomComarca.get(m.comarca)) === normCom(c.nom));
  if (ok) exactes++;
  else { comarcaDiferent++; malComarca.push(`${nom}: seed=${c.nom} oficial=${cands.map((m) => nomComarca.get(m.comarca)).join("/")}`); }
}
const inesCoberts = new Set();
for (const c of COMARQUES) for (const e of c.municipis) for (const m of perNom.get(normalitza(typeof e === "string" ? e : e.nom)) ?? []) inesCoberts.add(m.ine);

console.log(`Seed: ${COMARQUES.length} comarques, ${total} entrades de municipi`);
console.log(`  casen nom+comarca: ${exactes} · nom correcte però comarca errònia: ${comarcaDiferent} · no trobats: ${noTrobats.length} · noms ambigus: ${ambigus}`);
console.log(`  entrades duplicades dins la mateixa comarca: ${[...duplicats.values()].filter((n) => n > 1).length}`);
console.log(`  municipis oficials coberts pel seed: ${inesCoberts.size}/947`);
console.log(`\nNo trobats (${noTrobats.length}):\n  ` + noTrobats.join("\n  "));
console.log(`\nComarca errònia (${malComarca.length}, primers 40):\n  ` + malComarca.slice(0, 40).join("\n  "));
const senseSeed = atles.municipis.filter((m) => !inesCoberts.has(m.ine));
console.log(`\nOficials absents del seed (${senseSeed.length}, primers 40):\n  ` + senseSeed.slice(0, 40).map((m) => `${m.ine} ${m.nom}`).join("\n  "));
const ambN = [...perNom].filter(([, v]) => v.length > 1);
console.log(`\nNoms oficials que col·lisionen després de normalitzar: ${ambN.map(([k, v]) => k + "=" + v.map((m) => m.ine).join("/")).join(", ") || "cap"}`);
