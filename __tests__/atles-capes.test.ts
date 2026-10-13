import { describe, expect, it } from "vitest";
import type { AtlesEstatRef, AtlesMapaFila } from "@/lib/atles-contracte";
import { agrega, CAPA_PER_DEFECTE, CAPES, capaValida, classificaAgregat, CONTEXT_BUIT, contextDeMapa, defCapa, textSobre, type ContextCapa } from "@/components/atles/comu/capes";
import { escriuEstatUrl, FILTRES_BUITS, llegeixEstatUrl, nombreFiltresActius, passaFiltres, unitatDeMapa } from "@/components/atles/comu/filtres";
import { ampliaBbox, parseSeleccio } from "@/components/atles/comu/geometria";
import { tempsRelatiu } from "@/components/atles/comu/format";

const estats: AtlesEstatRef[] = [
  { clau: "SENSE_PRESENCIA", nom: "Sense presència", ordre: 0, color: "#E8EDF3", presencia: false },
  { clau: "CONTACTES", nom: "Contactes", ordre: 1, color: "#D6E4F3", presencia: true },
  { clau: "AGRUPACIO", nom: "Agrupació constituïda", ordre: 2, color: "#2F6DB5", presencia: true },
];
const ctx: ContextCapa = { ...CONTEXT_BUIT, estats };

function fila(p: Partial<Record<number, number | string>> = {}): AtlesMapaFila {
  const f: (number | string)[] = ["08298", 0, 0, 0, 0, -1, 0, 13, 0, -1, 0, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0];
  for (const [k, v] of Object.entries(p)) f[Number(k)] = v as number;
  return f as unknown as AtlesMapaFila;
}

describe("capes de l'Atles", () => {
  it("per defecte el mapa és de color uniforme", () => {
    expect(CAPA_PER_DEFECTE).toBe("base");
    expect(capaValida(null)).toBe("base");
    expect(capaValida("invent")).toBe("base");
    expect(capaValida("estat")).toBe("estat");
    const base = defCapa("base");
    expect(base.classes(ctx)).toHaveLength(1);
    expect(base.classifica(fila({ 1: 2 }), ctx)).toBe(0);
  });

  it("totes les capes tenen classes vàlides i classifiquen dins el rang", () => {
    const mostres = [fila(), fila({ 1: 2, 3: 1, 4: 2, 6: 60, 8: 3, 9: 100, 10: 5, 12: 12, 13: -2, 14: 3, 15: 3, 16: 200, 17: 3, 18: 85, 19: 120 })];
    for (const c of CAPES) {
      const cl = c.classes(ctx);
      expect(cl.length).toBeGreaterThan(0);
      for (const k of cl) expect(k.color).toMatch(/^#[0-9A-F]{6}$/i);
      for (const f of mostres) {
        const i = c.classifica(f, ctx);
        expect(i).toBeGreaterThanOrEqual(-1);
        expect(i).toBeLessThan(cl.length);
      }
    }
  });

  it("estat: índex del catàleg; -1 sense dades", () => {
    const c = defCapa("estat");
    expect(c.classifica(fila({ 1: 2 }), ctx)).toBe(2);
    expect(c.classifica(fila({ 1: -1 }), ctx)).toBe(-1);
    expect(c.valor(fila({ 1: 2, 2: 1 }), ctx)).toContain("fixat a mà");
  });

  it("militància: els emmascarats (<3) van a la classe baixa i sense permís bloqueja la capa", () => {
    const c = defCapa("joves");
    expect(c.classifica(fila({ 12: -2 }), ctx)).toBe(1);
    expect(c.classifica(fila({ 12: -1 }), ctx)).toBe(-1);
    expect(c.classifica(fila({ 12: 10 }), ctx)).toBe(4);
    expect(c.valor(fila({ 12: -2 }), ctx)).toBe("<3 militants joves");
    const sense = contextDeMapa({ estats, estatsCandidatura: [], eleccioResultats: null, permisos: null as never, files: [fila({ 12: -1 })] });
    expect(c.bloquejada?.(sense)).toMatch(/permís/);
    expect(c.bloquejada?.(ctx)).toBeNull();
  });

  it("contorn de forat estratègic: prioritat alta sense cap de llista", () => {
    const c = defCapa("cap");
    expect(c.contorn?.(fila({ 3: 1, 4: 0 }))).toBe(true);
    expect(c.contorn?.(fila({ 3: 1, 4: 2 }))).toBe(false);
  });

  it("agregats per comarca: percentatge, suma i mitjana ponderada; ignora els de fora d'abast", () => {
    const estat = defCapa("estat");
    const r = agrega(estat, [{ fila: fila({ 1: 2 }), pob: 100 }, { fila: fila({ 1: 0 }), pob: 100 }, { fila: fila({ 1: 2, 20: 1 }), pob: 1 }], ctx);
    expect(r.valor).toBe(50);
    expect(classificaAgregat(estat, r.valor)).toBe(4);
    const reg = agrega(defCapa("regidors"), [{ fila: fila({ 10: 2 }), pob: 1 }, { fila: fila({ 10: 3 }), pob: 1 }], ctx);
    expect(reg.valor).toBe(5);
    const vot = agrega(defCapa("resultats"), [{ fila: fila({ 19: 100 }), pob: 900 }, { fila: fila({ 19: 0 }), pob: 100 }], ctx);
    expect(vot.valor).toBeCloseTo(9);
    expect(agrega(defCapa("resultats"), [{ fila: fila(), pob: 1 }], ctx).valor).toBeNull();
  });

  it("text llegible sobre els colors del catàleg", () => {
    expect(textSobre("#0A3A63")).toBe("#FFFFFF");
    expect(textSobre("#E8EDF3")).toBe("#0D1B2A");
  });
});

describe("estat a la URL i filtres", () => {
  it("anada i tornada sense paràmetres per defecte", () => {
    const e = llegeixEstatUrl(new URLSearchParams("capa=cap&nivell=comarca&veg=07&com=24&prio=1&cap=0&alertes=1&pob=1000-5000&sel=M08298&vegueries=1&bcn=barris"));
    expect(e.capa).toBe("cap");
    expect(e.nivell).toBe("comarca");
    expect(e.filtres).toMatchObject({ veg: "07", com: "24", prio: "1", cap: "0", alertes: true, pob: "1000-5000" });
    expect(e.sel).toBe("M08298");
    expect(llegeixEstatUrl(escriuEstatUrl(e))).toEqual(e);
    expect(escriuEstatUrl(llegeixEstatUrl(new URLSearchParams(""))).toString()).toBe("");
    expect(nombreFiltresActius(e.filtres)).toBe(6);
  });

  it("descarta valors no vàlids", () => {
    const e = llegeixEstatUrl(new URLSearchParams("capa=xx&veg=abc&sel=<script>&pob=9&prio=7"));
    expect(e.capa).toBe("base");
    expect(e.filtres.veg).toBeNull();
    expect(e.sel).toBeNull();
    expect(e.filtres.pob).toBeNull();
    expect(e.filtres.prio).toBeNull();
  });

  it("filtra per territori, població i dades", () => {
    const geo = { vegueria: "07", comarca: "24", pob: 47000 };
    const u = unitatDeMapa(geo, fila({ 1: 2, 3: 1, 4: 0, 14: 2 }), estats.map((e) => e.clau));
    expect(passaFiltres(u, FILTRES_BUITS)).toBe(true);
    expect(passaFiltres(u, { ...FILTRES_BUITS, veg: "07", com: "24", estat: "AGRUPACIO", prio: "1", cap: "0", alertes: true, pob: "20000-50000" })).toBe(true);
    expect(passaFiltres(u, { ...FILTRES_BUITS, cap: "si" })).toBe(false);
    expect(passaFiltres(u, { ...FILTRES_BUITS, pob: "0-1000" })).toBe(false);
    // Sense dades de l'API, un filtre de dades no deixa passar res
    expect(passaFiltres(unitatDeMapa(geo, undefined, []), { ...FILTRES_BUITS, cap: "0" })).toBe(false);
    expect(passaFiltres(unitatDeMapa(geo, undefined, []), { ...FILTRES_BUITS, veg: "07" })).toBe(true);
  });
});

describe("geometria i format", () => {
  it("interpreta la selecció de la URL", () => {
    expect(parseSeleccio("M08298")).toEqual({ tipus: "municipi", ambitId: "M08298", codi: "08298" });
    expect(parseSeleccio("M08019-B07")?.tipus).toBe("barri");
    expect(parseSeleccio("M08019-D01")?.codi).toBe("08019-D01");
    expect(parseSeleccio("D24")?.tipus).toBe("comarca");
    expect(parseSeleccio("V07")?.tipus).toBe("vegueria");
    expect(parseSeleccio("X")).toBeNull();
  });
  it("amplia bbox amb mida mínima", () => {
    const bb = ampliaBbox([10, 10, 12, 12], 0, 30);
    expect(bb[2] - bb[0]).toBe(30);
  });
  it("temps relatiu en català", () => {
    const ara = new Date("2026-10-13T12:00:00Z");
    expect(tempsRelatiu("2026-10-13T11:59:50Z", ara)).toBe("ara mateix");
    expect(tempsRelatiu("2026-10-10T12:00:00Z", ara)).toBe("fa 3 dies");
    expect(tempsRelatiu("2026-10-12T12:00:00Z", ara)).toBe("ahir");
  });
});
