/**
 * Altaveu Imatge — contracte de la Fase 0.1 (docs/imatge/contracte.md):
 * model i validació, migracions de versió, tessel·les i hash, operacions i
 * historial (aplicar/desfer), sessió d'edició, fitxer .clio-img, registres
 * (amb paritat CPU de les mostres) i regles d'accés pures.
 */

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import {
  BitmapEditable,
  DOCUMENT_VERSIO,
  ErrorOperacio,
  MIDA_TESSELLA,
  MagatzemMemoria,
  MODES_FUSIO,
  aplica,
  bitmapBuit,
  capaPixelsNova,
  capesEnOrdre,
  codificaTessella,
  compacta,
  descodificaTessella,
  desfes,
  desfesPas,
  documentNou,
  grupNou,
  hashTessella,
  historialBuit,
  inverteix,
  limitsBitmap,
  mascaraNova,
  migraDocument,
  opCreaCapa,
  opEliminaCapa,
  opPropsCapa,
  opPropsDocument,
  parseDocument,
  propsComunes,
  provaDocument,
  recursosDocument,
  refesPas,
  registra,
  sha256Hex,
  tessellaBuida,
  tessellesDeRect,
  tessellesDocument,
  validaEstructura,
  type Capa,
  type DocumentImatge,
  type Operacio,
} from "@/lib/imatge/model";
import { escriuClioImg, llegeixClioImg } from "@/lib/imatge/model/fitxer";
import { SessioEdicio } from "@/lib/imatge/sessio";
import { opsMou } from "@/lib/imatge/eines/mou";
import { marcaImatgeDe } from "@/lib/imatge/marca";
import {
  AJUSTOS_REG,
  ESTILS_REG,
  FILTRES_REG,
  MODES_FUSIO_REG,
  PAQUETS_IMATGE,
  detectaFormat,
  filtre,
  format,
  formatPer,
  modeFusio,
  plantilla,
} from "@/lib/imatge/registre";
import { esquemaParams, paramsPerDefecte, resolParams, uniformsParams } from "@/lib/imatge/registre/params";
import { validaDocumentRegistres } from "@/lib/imatge/registre/valida";
import type { ImatgeF32, MostraParitat, ParamDef } from "@/lib/imatge/registre/tipus";
import { comprovaRecursos } from "@/lib/imatge/acces";
import { construeixContext, filtreProjectesVisibles } from "@/lib/altaveu/acces";
import { filtreProjectesImatgeVisibles } from "@/lib/imatge/acces";
import { crearProjecteImatgeSchema, desaProjecteImatgeSchema } from "@/lib/imatge/api";
import { EINES, ORDRES, PANELLS, taulaDreceres } from "@/components/imatge/registre";
import { fullMunicipiPermisos } from "@/lib/municipi-permissions";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function tessellaColor(m: MagatzemMemoria, r: number, g: number, b: number, a = 255): string {
  const t = tessellaBuida("rgba8");
  for (let i = 0; i < t.dades.length; i += 4) t.dades.set([r, g, b, a], i);
  return m.posa(t);
}

/** Document amb tots els tipus de capa, màscares, canals, camins, guies, selecció i un objecte incrustat */
function docComplet(m: MagatzemMemoria): DocumentImatge {
  const d = documentNou({ amplada: 600, alcada: 400 });
  const vermell = tessellaColor(m, 255, 0, 0);
  const px: Capa = { ...capaPixelsNova(d, "Píxels", "px"), bitmap: { format: "rgba8", x: 0, y: 0, buit: 0, tesselles: { "0,0": vermell, "1,0": vermell } } };
  const mascara = mascaraNova(d);
  const pxAmbMascara: Capa = { ...px, mascara: { bitmap: mascara, activa: true, enllacada: true, densitat: 1, desenfoc: 0 } };
  const intern = documentNou({ amplada: 100, alcada: 100, fons: null });
  intern.capes.ip = capaPixelsNova(intern, "Interna", "ip");
  intern.arrel = ["ip"];
  const capes: Capa[] = [
    pxAmbMascara,
    { ...propsComunes("Text", "tx"), tipus: "text", transformacio: [1, 0, 0, 1, 10, 10], text: { mode: "punt", orientacio: "horitzontal", antialias: "suau", paragrafs: [{ trams: [{ text: "Hola", estil: { font: { familia: "Inter", pes: 700, cursiva: false }, mida: 40, interlineat: null, espaiat: 0, kerning: "metric", escalaH: 1, escalaV: 1, liniaBase: 0, color: { r: 0, g: 0, b: 0, a: 1 }, majuscules: "cap", posicio: "normal", subratllat: false, ratllat: false, idioma: "ca" } }], estil: { alineacio: "esquerra", sagnatEsquerra: 0, sagnatDreta: 0, sagnatPrimera: 0, espaiAbans: 0, espaiDespres: 0, guionatge: false, composicio: "paragraf" } }] } },
    { ...propsComunes("Forma", "fo"), tipus: "forma", transformacio: [1, 0, 0, 1, 0, 0], cami: { regla: "nonzero", subcamins: [{ tancat: true, operacio: "unio", punts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }] }, farcimentForma: { tipus: "color", color: { r: 0, g: 0, b: 1, a: 1 } }, trac: null },
    { ...propsComunes("Objecte", "ob"), tipus: "objecte", font: { tipus: "incrustat", objecteId: "o1" }, contingut: { w: 100, h: 100 }, transformacio: [1, 0, 0, 1, 50, 50], filtres: [{ id: "f1", filtre: "desenfoca-caixa", tipus: "filtre", params: { radi: 2 }, visible: true, opacitat: 1, fusio: "normal" }], mascaraFiltres: null, cache: null },
    { ...propsComunes("Ajust", "aj"), tipus: "ajust", ajust: "inverteix", params: {} },
    { ...propsComunes("Farciment", "fa"), tipus: "farciment", pintura: { tipus: "degradat", degradat: { tipus: "lineal", aturades: [{ pos: 0, color: { r: 0, g: 0, b: 0, a: 1 }, mig: 0.5 }, { pos: 1, color: { r: 1, g: 1, b: 1, a: 1 }, mig: 0.5 }], angle: 90, escala: 1, desplacament: { x: 0, y: 0 }, invers: false, tramat: true, alineaCapa: true, interpolacio: "perceptual" } } },
    { ...propsComunes("Logo", "rc"), tipus: "recurs", recursId: "recurs1", fitxerRevisio: 0, contingut: { w: 200, h: 100 }, transformacio: [1, 0, 0, 1, 0, 0], estils: { visibles: true, escala: 1, efectes: [{ id: "e1", tipus: "superposicio-color", visible: true, fusio: "multiplica", opacitat: 1, params: { color: { r: 1, g: 0, b: 0, a: 1 } } }] } },
  ];
  const grup = { ...grupNou("Grup", ["tx", "fo"], "gr") };
  const art: Capa = { ...propsComunes("Artboard", "ab"), tipus: "artboard", fills: ["ob", "aj"], obert: true, rect: { x: 0, y: 0, w: 300, h: 300 }, fons: null };
  for (const c of [...capes, grup, art]) d.capes[c.id] = c;
  d.arrel = ["px", "gr", "ab", "fa", "rc"];
  d.objectes = { o1: intern };
  d.canals = [{ id: "k1", nom: "Alfa 1", bitmap: bitmapBuit("a8"), color: { r: 1, g: 0, b: 0, a: 1 }, opacitat: 0.5, indicaSeleccio: true }];
  d.camins = [{ id: "c1", nom: "Camí 1", tipus: "desat", cami: { regla: "nonzero", subcamins: [] } }];
  d.guies = [{ id: "g1", orientacio: "v", posicio: 300, artboardId: null, bloquejada: false }];
  d.seleccio = { mascara: bitmapBuit("a8"), limits: { x: 0, y: 0, w: 10, h: 10 }, cami: null, vora: 0 };
  return parseDocument(d);
}

function propers(a: ImatgeF32, b: ImatgeF32, tol: number): boolean {
  if (a.amplada !== b.amplada || a.alcada !== b.alcada) return false;
  for (let i = 0; i < a.dades.length; i++) if (Math.abs(a.dades[i] - b.dades[i]) > tol) return false;
  return true;
}

// ─── Model ────────────────────────────────────────────────────────────────────

describe("model de document", () => {
  it("un document nou és vàlid i té la versió vigent", () => {
    const d = parseDocument(documentNou({ amplada: 1080, alcada: 1350 }));
    expect(d.versio).toBe(DOCUMENT_VERSIO);
    expect(d.espaiColor).toBe("srgb");
    expect(d.profunditat).toBe(8);
  });

  it("accepta tots els tipus de capa i n'omple els valors per defecte", () => {
    const d = docComplet(new MagatzemMemoria());
    expect(Object.keys(d.capes).sort()).toEqual(["ab", "aj", "fa", "fo", "gr", "ob", "px", "rc", "tx"]);
    expect(capesEnOrdre(d).map((c) => c.id)).toEqual(["px", "gr", "tx", "fo", "ab", "ob", "aj", "fa", "rc"]);
    expect(recursosDocument(d)).toEqual(["recurs1"]);
    expect(validaDocumentRegistres(d)).toEqual({ errors: [], avisos: [] });
  });

  it("rebutja estructures incoherents", () => {
    const d = documentNou({ amplada: 100, alcada: 100 });
    d.capes.a = capaPixelsNova(d, "A", "a");
    expect(validaEstructura(d)).toContain("capa a òrfena (no és a l'arrel ni a cap grup)");
    d.arrel = ["a", "a"];
    expect(validaEstructura(d).join()).toMatch(/més d'una vegada/);
    d.arrel = ["a"];
    d.capes.a = { ...d.capes.a, bitmap: bitmapBuit("rgba16") } as Capa;
    expect(validaEstructura(d).join()).toMatch(/format rgba16/);
    const g = grupNou("G", ["art"], "g");
    const art: Capa = { ...propsComunes("Art", "art"), tipus: "artboard", fills: [], obert: true, rect: { x: 0, y: 0, w: 10, h: 10 }, fons: null };
    const d2 = documentNou({ amplada: 100, alcada: 100 });
    d2.capes = { g, art };
    d2.arrel = ["g"];
    expect(validaEstructura(d2).join()).toMatch(/només pot ser a l'arrel/);
    expect(provaDocument({ ...documentNou({ amplada: 0, alcada: 10 }) }).ok).toBe(false);
  });

  it("valida contra els registres: ids i paràmetres desconeguts, extensions no registrades", () => {
    const d = docComplet(new MagatzemMemoria());
    const mal = { ...d, capes: { ...d.capes, aj: { ...d.capes.aj, ajust: "no-existeix" } as Capa, px: { ...d.capes.px, ext: { "f9.t01.x": 1 } } as Capa } };
    expect(validaDocumentRegistres(mal).errors.length).toBe(2); // l'ext f9 també la rebutja el zod del model
    expect(provaDocument(mal).ok).toBe(false);
    const mal2 = { ...d, capes: { ...d.capes, aj: { ...d.capes.aj, ajust: "no-existeix" } as Capa, px: { ...d.capes.px, ext: { "f1.t03.desconeguda": 1 } } as Capa } };
    expect(validaDocumentRegistres(mal2).errors.sort()).toEqual(["capa aj: ajust desconegut no-existeix", "capa px: extensió no registrada f1.t03.desconeguda"]);
    const avis = { ...d, capes: { ...d.capes, fo: { ...d.capes.fo, fusio: "llum-suau" } as Capa } };
    expect(validaDocumentRegistres(avis).avisos[0]).toMatch(/llum-suau/);
  });
});

describe("migracions de versió", () => {
  it("v0 (llista plana amb pare) → v1 normalitzat", () => {
    const base = documentNou({ amplada: 200, alcada: 100 });
    const { versio: _v, arrel: _a, capes: _c, objectes: _o, ...resta } = base;
    const v0 = {
      ...resta,
      capes: [
        { ...grupNou("G", [], "g"), fills: undefined },
        { ...capaPixelsNova(base, "Dins", "p1"), pare: "g" },
        { ...capaPixelsNova(base, "Fora", "p2") },
      ],
    };
    const d = parseDocument(v0);
    expect(d.versio).toBe(1);
    expect(d.arrel).toEqual(["g", "p2"]);
    expect((d.capes.g as Extract<Capa, { tipus: "grup" }>).fills).toEqual(["p1"]);
    expect(migraDocument(d)).toEqual(d);
  });

  it("rebutja versions futures (un client antic no desa el que no entén)", () => {
    const r = provaDocument({ ...documentNou({ amplada: 10, alcada: 10 }), versio: DOCUMENT_VERSIO + 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.codi).toBe("VERSIO_FUTURA");
  });
});

// ─── Tessel·les ───────────────────────────────────────────────────────────────

describe("tessel·les i hash", () => {
  it("SHA-256 pur = node:crypto", () => {
    expect(sha256Hex(new Uint8Array())).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    for (const n of [1, 55, 56, 63, 64, 65, 119, 128, 1000, 70_000]) {
      const b = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255);
      expect(sha256Hex(b)).toBe(createHash("sha256").update(b).digest("hex"));
    }
  });

  it("binari canònic: anada i tornada en 8 i 16 bits, i hash = sha256 del binari", () => {
    for (const f of ["rgba8", "rgba16", "a8", "a16"] as const) {
      const t = tessellaBuida(f);
      for (let i = 0; i < t.dades.length; i += 7) t.dades[i] = f.endsWith("16") ? (i * 13) & 0xffff : i & 255;
      const bin = codificaTessella(t);
      expect(bin.length).toBe(16 + MIDA_TESSELLA * MIDA_TESSELLA * (f.startsWith("rgba") ? 4 : 1) * (f.endsWith("16") ? 2 : 1));
      const t2 = descodificaTessella(bin);
      expect(t2.format).toBe(f);
      expect(Array.from(t2.dades.subarray(0, 50))).toEqual(Array.from(t.dades.subarray(0, 50)));
      expect(hashTessella(t)).toBe(createHash("sha256").update(bin).digest("hex"));
    }
    expect(() => descodificaTessella(new Uint8Array(20))).toThrow();
  });

  it("deduplicació pel contingut", () => {
    const m = new MagatzemMemoria();
    const a = tessellaColor(m, 10, 20, 30);
    const b = tessellaColor(m, 10, 20, 30);
    expect(a).toBe(b);
    expect(m.mida).toBe(1);
  });

  it("BitmapEditable: còpia en escriptura i diferència per tessel·la", () => {
    const m = new MagatzemMemoria();
    const vermell = tessellaColor(m, 255, 0, 0);
    const b = { format: "rgba8" as const, x: -10, y: 0, buit: 0 as const, tesselles: { "0,0": vermell } };
    const ed = new BitmapEditable(b, m);
    expect(ed.pixel(-10, 0)).toEqual([255, 0, 0, 255]);
    expect(ed.pixel(500, 0)).toEqual([0, 0, 0, 0]);
    ed.posaPixel(-10, 0, [0, 255, 0, 255]); // tessel·la 0,0
    ed.posaPixel(-10 + MIDA_TESSELLA, 0, [1, 2, 3, 4]); // tessel·la nova 1,0
    expect(b.tesselles["0,0"]).toBe(vermell); // l'original no canvia
    const canvis = ed.canvis();
    expect(canvis.map((c) => [c.clau, c.abans])).toEqual([["0,0", vermell], ["1,0", null]]);
    expect(canvis.every((c) => c.despres && m.te(c.despres))).toBe(true);
    // Esborrar-ho tot torna la tessel·la buida (null)
    const ed2 = new BitmapEditable(b, m);
    ed2.omple({ x: -10, y: 0, w: MIDA_TESSELLA, h: MIDA_TESSELLA }, [0, 0, 0, 0]);
    expect(ed2.canvis()).toEqual([{ clau: "0,0", abans: vermell, despres: null }]);
    expect(limitsBitmap(b)).toEqual({ x: -10, y: 0, w: MIDA_TESSELLA, h: MIDA_TESSELLA });
    expect(tessellesDeRect({ x: 0, y: 0 }, { x: 250, y: 0, w: 10, h: 300 })).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]]);
  });
});

// ─── Operacions i historial ───────────────────────────────────────────────────

describe("operacions: aplicar i desfer", () => {
  const m = new MagatzemMemoria();
  const d = docComplet(m);
  const verd = tessellaColor(m, 0, 255, 0);
  const vermell = (d.capes.px as Extract<Capa, { tipus: "pixels" }>).bitmap.tesselles["0,0"];
  const nova = capaPixelsNova(d, "Nova", "nova");
  const casos: Array<[string, Operacio]> = [
    ["tesselles", { op: "tesselles", desti: { tipus: "capa", capaId: "px" }, canvis: [{ clau: "0,0", abans: vermell, despres: verd }, { clau: "2,0", abans: null, despres: verd }] }],
    ["tesselles + origen", { op: "tesselles", desti: { tipus: "capa", capaId: "px" }, canvis: [], origen: { abans: { x: 0, y: 0 }, despres: { x: 5, y: -3 } } }],
    ["màscara", { op: "tesselles", desti: { tipus: "mascara", capaId: "px" }, canvis: [{ clau: "0,0", abans: null, despres: verd }] }],
    ["selecció", { op: "tesselles", desti: { tipus: "seleccio" }, canvis: [{ clau: "3,3", abans: null, despres: verd }] }],
    ["canal", { op: "tesselles", desti: { tipus: "canal", canalId: "k1" }, canvis: [{ clau: "0,0", abans: null, despres: verd }] }],
    ["capa.crea", opCreaCapa(nova, "gr", 1)],
    ["capa.elimina (grup amb fills)", opEliminaCapa(d, "gr")],
    ["capa.mou", { op: "capa.mou", id: "tx", de: { pare: "gr", index: 0 }, a: { pare: null, index: 0 } }],
    ["capa.props", opPropsCapa(d, "fo", { opacitat: 0.5, fusio: "multiplica", notes: "x" })],
    ["doc.props", opPropsDocument(d, { amplada: 800, guies: [], fons: null })],
    ["objecte.posa", { op: "objecte.posa", id: "o2", abans: null, despres: d.objectes.o1 }],
    ["grup", { op: "grup", ops: [opPropsCapa(d, "px", { visible: false }), { op: "capa.mou", id: "rc", de: { pare: null, index: 4 }, a: { pare: "ab", index: 0 } }] }],
  ];
  for (const [nom, op] of casos) {
    it(`${nom}: desfes(aplica(d)) = d i el resultat és vàlid`, () => {
      const d2 = aplica(d, op);
      expect(d2).not.toBe(d);
      expect(validaEstructura(d2)).toEqual([]);
      expect(desfes(d2, op)).toEqual(d);
      expect(aplica(d2, inverteix(op))).toEqual(d);
      // JSON: les operacions són dades serialitzables
      expect(JSON.parse(JSON.stringify(op))).toEqual(op);
    });
  }

  it("compartició estructural: només es copien les capes tocades", () => {
    const d2 = aplica(d, opPropsCapa(d, "fo", { opacitat: 0.2 }));
    expect(d2.capes.px).toBe(d.capes.px);
    expect(d2.capes.fo).not.toBe(d.capes.fo);
  });

  it("mode estricte: detecta una operació aplicada sobre un estat que no és el seu", () => {
    const op = opPropsCapa(d, "fo", { opacitat: 0.5 });
    const d2 = aplica(d, op);
    expect(() => aplica(d2, op)).toThrow(ErrorOperacio);
    expect(() => aplica(d, { op: "tesselles", desti: { tipus: "capa", capaId: "px" }, canvis: [{ clau: "0,0", abans: null, despres: verd }] })).toThrow(/no és a l'estat esperat/);
    expect(() => aplica(d, { op: "capa.props", id: "fo", abans: {}, despres: { id: "x" } })).toThrow(/no es pot canviar/);
  });

  it("compacta un gest: moltes escriptures a la mateixa tessel·la → un sol canvi", () => {
    const t = [tessellaColor(m, 1, 1, 1), tessellaColor(m, 2, 2, 2), tessellaColor(m, 3, 3, 3)];
    const desti = { tipus: "capa" as const, capaId: "px" };
    const ops: Operacio[] = [
      { op: "tesselles", desti, canvis: [{ clau: "0,0", abans: vermell, despres: t[0] }] },
      { op: "tesselles", desti, canvis: [{ clau: "0,0", abans: t[0], despres: t[1] }, { clau: "5,5", abans: null, despres: t[2] }] },
      { op: "tesselles", desti, canvis: [{ clau: "0,0", abans: t[1], despres: t[2] }, { clau: "5,5", abans: t[2], despres: null }] },
      opPropsCapa(d, "fo", { opacitat: 0.3 }),
      { op: "capa.props", id: "fo", abans: { opacitat: 0.3 }, despres: { opacitat: 0.6 } },
    ];
    const c = compacta(ops);
    expect(c).toEqual([
      { op: "tesselles", desti, canvis: [{ clau: "0,0", abans: vermell, despres: t[2] }] },
      { op: "capa.props", id: "fo", abans: { opacitat: 1 }, despres: { opacitat: 0.6 } },
    ]);
    let seq = d;
    for (const o of ops) seq = aplica(seq, o);
    let comp = d;
    for (const o of c) comp = aplica(comp, o);
    expect(comp).toEqual(seq);
  });
});

describe("historial i sessió d'edició", () => {
  it("registra, desfà, refà i salta; descarta la branca de refer", () => {
    const d0 = documentNou({ amplada: 100, alcada: 100 });
    let h = historialBuit(3);
    let d = d0;
    const passos: Operacio[] = [];
    for (let i = 0; i < 5; i++) {
      const op = opCreaCapa(capaPixelsNova(d, `C${i}`, `c${i}`), null, i);
      passos.push(op);
      d = aplica(d, op);
      h = registra(h, { nom: `Capa ${i}`, ops: [op] });
    }
    expect(h.passos.length).toBe(3);
    expect(h.descartats).toBe(2);
    const u = desfesPas(h, d)!;
    expect(u.document.arrel).toEqual(["c0", "c1", "c2", "c3"]);
    const r = refesPas(u.historial, u.document)!;
    expect(r.document).toEqual(d);
    const u2 = desfesPas(desfesPas(r.historial, r.document)!.historial, desfesPas(r.historial, r.document)!.document)!;
    const h2 = registra(u2.historial, { nom: "Nova", ops: [opPropsDocument(u2.document, { resolucio: 300 })] });
    expect(h2.passos.length).toBe(2);
    expect(h2.cursor).toBe(2);
    expect(registra(h2, { nom: "buit", ops: [] })).toBe(h2);
  });

  it("SessioEdicio: un gest és un pas; cancel·lar el desfà; subscripció", () => {
    const m = new MagatzemMemoria();
    const d = docComplet(m);
    const s = new SessioEdicio(d, m);
    const canvis: string[] = [];
    s.subscriu((c) => canvis.push(c.motiu));
    s.selecciona(["fo", "px"]);
    expect(s.capaActiva).toBe("fo");
    s.iniciaGest("Mou", "mou");
    for (let i = 0; i < 10; i++) for (const op of opsMou(s.document, s.capesSeleccionades, 1, 2)) s.aplicaGest(op);
    s.confirmaGest();
    expect(s.historial.passos.length).toBe(1);
    expect(s.historial.passos[0].ops.length).toBe(3); // fusionat: transformació de la forma, origen de la màscara i dels píxels
    expect((s.document.capes.fo as Extract<Capa, { tipus: "forma" }>).transformacio.slice(4)).toEqual([10, 20]);
    expect((s.document.capes.px as Extract<Capa, { tipus: "pixels" }>).bitmap).toMatchObject({ x: 10, y: 20 });
    expect(s.desfes()).toBe(true);
    expect(s.document.capes).toEqual(d.capes);
    expect(s.refes()).toBe(true);
    s.iniciaGest("Prova");
    s.aplicaGest(opPropsCapa(s.document, "tx", { visible: false }));
    s.cancelaGest();
    expect(s.document.capes.tx.visible).toBe(true);
    expect(s.historial.passos.length).toBe(1);
    expect(canvis).toContain("gest-cancelat");
    // Pintar amb BitmapEditable i un pas de tessel·les
    const ed = s.bitmap({ tipus: "capa", capaId: "px" });
    ed.posaPixel(10, 20, [0, 0, 255, 255]);
    s.executa({ op: "tesselles", desti: { tipus: "capa", capaId: "px" }, canvis: ed.canvis() }, "Llapis", "llapis");
    const vives = s.tessellesVives();
    expect(Array.from(tessellesDocument(s.document)).every((h) => vives.has(h))).toBe(true);
    // la tessel·la vermella original continua viva perquè l'historial la necessita per desfer
    const vermell = (d.capes.px as Extract<Capa, { tipus: "pixels" }>).bitmap.tesselles["0,0"];
    expect(vives.has(vermell)).toBe(true);
    s.desfes();
    expect((s.document.capes.px as Extract<Capa, { tipus: "pixels" }>).bitmap.tesselles["0,0"]).toBe(vermell);
  });

  it("l'eina Mou respecta els bloquejos", () => {
    const d = docComplet(new MagatzemMemoria());
    const bloquejat = aplica(d, opPropsCapa(d, "fo", { bloquejos: { ...d.capes.fo.bloquejos, posicio: true } }));
    expect(opsMou(bloquejat, ["fo"], 5, 5)).toEqual([]);
    expect(opsMou(d, ["ab"], 3, 0).length).toBeGreaterThan(1); // l'artboard i el contingut
  });
});

// ─── Fitxer .clio-img ─────────────────────────────────────────────────────────

describe("format .clio-img", () => {
  it("anada i tornada sense pèrdua i detecció del format", async () => {
    const m = new MagatzemMemoria();
    const d = docComplet(m);
    const bytes = await escriuClioImg(d, m);
    expect(detectaFormat(bytes)?.id).toBe("clio-img");
    const r = await llegeixClioImg(bytes);
    expect(r.document).toEqual(d);
    for (const h of Array.from(tessellesDocument(d))) expect(Array.from(r.magatzem.obte(h)!.dades)).toEqual(Array.from(m.obte(h)!.dades));
    const f = format("clio-img")!;
    const imp = await f.importa!(bytes, { entorn: "servidor" });
    expect(imp.document).toEqual(d);
  });

  it("detecta una tessel·la corrupta o absent", async () => {
    const JSZip = (await import("jszip")).default;
    const m = new MagatzemMemoria();
    const d = docComplet(m);
    const zip = await JSZip.loadAsync(await escriuClioImg(d, m));
    const nom = Object.keys(zip.files).find((n) => n.endsWith(".ctl"))!;
    const bin = await zip.file(nom)!.async("uint8array");
    bin[100] ^= 0xff;
    zip.file(nom, bin);
    await expect(llegeixClioImg(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/corrupta/);
    zip.remove(nom);
    await expect(llegeixClioImg(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/Falta la tessel·la/);
  });
});

// ─── Registres ────────────────────────────────────────────────────────────────

/** Uniforms que fa servir un GLSL i que no són de l'entorn */
function uniformsGlsl(glsl: string): string[] {
  const entorn = new Set(["u_font", "u_original", "u_mida", "u_escala", "u_capa"]);
  return Array.from(new Set((glsl.match(/\bu_[a-zA-Z0-9_]+/g) ?? []).filter((u) => !entorn.has(u))));
}

function comprovaMostres(nom: string, mostres: MostraParitat[] | undefined, exec: (m: MostraParitat) => ImatgeF32) {
  expect(mostres?.length, `${nom}: calen mostres de paritat`).toBeGreaterThan(0);
  for (const m of mostres ?? []) expect(propers(exec(m), m.esperat, m.tolerancia ?? 1 / 255), `${nom} · ${m.nom}`).toBe(true);
}

describe("registres del model", () => {
  it("hi ha els paquets de les 100 tasques (f1..f5 × 20) i un exemple de cada registre", () => {
    expect(PAQUETS_IMATGE.length).toBe(1 + 5 * 20);
    for (let f = 1; f <= 5; f++)
      for (let t = 1; t <= 20; t++) {
        const tt = String(t).padStart(2, "0");
        expect(fs.existsSync(path.join(__dirname, `../lib/imatge/registre/paquets/f${f}/t${tt}.ts`))).toBe(true);
        expect(fs.existsSync(path.join(__dirname, `../components/imatge/registre/paquets/f${f}/t${tt}.tsx`))).toBe(true);
      }
    expect(modeFusio("multiplica").id).toBe("multiplica");
    expect(modeFusio("llum-suau").id).toBe("normal"); // sense implementació: normal
    expect(filtre("desenfoca-caixa")).toBeDefined();
    expect(formatPer(".clio-img")?.id).toBe("clio-img");
    expect(plantilla("cita")).toBeDefined();
    for (const m of MODES_FUSIO_REG) expect(MODES_FUSIO).toContain(m.id);
  });

  it("paràmetres: esquema, valors per defecte i uniforms", () => {
    const defs: ParamDef[] = [
      { id: "radi", nom: "Radi", tipus: "numero", min: 0, max: 10, defecte: 2 },
      { id: "mode", nom: "Mode", tipus: "opcio", opcions: [{ valor: "a", nom: "A" }, { valor: "b", nom: "B" }], defecte: "a" },
      { id: "c", nom: "Color", tipus: "color", defecte: { r: 1, g: 0, b: 0, a: 1 } },
    ];
    expect(paramsPerDefecte(defs)).toEqual({ radi: 2, mode: "a", c: { r: 1, g: 0, b: 0, a: 1 } });
    expect(resolParams(defs, { mode: "b" })).toEqual({ radi: 2, mode: "b", c: { r: 1, g: 0, b: 0, a: 1 } });
    expect(esquemaParams(defs).safeParse({ radi: 11 }).success).toBe(false);
    expect(esquemaParams(defs).safeParse({ altre: 1 }).success).toBe(false);
    expect(uniformsParams(defs, resolParams(defs, { mode: "b" }))).toEqual({ u_radi: 2, u_mode: 1, u_c: [1, 0, 0, 1] });
  });

  it("modes de fusió: CPU = fórmula W3C i GLSL amb `return`", () => {
    const out = [0, 0, 0];
    for (const m of MODES_FUSIO_REG) {
      expect(m.glsl).toMatch(/return/);
      m.cpu([0.5, 0.25, 1], [0.5, 1, 0], out);
      if (m.id === "normal") expect(out).toEqual([0.5, 1, 0]);
      if (m.id === "multiplica") expect(out).toEqual([0.25, 0.25, 0]);
    }
  });

  it("filtres: paritat CPU amb les mostres i uniforms del GLSL declarats", () => {
    for (const f of FILTRES_REG) {
      comprovaMostres(f.id, f.mostres, (m) => f.cpu(m.entrada, resolParams(f.params, m.params), { escala: 1, llavor: 1, origen: { x: 0, y: 0 }, document: { amplada: m.entrada.amplada, alcada: m.entrada.alcada } }));
      const p = paramsPerDefecte(f.params);
      const disponibles = new Set([...Object.keys(uniformsParams(f.params, p)), ...Object.keys(f.uniforms?.(p) ?? {})]);
      for (const g of [f.glsl].flat()) {
        expect(g).toMatch(/return/);
        for (const u of uniformsGlsl(g)) expect(disponibles.has(u), `${f.id}: uniform ${u} sense valor`).toBe(true);
      }
      expect(f.marge(p, 1)).toBeGreaterThanOrEqual(0);
    }
  });

  it("ajustos i estils: paritat CPU amb les mostres", () => {
    for (const a of AJUSTOS_REG)
      comprovaMostres(a.id, a.mostres, (m) => {
        const px = m.entrada.dades.slice();
        a.cpu(px, m.entrada.amplada * m.entrada.alcada, resolParams(a.params, m.params));
        return { ...m.entrada, dades: px };
      });
    for (const e of ESTILS_REG) comprovaMostres(e.id, e.mostres, (m) => e.cpu(m.entrada, resolParams(e.params, m.params), { escala: 1 }));
  });

  it("plantilla «Cita»: document vàlid amb la marca i camps lligats a capes", () => {
    const marca = marcaImatgeDe({ id: "m1", nom: "Marca", dades: { colors: { primari: "#112233", secundari: "#445566", text: "#ffffff", fons: "#fafafa" }, fontTitols: "inter", fontText: "inter", logoRecursId: "logo1" } as never });
    const def = plantilla("cita")!;
    const d = parseDocument(def.crea({ marca, valors: { cita: "Hola", autor: "Nom", carrec: "Regidora" }, mida: "vertical" }));
    expect([d.amplada, d.alcada]).toEqual([1080, 1350]);
    expect(recursosDocument(d)).toEqual(["logo1"]);
    expect(d.capes.fons.bloquejos.marca).toBe(true);
    expect(d.capes.cita.ext?.["f4.t12.camp"]).toBe("cita");
    expect(validaDocumentRegistres(d).errors).toEqual([]);
  });
});

describe("registres de l'editor", () => {
  it("eina, panell i ordres d'exemple; dreceres de Photoshop", () => {
    expect(EINES.find((e) => e.id === "mou")?.tecla).toBe("V");
    expect(PANELLS.some((p) => p.id === "info")).toBe(true);
    const t = taulaDreceres();
    expect(t.get("mod+z")?.id).toBe("edicio.desfes");
    expect(t.get("mod+shift+z")?.id).toBe("edicio.refes");
    expect(t.get("v")?.id).toBe("eina.mou");
    expect(taulaDreceres({ "edicio.desfes": ["mod+alt+z"] }).get("mod+z")).toBeUndefined();
    const ids = ORDRES.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ─── Accés i antifiltració ────────────────────────────────────────────────────

describe("accés i antifiltració", () => {
  const ctx = construeixContext(
    { id: "u1", role: "USER" as never, municipiOnly: false },
    { altaveu: "EDIT" },
    [
      { id: "A", slug: "a", permisos: fullMunicipiPermisos() },
      { id: "B", slug: "b", permisos: fullMunicipiPermisos() },
    ],
  );
  const r = (id: string, espai: string | null, extra: Partial<{ tipus: string; propietariId: string; visibilitat: string }> = {}) => ({
    id,
    tipus: "IMATGE",
    propietariId: "u1",
    espaiMunicipalId: espai,
    visibilitat: "ESPAI",
    origenTipus: "PUJADA",
    ...extra,
  });

  it("el filtre de visibilitat és el del vídeo", () => {
    expect(filtreProjectesImatgeVisibles(ctx)).toEqual(filtreProjectesVisibles(ctx));
  });

  it("no barreja recursos de dos municipis i adopta l'àmbit", () => {
    expect(comprovaRecursos(ctx, null, ["x", "y"], [r("x", "A"), r("y", "B")])).toMatchObject({ ok: false, codi: "AMBIT_INCOMPATIBLE" });
    expect(comprovaRecursos(ctx, "A", ["y"], [r("y", "B")])).toMatchObject({ ok: false, codi: "AMBIT_INCOMPATIBLE" });
    expect(comprovaRecursos(ctx, null, ["x"], [r("x", "A")])).toMatchObject({ ok: true, espaiMunicipalId: "A", adopta: true });
    expect(comprovaRecursos(ctx, "A", ["x"], [r("x", "A")], new Set(), ["B"])).toMatchObject({ ok: false, codi: "AMBIT_INCOMPATIBLE" });
  });

  it("recursos invisibles → no trobat (404, sense revelar-los); vídeo → 422", () => {
    const aliè = r("z", "C");
    expect(comprovaRecursos(ctx, null, ["z"], [aliè])).toMatchObject({ ok: false, status: 404, codi: "RECURS_NO_TROBAT" });
    expect(comprovaRecursos(ctx, null, ["z"], [aliè], new Set(["z"]))).toMatchObject({ ok: true });
    expect(comprovaRecursos(ctx, null, ["v"], [r("v", null, { tipus: "VIDEO" })])).toMatchObject({ ok: false, status: 422, codi: "RECURS_NO_IMATGE" });
  });

  it("DTO: crear i desar", () => {
    expect(crearProjecteImatgeSchema.safeParse({ nou: { amplada: 1080, alcada: 1080, profunditat: 16 } }).success).toBe(true);
    expect(crearProjecteImatgeSchema.safeParse({ nou: { amplada: 0, alcada: 1080 } }).success).toBe(false);
    expect(desaProjecteImatgeSchema.safeParse({ document: {} }).success).toBe(false);
  });
});
