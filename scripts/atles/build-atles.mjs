#!/usr/bin/env node
/**
 * build-atles.mjs — Genera el fitxer estàtic de geometria de l'Atles d'implantació
 * (p. ex. public/maps/atles-catalunya.v1.json).
 *
 * ZERO dependències: només Node >= 18 (fetch, zlib). Fa ell mateix el que faria
 * topojson-server + topojson-simplify + topojson-client:
 *   1. llegeix polígons municipals (ICGC via dades obertes, o es-atlas),
 *   2. construeix la TOPOLOGIA (talla els anells als nodes on canvien els veïns i
 *      deduplica els arcs compartits),
 *   3. simplifica cada arc (Douglas-Peucker) conservant-ne els extrems, de manera que
 *      dos municipis veïns comparteixen exactament la mateixa vora simplificada
 *      (sense esquerdes ni solapaments),
 *   4. projecta i quantitza a enters (viewBox) i escriu paths SVG relatius,
 *   5. fusiona comarques, vegueries i el contorn de Catalunya per topologia
 *      (arcs usats un sol cop dins del grup) i genera malles de límits.
 *
 * Fonts:
 *  - Geometria (per defecte, --geometria icgc): Dades obertes Generalitat 5ryy-c5zw
 *    "Límits administratius municipals de Catalunya" (ICGC, escala 1:5.000, ~59 MB GeoJSON).
 *  - Geometria alternativa (--geometria es-atlas): npm es-atlas@0.6.0 (IGN). Massa
 *    simplificada per a l'escala municipal (p. ex. Sant Hipòlit de Voltregà = 2 vèrtexs).
 *  - Comarca / vegueria / capitals: 5ryy-c5zw (43 comarques amb el Lluçanès; vegueria 00 = Aran).
 *  - Població, superfície, seu de l'ajuntament: ehvx-5ty7 "Situació geogràfica dels ens
 *    locals de Catalunya" (filtre anualitat).
 *
 * Ús:
 *   node scripts/atles/build-atles.mjs --out public/maps/atles-catalunya.v1.json \
 *        [--cache .cache/atles] [--geometria icgc|es-atlas] [--es-atlas ruta/municipalities.json]
 *        [--any 2025] [--amplada 2000] [--tolerancia 0.6] [--svg /tmp/preview.svg]
 *        [--referencia prisma/data/territori-catalunya.json]   (comarques/vegueries/municipis sense geometria, per al seed)
 *        [--bcn-out public/maps/atles-barcelona.v1.json] [--bcn-factor 20] [--bcn-tolerancia 1]  (districtes i barris)
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// ─── Arguments ───────────────────────────────────────────────────────────────
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) continue;
  const v = process.argv[i + 1];
  args[a.slice(2)] = v === undefined || v.startsWith("--") ? true : (i++, v);
}
const OUT = args.out ?? "atles-catalunya.v1.json";
const ANY = String(args.any ?? "2025");
const AMPLADA = Number(args.amplada ?? 2000); // amplada útil del viewBox (unitats enteres)
const TOL = Number(args.tolerancia ?? 0.6); // tolerància Douglas-Peucker en unitats del viewBox
const GEOMETRIA = args.geometria ?? "icgc";
const CACHE = typeof args.cache === "string" ? args.cache : null;
const MARGE = 10;
const AREA_MIN = Number(args["area-min"] ?? 2); // u² (a amplada 2000, 1 u ≈ 132 m)
const ES_ATLAS_URL = "https://registry.npmjs.org/es-atlas/-/es-atlas-0.6.0.tgz";
const SOCRATA = "https://analisi.transparenciacatalunya.cat/resource";
const PROVINCIES_CAT = new Set(["08", "17", "25", "43"]);

// ─── Descàrregues (amb memòria cau opcional) ────────────────────────────────
async function descarrega(url, cacheName, binari = false) {
  const cachePath = CACHE && path.join(CACHE, cacheName);
  if (cachePath && fs.existsSync(cachePath)) return fs.readFileSync(cachePath, binari ? undefined : "utf8");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (cachePath) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(cachePath, buf); }
  return binari ? buf : buf.toString("utf8");
}
const q = (s) => encodeURI(s).replace(/'/g, "%27");

/** Llegeix un fitxer d'un .tgz en memòria (format ustar). */
function llegeixDeTgz(buf, nomBuscat) {
  const tar = zlib.gunzipSync(buf);
  for (let off = 0; off + 512 <= tar.length; ) {
    const h = tar.subarray(off, off + 512);
    if (h[0] === 0) break;
    const str = (a, b) => h.subarray(a, b).toString("utf8").replace(/\0.*$/s, "");
    const nom = (str(345, 500) ? str(345, 500) + "/" : "") + str(0, 100);
    const mida = parseInt(str(124, 136).trim() || "0", 8);
    if (nom === nomBuscat) return tar.subarray(off + 512, off + 512 + mida).toString("utf8");
    off += 512 + Math.ceil(mida / 512) * 512;
  }
  throw new Error(`No trobat ${nomBuscat} al tarball`);
}

/** Retorna Map ine -> [[anell lon/lat, ...forats], ...] */
async function carregaGeometria() {
  const out = new Map();
  if (GEOMETRIA === "icgc") {
    const gj = JSON.parse(await descarrega(q(`${SOCRATA}/5ryy-c5zw.geojson?$select=codimuni,the_geom&$limit=2000`), "5ryy-c5zw.geojson"));
    for (const f of gj.features) {
      const g = f.geometry;
      out.set(f.properties.codimuni.slice(0, 5), g.type === "Polygon" ? [g.coordinates] : g.coordinates);
    }
    return out;
  }
  // es-atlas: descodifica TopoJSON (arcs delta + transform) a polígons
  const topo = args["es-atlas"]
    ? JSON.parse(fs.readFileSync(args["es-atlas"], "utf8"))
    : JSON.parse(llegeixDeTgz(await descarrega(ES_ATLAS_URL, "es-atlas-0.6.0.tgz", true), "package/es/municipalities.json"));
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arc = (i) => {
    let x = 0, y = 0;
    const pts = topo.arcs[i < 0 ? ~i : i].map(([dx, dy]) => ((x += dx), (y += dy), [x * sx + tx, y * sy + ty]));
    return i < 0 ? pts.reverse() : pts;
  };
  const anell = (arcs) => arcs.flatMap((a, k) => (k ? arc(a).slice(1) : arc(a)));
  for (const g of topo.objects.municipalities.geometries) {
    if (!PROVINCIES_CAT.has(g.id.slice(0, 2))) continue;
    const polys = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    out.set(g.id, polys.map((p) => p.map(anell)));
  }
  return out;
}

// ─── Càrrega i validació ─────────────────────────────────────────────────────
const geometria = await carregaGeometria();
const limits = JSON.parse(await descarrega(
  q(`${SOCRATA}/5ryy-c5zw.json?$select=codimuni,nommuni,codicomar,nomcomar,codivegue,nomvegue,capcomar,capvegue,aream5000&$limit=2000&$order=codimuni`),
  "5ryy-c5zw.json"));
const ens = JSON.parse(await descarrega(
  q(`${SOCRATA}/ehvx-5ty7.json?$where=anualitat='${ANY}' AND tipus_ens='Municipis'&$limit=2000`),
  `ehvx-5ty7-${ANY}.json`));

const attrs = new Map(limits.map((r) => [r.codimuni.slice(0, 5), r]));
const ensPer = new Map(ens.map((r) => [r.codi_5, r]));
const errors = [];
if (geometria.size !== 947) errors.push(`Esperava 947 geometries, n'hi ha ${geometria.size}`);
if (attrs.size !== 947) errors.push(`Esperava 947 municipis a 5ryy-c5zw, n'hi ha ${attrs.size}`);
for (const k of geometria.keys()) if (!attrs.has(k)) errors.push(`Geometria sense atributs: ${k}`);
for (const k of attrs.keys()) if (!geometria.has(k)) errors.push(`Municipi sense geometria: ${k}`);
const nComarques = new Set(limits.map((r) => r.codicomar)).size;
if (nComarques !== 43) errors.push(`Esperava 43 comarques, n'hi ha ${nComarques}`);
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const senseEns = [...attrs.keys()].filter((k) => !ensPer.has(k));
if (senseEns.length) console.warn(`Avís: ${senseEns.length} municipis sense població ${ANY}: ${senseEns.join(", ")}`);

// ─── Projecció ───────────────────────────────────────────────────────────────
let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
for (const polys of geometria.values()) for (const p of polys) for (const [lon, lat] of p[0]) {
  if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
  if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
}
// Equirectangular amb factor cos(lat mitjana): a l'escala de Catalunya la deformació
// és < 1 % i el client pot projectar punts lat/lon amb la mateixa fórmula ("projeccio").
const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
const S = AMPLADA / ((maxLon - minLon) * kx);
const projF = (lon, lat) => [(lon - minLon) * kx * S + MARGE, (maxLat - lat) * S + MARGE];
const projI = (lon, lat) => projF(lon, lat).map(Math.round);
const ALCADA = Math.round((maxLat - minLat) * S) + 2 * MARGE;

// ─── Topologia genèrica (municipis, barris...) ──────────────────────────────
const areaF = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return a / 2; };
/** geom: Map id -> [[anell lon/lat, ...forats], ...]; proj: (lon,lat)->[x,y] float; tol: DP en unitats de sortida (enteres). */
function topologia(geom, proj, tol) {
// ─── 1. Anells amb identitat de vèrtex ──────────────────────────────────────
const keyOf = (lon, lat) => lon.toFixed(7) + "," + lat.toFixed(7);
const vertex = new Map(); // key -> [x, y] (float projectat)

const munPolys = new Map(); // ine -> [[ringKeys(ext), ringKeys(forat)...], ...]
for (const [ine, polys] of geom) {
  munPolys.set(ine, polys.map((p) => p.map((ring, idx) => {
    let ks = [];
    for (const [lon, lat] of ring) {
      const k = keyOf(lon, lat);
      if (ks.at(-1) !== k) ks.push(k);
      if (!vertex.has(k)) vertex.set(k, proj(lon, lat));
    }
    if (ks.length > 1 && ks[0] === ks.at(-1)) ks.pop();
    // orientació normalitzada: exteriors positius, forats negatius (coordenades de pantalla)
    const a = areaF(ks.map((k) => vertex.get(k)));
    if ((idx === 0 && a < 0) || (idx > 0 && a > 0)) ks = ks.reverse();
    return ks;
  })));
}

// ─── 2. Topologia: nodes (vèrtexs amb > 2 veïns diferents) i arcs únics ─────
const veins = new Map();
const addVei = (k, v) => { let s = veins.get(k); if (!s) veins.set(k, (s = new Set())); s.add(v); };
for (const polys of munPolys.values()) for (const p of polys) for (const r of p)
  for (let i = 0; i < r.length; i++) { addVei(r[i], r[(i + 1) % r.length]); addVei(r[i], r[(i - 1 + r.length) % r.length]); }
const esNode = (k) => veins.get(k).size > 2;

const arcs = []; // arcs únics: llista de keys
const arcPerClau = new Map(); // "k1|k2|..." -> index
function registraArc(ks) {
  const fw = ks.join("|");
  if (arcPerClau.has(fw)) return arcPerClau.get(fw);
  const bw = ks.slice().reverse().join("|");
  if (arcPerClau.has(bw)) return ~arcPerClau.get(bw);
  arcs.push(ks);
  arcPerClau.set(fw, arcs.length - 1);
  return arcs.length - 1;
}
function tallaAnell(r) {
  const nodes = [];
  for (let i = 0; i < r.length; i++) if (esNode(r[i])) nodes.push(i);
  if (!nodes.length) {
    // anell sense nodes (illa o enclavament simple): arc tancat, començant pel vèrtex mínim
    let m = 0;
    for (let i = 1; i < r.length; i++) if (r[i] < r[m]) m = i;
    const rot = [...r.slice(m), ...r.slice(0, m), r[m]];
    // el sentit canònic no importa: registraArc ja prova l'invers
    return [registraArc(rot)];
  }
  const rot = [...r.slice(nodes[0]), ...r.slice(0, nodes[0])];
  const ns = nodes.map((i) => i - nodes[0]);
  const out = [];
  for (let j = 0; j < ns.length; j++) {
    const a = ns[j], b = j + 1 < ns.length ? ns[j + 1] : rot.length;
    out.push(registraArc([...rot.slice(a, b), rot[b % rot.length]]));
  }
  return out;
}
const munArcs = new Map(); // ine -> [[[arcRef...] per anell] per polígon]
for (const [ine, polys] of munPolys) munArcs.set(ine, polys.map((p) => p.map(tallaAnell)));

// ─── 3. Simplificació per arc (Douglas-Peucker, extrems fixos) + quantització ─
function dp(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const pila = [[0, pts.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    let maxD = -1, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol) { keep[idx] = 1; pila.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
let vertexsOriginals = 0, vertexsFinals = 0;
const arcsXY = arcs.map((ks) => {
  const pts = ks.map((k) => vertex.get(k));
  vertexsOriginals += pts.length;
  let s;
  if (ks[0] === ks.at(-1) && pts.length > 4) {
    // arc tancat: parteix pel punt més llunyà per conservar-ne la forma
    let far = 1, fd = -1;
    for (let i = 1; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
    s = [...dp(pts.slice(0, far + 1), tol), ...dp(pts.slice(far), tol).slice(1)];
  } else s = dp(pts, tol);
  const out = [];
  for (const [x, y] of s) { const p = [Math.round(x), Math.round(y)]; const l = out.at(-1); if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p); }
  vertexsFinals += out.length;
  return out;
});
const arcOrientat = (a) => (a < 0 ? arcsXY[~a].slice().reverse() : arcsXY[a]);
const arcIdx = (a) => (a < 0 ? ~a : a);

function anellXY(refs) {
  const out = [];
  for (const a of refs) { const pts = arcOrientat(a); for (let k = out.length ? 1 : 0; k < pts.length; k++) out.push(pts[k]); }
  const net = out.filter((p, k) => k === 0 || p[0] !== out[k - 1][0] || p[1] !== out[k - 1][1]);
  if (net.length > 1 && net[0][0] === net.at(-1)[0] && net[0][1] === net.at(-1)[1]) net.pop();
  return net;
}
  return { featArcs: munArcs, arcs, arcsXY, anellXY, arcOrientat, arcIdx, stats: { vertexsOriginals, vertexsFinals } };
}
const T0 = topologia(geometria, projF, TOL);
const { featArcs: munArcs, arcs, anellXY } = T0;
const { vertexsOriginals, vertexsFinals } = T0.stats;

// ─── Geometria auxiliar ──────────────────────────────────────────────────────
const area = areaF;
const bboxDe = (anells) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of anells) for (const [x, y] of r) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};
function dinsAnell(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distSeg(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
/** Punt d'etiqueta ~ "pole of inaccessibility" del polígon més gran (graella, 3 passades). */
function puntEtiqueta(poligons) {
  const p = poligons.reduce((m, q) => (Math.abs(area(q[0])) > Math.abs(area(m[0])) ? q : m));
  let [x0, y0, x1, y1] = bboxDe([p[0]]);
  let millor = null;
  for (let pass = 0; pass < 3; pass++) {
    const N = 14, dx = (x1 - x0) / N || 0.5, dy = (y1 - y0) / N || 0.5;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = x0 + i * dx, y = y0 + j * dy;
      if (!dinsAnell(x, y, p[0]) || p.slice(1).some((h) => dinsAnell(x, y, h))) continue;
      let d = Infinity;
      for (const r of p) for (let k = 0, l = r.length - 1; k < r.length; l = k++) d = Math.min(d, distSeg(x, y, r[l], r[k]));
      if (!millor || d > millor[2]) millor = [x, y, d];
    }
    if (!millor) break;
    [x0, y0, x1, y1] = [millor[0] - dx, millor[1] - dy, millor[0] + dx, millor[1] + dy];
  }
  if (!millor) { const b = bboxDe([p[0]]); return [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)]; }
  return [Math.round(millor[0]), Math.round(millor[1])];
}

// ─── 4. Codificació SVG compacta (relativa, enters) ─────────────────────────
function pathAnells(anells, tancat = true) {
  let d = "";
  for (const r of anells) {
    if (r.length < (tancat ? 3 : 2)) continue;
    let seg = "", px = r[0][0], py = r[0][1];
    for (let k = 1; k < r.length; k++) {
      const dx = r[k][0] - px, dy = r[k][1] - py;
      seg += (seg === "" || dx < 0 ? "" : " ") + dx + (dy < 0 ? "" : " ") + dy;
      px = r[k][0]; py = r[k][1];
    }
    d += `M${r[0][0]} ${r[0][1]}l${seg}${tancat ? "z" : ""}`;
  }
  return d;
}

// ─── Municipis ───────────────────────────────────────────────────────────────
const municipis = [];
for (const [ine, polys] of munArcs) {
  const a = attrs.get(ine), e = ensPer.get(ine);
  let poligons = polys.map((p) => p.map(anellXY).filter((r) => r.length >= 3)).filter((p) => p.length && p[0].length >= 3);
  // descarta esculls i espigons (anells < AREA_MIN u², ~0,03 km²) excepte si és l'únic polígon
  const grans = poligons.map((p) => p.filter((r) => Math.abs(area(r)) >= AREA_MIN)).filter((p) => p.length && Math.abs(area(p[0])) >= AREA_MIN);
  if (grans.length) poligons = grans;
  if (!poligons.length) throw new Error(`Municipi ${ine} col·lapsat: baixa --tolerancia o puja --amplada`);
  const anells = poligons.flat();
  const seu = e?.url_google_seu_govern?.match(/place\/(-?[\d.]+),\s*(-?[\d.]+)/);
  municipis.push({
    ine,                                   // INE 5 xifres (clau principal a BD)
    idescat: a.codimuni,                   // 6 xifres (INE + dígit de control)
    nom: a.nommuni,                        // nom oficial (Nomenclàtor, article en minúscula)
    comarca: a.codicomar,
    vegueria: a.codivegue,
    pob: e ? Number(e.poblacio) : null,
    km2: e?.superficie ? Number(e.superficie) : Math.round(Number(a.aream5000) * 100) / 100,
    c: puntEtiqueta(poligons),             // punt per a etiqueta
    s: seu ? projI(Number(seu[2]), Number(seu[1])) : null, // seu de l'ajuntament (marcadors)
    bb: bboxDe(anells),                    // per a "zoom a"
    d: pathAnells(anells),                 // fill-rule: evenodd
  });
}
municipis.sort((x, y) => x.ine.localeCompare(y.ine));

// ─── 5. Fusió topològica i malles ───────────────────────────────────────────
function fusiona(ines, T = T0) {
  const { featArcs, arcIdx, arcOrientat, anellXY } = T;
  const n = new Map(), orient = new Map();
  for (const ine of ines) for (const p of featArcs.get(ine)) for (const r of p) for (const a of r) {
    const i = arcIdx(a); n.set(i, (n.get(i) ?? 0) + 1); orient.set(i, a);
  }
  const vores = [...n].filter(([, c]) => c === 1).map(([i]) => orient.get(i));
  const key = (p) => p[0] + "," + p[1];
  const perInici = new Map();
  for (const a of vores) { const k = key(arcOrientat(a)[0]); if (!perInici.has(k)) perInici.set(k, []); perInici.get(k).push(a); }
  const fet = new Set(), anells = [];
  for (const a0 of vores) {
    if (fet.has(a0)) continue;
    const ring = [];
    for (let a = a0; a !== undefined && !fet.has(a); ) {
      fet.add(a); ring.push(a);
      a = (perInici.get(key(arcOrientat(a).at(-1))) ?? []).find((b) => !fet.has(b));
    }
    anells.push(anellXY(ring));
  }
  const valids = anells.filter((r) => r.length >= 3);
  const grans = valids.filter((r) => Math.abs(area(r)) >= AREA_MIN);
  return grans.length ? grans : valids;
}
function malla(clau, T = T0) {
  const { featArcs, arcIdx, arcsXY } = T;
  const usos = new Map();
  for (const [ine, polys] of featArcs) for (const p of polys) for (const r of p) for (const a of r) {
    const i = arcIdx(a); if (!usos.has(i)) usos.set(i, new Set()); usos.get(i).add(clau(ine));
  }
  return pathAnells([...usos].filter(([, s]) => s.size > 1).map(([i]) => arcsXY[i]), false);
}

const noms = { comarca: new Map(), vegueria: new Map() }, caps = { comarca: new Map(), vegueria: new Map() };
for (const a of attrs.values()) {
  noms.comarca.set(a.codicomar, a.nomcomar); caps.comarca.set(a.codicomar, a.capcomar);
  noms.vegueria.set(a.codivegue, a.nomvegue); caps.vegueria.set(a.codivegue, a.capvegue);
}
function agrupa(camp) {
  const grups = new Map();
  for (const m of municipis) { if (!grups.has(m[camp])) grups.set(m[camp], []); grups.get(m[camp]).push(m); }
  return [...grups].sort(([a], [b]) => a.localeCompare(b)).map(([codi, ms]) => {
    const anells = fusiona(ms.map((m) => m.ine));
    const ext = anells.filter((r) => area(r) > 0); // exteriors (orientació normalitzada)
    const reg = {
      codi, nom: noms[camp].get(codi), capital: caps[camp].get(codi) ?? null,
      nMunicipis: ms.length, pob: ms.reduce((s, m) => s + (m.pob ?? 0), 0),
      c: puntEtiqueta((ext.length ? ext : anells).map((r) => [r])), bb: bboxDe(anells), d: pathAnells(anells),
    };
    if (camp === "comarca") reg.vegueries = [...new Set(ms.map((m) => m.vegueria))].sort();
    return reg;
  });
}
const comarques = agrupa("comarca");
const vegueries = agrupa("vegueria");
// Demarcacions orgàniques ("comarca" a efectes dels estatuts AC, arts. 22.1 i 26.3):
// igual que les comarques oficials excepte que Barcelona ciutat s'equipara a una comarca
// i el Barcelonès queda amb els altres 4 municipis. Configurable aquí.
const DEMARCACIONS_ESPECIALS = [
  { codi: "BCN", nom: "Barcelona ciutat", comarcaOficial: "13", municipis: ["08019"] },
  { codi: "13", nom: "Barcelonès", comarcaOficial: "13", municipis: ["08015", "08101", "08194", "08245"] },
];
const especials = new Set(DEMARCACIONS_ESPECIALS.flatMap((d) => d.municipis));
const demarcacions = [
  ...comarques.filter((c) => c.codi !== "13").map((c) => ({ codi: c.codi, nom: c.nom, comarcaOficial: c.codi, nMunicipis: c.nMunicipis, pob: c.pob, igualQueComarca: true })),
  ...DEMARCACIONS_ESPECIALS.map((d) => {
    const ms = municipis.filter((m) => d.municipis.includes(m.ine));
    if (ms.length !== d.municipis.length || ms.some((m) => m.comarca !== d.comarcaOficial)) throw new Error(`Demarcació ${d.codi} inconsistent`);
    const anells = fusiona(d.municipis);
    return { codi: d.codi, nom: d.nom, comarcaOficial: d.comarcaOficial, nMunicipis: ms.length, pob: ms.reduce((s, m) => s + (m.pob ?? 0), 0),
      c: puntEtiqueta(anells.filter((r) => area(r) > 0).map((r) => [r])), bb: bboxDe(anells), d: pathAnells(anells) };
  }),
].sort((a, b) => a.codi.localeCompare(b.codi));
if (comarques.find((c) => c.codi === "13").nMunicipis !== especials.size) throw new Error("El Barcelonès ha canviat: revisa DEMARCACIONS_ESPECIALS");
const comarcaDe = new Map(municipis.map((m) => [m.ine, m.comarca]));
const demarcacioDe = (ine) => (ine === "08019" ? "BCN" : comarcaDe.get(ine));
const vegueriaDe = new Map(municipis.map((m) => [m.ine, m.vegueria]));

const sortida = {
  v: 1,
  generat: new Date().toISOString().slice(0, 10),
  fonts: {
    geometria: GEOMETRIA === "icgc"
      ? "Límits administratius municipals de Catalunya (ICGC) — dades obertes Generalitat 5ryy-c5zw, simplificat"
      : "es-atlas@0.6.0 (IGN)",
    territori: "Generalitat de Catalunya, dades obertes 5ryy-c5zw",
    poblacio: `Generalitat de Catalunya, dades obertes ehvx-5ty7 (anualitat ${ANY})`,
  },
  viewBox: [0, 0, AMPLADA + 2 * MARGE, ALCADA],
  // x = (lon - lon0)·kx·s + marge ; y = (lat0 - lat)·s + marge
  projeccio: { lon0: minLon, lat0: maxLat, kx, s: S, marge: MARGE },
  vegueries,
  comarques,
  // demarcacions orgàniques: les marcades igualQueComarca reutilitzen la geometria de `comarques`
  demarcacions,
  municipis,
  malles: {
    municipis: malla((ine) => ine),
    comarques: malla((ine) => comarcaDe.get(ine)),
    demarcacions: malla(demarcacioDe),
    vegueries: malla((ine) => vegueriaDe.get(ine)),
    contorn: pathAnells(fusiona(municipis.map((m) => m.ine))),
  },
};

fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const json = JSON.stringify(sortida);
fs.writeFileSync(OUT, json);
const gz = zlib.gzipSync(json, { level: 9 }).length, br = zlib.brotliCompressSync(json).length;
const kb = (n) => (n / 1024).toFixed(0) + " KB";
console.log(
  `OK ${OUT}\n  ${municipis.length} municipis · ${comarques.length} comarques · ${vegueries.length} vegueries · ${arcs.length} arcs\n` +
  `  vèrtexs ${vertexsOriginals} → ${vertexsFinals} (tolerància ${TOL}, amplada ${AMPLADA})\n` +
  `  mida ${kb(json.length)} · gzip ${kb(gz)} · brotli ${kb(br)} · viewBox ${sortida.viewBox.join(" ")}`,
);

// ─── Subvista Barcelona: 10 districtes i 73 barris (Open Data BCN) ──────────
// Mateixa projecció que el mapa de Catalunya, però quantitzada FACTOR_BCN vegades
// més fina: el client la pinta dins el mateix <svg> amb <g transform="scale(1/FACTOR_BCN)">
// i encaixa exactament sobre el municipi 08019. Font: CKAN datastore_search (el
// /download dels recursos està darrere d'un "Bot Detection"; l'API JSON no).
function parseWkt(wkt) {
  const nums = (s) => s.trim().split(/\s*,\s*/).map((p) => p.split(/\s+/).map(Number));
  const body = wkt.slice(wkt.indexOf("("));
  if (wkt.startsWith("MULTIPOLYGON")) {
    return body.slice(1, -1).split(/\)\)\s*,\s*\(\(/).map((poly) =>
      poly.replace(/^\(+|\)+$/g, "").split(/\)\s*,\s*\(/).map(nums));
  }
  return [body.slice(1, -1).split(/\)\s*,\s*\(/).map((r) => nums(r.replace(/^\(+|\)+$/g, "")))];
}
let bcnRef = null;
if (typeof args["bcn-out"] === "string") {
  const FACTOR_BCN = Number(args["bcn-factor"] ?? 20);
  const TOL_BCN = Number(args["bcn-tolerancia"] ?? 1);
  const CKAN = "https://opendata-ajuntament.barcelona.cat/data/api/3/action/datastore_search";
  const RES_BARRIS = "b21fa550-56ea-4f4c-9adc-b8009381896e"; // BarcelonaCiutat_Barris
  const reg = JSON.parse(await descarrega(`${CKAN}?resource_id=${RES_BARRIS}&limit=500`, "bcn-barris.json")).result.records;
  if (reg.length !== 73) throw new Error(`Esperava 73 barris, n'hi ha ${reg.length}`);
  const geomB = new Map(), infoB = new Map();
  for (const r of reg) {
    const codi = String(r.codi_barri).padStart(2, "0");
    geomB.set(codi, parseWkt(r.geometria_wgs84));
    infoB.set(codi, { districte: String(r.codi_districte).padStart(2, "0"), nom: r.nom_barri, nomDistricte: r.nom_districte });
  }
  const projB = (lon, lat) => projF(lon, lat).map((v) => v * FACTOR_BCN);
  const TB = topologia(geomB, projB, TOL_BCN);
  const barris = [...TB.featArcs].map(([codi, polys]) => {
    let poligons = polys.map((p) => p.map(TB.anellXY).filter((r) => r.length >= 3)).filter((p) => p.length && p[0].length >= 3);
    const anells = poligons.flat(), i = infoB.get(codi);
    return { codi, nom: i.nom, districte: i.districte, c: puntEtiqueta(poligons), bb: bboxDe(anells), d: pathAnells(anells) };
  }).sort((a, b) => a.codi.localeCompare(b.codi));
  const perDistr = new Map();
  for (const b of barris) { if (!perDistr.has(b.districte)) perDistr.set(b.districte, []); perDistr.get(b.districte).push(b.codi); }
  const districtes = [...perDistr].sort(([a], [b]) => a.localeCompare(b)).map(([codi, cs]) => {
    const anells = fusiona(cs, TB);
    return { codi, nom: infoB.get(cs[0]).nomDistricte, nBarris: cs.length, c: puntEtiqueta(anells.filter((r) => area(r) > 0).map((r) => [r])), bb: bboxDe(anells), d: pathAnells(anells) };
  });
  const sortidaB = {
    v: 1, generat: sortida.generat, municipi: "08019",
    fonts: { geometria: "Ajuntament de Barcelona, Open Data BCN 20170706-districtes-barris (BarcelonaCiutat_Barris), CC BY 4.0" },
    // coordenades = coordenades del mapa de Catalunya × factor
    factor: FACTOR_BCN, projeccio: sortida.projeccio,
    districtes, barris,
    malles: {
      barris: malla((c) => c, TB),
      districtes: malla((c) => infoB.get(c).districte, TB),
      contorn: pathAnells(fusiona(barris.map((b) => b.codi), TB)),
    },
  };
  bcnRef = { districtes: districtes.map(({ codi, nom }) => ({ codi, nom })), barris: barris.map(({ codi, nom, districte }) => ({ codi, nom, districte })) };
  const jb = JSON.stringify(sortidaB);
  fs.writeFileSync(args["bcn-out"], jb);
  const bbM = municipis.find((m) => m.ine === "08019").bb.map((v) => v * FACTOR_BCN);
  const bbB = bboxDe(barris.flatMap((b) => [[b.bb[0], b.bb[1]], [b.bb[2], b.bb[3]]].map((p) => [p])).map((r) => r));
  console.log(
    `OK ${args["bcn-out"]}\n  ${districtes.length} districtes · ${barris.length} barris · vèrtexs ${TB.stats.vertexsOriginals} → ${TB.stats.vertexsFinals} (factor ${FACTOR_BCN}, tolerància ${TOL_BCN})\n` +
    `  mida ${kb(jb.length)} · gzip ${kb(zlib.gzipSync(jb, { level: 9 }).length)} · brotli ${kb(zlib.brotliCompressSync(jb).length)}\n` +
    `  bbox barris ${bbB.join(",")} vs municipi 08019 (×factor) ${bbM.join(",")}`,
  );
}

// ─── Dades de referència per al seed de BD i lib/territori-catalunya.ts (sense geometria) ──
// Inclou la demarcació orgànica de cada municipi, el centroide en unitats del mapa (per a
// distàncies del radar d'oportunitat: km = unitats × kmPerUnitat) i, si s'ha generat la
// subvista, els noms dels districtes i barris de Barcelona.
if (typeof args.referencia === "string") {
  const ref = {
    v: 1, generat: sortida.generat, fonts: sortida.fonts,
    kmPerUnitat: Math.round((111.32 / S) * 1e6) / 1e6,
    vegueries: vegueries.map(({ codi, nom, capital }) => ({ codi, nom, capital })),
    comarques: comarques.map(({ codi, nom, capital, vegueries: vg }) => ({ codi, nom, capital, vegueries: vg })),
    demarcacions: demarcacions.map(({ codi, nom, comarcaOficial }) => ({ codi, nom, comarcaOficial })),
    municipis: municipis.map(({ ine, idescat, nom, comarca, vegueria, pob, km2, c }) => ({ ine, idescat, nom, comarca, vegueria, demarcacio: demarcacioDe(ine), pob, km2, c })),
    ...(bcnRef ? { barcelona: { municipi: "08019", ...bcnRef } } : {}),
  };
  fs.writeFileSync(args.referencia, JSON.stringify(ref, null, 1));
  console.log(`  referència: ${args.referencia} (${kb(fs.statSync(args.referencia).size)})`);
}

// ─── Previsualització opcional ──────────────────────────────────────────────
if (args.svg) {
  const pal = ["#fde68a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#ddd6fe", "#fed7aa", "#a5f3fc", "#e5e7eb", "#d9f99d"];
  const vi = new Map(vegueries.map((v, i) => [v.codi, pal[i % pal.length]]));
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/'/g, "&apos;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${sortida.viewBox.join(" ")}" width="${sortida.viewBox[2]}" height="${sortida.viewBox[3]}">
<rect width="100%" height="100%" fill="#f8fafc"/>
<g stroke="none" fill-rule="evenodd">${municipis.map((m) => `<path fill="${vi.get(m.vegueria)}" d="${m.d}"/>`).join("")}</g>
<path d="${sortida.malles.municipis}" fill="none" stroke="#94a3b8" stroke-width="0.6"/>
<path d="${sortida.malles.comarques}" fill="none" stroke="#334155" stroke-width="2"/>
<path d="${sortida.malles.vegueries}" fill="none" stroke="#0f172a" stroke-width="4"/>
<path d="${sortida.malles.contorn}" fill="none" stroke="#0f172a" stroke-width="3"/>
${municipis.filter((m) => m.s).map((m) => `<circle cx="${m.s[0]}" cy="${m.s[1]}" r="${Math.max(1.5, Math.sqrt(m.pob ?? 0) / 40)}" fill="#dc2626" fill-opacity="0.45"/>`).join("")}
${comarques.map((c) => `<text x="${c.c[0]}" y="${c.c[1]}" font-size="20" font-family="sans-serif" text-anchor="middle" fill="#0f172a">${esc(c.nom)}</text>`).join("")}
</svg>`;
  fs.writeFileSync(args.svg, svg);
  console.log(`  previsualització: ${args.svg}`);
}
