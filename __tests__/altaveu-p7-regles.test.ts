/**
 * Altaveu v3 · P7 — regles pures de col·laboració (G1-G5) i procedència (G6):
 * matriu de permisos de comentaris i aprovació, transicions, exportació amb
 * aprovació exigida, bloqueig suau, enllaços, calendari i manifest.
 */

import { describe, expect, it } from "vitest";
import { edicioPerDefecte, nouClipVideo, type Edicio, type PistaVideo } from "@/lib/altaveu/edicio";
import { TRANSICIONS_APROVACIO, type AccioAprovacio } from "@/lib/altaveu/api-v3";
import {
  arbreComentaris,
  consultaMencio,
  enllacVigent,
  estatDespresDesar,
  exportPermesaPerAprovacio,
  mencionsDelText,
  potComentar,
  potEditarComentari,
  potEliminarComentari,
  potResoldreComentari,
  rangComentari,
  rangVista,
  resolBloqueig,
  semblaSpam,
  TOKEN_REVISIO_RE,
  validaAccioAprovacio,
} from "@/lib/altaveu/colaboracio/regles";
import { construeixManifest, metadadesProcedencia, resumPublic, trossosProcedencia, type RecursProcedencia } from "@/lib/altaveu/render/procedencia";
import { avisosEdicio, normalitzaAvisos } from "@/lib/altaveu/render/procedencia-avisos";
import { avisosManipulacio } from "@/lib/altaveu/text/manipulacio";
import { BLOQUEIG } from "@/lib/altaveu/api-v3";

describe("G1 · permisos de comentaris", () => {
  const meu = { autorId: "u1" };
  const altre = { autorId: "u2" };
  const extern = { autorId: null };
  it.each([
    ["NONE", false],
    ["VIEW", true],
    ["EDIT", true],
  ] as const)("comentar amb %s → %s", (n, ok) => expect(potComentar(n)).toBe(ok));

  it("editar: només l'autor amb compte", () => {
    expect(potEditarComentari("u1", meu)).toBe(true);
    expect(potEditarComentari("u1", altre)).toBe(false);
    expect(potEditarComentari("u1", extern)).toBe(false);
  });

  it("eliminar i resoldre: autor o editor; mai sense accés", () => {
    expect(potEliminarComentari("u1", "VIEW", meu)).toBe(true);
    expect(potEliminarComentari("u1", "VIEW", altre)).toBe(false);
    expect(potEliminarComentari("u1", "EDIT", extern)).toBe(true);
    expect(potEliminarComentari("u1", "NONE", meu)).toBe(false);
    expect(potResoldreComentari("u1", "VIEW", altre)).toBe(false);
    expect(potResoldreComentari("u1", "EDIT", altre)).toBe(true);
    expect(potResoldreComentari("u1", "NONE", meu)).toBe(false);
  });

  it("rang normalitzat i fils d'un nivell", () => {
    expect(rangComentari(5, 3)).toEqual({ t: 3, tFi: 5 });
    expect(rangComentari(5, 5.01)).toEqual({ t: 5, tFi: null });
    expect(rangComentari(-1, null)).toEqual({ t: 0, tFi: null });
    const a = arbreComentaris([
      { id: "b", pareId: null, t: 9, createdAt: "2026-01-01" },
      { id: "a", pareId: null, t: 2, createdAt: "2026-01-02" },
      { id: "r", pareId: "a", t: 2, createdAt: "2026-01-03" },
      { id: "o", pareId: "inexistent", t: 1, createdAt: "2026-01-04" },
    ]);
    expect(a.map((x) => x.id)).toEqual(["o", "a", "b"]);
    expect(a[1].respostes.map((x) => x.id)).toEqual(["r"]);
  });

  it("mencions: autocompletat i només les que queden al text", () => {
    expect(consultaMencio("Hola @Mar", 9)).toEqual({ inici: 5, q: "Mar" });
    expect(consultaMencio("correu@domini", 13)).toBeNull();
    const c = [
      { id: "u2", name: "Marta Puig" },
      { id: "u3", name: "Joan" },
    ];
    expect(mencionsDelText("Mira-ho @Marta Puig", c)).toEqual(["u2"]);
  });
});

describe("G2 · flux d'aprovació", () => {
  const editor = { nivell: "EDIT" as const, potAprovar: false };
  const aprovador = { nivell: "VIEW" as const, potAprovar: true };
  const lector = { nivell: "VIEW" as const, potAprovar: false };
  const p = (estat: string) => ({ estat, revisio: 4 });

  it("transicions del contracte", () => {
    expect(validaAccioAprovacio("ENVIA", p("ESBORRANY"), editor, { revisio: 4 })).toEqual({ ok: true, estat: "EN_REVISIO" });
    expect(validaAccioAprovacio("ENVIA", p("CANVIS_DEMANATS"), editor, { revisio: 4 })).toEqual({ ok: true, estat: "EN_REVISIO" });
    expect(validaAccioAprovacio("APROVA", p("EN_REVISIO"), aprovador, { revisio: 4 })).toEqual({ ok: true, estat: "APROVAT" });
    expect(validaAccioAprovacio("DEMANA_CANVIS", p("EN_REVISIO"), aprovador, { revisio: 4, comentari: "Talla el final" })).toEqual({ ok: true, estat: "CANVIS_DEMANATS" });
    expect(validaAccioAprovacio("RETIRA", p("EN_REVISIO"), editor, { revisio: 4 })).toEqual({ ok: true, estat: "ESBORRANY" });
    expect(validaAccioAprovacio("REOBRE", p("APROVAT"), aprovador, { revisio: 4 })).toEqual({ ok: true, estat: "ESBORRANY" });
  });

  it("matriu de permisos per acció", () => {
    const accions = Object.keys(TRANSICIONS_APROVACIO) as AccioAprovacio[];
    for (const a of accions) {
      const de = TRANSICIONS_APROVACIO[a].de[0];
      const input = { revisio: 4, comentari: "x" };
      expect(validaAccioAprovacio(a, p(de), lector, input)).toEqual({ ok: false, error: "PERMIS" });
    }
    expect(validaAccioAprovacio("APROVA", p("EN_REVISIO"), editor, { revisio: 4 })).toEqual({ ok: false, error: "PERMIS" });
    expect(validaAccioAprovacio("ENVIA", p("ESBORRANY"), aprovador, { revisio: 4 })).toEqual({ ok: false, error: "PERMIS" });
  });

  it("estat incorrecte, comentari obligatori i revisió vigent", () => {
    expect(validaAccioAprovacio("APROVA", p("ESBORRANY"), aprovador, { revisio: 4 })).toEqual({ ok: false, error: "TRANSICIO" });
    expect(validaAccioAprovacio("DEMANA_CANVIS", p("EN_REVISIO"), aprovador, { revisio: 4, comentari: "  " })).toEqual({ ok: false, error: "COMENTARI" });
    expect(validaAccioAprovacio("APROVA", p("EN_REVISIO"), aprovador, { revisio: 3 })).toEqual({ ok: false, error: "REVISIO" });
  });

  it("editar un projecte aprovat el torna a esborrany; exportar amb aprovació exigida", () => {
    expect(estatDespresDesar("APROVAT", true)).toBe("ESBORRANY");
    expect(estatDespresDesar("APROVAT", false)).toBe("APROVAT");
    expect(estatDespresDesar("EN_REVISIO", true)).toBe("EN_REVISIO");
    expect(exportPermesaPerAprovacio(false, { estat: "ESBORRANY", aprovatRevisio: null, revisio: 1 })).toBe(true);
    expect(exportPermesaPerAprovacio(true, { estat: "ESBORRANY", aprovatRevisio: null, revisio: 1 })).toBe(false);
    expect(exportPermesaPerAprovacio(true, { estat: "APROVAT", aprovatRevisio: 1, revisio: 1 })).toBe(true);
    expect(exportPermesaPerAprovacio(true, { estat: "APROVAT", aprovatRevisio: 1, revisio: 2 })).toBe(false);
  });
});

describe("G3 · enllaços", () => {
  it("vigència i format del token", () => {
    const ara = new Date("2026-10-11T10:00:00Z");
    expect(enllacVigent({ revocatAt: null, caducaAt: "2026-10-12T00:00:00Z" }, ara)).toBe(true);
    expect(enllacVigent({ revocatAt: "2026-10-10T00:00:00Z", caducaAt: "2026-10-12T00:00:00Z" }, ara)).toBe(false);
    expect(enllacVigent({ revocatAt: null, caducaAt: "2026-10-11T09:59:59Z" }, ara)).toBe(false);
    expect(TOKEN_REVISIO_RE.test("a".repeat(43))).toBe(true);
    expect(TOKEN_REVISIO_RE.test("a".repeat(42))).toBe(false);
    expect(TOKEN_REVISIO_RE.test(`${"a".repeat(40)}/..`)).toBe(false);
    expect(semblaSpam("mira http://a http://b http://c")).toBe(true);
    expect(semblaSpam("a 0:12 cal tallar")).toBe(false);
  });
});

describe("G4 · bloqueig suau", () => {
  const ara = new Date("2026-10-11T10:00:00Z");
  const lliure = { bloqueigUsuariId: null, bloqueigSessio: null, bloqueigFins: null };
  const deU2 = { bloqueigUsuariId: "u2", bloqueigSessio: "sessio-u2-aaaa", bloqueigFins: new Date(ara.getTime() + 30_000) };

  it("concedeix si és lliure o caducat, renova la pròpia sessió", () => {
    const r = resolBloqueig(lliure, { userId: "u1", sessio: "sessio-u1-aaaa" }, ara);
    expect(r.tipus).toBe("concedit");
    if (r.tipus === "concedit") expect(r.nou.bloqueigFins!.getTime()).toBe(ara.getTime() + BLOQUEIG.duradaS * 1000);
    const caducat = { ...deU2, bloqueigFins: new Date(ara.getTime() - 1) };
    expect(resolBloqueig(caducat, { userId: "u1", sessio: "sessio-u1-aaaa" }, ara).tipus).toBe("concedit");
    expect(resolBloqueig(deU2, { userId: "u2", sessio: "sessio-u2-aaaa" }, ara).tipus).toBe("concedit");
  });

  it("ocupat per una altra persona o pestanya, llevat de «pren el control»", () => {
    expect(resolBloqueig(deU2, { userId: "u1", sessio: "sessio-u1-aaaa" }, ara).tipus).toBe("ocupat");
    expect(resolBloqueig(deU2, { userId: "u2", sessio: "una-altra-pestanya" }, ara).tipus).toBe("ocupat");
    const r = resolBloqueig(deU2, { userId: "u1", sessio: "sessio-u1-aaaa", pren: true }, ara);
    expect(r.tipus === "concedit" && r.nou.bloqueigUsuariId).toBe("u1");
  });

  it("alliberar només la pròpia sessió", () => {
    expect(resolBloqueig(deU2, { userId: "u1", sessio: "sessio-u1-aaaa", allibera: true }, ara).tipus).toBe("res");
    expect(resolBloqueig(deU2, { userId: "u2", sessio: "sessio-u2-aaaa", allibera: true }, ara).tipus).toBe("alliberat");
  });
});

describe("G5 · calendari", () => {
  it("rangs de mes (setmanes senceres) i de setmana (de dilluns)", () => {
    const { de, a } = rangVista("mes", new Date(2026, 9, 15));
    expect(de.getDay()).toBe(1);
    expect(de <= new Date(2026, 9, 1)).toBe(true);
    expect(a >= new Date(2026, 10, 1)).toBe(true);
    expect((a.getTime() - de.getTime()) / 86_400_000 % 7).toBeCloseTo(0, 0);
    const s = rangVista("setmana", new Date(2026, 9, 15));
    expect(s.de.getDay()).toBe(1);
    expect(Math.round((s.a.getTime() - s.de.getTime()) / 86_400_000)).toBe(7);
  });
});

describe("G6 · procedència", () => {
  function edicio(): Edicio {
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    const pp = e.pistes.find((p): p is PistaVideo => p.tipus === "video" && p.principal)!;
    pp.clips = [
      nouClipVideo("r1", 100, 110, { id: "c1", inici: 0 }),
      nouClipVideo("r1", 50, 55, { id: "c2", inici: 10 }),
      nouClipVideo("r2", 0, 4, { id: "c3", inici: 15, velocitat: 2 }),
    ];
    return e;
  }
  const recursos: RecursProcedencia[] = [
    { id: "r1", tipus: "VIDEO", nom: "Ple", origenTipus: "PLE_MUNICIPAL", origenRef: "ple1", origenMeta: {}, ple: { titol: "Ple ordinari de setembre", dataPle: new Date("2026-09-25T18:00:00Z"), youtubeId: "abc" } },
    { id: "r2", tipus: "VIDEO", nom: "Pla recurs", origenTipus: "ARXIU_EXTERN", origenRef: null, origenMeta: { font: "Pexels", autor: "Anna", llicencia: "Pexels License", urlPagina: "https://pexels.com/x" } },
  ];

  it("trossos: temps de sortida → temps d'origen (ple)", () => {
    const t = trossosProcedencia(edicio(), new Map(recursos.map((r) => [r.id, r])));
    expect(t.map((x) => [x.inici, x.fi, x.origenInici, x.origenFi])).toEqual([
      [0, 10, 100, 110],
      [10, 15, 50, 55],
      [15, 17, 0, 4],
    ]);
    expect(t[0].descripcio).toBe("Ple ordinari de setembre · 2026-09-25");
    expect(t[0].url).toBe("https://youtu.be/abc");
  });

  it("avisos: ordre alterat i velocitat; A8 normalitzat", () => {
    const a = avisosEdicio(edicio(), [{ tipus: "frase-tallada", inici: 9.5, fi: 10, text: "Frase tallada" }, { brossa: true }]);
    expect(a.map((x) => x.tipus).sort()).toEqual(["frase-tallada", "ordre", "velocitat"]);
    expect(normalitzaAvisos("no")).toEqual([]);
    // A8 de P1 entra al manifest sense duplicar l'ordre alterat
    const e = edicio();
    const amb = avisosEdicio(e, avisosManipulacio(e));
    expect(amb.filter((x) => x.tipus === "ordre")).toHaveLength(1);
  });

  it("manifest, metadades i resum públic sense dades internes", () => {
    const m = construeixManifest({
      exportId: "e1",
      projecteId: "p1",
      titol: "Pressupostos",
      exportatAt: new Date("2026-10-11T10:00:00Z"),
      format: "9:16",
      durada: 17,
      sha256: null,
      edicio: edicio(),
      recursos,
      autors: [{ id: "u1", name: "Joan", rol: "propietari" }],
      aprovacio: { estat: "APROVAT", per: "Marta", at: "2026-10-10T10:00:00Z" },
    });
    expect(m.versio).toBe(1);
    expect(m.llicencies).toEqual([{ element: "Pla recurs", llicencia: "Pexels License", autor: "Anna", url: "https://pexels.com/x" }]);
    const md = metadadesProcedencia(m);
    expect(md.comentari.length).toBeLessThanOrEqual(500);
    expect(md.descripcio).toContain("Ple ordinari de setembre · 2026-09-25 0:01:40–0:01:50");
    expect(md.descripcio).toContain("Joan (propietari)");
    expect(md.descripcio).toContain("Avisos de muntatge");
    const pub = resumPublic(m);
    const json = JSON.stringify(pub);
    expect(json).not.toContain("u1");
    expect(json).not.toContain("p1");
    expect(json).not.toContain("r1");
    expect(pub.fonts[0].moments).toEqual([
      [100, 110],
      [50, 55],
    ]);
  });
});
