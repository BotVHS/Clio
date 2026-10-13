#!/usr/bin/env node
/**
 * Neteja manual dels fitxers de l'estat de WhatsApp (Baileys, useMultiFileAuthState)
 * que s'han acumulat en un directori del servidor (creds.json, pre-key-*.json,
 * session-*.json, lid-mapping-*.json, sender-key-*.json, app-state-sync-*.json…).
 *
 * Instruccions completes: docs/whatsapp-neteja-fitxers.md
 *
 * Ús:
 *   node scripts/whatsapp-neteja-fitxers.mjs [DIRECTORI] [opcions]
 *
 *   (sense opcions)     SIMULACIÓ: només diu què faria i quants fitxers. No toca res.
 *   --aplica            Mou TOTS els fitxers de Baileys del directori a una carpeta
 *                       de còpia «copia-whatsapp-auth-<data>» dins del mateix directori.
 *                       No esborra res. Fes-ho quan Clio ja tingui l'estat a la BD.
 *   --nomes-obsolets    Només mou els pre-keys obsolets (per a qui encara fa servir
 *                       els fitxers): es conserven creds.json, les sessions, els
 *                       lid-mapping i els últims pre-keys pujats.
 *   --conserva=N        Pre-keys que es conserven per sota de l'últim pujat (1624).
 *   --força             Aplica encara que creds.json s'hagi modificat fa poc
 *                       (normalment vol dir que el contenidor encara és en marxa).
 *
 * Només es toquen fitxers amb nom de Baileys: docker-compose.yml, .env, etc. no
 * es mouen mai. No és recursiu.
 *
 * Autònom (sense dependències): la mateixa lògica és a lib/whatsapp-auth/fitxers.ts
 * i els tests (__tests__/whatsapp-auth.test.ts) comproven que coincideixen.
 */

import { promises as fsp } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const TIPUS_CLAUS_BAILEYS = [
  "pre-key",
  "session",
  "sender-key",
  "sender-key-memory",
  "app-state-sync-key",
  "app-state-sync-version",
  "lid-mapping",
  "device-list",
  "tctoken",
  "identity-key",
];
const PREFIXOS = [...TIPUS_CLAUS_BAILEYS].sort((a, b) => b.length - a.length);
export const PREKEYS_A_CONSERVAR_PER_DEFECTE = 1624;
const MINUTS_EN_US = 5;

/** @returns {{categoria: string, clauId: string} | null} */
export function analitzaNomFitxer(nom) {
  if (nom.includes("/") || nom.includes("\\")) return null;
  if (nom === "creds.json") return { categoria: "creds", clauId: "creds" };
  if (!nom.endsWith(".json")) return null;
  const base = nom.slice(0, -".json".length);
  for (const tipus of PREFIXOS) {
    if (base.startsWith(`${tipus}-`)) {
      const clauId = base.slice(tipus.length + 1);
      return clauId ? { categoria: tipus, clauId } : null;
    }
  }
  return null;
}

export function limitPreKeysObsolets(creds, conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE) {
  if (!creds) return null;
  const { nextPreKeyId, firstUnuploadedPreKeyId } = creds;
  if (!Number.isSafeInteger(nextPreKeyId) || !Number.isSafeInteger(firstUnuploadedPreKeyId)) return null;
  if (!Number.isSafeInteger(conserva) || conserva < 0) return null;
  const limit = Math.min(nextPreKeyId, firstUnuploadedPreKeyId) - conserva;
  return limit > 1 ? limit : null;
}

/** Mateixa sortida que classificaFitxers de lib/whatsapp-auth/fitxers.ts. */
export function classificaFitxers(noms, creds, conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE) {
  const reconeguts = [];
  const ignorats = [];
  const perCategoria = {};
  const preKeys = [];
  let teCreds = false;
  for (const nom of noms) {
    const f = analitzaNomFitxer(nom);
    if (!f) {
      ignorats.push(nom);
      continue;
    }
    reconeguts.push(nom);
    perCategoria[f.categoria] = (perCategoria[f.categoria] ?? 0) + 1;
    if (f.categoria === "creds") teCreds = true;
    if (f.categoria === "pre-key") preKeys.push([f.clauId, nom]);
  }
  const limit = limitPreKeysObsolets(creds, conserva);
  const preKeysObsolets =
    limit === null ? [] : preKeys.filter(([id]) => /^\d{1,15}$/.test(id) && Number(id) < limit).map(([, nom]) => nom);
  return { reconeguts, ignorats, perCategoria, teCreds, preKeysObsolets };
}

export function marcaTemps(d) {
  const p = (n) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-` +
    `${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
  );
}

export function llegeixArguments(argv) {
  const opts = { directori: null, aplica: false, nomesObsolets: false, conserva: PREKEYS_A_CONSERVAR_PER_DEFECTE, forca: false, ajuda: false };
  for (const a of argv) {
    if (a === "--aplica") opts.aplica = true;
    else if (a === "--nomes-obsolets") opts.nomesObsolets = true;
    else if (a === "--força" || a === "--forca") opts.forca = true;
    else if (a === "--ajuda" || a === "-h" || a === "--help") opts.ajuda = true;
    else if (a.startsWith("--conserva=")) {
      const n = Number(a.slice("--conserva=".length));
      if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Valor no vàlid: ${a}`);
      opts.conserva = n;
    } else if (a.startsWith("-")) throw new Error(`Opció desconeguda: ${a}`);
    else if (opts.directori === null) opts.directori = a;
    else throw new Error(`Massa arguments: ${a}`);
  }
  return opts;
}

function mida(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function main() {
  let opts;
  try {
    opts = llegeixArguments(process.argv.slice(2));
  } catch (e) {
    console.error(String(e.message ?? e));
    process.exit(2);
  }
  if (opts.ajuda) {
    console.log("Ús: node scripts/whatsapp-neteja-fitxers.mjs [DIRECTORI] [--aplica] [--nomes-obsolets] [--conserva=N] [--força]");
    console.log("Sense --aplica només fa una simulació. Vegeu docs/whatsapp-neteja-fitxers.md");
    return;
  }
  const dir = path.resolve(opts.directori ?? process.cwd());
  const entrades = await fsp.readdir(dir, { withFileTypes: true });
  const noms = entrades.filter((e) => e.isFile()).map((e) => e.name);

  let creds = null;
  if (noms.includes("creds.json")) {
    try {
      creds = JSON.parse(await fsp.readFile(path.join(dir, "creds.json"), "utf-8"));
    } catch {
      console.warn("AVÍS: creds.json no és JSON vàlid; no es pot calcular quins pre-keys són obsolets.");
    }
  }
  const c = classificaFitxers(noms, creds, opts.conserva);
  const aMoure = opts.nomesObsolets ? c.preKeysObsolets : c.reconeguts;

  let bytes = 0;
  for (const nom of aMoure) {
    try {
      bytes += (await fsp.stat(path.join(dir, nom))).size;
    } catch {}
  }

  console.log(`Directori: ${dir}`);
  console.log(`Fitxers de WhatsApp (Baileys) trobats: ${c.reconeguts.length}  ·  altres fitxers (no es toquen): ${c.ignorats.length}`);
  for (const [cat, n] of Object.entries(c.perCategoria).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat.padEnd(24)} ${n}`);
  }
  console.log(`creds.json: ${c.teCreds ? "sí" : "no"}`);
  const limit = limitPreKeysObsolets(creds, opts.conserva);
  console.log(
    limit === null
      ? "Pre-keys obsolets: no es poden determinar (sense creds.json vàlid)"
      : `Pre-keys obsolets (id < ${limit}): ${c.preKeysObsolets.length}`
  );

  if (aMoure.length === 0) {
    console.log("\nNo hi ha res a moure.");
    return;
  }
  const carpeta = path.join(dir, `${opts.nomesObsolets ? "copia-whatsapp-prekeys-obsolets" : "copia-whatsapp-auth"}-${marcaTemps(new Date())}`);
  console.log(`\n${opts.aplica ? "Movent" : "[SIMULACIÓ] Es mourien"} ${aMoure.length} fitxers (${mida(bytes)}) a:\n  ${carpeta}`);
  console.log(`  p. ex.: ${aMoure.slice(0, 5).join(", ")}${aMoure.length > 5 ? ", …" : ""}`);

  if (!opts.aplica) {
    console.log("\nNo s'ha tocat res. Per aplicar-ho, torna-ho a executar amb --aplica (amb el contenidor aturat).");
    return;
  }

  if (c.teCreds && !opts.forca) {
    const st = await fsp.stat(path.join(dir, "creds.json"));
    if (Date.now() - st.mtimeMs < MINUTS_EN_US * 60 * 1000) {
      console.error(
        `\nATUREM: creds.json s'ha modificat fa menys de ${MINUTS_EN_US} minuts; sembla que el contenidor encara l'està fent servir.` +
          "\nAtura'l (docker compose stop app) i torna-ho a provar, o afegeix --força si n'estàs segur."
      );
      process.exit(3);
    }
  }

  await fsp.mkdir(carpeta, { recursive: true });
  let moguts = 0;
  let errors = 0;
  for (const nom of aMoure) {
    try {
      await fsp.rename(path.join(dir, nom), path.join(carpeta, nom));
      moguts++;
    } catch (e) {
      errors++;
      if (errors <= 10) console.error(`  Error movent ${nom}: ${e.message}`);
    }
  }
  console.log(`\nFet: ${moguts} fitxers moguts${errors ? `, ${errors} errors` : ""}. No s'ha esborrat res.`);
  console.log("Quan hagis comprovat que el bot de WhatsApp funciona, pots comprimir o esborrar la carpeta de còpia.");
  if (errors) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
