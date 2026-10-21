#!/usr/bin/env node
/**
 * Pont local cap a datoscif.es per al mòdul Investigació de Clio.
 *
 * datoscif bloqueja les IP de centres de dades (on corre Clio). Aquest script, executat
 * a un ordinador amb connexió normal (casa, oficina), demana a Clio les peticions
 * pendents, les fa a datoscif amb la connexió de l'ordinador i retorna les respostes.
 * No cal obrir cap port: és l'script qui es connecta a Clio.
 *
 * Ús (Node 18 o posterior, sense dependències):
 *   node pont-datoscif.mjs --clio https://clio.exemple.cat --clau clio_mcp_XXXXXXXX
 * o amb variables d'entorn CLIO_URL i CLIO_CLAU_MCP.
 *
 * La clau és la clau MCP personal (El meu compte → MCP) d'un usuari amb permís
 * «Investigació» (edició). Deixa la finestra oberta mentre vulguis fer de pont.
 */

const arg = (n) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const CLIO = (arg("clio") ?? process.env.CLIO_URL ?? "").replace(/\/+$/, "");
const CLAU = arg("clau") ?? process.env.CLIO_CLAU_MCP ?? "";
const DATOSCIF = "https://www.datoscif.es";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

if (!CLIO || !CLAU) {
  console.error("Falten paràmetres. Ús: node pont-datoscif.mjs --clio https://el-teu-clio --clau clio_mcp_...");
  process.exit(1);
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const auth = { Authorization: `Bearer ${CLAU}` };
let fetes = 0;

async function aDatoscif(p) {
  const cos = new URLSearchParams(p.params).toString();
  const ajax = p.ruta.endsWith(".ajax");
  const r = await fetch(p.metode === "GET" && cos ? `${DATOSCIF}${p.ruta}?${cos}` : `${DATOSCIF}${p.ruta}`, {
    method: p.metode,
    headers: {
      "User-Agent": UA,
      Referer: `${DATOSCIF}/`,
      "Accept-Language": "es-ES,es;q=0.9,ca;q=0.8",
      Accept: ajax ? "application/json, text/javascript, */*; q=0.01" : "text/html,application/xhtml+xml",
      ...(ajax ? { "X-Requested-With": "XMLHttpRequest" } : {}),
      ...(p.metode === "POST" ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } : {}),
    },
    body: p.metode === "POST" ? cos : undefined,
  });
  return { id: p.id, status: r.status, cos: await r.text() };
}

console.log(`Pont datoscif ↔ ${CLIO}. Ctrl+C per aturar.`);
let errorsSeguits = 0;
for (;;) {
  try {
    const r = await fetch(`${CLIO}/api/investigacio/pont?espera=25000`, { headers: auth });
    if (r.status === 401 || r.status === 403) {
      console.error(`✖ ${r.status}: ${(await r.json().catch(() => ({}))).error ?? "sense permís"}`);
      process.exit(1);
    }
    if (!r.ok) throw new Error(`Clio ha respost ${r.status}`);
    const { peticions } = await r.json();
    errorsSeguits = 0;
    if (!peticions.length) continue;
    const resultats = [];
    for (const p of peticions) {
      try {
        const res = await aDatoscif(p);
        resultats.push(res);
        fetes++;
        const bloq = /acceso restringido/i.test(res.cos.slice(0, 3000));
        console.log(`${new Date().toLocaleTimeString()}  ${res.status}${bloq ? " BLOQUEJAT" : ""}  ${p.metode} ${p.ruta} ${p.params.tipo ?? ""} ${p.params.url ?? ""}  (${fetes})`);
      } catch (e) {
        resultats.push({ id: p.id, error: String(e.message ?? e) });
      }
      await espera(800 + Math.random() * 600);
    }
    await fetch(`${CLIO}/api/investigacio/pont`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ resultats }) });
  } catch (e) {
    errorsSeguits++;
    console.error(`⚠ ${e.message ?? e} — reintent en ${Math.min(60, 2 ** errorsSeguits)} s`);
    await espera(Math.min(60, 2 ** errorsSeguits) * 1000);
  }
}
