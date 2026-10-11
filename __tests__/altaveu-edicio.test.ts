import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "../__fixtures__/altaveu/recursos.json";
import { PLANTILLA_SISTEMA_IDS } from "@/lib/altaveu/cataleg";
import {
  clauRenderV2,
  comprovaAmbit,
  edicioDePlantillaSistema,
  edicioPerDefecte,
  edicioV2Schema,
  edicioV3Schema,
  migrarV2aV3,
  type EdicioV2,
  migrarV1aV2,
  normalitzaEdicio,
  parseEdicioV2,
  pistaPrincipal,
  recursosDe,
  validaEdicio,
  type ClipImatge,
  type ClipVideo,
  type Edicio,
  type PistaGrafics,
  type PistaVideo,
  type RecursValidacio,
} from "@/lib/altaveu/edicio";
import { edicioPerDefecte as edicioPerDefecteV1 } from "@/lib/altaveu/v1";
import type { SegmentContext } from "@/lib/altaveu/base";
import { duradaProjecte } from "@/lib/altaveu/temps";

/** La fixture és una edició v2 desada: es migra a v3 (només canvia `versio`) */
const E = migrarV2aV3(fixture as unknown as EdicioV2);
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const RECURSOS: RecursValidacio[] = (recursosFixture as Array<Record<string, unknown>>).map((r) => ({
  id: r.id as string,
  tipus: r.tipus as RecursValidacio["tipus"],
  origenInici: r.origenInici as number | null,
  origenFi: r.origenFi as number | null,
  fitxerOffset: r.fitxerOffset as number,
  durada: r.durada as number | null,
  espaiMunicipalId: (r.id as string) === "rA" || (r.id as string) === "rB" ? "espai1" : null,
}));

describe("edicioV3Schema", () => {
  it("accepta la fixture (totes les funcions)", () => {
    expect(() => edicioV3Schema.parse(E)).not.toThrow();
    expect(() => edicioV2Schema.parse(fixture)).not.toThrow();
  });

  it("la fixture ja és normalitzada (normalitzaEdicio és idempotent)", () => {
    expect(normalitzaEdicio(E)).toEqual(E);
    const n = normalitzaEdicio(E);
    expect(normalitzaEdicio(n)).toEqual(n);
  });

  it("rebutja efectes, transicions i animacions desconeguts", () => {
    const a = clona(E);
    (a.pistes[0] as PistaVideo).clips[0] = { ...((a.pistes[0] as PistaVideo).clips[0] as ClipVideo), efectes: [{ id: "x", efecte: "inexistent" as never, params: {}, actiu: true }] };
    expect(edicioV3Schema.safeParse(a).success).toBe(false);
    const b = clona(E);
    b.transicions[0].tipus = "molinet" as never;
    expect(edicioV3Schema.safeParse(b).success).toBe(false);
  });

  it("aplica els límits: durada total, pistes principals, ids repetits, velocitat", () => {
    const llarg = clona(E);
    ((llarg.pistes[3] as { clips: Array<{ sortida: number }> }).clips[0]).sortida = 700;
    expect(edicioV3Schema.safeParse(llarg).success).toBe(false);

    const dues = clona(E);
    (dues.pistes[1] as PistaVideo).principal = true;
    expect(edicioV3Schema.safeParse(dues).success).toBe(false);

    const rep = clona(E);
    (rep.pistes[1] as PistaVideo).clips[0].id = "cA";
    expect(edicioV3Schema.safeParse(rep).success).toBe(false);

    const vel = clona(E);
    ((vel.pistes[0] as PistaVideo).clips[0] as ClipVideo).velocitat = 8;
    expect(edicioV3Schema.safeParse(vel).success).toBe(false);
  });

  it("rebutja una edició de més de 2 MB", () => {
    const gran = clona(E);
    gran.subtitols.linies = Array.from({ length: 2900 }, (_, i) => ({ id: `g${i}`, inici: i, fi: i + 0.5, text: "x".repeat(499) }));
    gran.publicacio = { text: "y".repeat(3000), enllacAlMoment: false };
    const r = edicioV3Schema.safeParse(gran);
    expect(r.success).toBe(JSON.stringify(gran).length <= 2 * 1024 * 1024);
  });

  it("parseEdicioV2 valida i normalitza", () => {
    const a = clona(E);
    (a.pistes[0] as PistaVideo).clips[1].inici = 99;
    expect((parseEdicioV2(a).pistes[0] as PistaVideo).clips[1].inici).toBe(8);
    expect(() => parseEdicioV2({ versio: 1 })).toThrow();
  });
});

describe("normalitzaEdicio", () => {
  it("recalcula els inici de la pista principal (seqüencial menys transicions)", () => {
    const a = clona(E);
    for (const c of (a.pistes[0] as PistaVideo).clips) c.inici = 0;
    const n = normalitzaEdicio(a);
    expect((n.pistes[0] as PistaVideo).clips.map((c) => c.inici)).toEqual([0, 8, 14, 18, 19.5]);
    expect(duradaProjecte(n)).toBe(20.5);
  });

  it("elimina transicions òrfenes, no consecutives o massa llargues", () => {
    const a = clona(E);
    a.transicions.push({ id: "t2", clipA: "cA", clipB: "cD", tipus: "fos", durada: 0.5 });
    a.transicions.push({ id: "t3", clipA: "cD", clipB: "cF", tipus: "fos", durada: 1 });
    a.transicions.push({ id: "t4", clipA: "zz", clipB: "cK", tipus: "fos", durada: 0.2 });
    a.transicions.push({ id: "t5", clipA: "cF", clipB: "cK", tipus: "fos", durada: 0.4 });
    const n = normalitzaEdicio(a);
    expect(n.transicions.map((t) => t.id)).toEqual(["t1", "t5"]);
    expect((n.pistes[0] as PistaVideo).clips[4].inici).toBe(19.1);
  });

  it("ordena les pistes lliures i retalla solapaments", () => {
    const a = clona(E);
    const p = a.pistes[4] as PistaGrafics;
    p.clips[1].inici = 2; // rt2 comença dins rt1 (0.3 → 4.3)
    const n = normalitzaEdicio(a);
    const clips = (n.pistes[4] as PistaGrafics).clips;
    expect(clips.map((c) => c.id)).toEqual(["rt1", "rt2"]);
    expect(clips[0].inici + (clips[0] as { durada: number }).durada).toBeCloseTo(2);
    // Si l'anterior quedaria buit, el següent es desplaça
    const b = clona(E);
    (b.pistes[4] as PistaGrafics).clips[1].inici = 0.3;
    const nb = normalitzaEdicio(b);
    expect((nb.pistes[4] as PistaGrafics).clips.map((c) => c.inici)).toEqual([0.3, 4.3]);
  });

  it("retalla un clip de mitjà ajustant la sortida segons la velocitat", () => {
    const a = clona(E);
    const pip = (a.pistes[1] as PistaVideo).clips[0] as ClipVideo;
    pip.velocitat = 2; // 40 → 45 a 2× = 2.5 s, de 3 a 5.5
    (a.pistes[1] as PistaVideo).clips.push({ ...clona(pip), id: "cC2", inici: 4 });
    const n = normalitzaEdicio(a);
    expect(((n.pistes[1] as PistaVideo).clips[0] as ClipVideo).sortida).toBe(42);
  });

  it("expandeix el Ken Burns a fotogrames clau", () => {
    const a = clona(E);
    const img = (a.pistes[0] as PistaVideo).clips[2] as ClipImatge;
    delete img.keyframes;
    img.kenBurns = { de: { x: 0.4, y: 0.5, escala: 1 }, a: { x: 0.6, y: 0.5, escala: 1.2 }, interp: "suau" };
    const n = normalitzaEdicio(a);
    const r = (n.pistes[0] as PistaVideo).clips[2] as ClipImatge;
    expect(r.kenBurns).toBeNull();
    expect(r.keyframes?.x).toEqual([{ t: 0, v: 0.4, interp: "suau" }, { t: 4, v: 0.6, interp: "lineal" }]);
    expect(r.keyframes?.escala?.[1].v).toBe(1.2);
  });

  it("garanteix una sola pista principal i la posa la primera de vídeo", () => {
    const a = clona(E);
    a.pistes = [a.pistes[1], a.pistes[0], ...a.pistes.slice(2)];
    const n = normalitzaEdicio(a);
    expect(n.pistes[0].id).toBe("pV1");
    const b = clona(E);
    (b.pistes[0] as PistaVideo).principal = false;
    expect(pistaPrincipal(normalitzaEdicio(b))?.id).toBe("pV1");
    const c = normalitzaEdicio({ ...clona(E), pistes: clona(E).pistes.filter((p) => p.tipus !== "video") });
    expect(pistaPrincipal(c)?.clips).toEqual([]);
  });

  it("treu les línies de subtítol de clips eliminats i ordena els marcadors", () => {
    const a = clona(E);
    (a.pistes[0] as PistaVideo).clips.splice(1, 1); // fora cB
    a.marcadors.reverse();
    const n = normalitzaEdicio(a);
    expect(n.subtitols.linies.map((l) => l.id)).toEqual(["l1", "l2", "l4", "l5"]);
    expect(n.transicions).toEqual([]);
    expect(n.marcadors.map((m) => m.t)).toEqual([0, 8, 12]);
  });
});

describe("recursosDe i validaEdicio", () => {
  it("llista els recursos referenciats, sense repetir", () => {
    expect(recursosDe(E)).toEqual(["rA", "rB", "rC", "rD", "rE", "rF"]);
  });

  it("accepta la fixture i hi deriva l'àmbit", () => {
    expect(validaEdicio(E, RECURSOS, null)).toEqual({ ok: true, espaiMunicipalId: "espai1", adoptaAmbit: true });
    expect(validaEdicio(E, RECURSOS, "espai1")).toEqual({ ok: true, espaiMunicipalId: "espai1", adoptaAmbit: false });
  });

  it("demana ampliar quan l'entrada o la sortida surten de l'interval descarregat", () => {
    const a = clona(E);
    ((a.pistes[0] as PistaVideo).clips[0] as ClipVideo).entrada = 1810;
    expect(validaEdicio(a, RECURSOS)).toEqual({ ok: false, error: { cal: "ampliar", recursId: "rA", inici: 1810, fi: 1880 } });
    const b = clona(E);
    ((b.pistes[0] as PistaVideo).clips[3] as { tRecurs: number }).tRecurs = 1030;
    expect(validaEdicio(b, RECURSOS)).toMatchObject({ ok: false, error: { cal: "ampliar", recursId: "rB", fi: 1030 } });
  });

  it("detecta recursos inexistents, tipus incompatibles i àmbits barrejats", () => {
    expect(validaEdicio(E, RECURSOS.filter((r) => r.id !== "rC"))).toEqual({ ok: false, error: { codi: "RECURS_INEXISTENT", recursId: "rC" } });
    const tipus = RECURSOS.map((r) => (r.id === "rD" ? { ...r, tipus: "VIDEO" as const } : r));
    expect(validaEdicio(E, tipus)).toMatchObject({ ok: false, error: { codi: "TIPUS_INCOMPATIBLE", recursId: "rD" } });
    const barreja = RECURSOS.map((r) => (r.id === "rB" ? { ...r, espaiMunicipalId: "espai2" } : r));
    expect(validaEdicio(E, barreja)).toEqual({ ok: false, error: { codi: "AMBIT_INCOMPATIBLE", espais: ["espai1", "espai2"] } });
    expect(validaEdicio(E, RECURSOS, "espai9")).toMatchObject({ ok: false, error: { codi: "AMBIT_INCOMPATIBLE" } });
  });

  it("comprovaAmbit", () => {
    expect(comprovaAmbit(null, [null, null])).toEqual({ ok: true, espaiMunicipalId: null, adopta: false });
    expect(comprovaAmbit(null, ["e1", null, "e1"])).toEqual({ ok: true, espaiMunicipalId: "e1", adopta: true });
    expect(comprovaAmbit("e1", ["e2"]).ok).toBe(false);
  });
});

const SEGMENTS: SegmentContext[] = [
  { idx: 0, start: 100, end: 104, text: "Bona tarda a tothom.", speaker: "S1", regidorId: "reg1", paraules: [[100, 100.5, "Bona"], [100.5, 101, "tarda"], [101, 101.4, "a"], [101.4, 104, "tothom."]] },
  { idx: 1, start: 104.5, end: 109, text: "Això no és cert, senyor alcalde.", speaker: "S2", regidorId: "reg2" },
];
const REGIDORS = [
  { id: "reg1", nom: "Maria Puig", linia2: "PSC", color: "#E11D48" },
  { id: "reg2", nom: "Joan Serra", linia2: "Junts", color: "#0EA5E9" },
];

describe("edicioPerDefecte", () => {
  it("buit: una pista principal sense clips", () => {
    const e = edicioPerDefecte({ tipus: "buit", format: "16:9" });
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
    expect(e.formatPrincipal).toBe("16:9");
    expect(e.pistes).toHaveLength(1);
    expect(duradaProjecte(e)).toBe(0);
  });

  it("tros de ple: clip principal, subtítols lligats al clip, rètols i ganxo", () => {
    const e = edicioPerDefecte({ tipus: "ple", recursId: "rP", inici: 100, fi: 109, segments: SEGMENTS, regidors: REGIDORS, ganxo: "No és cert" });
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
    const clip = (e.pistes[0] as PistaVideo).clips[0] as ClipVideo;
    expect([clip.entrada, clip.sortida, clip.inici]).toEqual([100, 109, 0]);
    expect(e.subtitols.linies.length).toBeGreaterThan(0);
    expect(e.subtitols.linies.every((l) => l.clipId === clip.id && l.inici >= 100 && l.fi <= 109.5)).toBe(true);
    const retols = e.pistes.find((p) => p.nom === "Rètols") as PistaGrafics;
    expect(retols.clips.map((c) => (c as { nom: string }).nom)).toEqual(["Maria Puig", "Joan Serra"]);
    expect(retols.clips[0].inici).toBeCloseTo(0.3);
    const text = e.pistes.find((p) => p.nom === "Text") as PistaGrafics;
    expect(text.clips[0]).toMatchObject({ tipus: "text", text: "No és cert", inici: 0, durada: 9 });
    expect(recursosDe(e)).toEqual(["rP"]);
  });

  it("plantilla: omple les ranures", () => {
    const pl = edicioDePlantillaSistema("replica-dividida", "9:16");
    const e = edicioPerDefecte({ tipus: "plantilla", plantilla: pl, ranures: { intervencio: { recursId: "rA", entrada: 1832, sortida: 1840 }, replica: { recursId: "rB", entrada: 1003, sortida: 1009 } } });
    expect(recursosDe(e)).toEqual(["rA", "rB"]);
    const princ = (e.pistes[0] as PistaVideo).clips[0] as ClipVideo;
    expect(princ.ranura).toBeNull();
    expect([princ.entrada, princ.sortida]).toEqual([1832, 1840]);
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
  });

  it.each(PLANTILLA_SISTEMA_IDS)("plantilla de sistema %s és vàlida", (id) => {
    const e = edicioDePlantillaSistema(id, "9:16");
    const r = edicioV3Schema.safeParse(e);
    expect(r.success).toBe(true);
    expect(recursosDe(e)).toEqual([]);
  });
});

describe("migrarV1aV2", () => {
  it("converteix trams, enquadres, rètols, textos, subtítols i àudio", () => {
    const v1 = edicioPerDefecteV1({ inici: 100, fi: 109, segments: SEGMENTS, regidors: REGIDORS, ganxo: "Ganxo", enquadre: { cx: 0.3 } });
    v1.trams = [
      { id: "t1", inici: 100, fi: 104 },
      { id: "t2", inici: 105, fi: 109 },
    ];
    v1.enquadres["16:9"] = { mode: "encaixat", cx: 0.5, cy: 0.5, zoom: 1, fons: "#111111" };
    v1.audio = { normalitzar: false, volum: 3, fosaEntrada: 0.2, fosaSortida: 0.4 };
    const e = migrarV1aV2(v1, "rP");
    expect(edicioV3Schema.safeParse(e).success).toBe(true);
    expect(e.formats).toEqual(["9:16", "16:9"]);
    const clips = (e.pistes[0] as PistaVideo).clips as ClipVideo[];
    expect(clips.map((c) => [c.entrada, c.sortida, c.inici])).toEqual([
      [100, 104, 0],
      [105, 109, 4],
    ]);
    expect(clips[0].encaix?.["9:16"]?.cx).toBe(0.3);
    expect(clips[1].encaix?.["16:9"]?.mode).toBe("encaixat");
    expect(clips[0].audio).toMatchObject({ volum: 3, fosaEntrada: 0.2, fosaSortida: 0 });
    expect(clips[1].audio).toMatchObject({ fosaEntrada: 0, fosaSortida: 0.4 });
    expect(e.audioMaster.normalitzar).toBe(false);
    // Les línies queden lligades al clip que les conté (temps del ple)
    for (const l of e.subtitols.linies) {
      const c = clips.find((x) => x.id === l.clipId)!;
      expect((l.inici + l.fi) / 2).toBeGreaterThanOrEqual(c.entrada);
      expect((l.inici + l.fi) / 2).toBeLessThanOrEqual(c.sortida);
    }
    const retols = e.pistes.find((p) => p.nom === "Rètols") as PistaGrafics;
    expect(retols.clips.length).toBe(2);
    // El segon rètol (104.8 al ple) cau al buit entre trams: comença amb el tram següent (4 de sortida)
    expect(retols.clips[1].inici).toBeCloseTo(4);
    const text = e.pistes.find((p) => p.nom === "Text") as PistaGrafics;
    expect(text.clips[0]).toMatchObject({ text: "Ganxo", inici: 0, durada: 8 });
  });
});

describe("clauRenderV2", () => {
  const rev = { rA: 1, rB: 0, rC: 0, rD: 0, rE: 0, rF: 0 };
  it("és estable i ignora el que no es renderitza", () => {
    const k = clauRenderV2(E, "9:16", rev);
    expect(clauRenderV2(clona(E), "9:16", rev)).toBe(k);
    const a = clona(E);
    a.publicacio = { text: "Un altre text", enllacAlMoment: false };
    a.pistes[0].nom = "Renombrada";
    a.marcadors.push({ id: "n2", t: 3, nom: "Nota", color: "#000000", tipus: "nota" });
    expect(clauRenderV2(a, "9:16", rev)).toBe(k);
  });

  it("canvia amb el format, l'edició o la revisió dels fitxers", () => {
    const k = clauRenderV2(E, "9:16", rev);
    expect(clauRenderV2(E, "16:9", rev)).not.toBe(k);
    expect(clauRenderV2(E, "9:16", { ...rev, rA: 2 })).not.toBe(k);
    const a = clona(E);
    a.transicions[0].durada = 0.4;
    expect(clauRenderV2(a, "9:16", rev)).not.toBe(k);
    const b = clona(E);
    b.marcadors[0].nom = "Altre capítol";
    expect(clauRenderV2(b, "9:16", rev)).not.toBe(k);
  });
});
