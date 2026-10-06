import { describe, expect, it } from "vitest";
import { classificaTramit, derivaFases, parseTerminiObservacions } from "@/components/parlament/ui/viz/fases";
import { diesHabilsFins, formatDurada, formatRellotge, parseRellotge, textTermini } from "@/components/parlament/ui/viz/format";
import { organ, parsePublicacio, tipologia } from "@/components/parlament/ui/viz/tokens";

describe("tipologia", () => {
  it("classifica per prefix d'expedient", () => {
    expect(tipologia("250-00700/15").key).toBe("PR");
    expect(tipologia("314-01000/15").key).toBe("PREG_ESCRITA");
    expect(tipologia("302").key).toBe("MOCIO");
    expect(tipologia("PL").key).toBe("PL");
    expect(tipologia("999-1/15").key).toBe("ALTRES");
    expect(tipologia(null).key).toBe("ALTRES");
  });
});

describe("parsePublicacio", () => {
  it("interpreta BOPC, DSPC, DOGC i BOE", () => {
    expect(parsePublicacio("BOPC 166 T")?.label).toBe("BOPC 166");
    expect(parsePublicacio("BOPC, 272, 8")?.label).toBe("BOPC 272, p. 8");
    expect(parsePublicacio("DSPC-P 049")?.label).toBe("DSPC-P 49");
    expect(parsePublicacio("DOGC 9467,1")?.tipus).toBe("DOGC");
    expect(parsePublicacio("BOE 195 pàg.110750")?.pagina).toBe(110750);
    expect(parsePublicacio("")).toBeNull();
    const ctx = parsePublicacio("Text presentat: BOPC, 272, 8");
    expect(ctx?.label).toBe("BOPC 272, p. 8");
    expect(ctx?.context).toBe("Text presentat");
  });
});

describe("organ", () => {
  it("deduix el tipus del nom", () => {
    expect(organ("Ple del Parlament").key).toBe("PLE");
    expect(organ("Comissió de Salut").key).toBe("COMISSIO");
    expect(organ("Ponència: Projecte de llei…").key).toBe("PONENCIA");
    expect(organ("JP").key).toBe("JP");
  });
});

describe("format", () => {
  it("rellotge i durades", () => {
    expect(formatRellotge(3725)).toBe("1:02:05");
    expect(formatRellotge(577)).toBe("9:37");
    expect(parseRellotge("09:00:04")).toBe(32404);
    expect(parseRellotge("x")).toBeNull();
    expect(formatDurada(577, "s")).toBe("9 min 37 s");
    expect(formatDurada(3900)).toBe("1 h 05 min");
  });

  it("dies hàbils (sense caps de setmana ni festius)", () => {
    const dt = new Date(2026, 9, 6); // dimarts
    expect(diesHabilsFins("2026-10-06", dt)).toBe(0);
    expect(diesHabilsFins("2026-10-09", dt)).toBe(3);
    expect(diesHabilsFins("2026-10-13", dt)).toBe(5); // passa per un cap de setmana
    expect(diesHabilsFins("2026-10-13", dt, ["2026-10-12"])).toBe(4);
    expect(diesHabilsFins("2026-10-02", dt)).toBe(-2);
    expect(textTermini(3)).toBe("queden 3 dies hàbils");
    expect(textTermini(1)).toBe("queda 1 dia hàbil");
    expect(textTermini(0)).toBe("venç avui");
    expect(textTermini(-2)).toBe("vençut fa 2 dies hàbils");
  });
});

describe("fases de tramitació", () => {
  it("classifica tràmits reals", () => {
    expect(classificaTramit("Admissió a tràmit de la iniciativa").fase).toBe("ADMISSIO");
    expect(classificaTramit("Publicació de la iniciativa").fase).toBe("PUBLICACIO");
    expect(classificaTramit("Obertura termini presentació esmenes totalitat i articulat en lectura única").fase).toBe("ESMENES");
    expect(classificaTramit("Aprovació en el Ple")).toEqual({ fase: "RESOLUCIO", resultat: "APROVADA" });
    expect(classificaTramit("Coneixement de la retirada per escrit (iniciativa)").resultat).toBe("RETIRADA");
  });

  it("llegeix el termini de les observacions", () => {
    expect(parseTerminiObservacions("15 dies hàbils (del 21.10.2024 al 11.11.2024)")).toEqual({ inici: "2024-10-21", fi: "2024-11-11", dies: 15, habils: true });
    expect(parseTerminiObservacions("sense termini")).toBeNull();
  });

  it("projecte de llei aprovat en lectura única: tancat, comissió omesa", () => {
    const d = derivaFases(
      [
        { data: "25/02/2025", descripcio: "Admissió a tràmit de la iniciativa" },
        { data: "03/03/2025", descripcio: "Publicació de la iniciativa", publicacio: "BOPC 166 T" },
        { data: "02/07/2025", descripcio: "Acord del Ple de tramitació en lectura única davant del Ple", publicacio: "DSPC-P 049" },
        { data: "02/07/2025", descripcio: "Obertura termini presentació esmenes totalitat i articulat en lectura única" },
        { data: "23/07/2025", descripcio: "Aprovació en el Ple", publicacio: "DSPC-P 055" },
        { data: "31/07/2025", descripcio: "Publicació de la llei en el DOGC", publicacio: "DOGC 9467,1" },
      ],
      "200-00012/15",
      new Date(2026, 9, 6)
    );
    expect(d.resultat).toBe("APROVADA");
    const estat = Object.fromEntries(d.fases.map((f) => [f.key, f.estat]));
    expect(estat).toMatchObject({ ADMISSIO: "fet", ESMENES: "fet", COMISSIO: "omes", PLE: "fet", RESOLUCIO: "fet" });
    expect(d.fases.at(-1)?.data).toBe("2025-07-23");
  });

  it("pregunta per escrit publicada: fase actual = termini de resposta, amb el termini heretat", () => {
    const d = derivaFases(
      [
        { data: "16/09/2026", descripcio: "Admissió a tràmit de la iniciativa" },
        { data: "21/09/2026", descripcio: "Publicació de la iniciativa", observacions: "15 dies hàbils (del 22.09.2026 al 09.10.2026)" },
      ],
      "314",
      new Date(2026, 9, 6)
    );
    const actual = d.fases[d.actual];
    expect(actual.key).toBe("RESPOSTA");
    expect(actual.estat).toBe("actual");
    expect(actual.termini?.fi).toBe("2026-10-09");
  });

  it("sense tràmits: la primera fase és l'actual", () => {
    const d = derivaFases([], "250", new Date());
    expect(d.actual).toBe(0);
    expect(d.fases[0].estat).toBe("actual");
  });
});
