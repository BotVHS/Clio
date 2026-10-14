/**
 * Dia D — RGPD: xifratge de DNI/telèfon, minimització als llistats, abast de les meses
 * per actor i redacció de PII a l'auditoria.
 */
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.ENCRYPTION_KEY = "a".repeat(64);
  process.env.NEXTAUTH_SECRET = "secret-de-prova";
});
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

import type { DiaDPersona } from "@prisma/client";
import { DadaInvalida, desxifra, minimitzaPersona, xifraDadesPersona } from "@/lib/diad";
import { filtreMesesAmbit, potMesa } from "@/lib/diad-acces";
import { esDestinatari } from "@/lib/diad-missatges";
import { sanitizeDetails } from "@/lib/audit-logger";

function persona(extra: Partial<DiaDPersona>): DiaDPersona {
  return {
    id: "p1",
    eleccioId: "e1",
    nom: "Anna Roca",
    dniXifrat: null,
    dniHash: null,
    dniFinal: null,
    telefonXifrat: null,
    telefonHash: null,
    emailXifrat: null,
    userId: null,
    rolPrincipal: "INTERVENTOR",
    municipiIne: "08019",
    mesaPreferidaId: null,
    notes: null,
    consentimentAt: null,
    actiu: true,
    creatPerId: null,
    createdAt: new Date("2027-01-01T00:00:00Z"),
    updatedAt: new Date("2027-01-01T00:00:00Z"),
    ...extra,
  };
}

describe("xifratge de dades de persones", () => {
  it("xifra DNI i telèfon, en desa el hash i els 4 darrers caràcters", () => {
    const x = xifraDadesPersona({ dni: "12345678-z", telefon: "612 345 678", email: "Anna@Exemple.cat" });
    expect(x.dniXifrat).not.toContain("12345678");
    expect(x.dniFinal).toBe("678Z");
    expect(x.dniHash).toMatch(/^[a-f0-9]{64}$/);
    expect(desxifra(x.dniXifrat, "diad.dni")).toBe("12345678Z");
    expect(desxifra(x.telefonXifrat, "diad.telefon")).toBe("34612345678");
    expect(desxifra(x.emailXifrat, "diad.email")).toBe("anna@exemple.cat");
    expect(xifraDadesPersona({ dni: "12345678Z" }).dniHash).toBe(x.dniHash);
  });

  it("rebutja DNI invàlids i permet esborrar camps", () => {
    expect(() => xifraDadesPersona({ dni: "12345678A" })).toThrow(DadaInvalida);
    expect(xifraDadesPersona({ dni: null, telefon: "" })).toEqual({ dniXifrat: null, dniHash: null, dniFinal: null, telefonXifrat: null, telefonHash: null });
    expect(xifraDadesPersona({})).toEqual({});
  });

  it("els llistats només porten màscares", () => {
    const x = xifraDadesPersona({ dni: "12345678Z", telefon: "612345678" });
    const m = minimitzaPersona(persona(x));
    const s = JSON.stringify(m);
    expect(m.dniMascara).toBe("***678Z");
    expect(m.telefonMascara).toBe("6••••••78");
    expect(s).not.toContain("12345678");
    expect(s).not.toContain("612345678");
    expect(s).not.toContain("Xifrat");
  });

  it("desxifra no llança amb dades malmeses", () => {
    expect(desxifra("no:es:valid", "x")).toBeNull();
    expect(desxifra(null, "x")).toBeNull();
  });
});

describe("abast de meses per actor", () => {
  const mesa = { id: "m1", colegiId: "c1", municipiIne: "08187", comarcaCodi: "40", vegueriaCodi: "01" };
  const buit = { assignacions: [], ambits: [], warroom: false, warroomEdit: false };
  const assig = (x: object) => ({ id: "a", rol: "INTERVENTOR" as const, mesaId: null, colegiId: null, municipiIne: null, torn: "COMPLET" as const, estatAcreditacio: "ACREDITADA" as const, ...x });

  it("assignació directa, apoderat de col·legi o municipi, coordinador i war room", () => {
    expect(potMesa(buit, mesa)).toBe(false);
    expect(potMesa({ ...buit, assignacions: [assig({ mesaId: "m1" })] }, mesa)).toBe(true);
    expect(potMesa({ ...buit, assignacions: [assig({ mesaId: "m2" })] }, mesa)).toBe(false);
    expect(potMesa({ ...buit, assignacions: [assig({ rol: "APODERAT", colegiId: "c1" })] }, mesa)).toBe(true);
    expect(potMesa({ ...buit, assignacions: [assig({ rol: "APODERAT", municipiIne: "08187" })] }, mesa)).toBe(true);
    expect(potMesa({ ...buit, ambits: [{ nivell: "COMARCA", comarcaCodi: "40" }] }, mesa)).toBe(true);
    expect(potMesa({ ...buit, ambits: [{ nivell: "COMARCA", comarcaCodi: "41" }] }, mesa)).toBe(false);
    // War room: llegir amb VIEW; escriure només amb EDIT
    expect(potMesa({ ...buit, warroom: true }, mesa)).toBe(false);
    expect(potMesa({ ...buit, warroom: true }, mesa, true)).toBe(true);
    expect(potMesa({ ...buit, warroom: true, warroomEdit: true }, mesa)).toBe(true);
  });

  it("filtre Prisma per àmbits", () => {
    expect(filtreMesesAmbit({ ambits: [{ nivell: "NACIONAL" }], warroom: false })).toBeNull();
    expect(filtreMesesAmbit({ ambits: [{ nivell: "MUNICIPI", municipiIne: "08019" }, { nivell: "COLEGI", colegiId: "c9" }], warroom: false })).toEqual({ OR: [{ municipiIne: "08019" }, { colegiId: "c9" }] });
    expect(filtreMesesAmbit({ ambits: [], warroom: false })).toEqual({ OR: [{ id: "__cap__" }] });
  });
});

describe("destinataris dels avisos", () => {
  const p = { id: "p1", rolPrincipal: "INTERVENTOR" as const, rols: ["INTERVENTOR" as const], ubicacions: [{ colegiId: "c1", municipiIne: "08187", comarcaCodi: "40", vegueriaCodi: "01" }] };
  it("per àmbit i per rol", () => {
    expect(esDestinatari(p, {})).toBe(true);
    expect(esDestinatari(p, { destiNivell: "COMARCA", destiRef: "40" })).toBe(true);
    expect(esDestinatari(p, { destiNivell: "MUNICIPI", destiRef: "08019" })).toBe(false);
    expect(esDestinatari(p, { destiRol: "APODERAT" })).toBe(false);
    expect(esDestinatari(p, { destiNivell: "COLEGI", destiRef: "c1", destiRol: "INTERVENTOR" })).toBe(true);
  });
});

describe("auditoria sense PII", () => {
  it("dni i telefon es redacten als details", () => {
    expect(sanitizeDetails({ dni: "12345678Z", telefon: "612", camps: ["dni", "telefon"], personaId: "p1" })).toEqual({ dni: "[REDACTED]", telefon: "[REDACTED]", camps: "dni,telefon", personaId: "p1" });
  });
});
