/**
 * Regressions trobades a la QA del mòdul Municipi: validació de dates que
 * arriben a l'API del tauler (targetes i sprints) i casos límit de la lògica
 * pura compartida amb el client (cerca per clau, còpies, etiquetes, slugs).
 */
import { describe, expect, it } from "vitest";
import { isDataLimitValida, isDiaValid, normalitzaEtiquetes, prefixClau } from "@/lib/municipi-tauler";
import { coincideixCerca, titolCopia } from "@/lib/municipi-activitat";
import { isValidMunicipiSlug, municipiSlugFromHost, slugifyMunicipi } from "@/lib/municipi-permissions";

describe("isDiaValid", () => {
  it("accepta dies reals", () => {
    expect(isDiaValid("2026-10-15")).toBe(true);
    expect(isDiaValid("2028-02-29")).toBe(true); // any de traspàs
    expect(isDiaValid("2026-12-31")).toBe(true);
  });

  it("rebutja dies que JavaScript desbordaria en silenci o que donen Invalid Date", () => {
    expect(isDiaValid("2026-02-30")).toBe(false); // new Date → 2 de març
    expect(isDiaValid("2026-02-29")).toBe(false); // 2026 no és de traspàs
    expect(isDiaValid("2026-04-31")).toBe(false);
    expect(isDiaValid("2026-13-01")).toBe(false); // Invalid Date → 500 a la BD
    expect(isDiaValid("2026-00-10")).toBe(false);
    expect(isDiaValid("2026-01-00")).toBe(false);
    expect(isDiaValid("0000-00-00")).toBe(false);
  });

  it("rebutja anys fora de rang i formats incorrectes", () => {
    expect(isDiaValid("1899-12-31")).toBe(false);
    expect(isDiaValid("3000-01-01")).toBe(false);
    expect(isDiaValid("2026-1-5")).toBe(false);
    expect(isDiaValid("15/10/2026")).toBe(false);
    expect(isDiaValid("")).toBe(false);
    expect(isDiaValid("2026-10-15T00:00:00Z")).toBe(false);
  });
});

describe("isDataLimitValida", () => {
  it("accepta dies i instants ISO amb zona", () => {
    expect(isDataLimitValida("2026-10-15")).toBe(true);
    expect(isDataLimitValida("2026-10-15T10:30:00Z")).toBe(true);
    expect(isDataLimitValida("2026-10-15T10:30:00.000+02:00")).toBe(true);
  });

  it("rebutja instants amb un dia inexistent", () => {
    expect(isDataLimitValida("2026-02-30T00:00:00Z")).toBe(false);
    expect(isDataLimitValida("2026-13-45T00:00:00Z")).toBe(false);
    expect(isDataLimitValida("2026-13-45")).toBe(false);
  });
});

describe("cerca per clau (tauler)", () => {
  const t = { numero: 12, titol: "Revisar el POUM", etiquetes: ["urbanisme"] };
  it("troba la targeta per clau en diversos formats", () => {
    for (const q of ["RIP-12", "rip-12", "rip 12", "RIP12", "#12", "12", "  RIP-12  "]) {
      expect(coincideixCerca(t, q, prefixClau("ripoll"))).toBe(true);
    }
  });
  it("una clau d'un altre prefix no coincideix per número", () => {
    expect(coincideixCerca(t, "ABC-12", prefixClau("ripoll"))).toBe(false);
  });
  it("text lliure: títol o etiqueta, sense distingir majúscules", () => {
    expect(coincideixCerca(t, "poum", "RIP")).toBe(true);
    expect(coincideixCerca(t, "URBAN", "RIP")).toBe(true);
    expect(coincideixCerca(t, "pressupost", "RIP")).toBe(false);
  });
});

describe("titolCopia", () => {
  it("no supera mai els 200 caràcters (límit de l'API)", () => {
    expect(titolCopia("L".repeat(200)).length).toBeLessThanOrEqual(200);
    expect(titolCopia("L".repeat(200)).endsWith(" (còpia)")).toBe(true);
  });
  it("no encadena sufixos en copiar una còpia", () => {
    expect(titolCopia("Tasca (còpia)")).toBe("Tasca (còpia)");
  });
});

describe("normalitzaEtiquetes (casos límit)", () => {
  it("retalla a 30 caràcters, treu buides i duplicats, màxim 8", () => {
    const out = normalitzaEtiquetes(["  UrbaNisme ", "urbanisme", "x".repeat(50), "", "a", "b", "c", "d", "e", "f", "g"]);
    expect(out[0]).toBe("urbanisme");
    expect(out[1]).toHaveLength(30);
    expect(out).toHaveLength(8);
    expect(out).not.toContain("");
  });
  it("ignora valors que no són text", () => {
    expect(normalitzaEtiquetes([1, null, { a: 1 }, "ok"])).toEqual(["ok"]);
    expect(normalitzaEtiquetes("no-array")).toEqual([]);
  });
});

describe("slugs d'espais (casos límit)", () => {
  it("un nom sense lletres llatines dona un slug buit (invàlid)", () => {
    const s = slugifyMunicipi("🚀🚀");
    expect(s).toBe("");
    expect(isValidMunicipiSlug(s)).toBe(false);
  });
  it("noms catalans amb apòstrof i punt volat", () => {
    expect(slugifyMunicipi("L'Hospitalet de Llobregat · QA")).toBe("lhospitalet-de-llobregat-qa");
    expect(slugifyMunicipi("Sant Llorenç de Morunys")).toBe("sant-llorenc-de-morunys");
  });
  it("paraules reservades, guions als extrems i longitud", () => {
    for (const s of ["api", "espais", "decrets", "-x", "x-", "a".repeat(51), "ÀÉ"]) expect(isValidMunicipiSlug(s)).toBe(false);
    expect(isValidMunicipiSlug("a".repeat(50))).toBe(true);
  });
  it("host amb majúscules, port i punt final", () => {
    expect(municipiSlugFromHost("Ripoll.LOCALHOST:3003", ["localhost"])).toBe("ripoll");
    expect(municipiSlugFromHost("ripoll.localhost.", ["localhost"])).toBe("ripoll");
    expect(municipiSlugFromHost("a.b.localhost", ["localhost"])).toBeNull();
    expect(municipiSlugFromHost("api.localhost", ["localhost"])).toBeNull();
  });
});
