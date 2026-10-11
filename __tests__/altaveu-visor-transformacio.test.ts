import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import marcaFixture from "../__fixtures__/altaveu/marca.json";
import { FORMATS } from "@/lib/altaveu/base";
import { parseEdicio, trobaClip, type ClipCapa, type ClipRetol, type ClipText, type ClipVideo, type Edicio, type MarcaV2 } from "@/lib/altaveu/edicio";
import { avaluaEscena, type RecursMeta } from "@/lib/altaveu/escena";
import { generarAssV2 } from "@/lib/altaveu/render/ass";
import { ampladaUtil, disposicioSubtitols, intervalSubtitols, posicioLogo } from "@/lib/altaveu/disposicio";
import {
  aabbCaixa,
  ampladaMaxDeAmple,
  aplicaCaixaVisor,
  capacitatsElement,
  dinsCaixa,
  fixaValorElement,
  imantaMoviment,
  imantaRedimensio,
  midaFontEscalada,
  modeElement,
  mouElementVisor,
  objectiusImantacio,
  pincaCaixa,
  puntNansa,
  pxAPt,
  redimensionaCaixa,
  rotaCaixa,
  textIndicador,
  valorsElement,
  type CaixaVisor,
  type CtxManipulacio,
} from "@/lib/altaveu/accions/transformacio";

const E = fixture as unknown as Edicio;
const MARCA = marcaFixture as unknown as MarcaV2;
const RECURSOS = new Map((recursosFixture as unknown as RecursMeta[]).map((r) => [r.id, r]));
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const ctx = (t: number, format: CtxManipulacio["format"] = "9:16", extra: Partial<CtxManipulacio> = {}): CtxManipulacio => ({ format, t, marca: MARCA, encaix: null, ...extra });
const clip = <T>(e: Edicio, id: string) => trobaClip(e, id)!.clip as unknown as T;
const C0: CaixaVisor = { cx: 500, cy: 400, w: 200, h: 100, rot: 0 };

describe("geometria de les nanses", () => {
  it("posició de les nanses, també amb rotació", () => {
    expect(puntNansa(C0, "ne")).toEqual({ x: 600, y: 350 });
    expect(puntNansa(C0, "o")).toEqual({ x: 400, y: 400 });
    const p = puntNansa({ ...C0, rot: 90 }, "e");
    expect(p.x).toBeCloseTo(500);
    expect(p.y).toBeCloseTo(500);
    expect(dinsCaixa({ ...C0, rot: 90 }, 500, 490)).toBe(true);
    expect(dinsCaixa({ ...C0, rot: 90 }, 590, 400)).toBe(false);
  });

  it("cantonada sense Alt: la cantonada oposada queda fixa (proporció)", () => {
    const c = redimensionaCaixa(C0, "se", 100, 50, { proporcio: true, desDelCentre: false });
    expect(c.w).toBeCloseTo(300);
    expect(c.h).toBeCloseTo(150);
    // cantonada no (400, 350) fixa
    expect(c.cx - c.w / 2).toBeCloseTo(400);
    expect(c.cy - c.h / 2).toBeCloseTo(350);
  });

  it("Alt: des del centre (el centre no es mou, el desplaçament compta doble)", () => {
    const c = redimensionaCaixa(C0, "e", 50, 0, { proporcio: false, desDelCentre: true });
    expect(c).toEqual({ ...C0, w: 300 });
  });

  it("lliure: una vora només canvia un eix; caixa girada manté la vora oposada", () => {
    const c = redimensionaCaixa(C0, "s", 0, 40, { proporcio: false, desDelCentre: false });
    expect([c.w, c.h, c.cx, c.cy]).toEqual([200, 140, 500, 420]);
    const g = { ...C0, rot: 90 };
    const o0 = puntNansa(g, "o");
    // a 90° la vora «e» apunta cap avall: arrossegar cap avall l'allarga
    const r = redimensionaCaixa(g, "e", 0, 60, { proporcio: false, desDelCentre: false });
    expect(r.w).toBeCloseTo(260);
    const o1 = puntNansa(r, "o");
    expect(o1.x).toBeCloseTo(o0.x);
    expect(o1.y).toBeCloseTo(o0.y);
  });

  it("mida mínima i rotació amb passos de 15°", () => {
    const c = redimensionaCaixa(C0, "se", -1000, -1000, { proporcio: true, desDelCentre: false, min: 10 });
    expect(Math.min(c.w, c.h)).toBeCloseTo(10);
    const r = rotaCaixa(C0, { x: 600, y: 400 }, { x: 500, y: 520 }, 15);
    expect(r.rot).toBe(90);
    expect(rotaCaixa({ ...C0, rot: 170 }, { x: 600, y: 400 }, { x: 500, y: 500 }).rot).toBe(-100);
  });

  it("pinça: punt mitjà, distància i angle dels dos dits", () => {
    const c = pincaCaixa(C0, { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 10, y: 20 }, { x: 10, y: 220 }, { rota: true });
    expect(c.w).toBeCloseTo(400);
    expect(c.rot).toBe(90);
    expect(c.cx).toBeCloseTo(460);
    expect(c.cy).toBeCloseTo(520);
    expect(pincaCaixa(C0, { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 100 }, { rota: false }).rot).toBe(0);
  });
});

describe("imantació", () => {
  const g = objectiusImantacio("9:16", [{ cx: 200, cy: 1500, w: 100, h: 100, rot: 0 }]);
  it("centre del quadre, zona segura i altres elements", () => {
    const m = imantaMoviment({ cx: 543, cy: 700, w: 200, h: 100, rot: 0 }, g, 6);
    expect(m.caixa.cx).toBe(540);
    expect(m.guiaV).toBe(540);
    // vora esquerra (x0 = 66 − 4) a la zona segura esquerra (0,06 × 1080 = 64,8)
    const s = imantaMoviment({ cx: 162, cy: 700, w: 200, h: 100, rot: 0 }, g, 6);
    expect(aabbCaixa(s.caixa).x0).toBeCloseTo(FORMATS["9:16"].safe.esquerra * 1080);
    // vora superior a la inferior de l'altre element (y1 = 1550)
    const o = imantaMoviment({ cx: 800, cy: 1603, w: 100, h: 100, rot: 0 }, g, 6);
    expect(o.caixa.cy).toBe(1600);
    expect(o.guiaH).toBe(1550);
    expect(imantaMoviment({ cx: 600, cy: 700, w: 30, h: 30, rot: 0 }, g, 6).guiaV).toBeNull();
  });
  it("redimensió: només la vora que es mou, i res si està girada", () => {
    const r = imantaRedimensio({ cx: 500, cy: 700, w: 76, h: 100, rot: 0 }, "e", g, 6, false);
    expect(r.caixa.cx + r.caixa.w / 2).toBeCloseTo(540);
    expect(r.caixa.cx - r.caixa.w / 2).toBeCloseTo(462);
    expect(imantaRedimensio({ cx: 500, cy: 700, w: 76, h: 100, rot: 10 }, "e", g, 6, false).guiaV).toBeNull();
  });
});

describe("escala → mida de la font (textos i subtítols)", () => {
  it("conversió i límits", () => {
    expect(midaFontEscalada(70, 1.5)).toBe(105);
    expect(midaFontEscalada(70, 0.1)).toBe(12);
    expect(midaFontEscalada(200, 2)).toBe(240);
    expect(pxAPt(72)).toBe(54);
    expect(ampladaMaxDeAmple(ampladaUtil("9:16") / 2, "9:16")).toBe(0.5);
  });

  it("text: cantonada = mida de la font (no deformació); vora lateral = amplada màxima", () => {
    const el = { tipus: "clip" as const, clipId: "tx1" };
    expect(modeElement(E, el, "9:16")).toBe("text");
    const c0 = { cx: 540, cy: 307, w: 400, h: 100, rot: 0 };
    const e1 = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, w: 600, h: 150 }, nansa: "se" }, ctx(1));
    const t1 = clip<ClipText>(e1, "tx1");
    expect(t1.estil.mida).toBe(105);
    expect(t1.transform.escala).toBe(1);
    expect(t1.ampladaMax).toBe(1);
    expect(t1.keyframes?.escala).toBeUndefined();
    const e2 = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, w: 300 }, nansa: "e" }, ctx(1));
    expect(clip<ClipText>(e2, "tx1").ampladaMax).toBe(ampladaMaxDeAmple(300, "9:16"));
    expect(clip<ClipText>(e2, "tx1").estil.mida).toBe(70);
    // la mateixa mida al render ASS (paritat)
    expect(generarAssV2(e1, "9:16")).not.toBe(generarAssV2(E, "9:16"));
  });

  it("subtítols: mida, ancoratge i amplada per format; paritat amb el render ASS", () => {
    const el = { tipus: "subtitols" as const };
    const d0 = disposicioSubtitols(E.subtitols, "9:16");
    expect(d0).toMatchObject({ x: 0.5, y: 0.68, ampladaMax: null });
    const c0 = { cx: 540, cy: 0.68 * 1920, w: 600, h: 120, rot: 0 };
    let e = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, cx: 640, cy: 0.5 * 1920 } }, ctx(1));
    e = aplicaCaixaVisor(e, el, { c0, c1: { ...c0, w: 900, h: 180 }, nansa: "ne" }, ctx(1));
    e = aplicaCaixaVisor(e, el, { c0, c1: { ...c0, w: 480 }, nansa: "e" }, ctx(1));
    const d = disposicioSubtitols(e.subtitols, "9:16");
    expect(d.y).toBe(0.5);
    expect(d.x).toBeCloseTo(640 / 1080, 3);
    expect(d.mida).toBe(midaFontEscalada(E.subtitols.estil.mida, 1.5));
    expect(d.ampladaMax).toBe(ampladaMaxDeAmple(480, "9:16"));
    // l'altre format no canvia
    expect(disposicioSubtitols(e.subtitols, "16:9")).toEqual(disposicioSubtitols(E.subtitols, "16:9"));
    expect(e.subtitols.estil.mida).toBe(E.subtitols.estil.mida);
    const ass = generarAssV2(e, "9:16");
    const sub = ass.split("\n").find((l) => l.startsWith("Style: Sub,"))!;
    expect(sub).not.toBe(generarAssV2(E, "9:16").split("\n").find((l) => l.startsWith("Style: Sub,")));
    const iv = intervalSubtitols(d, "9:16")!;
    const ev = ass.split("\n").find((l) => l.startsWith("Dialogue:") && l.includes(",Sub,"))!;
    expect(ev).toContain(`,${Math.round(iv.esquerra)},${Math.round(1080 - iv.dreta)},0,,`);
    expect(ev).toContain(`\\q1\\an5\\pos(640,960)`);
    // sense disposició: el render no canvia (compatibilitat)
    expect(generarAssV2(E, "9:16")).toContain("\\an5\\pos(540,1306)");
  });
});

describe("fotogrames clau (regles de l'inspector)", () => {
  const pip = { tipus: "clip" as const, clipId: "cC" };
  const amb = (e: Edicio) => {
    const x = clona(e);
    (trobaClip(x, "cC")!.clip as ClipVideo).keyframes = { x: [{ t: 0, v: 0.72, interp: "lineal" }, { t: 2, v: 0.5, interp: "lineal" }] };
    return x;
  };
  const c0 = { cx: 700, cy: 400, w: 300, h: 200, rot: 0 };

  it("sense animació: valor base (o el del format si en té)", () => {
    const e = aplicaCaixaVisor(E, pip, { c0, c1: { ...c0, cx: 808 } }, ctx(4));
    expect(clip<ClipVideo>(e, "cC").transform.x).toBeCloseTo(0.82);
    expect(clip<ClipVideo>(e, "cC").keyframes?.x).toBeUndefined();
    const e2 = aplicaCaixaVisor(E, pip, { c0, c1: { ...c0, cx: 892 } }, ctx(4, "16:9"));
    expect(clip<ClipVideo>(e2, "cC").transformPerFormat?.["16:9"]?.x).toBeCloseTo(0.9);
    expect(clip<ClipVideo>(e2, "cC").transform.x).toBe(0.72);
  });

  it("amb animació: crea el fotograma clau al capçal o actualitza el que hi ha", () => {
    const e0 = amb(E);
    const nou = aplicaCaixaVisor(e0, pip, { c0, c1: { ...c0, cx: 808 } }, ctx(3 + 1));
    const kx = clip<ClipVideo>(nou, "cC").keyframes!.x;
    expect(kx.map((k) => k.t)).toEqual([0, 1, 2]);
    // al capçal (t = 1) el valor era 0,61; +108 px de 1080 = +0,1
    expect(kx[1].v).toBeCloseTo(0.71);
    const act = aplicaCaixaVisor(e0, pip, { c0, c1: { ...c0, cx: 808 } }, ctx(3 + 2));
    expect(clip<ClipVideo>(act, "cC").keyframes!.x.map((k) => [k.t, k.v])).toEqual([[0, 0.72], [2, 0.6]]);
    // moure no crea fotogrames clau d'escala ni de rotació
    expect(clip<ClipVideo>(act, "cC").keyframes!.escala).toBeUndefined();
  });

  it("escala uniforme des d'una cantonada: escala × factor i centre desplaçat", () => {
    const e = aplicaCaixaVisor(E, pip, { c0, c1: redimensionaCaixa(c0, "se", 150, 100, { proporcio: true, desDelCentre: false }) }, ctx(4));
    const c = clip<ClipVideo>(e, "cC");
    expect(c.transform.escala).toBeCloseTo(0.45 * 1.5);
    expect(c.transform.x).toBeCloseTo(0.72 + 75 / 1080, 3);
  });

  it("text amb l'escala animada: fotograma clau d'escala (la font no canvia); rotació animada: fotograma clau", () => {
    const e0 = clona(E);
    (trobaClip(e0, "tx2")!.clip as ClipText).keyframes = { ...(trobaClip(e0, "tx2")!.clip as ClipText).keyframes, escala: [{ t: 0, v: 1, interp: "lineal" }] };
    const el = { tipus: "clip" as const, clipId: "tx2" };
    const e1 = aplicaCaixaVisor(e0, el, { c0: C0, c1: { ...C0, w: 400, h: 200 }, nansa: "se" }, ctx(8.5));
    const t1 = clip<ClipText>(e1, "tx2");
    expect(t1.estil.mida).toBe(70);
    expect(t1.keyframes!.escala.find((k) => Math.abs(k.t - 0.5) < 0.01)?.v).toBe(2);
    const e2 = aplicaCaixaVisor(E, el, { c0: C0, c1: { ...C0, rot: 30 } }, ctx(8.5));
    const rot0 = valorsElement(E, el, ctx(8.5))!.rotacio!;
    expect(clip<ClipText>(e2, "tx2").keyframes!.rotacio.find((k) => Math.abs(k.t - 0.5) < 0.01)?.v).toBeCloseTo(rot0 + 30, 1);
  });
});

describe("rètols, logo, formes i enquadre", () => {
  it("rètol: posició (cantonada inferior esquerra) i escala per format, amb les mides al render", () => {
    const el = { tipus: "clip" as const, clipId: "rt1" };
    const c0 = { cx: 300, cy: 1000, w: 480, h: 120, rot: 0 };
    const e = aplicaCaixaVisor(E, el, { c0, c1: redimensionaCaixa(c0, "ne", 240, -60, { proporcio: true, desDelCentre: false }) }, ctx(1));
    const r = clip<ClipRetol>(e, "rt1");
    expect(r.escala?.["9:16"]).toBe(1.5);
    expect(r.posicio["9:16"]).toEqual({ x: 0.06, y: 0.56 });
    expect(r.posicio["16:9"]).toEqual({ x: 0.06, y: 0.9 });
    const ass = generarAssV2(e, "9:16");
    const fsNom = (a: string) => Number(/Retol\w+,,0,0,0,,\{[^}]*\}\{\\fn[^\\]+\\b\d+\\fs([\d.]+)/.exec(a)![1]);
    expect(fsNom(ass) / fsNom(generarAssV2(E, "9:16"))).toBeCloseTo(1.5, 1);
    // farciment de la caixa escalat (\bord) només si l'escala no és 1
    expect(ass).toMatch(/\\an1\\pos\(\d+,\d+\)\\bord\d/);
    expect(generarAssV2(E, "9:16")).not.toMatch(/\\an1\\pos\(\d+,\d+\)\\bord\d/);
    const m = mouElementVisor(E, el, 10.8, -19.2, ctx(1));
    expect(clip<ClipRetol>(m, "rt1").posicio["9:16"]).toEqual({ x: 0.07, y: 0.55 });
  });

  it("logo: posició i escala a l'edició, que l'escena fa servir", () => {
    const el = { tipus: "logo" as const };
    const c0 = { cx: 0.86 * 1080, cy: 0.07 * 1920, w: 180, h: 90, rot: 0 };
    const e = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, cx: c0.cx - 108, w: 360, h: 180 }, nansa: "se" }, ctx(1));
    expect(e.marca.logoPosicio?.["9:16"]).toEqual({ x: 0.76, y: 0.07, escala: 2 });
    expect(posicioLogo(E, MARCA, "9:16")).toEqual(MARCA.logoPosicio["9:16"]);
    const esc = avaluaEscena(e, 1, "9:16", RECURSOS, { marca: MARCA });
    if (esc.logo) expect(esc.logo.desti.cx).toBeCloseTo(0.76 * 1080);
  });

  it("forma (capa amb mida): vores lliures canvien props.w/h; Maj (proporció) totes dues", () => {
    const e0 = clona(E);
    const forma: ClipCapa = {
      id: "fm1",
      tipus: "capa",
      capa: "forma",
      inici: 0,
      durada: 5,
      transform: { x: 0.5, y: 0.5, escala: 1, rotacio: 0, opacitat: 1, retall: { dalt: 0, baix: 0, esquerra: 0, dreta: 0 }, mirallH: false, mirallV: false },
      props: { forma: "rectangle", w: 600, h: 200, farciment: "#FACC15", opacitatFarciment: 1, contorn: null, gruix: 0, radi: 16 },
    };
    (e0.pistes.find((p) => p.tipus === "grafics")!.clips as unknown as ClipCapa[]).push(forma);
    const el = { tipus: "clip" as const, clipId: "fm1" };
    expect(modeElement(e0, el, "9:16")).toBe("capa-mida");
    expect(capacitatsElement("capa-mida").proporcio).toBe(false);
    const c0 = { cx: 540, cy: 960, w: 600, h: 200, rot: 0 };
    const e1 = aplicaCaixaVisor(e0, el, { c0, c1: redimensionaCaixa(c0, "e", 150, 0, { proporcio: false, desDelCentre: false }), nansa: "e" }, ctx(1));
    const p = clip<ClipCapa>(e1, "fm1").props as { w: number; h: number };
    expect([p.w, p.h]).toEqual([750, 200]);
    expect(clip<ClipCapa>(e1, "fm1").transform.escala).toBe(1);
    expect(clip<ClipCapa>(e1, "fm1").transform.x).toBeCloseTo(0.5 + 75 / 1080, 3);
  });

  it("principal amb encaix «retall»: moure reenquadra i escalar fa zoom", () => {
    const el = { tipus: "clip" as const, clipId: "cA" };
    const enc = { origenW: 608, origenH: 1080, sw: 1920, sh: 1080 };
    expect(modeElement(E, el, "9:16", { fontEncaix: true })).toBe("encaix");
    const c0 = { cx: 540, cy: 960, w: 1080, h: 1920, rot: 0 };
    const cx0 = clip<ClipVideo>(E, "cA").encaix?.["9:16"]?.cx ?? 0.5;
    const e1 = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, cx: 540 + 108 } }, ctx(1, "9:16", { encaix: enc }));
    expect(clip<ClipVideo>(e1, "cA").encaix?.["9:16"]?.cx).toBeCloseTo(cx0 - (0.1 * 608) / 1920, 3);
    const e2 = aplicaCaixaVisor(E, el, { c0, c1: { ...c0, w: 1080 * 1.2, h: 1920 * 1.2 } }, ctx(1, "9:16", { encaix: enc }));
    expect(clip<ClipVideo>(e2, "cA").encaix?.["9:16"]?.zoom).toBeCloseTo((clip<ClipVideo>(E, "cA").encaix?.["9:16"]?.zoom ?? 1) * 1.2, 2);
  });
});

describe("camps numèrics, indicador i model", () => {
  it("fixaValorElement fa el mateix que el visor", () => {
    const e = fixaValorElement(E, { tipus: "subtitols" }, "mida", 90, ctx(1));
    expect(e.subtitols.disposicio?.["9:16"]?.mida).toBe(90);
    const e2 = fixaValorElement(e, { tipus: "subtitols" }, "ampladaMax", null, ctx(1));
    expect(e2.subtitols.disposicio?.["9:16"]?.ampladaMax).toBeUndefined();
    const t = fixaValorElement(E, { tipus: "clip", clipId: "tx1" }, "mida", 140, ctx(1));
    expect(clip<ClipText>(t, "tx1").estil.mida).toBe(140);
    expect(clip<ClipText>(t, "tx1").ampladaMax).toBe(0.86);
    const v = valorsElement(t, { tipus: "clip", clipId: "tx1" }, ctx(1))!;
    expect(v.mida).toBe(140);
  });

  it("indicador amb valors visibles", () => {
    expect(textIndicador("text", { x: 0.5, y: 0.5, mida: 72, ampladaMax: 0.8 }, "escala", "9:16", "se")).toBe("72 px · 54 pt");
    expect(textIndicador("subtitols", { x: 0.5, y: 0.5, mida: 72, ampladaMax: 0.8 }, "escala", "9:16", "e")).toBe("amplada 80 %");
    expect(textIndicador("transform", { x: 0.5, y: 0.25, escala: 1.2 }, "mou", "9:16")).toBe("X 540 · Y 480 px");
    expect(textIndicador("transform", { x: 0.5, y: 0.25, escala: 1.2 }, "escala", "9:16")).toBe("120 %");
    expect(textIndicador("transform", { x: 0.5, y: 0.25, rotacio: -12.34 }, "rota", "9:16")).toBe("-12.3°");
  });

  it("l'esquema accepta i conserva els camps nous", () => {
    const e = clona(E);
    e.subtitols.disposicio = { "9:16": { x: 0.4, mida: 80, ampladaMax: 0.7 } };
    (trobaClip(e, "rt1")!.clip as ClipRetol).escala = { "9:16": 1.4 };
    e.marca = { ...e.marca, logoPosicio: { "9:16": { x: 0.8, y: 0.1, escala: 1.3 } } };
    const p = parseEdicio(e);
    expect(p.subtitols.disposicio).toEqual({ "9:16": { x: 0.4, mida: 80, ampladaMax: 0.7 } });
    expect((trobaClip(p, "rt1")!.clip as ClipRetol).escala).toEqual({ "9:16": 1.4 });
    expect(p.marca.logoPosicio).toEqual({ "9:16": { x: 0.8, y: 0.1, escala: 1.3 } });
    e.subtitols.disposicio = { "9:16": { mida: 999 } };
    expect(() => parseEdicio(e)).toThrow();
  });
});
