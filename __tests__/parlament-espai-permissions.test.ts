import { describe, it, expect } from "vitest";
import {
  DEFAULT_PARLAMENT_ROLS,
  PARLAMENT_CARRECS,
  PARLAMENT_FEATURES,
  PARLAMENT_FEATURE_MAP,
  canAssignRolParlament,
  canEnterParlament,
  canParlament,
  emptyParlamentPermisos,
  fullParlamentPermisos,
  isParlamentCarrec,
  isValidParlamentPermisosInput,
  isValidParlamentSlug,
  normalizeParlamentPermisos,
  parlamentLevelAtLeast,
  parlamentPermisosWithin,
  permisosEfectiusParlament,
  rolPermisosParlament,
  slugifyParlament,
} from "@/lib/parlament-espai-permissions";
import { MUNICIPI_FEATURES } from "@/lib/municipi-permissions";
import { diffActivitat, type TascaSnapshot } from "@/lib/parlament-espai-activitat";
import { filtreAuditoriaWhere, llegirFiltresAuditoria } from "@/lib/parlament-espai-auditoria";
import { PARLAMENT_AUDIT_CATEGORIES, auditCategoryOf } from "@/lib/audit-labels";
import { FEATURE_MAP, SECTION_KEYS } from "@/lib/permissions-catalog";

describe("Parlament — catàleg de permisos", () => {
  it("té les claus de la base i les de les funcionalitats futures", () => {
    for (const k of ["tauler", "tauler.sprints", "membres", "rols", "configuracio", "auditoria", "iniciatives", "sincronitzacio", "agenda", "plens", "comissions"]) {
      expect(PARLAMENT_FEATURE_MAP[k], k).toBeDefined();
      expect(PARLAMENT_FEATURE_MAP[k].properament).toBeFalsy();
    }
    for (const k of ["tramitacio", "govern", "preparacio", "cerca"]) {
      expect(PARLAMENT_FEATURE_MAP[k], k).toBeDefined();
      expect(PARLAMENT_FEATURE_MAP[k].properament).toBe(true);
    }
  });

  it("claus úniques, nivells començant per NONE i pares existents", () => {
    const keys = PARLAMENT_FEATURES.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of PARLAMENT_FEATURES) {
      expect(f.levels[0]).toBe("NONE");
      if (f.parent) expect(PARLAMENT_FEATURE_MAP[f.parent]).toBeDefined();
    }
  });

  it("és independent del catàleg municipal (no en reutilitza la clau de gestió de permisos)", () => {
    expect(PARLAMENT_FEATURE_MAP["permisos"]).toBeUndefined();
    expect(PARLAMENT_FEATURE_MAP["decrets"]).toBeUndefined();
    expect(MUNICIPI_FEATURES.some((f) => f.key === "rols")).toBe(false);
  });

  it("el catàleg global declara la secció «parlament», tancada per defecte", () => {
    expect(SECTION_KEYS).toContain("parlament");
    expect(FEATURE_MAP["parlament"].defaultLevel).toBe("NONE");
    expect(FEATURE_MAP["parlament"].levels).toEqual(["NONE", "VIEW", "EDIT"]);
  });
});

describe("Parlament — normalització i validació", () => {
  it("absència = NONE i claus desconegudes fora", () => {
    const p = normalizeParlamentPermisos({ tauler: "EDIT", desconeguda: "EDIT" });
    expect(p.tauler).toBe("EDIT");
    expect(p.membres).toBe("NONE");
    expect(p).not.toHaveProperty("desconeguda");
    expect(Object.keys(p).sort()).toEqual(PARLAMENT_FEATURES.map((f) => f.key).sort());
  });

  it("retalla nivells no permesos i aplica la cascada pare → fill", () => {
    expect(normalizeParlamentPermisos({ auditoria: "EDIT" }).auditoria).toBe("VIEW");
    expect(normalizeParlamentPermisos({ rols: "VIEW" }).rols).toBe("NONE");
    expect(normalizeParlamentPermisos({ tauler: "NONE", "tauler.sprints": "EDIT" })["tauler.sprints"]).toBe("NONE");
    expect(normalizeParlamentPermisos({ tauler: "VIEW", "tauler.sprints": "EDIT" })["tauler.sprints"]).toBe("EDIT");
  });

  it("tolera entrades malformades", () => {
    for (const raw of [null, undefined, "x", 3, ["tauler"]]) {
      expect(normalizeParlamentPermisos(raw)).toEqual(emptyParlamentPermisos());
    }
  });

  it("valida l'entrada de l'API", () => {
    expect(isValidParlamentPermisosInput({ tauler: "EDIT", rols: "EDIT" })).toBe(true);
    expect(isValidParlamentPermisosInput({ rols: "VIEW" })).toBe(false);
    expect(isValidParlamentPermisosInput({ decrets: "VIEW" })).toBe(false);
    expect(isValidParlamentPermisosInput(["tauler"])).toBe(false);
    expect(isValidParlamentPermisosInput(null)).toBe(false);
  });

  it("el rol de sistema té sempre tots els permisos", () => {
    expect(rolPermisosParlament({ sistema: true, permisos: {} })).toEqual(fullParlamentPermisos());
    expect(rolPermisosParlament({ sistema: false, permisos: { tauler: "VIEW" } }).tauler).toBe("VIEW");
  });
});

describe("Parlament — rols per defecte", () => {
  it("un Administrador de sistema i la resta sense gestió de rols", () => {
    const sistema = DEFAULT_PARLAMENT_ROLS.filter((r) => r.sistema);
    expect(sistema).toHaveLength(1);
    expect(sistema[0].permisos).toEqual(fullParlamentPermisos());
    for (const r of DEFAULT_PARLAMENT_ROLS.filter((x) => !x.sistema)) {
      expect(r.permisos.rols, r.nom).toBe("NONE");
      expect(r.permisos.auditoria, r.nom).toBe("NONE");
      expect(normalizeParlamentPermisos(r.permisos), r.nom).toEqual(r.permisos);
    }
  });

  it("Consulta només llegeix", () => {
    const c = DEFAULT_PARLAMENT_ROLS.find((r) => r.nom === "Consulta")!;
    expect(Object.values(c.permisos).every((l) => l !== "EDIT")).toBe(true);
  });
});

describe("Parlament — decisions d'accés", () => {
  const rolAssessor = { sistema: false, permisos: { tauler: "EDIT", membres: "VIEW" } };

  it("un membre d'un espai actiu rep els permisos del seu rol", () => {
    const permisos = permisosEfectiusParlament({ rol: rolAssessor, espaiActiu: true, clioAdmin: false });
    const access = { espai: { actiu: true }, membre: { id: "m" }, permisos, clioAdmin: false };
    expect(canEnterParlament(access)).toBe(true);
    expect(canParlament(access, "tauler", "EDIT")).toBe(true);
    expect(canParlament(access, "membres", "EDIT")).toBe(false);
    expect(canParlament(access, "configuracio")).toBe(false);
  });

  it("sense ser membre no s'hi entra ni es té cap permís", () => {
    const permisos = permisosEfectiusParlament({ rol: null, espaiActiu: true, clioAdmin: false });
    expect(permisos).toEqual(emptyParlamentPermisos());
    expect(canEnterParlament({ espai: { actiu: true }, membre: null, permisos, clioAdmin: false })).toBe(false);
  });

  it("un espai desactivat no dona accés als membres", () => {
    const permisos = permisosEfectiusParlament({ rol: { sistema: true, permisos: {} }, espaiActiu: false, clioAdmin: false });
    expect(permisos).toEqual(emptyParlamentPermisos());
    expect(canEnterParlament({ espai: { actiu: false }, membre: { id: "m" }, permisos, clioAdmin: false })).toBe(false);
  });

  it("un admin de Clio gestiona l'espai però no en veu el contingut si no n'és membre", () => {
    const permisos = permisosEfectiusParlament({ rol: null, espaiActiu: true, clioAdmin: true });
    const access = { espai: { actiu: true }, membre: null, permisos, clioAdmin: true };
    expect(canEnterParlament(access)).toBe(true);
    expect(canParlament(access, "membres", "EDIT")).toBe(true);
    expect(canParlament(access, "rols", "EDIT")).toBe(true);
    expect(canParlament(access, "configuracio", "EDIT")).toBe(true);
    expect(canParlament(access, "auditoria")).toBe(true);
    expect(canParlament(access, "tauler")).toBe(false);
    expect(canParlament(access, "plens")).toBe(false);
  });

  it("qui només gestiona membres no pot assignar rols amb més permisos que els seus", () => {
    const gestor = { permisos: normalizeParlamentPermisos({ membres: "EDIT", tauler: "EDIT" }), clioAdmin: false };
    expect(canAssignRolParlament(gestor, { sistema: false, permisos: { tauler: "VIEW" } })).toBe(true);
    expect(canAssignRolParlament(gestor, { sistema: false, permisos: { tauler: "EDIT", configuracio: "VIEW" } })).toBe(false);
    expect(canAssignRolParlament(gestor, { sistema: true, permisos: {} })).toBe(false);
  });

  it("qui gestiona rols (o un admin de Clio) pot assignar qualsevol rol", () => {
    const gestorRols = { permisos: normalizeParlamentPermisos({ rols: "EDIT", membres: "EDIT" }), clioAdmin: false };
    expect(canAssignRolParlament(gestorRols, { sistema: true, permisos: {} })).toBe(true);
    expect(canAssignRolParlament({ permisos: emptyParlamentPermisos(), clioAdmin: true }, { sistema: true, permisos: {} })).toBe(true);
  });

  it("parlamentPermisosWithin i parlamentLevelAtLeast", () => {
    expect(parlamentPermisosWithin(emptyParlamentPermisos(), fullParlamentPermisos())).toBe(true);
    expect(parlamentPermisosWithin(fullParlamentPermisos(), emptyParlamentPermisos())).toBe(false);
    expect(parlamentLevelAtLeast(undefined, "VIEW")).toBe(false);
    expect(parlamentLevelAtLeast("EDIT", "VIEW")).toBe(true);
    expect(parlamentLevelAtLeast("NONE", "NONE")).toBe(true);
  });
});

describe("Parlament — slugs i càrrecs", () => {
  it("slugs vàlids i reservats", () => {
    expect(isValidParlamentSlug("grup-xv")).toBe(true);
    expect(isValidParlamentSlug("espais")).toBe(false);
    expect(isValidParlamentSlug("-x")).toBe(false);
    expect(isValidParlamentSlug("Majúscules")).toBe(false);
    expect(isValidParlamentSlug(undefined)).toBe(false);
  });

  it("slugify treu accents, apòstrofs i punts volats", () => {
    expect(slugifyParlament("Grup Parlamentari · XV legislatura")).toBe("grup-parlamentari-xv-legislatura");
    expect(slugifyParlament("L'Aliança")).toBe("lalianca");
    expect(isValidParlamentSlug(slugifyParlament("Grup Parlamentari d'Aliança Catalana"))).toBe(true);
  });

  it("càrrecs", () => {
    expect(PARLAMENT_CARRECS).toEqual(["DIPUTAT", "PORTAVEU", "ASSESSOR", "PREMSA", "COORDINACIO", "ALTRE"]);
    expect(isParlamentCarrec("PORTAVEU")).toBe(true);
    expect(isParlamentCarrec("REGIDOR")).toBe(false);
  });
});

describe("Parlament — historial del tauler i auditoria", () => {
  const base: TascaSnapshot = {
    titol: "Preparar la moció",
    columna: { id: "c1", nom: "Per fer" },
    sprint: null,
    prioritat: "MITJANA",
    tipus: "TASCA",
    punts: null,
    dataLimit: null,
    assignats: [],
  };

  it("diffActivitat detecta canvis d'estat i assignacions", () => {
    const despres: TascaSnapshot = { ...base, columna: { id: "c2", nom: "En curs" }, assignats: [{ id: "u1", name: "Anna" }] };
    const ev = diffActivitat(base, despres);
    expect(ev.map((e) => e.tipus)).toEqual(["ESTAT", "ASSIGNAT"]);
    expect(diffActivitat(base, base)).toEqual([]);
  });

  it("l'auditoria queda sempre dins de l'espai i les categories són les del Parlament", () => {
    const f = llegirFiltresAuditoria(new URLSearchParams("categoria=tauler&q=x"));
    const where = filtreAuditoriaWhere("esp1", f) as { AND: Array<Record<string, unknown>> };
    expect(where.AND[where.AND.length - 1]).toEqual({ espaiId: "esp1" });
    expect(llegirFiltresAuditoria(new URLSearchParams("categoria=decrets")).categoria).toBeNull();
    expect(auditCategoryOf("PARLAMENT_TASCA_CREATE", PARLAMENT_AUDIT_CATEGORIES)?.id).toBe("tauler");
    expect(auditCategoryOf("PARLAMENT_MEMBRE_ADD", PARLAMENT_AUDIT_CATEGORIES)?.id).toBe("membres");
    expect(auditCategoryOf("MUNICIPI_MEMBRE_ADD", PARLAMENT_AUDIT_CATEGORIES)).toBeNull();
  });
});
