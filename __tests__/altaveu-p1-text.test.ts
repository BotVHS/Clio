/**
 * Altaveu v3 · P1 — edició per text (A1-A8): treure trams, esborrar paraules,
 * reordenar frases, silencis, crosses, correccions, SRT/VTT, cerca, cites i
 * avisos de manipulació.
 */

import { describe, expect, it } from "vitest";
import type { SegmentContext } from "@/lib/altaveu/base";
import {
  corregeixLinia,
  eliminaParaules,
  importaSubtitols,
  marcaCorreccions,
  mouFrase,
  muntaCites,
  posaCrosses,
  posaTransparencia,
  reordenaFrases,
  retallaKeyframes,
  separaFrase,
  tramsDeCrosses,
  tramsDeSilencis,
  treuCrosses,
  treuSilencis,
  treuTrams,
} from "@/lib/altaveu/accions";
import { clauRender, edicioPerDefecte, edicioV3Schema, pistaPrincipal, vistaSequencia, type ClipText, type ClipVideo, type Edicio, type PistaGrafics } from "@/lib/altaveu/edicio";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { duradaClip, duradaProjecte } from "@/lib/altaveu/temps";
import { cercaEnSegments, patroPrefiltre } from "@/lib/altaveu/text/cerca";
import { aplicaCorreccioASegments, correccionsPerProposar, liniaCorregida } from "@/lib/altaveu/text/correccions";
import { detectaCrosses, llistaCrosses } from "@/lib/altaveu/text/crosses";
import { avisosManipulacio, tallsAmbSalt } from "@/lib/altaveu/text/manipulacio";
import { documentDeText, frasesDe, paraulesDeSegments, paraulesDelClip, tramsDeParaules } from "@/lib/altaveu/text/paraules";
import { detectaSilencis, picADb } from "@/lib/altaveu/text/silencis";
import { cuesDelClip, generaSrt, generaVtt, liniesDeCues, parseSubtitols } from "@/lib/altaveu/text/srt";

// Transcripció sintètica (temps del recurs: el ple comença a 100 s)
function seg(idx: number, start: number, mots: string, parlant = "r1"): SegmentContext {
  const ws = mots.split(" ");
  const d = 0.4;
  return { idx, start, end: start + ws.length * d, text: mots, speaker: "Regidor", regidorId: parlant, paraules: ws.map((w, i) => [start + i * d, start + i * d + 0.3, w] as [number, number, string]) };
}
const SEGMENTS: SegmentContext[] = [
  seg(0, 100, "Bon dia a tothom. Eh comencem el ple."),
  seg(1, 105, "Doncs, el pressupost és clar. O sigui que votarem."),
  seg(2, 112, "Gràcies.", "r2"),
];
const TRANS = { rA: { segments: SEGMENTS } };

function edicio(): Edicio {
  return edicioPerDefecte({ tipus: "ple", recursId: "rA", inici: 100, fi: 113, format: "9:16", segments: SEGMENTS });
}
const principal = (e: Edicio) => pistaPrincipal(e)!.clips as ClipVideo[];

describe("paraules i frases", () => {
  it("paraules en ordre i frases per puntuació i parlant", () => {
    const ws = paraulesDeSegments(SEGMENTS);
    expect(ws.length).toBe(18);
    const fr = frasesDe(ws);
    expect(fr.map((f) => f.text)).toEqual(["Bon dia a tothom.", "Eh comencem el ple.", "Doncs, el pressupost és clar.", "O sigui que votarem.", "Gràcies."]);
  });
  it("trams de paraules: fins a la paraula següent que es conserva o fins als extrems", () => {
    const ws = [
      { inici: 1, fi: 1.3 },
      { inici: 1.4, fi: 1.7 },
      { inici: 2, fi: 2.3 },
    ];
    expect(tramsDeParaules({ entrada: 0.5, sortida: 3 }, ws, [1])).toEqual([[1.38, 1.96]]);
    expect(tramsDeParaules({ entrada: 0.5, sortida: 3 }, ws, [0])).toEqual([[0.5, 1.36]]);
    expect(tramsDeParaules({ entrada: 0.5, sortida: 3 }, ws, [2])).toEqual([[1.98, 3]]);
  });
});

describe("A1 · treure trams i esborrar paraules", () => {
  it("divideix el clip, conserva el primer id, tanca la principal i reparteix els subtítols", () => {
    const e = edicio();
    const c = principal(e)[0];
    const n = treuTrams(e, { [c.id]: [[104, 105]] });
    const cs = principal(n);
    expect(cs.length).toBe(2);
    expect(cs[0].id).toBe(c.id);
    expect([cs[0].entrada, cs[0].sortida, cs[1].entrada, cs[1].sortida]).toEqual([100, 104, 105, 113]);
    expect(cs[1].inici).toBe(4);
    expect(duradaProjecte(n)).toBeCloseTo(12, 3);
    expect(n.subtitols.linies.every((l) => cs.some((x) => x.id === l.clipId))).toBe(true);
    expect(n.subtitols.linies.filter((l) => l.clipId === cs[1].id).length).toBeGreaterThan(0);
    expect(edicioV3Schema.safeParse(n).success).toBe(true);
    // sense canvis → mateixa referència
    expect(treuTrams(e, { [c.id]: [[200, 201]] })).toBe(e);
  });

  it("arrossega les pistes lliures i els marcadors (o no, si es demana)", () => {
    const e = edicio();
    const c = principal(e)[0];
    e.pistes.push({ id: "pg", nom: "Text", tipus: "grafics", clips: [] });
    (e.pistes[e.pistes.length - 1] as PistaGrafics).clips = [{ id: "t1", tipus: "text", inici: 8, durada: 2, text: "Hola", funcio: "lliure", estil: e.subtitols.estil, ampladaMax: 0.8, transform: { x: 0.5, y: 0.5, escala: 1, rotacio: 0, opacitat: 1 }, animEntrada: null, animSortida: null } satisfies ClipText];
    e.marcadors.push({ id: "m1", t: 9, nom: "x", color: "#ffffff", tipus: "nota" });
    const n = treuTrams(e, { [c.id]: [[102, 104]] });
    expect((n.pistes.find((p) => p.id === "pg") as PistaGrafics).clips[0].inici).toBe(6);
    expect(n.marcadors[0].t).toBe(7);
    const m = treuTrams(e, { [c.id]: [[102, 104]] }, { arrossega: false });
    expect((m.pistes.find((p) => p.id === "pg") as PistaGrafics).clips[0].inici).toBe(8);
  });

  it("talla igual els clips enllaçats (grupId) i retalla fotogrames clau", () => {
    const e = edicio();
    const c = principal(e)[0];
    c.grupId = "g1";
    c.keyframes = { opacitat: [{ t: 0, v: 0, interp: "lineal" }, { t: 10, v: 1, interp: "lineal" }] };
    e.pistes.push({ id: "pa", nom: "Veu", tipus: "audio", rol: "veu", volum: 0, clips: [{ id: "a1", tipus: "audio", inici: 0, recursId: "rA", entrada: 100, sortida: 113, velocitat: 1, grupId: "g1", audio: { silenciat: false, volum: 0, fosaEntrada: 0, fosaSortida: 0, rol: "veu", efectes: [] } }] });
    const n = treuTrams(e, { [c.id]: [[102, 103]] });
    const audio = n.pistes.find((p) => p.id === "pa")!.clips;
    expect(audio.length).toBe(2);
    expect(audio[1].inici).toBe(2);
    expect(principal(n)[1].grupId).toBe(audio[1].grupId);
    expect(principal(n)[1].keyframes!.opacitat[0].v).toBeCloseTo(0.3, 3);
    expect(retallaKeyframes({ x: [{ t: 0, v: 0, interp: "lineal" }, { t: 4, v: 4, interp: "lineal" }] }, 1, 3)!.x).toEqual([
      { t: 0, v: 1, interp: "lineal" },
      { t: 2, v: 3, interp: "lineal" },
    ]);
  });

  it("esborra paraules des del document de text", () => {
    const e = edicio();
    const doc = documentDeText(e, TRANS);
    expect(doc[0].paraules.length).toBe(18);
    const c = doc[0].clip;
    const iEh = doc[0].paraules.findIndex((w) => w.t === "Eh");
    const n = eliminaParaules(e, { [c.id]: { paraules: doc[0].paraules, esborra: [iEh] } });
    const ws = documentDeText(n, TRANS).flatMap((d) => d.paraules.map((w) => w.t));
    expect(ws).not.toContain("Eh");
    expect(ws).toContain("comencem");
    expect(ws.length).toBe(17);
  });

  it("reordena i mou frases", () => {
    const e = edicio();
    const c = principal(e)[0];
    const s = separaFrase(e, c.id, 105, 110.6);
    expect(principal(s.e).length).toBe(3);
    const ids = principal(s.e).map((x) => x.id);
    const r = reordenaFrases(s.e, [ids[1], ids[0], ids[2]]);
    expect(principal(r).map((x) => x.id)).toEqual([ids[1], ids[0], ids[2]]);
    expect(principal(r)[0].inici).toBe(0);
    expect(reordenaFrases(r, ["x"])).toBe(r);
    const m = mouFrase(e, c.id, 105, 110.6, -1);
    expect(principal(m.e)[0].id).toBe(m.id);
    expect(principal(m.e)[0].entrada).toBe(105);
  });
});

describe("A2 · silencis", () => {
  it("detecta trams per sota del llindar amb durada mínima i marge", () => {
    const hz = 50;
    const pics = [...Array(100).fill(60), ...Array(60).fill(1), ...Array(100).fill(60), ...Array(10).fill(1), ...Array(50).fill(60)];
    expect(picADb(127)).toBe(0);
    const s = detectaSilencis({ hz, pics }, { llindarDb: -30, minDurada: 0.5, marge: 0.1 }, 100);
    expect(s).toEqual([[102.1, 103.1]]);
  });
  it("treu els silencis dels clips de la principal", () => {
    const e = edicio();
    const sil = { rA: [[104.5, 105.4]] as Array<[number, number]> };
    const trams = tramsDeSilencis(e, sil);
    expect(Object.values(trams)[0]).toEqual([[104.5, 105.4]]);
    const n = treuSilencis(e, sil);
    expect(principal(n).length).toBe(2);
    expect(duradaProjecte(n)).toBeCloseTo(13 - 0.9, 3);
  });
});

describe("A3 · crosses", () => {
  it("detecta interjeccions sempre, paraules amb sentit només aïllades, i expressions de dues paraules", () => {
    const ws = "eh. doncs, el pressupost doncs vull dir que sí".split(" ").map((t, i) => ({ t, inici: i, fi: i + 0.95 }));
    const c = detectaCrosses(ws, llistaCrosses(undefined));
    expect(c.map((x) => x.text)).toEqual(["eh.", "doncs,", "vull dir"]);
  });
  it("treu les crosses de la transcripció i fa servir la llista del projecte", () => {
    const e = edicio();
    const t = tramsDeCrosses(e, TRANS);
    expect(Object.values(t)[0].length).toBe(3);
    const n = treuCrosses(e, TRANS);
    const ws = documentDeText(n, TRANS).flatMap((d) => d.paraules.map((w) => w.t.toLowerCase()));
    expect(ws).not.toContain("eh");
    expect(ws).not.toContain("sigui");
    const p = posaCrosses(e, ["gràcies"]);
    expect(edicioV3Schema.safeParse(p).success).toBe(true);
    expect(Object.values(tramsDeCrosses(p, TRANS))[0].length).toBe(1);
  });
});

describe("A4 · correccions", () => {
  it("corregeix una línia, registra la correcció i la pot proposar", () => {
    const e = edicio();
    const l = e.subtitols.linies[0];
    const n = corregeixLinia(e, l.id, l.text.replace("tothom", "tothom!"));
    expect(n.correccions?.length).toBe(1);
    expect(n.correccions![0]).toMatchObject({ recursId: "rA", estat: "local" });
    expect(edicioV3Schema.safeParse(n).success).toBe(true);
    expect(correccionsPerProposar(n).get("rA")?.length).toBe(1);
    // tornar a l'original esborra la correcció
    expect(corregeixLinia(n, l.id, l.text).correccions).toBeUndefined();
    const m = marcaCorreccions(n, [n.correccions![0].id], "proposada", "prop1");
    expect(m.correccions![0]).toMatchObject({ estat: "proposada", propostaId: "prop1" });
    expect(liniaCorregida({ id: "x", inici: 0, fi: 1, text: "a b", paraules: [{ t: "a", inici: 0, fi: 0.4 }, { t: "b", inici: 0.5, fi: 1 }] }, "a c").paraules?.[1]).toEqual({ t: "c", inici: 0.5, fi: 1 });
  });
  it("aplica una correcció acceptada als segments", () => {
    const r = aplicaCorreccioASegments(SEGMENTS, { inici: 105, fi: 108, original: "pressupost és clar", corregit: "pressupost és clau" });
    expect(r.aplicada).toBe(true);
    expect(r.segments[1].text).toContain("és clau.");
    expect(r.segments[1].paraules?.find((p) => p[2] === "clau.")).toBeTruthy();
  });
});

describe("A5 · SRT i VTT", () => {
  const SRT = "1\n00:00:01,000 --> 00:00:02,500\n<i>Hola</i> a tots\n\n2\n00:00:03,000 --> 00:00:04,000\nAdéu\n";
  it("llegeix SRT i VTT", () => {
    expect(parseSubtitols(SRT)).toEqual([
      { inici: 1, fi: 2.5, text: "Hola a tots", parlant: null },
      { inici: 3, fi: 4, text: "Adéu", parlant: null },
    ]);
    const vtt = "WEBVTT\n\nNOTE x\n\n00:01.000 --> 00:02.000 align:start\n<v Anna>Bon dia\n";
    expect(parseSubtitols(vtt)).toEqual([{ inici: 1, fi: 2, text: "Bon dia", parlant: "Anna" }]);
  });
  it("importa a un clip (temps del recurs) i exporta el clip amb temps relatius", () => {
    const e = edicio();
    const c = principal(e)[0];
    const linies = liniesDeCues(parseSubtitols(SRT), { clip: c });
    expect(linies[0]).toMatchObject({ clipId: c.id, inici: 101, fi: 102.5 });
    const n = importaSubtitols(e, linies, { substitueix: true, clipId: c.id });
    expect(n.subtitols.linies.length).toBe(2);
    expect(edicioV3Schema.safeParse(n).success).toBe(true);
    const cues = cuesDelClip(n, c.id);
    expect(cues[0]).toEqual({ inici: 1, fi: 2.5, text: "Hola a tots" });
    expect(generaSrt(cues)).toContain("00:00:01,000 --> 00:00:02,500");
    expect(generaVtt(cues)).toMatch(/^WEBVTT\n\n00:00:01.000 --> 00:00:02.500/);
    expect(parseSubtitols(generaSrt(cues))).toHaveLength(2);
  });
});

describe("A6 · cerca per paraula", () => {
  it("troba paraules i expressions sense accents ni majúscules i en retorna la frase", () => {
    const r = cercaEnSegments(SEGMENTS, "PRESSUPOST");
    expect(r.length).toBe(1);
    expect(r[0]).toMatchObject({ inici: 105, context: "Doncs, el **pressupost** és clar." });
    expect(cercaEnSegments(SEGMENTS, "gracies")[0].context).toBe("**Gràcies.**");
    expect(cercaEnSegments(SEGMENTS, "o sigui")[0].context).toContain("**O sigui**");
    expect(cercaEnSegments(SEGMENTS, "x")).toEqual([]);
    expect(patroPrefiltre("gracies")).toBe("gr[aàá][cç][iíïì][eèé]s");
  });
});

describe("A7 · muntatge de cites", () => {
  it("crea una seqüència nova amb les frases i els subtítols", () => {
    const e = edicio();
    const r = muntaCites(e, [
      { recursId: "rA", inici: 105, fi: 107.8 },
      { recursId: "rA", inici: 100, fi: 101.5 },
    ], { nom: "Cites", transcripcions: TRANS });
    expect(r.sequenciaId).toBeTruthy();
    const v = vistaSequencia(r.e, r.sequenciaId!);
    const cs = principal(v);
    expect(cs.map((c) => c.entrada)).toEqual([104.85, 99.85]);
    expect(v.subtitols.linies.length).toBeGreaterThan(0);
    expect(v.subtitols.linies.every((l) => cs.some((c) => c.id === l.clipId))).toBe(true);
    expect(edicioV3Schema.safeParse(r.e).success).toBe(true);
    const p = muntaCites(e, [{ recursId: "rA", inici: 105, fi: 107 }], { desti: "principal" });
    expect(principal(p.e).length).toBe(2);
  });
});

describe("A8 · avisos de manipulació", () => {
  it("ordre alterat, frase tallada, velocitat i revers", () => {
    const e = edicio();
    const c = principal(e)[0];
    // [105, 106.5] talla «Doncs, el pressupost és | clar.» i va abans de [100, 105]
    const s = separaFrase(e, c.id, 105, 106.5);
    const ids = principal(s.e).map((x) => x.id);
    const r = reordenaFrases(s.e, [ids[1], ids[0], ids[2]]);
    const av = avisosManipulacio(r, TRANS);
    expect(av.some((a) => a.tipus === "ordre")).toBe(true);
    expect(av.some((a) => a.tipus === "frase-tallada")).toBe(true);
    const v = { ...r, pistes: r.pistes.map((p) => (p.tipus === "video" && p.principal ? { ...p, clips: p.clips.map((x, i) => (i === 0 ? { ...x, velocitat: 1.5 } : x)) } : p)) } as Edicio;
    expect(avisosManipulacio(v).some((a) => a.tipus === "velocitat")).toBe(true);
    expect(avisosManipulacio(e, TRANS)).toEqual([]);
  });
  it("marca els talls amb salt (expansor) i entra a la clau de render", () => {
    const e = edicio();
    const n = treuTrams(e, { [principal(e)[0].id]: [[104, 105]] });
    expect(tallsAmbSalt(n)).toEqual([4]);
    expect(expandeixEdicio(n, { ambit: "render", recursos: new Map() })).toBe(n);
    const t = posaTransparencia(n, { marcaTalls: true });
    expect(edicioV3Schema.safeParse(t).success).toBe(true);
    const x = expandeixEdicio(t, { ambit: "render", recursos: new Map() });
    const marques = x.pistes.find((p) => p.id === "p1-marca-talls") as PistaGrafics;
    expect(marques.clips.map((c) => c.inici)).toEqual([4]);
    expect(clauRender(t, "9:16", {})).not.toBe(clauRender(n, "9:16", {}));
    expect(duradaClip(principal(n)[0])).toBe(4);
    expect(paraulesDelClip(principal(n)[1], TRANS)[0].inici).toBeGreaterThanOrEqual(105);
  });
});
