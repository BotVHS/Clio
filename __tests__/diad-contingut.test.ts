import { describe, expect, it } from "vitest";
import { CHECKLISTS, checklistPerEleccio, itemChecklist, SECCIONS_CHECKLIST } from "@/lib/diad-checklists";
import { CATALEG_INCIDENCIES, INCIDENCIES_RAPIDES, tipusIncidencia, escalaDirecte } from "@/lib/diad-incidencies";
import { PLANTILLES, emplenaPlantilla, emplenaText, plantillaPerIncidencia, variablesDeContext } from "@/lib/diad-plantilles";
import { qualificaPapereta, calReclamar } from "@/lib/diad-paperetes";
import { GUIA, cercaGuia } from "@/lib/diad-guia";
import { parseMissatgeCurt, progresFase } from "@/lib/diad-core";

describe("checklists", () => {
  it("ids únics i estables, amb secció coherent", () => {
    const ids = CHECKLISTS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of CHECKLISTS) {
      expect(i.id.startsWith(`${i.seccio}-`), i.id).toBe(true);
      expect(i.fase).toBe(SECCIONS_CHECKLIST[i.seccio].fase);
    }
    expect(CHECKLISTS.length).toBeGreaterThan(120);
  });

  it("tota incidència referenciada existeix al catàleg", () => {
    for (const i of CHECKLISTS) if (i.incidencia) expect(tipusIncidencia(i.incidencia), `${i.id} → ${i.incidencia}`).not.toBeNull();
  });

  it("filtra per tipus d'elecció", () => {
    const mun = checklistPerEleccio("MUNICIPALS", { poblacio: 5000 });
    expect(mun.some((i) => i.id === "PRE-12")).toBe(true);
    expect(mun.some((i) => i.id === "PRE-13")).toBe(false);
    expect(mun.some((i) => i.id === "ESC-14")).toBe(false);
    expect(checklistPerEleccio("MUNICIPALS", { poblacio: 200 }).some((i) => i.id === "ESC-14")).toBe(true);
    expect(checklistPerEleccio("GENERALS").some((i) => i.id === "ESC-15")).toBe(true);
    expect(checklistPerEleccio("PARLAMENT").some((i) => i.id === "ESC-02")).toBe(false);
    expect(checklistPerEleccio("PARLAMENT", { concurrents: true }).some((i) => i.id === "ESC-02")).toBe(true);
    expect(itemChecklist("CON-01")?.critic).toBe(true);
  });

  it("progrés de fase amb crítics", () => {
    const items = checklistPerEleccio("MUNICIPALS", { fase: "CONSTITUCIO" });
    const p = progresFase(items, new Map([["CON-01", "SI"], ["CON-02", "NO"]]));
    expect(p.fets).toBe(2);
    expect(p.criticsNo).toBe(1);
    expect(p.criticsPendents).toBe(p.critics - 2);
  });
});

describe("catàleg d'incidències", () => {
  it("codis únics i plantilles existents", () => {
    const codis = CATALEG_INCIDENCIES.map((i) => i.codi);
    expect(new Set(codis).size).toBe(codis.length);
    const ids = new Set(PLANTILLES.map((p) => p.id));
    for (const i of CATALEG_INCIDENCIES) for (const p of i.plantilles) expect(ids.has(p), `${i.codi} → ${p}`).toBe(true);
  });
  it("gravetat S1 → CRITICA i escalat directe", () => {
    const t = tipusIncidencia("INC-VOT-13")!;
    expect(t.gravetat).toBe("CRITICA");
    expect(escalaDirecte(t)).toBe(true);
    expect(escalaDirecte(tipusIncidencia("INC-CON-10")!)).toBe(false);
  });
  it("incidències ràpides apunten al catàleg", () => {
    for (const r of INCIDENCIES_RAPIDES) expect(tipusIncidencia(r.codi)).not.toBeNull();
  });
});

describe("plantilles", () => {
  it("T-01..T-11 en català i castellà, sense variables no declarades", () => {
    expect(PLANTILLES.map((p) => p.id)).toEqual(["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07", "T-08", "T-09", "T-10", "T-11"]);
    for (const p of PLANTILLES) {
      const declarades = new Set(p.variables.map((v) => v.clau));
      for (const idioma of ["ca", "es"] as const) {
        const usades = Array.from(p.text[idioma].matchAll(/\{\{\s*(\w+)\s*\}\}/g)).map((m) => m[1]);
        for (const u of usades) expect(declarades.has(u), `${p.id}/${idioma}: ${u}`).toBe(true);
      }
    }
  });
  it("emplena i marca pendents", () => {
    const r = emplenaPlantilla("T-01", { nom: "Anna", seccio: "001", mesa: "A" }, "ca")!;
    expect(r.text).toContain("Anna, amb DNI ________");
    expect(r.pendents).toContain("dni");
    expect(r.pendents).not.toContain("nom");
    expect(emplenaPlantilla("T-99", {})).toBeNull();
  });
  it("variables de context i fragment per incidència", () => {
    const v = variablesDeContext({
      persona: { nom: "Anna", rol: "APODERAT" },
      mesa: { municipiIne: "08019", districte: "01", seccio: "001", mesa: "A", municipiNom: "Barcelona" },
      idioma: "es",
      ara: new Date("2027-05-23T08:00:00Z"),
    });
    expect(v.rol).toBe("apoderado");
    expect(v.codi).toBe("08-019-01-001-A");
    expect(v.hora).toBe("10:00");
    const f = plantillaPerIncidencia("INC-ACT-02");
    expect(f.plantillaId).toBe("T-04");
    expect(emplenaText(f.fragment!, { V: 10, N: 1, B: 1, sumaCandidatures: 9, suma: 11 }).text).toContain("consigna 10 votants");
  });
});

describe("assistent «És vàlid?»", () => {
  const base = { tipusEleccio: "MUNICIPALS" as const, teSobre: true, sobreOficial: true, paperetes: 1, paperetaOficial: true };
  it("casos de la taula 3.8.1", () => {
    expect(qualificaPapereta(base).qualificacio).toBe("VALID");
    expect(qualificaPapereta({ ...base, paperetes: 0 }).qualificacio).toBe("BLANC");
    expect(qualificaPapereta({ ...base, teSobre: false }).qualificacio).toBe("NUL");
    expect(qualificaPapereta({ ...base, paperetes: 2 }).qualificacio).toBe("VALID");
    expect(qualificaPapereta({ ...base, paperetes: 2, candidaturesDiferents: true }).qualificacio).toBe("NUL");
    expect(qualificaPapereta({ ...base, senyal: "NEUTRE" }).qualificacio).toBe("VALID");
    expect(qualificaPapereta({ ...base, senyal: "RETRET" }).qualificacio).toBe("NUL");
    expect(qualificaPapereta({ ...base, llegendes: true }).qualificacio).toBe("NUL");
    expect(qualificaPapereta({ ...base, trencada: true, alteracioAccidental: true }).qualificacio).toBe("VALID");
    expect(qualificaPapereta({ ...base, candidaturaRetirada: true }).qualificacio).toBe("BLANC");
    expect(qualificaPapereta({ ...base, poblacio: 90, marques: 3 }).qualificacio).toBe("NUL");
    expect(qualificaPapereta({ ...base, poblacio: 200, marques: 4 }).qualificacio).toBe("VALID");
    expect(qualificaPapereta({ ...base, poblacio: 200, marques: 0 }).qualificacio).toBe("BLANC");
    expect(qualificaPapereta({ ...base, tipusEleccio: "GENERALS", senat: true, marques: 4 }).qualificacio).toBe("NUL");
  });
  it("reclamar si la mesa discrepa", () => {
    expect(calReclamar("VALID", "NUL", true)).toEqual({ reclamar: true, prioritari: true });
    expect(calReclamar("NUL", "NUL", false).reclamar).toBe(false);
  });
});

describe("guia legal", () => {
  it("fitxes amb incidència i plantilla existents i cerca", () => {
    for (const f of GUIA) {
      if (f.incidencia) expect(tipusIncidencia(f.incidencia)).not.toBeNull();
    }
    expect(cercaGuia("paperetes")[0].id).toBe("PAPERETES");
    expect(cercaGuia("còpia acta")[0].id).toBe("COPIA-ACTA");
    expect(cercaGuia("").length).toBe(GUIA.length);
  });
});

describe("missatge curt (pla C)", () => {
  it("format amb dos punts", () => {
    const m = parseMissatgeCurt("M 08-019-01-001-A V:312 N:3 B:4 AC:57 PSC:120");
    expect(m.mesa?.codi).toBe("08-019-01-001-A");
    expect(m).toMatchObject({ votants: 312, nuls: 3, blanc: 4 });
    expect(m.candidatures).toEqual([{ sigles: "AC", vots: 57 }, { sigles: "PSC", vots: 120 }]);
    expect(m.errors).toEqual([]);
  });
  it("format compacte amb cens i separacions", () => {
    const m = parseMissatgeCurt("ACTA 0801901001A C612 V431 AC74 ERC 33");
    expect(m.electors).toBe(612);
    expect(m.votants).toBe(431);
    expect(m.candidatures).toEqual([{ sigles: "AC", vots: 74 }, { sigles: "ERC", vots: 33 }]);
  });
  it("codi curt i errors", () => {
    const m = parseMissatgeCurt("ACTA 3B V10 hola");
    expect(m.mesa).toBeNull();
    expect(m.mesaText).toBe("3B");
    expect(m.errors.length).toBe(1);
    expect(parseMissatgeCurt("res").errors).toContain("Falten els votants (V)");
  });
});
