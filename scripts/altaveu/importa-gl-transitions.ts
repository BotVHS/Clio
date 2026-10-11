/**
 * Altaveu v3 (P6) — importa la selecció de gl-transitions a la biblioteca pròpia
 * (docs/altaveu/biblioteca-efectes.md §2 i §6).
 *
 *   npm pack gl-transitions@1.74.0 && tar xzf gl-transitions-1.74.0.tgz
 *   npx tsx scripts/altaveu/importa-gl-transitions.ts --paquet ./package [--gl /camí/altaveu-gl]
 *
 * Genera lib/altaveu/biblioteca/glt-<id>.ts (GLSL LITERAL, metadades en català,
 * paràmetres amb rang i valor per defecte, llicència i autoria),
 * lib/altaveu/biblioteca/gl-transitions.ts (la llista) i
 * public/altaveu/biblioteca/LICENSES.txt (avisos MIT/BSD conservats).
 * Amb --gl: comprova que cada shader compila amb altaveu-gl, en mesura el cost
 * (ms per fotograma a 1080×1920) i fa l'anàlisi de flaixos (lib/altaveu/biblioteca/flaixos.ts)
 * sobre entrades uniformes a 216×384 i 30 fps (0,5 s i 1 s).
 * El risc final és el més alt entre l'anàlisi i la revisió manual de la taula.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ParamDef } from "../../lib/altaveu/cataleg";
import type { EntradaBiblioteca } from "../../lib/altaveu/cataleg/biblioteca";
import { analitzaFlaixos, luminanciaCelles, type ResultatFlaixos } from "../../lib/altaveu/biblioteca/flaixos";
import { fsRenderEntrada, valorsUniforms } from "../../lib/altaveu/biblioteca/glsl";
import { LLICENCIES_EFECTES } from "../../lib/altaveu/biblioteca/llicencies";

const VERSIO = "1.74.0";

type Risc = "cap" | "baix" | "alt";
interface Fila {
  id: string;
  font: string;
  nom: string;
  descripcio: string;
  categoria: string;
  etiquetes: string[];
  params?: Record<string, Omit<ParamDef, "id" | "defecte"> & { defecte?: ParamDef["defecte"] }>;
  risc?: Risc;
  motiu?: string;
  cost?: 1 | 2 | 3 | 5;
  duradaDefecte?: number;
}

const num = (nom: string, min: number, max: number, pas: number, unitat?: ParamDef["unitat"]) => ({ nom, tipus: "numero" as const, min, max, pas, animable: false, ...(unitat ? { unitat } : {}) });
const color = (nom: string) => ({ nom, tipus: "color" as const });
const bool = (nom: string) => ({ nom, tipus: "booleà" as const });

const TAULA: Fila[] = [
  // Distorsió
  { id: "remoli", font: "Swirl", nom: "Remolí", descripcio: "Les dues imatges giren en espiral al centre mentre es fonen.", categoria: "distorsio", etiquetes: ["remolí", "espiral", "gir", "vòrtex", "rotació"] },
  { id: "somni", font: "Dreamy", nom: "Somni", descripcio: "Una onada suau fon les dues imatges com en un record.", categoria: "distorsio", etiquetes: ["somni", "onada", "ona", "oníric", "record", "flashback"] },
  { id: "somni-zoom", font: "DreamyZoom", nom: "Zoom oníric", descripcio: "Zoom i gir amb una lluentor suau al mig.", categoria: "distorsio", etiquetes: ["zoom", "somni", "gir", "apropa", "lluentor"], params: { rotation: num("Gir", 0, 20, 0.5, "°"), scale: num("Escala", 1, 3, 0.05, "×") }, risc: "baix", motiu: "Un sol flaix gran al mig de la transició." },
  { id: "deformacio-creuada", font: "crosswarp", nom: "Deformació creuada", descripcio: "La imatge s'estira lateralment fins a convertir-se en la següent.", categoria: "distorsio", etiquetes: ["deforma", "estira", "warp", "creuat"] },
  { id: "deformacio-direccional", font: "directionalwarp", nom: "Deformació direccional", descripcio: "Escombrat en diagonal que deforma la imatge en passar.", categoria: "distorsio", etiquetes: ["deforma", "diagonal", "escombra", "warp", "direcció"], params: { smoothness: num("Suavitat", 0, 1, 0.01) } },
  { id: "ones", font: "ripple", nom: "Ones", descripcio: "Ones concèntriques com quan cau una pedra a l'aigua.", categoria: "distorsio", etiquetes: ["ones", "aigua", "ondulació", "estany", "onada"], params: { amplitude: num("Amplitud", 0, 300, 1), speed: num("Velocitat", 0, 200, 1) } },
  { id: "gota", font: "WaterDrop", nom: "Gota d'aigua", descripcio: "Una gota cau al centre i l'ona revela la imatge nova.", categoria: "distorsio", etiquetes: ["gota", "aigua", "ona", "cercle"], params: { amplitude: num("Amplitud", 0, 100, 1), speed: num("Velocitat", 0, 100, 1) } },
  { id: "transformacio", font: "morph", nom: "Transformació", descripcio: "Les formes d'una imatge es deformen cap a les de l'altra.", categoria: "distorsio", etiquetes: ["morf", "metamorfosi", "transforma", "fusió"], params: { strength: num("Intensitat", 0, 1, 0.01) } },
  { id: "desenfocament-lineal", font: "LinearBlur", nom: "Desenfocament lineal", descripcio: "Les imatges es desenfoquen i es fonen.", categoria: "desenfocament", etiquetes: ["desenfoca", "borrós", "difumina", "moviment"], params: { intensity: num("Intensitat", 0, 0.5, 0.01) } },
  { id: "zoom-creuat", font: "CrossZoom", nom: "Zoom creuat", descripcio: "Zoom ràpid amb desenfocament de moviment cap a la imatge nova.", categoria: "desenfocament", etiquetes: ["zoom", "velocitat", "impacte", "moviment", "desenfoca"], params: { strength: num("Intensitat", 0, 1, 0.01) }, cost: 5 },
  // 3D i paper
  { id: "cub", font: "cube", nom: "Cub", descripcio: "Les imatges són les cares d'un cub que gira.", categoria: "3d", etiquetes: ["cub", "3d", "gira", "caixa", "rotació"], params: { persp: num("Perspectiva", 0, 1, 0.01), unzoom: num("Allunyament", 0, 1, 0.01), reflection: num("Reflex", 0, 1, 0.01), floating: num("Elevació", 0, 10, 0.1) } },
  { id: "porta", font: "doorway", nom: "Porta", descripcio: "La imatge s'obre com dues portes cap a l'escena nova.", categoria: "3d", etiquetes: ["porta", "obre", "3d", "entrada"], params: { reflection: num("Reflex", 0, 1, 0.01), perspective: num("Perspectiva", 0, 1, 0.01), depth: num("Profunditat", 1, 10, 0.1) } },
  { id: "plec", font: "Fold", nom: "Plec", descripcio: "La imatge es plega com un full de paper.", categoria: "3d", etiquetes: ["plega", "paper", "doblega", "full"] },
  { id: "llibre", font: "BookFlip", nom: "Pàgina de llibre", descripcio: "Es passa pàgina com en un llibre.", categoria: "3d", etiquetes: ["llibre", "pàgina", "passa pàgina", "full"] },
  { id: "pagina-corbada", font: "InvertedPageCurl", nom: "Pàgina que es corba", descripcio: "La imatge es corba i s'aixeca com una pàgina.", categoria: "3d", etiquetes: ["pàgina", "full", "corba", "paper", "llibre"] },
  { id: "graella-gira", font: "GridFlip", nom: "Graella que gira", descripcio: "La imatge es divideix en rajoles que giren una a una.", categoria: "3d", etiquetes: ["graella", "rajoles", "gira", "quadres", "mosaic"], params: { pause: num("Pausa", 0, 0.5, 0.01), dividerWidth: num("Separació", 0, 0.2, 0.005), bgcolor: color("Color de fons"), randomness: num("Aleatorietat", 0, 1, 0.01) } },
  { id: "gir-simple", font: "SimpleFlip", nom: "Gir", descripcio: "La imatge gira com una targeta i mostra la següent.", categoria: "3d", etiquetes: ["gira", "volta", "targeta", "3d"] },
  { id: "intercanvi", font: "swap", nom: "Intercanvi", descripcio: "Les imatges s'intercanvien en perspectiva.", categoria: "3d", etiquetes: ["intercanvia", "canvia", "perspectiva", "3d"], params: { reflection: num("Reflex", 0, 1, 0.01), perspective: num("Perspectiva", 0, 1, 0.01), depth: num("Profunditat", 1, 10, 0.1) } },
  // Formes
  { id: "cor", font: "heart", nom: "Cor", descripcio: "Un cor que creix revela la imatge nova.", categoria: "forma", etiquetes: ["cor", "amor", "forma", "sant valentí"] },
  { id: "estrella", font: "StarWipe", nom: "Estrella", descripcio: "Una estrella que creix revela la imatge nova.", categoria: "forma", etiquetes: ["estrella", "forma", "cortina"], params: { border_thickness: num("Gruix de la vora", 0, 0.1, 0.005), star_rotation: num("Gir de l'estrella", 0, 2, 0.01), border_color: color("Color de la vora") } },
  { id: "pics", font: "PolkaDotsCurtain", nom: "Cortina de pics", descripcio: "Cercles que creixen fins a cobrir la imatge.", categoria: "forma", etiquetes: ["pics", "punts", "cercles", "cortina"], params: { dots: num("Punts", 2, 60, 1) } },
  { id: "angular", font: "angular", nom: "Escombrat angular", descripcio: "Escombrat circular com l'agulla d'un rellotge.", categoria: "forma", etiquetes: ["angle", "rellotge", "radial", "escombra"], params: { startingAngle: num("Angle inicial", 0, 360, 1, "°") } },
  { id: "molinet", font: "pinwheel", nom: "Molinet", descripcio: "Pales de molinet que giren i revelen la imatge.", categoria: "forma", etiquetes: ["molinet", "hèlix", "gira", "ventall"], params: { speed: num("Velocitat", 0.5, 10, 0.1) } },
  { id: "cercles-zoom", font: "ZoomInCircles", nom: "Cercles amb zoom", descripcio: "Cercles que s'apropen i obren la imatge nova.", categoria: "forma", etiquetes: ["cercles", "zoom", "bombolles"] },
  { id: "hexagons", font: "hexagonalize", nom: "Hexàgons", descripcio: "La imatge es descompon en hexàgons i es recompon.", categoria: "forma", etiquetes: ["hexàgon", "rusc", "mosaic", "píxel", "abella"], params: { steps: num("Passos", 1, 100, 1), horizontalHexagons: num("Hexàgons", 2, 60, 1) } },
  { id: "mosaic", font: "Mosaic", nom: "Mosaic", descripcio: "La imatge es desplaça en un mosaic de rajoles.", categoria: "forma", etiquetes: ["mosaic", "rajoles", "quadres", "desplaça"], params: { endx: num("Desplaçament horitzontal", -4, 4, 1), endy: num("Desplaçament vertical", -4, 4, 1) } },
  { id: "rajoles-ona", font: "TilesWave", nom: "Ona de rajoles", descripcio: "Rajoles que giren en ona d'un costat a l'altre.", categoria: "forma", etiquetes: ["rajoles", "ona", "quadres", "onada"], params: { flipX: bool("Gira en horitzontal"), flipY: bool("Gira en vertical") } },
  { id: "llesques", font: "windowslice", nom: "Llesques", descripcio: "Llesques verticals que s'obren com una persiana.", categoria: "forma", etiquetes: ["persiana", "llesques", "tires", "finestra"], params: { count: num("Llesques", 2, 40, 1), smoothness: num("Suavitat", 0, 1, 0.01) } },
  { id: "esprem", font: "squeeze", nom: "Esprem", descripcio: "La imatge s'esprem amb una separació de colors.", categoria: "forma", etiquetes: ["esprem", "comprimeix", "estreny", "aixafa"], params: { colorSeparation: num("Separació de color", 0, 0.2, 0.005) } },
  // Color i llum
  { id: "fase-color", font: "colorphase", nom: "Fase de color", descripcio: "Els canals de color canvien un darrere l'altre.", categoria: "color", etiquetes: ["color", "canal", "rgb", "arc de sant martí"] },
  { id: "cremada", font: "burn", nom: "Cremada", descripcio: "Fos que s'il·lumina cap a un color al mig.", categoria: "llum", etiquetes: ["crema", "foc", "llum", "flaix", "brillant"], params: { color: color("Color") }, risc: "baix", motiu: "Un sol flaix de color al mig de la transició." },
  { id: "sobreexposicio", font: "Overexposure", nom: "Sobreexposició", descripcio: "La imatge es crema de llum blanca i apareix la nova.", categoria: "llum", etiquetes: ["llum", "blanc", "flaix", "cremat", "exposició"], params: { strength: num("Intensitat", 0, 1, 0.01) }, risc: "baix", motiu: "Un sol flaix blanc gran." },
  { id: "fos-grisos-suau", font: "fadegrayscale", nom: "Fos per grisos", descripcio: "Les imatges perden el color, es fonen i el recuperen.", categoria: "color", etiquetes: ["gris", "blanc i negre", "fos", "desatura"], params: { intensity: num("Intensitat", 0, 0.95, 0.01) } },
  { id: "fos-hsv", font: "HSVfade", nom: "Fos de to", descripcio: "Fos que passa pel to i la saturació.", categoria: "color", etiquetes: ["to", "color", "hsv", "saturació", "fos"] },
  // Retro (amb avís)
  { id: "records-glitch", font: "GlitchMemories", nom: "Records digitals", descripcio: "Interferència digital amb desplaçament de canals.", categoria: "retro", etiquetes: ["glitch", "error", "digital", "record", "interferència"], risc: "baix", motiu: "Patró de contrast alt que parpelleja." },
  { id: "glitch-parametric", font: "parametric_glitch", nom: "Glitch paramètric", descripcio: "Glitch amb amplitud ajustable en cada eix.", categoria: "retro", etiquetes: ["glitch", "error", "digital", "interferència"], params: { ampx: num("Amplitud horitzontal", 0, 3, 0.05), ampy: num("Amplitud vertical", 0, 3, 0.05) }, risc: "baix", motiu: "Patró de contrast alt que parpelleja." },
  { id: "senyal-perduda", font: "old_tv_lost_signal", nom: "Senyal perduda", descripcio: "Televisor antic que perd la senyal i la recupera.", categoria: "retro", etiquetes: ["tele", "televisió", "senyal", "soroll", "estàtica", "antic"], risc: "alt", motiu: "Soroll de contrast alt que parpelleja ràpidament a tot el quadre." },
  { id: "fos-estatic", font: "StaticFade", nom: "Fos estàtic", descripcio: "Fos a través de soroll de televisió.", categoria: "retro", etiquetes: ["estàtica", "soroll", "neu", "tele"], params: { n_noise_pixels: num("Gra del soroll", 20, 600, 10), static_luminosity: num("Lluminositat", 0, 1, 0.01) }, risc: "baix", motiu: "Soroll de contrast alt breu." },
  { id: "estatica-tv", font: "TVStatic", nom: "Estàtica de televisió", descripcio: "Soroll de televisió entre les dues imatges.", categoria: "retro", etiquetes: ["estàtica", "soroll", "televisió", "neu", "interferència"], params: { offset: num("Desplaçament", 0, 0.5, 0.01) }, risc: "alt", motiu: "Soroll de contrast alt que parpelleja ràpidament a tot el quadre." },
];

// ─── Arguments ────────────────────────────────────────────────────────────────

function arg(nom: string): string | null {
  const i = process.argv.indexOf(nom);
  return i >= 0 ? process.argv[i + 1] ?? null : null;
}
const paquet = arg("--paquet");
const gl = arg("--gl");
if (!paquet) {
  console.error("Ús: npx tsx scripts/altaveu/importa-gl-transitions.ts --paquet <dir de gl-transitions> [--gl altaveu-gl]");
  process.exit(2);
}
const ARREL = process.cwd();
const DIR = path.join(ARREL, "lib", "altaveu", "biblioteca");

interface TransicioGlt {
  name: string;
  author: string;
  license: string;
  description: string;
  glsl: string;
  defaultParams: Record<string, number | boolean | number[]>;
  paramsTypes: Record<string, string>;
}
const glt = JSON.parse(fs.readFileSync(path.join(paquet, "gl-transitions.json"), "utf8")) as TransicioGlt[];
const llicenciaMit = fs.readFileSync(path.join(paquet, "LICENSE"), "utf8");

function spdx(l: string): string {
  if (/BSD.*3/i.test(l)) return "BSD-3-Clause";
  if (/BSD.*2/i.test(l)) return "BSD-2-Clause";
  return "MIT";
}
function hex(v: number[]): string {
  return `#${v.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("")}`;
}
function literal(tipus: string, v: number | boolean | number[]): string {
  if (Array.isArray(v)) return `${tipus}(${v.map((x) => (tipus.startsWith("i") ? String(Math.round(x)) : Number.isInteger(x) ? `${x}.0` : String(x))).join(", ")})`;
  if (typeof v === "boolean") return v ? "true" : "false";
  return tipus === "int" ? String(Math.round(v)) : Number.isInteger(v) ? `${v}.0` : String(v);
}

// ─── Mesures amb altaveu-gl ───────────────────────────────────────────────────

function renderGl(e: EntradaBiblioteca, w: number, h: number, a: Buffer, b: Buffer, n: number): Buffer | null {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glt-"));
  const frag = path.join(tmp, "f.frag");
  fs.writeFileSync(frag, fsRenderEntrada(e));
  const us = Object.entries(valorsUniforms(e, {})).flatMap(([k, v]) => ["-u", `${k}=${Array.isArray(v) ? v.join(",") : v}`]);
  const entrada = Buffer.alloc(w * h * 8 * n);
  for (let i = 0; i < n; i++) {
    a.copy(entrada, i * w * h * 8);
    b.copy(entrada, i * w * h * 8 + w * h * 4);
  }
  const r = spawnSync(gl!, ["--w", String(w), "--h", String(h), "--n", String(n), "--frag", frag, ...us], { input: entrada, maxBuffer: 1 << 30, env: { ...process.env, GALLIUM_DRIVER: "llvmpipe", LIBGL_ALWAYS_SOFTWARE: "1" }, timeout: 120_000 });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (r.status !== 0) {
    console.error(`  ✗ ${e.id}: ${String(r.stderr).trim().slice(0, 400)}`);
    return null;
  }
  return r.stdout;
}

function uniforme(w: number, h: number, v: number): Buffer {
  const buf = Buffer.alloc(w * h * 4, v);
  for (let i = 3; i < buf.length; i += 4) buf[i] = 255;
  return buf;
}
function patro(w: number, h: number, llavor: number): Buffer {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      buf[i] = (x * 255) / w;
      buf[i + 1] = (y * 255) / h;
      buf[i + 2] = ((x ^ y) + llavor) & 255;
      buf[i + 3] = 255;
    }
  return buf;
}

function mesura(e: EntradaBiblioteca): { cost: 1 | 2 | 3 | 5; ms: number; flaixos: ResultatFlaixos } | null {
  // Cost: 8 fotogrames a 1080×1920 (pujada + dibuix + lectura)
  const W = 1080;
  const H = 1920;
  // (diferència entre 24 i 8 fotogrames: descompta l'arrencada del procés i la compilació)
  const pa = patro(W, H, 0);
  const pb = patro(W, H, 99);
  const t0 = performance.now();
  if (!renderGl(e, W, H, pa, pb, 8)) return null;
  const t1 = performance.now();
  if (!renderGl(e, W, H, pa, pb, 24)) return null;
  const ms = Math.max(1, (performance.now() - t1 - (t1 - t0)) / 16);
  const cost = ms < 30 ? 1 : ms < 80 ? 2 : ms < 200 ? 3 : 5;
  // Flaixos sobre entrades uniformes (aïlla els del shader), 0,5 s i 1 s a 30 fps
  const w = 216;
  const h = 384;
  let pitjor: ResultatFlaixos | null = null;
  for (const d of [0.5, 1]) {
    const n = Math.round(d * 30);
    const a = uniforme(w, h, 50);
    const b = uniforme(w, h, 180);
    const out = renderGl(e, w, h, a, b, n);
    if (!out) return null;
    const celles: number[][] = [];
    for (let i = 0; i < 10; i++) celles.push(luminanciaCelles(a, w, h));
    for (let i = 0; i < n; i++) celles.push(luminanciaCelles(out.subarray(i * w * h * 4, (i + 1) * w * h * 4), w, h));
    for (let i = 0; i < 10; i++) celles.push(luminanciaCelles(b, w, h));
    const r = analitzaFlaixos(celles, 30);
    if (!pitjor || r.flaixosPerSegon > pitjor.flaixosPerSegon || (r.flaixosPerSegon === pitjor.flaixosPerSegon && r.areaMax > pitjor.areaMax)) pitjor = r;
  }
  return { cost, ms, flaixos: pitjor! };
}

// ─── Generació ────────────────────────────────────────────────────────────────

const ORDRE_RISC: Risc[] = ["cap", "baix", "alt"];
const generats: Array<{ id: string; constant: string; e: EntradaBiblioteca }> = [];
for (const f of TAULA) {
  const t = glt.find((x) => x.name === f.font);
  if (!t) throw new Error(`No hi ha ${f.font} a gl-transitions`);
  const uniforms: ParamDef[] = [];
  const constants: Record<string, string> = {};
  for (const [nom, tipus] of Object.entries(t.paramsTypes)) {
    const def = t.defaultParams[nom];
    const p = f.params?.[nom];
    if (p) {
      const defecte = p.defecte ?? (p.tipus === "color" ? hex(def as number[]) : p.tipus === "booleà" ? !!def : Number(def));
      uniforms.push({ id: nom, ...p, defecte } as ParamDef);
    } else if (def !== undefined) constants[nom] = literal(tipus, def);
  }
  const soroll = /fract\s*\(\s*sin|rand\s*\(|random\s*\(|noise\s*\(/i.test(t.glsl);
  const e: EntradaBiblioteca = {
    id: f.id,
    origen: "biblioteca",
    tipus: "transicio",
    nom: f.nom,
    descripcio: f.descripcio,
    categoria: f.categoria,
    etiquetes: f.etiquetes,
    glsl: t.glsl,
    convencio: "gl-transitions",
    uniforms,
    ...(Object.keys(constants).length ? { constants } : {}),
    duradaDefecte: f.duradaDefecte ?? 0.8,
    duradaMin: 0.2,
    duradaMax: 2,
    audio: "acrossfade",
    render: ["gl"],
    llicencia: { spdx: spdx(t.license), url: spdx(t.license) === "MIT" ? "https://github.com/gl-transitions/gl-transitions/blob/master/LICENSE" : `https://github.com/gl-transitions/gl-transitions/blob/master/transitions/${f.font}.glsl` },
    autoria: {
      autor: t.author,
      url: `https://gl-transitions.com/editor/${f.font}`,
      font: `gl-transitions@${VERSIO}/transitions/${f.font}.glsl`,
      copyright: spdx(t.license) === "MIT" ? `Copyright (c) 2017-present gl-transitions contributors · ${t.author}` : `${t.author} (vegeu la capçalera del GLSL)`,
      modificacions: "Sense canvis al GLSL; Clio hi afegeix l'embolcall comú (lib/altaveu/biblioteca/glsl.ts) i converteix els uniforms int/bool/vectors.",
    },
    fotosensibilitat: { risc: f.risc ?? "cap", ...(f.motiu ? { motiu: f.motiu } : {}) },
    fidelitat: soroll ? "soroll" : "exacta",
    cost: f.cost ?? 1,
    fase: "mvp",
  };
  if (gl) {
    const m = mesura(e);
    if (!m) throw new Error(`${f.id} (${f.font}) no compila o falla amb altaveu-gl`);
    e.cost = Math.max(m.cost, f.cost ?? 1) as 1 | 2 | 3 | 5;
    const risc = ORDRE_RISC[Math.max(ORDRE_RISC.indexOf(m.flaixos.risc), ORDRE_RISC.indexOf(f.risc ?? "cap"))];
    e.fotosensibilitat = { risc, ...(f.motiu || risc !== "cap" ? { motiu: f.motiu ?? "L'anàlisi automàtica hi detecta flaixos." } : {}), analisi: { flaixosPerSegon: m.flaixos.flaixosPerSegon, areaMax: m.flaixos.areaMax, versio: m.flaixos.versio } };
    console.log(`  ✓ ${f.id.padEnd(24)} ${m.ms.toFixed(1).padStart(7)} ms/fotograma · cost ${e.cost} · flaixos ${m.flaixos.flaixosPerSegon}/s (${Math.round(m.flaixos.areaMax * 100)} %) → ${risc}`);
  }
  const constant = `glt${f.id.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase())}`;
  const capcalera = `/**\n * Biblioteca d'Altaveu — «${f.nom}» (gl-transitions: ${f.font}).\n * GENERAT per scripts/altaveu/importa-gl-transitions.ts: no l'editis a mà\n * (canvia la taula de l'script i torna'l a executar).\n * Llicència: ${e.llicencia.spdx} · Autoria: ${t.author} (avís complet a public/altaveu/biblioteca/LICENSES.txt).\n */\n\n`;
  const cos = `import type { EntradaBiblioteca } from "../cataleg/biblioteca";\n\nexport const ${constant}: EntradaBiblioteca = ${JSON.stringify(e, null, 2)};\n`;
  fs.writeFileSync(path.join(DIR, `glt-${f.id}.ts`), capcalera + cos);
  generats.push({ id: f.id, constant, e });
}

fs.writeFileSync(
  path.join(DIR, "gl-transitions.ts"),
  `/**\n * Selecció de gl-transitions@${VERSIO} (MIT/BSD) a la biblioteca d'Altaveu.\n * GENERAT per scripts/altaveu/importa-gl-transitions.ts.\n */\n\nimport type { EntradaBiblioteca } from "../cataleg/biblioteca";\n${generats.map((g) => `import { ${g.constant} } from "./glt-${g.id}";`).join("\n")}\n\nexport const GL_TRANSITIONS: EntradaBiblioteca[] = [\n${generats.map((g) => `  ${g.constant},`).join("\n")}\n];\n`,
);

// ─── LICENSES ─────────────────────────────────────────────────────────────────

const bsd = generats.filter((g) => g.e.llicencia.spdx !== "MIT");
const text = [
  "Altaveu (Clio) · Biblioteca d'efectes i transicions · Llicències de tercers",
  "=".repeat(78),
  "",
  `1. gl-transitions ${VERSIO} — https://github.com/gl-transitions/gl-transitions`,
  "",
  llicenciaMit.trim(),
  "",
  "Transicions incloses (autor · llicència · fitxer original):",
  ...generats.map((g) => `  - ${g.e.nom} [bib:${g.id}] · ${g.e.autoria.autor} · ${g.e.llicencia.spdx} · ${g.e.autoria.font}`),
  "",
  ...bsd.flatMap((g) => {
    const m = /\/\*\s*(Copyright[\s\S]*?)\*\//.exec(g.e.glsl);
    return [`Avís ${g.e.llicencia.spdx} de ${g.e.autoria.font}:`, "", (m ? m[1] : "(vegeu la capçalera del GLSL)").replace(/\n?in vec2 texCoord;\s*$/, "").trim(), ""];
  }),
  ...LLICENCIES_EFECTES,
].join("\n");
fs.mkdirSync(path.join(ARREL, "public", "altaveu", "biblioteca"), { recursive: true });
fs.writeFileSync(path.join(ARREL, "public", "altaveu", "biblioteca", "LICENSES.txt"), text + "\n");
console.log(`${generats.length} transicions generades.`);
