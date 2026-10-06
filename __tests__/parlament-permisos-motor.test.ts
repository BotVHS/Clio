import { describe, expect, it } from "vitest";
import {
  ACCIONS,
  ACCIO_PER_CLAU,
  FUNCIONALITATS,
  PERMISOS_CATALEG,
  PLANTILLES_ROL,
} from "@/lib/parlament-permisos-contracte";
import {
  accioDeLegacy,
  accionsDeRol,
  accionsQueExcedeixen,
  ambitDinsDe,
  avaluaAccio,
  calculaEfectius,
  dinsAmbitEfectiu,
  efectiusADTO,
  esPermisosRolInputValid,
  explicaAccio,
  legacyDesDeEfectius,
  normalitzaPermisosRol,
  potAtorgarOverride,
  potAtorgarRol,
  potEditarRol,
  potEsborrarRol,
  potGestionarMembre,
  type EntradaMotor,
  type MembreMotor,
  type RolMotor,
} from "@/lib/parlament-permisos-motor";
import { DEFAULT_PARLAMENT_ROLS } from "@/lib/parlament-espai-permissions";

const ARA = new Date("2026-10-06T12:00:00Z");

function rol(id: string, permisos: unknown, extra: Partial<RolMotor> = {}): RolMotor {
  return { id, nom: id, sistema: false, permisos, ...extra };
}

function entrada(membre: Partial<MembreMotor> | null, extra: Partial<EntradaMotor> = {}): EntradaMotor {
  return {
    master: false,
    clioAdmin: false,
    espaiActiu: true,
    ara: ARA,
    membre: membre ? { id: "m1", assignacions: [], overrides: [], ...membre } : null,
    ...extra,
  };
}

const LECTOR = rol("lector", { v: 2, nivells: { iniciatives: "VEURE", tauler: "VEURE", comissions: "VEURE" } });
const EDITOR = rol("editor", { v: 2, nivells: { iniciatives: "EDITAR", tauler: "EDITAR", comissions: "EDITAR" } });

describe("catàleg", () => {
  it("claus úniques i ben formades", () => {
    const claus = ACCIONS.map((a) => a.clau);
    expect(new Set(claus).size).toBe(claus.length);
    for (const f of FUNCIONALITATS) {
      expect(f.nivells[0]).toBe("CAP");
      for (const a of f.accions) {
        expect(a.clau.startsWith(`${f.clau}.`)).toBe(true);
        expect(f.nivells).toContain(a.nivellMinim);
      }
    }
    expect(PERMISOS_CATALEG.length).toBeGreaterThan(3);
  });

  it("les plantilles són vàlides i estables en normalitzar", () => {
    for (const p of PLANTILLES_ROL) {
      expect(esPermisosRolInputValid({ nivells: p.permisos.nivells, accions: p.permisos.accions }), p.clau).toBe(true);
      const n = normalitzaPermisosRol(p.permisos);
      for (const [k, v] of Object.entries(p.permisos.nivells)) expect(n.nivells[k], `${p.clau}.${k}`).toBe(v);
    }
  });
});

describe("normalització de JSON antic", () => {
  it("NONE/VIEW/EDIT → CAP/VEURE/màxim", () => {
    const n = normalitzaPermisosRol({ composicio: "EDIT", agenda: "VIEW", iniciatives: "VIEW", membres: "EDIT", desconeguda: "EDIT" });
    expect(n.v).toBe(2);
    expect(n.nivells.composicio).toBe("GESTIONAR");
    expect(n.nivells.agenda).toBe("VEURE");
    expect(n.nivells.iniciatives).toBe("VEURE");
    expect(n.nivells.membres).toBe("GESTIONAR");
    expect(n.nivells.notes_privades).toBe("CAP");
    expect(n.nivells).not.toHaveProperty("desconeguda");
  });

  it("tauler: EDIT → EDITAR, i amb tauler.sprints → GESTIONAR", () => {
    expect(normalitzaPermisosRol({ tauler: "EDIT" }).nivells.tauler).toBe("EDITAR");
    expect(normalitzaPermisosRol({ tauler: "EDIT", "tauler.sprints": "EDIT" }).nivells.tauler).toBe("GESTIONAR");
  });

  it("rols: VIEW antic (invàlid) → CAP; EDIT → GESTIONAR", () => {
    expect(normalitzaPermisosRol({ rols: "VIEW" }).nivells.rols).toBe("CAP");
    expect(normalitzaPermisosRol({ rols: "EDIT" }).nivells.rols).toBe("GESTIONAR");
  });

  it("entrades brutes → tot CAP", () => {
    for (const raw of [null, undefined, "x", 3, [], { v: 2, nivells: "x" }]) {
      const n = normalitzaPermisosRol(raw);
      expect(Object.values(n.nivells).every((v) => v === "CAP")).toBe(true);
    }
  });

  it("v2: retalla nivells no declarats i descarta excepcions desconegudes", () => {
    const n = normalitzaPermisosRol({ v: 2, nivells: { agenda: "GESTIONAR", auditoria: "EDITAR" }, accions: { "x.y": "PERMET", "tauler.comentar": "PERMET", "plens.veure": "NO" } });
    expect(n.nivells.agenda).toBe("VEURE");
    expect(n.nivells.auditoria).toBe("VEURE");
    expect(n.accions).toEqual({ "tauler.comentar": "PERMET" });
  });

  it("els rols per defecte antics conserven el comportament", () => {
    const diputat = DEFAULT_PARLAMENT_ROLS.find((r) => r.nom === "Diputat/da")!;
    const acc = new Set(accionsDeRol(diputat));
    expect(acc.has("tauler.gestionar_sprints")).toBe(true);
    expect(acc.has("iniciatives.seguir")).toBe(true);
    expect(acc.has("membres.veure")).toBe(true);
    expect(acc.has("membres.afegir")).toBe(false);
    const legacy = legacyDesDeEfectius(acc);
    for (const [k, v] of Object.entries(diputat.permisos)) {
      if (k === "rols") continue;
      expect(legacy[k], k).toBe(v);
    }
  });

  it("accioDeLegacy", () => {
    expect(accioDeLegacy("tauler", "VIEW")).toBe("tauler.veure");
    expect(accioDeLegacy("tauler", "EDIT")).toBe("tauler.editar");
    expect(accioDeLegacy("tauler.sprints", "EDIT")).toBe("tauler.gestionar_sprints");
    expect(accioDeLegacy("agenda", "EDIT")).toBe("agenda.veure");
    expect(accioDeLegacy("iniciatives.seguir")).toBe("iniciatives.seguir");
    expect(accioDeLegacy("inexistent")).toBeNull();
  });
});

describe("motor: unió de rols i denegació", () => {
  it("sense rols no hi ha res", () => {
    const ef = calculaEfectius(entrada({}));
    expect(ef.entrar).toBe(true);
    expect(ef.permeses.size).toBe(0);
  });

  it("unió de diversos rols", () => {
    const r1 = rol("a", { v: 2, nivells: { iniciatives: "VEURE" } });
    const r2 = rol("b", { v: 2, nivells: { tauler: "EDITAR" } });
    const ef = calculaEfectius(entrada({ assignacions: [{ rol: r1 }, { rol: r2 }] }));
    expect(ef.permeses.has("iniciatives.veure")).toBe(true);
    expect(ef.permeses.has("tauler.moure")).toBe(true);
    expect(ef.permeses.has("iniciatives.seguir")).toBe(false);
    expect(ef.nivells.tauler).toBe("EDITAR");
  });

  it("una excepció DENEGA d'un rol guanya sobre un altre rol que concedeix", () => {
    const r1 = EDITOR;
    const r2 = rol("restrictiu", { v: 2, nivells: {}, accions: { "tauler.esborrar": "DENEGA" } });
    const ent = entrada({ assignacions: [{ rol: r1 }, { rol: r2 }] });
    expect(avaluaAccio(ent, "tauler.esborrar").permes).toBe(false);
    expect(avaluaAccio(ent, "tauler.moure").permes).toBe(true);
  });

  it("override DENEGA guanya; override PERMET afegeix", () => {
    const ent = entrada({
      assignacions: [{ rol: EDITOR }],
      overrides: [
        { id: "o1", clau: "iniciatives.seguir", efecte: "DENEGA" },
        { id: "o2", clau: "auditoria.veure", efecte: "PERMET" },
      ],
    });
    const ef = calculaEfectius(ent);
    expect(ef.permeses.has("iniciatives.seguir")).toBe(false);
    expect(ef.permeses.has("iniciatives.notes")).toBe(true);
    expect(ef.permeses.has("auditoria.veure")).toBe(true);
  });

  it("override de funcionalitat amb nivell: PERMET fins a, DENEGA per sobre de", () => {
    const ent = entrada({
      assignacions: [{ rol: EDITOR }],
      overrides: [
        { id: "o1", clau: "tauler", efecte: "DENEGA", nivell: "VEURE" },
        { id: "o2", clau: "composicio", efecte: "PERMET", nivell: "VEURE" },
      ],
    });
    const ef = calculaEfectius(ent);
    expect(ef.permeses.has("tauler.veure")).toBe(true);
    expect(ef.permeses.has("tauler.moure")).toBe(false);
    expect(ef.permeses.has("composicio.veure")).toBe(true);
    expect(ef.permeses.has("composicio.editar")).toBe(false);
  });

  it("regla PARE: sense veure no hi ha la resta", () => {
    const ent = entrada({
      assignacions: [{ rol: EDITOR }],
      overrides: [{ id: "o1", clau: "tauler.veure", efecte: "DENEGA" }],
    });
    const ex = explicaAccio(ent, "tauler.moure");
    expect(ex.permes).toBe(false);
    expect(ex.passos.some((p) => p.tipus === "PARE")).toBe(true);
  });

  it("excepció PERMET d'un rol per sobre del nivell (becari pot comentar)", () => {
    const becari = PLANTILLES_ROL.find((p) => p.clau === "becari")!;
    const ef = calculaEfectius(entrada({ assignacions: [{ rol: rol("becari", becari.permisos) }] }));
    expect(ef.permeses.has("tauler.comentar")).toBe(true);
    expect(ef.permeses.has("tauler.moure")).toBe(false);
    expect(ef.permeses.has("iniciatives.exportar")).toBe(false);
    expect(ef.permeses.has("iniciatives.veure")).toBe(true);
  });
});

describe("motor: àmbits", () => {
  const salut = { organs: ["CSAL"] };

  it("rol amb àmbit: permès només dins l'àmbit", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR, ambit: salut }] });
    const ef = calculaEfectius(ent);
    expect(ef.permeses.has("comissions.veure")).toBe(true);
    expect(ef.ambits["comissions.veure"]).toEqual({ organs: ["CSAL"], tipologies: null, organsExclosos: [], tipologiesExcloses: [] });
    expect(avaluaAccio(ent, "comissions.veure", { organ: "CSAL" }).permes).toBe(true);
    expect(avaluaAccio(ent, "comissions.veure", { organ: "CTE" }).permes).toBe(false);
    // Funcionalitats sense abast: l'àmbit no hi aplica
    expect(ef.ambits["tauler.veure"]).toBeUndefined();
    expect(avaluaAccio(ent, "tauler.veure", { organ: "CTE" }).permes).toBe(true);
  });

  it("unió: un rol sense àmbit fa l'acció il·limitada", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR, ambit: salut }, { rol: LECTOR }] });
    const ef = calculaEfectius(ent);
    expect(ef.ambits["comissions.veure"]).toBeUndefined();
    expect(ef.ambits["comissions.anotar"]).toEqual({ organs: ["CSAL"], tipologies: null, organsExclosos: [], tipologiesExcloses: [] });
    expect(avaluaAccio(ent, "comissions.anotar", { organ: "CTE" }).permes).toBe(false);
    expect(avaluaAccio(ent, "comissions.veure", { organ: "CTE" }).permes).toBe(true);
  });

  it("tipologies per prefix", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR, ambit: { tipologies: ["250"] } }] });
    expect(avaluaAccio(ent, "iniciatives.veure", { tipologia: "250" }).permes).toBe(true);
    expect(avaluaAccio(ent, "iniciatives.veure", { tipologia: "314" }).permes).toBe(false);
  });

  it("àmbit del membre intersecta amb el dels rols", () => {
    const ent = entrada({ ambit: salut, assignacions: [{ rol: EDITOR }] });
    expect(avaluaAccio(ent, "iniciatives.veure", { organ: "CSAL", tipologia: "250" }).permes).toBe(true);
    expect(avaluaAccio(ent, "iniciatives.veure", { organ: "CTE" }).permes).toBe(false);
    expect(calculaEfectius(ent).ambits["iniciatives.veure"]?.organs).toEqual(["CSAL"]);
  });

  it("denegació amb àmbit exclou només aquell àmbit", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR }], overrides: [{ id: "o", clau: "comissions.veure", efecte: "DENEGA", ambit: { organs: ["CAI"] } }] });
    const ef = calculaEfectius(ent);
    expect(ef.permeses.has("comissions.veure")).toBe(true);
    expect(ef.ambits["comissions.veure"]?.organsExclosos).toEqual(["CAI"]);
    expect(avaluaAccio(ent, "comissions.veure", { organ: "CAI" }).permes).toBe(false);
    expect(avaluaAccio(ent, "comissions.veure", { organ: "CTE" }).permes).toBe(true);
    expect(dinsAmbitEfectiu(ef.ambits["comissions.veure"], { organ: "CAI" })).toBe(false);
    expect(dinsAmbitEfectiu(ef.ambits["comissions.veure"], { organ: "CTE" })).toBe(true);
  });

  it("ctx amb diverses claus d'òrgan (codi i sigla)", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR, ambit: salut }] });
    expect(avaluaAccio(ent, "comissions.veure", { organ: ["412", "CSAL"] }).permes).toBe(true);
  });
});

describe("motor: vigència i suspensió", () => {
  it("membre fora de vigència o suspès no entra", () => {
    expect(calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }], validFins: "2026-10-01" })).entrar).toBe(false);
    expect(calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }], validDesde: "2026-11-01" })).entrar).toBe(false);
    expect(calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }], validDesde: "2026-10-01", validFins: "2026-12-31" })).entrar).toBe(true);
    const s = calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }], suspes: true }));
    expect(s.entrar).toBe(false);
    expect(s.permeses.size).toBe(0);
  });

  it("rol i override fora de vigència s'ignoren", () => {
    const ent = entrada({
      assignacions: [{ rol: LECTOR }, { rol: EDITOR, validFins: "2026-09-30" }],
      overrides: [{ id: "o", clau: "tauler.veure", efecte: "DENEGA", validDesde: "2027-01-01" }],
    });
    const ef = calculaEfectius(ent);
    expect(ef.permeses.has("tauler.veure")).toBe(true);
    expect(ef.permeses.has("tauler.moure")).toBe(false);
    const ex = explicaAccio(ent, "tauler.moure");
    expect(ex.passos.some((p) => p.tipus === "FORA_DE_VIGENCIA" && p.efecte === "IGNORAT")).toBe(true);
  });

  it("espai inactiu: res (excepte admins de Clio en gestió)", () => {
    expect(calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }] }, { espaiActiu: false })).permeses.size).toBe(0);
    const admin = calculaEfectius(entrada(null, { espaiActiu: false, clioAdmin: true }));
    expect(admin.permeses.has("membres.excepcions")).toBe(true);
    expect(admin.permeses.has("tauler.veure")).toBe(false);
  });
});

describe("motor: MASTER i administradors de Clio", () => {
  it("MASTER ho pot tot, fins i tot amb denegacions", () => {
    const ef = calculaEfectius(entrada({ suspes: true, overrides: [{ id: "o", clau: "tauler.veure", efecte: "DENEGA" }] }, { master: true }));
    expect(ef.permeses.size).toBe(ACCIONS.length);
    expect(ef.mode).toBe("MASTER");
  });

  it("admin de Clio no membre: gestió sí, contingut no", () => {
    const ef = calculaEfectius(entrada(null, { clioAdmin: true }));
    expect(ef.entrar).toBe(true);
    expect(ef.mode).toBe("CLIO_ADMIN");
    expect(ef.permeses.has("rols.editar")).toBe(true);
    expect(ef.permeses.has("sincronitzacio.configurar")).toBe(true);
    expect(ef.permeses.has("plens.veure")).toBe(false);
  });

  it("DTO amb compatibilitat", () => {
    const dto = efectiusADTO(calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }] })));
    expect(dto.legacy.tauler).toBe("EDIT");
    expect(dto.legacy["tauler.sprints"]).toBe("NONE");
    expect(dto.legacy.membres).toBe("NONE");
    expect(dto.permeses).toContain("iniciatives.seguir");
  });
});

describe("guarda d'escalada", () => {
  const efGestor = calculaEfectius(
    entrada({ assignacions: [{ rol: rol("gestor", { v: 2, nivells: { rols: "GESTIONAR", membres: "GESTIONAR", tauler: "EDITAR", iniciatives: "VEURE" } }) }] })
  );
  const gestor = { master: false, clioAdmin: false, efectius: efGestor };

  it("no pot crear ni assignar rols amb més del que té", () => {
    expect(potAtorgarRol(gestor, { sistema: false, permisos: { v: 2, nivells: { tauler: "EDITAR" } } })).toBe(true);
    expect(potAtorgarRol(gestor, { sistema: false, permisos: { v: 2, nivells: { tauler: "GESTIONAR" } } })).toBe(false);
    expect(potAtorgarRol(gestor, { sistema: false, permisos: { v: 2, nivells: { iniciatives: "EDITAR" } } })).toBe(false);
    expect(potAtorgarRol(gestor, { sistema: true, permisos: {} })).toBe(false);
    expect(accionsQueExcedeixen(gestor, ["iniciatives.seguir", "tauler.moure"])).toEqual(["iniciatives.seguir"]);
  });

  it("rols de sistema protegits; admins de Clio sense límit", () => {
    const admin = { master: false, clioAdmin: true, efectius: calculaEfectius(entrada(null, { clioAdmin: true })) };
    expect(potEditarRol(admin, { sistema: true, permisos: {} })).toBe(false);
    expect(potEsborrarRol(admin, { sistema: true, permisos: {} })).toBe(false);
    expect(potAtorgarRol(admin, { sistema: true, permisos: {} })).toBe(true);
    expect(potEditarRol(gestor, { sistema: false, permisos: { v: 2, nivells: { tauler: "VEURE" } } })).toBe(true);
    expect(potEditarRol(gestor, { sistema: false, permisos: { v: 2, nivells: { plens: "VEURE" } } })).toBe(false);
  });

  it("sense rols.editar no edita cap rol", () => {
    const lector = { master: false, clioAdmin: false, efectius: calculaEfectius(entrada({ assignacions: [{ rol: EDITOR }] })) };
    expect(potEditarRol(lector, { sistema: false, permisos: {} })).toBe(false);
  });

  it("àmbit: qui té una acció restringida només la pot atorgar dins el seu àmbit", () => {
    const efScoped = calculaEfectius(
      entrada({ assignacions: [{ rol: rol("g", { v: 2, nivells: { membres: "GESTIONAR", comissions: "EDITAR" } }), ambit: { organs: ["CSAL"] } }] })
    );
    const actor = { master: false, clioAdmin: false, efectius: efScoped };
    const r = { sistema: false, permisos: { v: 2, nivells: { comissions: "VEURE" } } };
    expect(potAtorgarRol(actor, r)).toBe(false);
    expect(potAtorgarRol(actor, r, { organs: ["CSAL"] })).toBe(true);
    expect(potAtorgarRol(actor, r, { organs: ["CSAL", "CTE"] })).toBe(false);
    expect(ambitDinsDe(null, null)).toBe(true);
  });

  it("overrides: DENEGA sempre (amb membres.excepcions); PERMET només el que es té", () => {
    expect(potAtorgarOverride(gestor, { clau: "plens.veure", efecte: "DENEGA" })).toBe(true);
    expect(potAtorgarOverride(gestor, { clau: "plens.veure", efecte: "PERMET" })).toBe(false);
    expect(potAtorgarOverride(gestor, { clau: "tauler", efecte: "PERMET", nivell: "EDITAR" })).toBe(true);
    expect(potAtorgarOverride(gestor, { clau: "tauler", efecte: "PERMET" })).toBe(false);
  });

  it("no pot gestionar un membre amb més permisos", () => {
    expect(potGestionarMembre(gestor, ["tauler.moure"])).toBe(true);
    expect(potGestionarMembre(gestor, ["auditoria.veure"])).toBe(false);
  });
});

describe("explicador", () => {
  it("cadena de motius llegible", () => {
    const ent = entrada({ assignacions: [{ rol: EDITOR }], overrides: [{ id: "o9", clau: "iniciatives.seguir", efecte: "DENEGA" }] });
    const ex = explicaAccio(ent, "iniciatives.seguir");
    expect(ex.permes).toBe(false);
    expect(ex.passos.map((p) => p.tipus)).toEqual(["ROL", "OVERRIDE", "RESULTAT"]);
    expect(ex.passos[1].font).toEqual({ tipus: "override", id: "o9" });
    expect(ex.resum).toContain("denegada");
  });

  it("acció desconeguda", () => {
    expect(explicaAccio(entrada({}), "res.de.res").permes).toBe(false);
    expect(ACCIO_PER_CLAU["res.de.res"]).toBeUndefined();
  });
});
