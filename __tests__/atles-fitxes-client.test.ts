import { describe, expect, it } from "vitest";
import { aPut, afegeix, canviaGrup, clausConflicte, colloca, iguals, mou, proposaParitari, titulars, suplents, valida, type ElementLlista } from "@/components/atles/candidatures/simulador";
import { avisosOrgan, membresEfectius } from "@/components/atles/organs/avisos";

const el = (key: string, sexe: "D" | "H", suplent = false, personaId: string | null = key): ElementLlista => ({
  key,
  personaId,
  nom: key,
  sexe,
  suplent,
  estat: "PROPOSAT",
  acceptacioSignada: false,
  elegibilitatVerificada: false,
  excepcioMilitancia: false,
  notes: null,
});

// Llista de Vic de les proves manuals: D H D D H + suplent H
const vic = () => [el("maria", "D"), el("joan", "H"), el("laia", "D"), el("anna", "D"), el("pere", "H"), el("pau", "H", true)];

describe("simulador de llista", () => {
  it("mou dins el grup i manté titulars abans que suplents", () => {
    const l = mou(vic(), "anna", 1);
    expect(titulars(l).map((x) => x.key)).toEqual(["maria", "joan", "laia", "pere", "anna"]);
    expect(suplents(l).map((x) => x.key)).toEqual(["pau"]);
  });

  it("als extrems canvia de grup (últim titular ↔ primer suplent)", () => {
    const baixa = mou(vic(), "pere", 1);
    expect(suplents(baixa).map((x) => x.key)).toEqual(["pere", "pau"]);
    const puja = mou(vic(), "pau", -1);
    expect(titulars(puja).map((x) => x.key).at(-1)).toBe("pau");
    expect(suplents(puja)).toHaveLength(0);
  });

  it("no mou el primer titular amunt", () => {
    expect(mou(vic(), "maria", -1).map((x) => x.key)).toEqual(vic().map((x) => x.key));
  });

  it("col·loca a una posició i canvia de grup", () => {
    const l = colloca(vic(), "pau", false, 1);
    expect(titulars(l).map((x) => x.key)).toEqual(["maria", "pau", "joan", "laia", "anna", "pere"]);
    expect(canviaGrup(vic(), "maria")[0].key).toBe("joan");
  });

  it("afegeix com a suplent quan el ple ja és complet", () => {
    expect(afegeix(vic(), { ...el("nou", "D") }, 5).find((x) => x.key === "nou")?.suplent).toBe(true);
    expect(afegeix(vic(), { ...el("nou", "D") }, 25).find((x) => x.key === "nou")?.suplent).toBe(false);
  });

  it("detecta l'alternança trencada en viu i la resol en reordenar", () => {
    const v = valida(vic(), 50796);
    expect(v.paritat.ok).toBe(false);
    expect([...clausConflicte(vic(), v)]).toContain("anna");
    const arreglada = mou(vic(), "anna", 1);
    expect(valida(arreglada, 50796).paritat.ok).toBe(true);
  });

  it("la proposta paritària manté el número 1 i el nombre de titulars", () => {
    const p = proposaParitari(vic());
    expect(p[0].key).toBe("maria");
    expect(titulars(p)).toHaveLength(5);
    expect(valida(p, 50796).paritat.ok).toBe(true);
  });

  it("el cos del PUT omet els hipotètics i numera per grup", () => {
    const l = [...vic(), el("hipo", "D", true, null)];
    const put = aPut(l);
    expect(put).toHaveLength(6);
    expect(put.filter((x) => x.suplent).map((x) => x.ordre)).toEqual([1]);
    expect(put.filter((x) => !x.suplent).map((x) => x.ordre)).toEqual([1, 2, 3, 4, 5]);
  });

  it("iguals detecta canvis d'ordre", () => {
    expect(iguals(vic(), vic())).toBe(true);
    expect(iguals(vic(), mou(vic(), "anna", 1))).toBe(false);
  });
});

describe("avisos estatutaris d'òrgans", () => {
  const base = { nombreOk: false, motiuNombre: "1 membres (mínim 3)", vacantsObligatoris: ["Secretari/ària"], mandatCaducat: false, diesFiMandat: 877, fiMandat: "2029-03-10", reunioVencuda: true, diesSenseReunio: 583, estat: "CONSTITUIT" as const, membres: 1 };
  const comite = { membresImparell: true, minMembres: 3, maxMembres: null, reunioCadaDies: 31, refEstatuts: "art. 23, 24.1" };

  it("comitè executiu local amb una vacant (cas de Vic)", () => {
    const a = avisosOrgan(base, comite, { senseReunions: true });
    expect(a.map((x) => x.clau)).toEqual(["obligatoris", "minim", "reunio"]);
    expect(a[0].severitat).toBe("error");
    expect(a[1].text).toBe("Té 1 membre i n'ha de tenir com a mínim 3 (nombre imparell).");
    expect(a[2].text).toContain("cal reunir-se cada 31 dies");
  });

  it("nombre parell: avís d'imparell", () => {
    const a = avisosOrgan({ ...base, vacantsObligatoris: [], membres: 4, reunioVencuda: false }, comite);
    expect(a.map((x) => x.clau)).toEqual(["imparell"]);
  });

  it("sense catàleg fa servir el motiu del servidor; dissolt no avisa", () => {
    expect(avisosOrgan({ ...base, vacantsObligatoris: [], reunioVencuda: false }, null).map((x) => x.text)).toEqual(["1 membres (mínim 3)"]);
    expect(avisosOrgan({ ...base, estat: "DISSOLT" }, comite)).toEqual([]);
  });

  it("mandat a punt d'acabar i caducat", () => {
    expect(avisosOrgan({ ...base, vacantsObligatoris: [], nombreOk: true, membres: 3, reunioVencuda: false, diesFiMandat: 30 }, comite)[0].clau).toBe("mandat-proper");
    expect(avisosOrgan({ ...base, vacantsObligatoris: [], nombreOk: true, membres: 3, reunioVencuda: false, mandatCaducat: true }, comite)[0].text).toContain("10/03/2029");
  });

  it("membres efectius: una persona compta un cop i els cessats no compten", () => {
    const p = (id: string) => ({ id, nom: id, sexe: null });
    expect(membresEfectius([{ persona: p("a"), dataFi: null }, { persona: p("a"), dataFi: null }, { persona: p("b"), dataFi: "2026-01-01" }, { persona: null, dataFi: null }])).toBe(1);
  });
});
