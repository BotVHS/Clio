import { describe, it, expect, vi, beforeEach } from "vitest";

const findFirst = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { municipiReunio: { findFirst: (...a: unknown[]) => findFirst(...a) } } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/municipi-reunions-access", () => ({ nivellReunio: vi.fn(async () => "VIEW") }));

import { exportarReunioPerPreparacio } from "@/lib/municipi-reunions-exportacio";

const access = (permisos: Record<string, string>) => ({ espai: { id: "e1", slug: "vic" }, membre: { id: "m1" }, permisos, clioAdmin: false }) as never;

const CONCL = {
  versio: 1,
  resumExecutiu: { titular: "Enviaran l'annex", resultatGlobal: "EXIT_PARCIAL" },
  acords: [{ titol: "Enviar l'annex", fermesa: "FERM" }],
  compromisos: [{ id: "c1", text: "Enviar l'annex abans del ple", qui: { participantId: "p1" }, quan: "abans del ple", fermesa: "FERM", inici: 54 }],
  discrepancies: [{ titol: "De 3 M€ a 2 M€", qui: { participantId: "p1" }, araHaDit: { text: "Dos milions" }, abansHaDit: { text: "Tres milions", font: { tipus: "PLE", id: "ple1" } } }],
  participants: [{ participantId: "p1", trets: ["Evasiva en xifres"], posicions: [] }],
};

beforeEach(() => {
  findFirst.mockResolvedValue({
    id: "r1", titol: "Pressupost 2027", tipus: "GOVERN", format: "PRESENCIAL", dataInici: new Date("2026-10-27T09:00:00Z"), lloc: null, objectiu: "Aclarir inversions",
    context: null, temes: [], visibilitat: "EQUIP", autorId: "u1", puntOrdreDia: "3", notesResultat: null,
    participants: [{ id: "p1", nom: "Marta Puig", carrec: "Regidora d'Economia", entitat: null, bandol: "GOVERN", grupParlantsId: null }],
    grupsParlants: [],
    informes: [{ tipus: "CONCLUSIONS", contingut: CONCL, createdAt: new Date("2026-10-28T10:00:00Z") }],
  });
});

describe("reunions → preparació del ple", () => {
  it("copia fitxa, acords i compromisos, sense les seccions confidencials per defecte", async () => {
    const e = await exportarReunioPerPreparacio(access({ reunions: "VIEW", "reunions.confidencial": "VIEW" }), "u1", "r1");
    expect(e?.font).toBe("CONCLUSIONS");
    expect(e?.nom).toBe("Reunió 2026-10-27 · Pressupost 2027");
    expect(e?.text).toMatch(/Marta Puig: Enviar l'annex abans del ple · termini: abans del ple/);
    expect(e?.text).toMatch(/ACORDS/);
    expect(e?.text).not.toMatch(/CONTRADICCIONS|Evasiva/);
    expect(e?.confidencial).toBe(false);
  });

  it("inclou les contradiccions i perfils només amb el permís", async () => {
    const amb = await exportarReunioPerPreparacio(access({ reunions: "VIEW", "reunions.confidencial": "VIEW" }), "u1", "r1", { confidencial: true });
    expect(amb?.text).toMatch(/CONTRADICCIONS \(CONFIDENCIAL\)/);
    expect(amb?.text).toMatch(/Evasiva en xifres/);
    const sense = await exportarReunioPerPreparacio(access({ reunions: "VIEW" }), "u1", "r1", { confidencial: true });
    expect(sense?.text).not.toMatch(/CONTRADICCIONS/);
    expect(sense?.confidencial).toBe(false);
  });

  it("sense permís de reunions no exporta res", async () => {
    expect(await exportarReunioPerPreparacio(access({}), "u1", "r1")).toBeNull();
  });
});
