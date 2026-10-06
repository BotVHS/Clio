/**
 * Cercador del Parlament i arxiu en brut: fragmentació, hashos i pla
 * incremental, filtres a partir dels permisos/àmbits, deduplicació de l'arxiu
 * en brut i referències de documents. Tot pur (sense BD, Meilisearch ni Ollama).
 */
import { describe, expect, it } from "vitest";
import {
  encaixaChunk,
  extracte,
  filtreMeili,
  fragmentaPagines,
  restriccionsCerca,
  segmentsRessaltat,
  termesConsulta,
  trossejaText,
  wherePrisma,
  aDocumentIndex,
  puntuacioHibrida,
  type ChunkNou,
} from "@/lib/parlament-cerca-core";
import { hashChunk, hashTextChunk, planificaChunks } from "@/lib/parlament-cerca-pla";
import { chunksDocument, chunksIniciativa, chunksVideo, rutaSessio } from "@/lib/parlament-cerca-construccio";
import {
  camiFitxer,
  clauObjecte,
  clauPeticio,
  cosEstable,
  decisioArxiu,
  diesRetencio,
  arxiuActiu,
  esIgnorable,
  fontDeUrl,
  normalitzaUrl,
  onDesar,
} from "@/lib/parlament-raw-core";
import { classificaPublicacio, fusionaRefs, paginaDe, referenciesDocuments } from "@/lib/parlament-documents-core";
import { ACCIO_PER_CLAU, FUNCIONALITAT_PER_CLAU, type AmbitEfectiu } from "@/lib/parlament-permisos-contracte";

const paraules = (n: number, prefix = "mot") => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");

function chunk(p: Partial<ChunkNou> = {}): ChunkNou {
  return {
    origen: "iniciativa:1", ordre: 0, tipus: "INICIATIVA", area: "INICIATIVES", titol: "Títol", text: "Text",
    legislatura: "15", data: new Date("2025-03-01T00:00:00Z"), organ: "CTE", tipologia: "250", numTram: "250-00001/15",
    grupCodi: null, diputatCodi: null, ruta: null, url: null, meta: null, ...p,
  };
}

// ─── Fragmentació ────────────────────────────────────────────────────────────

describe("trossejaText", () => {
  it("text curt: un sol fragment net", () => {
    expect(trossejaText("  Hola   món.\n\n")).toEqual(["Hola món."]);
    expect(trossejaText("")).toEqual([]);
  });

  it("treu els guionets de tall de línia dels PDF", () => {
    expect(trossejaText("el le-\nhendakari va dir")[0]).toBe("el lehendakari va dir");
  });

  it("text llarg: fragments acotats amb solapament", () => {
    const frases = Array.from({ length: 80 }, (_, i) => `Aquesta és la frase número ${i} del debat parlamentari.`).join(" ");
    const fs = trossejaText(frases, { objectiu: 300, maxim: 450, solapament: 60 });
    expect(fs.length).toBeGreaterThan(5);
    for (const f of fs) expect(f.length).toBeLessThanOrEqual(450);
    // El començament de cada fragment repeteix part del final de l'anterior
    for (let i = 1; i < fs.length; i++) {
      const inici = fs[i].split(" ").slice(0, 3).join(" ");
      expect(fs[i - 1]).toContain(inici);
    }
    // No es perd cap frase
    expect(fs.join(" ")).toContain("frase número 79");
    expect(fs[0]).toContain("frase número 0");
  });

  it("frases sense puntuació massa llargues es tallen per paraules", () => {
    const fs = trossejaText(paraules(800), { objectiu: 400, maxim: 600, solapament: 0 });
    expect(fs.length).toBeGreaterThan(5);
    expect(fs.every((f) => f.length <= 600)).toBe(true);
    expect(fs.join(" ").split(" ")).toHaveLength(800);
  });

  it("respecta maxFragments", () => {
    expect(trossejaText(paraules(5000), { objectiu: 200, maxim: 300, maxFragments: 4 })).toHaveLength(4);
  });

  it("fragmentaPagines recorda la pàgina i salta capçaleres", () => {
    const fs = fragmentaPagines(["", "12", "Primera pàgina amb prou text per ser un fragment.", "Segona pàgina, també amb text suficient."]);
    expect(fs.map((f) => f.pagina)).toEqual([3, 4]);
  });
});

// ─── Hashos i pla incremental ───────────────────────────────────────────────

describe("pla incremental", () => {
  const model = "nomic-embed-text";

  it("el hash del text depèn del model i del títol, no de les metadades", () => {
    const a = hashTextChunk("T", "text", model);
    expect(hashTextChunk("T", "text", "altre-model")).not.toBe(a);
    expect(hashTextChunk("T2", "text", model)).not.toBe(a);
    const c = chunk();
    expect(hashChunk(c, a)).not.toBe(hashChunk({ ...c, organ: "CSPGG" }, a));
  });

  it("res canviat → res a desar", () => {
    const c = chunk();
    const ht = hashTextChunk(c.titol, c.text, model);
    const pla = planificaChunks([{ id: "x", origen: c.origen, ordre: 0, hashText: ht, hash: hashChunk(c, ht), teEmbedding: true }], [c], model);
    expect(pla).toEqual({ desar: [], esborrar: [], igual: 1 });
  });

  it("només metadades → es desa reutilitzant l'embedding", () => {
    const c = chunk();
    const ht = hashTextChunk(c.titol, c.text, model);
    const pla = planificaChunks([{ id: "x", origen: c.origen, ordre: 0, hashText: ht, hash: "antic", teEmbedding: true }], [{ ...c, organ: "CAI" }], model);
    expect(pla.desar).toHaveLength(1);
    expect(pla.desar[0]).toMatchObject({ idExistent: "x", reutilitzaDe: "x" });
  });

  it("text canviat → cal embedding nou; fragments que sobren s'esborren", () => {
    const c = chunk();
    const pla = planificaChunks(
      [
        { id: "x", origen: c.origen, ordre: 0, hashText: "vell", hash: "vell", teEmbedding: true },
        { id: "y", origen: c.origen, ordre: 1, hashText: "vell2", hash: "vell2", teEmbedding: true },
      ],
      [c],
      model
    );
    expect(pla.desar[0]).toMatchObject({ idExistent: "x", reutilitzaDe: null });
    expect(pla.esborrar).toEqual(["y"]);
  });

  it("un fragment que canvia d'ordre reutilitza l'embedding d'un altre amb el mateix text", () => {
    const a = chunk({ ordre: 0, text: "nou paràgraf inserit" });
    const b = chunk({ ordre: 1, text: "Text" });
    const htB = hashTextChunk(b.titol, b.text, model);
    const pla = planificaChunks([{ id: "x", origen: a.origen, ordre: 0, hashText: htB, hash: "h", teEmbedding: true }], [a, b], model);
    const desB = pla.desar.find((d) => d.chunk.ordre === 1)!;
    expect(desB).toMatchObject({ idExistent: null, reutilitzaDe: "x" });
  });

  it("un existent sense embedding es torna a desar (per completar-lo)", () => {
    const c = chunk();
    const ht = hashTextChunk(c.titol, c.text, model);
    const pla = planificaChunks(
      [
        { id: "x", origen: c.origen, ordre: 0, hashText: ht, hash: hashChunk(c, ht), teEmbedding: false },
        { id: "z", origen: "altre:1", ordre: 0, hashText: ht, hash: "q", teEmbedding: true },
      ],
      [c],
      model
    );
    expect(pla.desar[0]).toMatchObject({ idExistent: "x", reutilitzaDe: "z" });
  });
});

// ─── Permisos → filtres ──────────────────────────────────────────────────────

describe("restriccions de cerca a partir dels permisos", () => {
  const amb = (p: Partial<AmbitEfectiu>): AmbitEfectiu => ({ organs: null, tipologies: null, organsExclosos: [], tipologiesExcloses: [], ...p });
  const claus = (c: string) => ({ "474": ["CAI"], "500": ["CTE"] } as Record<string, string[]>)[c] ?? [];

  it("les accions d'àrea existeixen al catàleg i la cerca ja no és «properament»", () => {
    for (const a of ["iniciatives.veure", "plens.veure", "comissions.veure", "composicio.veure", "cerca.veure", "configuracio.indexar", "configuracio.dades_brutes"]) {
      expect(a in ACCIO_PER_CLAU, a).toBe(true);
    }
    expect(FUNCIONALITAT_PER_CLAU.cerca.properament).toBeFalsy();
    expect(ACCIO_PER_CLAU["configuracio.indexar"].nivellMinim).toBe("GESTIONAR");
  });

  it("sense cap acció de veure: cap restricció (no es cerca)", () => {
    expect(restriccionsCerca(["cerca.veure"], {})).toEqual([]);
    expect(filtreMeili("e1", [])).toBeNull();
    expect(wherePrisma("e1", [])).toBeNull();
  });

  it("una restricció per àrea permesa, amb àmbit d'òrgan expandit a sigles i tipologies expandides", () => {
    const r = restriccionsCerca(
      ["iniciatives.veure", "comissions.veure", "composicio.veure"],
      { "iniciatives.veure": amb({ organs: ["474"], tipologies: ["25"], organsExclosos: ["500"] }), "comissions.veure": amb({ organs: ["474"] }) },
      claus,
      ["250", "251", "314"]
    );
    expect(r.map((x) => x.area)).toEqual(["INICIATIVES", "COMISSIONS", "COMPOSICIO"]);
    expect(r[0]).toEqual({ area: "INICIATIVES", organs: ["474", "CAI"], tipologies: ["250", "251"], organsExclosos: ["500", "CTE"], tipologiesExcloses: [] });
    expect(r[1]).toMatchObject({ area: "COMISSIONS", organs: ["474", "CAI"], tipologies: null });
    expect(r[2]).toMatchObject({ area: "COMPOSICIO", organs: null, tipologies: null });
  });

  it("filtre de Meilisearch: espai sempre, unió de restriccions i filtres de l'usuari", () => {
    const r = restriccionsCerca(["iniciatives.veure", "plens.veure"], { "iniciatives.veure": amb({ organs: ["474"] }) }, claus);
    const f = filtreMeili("esp\"ai", r, { tipus: ["INICIATIVA", "DOCUMENT"], legislatura: "15", desde: "2025-01-01", fins: "2025-12-31", numTrams: ["250-00001/15"] })!;
    expect(f.startsWith('espaiId = "esp\\"ai" AND ')).toBe(true);
    expect(f).toContain('(area = "INICIATIVES" AND organ IN ["474", "CAI"]) OR (area = "PLENS")');
    expect(f).toContain('tipus IN ["INICIATIVA", "DOCUMENT"]');
    expect(f).toContain('legislatura = "15"');
    expect(f).toContain(`data >= ${Date.parse("2025-01-01T00:00:00Z") / 1000}`);
    expect(f).toContain('numTram IN ["250-00001/15"]');
  });

  it("«només pròpies» sense cap pròpia: no retorna res", () => {
    const r = restriccionsCerca(["iniciatives.veure"], {});
    expect(filtreMeili("e", r, { numTrams: [] })).toContain('numTram IN ["\u0000"]');
    expect(encaixaChunk(chunk(), r, { numTrams: [] })).toBe(false);
  });

  it("predicat en memòria i filtre de Prisma coincideixen amb la mateixa lògica", () => {
    const r = restriccionsCerca(["iniciatives.veure", "comissions.veure"], { "iniciatives.veure": amb({ organs: ["500"], tipologiesExcloses: ["314"] }), "comissions.veure": amb({ organs: ["474"] }) }, claus, ["250", "314"]);
    expect(encaixaChunk(chunk({ organ: "CTE" }), r)).toBe(true);
    expect(encaixaChunk(chunk({ organ: "CAI" }), r)).toBe(false); // iniciativa d'una altra comissió
    expect(encaixaChunk(chunk({ organ: null }), r)).toBe(false); // sense òrgan: fora si hi ha restricció
    expect(encaixaChunk(chunk({ organ: "CTE", tipologia: "314" }), r)).toBe(false); // tipologia exclosa
    expect(encaixaChunk(chunk({ area: "COMISSIONS", tipus: "TORN", organ: "474", tipologia: null }), r)).toBe(true);
    expect(encaixaChunk(chunk({ area: "PLENS", tipus: "TORN", organ: "46" }), r)).toBe(false); // no veu els plens
    expect(encaixaChunk(chunk({ organ: "CTE" }), r, { legislatura: "14" })).toBe(false);
    expect(encaixaChunk(chunk({ organ: "CTE" }), r, { desde: "2025-04-01" })).toBe(false);

    const w = wherePrisma("e1", r, { tipus: ["INICIATIVA"] }) as { AND: Array<Record<string, unknown>> };
    expect(w.AND[0]).toEqual({ espaiId: "e1" });
    expect(JSON.stringify(w.AND[1])).toContain('"organ":{"in":["500","CTE"]}');
    expect(JSON.stringify(w.AND[1])).toContain('"NOT":{"tipologia":{"in":["314"]}}');
    expect(w.AND[2]).toEqual({ tipus: { in: ["INICIATIVA"] } });
  });
});

// ─── Puntuació i ressaltat ───────────────────────────────────────────────────

describe("puntuació i extractes", () => {
  it("termes sense paraules buides", () => {
    expect(termesConsulta("l'habitatge de protecció i la sanitat")).toEqual(["habitatge", "protecció", "sanitat"]);
  });

  it("extracte amb marques i segments", () => {
    const e = extracte(`${paraules(100)} el Govern ha aprovat la llei d'habitatge ${paraules(100, "x")}`, ["habitatge"]);
    expect(e.startsWith("…")).toBe(true);
    const segs = segmentsRessaltat(e);
    expect(segs.some((s) => s.marcat && s.text === "habitatge")).toBe(true);
  });

  it("puntuació híbrida: la semàntica pesa més que la posició", () => {
    expect(puntuacioHibrida(0, 10, 0.2)).toBeLessThan(puntuacioHibrida(5, 10, 0.8));
    expect(puntuacioHibrida(0, 10, null)).toBeCloseTo(0.175);
  });

  it("document d'índex amb vectors userProvided (null si no n'hi ha)", () => {
    const d = aDocumentIndex({ ...chunk({ meta: { pagina: 3, organNom: "Comissió" } }), id: "c1", espaiId: "e1" }, null, true);
    expect(d._vectors).toEqual({ parlament: null });
    expect(d.pagina).toBe(3);
    expect(d.data).toBe(Date.parse("2025-03-01T00:00:00Z") / 1000);
    expect(aDocumentIndex({ ...chunk(), id: "c1", espaiId: "e1" }, [1, 2], false)._vectors).toBeUndefined();
  });
});

// ─── Construcció de fragments ────────────────────────────────────────────────

describe("construcció de fragments", () => {
  it("iniciativa: fitxa i tramitació amb enllaç a la fitxa", () => {
    const cs = chunksIniciativa({
      id: "i1", legislatura: "15", numTram: "250-00700/15", tipologia: "250", tipologiaNom: "Proposta de resolució", titol: "Sobre l'habitatge",
      titolDefinitiu: null, numDefinitiu: null, dataObertura: new Date("2025-01-10T00:00:00Z"), proponents: "G. P. Aliança.cat", proponentsGrups: ["1400"],
      proponentsDiputats: [], organ: "CTE", organNom: "Comissió de Territori", situacio: "En tramitació", cloenda: null, procediment: null, estat: "TRAMITACIO",
      descriptors: ["habitatge"], url: "https://www.parlament.cat/x",
      tramits: [{ id: "t1", ordre: 1, data: new Date("2025-01-11T00:00:00Z"), descripcio: "Admissió a tràmit", observacions: null, organ: "Mesa", publicacio: "BOPC 12" }],
    });
    expect(cs.map((c) => c.tipus)).toEqual(["INICIATIVA", "TRAMIT"]);
    expect(cs[0]).toMatchObject({ area: "INICIATIVES", organ: "CTE", tipologia: "250", grupCodi: "1400", ruta: "/iniciatives/250-00700-15" });
    expect(cs[1].text).toContain("2025-01-11 — Admissió a tràmit (Mesa) [BOPC 12]");
  });

  it("document: àmbit estricte quan les referències no coincideixen", () => {
    const base = { id: "d1", tipus: "BOPC", serie: null, numero: "12", titol: "BOPC 12", data: null, url: "https://www.parlament.cat/doc", legislatura: "15", textPagines: ["", "Pàgina dos amb el text de la iniciativa publicada."] };
    const ctx = {
      iniciatives: new Map([["i1", { numTram: "250-1/15", organ: "CTE", tipologia: "250" }], ["i2", { numTram: "314-1/15", organ: "CAI", tipologia: "314" }]]),
      perTram: new Map(),
      sessions: new Map(),
      puntSessio: new Map(),
    };
    const un = chunksDocument({ ...base, refs: [{ tipus: "iniciativa", id: "i1" }] }, ctx);
    expect(un[0]).toMatchObject({ area: "INICIATIVES", organ: "CTE", tipologia: "250", numTram: "250-1/15", url: "https://www.parlament.cat/doc#page=2" });
    const dos = chunksDocument({ ...base, refs: [{ tipus: "iniciativa", id: "i1" }, { tipus: "iniciativa", id: "i2" }] }, ctx);
    expect(dos[0]).toMatchObject({ organ: null, tipologia: null, numTram: null });
  });

  it("DSPC d'un ple: àrea PLENS i enllaç al visor", () => {
    const cs = chunksDocument(
      { id: "d2", tipus: "DSPC", serie: "DSPC-P", numero: "49", titol: null, data: null, url: "https://www.parlament.cat/dspc", legislatura: "15", textPagines: ["La presidenta obre la sessió del Ple del Parlament."], refs: [{ tipus: "sessio", id: "s1" }] },
      { iniciatives: new Map(), perTram: new Map(), sessions: new Map([["s1", { id: "s1", organCodi: "46", organTipus: "PLE" }]]), puntSessio: new Map() }
    );
    expect(cs[0]).toMatchObject({ area: "PLENS", organ: "46", ruta: "/plens/s1" });
  });

  it("intervenció en vídeo: enllaç profund al segon", () => {
    const cs = chunksVideo({
      id: "v1", videoId: "123", titol: "Ple 50", descripcio: null, organNom: "Ple", data: new Date("2025-02-01T00:00:00Z"), duradaSeg: 100, urlHls: null, puntsVideo: null,
      sessio: { id: "s1", legislatura: "15", organCodi: "500", organTipus: "COMISSIO_LEGISLATIVA" },
      intervencions: [{ id: "iv1", ordre: 1, offsetSeg: 754, tipus: "Exposició", orador: "Sílvia Orriols", grup: "AC", diputatCodi: "9", grupCodi: "1400", inici: "10:12:00" }],
    });
    const iv = cs.find((c) => c.tipus === "INTERVENCIO_VIDEO")!;
    expect(iv).toMatchObject({ area: "COMISSIONS", organ: "500", diputatCodi: "9", ruta: "/comissions/500/s1?t=754&v=123" });
    expect(rutaSessio({ id: "s2", organCodi: "46" })).toBe("/plens/s2");
  });
});

// ─── Arxiu en brut ───────────────────────────────────────────────────────────

describe("arxiu en brut: clau de petició i deduplicació", () => {
  it("normalitza l'URL: sense paràmetres de sessió ni fragment, paràmetres ordenats", () => {
    expect(normalitzaUrl("https://www.parlament.cat/ext/f?b=2&p_instance=999&a=1#x")).toBe("https://www.parlament.cat/ext/f?a=1&b=2");
    expect(normalitzaUrl("https://www.parlament.cat/ext/wwv_flow.ajax?p_context=siap-cerca/expedient/1234567")).toBe(
      "https://www.parlament.cat/ext/wwv_flow.ajax?p_context=siap-cerca%2Fexpedient"
    );
  });

  it("la mateixa consulta APEX en dues sessions té la mateixa clau; amb un altre ítem, no", () => {
    const body = (inst: string, salt: string, tram: string) =>
      new URLSearchParams({
        p_flow_id: "100", p_instance: inst, x01: "R1",
        p_json: JSON.stringify({ pageItems: { itemsToSubmit: [{ n: "P15_NUM_EXPEDIENT", v: tram }], protected: "zz" + inst }, salt }),
      }).toString();
    const u = (i: string) => `https://www.parlament.cat/ext/wwv_flow.ajax?p_context=siap-cerca/expedient/${i}`;
    const a = clauPeticio("POST", u("1"), body("1", "s1", "250-00001/15"));
    expect(clauPeticio("POST", u("2"), body("2", "s2", "250-00001/15"))).toBe(a);
    expect(clauPeticio("POST", u("2"), body("2", "s2", "250-00002/15"))).not.toBe(a);
    expect(cosEstable(body("1", "s", "X"))).not.toContain("p_instance");
    expect(clauPeticio("GET", "https://www.parlament.cat/a")).not.toBe(clauPeticio("POST", "https://www.parlament.cat/a"));
  });

  it("decisió: mateix contingut → VIST; contingut nou → NOU (reutilitzant el cos si el sha ja existeix)", () => {
    expect(decisioArxiu({ id: "r1" }, true)).toEqual({ accio: "VIST", id: "r1" });
    expect(decisioArxiu(null, true)).toEqual({ accio: "NOU", reutilitzaCos: true });
    expect(decisioArxiu(null, false)).toEqual({ accio: "NOU", reutilitzaCos: false });
  });

  it("on es desa: JSON/HTML petit a la BD; PDF o gran a disc", () => {
    expect(onDesar("application/json", 2000)).toBe("db");
    expect(onDesar("text/html; charset=utf-8", 3_000_000)).toBe("disc");
    expect(onDesar("application/pdf", 1000)).toBe("disc");
    expect(camiFitxer("abc", new Date("2026-03-05T00:00:00Z"))).toBe("parlament-raw/2026/03/abc.gz");
    expect(esIgnorable("video/mp2t", "https://x/seg.ts")).toBe(true);
    expect(esIgnorable("application/vnd.apple.mpegurl", "https://x/index.m3u8")).toBe(false);
  });

  it("font i clau de l'objecte", () => {
    expect(fontDeUrl("https://www.parlament.cat/api/siapcerca/v1/document?id_document=123")).toBe("siap-document");
    expect(fontDeUrl("https://www.parlament.cat/api/siapcerca/v1/expedient?num_expedient=250-00001/15")).toBe("siap-api");
    expect(fontDeUrl("https://www.parlament.cat/ext/r/pcat_portal/siap-cerca/expedient")).toBe("siap-apex");
    expect(clauObjecte("https://www.parlament.cat/api/siapcerca/v1/document?id_document=123")).toBe("doc:123");
    expect(clauObjecte("https://x/?num_expedient=250-00001%2F15")).toBe("250-00001/15");
  });

  it("configuració per entorn", () => {
    expect(diesRetencio({})).toBe(0);
    expect(diesRetencio({ PARLAMENT_RAW_RETENCIO_DIES: "90" })).toBe(90);
    expect(arxiuActiu({ NODE_ENV: "production" })).toBe(true);
    expect(arxiuActiu({ NODE_ENV: "production", PARLAMENT_RAW_DESACTIVAT: "1" })).toBe(false);
    expect(arxiuActiu({ NODE_ENV: "test" })).toBe(false);
  });
});

// ─── Documents referenciats ──────────────────────────────────────────────────

describe("documents referenciats", () => {
  it("classifica publicacions i pàgines", () => {
    expect(classificaPublicacio("BOPC 590 T")).toEqual({ tipus: "BOPC", serie: null, numero: "590" });
    expect(classificaPublicacio("DSPC-P 049")).toEqual({ tipus: "DSPC", serie: "DSPC-P", numero: "049" });
    expect(classificaPublicacio("DOGC 9467,1")).toEqual({ tipus: "DOGC", serie: null, numero: "9467" });
    expect(paginaDe("https://x/doc#page=7")).toBe(7);
    expect(paginaDe(null, "BOPC, 272, 8")).toBe(8);
  });

  it("deduplica per URL, acumula referències i ignora URLs fora de parlament.cat", () => {
    const docs = referenciesDocuments(
      [
        {
          id: "i1", numTram: "250-1/15",
          publicacions: [{ text: "BOPC 12", url: "https://www.parlament.cat/doc?id_document=5#page=3", data: "2025-01-02" }, { text: "Ext", url: "https://example.com/x.pdf", data: null }],
          tramits: [{ id: "t1", publicacio: "BOPC 12", documentUrl: "https://www.parlament.cat/doc?id_document=5", data: null }],
        },
      ],
      [{ id: "s1", organNom: "Ple", numSessio: "50", data: new Date("2025-02-01T00:00:00Z"), dspc: [{ serie: "P", numero: "49", url: "https://www.parlament.cat/dspc49" }], transcripcions: [], punts: [] }]
    );
    expect(docs).toHaveLength(2);
    const bopc = docs.find((d) => d.tipus === "BOPC")!;
    expect(bopc).toMatchObject({ url: "https://www.parlament.cat/doc?id_document=5", idDocument: "5", numero: "12" });
    expect(bopc.refs).toEqual([
      { tipus: "iniciativa", id: "i1", numTram: "250-1/15", text: "BOPC 12", pagina: 3 },
      { tipus: "tramit", id: "t1", numTram: "250-1/15", text: "BOPC 12" },
    ]);
    expect(docs.find((d) => d.tipus === "DSPC")).toMatchObject({ serie: "DSPC-P", numero: "49", data: "2025-02-01" });
    expect(fusionaRefs(bopc.refs, [{ tipus: "tramit", id: "t1" }, { tipus: "sessio", id: "s9" }])).toHaveLength(3);
  });
});
