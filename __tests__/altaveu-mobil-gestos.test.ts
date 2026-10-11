/**
 * Altaveu · mòbil: gestos tàctils de la línia de temps (lògica pura de
 * components/altaveu/editor/mobil/gestos.ts) i files de pistes (àudio visible).
 */

import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import {
  GestClip,
  LLINDAR_MOVIMENT,
  MIDA_TACTIL,
  PPS_MAX,
  PPS_MIN,
  RETARD_LLARG,
  autoScroll,
  filaAY,
  filesMobil,
  imanta,
  imantaClip,
  zonaNansa,
  zoomPinca,
} from "@/components/altaveu/editor/mobil/gestos";
import { migrarV2aV3, type EdicioV2 } from "@/lib/altaveu/edicio";

const E = migrarV2aV3(fixture as unknown as EdicioV2);

describe("un dit sobre un clip", () => {
  it("toc ràpid: selecciona", () => {
    const g = new GestClip(100, 100, 0);
    g.mou(102, 101, 80);
    expect(g.allibera(150)).toBe("toc");
  });
  it("moure's abans de la pressió llarga és un scroll: el clip no es mou mai", () => {
    const g = new GestClip(100, 100, 0);
    expect(g.mou(100 + LLINDAR_MOVIMENT + 2, 100, 100)).toBe("desplaca");
    expect(g.bloquejaScroll).toBe(false);
    // Encara que després s'aturi més del retard, ja no passa a arrossegar
    expect(g.mou(300, 100, RETARD_LLARG + 500)).toBe("desplaca");
    expect(g.allibera(RETARD_LLARG + 600)).toBe("res");
  });
  it("tremolor dins del llindar no cancel·la la pressió llarga", () => {
    const g = new GestClip(100, 100, 0);
    g.mou(104, 97, 200);
    expect(g.tic(RETARD_LLARG)).toBe("llarg");
    expect(g.bloquejaScroll).toBe(true);
  });
  it("pressió llarga i deixar anar: menú contextual", () => {
    const g = new GestClip(100, 100, 0);
    expect(g.tic(RETARD_LLARG - 1)).toBe("pendent");
    expect(g.tic(RETARD_LLARG)).toBe("llarg");
    expect(g.allibera(RETARD_LLARG + 300)).toBe("menu");
  });
  it("pressió llarga i moure: arrossega (i bloqueja el scroll natiu)", () => {
    const g = new GestClip(100, 100, 0);
    g.tic(RETARD_LLARG + 10);
    expect(g.mou(160, 130, RETARD_LLARG + 50)).toBe("arrossega");
    expect(g.bloquejaScroll).toBe(true);
    expect(g.dx).toBe(60);
    expect(g.allibera(RETARD_LLARG + 400)).toBe("arrossegat");
  });
  it("si el navegador cancel·la (pointercancel) un arrossegament, es tanca el grup de desfer", () => {
    const g = new GestClip(0, 0, 0);
    g.tic(RETARD_LLARG);
    g.mou(40, 0, RETARD_LLARG + 20);
    expect(g.cancela()).toBe("arrossegat");
    expect(new GestClip(0, 0, 0).cancela()).toBe("res");
  });
});

describe("auto-scroll, imantació, pinça i nanses", () => {
  it("auto-scroll a les vores, proporcional i amb signe", () => {
    expect(autoScroll(200, 0, 390)).toBe(0);
    expect(autoScroll(2, 0, 390)).toBeLessThan(0);
    expect(autoScroll(388, 0, 390)).toBeGreaterThan(0);
    expect(Math.abs(autoScroll(1, 0, 390))).toBeGreaterThan(Math.abs(autoScroll(40, 0, 390)));
    // Contenidors molt estrets: sense auto-scroll
    expect(autoScroll(2, 0, 100)).toBe(0);
  });
  it("imanta al capçal o a les vores (llindar en píxels, independent del zoom)", () => {
    expect(imanta(5.1, [0, 5], 48)).toEqual({ t: 5, punt: 5 });
    expect(imanta(5.5, [0, 5], 48)).toEqual({ t: 5.5, punt: null });
    // amb més zoom el mateix desplaçament en segons ja és lluny
    expect(imanta(5.1, [5], 400).punt).toBeNull();
    // un clip s'imanta pel final si és el més proper
    expect(imantaClip(2.95, 2, [5], 48)).toEqual({ inici: 3, punt: 5 });
    expect(imantaClip(4.95, 2, [5], 48)).toEqual({ inici: 5, punt: 5 });
  });
  it("pinça: zoom proporcional i limitat", () => {
    expect(zoomPinca(48, 100, 200)).toBe(96);
    expect(zoomPinca(48, 100, 1)).toBe(PPS_MIN);
    expect(zoomPinca(300, 10, 400)).toBe(PPS_MAX);
  });
  it("nanses de retall: zona tàctil ≥ 44 px i, en clips curts, sense trepitjar-se", () => {
    const a = zonaNansa("inici", 100, 200);
    const b = zonaNansa("fi", 100, 200);
    expect(a.width).toBeGreaterThanOrEqual(MIDA_TACTIL);
    expect(a.left).toBe(100 - MIDA_TACTIL / 2);
    expect(b.left).toBe(300 - MIDA_TACTIL / 2);
    const c1 = zonaNansa("inici", 100, 20);
    const c2 = zonaNansa("fi", 100, 20);
    expect(c1.left + c1.width).toBeLessThanOrEqual(110);
    expect(c2.left).toBeGreaterThanOrEqual(110);
  });
});

describe("files de la línia de temps mòbil", () => {
  it("visuals a dalt, la principal i les pistes d'àudio visibles a sota", () => {
    const { files, alt } = filesMobil(E);
    const ids = files.map((f) => f.pista.id);
    expect(ids).toEqual(["pT3", "pT2", "pT1", "pV2", "pV1", "pA1", "pA2"]);
    expect(files.find((f) => f.principal)?.pista.id).toBe("pV1");
    // Files de ≥ 44 px (dits) i sense solapar-se
    for (let i = 1; i < files.length; i++) expect(files[i].top).toBeGreaterThanOrEqual(files[i - 1].top + files[i - 1].alt);
    for (const f of files) expect(f.alt).toBeGreaterThanOrEqual(MIDA_TACTIL);
    expect(alt).toBeGreaterThan(files[files.length - 1].top);
  });
  it("arrossegar en vertical tria la pista de sota el dit (o la més propera)", () => {
    const { files } = filesMobil(E);
    const musica = files.find((f) => f.pista.id === "pA2")!;
    expect(filaAY(musica.top + 5, files)?.pista.id).toBe("pA2");
    expect(filaAY(-50, files)?.pista.id).toBe("pT3");
    expect(filaAY(99999, files)?.pista.id).toBe("pA2");
  });
});
