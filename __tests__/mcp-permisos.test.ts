/** Abast de les claus MCP i dels accessos OAuth (lib/mcp-permisos.ts). */

import { describe, expect, it } from "vitest";
import {
  PERMISOS_COMPLETS, PERMISOS_LEGACY, PLANTILLES_PERMISOS, esComplet, filtrarMunicipis, motiuRebuig, normalitzarPermisos, permetEina, permetLectura,
  permisosAScope, permisosDesats, resumPermisos, scopeAPermisos,
} from "@/lib/mcp-permisos";
import { CATALEG_EINES } from "@/lib/mcp-cataleg";

describe("permisos MCP", () => {
  it("normalitza i rebutja permisos incorrectes", () => {
    expect(normalitzarPermisos({ ambits: { decrets: "ESCRIPTURA", corpus: "ESCRIPTURA", plens: "CAP" }, municipis: ["Vic", "vic"] })).toEqual({
      ambits: { decrets: "ESCRIPTURA", corpus: "LECTURA" }, // corpus no té escriptura
      municipis: ["vic"],
    });
    expect(() => normalitzarPermisos({ ambits: {} })).toThrow(/com a mínim/);
    expect(() => normalitzarPermisos({ ambits: { inventat: "LECTURA" } })).toThrow(/desconegut/);
    expect(() => normalitzarPermisos({ ambits: { plens: "TOT" } })).toThrow(/Nivell/);
    expect(() => normalitzarPermisos({ ambits: { plens: "LECTURA" }, municipis: ["../x"] })).toThrow(/identificador/);
  });

  it("les claus sense abast desat tenen accés complet llevat de les reunions; les corruptes, cap", () => {
    // Claus antigues: complet llevat de les reunions (opt-in)
    expect(permisosDesats(null)).toEqual(PERMISOS_LEGACY);
    expect(permisosDesats(null).ambits.reunions).toBeUndefined();
    expect(permisosDesats(null).ambits.plens).toBe("ESCRIPTURA");
    expect(esComplet(permisosDesats(null))).toBe(false);
    expect(permisosDesats({ ambits: "x" })).toEqual({ ambits: {}, municipis: [] });
  });

  it("comprova àmbit, nivell i municipi de cada crida", () => {
    const p = { ambits: { decrets: "ESCRIPTURA" as const, plens: "LECTURA" as const }, municipis: ["vic"] };
    expect(motiuRebuig(p, "crear_decret", { slug: "vic" })).toBeNull();
    expect(motiuRebuig(p, "crear_decret", { slug: "masnou" })).toMatch(/masnou/);
    expect(motiuRebuig(p, "enviar_analisi", { slug: "vic" })).toMatch(/LECTURA/);
    expect(motiuRebuig(p, "llistar_juntes", { slug: "vic" })).toMatch(/no té accés/);
    expect(motiuRebuig(p, "analitzar_ia_clio", { slug: "vic", tipus: "DECRET" })).toBeNull();
    expect(motiuRebuig(p, "analitzar_ia_clio", { slug: "vic", tipus: "JUNTA" })).toMatch(/Junta/);
    expect(motiuRebuig(p, "iniciar_pujada", {})).toBeNull();
    expect(motiuRebuig(PLANTILLES_PERMISOS[0].permisos, "iniciar_pujada", {})).toMatch(/escriptura/);
    // Parlament: el slug és el d'un espai parlamentari, no es filtra per municipi
    expect(motiuRebuig({ ambits: { parlament: "LECTURA" }, municipis: ["vic"] }, "parlament_obtenir_analisis", { slug: "grup-parlamentari" })).toBeNull();
    expect(motiuRebuig(p, "eina_inventada")).toMatch(/desconeguda/);
  });

  it("decideix la visibilitat de les eines", () => {
    const lectura = PLANTILLES_PERMISOS.find((x) => x.id === "lectura")!.permisos;
    for (const [nom, e] of Object.entries(CATALEG_EINES)) {
      expect(permetEina(lectura, e), nom).toBe(e.acces === "LECTURA" && !e.pujada);
      expect(permetEina(PERMISOS_COMPLETS, e), nom).toBe(true);
    }
  });

  it("recursos i llistes de municipis", () => {
    const p = { ambits: { plens: "LECTURA" as const }, municipis: ["vic"] };
    expect(permetLectura(p, "plens", "vic")).toBe(true);
    expect(permetLectura(p, "plens", "masnou")).toBe(false);
    expect(permetLectura(p, "decrets", "vic")).toBe(false);
    expect(filtrarMunicipis(p, [{ slug: "vic" }, { slug: "masnou" }])).toEqual([{ slug: "vic" }]);
  });

  it("converteix d'anada i tornada a scopes OAuth", () => {
    const p = { ambits: { decrets: "ESCRIPTURA" as const, plens: "LECTURA" as const }, municipis: ["vic"] };
    const scope = permisosAScope(p);
    expect(scope).toBe("clio:plens:read clio:decrets:write clio:municipi:vic");
    expect(scopeAPermisos(`mcp ${scope}`)).toEqual(p);
    // Clients sense scopes de Clio (o tokens anteriors): accés complet, com fins ara
    expect(scopeAPermisos("mcp")).toEqual(PERMISOS_LEGACY);
    expect(scopeAPermisos(null)).toEqual(PERMISOS_LEGACY);
    // Scopes de Clio però cap de vàlid: cap accés (mai ampliar)
    expect(scopeAPermisos("clio:inventat:write")).toEqual({ ambits: {}, municipis: [] });
    expect(resumPermisos(p)).toBe("escriptura a 1 àmbit, lectura a 1 àmbit · 1 municipi");
  });
});
