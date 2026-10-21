#!/usr/bin/env node
/**
 * Captura respostes REALS de datoscif.es i les desa a __fixtures__/investigacio/
 * per ajustar els analitzadors del mòdul Investigació (lib/investigacio/datoscif-parse.ts).
 *
 * S'ha d'executar des d'un ordinador amb connexió domèstica/oficina: datoscif bloqueja
 * les IP de centres de dades («Acceso restringido»).
 *
 * Ús (Node 18 o posterior, sense dependències), des de l'arrel del repositori:
 *   node tools/investigacio/captura-datoscif.mjs                      # exemple per defecte
 *   node tools/investigacio/captura-datoscif.mjs curtidos-codina-sa   # un o més slugs d'empresa
 *
 * Fa ~15 peticions per empresa, amb pauses d'1,5 s.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://www.datoscif.es";
const ARREL = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "__fixtures__", "investigacio");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function peticio(metode, ruta, params = {}) {
  await espera(1500);
  const cos = new URLSearchParams(params).toString();
  const url = metode === "GET" && cos ? `${BASE}${ruta}?${cos}` : `${BASE}${ruta}`;
  const r = await fetch(url, {
    method: metode,
    headers: {
      "User-Agent": UA,
      "X-Requested-With": ruta.endsWith(".ajax") ? "XMLHttpRequest" : "",
      Referer: `${BASE}/`,
      Accept: ruta.endsWith(".ajax") ? "application/json, text/javascript, */*; q=0.01" : "text/html,application/xhtml+xml",
      ...(metode === "POST" ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } : {}),
    },
    body: metode === "POST" ? cos : undefined,
  });
  const text = await r.text();
  if (/acceso restringido/i.test(text.slice(0, 3000))) throw new Error(`datoscif t'ha bloquejat també a tu (${ruta})`);
  console.log(`  ${r.status} ${metode} ${ruta} ${params.tipo ?? ""} → ${text.length} bytes`);
  return text;
}

async function desa(dir, nom, contingut) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, nom), contingut);
}

const nomDeSlug = (slug) => slug.replace(/-/g, " ");

async function capturaEntitat(slug, tipus) {
  const dir = join(ARREL, slug);
  const ruta = tipus === 2 ? `/directivo/${slug}` : `/empresa/${slug}`;
  console.log(`\n▶ ${ruta}`);
  const html = await peticio("GET", ruta);
  await desa(dir, "fitxa.html", html);
  await desa(dir, "sugerencias.json", await peticio("POST", "/sugerencias.ajax", { nombre: nomDeSlug(slug).slice(0, 40), tipo: "autocompletar" }));
  const v11 = await peticio("POST", "/filtros.ajax", { tipo: "vinculaciones", url: slug, activo: "1", vinculacion: "1" });
  await desa(dir, "vinculaciones-1-1.json", v11);
  const v22 = await peticio("POST", "/filtros.ajax", { tipo: "vinculaciones", url: slug, activo: "2", vinculacion: "2" });
  await desa(dir, "vinculaciones-2-2.json", v22);
  await desa(dir, "cargos-p1.json", await peticio("POST", "/filtros.ajax", { tipo: "cargos", url: slug, pagina: "1", activo: "2", cargo: "0", nombre: "", tipo_entidad: String(tipus) }));
  await desa(dir, "cargos-p2.json", await peticio("POST", "/filtros.ajax", { tipo: "cargos", url: slug, pagina: "2", activo: "2", cargo: "0", nombre: "", tipo_entidad: String(tipus) }));
  const token = html.match(/id=["']actos_tabla["'][^>]*data-token=["']([^"']+)/)?.[1] ?? html.match(/data-token=["']([^"']+)["'][^>]*id=["']actos_tabla/)?.[1];
  if (token) {
    await desa(dir, "actos-p1.json", await peticio("POST", "/filtros.ajax", { tipo: "actos", url: slug, pagina: "1", acto: "0", vinculacion: "3", token }));
  }
  try {
    return JSON.parse(v22);
  } catch {
    return null;
  }
}

const slugs = process.argv.slice(2);
if (!slugs.length) slugs.push("curtidos-codina-sa");

try {
  for (const slug of slugs) {
    const graf = await capturaEntitat(slug, 1);
    // Dues persones i una altra empresa del graf, per tenir fitxes de directiu i de persona
    const nodes = Array.isArray(graf?.nodes) ? graf.nodes : [];
    const persones = nodes.filter((n) => String(n.tipo_entidad) === "2" && n.id !== slug).slice(0, 2);
    const empreses = nodes.filter((n) => String(n.tipo_entidad) === "1" && n.id !== slug).slice(0, 1);
    for (const p of persones) await capturaEntitat(String(p.id), 2);
    for (const e of empreses) await capturaEntitat(String(e.id), 1);
  }
  console.log(`\n✔ Fet. Fitxers desats a ${ARREL}`);
  console.log("  Ara puja'ls:  git add __fixtures__/investigacio && git commit -m \"Captures datoscif\" && git push");
} catch (e) {
  console.error(`\n✖ ${e.message}`);
  process.exit(1);
}
