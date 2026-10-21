/**
 * Normalització i comparació de noms de persones i empreses (funcions pures).
 *
 * Serveix per detectar duplicats: la mateixa persona apareix a datoscif amb
 * slugs diferents quan el BORME n'escriu el nom amb un altre ordre
 * («Codina Satorras Elisabet» / «Elisabet Codina Satorras») o amb una variant
 * («Elisabeth» / «Elisabet»). Vegeu lib/investigacio/dedup.ts.
 */

/** Partícules que no distingeixen persones («de», «i», «y»...) */
const PARTICULES = new Set(["de", "del", "dels", "d", "la", "las", "los", "les", "el", "l", "i", "y", "e", "da", "das", "do", "dos", "van", "von", "der"]);

/** Sufixos de forma jurídica, que no distingeixen empreses */
const FORMES_JURIDIQUES = new Set([
  "sa", "sl", "slu", "sau", "sll", "slne", "slp", "scp", "sccl", "scoop", "coop", "cb", "sc", "srl", "sad", "sat", "aie", "ute",
  "sociedad", "limitada", "anonima", "unipersonal", "laboral", "profesional", "cooperativa", "societat", "anonim", "anonima",
]);

/**
 * Classes d'equivalència de noms de pila (català / castellà / variants
 * gràfiques). La primera forma és la canònica.
 */
const CLASSES_NOMS: string[][] = [
  ["elisabet", "elisabeth", "elizabeth", "elisabeta", "elisa"],
  ["jordi", "jorge"],
  ["josep", "jose", "josé", "pep", "pepe"],
  ["joan", "juan"],
  ["jaume", "jaime", "james"],
  ["francesc", "francisco", "francesco", "paco", "xesc"],
  ["xavier", "javier", "xabier"],
  ["pere", "pedro"],
  ["pau", "pablo"],
  ["miquel", "miguel"],
  ["antoni", "antonio", "toni"],
  ["enric", "enrique"],
  ["lluis", "luis"],
  ["carles", "carlos"],
  ["albert", "alberto"],
  ["manel", "manuel"],
  ["anna", "ana"],
  ["montserrat", "montse"],
  ["merce", "mercedes"],
  ["dolors", "dolores"],
  ["eduard", "eduardo"],
  ["guillem", "guillermo"],
  ["ignasi", "ignacio"],
  ["joaquim", "joaquin"],
  ["sergi", "sergio"],
  ["andreu", "andres"],
  ["esteve", "esteban"],
  ["ricard", "ricardo"],
  ["robert", "roberto"],
  ["alexandre", "alejandro"],
  ["vicenc", "vicente"],
  ["felip", "felipe"],
  ["llorenc", "lorenzo"],
  ["domenec", "domingo"],
  ["mateu", "mateo"],
  ["marc", "marcos"],
  ["nicolau", "nicolas"],
  ["agusti", "agustin"],
  ["jacint", "jacinto"],
  ["ramon", "raimon"],
  ["rafel", "rafael"],
  ["bartomeu", "bartolome"],
  ["cristofol", "cristobal"],
  ["gabriel", "gabriel"],
  ["marti", "martin"],
  ["oriol", "oriol"],
  ["teresa", "tere"],
  ["josefa", "josefina", "pepa"],
  ["maria", "mª"],
  ["nuria", "nuri"],
  ["rosa", "rosa"],
  ["mireia", "mireya"],
  ["eulalia", "laia"],
  ["isabel", "isabela"],
  ["victoria", "victoria"],
  ["immaculada", "inmaculada"],
  ["concepcio", "concepcion", "concha"],
  ["assumpcio", "asuncion"],
  ["roser", "rosario"],
  ["pilar", "pilar"],
  ["carme", "carmen"],
  ["consol", "consuelo"],
  ["neus", "nieves"],
  ["angels", "angeles"],
  ["elena", "helena"],
  ["silvia", "silvia"],
  ["susanna", "susana"],
  ["joana", "juana"],
  ["margarida", "margarita"],
  ["catalina", "caterina"],
];

const VARIANT_CANONICA = new Map<string, string>();
for (const classe of CLASSES_NOMS) for (const v of classe) VARIANT_CANONICA.set(sensePuntuacio(v), classe[0]);

function sensePuntuacio(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/l·l/g, "ll")
    .replace(/ç/g, "c")
    .replace(/ñ/g, "n")
    .replace(/[^a-z0-9ª]+/g, " ")
    .trim();
}

/** Text en minúscules sense accents ni puntuació (per cercar) */
export function normalitza(s: string): string {
  return sensePuntuacio(s).replace(/\s+/g, " ");
}

/** Paraules significatives d'un nom (sense partícules; si en queden menys de 2, les manté) */
export function tokensNom(nom: string, tipus: "PERSONA" | "EMPRESA" = "PERSONA"): string[] {
  // Sigles amb punts («S.L.P.», «S. A.») → «slp», «sa»
  const base = tipus === "EMPRESA" ? nom.replace(/\b(?:[A-Za-z]\.\s?){2,}/g, (m) => ` ${m.replace(/[.\s]/g, "")} `) : nom;
  const tots = normalitza(base).split(" ").filter(Boolean);
  const descartar = tipus === "EMPRESA" ? (t: string) => PARTICULES.has(t) || FORMES_JURIDIQUES.has(t) : (t: string) => PARTICULES.has(t);
  const nets = tots.filter((t) => !descartar(t));
  if (nets.length >= 2) return nets;
  if (tipus === "EMPRESA") return nets.length ? nets : tots;
  return tots;
}

/** Clau independent de l'ordre: «codina elisabet satorras» per a les dues formes del nom */
export function clauNom(nom: string, tipus: "PERSONA" | "EMPRESA" = "PERSONA"): string {
  return [...tokensNom(nom, tipus)].sort().join(" ");
}

/** Forma canònica d'un nom de pila (Elisabeth → elisabet); la resta de paraules, igual */
export function tokenCanonic(t: string): string {
  return VARIANT_CANONICA.get(t) ?? t;
}

/** Clau amb les variants de nom de pila unificades */
export function clauVariants(nom: string): string {
  return tokensNom(nom).map(tokenCanonic).sort().join(" ");
}

/** Similitud de Jaro-Winkler (0..1) */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const dist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const ma = new Array<boolean>(a.length).fill(false);
  const mb = new Array<boolean>(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - dist);
    const hi = Math.min(i + dist + 1, b.length);
    for (let j = lo; j < hi; j++) {
      if (mb[j] || a[i] !== b[j]) continue;
      ma[i] = mb[j] = true;
      m++;
      break;
    }
  }
  if (!m) return 0;
  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!ma[i]) continue;
    while (!mb[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let prefix = 0;
  while (prefix < 4 && prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/** Similitud entre dues paraules d'un nom, tenint en compte variants i inicials */
export function similitudToken(a: string, b: string): number {
  if (a === b) return 1;
  if (tokenCanonic(a) === tokenCanonic(b)) return 0.97;
  if ((a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b))) return 0.85;
  return jaroWinkler(a, b);
}

export interface ComparacioNoms {
  /** 0..1 */
  puntuacio: number;
  /** EXACTE (mateixes paraules, ordre diferent), VARIANT (variants de nom de pila), DIFUS */
  metode: "EXACTE" | "VARIANT" | "DIFUS";
  /** Nombre de paraules que coincideixen exactament */
  exactes: number;
  /** Paraules de la forma més curta */
  paraules: number;
}

/**
 * Compara dos noms de persona amb independència de l'ordre de les paraules.
 * Aparella cada paraula amb la més semblant de l'altre nom (greedy). Retorna
 * null si el nombre de paraules difereix en més d'una (p.ex. un sol cognom).
 */
export function comparaNoms(a: string, b: string): ComparacioNoms | null {
  const ta = tokensNom(a);
  const tb = tokensNom(b);
  if (!ta.length || !tb.length) return null;
  if (ta.slice().sort().join(" ") === tb.slice().sort().join(" ")) return { puntuacio: 1, metode: "EXACTE", exactes: ta.length, paraules: ta.length };
  if (Math.abs(ta.length - tb.length) > 1) return null;
  const [curt, llarg] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const parells: { i: number; j: number; s: number }[] = [];
  curt.forEach((x, i) => llarg.forEach((y, j) => parells.push({ i, j, s: similitudToken(x, y) })));
  parells.sort((p, q) => q.s - p.s);
  const usatI = new Set<number>();
  const usatJ = new Set<number>();
  let suma = 0;
  let exactes = 0;
  let variants = 0;
  for (const p of parells) {
    if (usatI.has(p.i) || usatJ.has(p.j)) continue;
    usatI.add(p.i);
    usatJ.add(p.j);
    suma += p.s;
    if (p.s === 1) exactes++;
    else if (p.s >= 0.97) variants++;
  }
  // Una paraula de més (p.ex. un segon nom) penalitza una mica
  const penal = llarg.length > curt.length ? 0.04 : 0;
  const puntuacio = Math.max(0, suma / curt.length - penal);
  const metode = exactes + variants === curt.length && !penal ? "VARIANT" : "DIFUS";
  return { puntuacio, metode, exactes, paraules: curt.length };
}

/** Nom d'empresa normalitzat sense forma jurídica (per comparar empreses) */
export function clauEmpresa(nom: string): string {
  return tokensNom(nom, "EMPRESA").join(" ");
}

/** Normalitza un CIF/NIF: majúscules sense guions ni espais; null si no té format vàlid */
export function normalitzaCif(cif: string | null | undefined): string | null {
  if (!cif) return null;
  const c = cif.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]\d{7}[A-Z0-9]$|^\d{8}[A-Z]$/.test(c) ? c : null;
}
