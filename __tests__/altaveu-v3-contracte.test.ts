/**
 * Altaveu v3 — contracte (docs/altaveu/v3-contracte.md): model v3 (migració,
 * zod, seqüències), corbes Bézier, rampes i revers, expansors, i els registres
 * del render, del motor i de l'editor amb els seus exemples migrats.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { afegeixMarcador, textCapitols } from "@/lib/altaveu/accions-edicio";
import { creaSequencia, duplicaSequencia, eliminaSequencia } from "@/lib/altaveu/accions";
import { defTransicio, EFECTES, esEfecteRef, esTransicioRef } from "@/lib/altaveu/cataleg";
import { capaForma } from "@/lib/altaveu/capes/forma";
import {
  SEQUENCIA_PRINCIPAL,
  cicleSequencies,
  clauRender,
  desaVistaSequencia,
  edicioPerDefecte,
  edicioV3Schema,
  migrarV2aV3,
  normalitzaEdicio,
  parseEdicio,
  recursosDe,
  transformDefecte,
  vistaSequencia,
  type ClipAjust,
  type ClipCapa,
  type ClipMulticam,
  type ClipVideo,
  type Edicio,
  type EdicioV2,
  type PistaGrafics,
  type PistaVideo,
} from "@/lib/altaveu/edicio";
import { avaluaEscena, type RecursMeta } from "@/lib/altaveu/escena";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { construeixFiltre, argsRender } from "@/lib/altaveu/render/filtres";
import { exprKeyframes, tramsKeyframes, valorTrams } from "@/lib/altaveu/render/expressions";
import { planificaRender, type EntornRender } from "@/lib/altaveu/render/planificador";
import { implClip, implEfecteVideo, implTransicio } from "@/lib/altaveu/render/registre";
import { avaluaKeyframes, cubicBezier, duradaClip, pistaVisible, tLiniaDe, tRecursDe } from "@/lib/altaveu/temps";

const V2 = fixture as unknown as EdicioV2;
const E = migrarV2aV3(V2);
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const LUTS = resolve(__dirname, "..", "public", "altaveu", "luts");
const ENTORN: EntornRender = { fitxer: (id) => `/media/${id}`, fitxerAdhesiu: () => "/media/1f44f.png", lutsDir: LUTS, fontsDir: null, dirTmp: "/tmp/altaveu-test" };
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function ambCapes(e0: Edicio): Edicio {
  const e = clona(e0);
  const forma: ClipCapa = { id: "fo1", tipus: "capa", capa: "forma", inici: 1, durada: 3, transform: { ...transformDefecte(), x: 0.5, y: 0.3 }, props: { ...capaForma.defecte("9:16"), forma: "el·lipse", contorn: "#FFFFFF", gruix: 6 }, animEntrada: { id: "pop", durada: 0.4 } };
  (e.pistes.find((p) => p.tipus === "grafics") as PistaGrafics).clips.push(forma);
  const ajust: ClipAjust = { id: "aj1", tipus: "ajust", inici: 2, durada: 2, opacitat: 0.8, efectes: [{ id: "fxa", efecte: "bn", params: { intensitat: 1 }, actiu: true }], mascares: [] };
  e.pistes.push({ id: "p-ajust", nom: "Ajust", tipus: "video", principal: false, clips: [ajust] });
  return normalitzaEdicio(e);
}

describe("model v3", () => {
  it("migrarV2aV3 només canvia la versió i parseEdicio accepta v2 i v3", () => {
    expect(E.versio).toBe(3);
    expect({ ...E, versio: 2 }).toEqual(V2);
    expect(parseEdicio(V2).versio).toBe(3);
    expect(parseEdicio(E)).toEqual(normalitzaEdicio(E));
    expect(edicioPerDefecte({ tipus: "buit" }).versio).toBe(3);
  });

  it("la clau de render d'una edició v2 migrada no canvia (les exportacions no queden desactualitzades)", () => {
    const rev = { rA: 1, rB: 1 };
    expect(clauRender(E, "9:16", rev)).toBe(clauRender({ ...V2, versio: 3 } as unknown as Edicio, "9:16", rev));
    expect(clauRender(E, "9:16", rev)).not.toContain("sequencies");
  });

  it("valida les capes amb el registre de capes i les extensions amb el seu", () => {
    const e = ambCapes(E);
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
    const dolenta = clona(e);
    ((dolenta.pistes.find((p) => p.tipus === "grafics") as PistaGrafics).clips.find((c) => c.id === "fo1") as ClipCapa).props.w = -5;
    expect(edicioV3Schema.safeParse(dolenta).success).toBe(false);
    const desconeguda = clona(e);
    ((desconeguda.pistes.find((p) => p.tipus === "grafics") as PistaGrafics).clips.find((c) => c.id === "fo1") as ClipCapa).capa = "inexistent";
    expect(edicioV3Schema.safeParse(desconeguda).success).toBe(false);
    expect(edicioV3Schema.safeParse({ ...e, ext: { "p9.res": 1 } }).success).toBe(false);
  });

  it("efectes i transicions: catàleg + biblioteca (`bib:`)", () => {
    expect(esEfecteRef("vinyeta")).toBe(true);
    expect(esEfecteRef("corbes-rgb")).toBe(true);
    expect(esTransicioRef("bib:fos-lineal-exemple")).toBe(true);
    expect(esTransicioRef("bib:no-hi-es")).toBe(false);
    expect(defTransicio("bib:fos-lineal-exemple")?.biblioteca?.llicencia.spdx).toBe("MIT");
    const e = clona(E);
    e.transicions[0].tipus = "bib:fos-lineal-exemple";
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
  });

  it("seqüències: crear, vista, desar, duplicar, cicles i referències", () => {
    const { e: e1, id } = creaSequencia(E, { nom: "Versió curta" });
    expect(e1.sequencies?.[0].nom).toBe("Versió curta");
    const v = vistaSequencia(e1, id);
    expect(v.pistes).toHaveLength(1);
    expect(vistaSequencia(e1, SEQUENCIA_PRINCIPAL)).toBe(e1);
    // Edita la vista i desa-la a la seqüència
    const c = clona((E.pistes[0] as PistaVideo).clips[0]) as ClipVideo;
    c.id = "nou";
    const v2 = clona(v);
    (v2.pistes[0] as PistaVideo).clips.push(c);
    const e2 = normalitzaEdicio(desaVistaSequencia(e1, id, v2));
    expect((e2.sequencies![0].pistes[0] as PistaVideo).clips.map((x) => x.id)).toEqual(["nou"]);
    expect(e2.pistes).toEqual(e1.pistes);
    expect(edicioV3Schema.safeParse(e2).success).toBe(true);
    // Un clip niat que fa referència a la seqüència
    const niat = { ...c, id: "niat", tipus: "sequencia" as const, sequenciaId: id, recursId: null, entrada: 0, sortida: 4 };
    const e3 = clona(e2);
    e3.pistes.push({ id: "p-niat", nom: "Niat", tipus: "video", principal: false, clips: [niat] });
    expect(edicioV3Schema.safeParse(e3).success).toBe(true);
    expect(eliminaSequencia(e3, id)).toBe(e3);
    expect(cicleSequencies(e3)).toBeNull();
    // Cicle: la seqüència es conté a si mateixa
    const e4 = clona(e3);
    (e4.sequencies![0].pistes[0] as PistaVideo).clips.push({ ...niat, id: "cicle" });
    expect(cicleSequencies(e4)).toEqual([id, id]);
    expect(edicioV3Schema.safeParse(e4).success).toBe(false);
    const { e: e5, id: id2 } = duplicaSequencia(e2, id);
    expect(e5.sequencies).toHaveLength(2);
    expect((e5.sequencies![1].pistes[0] as PistaVideo).clips[0].id).not.toBe("nou");
    expect(id2).toBeTruthy();
    // recursosDe inclou els de les seqüències
    expect(recursosDe(e2)).toEqual(recursosDe(E));
  });
});

describe("temps v3", () => {
  it("cubicBezier: extrems, linealitat i ease de CSS", () => {
    expect(cubicBezier([0.25, 0.1, 0.25, 1], 0)).toBeCloseTo(0, 6);
    expect(cubicBezier([0.25, 0.1, 0.25, 1], 1)).toBeCloseTo(1, 6);
    expect(cubicBezier([0, 0, 1, 1], 0.37)).toBeCloseTo(0.37, 5);
    // ease (0.25, 0.1, 0.25, 1) a x = 0.5 ≈ 0.8024
    expect(cubicBezier([0.25, 0.1, 0.25, 1], 0.5)).toBeCloseTo(0.8024, 3);
  });

  it("fotogrames clau amb Bézier: l'expressió d'ffmpeg (trams mostrejats) segueix la corba", () => {
    const kfs = [
      { t: 0, v: 0, interp: "bezier" as const, bezier: [0.6, 0, 0.2, 1] as [number, number, number, number] },
      { t: 2, v: 100, interp: "lineal" as const },
    ];
    const { v0, trams } = tramsKeyframes(kfs);
    for (const t of [0, 0.3, 1, 1.5, 2]) expect(valorTrams(v0, trams, t)).toBeCloseTo(avaluaKeyframes(kfs, t, 0), 0);
    expect(exprKeyframes(kfs, 0)).toContain("clip(");
  });

  it("rampa de velocitat i revers", () => {
    const c = clona((E.pistes[0] as PistaVideo).clips[0]) as ClipVideo;
    const tram = c.sortida - c.entrada;
    c.rampa = [{ p: 0, v: 2 }, { p: 1, v: 2 }];
    expect(duradaClip(c)).toBeCloseTo(tram / 2, 3);
    c.rampa = [{ p: 0, v: 1 }, { p: 1, v: 3 }];
    const d = duradaClip(c);
    expect(d).toBeCloseTo(tram * (Math.log(3) / 2), 2);
    for (const t of [0, 1, d / 2, d - 0.01]) expect(tLiniaDe(c, tRecursDe(c, c.inici + t))).toBeCloseTo(c.inici + t, 2);
    c.rampa = null;
    c.revers = true;
    expect(tRecursDe(c, c.inici)).toBeCloseTo(c.sortida, 6);
    expect(tRecursDe(c, c.inici + duradaClip(c))).toBeCloseTo(c.entrada, 6);
  });

  it("solo de pistes visuals (C9)", () => {
    const e = clona(E);
    const sup = e.pistes.find((p) => p.tipus === "video" && !p.principal)!;
    sup.solo = true;
    expect(pistaVisible(e, sup)).toBe(true);
    expect(pistaVisible(e, e.pistes[0])).toBe(false);
  });
});

describe("expansors", () => {
  it("multicam → ClipVideo de l'angle (mateix id), a la previsualització i al render", () => {
    const e = clona(E);
    const base = (e.pistes[0] as PistaVideo).clips[0] as ClipVideo;
    const { e: e1, id } = creaSequencia(e, { tipus: "multicam" });
    e1.sequencies![0].angles = [
      { id: "a1", nom: "Pla general", recursId: "rA", offset: 1800 },
      { id: "a2", nom: "Pla curt", recursId: "rB", offset: 10 },
    ];
    const mc: ClipMulticam = { ...clona(base), id: "mc1", tipus: "multicam", sequenciaId: id, angle: "a2", recursId: null, entrada: 2, sortida: 6 };
    (e1.pistes[0] as PistaVideo).clips.splice(0, 1, mc);
    const n = normalitzaEdicio(e1);
    expect(edicioV3Schema.safeParse(n).success).toBe(true);
    const x = expandeixEdicio(n, { ambit: "previsualitzacio", recursos: RECURSOS });
    const c = (x.pistes[0] as PistaVideo).clips[0] as ClipVideo;
    expect([c.id, c.tipus, c.recursId, c.entrada, c.sortida]).toEqual(["mc1", "video", "rB", 12, 16]);
    expect(expandeixEdicio(E, { ambit: "previsualitzacio", recursos: RECURSOS })).toBe(E);
  });
});

describe("registres del render", () => {
  it("exemples migrats: vinyeta (efecte), passa-alts (àudio), transició de biblioteca, forma, ajust i seqüència", async () => {
    const r = await import("@/lib/altaveu/render/registre");
    expect(implEfecteVideo("vinyeta")?.ffmpeg({ angle: 0.5, x0: 0.5, y0: 0.5 }, { ent: "a", sort: "b", id: "x", w: 10, h: 10, k: 1, lutsDir: "", anim: {}, ordre: (f) => f })).toContain("vignette=angle=0.5");
    expect(r.implEfecteAudio("passa-alts")?.ffmpeg({ f: 120 }, { ent: "a", sort: "b", id: "x", sr: 48000, anim: {} })).toBe("[a]highpass=f=120[b]");
    const tb = implTransicio("bib:fos-lineal-exemple");
    expect(tb?.cami).toBe("xfade");
    expect(tb && tb.cami === "xfade" ? tb.filtre(0.5, 8) : "").toBe("xfade=transition=custom:expr='A*(1-(1-P))+B*(1-P)':duration=0.5:offset=8");
    const e = ambCapes(E);
    const forma = (e.pistes.find((p) => p.tipus === "grafics") as PistaGrafics).clips.find((c) => c.id === "fo1")!;
    expect(implClip(forma)?.mode).toBe("font");
    expect(implClip((e.pistes.at(-1) as PistaVideo).clips[0])?.mode).toBe("composicio");
    expect(implClip({ ...(E.pistes[0] as PistaVideo).clips[0], tipus: "sequencia", sequenciaId: "q" } as never)?.mode).toBe("prerender");
    // P2 ha implementat els efectes de color (abans de fase «3»): ara tenen render
    expect(EFECTES["corbes-rgb"].fase).toBe("mvp");
    expect(implEfecteVideo("corbes-rgb")).toBeTruthy();
  });

  it("forma i capa d'ajust al graf, sense tocar el planificador", () => {
    const e = ambCapes(E);
    const g = planificaRender(e, RECURSOS, ENTORN, { format: "9:16" });
    expect(g.capes.map((c) => c.id)).toEqual(["cC", "fo1", "ad1", "aj1"]);
    expect(g.capes.find((c) => c.id === "fo1")!.font.tipus).toBe("registre");
    const f = construeixFiltre(g, ENTORN).filtre;
    expect(f).toContain("geq=r=");
    expect(f).toContain("overlay=x=0:y=0:enable='between(t,2.000,4.000)'");
    // escena: la forma és una superposició i l'ajust també (per a la previsualització)
    const esc = avaluaEscena(e, 3, "9:16", RECURSOS);
    expect(esc.superposicions.map((c) => c.font.tipus)).toEqual(expect.arrayContaining(["capa", "ajust"]));
  });

  it("sense res de v3, el graf és idèntic al de la v2 (snapshots a altaveu-render-planificador)", () => {
    expect(construeixFiltre(planificaRender(E, RECURSOS, ENTORN, { format: "9:16" }), ENTORN).filtre).toBe(construeixFiltre(planificaRender(V2 as unknown as Edicio, RECURSOS, ENTORN, { format: "9:16" }), ENTORN).filtre);
  });
});

describe.skipIf(!teFfmpeg())("integració: capes v3 amb ffmpeg", () => {
  const dir = mkdtempSync(join(tmpdir(), "altaveu-v3-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  it("fotograma amb forma (geq RGBA) i capa d'ajust", () => {
    const fitxers: Record<string, string> = {};
    for (const id of ["rA", "rB", "rC"]) fitxers[id] = videoSintetic(dir, { nom: `${id}.mp4`, durada: 50, w: 320, h: 180, fps: 30 })!;
    const tmp = join(dir, "tmp");
    execFileSync("mkdir", ["-p", tmp]);
    const ent: EntornRender = { fitxer: (id) => fitxers[id] ?? null, fitxerAdhesiu: () => null, lutsDir: LUTS, fontsDir: null, dirTmp: tmp };
    const e = ambCapes(E);
    // Sense imatges ni àudio de la fixture (només els vídeos sintètics)
    for (const p of e.pistes) if (p.tipus !== "grafics") (p as PistaVideo).clips = (p as PistaVideo).clips.filter((c) => c.tipus !== "imatge" && (!("recursId" in c) || !c.recursId || fitxers[c.recursId])) as PistaVideo["clips"];
    const g = planificaRender(normalitzaEdicio(e), RECURSOS, ent, { format: "9:16", escala: 0.25, finestra: { de: 3, a: 3 + 1 / 30 }, senseAudio: true });
    const f = construeixFiltre(g, ent);
    for (const a of f.auxiliars) writeFileSync(a.cami, a.contingut);
    const png = execFileSync("ffmpeg", argsRender(g, f, { sortida: "-", mode: "png" }), { maxBuffer: 50e6 });
    expect(png.subarray(1, 4).toString()).toBe("PNG");
  }, 60_000);
});

describe("accions v3", () => {
  it("marcadors migrats a lib/altaveu/accions/marcadors.ts (mateixa API)", () => {
    const { e } = afegeixMarcador(E, 3, { tipus: "capitol", nom: "Intro", nota: "llarga", durada: 2 });
    expect(e.marcadors.find((m) => m.nom === "Intro")).toMatchObject({ nota: "llarga", durada: 2 });
    expect(textCapitols(e)).toContain("0:03 Intro");
  });
});
