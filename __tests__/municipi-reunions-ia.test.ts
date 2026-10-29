import { describe, it, expect } from "vitest";
import {
  analisiPreviaSchema,
  comptadorsConclusionsReunio,
  conclusionsReunioSchema,
  esquemaConclusionsReunioJSON,
  esquemaPreviaJSON,
  netejarRefsReunio,
  normalitzarConclusionsReunio,
  normalitzarExtraccio,
  normalitzarPrevia,
  validarRefsReunio,
} from "@/lib/municipi-reunions-ia";

const CONCLUSIONS = {
  versio: 1,
  resumExecutiu: { titular: "La regidora es compromet a enviar l'annex d'inversions", resultatGlobal: "EXIT_PARCIAL", aconseguit: ["Annex d'inversions"], noAconseguit: [], obert: [], claus: [] },
  acords: [{ titol: "Enviar l'annex", fermesa: "FERM", parts: [{ participantId: "p1" }], fonts: [] }],
  compromisos: [
    { id: "c1", text: "Enviarà l'annex abans del ple", qui: { participantId: "p1" }, quan: "abans del ple", fermesa: "FERM", inici: 120 },
    { id: "c1", text: "Revisarem l'esmena", qui: { nosaltres: true }, propi: true },
  ],
  grups: [{ grupParlantsId: "g1", nom: "Govern", compromisosIds: ["c1", "c9"] }],
  seguentsPassos: [{ titol: "Recordatori", compromisId: "c9" }],
  discrepancies: [
    {
      titol: "Xifra d'inversió diferent",
      tipus: "DADA_DIFERENT",
      qui: { participantId: "p1", regidorId: "r1" },
      araHaDit: { text: "Invertirem 2 milions", inici: 300 },
      abansHaDit: { text: "Invertirem 3 milions", font: { tipus: "PLE", id: "ple1", inici: 900 } },
      gravetat: 2,
    },
    {
      titol: "Sense font",
      qui: { participantId: "p1" },
      araHaDit: { text: "Mai ho he dit" },
      abansHaDit: { text: "Ho va dir", font: { tipus: "PLE", id: "inventat" } },
    },
  ],
  participants: [{ participantId: "p1", nom: "Regidora", posicions: [{ temaId: "t1", postura: "A FAVOR", resum: "Defensa el pressupost" }], estil: { formalitat: 80 } }],
};

describe("reunions — esquemes IA", () => {
  it("els esquemes JSON es generen", () => {
    expect(esquemaPreviaJSON()).toBeTruthy();
    expect(esquemaConclusionsReunioJSON()).toBeTruthy();
  });

  it("normalitza la prèvia amb tolerància (embolcall, versió absent)", () => {
    const r = normalitzarPrevia({ analisi: { resumExecutiu: { titular: "Què ens hi juguem" }, objectius: [{ id: "o1", titol: "Obtenir l'annex" }] } });
    expect(r.previa).not.toBeNull();
    expect(r.previa!.objectius[0].prioritat).toBe("MITJANA");
    expect(analisiPreviaSchema.safeParse(r.previa).success).toBe(true);
    expect(normalitzarPrevia("no és json").previa).toBeNull();
  });

  it("normalitza les conclusions: àlies, ids de compromís repetits i referències internes", () => {
    const r = normalitzarConclusionsReunio(JSON.stringify(CONCLUSIONS));
    expect(r.conclusions).not.toBeNull();
    const c = r.conclusions!;
    expect(conclusionsReunioSchema.safeParse(c).success).toBe(true);
    expect(c.participants[0].posicions[0].postura).toBe("A_FAVOR");
    expect(c.compromisos.map((x) => x.id)).toEqual(["c1", "c1_2"]);
    expect(c.grups[0].compromisosIds).toEqual(["c1"]);
    expect(c.seguentsPassos[0].compromisId).toBeUndefined();
    expect(r.errors.some((e) => e.includes("repetit"))).toBe(true);
  });

  it("valida i neteja referències: ids inventats fora, discrepàncies sense font descartades", () => {
    const c = normalitzarConclusionsReunio(CONCLUSIONS).conclusions!;
    const ids = new Set(["p1", "r1", "g1", "t1", "ple1"]);
    const avisos = validarRefsReunio(c, ids);
    expect(avisos.some((a) => a.id === "inventat")).toBe(true);
    // Els ids interns dels compromisos no són referències al dossier
    expect(avisos.some((a) => a.id === "c1")).toBe(false);
    const net = netejarRefsReunio(c, ids);
    expect(net.informe.discrepancies).toHaveLength(1);
    expect(net.informe.discrepancies[0].abansHaDit.font.id).toBe("ple1");
    expect(net.avisos.some((a) => a.missatge.includes("descartat"))).toBe(true);
  });

  it("comptadors de la capçalera", () => {
    const c = normalitzarConclusionsReunio(CONCLUSIONS).conclusions!;
    const n = comptadorsConclusionsReunio(c);
    expect(n.compromisos).toBe(2);
    expect(n.compromisosNostres).toBe(1);
    expect(n.acords).toBe(1);
  });

  it("extracció tolerant", () => {
    expect(normalitzarExtraccio([{ text: "Ho farem", participantId: "p1" }]).afirmacions).toHaveLength(1);
    expect(normalitzarExtraccio({ afirmacions: [{ text: "" }, { text: "Vàlida" }] }).afirmacions).toHaveLength(1);
    expect(normalitzarExtraccio("brossa").afirmacions).toEqual([]);
  });
});
