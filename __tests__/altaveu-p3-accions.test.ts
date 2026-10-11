/**
 * Altaveu v3 · P3 (moviment i muntatge): reducers purs de
 * lib/altaveu/accions/{muntatge,sequencies}.ts i utilitats de lib/altaveu/muntatge.
 */

import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import { insereixClip, mouClip, pistaPerClip } from "@/lib/altaveu/accions-edicio";
import {
  EASINGS_PREDEFINITS,
  agrupaClips,
  alternaEstatPista,
  alternaRevers,
  aplicaPantallaDividida,
  congelaAmbZoom,
  creaSeguiment,
  desagrupaClips,
  desenllacaClips,
  editaTresPunts,
  eliminaSeguiment,
  enllacaClips,
  insereixAmbRipple,
  membresGrup,
  mouNodeCami,
  mouPuntRampa,
  posaCamiClip,
  posaEasingKeyframe,
  posaNansaCami,
  posaPuntSeguiment,
  posaRampa,
  reemplacaClip,
  resolTresPunts,
  separaAudio,
  slideClipMuntatge,
  sobreescriuClip,
  soloExclusiu,
  tallJL,
  vinculaMascaraSeguiment,
  vinculaSeguiment,
} from "@/lib/altaveu/accions/muntatge";
import { desaVistaAmbSequencies, desniar, niaSeleccio, usosSequencia } from "@/lib/altaveu/accions/sequencies";
import { migrarV2aV3, parseEdicio, type Clip, pistaPrincipal, transformDefecte, trobaClip, trobaSequencia, vistaSequencia, type ClipAudio, type ClipSequencia, type ClipText, type ClipVideo, type Edicio, type EdicioV2, type PistaGrafics } from "@/lib/altaveu/edicio";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { aplicaCamins } from "@/lib/altaveu/expansors/cami";
import { aplicaSeguiments } from "@/lib/altaveu/expansors/seguiment";
import { aplanaPerMitjans } from "@/lib/altaveu/muntatge/aplana";
import { keyframesDeCami, nodesCami, puntCami } from "@/lib/altaveu/muntatge/cami";
import { PLANTILLES_DIVIDIDA, caixesAmbSeparacio } from "@/lib/altaveu/muntatge/dividida";
import { exprSetptsRampa, normalitzaRampa, tramsRampa, velocitatInstantania } from "@/lib/altaveu/muntatge/rampa";
import { puntSeguiment } from "@/lib/altaveu/muntatge/seguiment";
import { avaluaKeyframes, duradaClip, duradaProjecte, fiClip, tLiniaDe, tRecursDe } from "@/lib/altaveu/temps";

const E = migrarV2aV3(fixture as unknown as EdicioV2);
const limits = (id: string) => ({ rA: { inici: 1820, fi: 1880 }, rB: { inici: 1000, fi: 1020 }, rC: { inici: 0, fi: 60 }, rF: { inici: 0, fi: 30 }, rE: { inici: 0, fi: 30 } })[id] ?? null;
const valida = (e: Edicio) => expect(() => parseEdicio(JSON.parse(JSON.stringify(e)))).not.toThrow();

describe("C1 · rampes de velocitat", () => {
  it("normalitza, posa la rampa i el mapatge segueix temps.ts; velocitat constant a 1", () => {
    expect(normalitzaRampa([{ p: 0.5, v: 20 }, { p: 0.2, v: 0.01 }])).toEqual([{ p: 0, v: 0.1 }, { p: 0.2, v: 0.1 }, { p: 0.5, v: 10 }, { p: 1, v: 10 }]);
    const e = posaRampa(E, "cA", [{ p: 0, v: 1 }, { p: 1, v: 3 }]);
    const c = trobaClip(e, "cA")!.clip as ClipVideo;
    expect(c.rampa).toHaveLength(2);
    expect(c.velocitat).toBe(1);
    // ∫ dp / (1 + 2p) = ln(3)/2 ≈ 0,549 del tram (8,5 s)
    expect(duradaClip(c)).toBeCloseTo((8.5 * Math.log(3)) / 2, 2);
    expect(posaRampa(e, "cA", c.rampa!)).toBe(e);
    valida(e);
    const e2 = mouPuntRampa(e, "cA", 1, { v: 1 });
    expect(duradaClip(trobaClip(e2, "cA")!.clip)).toBeCloseTo(8.5, 2);
  });
  it("trams i expressió de setpts coherents amb tLiniaDe", () => {
    const rampa = [{ p: 0, v: 0.5 }, { p: 0.5, v: 2 }, { p: 1, v: 1 }];
    const trams = tramsRampa(rampa, 16);
    expect(trams[0].pa).toBe(0);
    expect(trams.at(-1)!.pb).toBe(1);
    const expr = exprSetptsRampa(rampa, 10);
    const avalua = (T: number) => Function("T", `const lt=(a,b)=>a<b?1:0; const iff=(c,a,b)=>c?a:b; return ${expr.replace(/if\(/g, "iff(")};`)(T) as number;
    const clip = { tipus: "video", inici: 0, entrada: 0, sortida: 10, velocitat: 1, rampa } as unknown as ClipVideo;
    for (const tr of [1, 3.3, 7, 9.9]) expect(avalua(tr)).toBeCloseTo(tLiniaDe(clip, tr), 1);
    expect(velocitatInstantania(clip, tLiniaDe(clip, 5))).toBeCloseTo(2, 1);
  });
  it("C2 · revers: limitat a 60 s de material i inverteix el mapatge", () => {
    const e = alternaRevers(E, "cA");
    const c = trobaClip(e, "cA")!.clip as ClipVideo;
    expect(c.revers).toBe(true);
    expect(tRecursDe(c, 0)).toBeCloseTo(1840.5);
    const llarg = { ...E, pistes: E.pistes.map((p) => (p.id === "pV2" ? { ...p, clips: p.clips.map((x) => ({ ...x, sortida: 120 })) } : p)) } as Edicio;
    expect(alternaRevers(llarg, "cC")).toBe(llarg);
  });
});

describe("C3 · eines de muntatge", () => {
  it("slide: el clip no canvia i els veïns l'absorbeixen", () => {
    const abans = trobaClip(E, "cB")!.clip as ClipVideo;
    const e = slideClipMuntatge(E, "cB", 1, { limits });
    const b = trobaClip(e, "cB")!.clip as ClipVideo;
    expect(b.entrada).toBe(abans.entrada);
    expect(b.inici).toBeCloseTo(abans.inici + 1);
    expect(duradaProjecte(e)).toBeCloseTo(duradaProjecte(E));
  });
  it("reemplaça conservant durada i efectes", () => {
    const e0 = { ...E } as Edicio;
    const r = reemplacaClip(e0, "cA", { recursId: "rC", tipus: "VIDEO", entrada: 10 }, { limits });
    const c = trobaClip(r.e, "cA")!.clip as ClipVideo;
    expect(r.motiu).toBeNull();
    expect(c.recursId).toBe("rC");
    expect(c.sortida - c.entrada).toBeCloseTo(8.5);
    expect(c.efectes).toEqual((trobaClip(E, "cA")!.clip as ClipVideo).efectes);
    expect(reemplacaClip(E, "cA", { recursId: "rD", tipus: "IMATGE" }).motiu).toBeTruthy();
  });
  it("3 i 4 punts", () => {
    expect(resolTresPunts({ font: { recursId: "rC", in: 10 }, seq: { in: 2, out: 5 } }, { capcal: 0, limitsFont: { inici: 0, fi: 60 } })).toMatchObject({ t: 2, entrada: 10, sortida: 13, punts: 3 });
    expect(resolTresPunts({ font: { recursId: "rC", in: 10, out: 14 }, seq: { out: 20 } }, { capcal: 0, limitsFont: null })).toMatchObject({ t: 16, entrada: 10, sortida: 14 });
    expect(resolTresPunts({ font: { recursId: "rC", in: 10, out: 14 }, seq: { in: 0, out: 2 } }, { capcal: 0, limitsFont: null })).toMatchObject({ velocitat: 2, punts: 4 });
    expect(resolTresPunts({ font: { recursId: "rC", in: 10, out: 14 }, seq: { in: 0, out: 2 } }, { capcal: 0, limitsFont: null, ajust4: "retalla" })).toMatchObject({ velocitat: 1, sortida: 12 });
    expect("error" in resolTresPunts({ font: { recursId: "rC", in: 10, out: 50 }, seq: { in: 0, out: 1 } }, { capcal: 0, limitsFont: null })).toBe(true);
  });
  it("insert (,) fa ripple i overwrite (.) no allarga la principal", () => {
    const rC = { id: "rC", tipus: "VIDEO" as const, durada: 60, origenInici: 0, origenFi: 60, fitxerOffset: 0 };
    const d0 = duradaProjecte(E);
    const ins = editaTresPunts(E, rC, { font: { recursId: "rC", in: 10, out: 12 } }, { mode: "insert", pistaId: null, capcal: 4, limits });
    expect(ins.clipId).toBeTruthy();
    expect(duradaProjecte(ins.e)).toBeCloseTo(d0 + 2, 2);
    expect(trobaClip(ins.e, ins.clipId!)!.clip.inici).toBeCloseTo(4);
    valida(ins.e);
    const ov = editaTresPunts(E, rC, { font: { recursId: "rC", in: 10, out: 12 } }, { mode: "overwrite", pistaId: null, capcal: 4, limits });
    expect(duradaProjecte(ov.e)).toBeCloseTo(d0, 2);
    expect(trobaClip(ov.e, ov.clipId!)!.clip.inici).toBeCloseTo(4);
    // A una pista lliure: overwrite talla el que hi havia
    const clip = { ...(trobaClip(E, "cC")!.clip as ClipVideo), id: "nou", entrada: 0, sortida: 1 };
    const e2 = sobreescriuClip(E, clip, { pistaId: "pV2", t: 4 });
    const pV2 = e2.pistes.find((p) => p.id === "pV2")!;
    expect(pV2.clips.map((x) => [x.id, x.inici])).toContainEqual(["nou", 4]);
    const e3 = insereixAmbRipple(E, clip, { pistaId: "pV2", t: 4 });
    expect(Math.max(...e3.pistes.find((p) => p.id === "pV2")!.clips.map((x) => fiClip(x)))).toBeCloseTo(9);
  });
});

describe("C4 · seqüències niades", () => {
  it("nia la selecció (principal + superposició) i desnia", () => {
    const r = niaSeleccio(E, ["cA", "cB", "cC"], "Inici");
    expect(r.sequenciaId).toBeTruthy();
    const e = r.e;
    valida(e);
    const pp = pistaPrincipal(e)!;
    expect(pp.clips[0].tipus).toBe("sequencia");
    const niat = pp.clips[0] as ClipSequencia;
    expect(niat.sortida).toBeCloseTo(fiClip(trobaClip(E, "cB")!.clip));
    expect(duradaProjecte(e)).toBeCloseTo(duradaProjecte(E), 2);
    const q = trobaSequencia(e, r.sequenciaId!)!;
    expect(q.tipus).toBe("niada");
    expect(vistaSequencia(e, q.id).pistes.flatMap((p) => p.clips.map((x) => x.id)).sort()).toEqual(["cA", "cB", "cC"]);
    expect(usosSequencia(e, q.id)).toHaveLength(1);
    const d = desniar(e, niat.id);
    expect(d.nous).toHaveLength(3);
    expect(duradaProjecte(d.e)).toBeCloseTo(duradaProjecte(E), 2);
    valida(d.e);
  });
  it("la lent de l'editor conserva les seqüències creades des d'una vista", () => {
    const r = niaSeleccio(E, ["cA", "cB"]);
    const id = r.sequenciaId!;
    const vista = vistaSequencia(r.e, id);
    const nova = niaSeleccio(vista, ["cA"]);
    const desat = desaVistaAmbSequencies(r.e, id, vista, nova.e);
    expect(desat.sequencies).toHaveLength(2);
    expect(trobaSequencia(desat, id)!.pistes[0].clips[0].tipus).toBe("sequencia");
  });
  it("pistaPerClip: seqüència i multicàmera van a pistes de vídeo (principal i superposició)", () => {
    expect(pistaPerClip({ tipus: "sequencia" })).toBe("video");
    expect(pistaPerClip({ tipus: "multicam" })).toBe("video");
    const r = niaSeleccio(E, ["cC"]);
    const niat = r.e.pistes.flatMap((p) => p.clips as Clip[]).find((x) => x.tipus === "sequencia")!;
    const e2 = mouClip(r.e, niat.id, { pistaId: pistaPrincipal(r.e)!.id, t: 0 });
    expect(pistaPrincipal(e2)!.clips.some((x) => x.id === niat.id)).toBe(true);
    const e3 = insereixClip(r.e, { ...niat, id: "copia" }, { pistaId: "pV2", t: 30 });
    expect(e3.pistes.find((p) => p.id === "pV2")!.clips.some((x) => x.id === "copia")).toBe(true);
  });
  it("edició de mitjans: els clips de la niada es traslladen a la línia de fora", () => {
    const r = niaSeleccio(E, ["cA", "cB"]);
    const pla = aplanaPerMitjans(r.e);
    const a = pla.pistes.flatMap((p) => p.clips as Clip[]).find((x) => x.id === "cA") as ClipVideo;
    expect(a).toBeTruthy();
    expect(tRecursDe(a, 2)).toBeCloseTo(tRecursDe(trobaClip(E, "cA")!.clip as ClipVideo, 2));
    expect(aplanaPerMitjans(E)).toBe(E);
  });
});

describe("C5 · seguiment manual assistit", () => {
  it("punts, interpolació i vincle d'un text i d'una màscara", () => {
    let e: Edicio = E;
    const r = creaSeguiment(e, "cA");
    e = r.e;
    e = posaPuntSeguiment(e, r.id!, 0, 0.2, 0.3);
    e = posaPuntSeguiment(e, r.id!, 2, 0.6, 0.5);
    const s = e.seguiments![0];
    expect(puntSeguiment(s, 1)).toMatchObject({ x: 0.4, y: 0.4 });
    const tx = (e.pistes.find((p) => p.id === "pT2") as PistaGrafics).clips[0] as ClipText;
    e = vinculaSeguiment(e, tx.id, r.id!, { tLinia: 0 });
    const exp = aplicaSeguiments(e);
    const t2 = trobaClip(exp, tx.id)!.clip as ClipText;
    expect(avaluaKeyframes(t2.keyframes?.x, 1, 0)).toBeCloseTo(0.4 + (tx.transform.x - 0.2), 3);
    // màscara d'un vídeo
    const ambMascara = { ...e, pistes: e.pistes.map((p) => (p.id === "pV2" ? { ...p, clips: p.clips.map((x) => ({ ...x, mascares: [{ id: "m1", forma: "rectangle", cx: 0.5, cy: 0.5, w: 0.2, h: 0.2, rotacio: 0, ploma: 0, efecte: "difuminat", intensitat: 10, invertida: false }] })) } : p)) } as Edicio;
    const e2 = vinculaMascaraSeguiment(ambMascara, "cC", "m1", r.id!, { tLinia: 3 });
    const kf = trobaClip(aplicaSeguiments(e2), "cC")!.clip.keyframes!;
    expect(kf["mask:m1:cx"]).toBeTruthy();
    valida(e2);
    expect(expandeixEdicio(e2, { ambit: "render", recursos: new Map() })).not.toBe(e2);
    const sense = eliminaSeguiment(e2, r.id!);
    expect(sense.seguiments).toBeUndefined();
    expect(trobaClip(sense, "cC")!.clip.ext).toBeUndefined();
  });
});

describe("C6 · easing Bézier i C7 · camins", () => {
  it("posa una corba Bézier al fotograma clau", () => {
    const e0 = { ...E, pistes: E.pistes.map((p) => (p.id === "pV2" ? { ...p, clips: p.clips.map((x) => ({ ...x, keyframes: { x: [{ t: 0, v: 0.2, interp: "lineal" }, { t: 2, v: 0.8, interp: "lineal" }], y: [{ t: 0, v: 0.2, interp: "lineal" }, { t: 1, v: 0.7, interp: "lineal" }, { t: 2, v: 0.2, interp: "lineal" }] } })) } : p)) } as Edicio;
    const ease = EASINGS_PREDEFINITS.find((x) => x.id === "ease-in-out")!.bezier;
    const e = posaEasingKeyframe(e0, "cC", "x", 0, ease);
    const k = trobaClip(e, "cC")!.clip.keyframes!.x[0];
    expect(k).toMatchObject({ interp: "bezier", bezier: ease });
    expect(avaluaKeyframes(trobaClip(e, "cC")!.clip.keyframes!.x, 0.5, 0)).toBeLessThan(0.35);
    // Camí corb: 3 nodes → fotogrames clau densos que passen pels nodes
    const ec = posaNansaCami(posaCamiClip(e, "cC", "corba"), "cC", 1, { sor: [0.1, 0] });
    const clip = trobaClip(ec, "cC")!.clip as ClipVideo;
    const nodes = nodesCami(clip);
    expect(nodes).toHaveLength(3);
    expect(nodes[1].ent[0]).toBeCloseTo(-0.1);
    expect(nodes[1].ent[1]).toBeCloseTo(0);
    const kfs = keyframesDeCami(clip)!;
    expect(kfs.x.length).toBeGreaterThan(8);
    expect(avaluaKeyframes(kfs.y, 1, 0)).toBeCloseTo(0.7, 3);
    const exp = aplicaCamins(ec);
    expect(avaluaKeyframes(trobaClip(exp, "cC")!.clip.keyframes!.x, 1.2, 0)).toBeCloseTo(puntCami(nodes, 1.2).x, 2);
    expect(aplicaCamins(E)).toBe(E);
    const mogut = mouNodeCami(ec, "cC", 1, 0.3, 0.9);
    expect(avaluaKeyframes(trobaClip(mogut, "cC")!.clip.keyframes!.y, 1, 0)).toBeCloseTo(0.9);
    valida(mogut);
  });
});

describe("C8 · enllaços i talls J/L · C9 · grups i pistes", () => {
  it("separa l'àudio, enllaça i fa un tall L com a roll de l'àudio", () => {
    const s = separaAudio(E, "cA");
    expect(s.audioId).toBeTruthy();
    const v = trobaClip(s.e, "cA")!.clip as ClipVideo;
    const a = trobaClip(s.e, s.audioId!)!.clip as ClipAudio;
    expect(v.audio.silenciat).toBe(true);
    expect(a.grupId).toBe(v.grupId);
    const l = tallJL(E, "cA", "fi", 0.5, { limits });
    const aA = l.pistes.flatMap((p) => p.clips as Clip[]).find((x) => x.tipus === "audio" && x.grupId === trobaClip(l, "cA")!.clip.grupId) as ClipAudio;
    expect(fiClip(aA)).toBeCloseTo(fiClip(trobaClip(l, "cA")!.clip) + 0.5, 2);
    // el veí (cB) també té l'àudio separat; amb la fosa entre cA i cB es solapen i van a pistes diferents
    const aB = l.pistes.flatMap((p) => p.clips as Clip[]).find((x) => x.tipus === "audio" && x.grupId === trobaClip(l, "cB")!.clip.grupId) as ClipAudio;
    expect(aB.inici).toBeCloseTo(trobaClip(l, "cB")!.clip.inici, 2);
    valida(l);
    const d = desenllacaClips(s.e, ["cA"]);
    expect(trobaClip(d, s.audioId!)!.clip.grupId).toBeNull();
    expect(enllacaClips(d, ["cA", s.audioId!])).not.toBe(d);
  });
  it("agrupa, desagrupa i estats de pista (solo exclusiu)", () => {
    const g = agrupaClips(E, ["cC", "tx1"]);
    expect(membresGrup(g.e, "cC").sort()).toEqual(["cC", "tx1"]);
    valida(g.e);
    expect(desagrupaClips(g.e, ["tx1"]).grups).toBeUndefined();
    const e = alternaEstatPista(E, "pV2", "solo");
    expect(e.pistes.find((p) => p.id === "pV2")!.solo).toBe(true);
    const ex = soloExclusiu(e, "pV1");
    expect(ex.pistes.filter((p) => p.solo).map((p) => p.id)).toEqual(["pV1"]);
    expect(alternaEstatPista(E, "pA1", "silenciada").pistes.find((p) => p.id === "pA1")!.silenciada).toBe(true);
  });
});

describe("C13 · congelat amb zoom · C14 · pantalla dividida", () => {
  it("congela amb zoom cap al punt i afegeix un destacat animat", () => {
    const r = congelaAmbZoom(E, "cA", 4, { format: "9:16", durada: 3, zoom: 2, punt: { x: 0.6, y: 0.4 }, destacat: { forma: "cercle" } });
    expect(r.fotogramaId).toBeTruthy();
    expect(r.destacatId).toBeTruthy();
    const f = trobaClip(r.e, r.fotogramaId!)!.clip;
    expect(f.tipus).toBe("fotograma");
    expect(avaluaKeyframes(f.keyframes!.escala, 3, 1)).toBeCloseTo(2);
    expect(avaluaKeyframes(f.keyframes!.x, 3, 0)).toBeCloseTo(0.3);
    expect(duradaProjecte(r.e)).toBeCloseTo(duradaProjecte(E) + 3, 2);
    valida(r.e);
  });
  it("plantilles de 2/3/4 panells amb separació, vora i entrada animada", () => {
    expect(PLANTILLES_DIVIDIDA.map((p) => p.panells)).toEqual(expect.arrayContaining([2, 3, 4]));
    const q = caixesAmbSeparacio(PLANTILLES_DIVIDIDA.find((p) => p.id === "4-quadricula")!, "16:9", 20, 10);
    expect(q[0].w * 1920).toBeCloseTo(960 - 10 - 10);
    const e0 = insereixClip(E, { ...(trobaClip(E, "cC")!.clip as ClipVideo), id: "cZ", transform: transformDefecte() }, { pistaId: null, t: 3 });
    const e = aplicaPantallaDividida(e0, ["cA", "cC", "cZ"], "3-gran-dalt", () => ({ w: 1920, h: 1080 }), { format: "9:16", separacio: 12, vora: { gruix: 6, color: "#FFFFFF", radi: 20 }, animacio: 0.5 });
    const cs = ["cA", "cC", "cZ"].map((id) => trobaClip(e, id)!);
    expect(new Set(cs.map((x) => x.pista.id)).size).toBe(3);
    expect(cs.every((x) => x.clip.inici === cs[0].clip.inici)).toBe(true);
    expect((cs[1].clip as ClipVideo).vora).toMatchObject({ gruix: 6 });
    expect(cs[1].clip.keyframes?.["vora:gruix"]).toHaveLength(2);
    valida(e);
  });
});
