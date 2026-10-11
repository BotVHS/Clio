/**
 * Altaveu v3 — BIBLIOTECA PRÒPIA de transicions i efectes (contracte; la
 * selecció i la importació és del paquet P6). NOMÉS DADES, importable al client
 * i al servidor.
 *
 * Una entrada de biblioteca és un shader GLSL amb paràmetres (uniforms),
 * metadades de llicència i autoria i un avís de fotosensibilitat. Es fa
 * servir a l'edició amb la referència `bib:<id>` (EfecteAplicat.efecte,
 * Transicio.tipus). La previsualització la compila directament (WebGL2); el
 * render (servidor sense GPU) tria un camí de `render` (vegeu
 * lib/altaveu/render/registre/tipus.ts: ImplTransicioRender / ImplEfecteVideoRender):
 *   - "xfade-custom": l'entrada porta `xfadeExpr` (port a expressió d'xfade);
 *   - "ffmpeg": hi ha una implementació ffmpeg registrada amb el mateix id;
 *   - "gl" (= "pixel"): el MATEIX GLSL executat per CPU amb el renderitzador
 *     auxiliar `altaveu-gl` (Mesa llvmpipe, EGL surfaceless; decisió de P6 a
 *     partir de docs/altaveu/biblioteca-efectes.md §3-§4). Implementació:
 *     lib/altaveu/render/gl.ts i lib/altaveu/render/pixel.ts. Si el binari no hi
 *     és o falla, el render fa un fos (transicions) o omet l'efecte i ho registra.
 *
 * Afegir-ne una = crear lib/altaveu/biblioteca/<id>.ts i llistar-la a
 * lib/altaveu/biblioteca/index.ts (les de gl-transitions les genera
 * scripts/altaveu/importa-gl-transitions.mjs).
 */

import type { ParamDef } from "../cataleg";
import { ENTRADES_BIBLIOTECA } from "../biblioteca";

/** Categories tancades de la galeria */
export const CATEGORIES_BIBLIOTECA = {
  fos: "Fosos",
  lliscament: "Lliscaments",
  forma: "Formes",
  distorsio: "Distorsió",
  "3d": "3D i paper",
  llum: "Llum",
  retro: "Retro i glitch",
  color: "Color",
  estil: "Estilitzats",
  desenfocament: "Desenfocament",
} as const;
export type CategoriaBiblioteca = keyof typeof CATEGORIES_BIBLIOTECA;

export interface EntradaBiblioteca {
  /** id sense prefix (la referència a l'edició és `bib:${id}`) */
  id: string;
  origen: "biblioteca";
  tipus: "transicio" | "efecte";
  /** català */
  nom: string;
  /** català, una frase (també per al lector de pantalla) */
  descripcio?: string;
  categoria?: CategoriaBiblioteca | string;
  /** sinònims de cerca en català ("remolí", "espiral", "gir") */
  etiquetes?: string[];
  /**
   * Font GLSL ORIGINAL sense canvis (traçabilitat i llicència). Convencions:
   *   - "gl-transitions": `vec4 transition(vec2 uv)` amb getFromColor, getToColor, progress (0→1), ratio;
   *   - "altaveu-transicio": `vec4 transicio(vec2 uv)` amb A, B, P (1→0, com xfade), u_res, pImg;
   *   - "altaveu-efecte": `vec4 efecte(vec2 uv)` amb mostra, desp, premul… (motor/shaders/comuns.ts).
   * El preprocés comú (uniforms int/bool/vectors) és a lib/altaveu/biblioteca/glsl.ts.
   */
  glsl: string;
  convencio: "gl-transitions" | "altaveu-transicio" | "altaveu-efecte";
  /** Paràmetres editables → uniforms del mateix nom. Valor per defecte OBLIGATORI i dins del rang. */
  uniforms: ParamDef[];
  /** Uniforms no editables (vectors) → constants GLSL literals (`vec2(-1.0, 1.0)`) */
  constants?: Record<string, string>;
  /** Transicions */
  duradaDefecte?: number;
  duradaMin?: number;
  duradaMax?: number;
  audio?: "acrossfade" | "tall";
  /**
   * Camins de render disponibles al servidor, per ordre de preferència.
   * «gl» = el mateix GLSL executat per CPU (altaveu-gl); «pixel» és un sinònim antic.
   */
  render: Array<"xfade-custom" | "ffmpeg" | "gl" | "pixel">;
  /** Expressió d'xfade custom amb el progrés de l'escena P (0→1), com TransicioDef.expr */
  xfadeExpr?: string;
  /** Transició nativa d'xfade equivalent (més barata), si n'hi ha */
  equivalentXfade?: string;
  /** Efectes amb `render: ["ffmpeg"]`: cadena de filtres d'ffmpeg (`[ent]…[sort]` la posa el registre) */
  ffmpeg?: string;
  llicencia: { spdx: string; text?: string; url?: string };
  autoria: { autor: string; url?: string; font?: string; modificacions?: string; copyright?: string };
  /** Avís de fotosensibilitat (flaixos, patrons de contrast alt que parpellegen) */
  fotosensibilitat: { risc: "cap" | "baix" | "alt"; motiu?: string; analisi?: { flaixosPerSegon: number; areaMax: number; versio: string } };
  /** Previsualització vs render: «soroll» si el shader fa servir hash sin() (diferències de coma flotant) */
  fidelitat?: "exacta" | "soroll";
  /** Cost relatiu al render (com EfecteDef.cost): <30 ms/fotograma a 1080p = 1, <80 = 2, <200 = 3, ≥200 = 5 */
  cost?: 1 | 2 | 3 | 5;
  /** Previsualitzacions generades (opcional: la galeria les fa en directe amb el motor) */
  previsualitzacio?: { webp: string; poster: string; mp4?: string };
  fase: "mvp" | "2" | "3";
}

const REGISTRE = new Map<string, EntradaBiblioteca>();
for (const e of ENTRADES_BIBLIOTECA) REGISTRE.set(e.id, e);

export const PREFIX_BIBLIOTECA = "bib:";

/** Registra una entrada en temps d'execució (p. ex. càrrega dinàmica des de l'API del catàleg). */
export function registraBiblioteca(e: EntradaBiblioteca): void {
  REGISTRE.set(e.id, e);
}

export function esRefBiblioteca(ref: unknown): ref is `bib:${string}` {
  return typeof ref === "string" && ref.startsWith(PREFIX_BIBLIOTECA) && ref.length > PREFIX_BIBLIOTECA.length;
}

/** Entrada de la biblioteca d'una referència `bib:<id>` (o null). */
export function entradaBiblioteca(ref: string): EntradaBiblioteca | null {
  if (!esRefBiblioteca(ref)) return null;
  return REGISTRE.get(ref.slice(PREFIX_BIBLIOTECA.length)) ?? null;
}

export function llistaBiblioteca(tipus?: EntradaBiblioteca["tipus"]): EntradaBiblioteca[] {
  return Array.from(REGISTRE.values()).filter((e) => !tipus || e.tipus === tipus);
}

/** L'entrada es renderitza amb el renderitzador GL per CPU (altaveu-gl) */
export function esRenderGl(e: EntradaBiblioteca): boolean {
  return (e.render.includes("gl") || e.render.includes("pixel")) && !(e.render[0] === "xfade-custom" && e.xfadeExpr) && !(e.render[0] === "ffmpeg" && e.ffmpeg);
}
