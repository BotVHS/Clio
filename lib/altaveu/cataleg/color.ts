/**
 * Altaveu v3 — catàleg d'efectes d'IMATGE I COLOR (B1-B12). NOMÉS DADES.
 * Propietari: paquet P2 (docs/altaveu/v3-contracte.md). cataleg.ts el fusiona
 * a EFECTES / EFECTE_IDS.
 *
 * `fase: "3"` = definit al contracte v3 però encara sense implementació: les
 * galeries no el mostren. Quan P2 n'implementi l'ffmpeg
 * (lib/altaveu/render/registre/efectes/<id>.ts) i el GLSL
 * (components/altaveu/motor/registre/efectes/<id>.ts) el passa a "mvp".
 *
 * Paràmetres de tipus «corba»: cadena JSON `[[x,y],…]` (0..1) per canal.
 * Paràmetres de tipus «actiu»: id d'un VideoActiu (LUT pujada, B4).
 */

import type { EfecteDef } from "../cataleg";

export const EFECTE_IDS_COLOR = [
  "corbes-rgb",
  "rodes-color",
  "temperatura-tint",
  "hsl",
  "iguala-color",
  "lut-propia",
  "estabilitza-deshake",
  "fusio-croma",
  "perspectiva",
  "gra",
  "redueix-soroll-imatge",
  "nitidesa-avancada",
] as const;
export type EfecteIdColor = (typeof EFECTE_IDS_COLOR)[number];

const VISUAL: EfecteDef["aplicaA"] = ["video", "imatge", "fotograma"];
const n = (id: string, nom: string, min: number, max: number, defecte: number, extra: Partial<EfecteDef["params"][number]> = {}) => ({ id, nom, tipus: "numero" as const, min, max, pas: (max - min) / 200, defecte, ...extra });
const CORBA_ID = "[[0,0],[1,1]]";

/** Colors de l'HSL per rangs (B1): to central en graus */
export const RANGS_HSL = [
  { id: "vermell", nom: "Vermells", to: 0 },
  { id: "taronja", nom: "Taronges", to: 30 },
  { id: "groc", nom: "Grocs", to: 60 },
  { id: "verd", nom: "Verds", to: 120 },
  { id: "cian", nom: "Cians", to: 180 },
  { id: "blau", nom: "Blaus", to: 240 },
  { id: "lila", nom: "Liles", to: 280 },
  { id: "magenta", nom: "Magentes", to: 320 },
] as const;

export const EFECTES_COLOR: Record<EfecteIdColor, EfecteDef<EfecteIdColor>> = {
  "corbes-rgb": {
    id: "corbes-rgb",
    nom: "Corbes",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      { id: "master", nom: "Lluminositat", tipus: "corba", defecte: CORBA_ID },
      { id: "r", nom: "Vermell", tipus: "corba", defecte: CORBA_ID },
      { id: "g", nom: "Verd", tipus: "corba", defecte: CORBA_ID },
      { id: "b", nom: "Blau", tipus: "corba", defecte: CORBA_ID },
    ],
    cost: 1,
    fase: "3",
  },
  "rodes-color": {
    id: "rodes-color",
    nom: "Rodes de color",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      ...(["lift", "gamma", "gain"] as const).flatMap((r) => [
        n(`${r}R`, `${r} R`, -1, 1, 0, { animable: true }),
        n(`${r}G`, `${r} G`, -1, 1, 0, { animable: true }),
        n(`${r}B`, `${r} B`, -1, 1, 0, { animable: true }),
        n(`${r}Y`, `${r} lluminositat`, -1, 1, 0, { animable: true }),
      ]),
    ],
    cost: 1,
    fase: "3",
  },
  "temperatura-tint": {
    id: "temperatura-tint",
    nom: "Temperatura i tint",
    categoria: "color",
    aplicaA: VISUAL,
    params: [n("temperatura", "Temperatura", -100, 100, 0, { animable: true }), n("tint", "Tint", -100, 100, 0, { animable: true })],
    cost: 1,
    fase: "3",
  },
  hsl: {
    id: "hsl",
    nom: "HSL per colors",
    categoria: "color",
    aplicaA: VISUAL,
    params: RANGS_HSL.flatMap((r) => [
      n(`${r.id}To`, `${r.nom}: to`, -60, 60, 0, { unitat: "°" }),
      n(`${r.id}Sat`, `${r.nom}: saturació`, -1, 1, 0),
      n(`${r.id}Llum`, `${r.nom}: lluminositat`, -1, 1, 0),
    ]),
    cost: 2,
    fase: "3",
  },
  "iguala-color": {
    id: "iguala-color",
    nom: "Iguala el color",
    categoria: "color",
    aplicaA: VISUAL,
    // B3: el calcula l'eina «iguala amb…» (guany i desplaçament per canal)
    params: [
      n("guanyR", "Guany R", 0, 3, 1),
      n("guanyG", "Guany G", 0, 3, 1),
      n("guanyB", "Guany B", 0, 3, 1),
      n("despR", "Desplaçament R", -0.5, 0.5, 0),
      n("despG", "Desplaçament G", -0.5, 0.5, 0),
      n("despB", "Desplaçament B", -0.5, 0.5, 0),
    ],
    cost: 1,
    fase: "3",
  },
  "lut-propia": {
    id: "lut-propia",
    nom: "LUT pròpia",
    categoria: "color",
    aplicaA: VISUAL,
    params: [{ id: "actiu", nom: "LUT (.cube)", tipus: "actiu", defecte: "" }, n("intensitat", "Intensitat", 0, 1, 1, { animable: true })],
    cost: 2,
    fase: "3",
  },
  "estabilitza-deshake": {
    id: "estabilitza-deshake",
    nom: "Estabilització ràpida",
    categoria: "geometria",
    aplicaA: ["video"],
    params: [n("rx", "Marge horitzontal", 0, 64, 16, { pas: 1, unitat: "px" }), n("ry", "Marge vertical", 0, 64, 16, { pas: 1, unitat: "px" })],
    cost: 5,
    nomesRender: true,
    fase: "3",
  },
  "fusio-croma": {
    id: "fusio-croma",
    nom: "Croma avançat",
    categoria: "estil",
    aplicaA: ["video", "imatge"],
    params: [
      { id: "color", nom: "Color", tipus: "color", defecte: "#00FF00" },
      n("similitud", "Similitud", 0.01, 1, 0.12),
      n("suavitat", "Suavitat", 0, 1, 0.08),
      n("despill", "Treu el reflex", 0, 1, 0.5),
    ],
    cost: 3,
    fase: "3",
  },
  perspectiva: {
    id: "perspectiva",
    nom: "Perspectiva",
    categoria: "geometria",
    aplicaA: VISUAL,
    // B11: les 4 cantonades de la font (normalitzades) que van a les cantonades del quadre
    params: [
      n("x0", "Dalt esq. X", -0.5, 1.5, 0),
      n("y0", "Dalt esq. Y", -0.5, 1.5, 0),
      n("x1", "Dalt dreta X", -0.5, 1.5, 1),
      n("y1", "Dalt dreta Y", -0.5, 1.5, 0),
      n("x2", "Baix esq. X", -0.5, 1.5, 0),
      n("y2", "Baix esq. Y", -0.5, 1.5, 1),
      n("x3", "Baix dreta X", -0.5, 1.5, 1),
      n("y3", "Baix dreta Y", -0.5, 1.5, 1),
    ],
    cost: 2,
    fase: "3",
  },
  gra: {
    id: "gra",
    nom: "Gra",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [n("quantitat", "Quantitat", 0, 1, 0.25), n("mida", "Mida", 1, 4, 1.5), { id: "color", nom: "En color", tipus: "booleà", defecte: false }],
    cost: 2,
    fase: "3",
  },
  "redueix-soroll-imatge": {
    id: "redueix-soroll-imatge",
    nom: "Reducció de soroll (imatge)",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [n("espacial", "Espacial", 0, 10, 4), n("temporal", "Temporal", 0, 10, 3)],
    cost: 3,
    fase: "3",
  },
  "nitidesa-avancada": {
    id: "nitidesa-avancada",
    nom: "Nitidesa (radi)",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [n("quantitat", "Quantitat", 0, 3, 0.8), n("radi", "Radi", 3, 13, 5, { pas: 2, unitat: "px" }), n("llindar", "Llindar", 0, 1, 0)],
    cost: 2,
    fase: "3",
  },
};

/** B10: predefinits de color de sistema (llista d'efectes aplicats) */
export const PREDEFINITS_COLOR: Array<{ id: string; nom: string; efectes: Array<{ efecte: string; params: Record<string, number | string | boolean> }> }> = [
  { id: "natural", nom: "Natural", efectes: [{ efecte: "ajustos", params: { contrast: 1.05, saturacio: 1.08 } }] },
  { id: "calid-suau", nom: "Càlid suau", efectes: [{ efecte: "temperatura-tint", params: { temperatura: 20, tint: 0 } }, { efecte: "ajustos", params: { contrast: 1.04 } }] },
  { id: "fred-net", nom: "Fred i net", efectes: [{ efecte: "temperatura-tint", params: { temperatura: -20, tint: 0 } }, { efecte: "nitidesa-avancada", params: { quantitat: 0.5 } }] },
  { id: "documental", nom: "Documental", efectes: [{ efecte: "ajustos", params: { contrast: 1.12, saturacio: 0.85 } }, { efecte: "gra", params: { quantitat: 0.15 } }] },
];
