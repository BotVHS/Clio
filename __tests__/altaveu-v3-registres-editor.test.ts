/**
 * Altaveu v3 — registres de l'editor i del motor (contracte v3 §3.3-3.4):
 * dreceres (mateix comportament que la v2), panells de l'inspector amb l'ordre
 * v2, pestanyes i eines base migrades, i registres del motor.
 */

import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import { migrarV2aV3, type EdicioV2, type PistaVideo } from "@/lib/altaveu/edicio";
import { EINES_TIMELINE, ORDRES, PANELLS, PESTANYES_ESQUERRA, comboDe, normalitzaDrecera, panellsPer, taulaDreceres, textDrecera } from "@/components/altaveu/editor/registre";
import { capaPreview, efecteGlsl, nodeAudio, transicioGlsl } from "@/components/altaveu/motor/registre";

const E = migrarV2aV3(fixture as unknown as EdicioV2);

describe("registre de l'editor", () => {
  it("ids únics i elements base migrats", () => {
    for (const l of [ORDRES, PANELLS, PESTANYES_ESQUERRA, EINES_TIMELINE]) expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
    // Els paquets (ids «p<N>.…») hi afegeixen elements: aquí es comprova l'ordre dels base
    expect(PESTANYES_ESQUERRA.map((p) => p.id).filter((id) => !/^p\d\./.test(id))).toEqual(["mitjans", "transcripcio", "grafics", "efectes", "transicions"]);
    expect(EINES_TIMELINE.map((x) => x.id).filter((id) => !/^p\d\./.test(id))).toEqual(["seleccio", "tall", "roll", "slip"]);
    expect(EINES_TIMELINE.find((x) => x.id === "tall")?.clipPointerDown).toBeTypeOf("function");
  });

  it("dreceres: les de la v2 continuen apuntant a les mateixes ordres", () => {
    const t = taulaDreceres();
    const o = (ev: Partial<KeyboardEvent>) => t.get(comboDe({ key: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...ev } as KeyboardEvent))?.id;
    // F9 (P6): Ctrl+K és la paleta d'ordres i «divideix» passa a Ctrl+Maj+K
    expect(o({ key: "k", ctrlKey: true })).toBe("p6.paleta");
    expect(o({ key: "k", metaKey: true })).toBe("p6.paleta");
    expect(o({ key: "K", ctrlKey: true, shiftKey: true })).toBe("edicio.divideix");
    expect(o({ key: "z", ctrlKey: true })).toBe("edicio.desfes");
    expect(o({ key: "Z", ctrlKey: true, shiftKey: true })).toBe("edicio.refes");
    expect(o({ key: " " })).toBe("reproduccio.alterna");
    expect(o({ key: "k" })).toBe("reproduccio.alterna");
    expect(o({ key: "ArrowLeft", shiftKey: true })).toBe("reproduccio.segon-enrere");
    expect(o({ key: "ArrowUp", altKey: true })).toBe("edicio.puja-pista");
    expect(o({ key: "Delete", shiftKey: true })).toBe("edicio.elimina-amb-forat");
    expect(o({ key: "Backspace" })).toBe("edicio.elimina");
    expect(o({ key: "Escape" })).toBe("seleccio.treu");
    expect(o({ key: "b" })).toBe("eina.tall");
    // «?» porta Maj: el dispatcher també prova sense Maj
    expect(t.get(comboDe({ key: "?", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false } as KeyboardEvent, false))?.id).toBe("ajuda.dreceres");
    // F4: personalització
    const p = taulaDreceres({ "edicio.divideix": ["mod+alt+k"] });
    expect(p.get("mod+alt+k")?.id).toBe("edicio.divideix");
    expect(p.get("mod+shift+k")).toBeUndefined();
    expect(normalitzaDrecera("Ctrl+Shift+K")).toBe("mod+shift+k");
    expect(normalitzaDrecera(" ")).toBe(" ");
    expect(textDrecera("mod+shift+arrowleft")).toBe("Ctrl+Maj+←");
  });

  it("panells de l'inspector: mateix ordre que la v2 segons la selecció", () => {
    const pp = E.pistes[0] as PistaVideo;
    const base = { e: E, pista: pp, multi: false, transicio: null };
    // Només els panells base (els dels paquets, «p<N>.…», s'hi afegeixen)
    const ids = (s: Parameters<typeof panellsPer>[0]) => panellsPer(s).map((p) => p.id).filter((id) => !/^p\d\./.test(id));
    expect(ids({ ...base, clip: null, pista: null, principal: false })).toEqual(["projecte", "subtitols", "mescla", "marcadors"]);
    expect(ids({ ...base, clip: pp.clips[0], principal: true })).toEqual(["clip", "efectes", "audio", "mascares"]);
    const audio = E.pistes.find((p) => p.tipus === "audio")!;
    expect(ids({ ...base, clip: audio.clips[0], pista: audio, principal: false })).toEqual(["audio", "clip"]);
    expect(ids({ ...base, clip: null, principal: false, multi: false, transicio: E.transicions[0].id })).toEqual(["transicio"]);
    expect(ids({ ...base, clip: pp.clips[0], principal: true, multi: true })).toEqual(["seleccio"]);
  });
});

describe("registre del motor", () => {
  it("exemples migrats: vinyeta (GLSL), passa-alts (WebAudio), biblioteca (gl-transitions), forma (Canvas 2D)", () => {
    expect(efecteGlsl("vinyeta")?.glsl).toContain("u_angle");
    expect(nodeAudio("passa-alts")?.crea).toBeTypeOf("function");
    expect(transicioGlsl("bib:fos-lineal-exemple").convencio).toBe("gl-transitions");
    expect(transicioGlsl("no-existeix").id).toBe("fos"); // sense shader → fos (les v3 ja en tenen: P6)
    expect(capaPreview("forma")?.pinta).toBeTypeOf("function");
  });
});
