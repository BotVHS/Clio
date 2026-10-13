import { describe, expect, it } from "vitest";
import { MUNICIPIS_BY_COMARCA, TERRITORIS } from "@/lib/jovent-data";
import { COMARQUES, resolComarcaCodi, resolMunicipiPerNom, vegueriaPrincipal } from "@/lib/territori-catalunya";
import { territoriJoventDeComarca } from "@/lib/atles-ambits";

describe("lib/jovent-data.ts coherent amb el territori oficial", () => {
  const totes = TERRITORIS.flatMap((t) => t.comarques.map((c) => ({ t: t.id, c })));

  it("les 43 comarques oficials hi són una sola vegada", () => {
    const codis = totes.map((x) => resolComarcaCodi(x.c));
    expect(codis.filter((c) => !c)).toEqual([]);
    expect(new Set(codis).size).toBe(totes.length);
    expect(new Set(codis)).toEqual(new Set(COMARQUES.map((c) => c.codi)));
  });

  it("el territori coincideix amb el per defecte, excepte les dues diferències històriques conegudes", () => {
    const diferents = totes
      .filter((x) => territoriJoventDeComarca(resolComarcaCodi(x.c)!, vegueriaPrincipal(resolComarcaCodi(x.c)!)!) !== x.t)
      .map((x) => x.c)
      .sort();
    // Alt Urgell i Cerdanya: el seed històric de la BD els té a PONENT i GIRONA; la llista
    // estàtica del Jovent, a PIRINEU. Cal decisió del Jovent (vegeu l'informe de l'Atles).
    expect(diferents).toEqual(["Alt Urgell", "Cerdanya"]);
  });

  it("les claus de municipis per comarca són comarques i els noms es poden resoldre", () => {
    for (const [comarca, municipis] of Object.entries(MUNICIPIS_BY_COMARCA)) {
      const codi = resolComarcaCodi(comarca);
      expect(codi, comarca).toBeTruthy();
      for (const m of municipis) {
        const r = resolMunicipiPerNom(m, { comarca: codi });
        expect(r.resolucio.ine ?? r.resolucio.candidats[0]?.ine, `${m} (${comarca})`).toBeTruthy();
      }
    }
  });
});
