/**
 * Altaveu v3 · P6 — biblioteca d'efectes i transicions (pur): entrades
 * importades de gl-transitions i efectes de glfx.js, preprocés GLSL comú,
 * llicències, fotosensibilitat, cerca amb sinònims i registres (render i motor).
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { defEfecte, defTransicio, TRANSICIONS, TRANSICIO_IDS } from "@/lib/altaveu/cataleg";
import { CATEGORIES_BIBLIOTECA, esRenderGl, llistaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { cercaGaleria, elementsGaleria, etiquetaAccessible, expandeix, normalitza } from "@/lib/altaveu/biblioteca/cerca";
import { analitzaFlaixos, flaixosSerie, luminanciaCelles } from "@/lib/altaveu/biblioteca/flaixos";
import { avisosFotosensibilitat, riscRef, teRiscAlt } from "@/lib/altaveu/biblioteca/fotosensibilitat";
import { declaracionsUniforms, fsRenderEntrada, nomUniform, preparaCos, valorsUniforms } from "@/lib/altaveu/biblioteca/glsl";
import { alternaFavorit, ambRecent, preferenciesBibliotecaSchema } from "@/lib/altaveu/biblioteca/preferencies";
import { edicioPerDefecte, edicioV3Schema, normalitzaEdicio, nouClipVideo, type ClipVideo, type PistaVideo } from "@/lib/altaveu/edicio";
import { implEfecteVideo, implTransicio } from "@/lib/altaveu/render/registre";
import { efecteGlsl, teTransicioGlsl, transicioGlsl } from "@/components/altaveu/motor/registre";

const ENTRADES = llistaBiblioteca();
const GLT = ENTRADES.filter((e) => e.autoria.font?.startsWith("gl-transitions@"));

describe("biblioteca: entrades", () => {
  it("≈35 transicions de gl-transitions i un conjunt d'efectes de llicència lliure", () => {
    expect(GLT.length).toBeGreaterThanOrEqual(35);
    expect(ENTRADES.filter((e) => e.tipus === "efecte").length).toBeGreaterThanOrEqual(8);
  });

  it.each(ENTRADES.map((e) => [e.id, e] as const))("%s: ids únics, llicència SPDX lliure, autoria, categoria i fotosensibilitat", (_id, e) => {
    expect(ENTRADES.filter((x) => x.id === e.id)).toHaveLength(1);
    expect(e.id).toMatch(/^[a-z0-9-]+$/);
    expect(["MIT", "BSD-2-Clause", "BSD-3-Clause", "CC0-1.0"]).toContain(e.llicencia.spdx);
    expect(e.autoria.autor.length).toBeGreaterThan(0);
    expect(["cap", "baix", "alt"]).toContain(e.fotosensibilitat.risc);
    if (e.fotosensibilitat.risc !== "cap") expect(e.fotosensibilitat.motiu, e.id).toBeTruthy();
    if (e.fase === "mvp") {
      expect(Object.keys(CATEGORIES_BIBLIOTECA)).toContain(e.categoria);
      expect(e.descripcio?.length ?? 0).toBeGreaterThan(10);
      expect(e.etiquetes?.length ?? 0).toBeGreaterThanOrEqual(2);
    }
    expect([1, 2, 3, 5]).toContain(e.cost);
  });

  it.each(ENTRADES.map((e) => [e.id, e] as const))("%s: cada uniform del GLSL té paràmetre (amb defecte dins del rang) o constant", (_id, e) => {
    const params = new Map(e.uniforms.map((p) => [nomUniform(e, p.id), p]));
    for (const d of declaracionsUniforms(e.glsl)) {
      if (d.tipus === "sampler2D") throw new Error(`${e.id}: textura externa ${d.nom} no admesa`);
      const p = params.get(d.nom);
      if (p) continue;
      expect(e.constants?.[d.nom] ?? d.defecte, `${e.id}.${d.nom}`).toBeTruthy();
    }
    for (const p of e.uniforms) {
      expect(p.defecte, `${e.id}.${p.id}`).not.toBeUndefined();
      if (p.tipus === "numero") {
        expect(p.min!).toBeLessThan(p.max!);
        expect(p.defecte as number).toBeGreaterThanOrEqual(p.min!);
        expect(p.defecte as number).toBeLessThanOrEqual(p.max!);
      }
      if (p.tipus === "color") expect(p.defecte).toMatch(/^#[0-9a-f]{6}$/i);
      expect(declaracionsUniforms(e.glsl).some((d) => d.nom === nomUniform(e, p.id)), `${e.id}: ${p.id} no és un uniform del GLSL`).toBe(true);
    }
  });

  it("el GLSL de gl-transitions es conserva literal (amb l'avís de llicència de la capçalera)", () => {
    for (const e of GLT) {
      expect(e.glsl).toMatch(/License:\s*(MIT|BSD)/i);
      expect(e.render).toEqual(["gl"]);
      expect(esRenderGl(e)).toBe(true);
    }
    const bsd = GLT.find((e) => e.llicencia.spdx === "BSD-3-Clause")!;
    expect(bsd.glsl).toContain("Copyright (c) 2010 Hewlett-Packard");
  });

  it("LICENSES.txt conserva els avisos MIT i BSD i llista totes les transicions", () => {
    const f = resolve(__dirname, "..", "public", "altaveu", "biblioteca", "LICENSES.txt");
    expect(existsSync(f)).toBe(true);
    const t = readFileSync(f, "utf8");
    expect(t).toContain("Copyright (c) 2017-present gl-transitions contributors");
    expect(t).toContain("Permission is hereby granted, free of charge");
    expect(t).toContain("Redistribution and use in source and binary forms");
    expect(t).toContain("Copyright (C) 2011 by Evan Wallace");
    for (const e of GLT) expect(t, e.id).toContain(`[bib:${e.id}]`);
  });
});

describe("dialecte GLSL comú", () => {
  const graella = ENTRADES.find((e) => e.id === "graella-gira")!;
  const rajoles = ENTRADES.find((e) => e.id === "rajoles-ona")!;
  const hexagons = ENTRADES.find((e) => e.id === "hexagons")!;

  it("ivec2/vec4 sense paràmetre → constants; int/bool → float + #define; color → uniform vec4", () => {
    const cos = preparaCos(graella);
    expect(cos).toContain("const ivec2 size = ivec2(4, 4);");
    expect(cos).toContain("uniform vec4 bgcolor;");
    expect(cos).not.toMatch(/uniform\s+ivec2/);
    const r = preparaCos(rajoles);
    expect(r).toContain("uniform float _bib_flipX;\n#define flipX (_bib_flipX > 0.5)");
    expect(r).toContain("const ivec2 tileCount = ivec2(8, 8);");
    expect(preparaCos(hexagons)).toContain("#define steps int(_bib_steps)");
  });

  it("valorsUniforms: tots els uniforms, amb el per defecte i el rang aplicats", () => {
    expect(valorsUniforms(graella)).toEqual({ pause: 0.1, dividerWidth: 0.05, bgcolor: [0, 0, 0, 1], randomness: 0.1 });
    expect(valorsUniforms(rajoles, { flipY: true })).toEqual({ _bib_flipX: 1, _bib_flipY: 1 });
    expect(valorsUniforms(hexagons, { steps: 0, horizontalHexagons: 999 })).toEqual({ _bib_steps: 1, horizontalHexagons: 60 });
  });

  it("render: fragment ES 3.00 amb la fila 0 a dalt (mateix cos que la previsualització)", () => {
    const fs = fsRenderEntrada(ENTRADES.find((e) => e.id === "remoli")!);
    expect(fs.startsWith("#version 300 es")).toBe(true);
    expect(fs).toContain("texture(u_a, vec2(uv.x, 1.0 - uv.y))");
    expect(fs).toContain("transition(vec2(gl_FragCoord.x / u_res.x, 1.0 - gl_FragCoord.y / u_res.y))");
    const ef = fsRenderEntrada(ENTRADES.find((e) => e.id === "sepia")!);
    expect(ef).toContain("vec4 mostra(vec2 uv) { return texture(u_tex, vec2(uv.x, 1.0 - uv.y)); }");
  });
});

describe("registres (render i previsualització)", () => {
  it("totes les transicions de la biblioteca tenen render i shader de previsualització", () => {
    for (const e of ENTRADES.filter((x) => x.tipus === "transicio" && x.fase === "mvp")) {
      const ref = `bib:${e.id}`;
      expect(implTransicio(ref)?.cami, ref).toBe("prerender");
      expect(teTransicioGlsl(ref), ref).toBe(true);
      expect(transicioGlsl(ref).glsl).toBe(preparaCos(e));
      expect(defTransicio(ref)?.params).toBe(e.uniforms);
    }
  });
  it("efectes: GLSL a la previsualització; render ffmpeg (sèpia) o pas directe (GL pre-renderitzat)", () => {
    for (const e of ENTRADES.filter((x) => x.tipus === "efecte")) {
      const ref = `bib:${e.id}`;
      expect(efecteGlsl(ref)?.glsl, ref).toBe(preparaCos(e));
      expect(defEfecte(ref)?.biblioteca).toBe(e);
    }
    const sepia = implEfecteVideo("bib:sepia")!.ffmpeg({ quantitat: 1 }, { ent: "a", sort: "b", id: "x", w: 1, h: 1, k: 1, lutsDir: "", anim: {}, ordre: (f) => f });
    expect(sepia).toBe("[a]colorchannelmixer=rr=0.393:rg=0.769:rb=0.189:gr=0.349:gg=0.686:gb=0.168:br=0.272:bg=0.534:bb=0.131[b]");
    expect(implEfecteVideo("bib:tinta")!.ffmpeg({}, { ent: "a", sort: "b", id: "x", w: 1, h: 1, k: 1, lutsDir: "", anim: {}, ordre: (f) => f })).toBe("[a]null[b]");
  });
  it("transicions v3 del catàleg: ara són «mvp» amb shader propi; glitch, pel camí GL", () => {
    for (const id of ["radial", "cercle-tanca", "obre-v", "obre-h", "diagonal", "persiana", "estreny", "suau-e", "grisos", "distancia"] as const) {
      expect(TRANSICIONS[id].fase).toBe("mvp");
      expect(transicioGlsl(id).id).toBe(id);
      expect(implTransicio(id)?.cami).toBe("xfade");
    }
    expect(TRANSICIO_IDS.filter((x) => TRANSICIONS[x].fase === "3")).toEqual([]);
    expect(transicioGlsl("glitch").convencio).toBe("gl-transitions");
    expect(implTransicio("glitch")?.cami).toBe("prerender");
  });
  it("una edició amb `bib:*` és vàlida", () => {
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0] as PistaVideo).clips = [nouClipVideo("rA", 0, 4, { id: "a" }), nouClipVideo("rB", 0, 4, { id: "b", inici: 3.2 })];
    e.transicions = [{ id: "t", clipA: "a", clipB: "b", tipus: "bib:cub", durada: 0.8, params: { persp: 0.5 } }];
    ((e.pistes[0] as PistaVideo).clips[0] as ClipVideo).efectes = [{ id: "fx", efecte: "bib:semito-color", params: { mida: 6, angle: 20 }, actiu: true }];
    expect(edicioV3Schema.safeParse(normalitzaEdicio(e)).success).toBe(true);
  });
});

describe("fotosensibilitat", () => {
  it("riscos de les entrades i avisos de l'edició (alt primer)", () => {
    expect(riscRef("bib:estatica-tv")).toBe("alt");
    expect(riscRef("bib:sobreexposicio")).toBe("baix");
    expect(riscRef("bib:remoli")).toBe("cap");
    expect(riscRef("fos-blanc")).toBe("baix");
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0] as PistaVideo).clips = [nouClipVideo("rA", 0, 4, { id: "a" }), nouClipVideo("rB", 0, 4, { id: "b", inici: 3.5 }), nouClipVideo("rC", 0, 4, { id: "c", inici: 7 })];
    e.transicions = [
      { id: "t1", clipA: "a", clipB: "b", tipus: "fos-blanc", durada: 0.5 },
      { id: "t2", clipA: "b", clipB: "c", tipus: "bib:estatica-tv", durada: 0.5 },
    ];
    const av = avisosFotosensibilitat(e);
    expect(av.map((a) => [a.ref, a.risc])).toEqual([
      ["bib:estatica-tv", "alt"],
      ["fos-blanc", "baix"],
    ]);
    expect(teRiscAlt(e)).toBe(true);
  });

  it("anàlisi de flaixos: un fos no en té; un parpelleig ràpid de tot el quadre és risc alt", () => {
    const f = (v: number) => new Uint8ClampedArray(48 * 48 * 4).fill(v);
    const fos = Array.from({ length: 30 }, (_, i) => luminanciaCelles(f(40 + i * 6), 48, 48));
    expect(analitzaFlaixos(fos, 30).risc).toBe("cap");
    const flaix = Array.from({ length: 30 }, (_, i) => luminanciaCelles(f(i % 4 < 2 ? 20 : 230), 48, 48));
    const r = analitzaFlaixos(flaix, 30);
    expect(r.flaixosPerSegon).toBeGreaterThan(3);
    expect(r.areaMax).toBe(1);
    expect(r.risc).toBe("alt");
    const un = Array.from({ length: 30 }, (_, i) => luminanciaCelles(f(i > 10 && i < 16 ? 240 : 30), 48, 48));
    expect(analitzaFlaixos(un, 30).risc).toBe("baix");
    expect(flaixosSerie([0.1, 0.9, 0.1, 0.9, 0.1])).toEqual([2, 4]);
  });
});

describe("galeria: cerca amb sinònims, categories i filtres", () => {
  const tr = elementsGaleria("transicio");
  it("natius + biblioteca, sense duplicats", () => {
    expect(tr.some((x) => x.ref === "fos")).toBe(true);
    expect(tr.some((x) => x.ref === "bib:remoli")).toBe(true);
    expect(new Set(tr.map((x) => x.ref)).size).toBe(tr.length);
  });
  it("normalitza accents, majúscules i l·l", () => {
    expect(normalitza("Pel·lícula ÀNTIGA")).toBe("pellicula antiga");
    expect(expandeix("Gira")).toContain("espiral");
  });
  it("cerca per nom, sinònims i etiquetes", () => {
    expect(cercaGaleria(tr, { q: "remoli" })[0].ref).toBe("bib:remoli");
    expect(cercaGaleria(tr, { q: "espiral" }).map((x) => x.ref)).toContain("bib:remoli");
    expect(cercaGaleria(tr, { q: "llibre" }).map((x) => x.ref)).toEqual(expect.arrayContaining(["bib:llibre", "bib:pagina-corbada"]));
    expect(cercaGaleria(tr, { q: "aigua" }).map((x) => x.ref)).toEqual(expect.arrayContaining(["bib:ones", "bib:gota"]));
    expect(cercaGaleria(tr, { q: "zzzz" })).toEqual([]);
  });
  it("risc alt amagat per defecte; «sense flaixos», «ràpides», categoria i favorits", () => {
    expect(cercaGaleria(tr, {}).some((x) => x.risc === "alt")).toBe(false);
    expect(cercaGaleria(tr, { mostraTot: true }).some((x) => x.risc === "alt")).toBe(true);
    expect(cercaGaleria(tr, { senseFlaixos: true }).every((x) => x.risc === "cap")).toBe(true);
    expect(cercaGaleria(tr, { rapides: true }).every((x) => x.cost <= 2)).toBe(true);
    expect(cercaGaleria(tr, { categoria: "3d" }).every((x) => x.categoria === "3d")).toBe(true);
    expect(cercaGaleria(tr, { nomes: new Set(["bib:cub", "fos"]) }).map((x) => x.ref).sort()).toEqual(["bib:cub", "fos"]);
  });
  it("etiqueta accessible amb el risc expressat en text", () => {
    const el = tr.find((x) => x.ref === "bib:remoli")!;
    expect(etiquetaAccessible(el)).toMatch(/^Remolí, transició · distorsió, 0,8 s, sense flaixos/);
    expect(etiquetaAccessible(tr.find((x) => x.ref === "bib:estatica-tv")!)).toContain("risc alt de flaixos");
  });
  it("preferències: favorits i recents", () => {
    const p = preferenciesBibliotecaSchema.parse({});
    const p2 = alternaFavorit(alternaFavorit(p, "bib:cub"), "fos");
    expect(p2.favorits).toEqual(["bib:cub", "fos"]);
    expect(alternaFavorit(p2, "bib:cub").favorits).toEqual(["fos"]);
    expect(ambRecent(ambRecent(p, "fos"), "bib:cub").recents).toEqual(["bib:cub", "fos"]);
    expect(preferenciesBibliotecaSchema.safeParse({ favorits: ["<script>"] }).success).toBe(false);
  });
});
