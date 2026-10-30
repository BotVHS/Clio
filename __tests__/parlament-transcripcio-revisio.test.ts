/**
 * Transcripció pròpia del Parlament com a font principal: selecció de les
 * campanyes (tots els plens / comissions), atribució amb els rangs del Canal,
 * revisió amb Qwen (trossos, fusió, model simulat), versions i prioritat de
 * fonts del visor i del cercador. Tot pur: Qwen i RunPod són simulats.
 */
import { describe, expect, it, vi } from "vitest";
import {
  ambitVideo,
  atribueixParlants,
  CLAU_PRESIDENCIA,
  esCandidatCampanya,
  limitHoresEfectiu,
  ordenaNousPrimer,
  progresCampanya,
  rangsCanalUtilitzables,
  tornsPerVisor,
  type AtribucioDesada,
  type SegmentIa,
  type TranscripcioIa,
} from "@/lib/parlament-transcripcio-ia-core";
import {
  aplicaProposta,
  atribucioAmbRevisio,
  configRevisio,
  correccioTextValida,
  diffParaules,
  entradaTranscripcio,
  extreuJson,
  fontPrincipalVideo,
  fusionaRevisio,
  llegeixProposta,
  llegeixRevisio,
  parseRespostaRevisio,
  promptRevisio,
  revisaAmbModel,
  RevisioCancellada,
  seguentVersio,
  trossosRevisio,
  validaPersona,
  type ContextRevisio,
  type PropostaRevisio,
} from "@/lib/parlament-transcripcio-revisio-core";
import { aDocumentIndex, encaixaChunk, filtreMeili, fontTextChunk, restriccionsCerca, wherePrisma, type ChunkNou } from "@/lib/parlament-cerca-core";

const ara = new Date("2026-10-06T10:00:00Z");
const diesAbans = (n: number) => new Date(ara.getTime() - n * 86_400_000);

// ─── Selecció de les campanyes ───────────────────────────────────────────────

describe("campanyes: selecció", () => {
  const v = (p: Record<string, unknown> = {}) => ({ signes: false, urlAudio: "https://x/a.m3u8", urlHls: "https://x/v.m3u8", duradaSeg: 3600, data: diesAbans(5), ia: null, ...p });
  const cfg = { maxDuradaHores: 12 };

  it("tots els vídeos de sessió, també els que tenen torns del Canal", () => {
    expect(esCandidatCampanya(v(), ara, cfg)).toBe(true);
  });

  it("exclou llengua de signes, sense HLS, massa llargs i els d'avui", () => {
    expect(esCandidatCampanya(v({ signes: true }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ urlAudio: null, urlHls: null }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ duradaSeg: 13 * 3600 }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ data: new Date(ara.getTime() - 3_600_000) }), ara, cfg)).toBe(false);
  });

  it("no repeteix els fets ni els en curs; reprèn els cancel·lats per la campanya, no els cancel·lats a mà", () => {
    const ia = (estat: string, origen = "CAMPANYA", intents = 0) => ({ estat, origen, intents, updatedAt: diesAbans(1) });
    expect(esCandidatCampanya(v({ ia: ia("COMPLETAT") }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ ia: ia("TRANSCRIVINT") }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ ia: ia("CANCELLAT") }), ara, cfg)).toBe(true);
    expect(esCandidatCampanya(v({ ia: ia("CANCELLAT", "MANUAL") }), ara, cfg)).toBe(false);
    expect(esCandidatCampanya(v({ ia: ia("ERROR", "CAMPANYA", 1) }), ara, cfg)).toBe(true);
    expect(esCandidatCampanya(v({ ia: ia("ERROR", "CAMPANYA", 3) }), ara, cfg)).toBe(false);
  });

  it("àmbit del vídeo: òrgan, agrupació del Canal o títol", () => {
    expect(ambitVideo({ organCodi: "46" })).toBe("PLE");
    expect(ambitVideo({ organCodi: "474" })).toBe("COMISSIONS");
    expect(ambitVideo({ organCodi: null, agrupacio: "17489" })).toBe("COMISSIONS");
    expect(ambitVideo({ organCodi: null, agrupacio: "17488" })).toBe("PLE");
    expect(ambitVideo({ organCodi: null, organNom: "Ple del Parlament" })).toBe("PLE");
    expect(ambitVideo({ organCodi: null, organNom: "Comissió d'Educació" })).toBe("COMISSIONS");
  });

  it("prioritat: del més nou al més antic", () => {
    const l = ordenaNousPrimer([{ id: "a", data: diesAbans(30) }, { id: "b", data: diesAbans(2) }, { id: "c", data: diesAbans(10) }]);
    expect(l.map((x) => x.id)).toEqual(["b", "c", "a"]);
  });

  it("límit diari: el més alt de l'entorn i de les campanyes actives", () => {
    expect(limitHoresEfectiu(12, [])).toBe(12);
    expect(limitHoresEfectiu(12, [{ estat: "ACTIVA", maxHoresDia: 40 }, { estat: "PAUSADA", maxHoresDia: 100 }])).toBe(40);
    expect(limitHoresEfectiu(12, [{ estat: "ACTIVA", maxHoresDia: 6 }])).toBe(12);
    expect(limitHoresEfectiu(12, [{ estat: "ACTIVA", maxHoresDia: 999 }])).toBe(240);
  });

  it("progrés: comptes i hores estimades (sense signes ni vídeos sense HLS)", () => {
    const p = progresCampanya([
      { signes: false, urlAudio: "a", urlHls: null, duradaSeg: 7200, ia: { estat: "COMPLETAT", audioSeg: 7200, revisioVersio: 1 } },
      { signes: false, urlAudio: "a", urlHls: null, duradaSeg: 3600, ia: { estat: "TRANSCRIVINT", audioSeg: null } },
      { signes: false, urlAudio: "a", urlHls: null, duradaSeg: 3600, ia: { estat: "PENDENT", audioSeg: null } },
      { signes: false, urlAudio: "a", urlHls: null, duradaSeg: null, ia: null },
      { signes: true, urlAudio: "a", urlHls: null, duradaSeg: 3600, ia: null },
      { signes: false, urlAudio: null, urlHls: null, duradaSeg: 3600, ia: null },
    ]);
    expect(p).toMatchObject({ total: 4, fets: 1, revisatsQwen: 1, enCurs: 1, aLaCua: 1, pendents: 1, horesFetes: 2, horesPendents: 5, percent: 25 });
  });
});

// ─── Atribució amb els rangs del Canal ───────────────────────────────────────

describe("atribució amb els rangs de temps del Canal", () => {
  const persones = [
    { codi: "100", nomComplet: "Josep Rull i Andreu" },
    { codi: "200", nomComplet: "Sílvia Orriols Serra" },
    { codi: "300", nomComplet: "Salvador Illa Roca" },
  ];
  const presidencia = persones[0];

  it("només es fan servir si les intervencions són d'un sol fragment (o del mateix HLS)", () => {
    const i = (fragmentId: string, offsetSeg: number, urlHls = "https://x/1.m3u8") => ({ fragmentId, urlHls, offsetSeg, fiSeg: null, duradaSeg: null, orador: "X", grup: null, diputatCodi: null });
    const un = rangsCanalUtilitzables([i("f1", 0), i("f1", 100)], null);
    expect(un).toHaveLength(2);
    // Sense fi: s'acaba on comença la següent
    expect(un[0]).toMatchObject({ iniciSeg: 0, fiSeg: 100 });
    expect(rangsCanalUtilitzables([i("f1", 0), i("f2", 10, "https://x/2.m3u8")], null)).toEqual([]);
    expect(rangsCanalUtilitzables([i("f1", 0), i("f2", 10, "https://x/2.m3u8")], "https://x/2.m3u8")).toHaveLength(1);
  });

  it("els segments voten pel solapament amb la intervenció del Canal (mètode CANAL)", () => {
    const segs: SegmentIa[] = [
      { start: 0, end: 20, speaker: "SPEAKER_00", text: "Bon dia, comencem la sessió." },
      { start: 20, end: 200, speaker: "SPEAKER_01", text: "Moltes gràcies, president. Avui parlarem del pressupost." },
      { start: 200, end: 380, speaker: "SPEAKER_02", text: "El Govern respon amb dades sobre el pressupost." },
    ];
    const rangs = [
      { iniciSeg: 0, fiSeg: 20, orador: "Josep Rull i Andreu", grup: "Mesa del Parlament", diputatCodi: "100" },
      { iniciSeg: 20, fiSeg: 200, orador: "Sílvia Orriols Serra", grup: "Aliança.cat", diputatCodi: null },
      { iniciSeg: 200, fiSeg: 380, orador: "Salvador Illa Roca", grup: "Govern", diputatCodi: "300" },
    ];
    const a = atribueixParlants(segs, { torns: [], persones, presidencia, rangsCanal: rangs });
    expect(a.parlants.SPEAKER_01).toMatchObject({ codi: "200", metode: "CANAL" });
    expect(a.parlants.SPEAKER_02).toMatchObject({ codi: "300", metode: "CANAL" });
    expect(a.parlants.SPEAKER_00).toMatchObject({ presidencia: true, codi: "100" });
    expect(a.canalSegments).toEqual([0, 1, 2]);
    expect(a.canalPersones?.[1]).toMatchObject({ clau: "c:200", codi: "200" });
  });

  it("visor: la veu barreja dues persones i el Canal en separa el segment; Qwen i la correcció manual manen", () => {
    const t: TranscripcioIa = {
      idioma: "ca", model: "large-v3", diaritzat: true,
      segments: [
        { start: 0, end: 10, speaker: "SPEAKER_00", text: "Primer segment." },
        { start: 10, end: 20, speaker: "SPEAKER_00", text: "Segon segment." },
        { start: 20, end: 30, speaker: "SPEAKER_00", text: "Tercer segment." },
      ],
    };
    const atr: AtribucioDesada = {
      versio: 1,
      parlants: { SPEAKER_00: { codi: "200", nom: "Sílvia Orriols Serra", confianca: 0.7, metode: "CANAL" } },
      tornsSegments: [null, null, null],
      cobertura: 0,
      canalSegments: [0, 1, 0],
      canalPersones: [{ clau: "c:200", codi: "200", nom: "Sílvia Orriols Serra" }, { clau: "c:300", codi: "300", nom: "Salvador Illa Roca" }],
    };
    const base = tornsPerVisor(t, atr, {}, new Map());
    expect(base.map((x) => x.codi)).toEqual(["200", "300", "200"]);
    expect(base[1].metode).toBe("CANAL");
    // Qwen reatribueix el tercer segment
    const q = tornsPerVisor(t, atr, {}, new Map(), 4, { "2": { codi: "100", nom: "Josep Rull i Andreu", presidencia: true } });
    expect(q[q.length - 1]).toMatchObject({ clau: CLAU_PRESIDENCIA, metode: "QWEN" });
    // La correcció manual de la veu mana sobre tot
    const m = tornsPerVisor(t, atr, { SPEAKER_00: { codi: "100", nom: "Josep Rull i Andreu" } }, new Map(), 4, { "2": { codi: "300", nom: "Salvador Illa Roca" } });
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ codi: "100", metode: "MANUAL" });
  });

  it("visor: la correcció d'una intervenció (per segments) mana sobre la de la veu i sobre l'automàtica", () => {
    const t: TranscripcioIa = {
      idioma: "ca", model: "large-v3", diaritzat: true,
      segments: [
        { start: 0, end: 10, speaker: "SPEAKER_00", text: "A." },
        { start: 10, end: 20, speaker: "SPEAKER_00", text: "B." },
        { start: 20, end: 30, speaker: "SPEAKER_00", text: "C." },
      ],
    };
    const atr: AtribucioDesada = { versio: 1, parlants: { SPEAKER_00: { codi: "200", nom: "Sílvia Orriols Serra", confianca: 0.9, metode: "QWEN" } }, tornsSegments: [null, null, null], cobertura: 0 };
    const base = tornsPerVisor(t, atr, {}, new Map());
    expect(base).toHaveLength(1);
    expect(base[0].segments).toEqual([0, 1, 2]);
    const m = tornsPerVisor(t, atr, { SPEAKER_00: { codi: "100", nom: "Josep Rull i Andreu" }, "seg:1": { codi: "300", nom: "Salvador Illa Roca" } }, new Map());
    expect(m.map((x) => [x.codi, x.metode, x.segments])).toEqual([["100", "MANUAL", [0]], ["300", "MANUAL", [1]], ["100", "MANUAL", [2]]]);
    // «Sense identificar» en un segment
    const s = tornsPerVisor(t, atr, { "seg:0": { codi: null, nom: null } }, new Map());
    expect(s[0]).toMatchObject({ clau: null, segments: [0] });
    expect(s[1]).toMatchObject({ codi: "200", segments: [1, 2] });
  });
});

// ─── Revisió amb Qwen ────────────────────────────────────────────────────────

const seg = (i: number, speaker: string, text: string): SegmentIa => ({ start: i * 10, end: i * 10 + 9, speaker, text });

function sessio(n: number): TranscripcioIa {
  return {
    idioma: "ca", model: "large-v3", diaritzat: true,
    segments: Array.from({ length: n }, (_, i) => seg(i, i % 2 ? "SPEAKER_01" : "SPEAKER_00", `Segment ${i} amb el diputat Jusep Rul que parla del pressupost de la Generalitat.`)),
  };
}

const ctx: ContextRevisio = {
  organ: "Ple del Parlament",
  data: "2026-10-01",
  presidencia: { codi: "100", nomComplet: "Josep Rull i Andreu" },
  persones: [
    { codi: "100", nom: "Josep Rull i Andreu", grup: "JxCat", carrec: "President" },
    { codi: "200", nom: "Sílvia Orriols Serra", grup: "Aliança.cat" },
  ],
  ordreDia: ["Debat general sobre el pressupost"],
  atribucio: null,
};

describe("revisió amb Qwen: trossos i prompt", () => {
  it("trossos amb solapament: cada segment és propi d'un sol tros i els trossos no superen la mida", () => {
    const t = sessio(60);
    const trossos = trossosRevisio(t.segments, 1500, 3);
    expect(trossos.length).toBeGreaterThan(3);
    const propis = trossos.flatMap((x) => Array.from({ length: x.fins - x.propiDesde }, (_, k) => x.propiDesde + k));
    expect(propis).toEqual(Array.from({ length: 60 }, (_, i) => i));
    expect(trossos[0].desde).toBe(0);
    expect(trossos[1].desde).toBe(trossos[1].propiDesde - 3);
  });

  it("un segment més llarg que el tros encara hi cap sol", () => {
    const t = { segments: [{ text: "x".repeat(5000) }, { text: "y" }] };
    expect(trossosRevisio(t.segments, 1000, 2).map((x) => [x.propiDesde, x.fins])).toEqual([[0, 1], [1, 2]]);
  });

  it("el prompt porta la composició, l'ordre del dia, el Canal i marca el context", () => {
    const t = sessio(10);
    const atr: AtribucioDesada = { versio: 1, parlants: { SPEAKER_00: { codi: "100", nom: "Josep Rull i Andreu", confianca: 0.8, metode: "CANAL" } }, tornsSegments: [], cobertura: 0, canalSegments: [0], canalPersones: [{ clau: "c:100", codi: "100", nom: "Josep Rull i Andreu" }] };
    const p = promptRevisio({ ...ctx, atribucio: atr }, t.segments, { index: 1, desde: 0, propiDesde: 2, fins: 5 });
    expect(p).toContain("100 | Josep Rull i Andreu | JxCat | President");
    expect(p).toContain("1. Debat general sobre el pressupost");
    expect(p).toContain("#0 [00:00:00] SPEAKER_00 [Canal: Josep Rull i Andreu] (context, no el corregeixis)");
    expect(p).toContain("#2 [00:00:20] SPEAKER_00:");
    expect(p).not.toContain("#5 ");
  });

  it("configuració per defecte i variables d'entorn", () => {
    expect(configRevisio({})).toMatchObject({ maxCaracters: 12000, solapament: 4, endpoint: "RUNPOD", concurrencia: 1 });
    expect(configRevisio({ PARLAMENT_REVISIO_ENDPOINT: "runpod_qualitat", PARLAMENT_REVISIO_MAX_CARACTERS: "50" }).endpoint).toBe("RUNPOD_QUALITAT");
    expect(configRevisio({ PARLAMENT_REVISIO_MAX_CARACTERS: "50" }).maxCaracters).toBe(2000);
  });
});

describe("revisió amb Qwen: resposta i fusió", () => {
  it("extreu el JSON amb tanques o text al voltant", () => {
    expect(extreuJson('Aquí ho tens:\n```json\n{"segments":[]}\n```')).toEqual({ segments: [] });
    expect(extreuJson("res")).toBeNull();
    const r = parseRespostaRevisio('{"segments":[{"i":"3","text":"  Hola   món "}],"parlants":[{"speaker":"SPEAKER_01","codi":200,"confianca":2}],"segmentsParlant":[{"i":4,"nom":"El president"}]}');
    expect(r).toEqual({
      segments: [{ i: 3, text: "Hola món" }],
      parlants: [{ speaker: "SPEAKER_01", codi: "200", nom: null, confianca: 1, motiu: null }],
      segmentsParlant: [{ i: 4, codi: null, nom: "El president" }],
    });
  });

  it("valida les correccions: no resums ni textos inventats", () => {
    expect(correccioTextValida("el diputat Jusep Rul parla del pressupost", "el diputat Josep Rull parla del pressupost")).toBe(true);
    expect(correccioTextValida("el diputat Jusep Rul parla del pressupost de la Generalitat avui", "Resum: pressupost.")).toBe(false);
    expect(correccioTextValida("text igual", "text igual")).toBe(false);
    expect(correccioTextValida("una cosa completament diferent que no té res a veure", "aquí parlem de pescadors i de la pesca d'altura")).toBe(false);
  });

  it("valida les persones contra la composició", () => {
    const pers = ctx.persones.map((p) => ({ codi: p.codi, nomComplet: p.nom }));
    expect(validaPersona("200", null, pers, ctx.presidencia)).toEqual({ codi: "200", nom: "Sílvia Orriols Serra" });
    expect(validaPersona("999", "Orriols", pers, ctx.presidencia)).toEqual({ codi: "200", nom: "Sílvia Orriols Serra" });
    expect(validaPersona(null, "La presidenta", pers, ctx.presidencia)).toMatchObject({ codi: "100", presidencia: true });
    expect(validaPersona(null, "Compareixent Extern", pers, ctx.presidencia)).toEqual({ codi: null, nom: "Compareixent Extern" });
    expect(validaPersona(null, null, pers, ctx.presidencia)).toBeNull();
  });

  it("fusiona: només segments propis del tros, vots per durada i confiança", () => {
    const t = sessio(6);
    const trossos = [
      { index: 0, desde: 0, propiDesde: 0, fins: 3 },
      { index: 1, desde: 1, propiDesde: 3, fins: 6 },
    ];
    const r0 = {
      segments: [{ i: 0, text: t.segments[0].text.replace("Jusep Rul", "Josep Rull") }, { i: 4, text: "fora del tros" }],
      parlants: [{ speaker: "SPEAKER_00", codi: "100", nom: null, confianca: 0.9, motiu: "dona la paraula" }],
      segmentsParlant: [],
    };
    const r1 = {
      segments: [{ i: 1, text: "context: no es pot corregir des d'aquí" }, { i: 5, text: "Segment 5 resumit." }],
      parlants: [{ speaker: "SPEAKER_00", codi: "200", nom: null, confianca: 0.3, motiu: null }, { speaker: "SPEAKER_01", codi: "200", nom: null, confianca: 0.8, motiu: null }],
      segmentsParlant: [{ i: 3, codi: "100", nom: null }],
    };
    const p = fusionaRevisio(t.segments, trossos, [r0, r1], { persones: ctx.persones.map((x) => ({ codi: x.codi, nomComplet: x.nom })), presidencia: ctx.presidencia, atribucio: null, model: "Qwen/Qwen3.5-9B", ara });
    expect(p.canvis.map((c) => c.i)).toEqual([0]);
    expect(p.canvis[0].despres).toContain("Josep Rull");
    expect(p.rebutjades).toBe(3);
    expect(p.parlants.SPEAKER_00).toMatchObject({ codi: "100", presidencia: true });
    expect(p.parlants.SPEAKER_00.confianca).toBeGreaterThan(0.6);
    expect(p.parlants.SPEAKER_01).toMatchObject({ codi: "200" });
    expect(p.segmentsParlant).toEqual({ "3": { codi: "100", nom: "Josep Rull i Andreu", presidencia: true } });
    expect(llegeixProposta(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("model simulat: tros a tros, amb un reintent si la resposta no és JSON", async () => {
    const t = sessio(40);
    let n = 0;
    const crida = vi.fn(async (_system: string, user: string) => {
      n++;
      if (n === 1) return "no és JSON";
      const m = user.match(/#(\d+) \[[^\]]+\] SPEAKER_00: (.*)/);
      return JSON.stringify({ segments: m ? [{ i: Number(m[1]), text: m[2].replace("Jusep Rul", "Josep Rull") }] : [], parlants: [{ speaker: "SPEAKER_01", codi: "200", confianca: 0.9 }] });
    });
    const progres: number[] = [];
    const p = await revisaAmbModel(t, ctx, { cfg: { maxCaracters: 1500, solapament: 2 }, model: "Qwen", crida, onProgres: (f) => progres.push(f), ara });
    const trossos = trossosRevisio(t.segments, 1500, 2).length;
    expect(crida).toHaveBeenCalledTimes(trossos + 1);
    expect(progres).toEqual(Array.from({ length: trossos }, (_, i) => i + 1));
    expect(p.trossosFallits).toBe(0);
    expect(p.canvis.length).toBe(trossos);
    expect(p.parlants.SPEAKER_01).toMatchObject({ codi: "200", confianca: 0.9 });
  });

  it("model simulat: cancel·lació i fallada total", async () => {
    const t = sessio(4);
    await expect(revisaAmbModel(t, ctx, { cfg: { maxCaracters: 12000, solapament: 2 }, model: "Qwen", crida: async () => "{}", cancel: () => true })).rejects.toBeInstanceOf(RevisioCancellada);
    await expect(
      revisaAmbModel(t, ctx, { cfg: { maxCaracters: 12000, solapament: 2 }, model: "Qwen", crida: async () => { throw new Error("RunPod caigut"); } })
    ).rejects.toThrow("RunPod caigut");
  });
});

// ─── Versions ────────────────────────────────────────────────────────────────

describe("revisió amb Qwen: aplicació i versions", () => {
  const crua: TranscripcioIa = {
    idioma: "ca", model: "large-v3", diaritzat: true,
    segments: [
      { start: 0, end: 5, speaker: "SPEAKER_00", text: "Té la paraula la senyora Oriols.", words: [{ start: 0, end: 1, word: "Té" }] },
      { start: 5, end: 9, speaker: "SPEAKER_01", text: "Gràcies president Rul." },
    ],
  };
  const p: PropostaRevisio = {
    versio: 1, model: "Qwen", creadaAt: ara.toISOString(), trossos: 1, trossosFallits: 0, rebutjades: 0, avisos: [],
    canvis: [{ i: 0, abans: "Té la paraula la senyora Oriols.", despres: "Té la paraula la senyora Orriols." }, { i: 1, abans: "Gràcies president Rul.", despres: "Gràcies, president Rull." }],
    parlants: { SPEAKER_00: { codi: "100", nom: "Josep Rull i Andreu", confianca: 0.9, motiu: null, abans: null, presidencia: true }, SPEAKER_01: { codi: "200", nom: "Sílvia Orriols Serra", confianca: 0.8, motiu: null, abans: null } },
    segmentsParlant: {},
  };

  it("aplica-ho tot o només el que s'accepta; la crua no es toca i els temps per paraula dels canviats es treuen", () => {
    const tot = aplicaProposta(crua, p, { versio: 1, aplicadaPer: "u1", ara });
    expect(tot.transcripcio.segments.map((s) => s.text)).toEqual(["Té la paraula la senyora Orriols.", "Gràcies, president Rull."]);
    expect(tot.transcripcio.segments[0].words).toBeUndefined();
    expect(crua.segments[0].words).toHaveLength(1);
    expect(crua.segments[0].text).toBe("Té la paraula la senyora Oriols.");
    expect(tot.parlants.SPEAKER_00).toMatchObject({ metode: "QWEN", presidencia: true });
    expect(tot.resum).toEqual({ canvisText: 2, parlants: 2, segmentsParlant: 0 });
    const part = aplicaProposta(crua, p, { versio: 2, canvis: [1], parlants: ["SPEAKER_01"], ara });
    expect(part.transcripcio.segments[0].text).toBe("Té la paraula la senyora Oriols.");
    expect(Object.keys(part.parlants)).toEqual(["SPEAKER_01"]);
    expect(llegeixRevisio(JSON.parse(JSON.stringify(part)))?.versio).toBe(2);
    expect(llegeixRevisio({})).toBeNull();
  });

  it("número de versió: la crua és 0 i les aplicades comencen a 1", () => {
    expect(seguentVersio([])).toBe(1);
    expect(seguentVersio([1, 3, 2])).toBe(4);
  });

  it("l'atribució de Qwen mana si és segura o si l'automàtica no arribava al mínim", () => {
    const atr: AtribucioDesada = {
      versio: 1, tornsSegments: [], cobertura: 0,
      parlants: { SPEAKER_00: { codi: "300", nom: "Salvador Illa Roca", confianca: 0.9, metode: "TEXT" }, SPEAKER_01: { codi: null, nom: null, confianca: 0, metode: null } },
    };
    const r = atribucioAmbRevisio(atr, {
      parlants: { SPEAKER_00: { codi: "100", nom: "Josep Rull i Andreu", confianca: 0.45, metode: "QWEN" }, SPEAKER_01: { codi: "200", nom: "Sílvia Orriols Serra", confianca: 0.42, metode: "QWEN" } },
    })!;
    expect(r.parlants.SPEAKER_00.codi).toBe("300");
    expect(r.parlants.SPEAKER_01).toMatchObject({ codi: "200", metode: "QWEN" });
    expect(atribucioAmbRevisio(atr, null)).toBe(atr);
  });

  it("diff per paraules per a la previsualització", () => {
    expect(diffParaules("Gràcies president Rul.", "Gràcies, president Rull.")).toEqual([
      { tipus: "-", text: "Gràcies" },
      { tipus: "+", text: "Gràcies," },
      { tipus: "=", text: "president" },
      { tipus: "-", text: "Rul." },
      { tipus: "+", text: "Rull." },
    ]);
    expect(diffParaules("a b", "a b")).toEqual([{ tipus: "=", text: "a b" }]);
  });
});

// ─── Prioritat de fonts (visor i cercador) ───────────────────────────────────

describe("font principal: visor i cercador", () => {
  it("visor: la pròpia per defecte; l'oficial només amb el commutador (si n'hi ha)", () => {
    expect(fontPrincipalVideo({ iaCompletada: true, nIntervencionsCanal: 20 }, false)).toBe("IA");
    expect(fontPrincipalVideo({ iaCompletada: true, nIntervencionsCanal: 20 }, true)).toBe("CANAL");
    expect(fontPrincipalVideo({ iaCompletada: true, nIntervencionsCanal: 0 }, true)).toBe("IA");
    expect(fontPrincipalVideo({ iaCompletada: false, nIntervencionsCanal: 5 }, false)).toBe("CANAL");
    expect(fontPrincipalVideo({ iaCompletada: false, nIntervencionsCanal: 0 }, false)).toBeNull();
  });

  it("la versió revisada amb Qwen té prioritat sobre la crua", () => {
    const crua = { idioma: "ca", model: "x", diaritzat: true, segments: [{ start: 0, end: 1, speaker: "SPEAKER_00", text: "cru" }] };
    expect(entradaTranscripcio({ transcripcio: crua, atribucio: null, revisio: null })).toMatchObject({ font: "WHISPERX", versio: 0 });
    const rev = { versio: 2, model: "Qwen", aplicadaAt: "", aplicadaPer: null, transcripcio: { ...crua, segments: [{ ...crua.segments[0], text: "corregit" }] }, parlants: {}, segmentsParlant: {}, resum: {} };
    const e = entradaTranscripcio({ transcripcio: crua, atribucio: null, revisio: rev });
    expect(e).toMatchObject({ font: "WHISPERX_QWEN", versio: 2 });
    expect(e.transcripcio?.segments[0].text).toBe("corregit");
  });

  const chunk = (p: Partial<ChunkNou> = {}): ChunkNou => ({
    origen: "torn:t1", ordre: 0, tipus: "TORN", area: "PLENS", titol: "x", text: "y", legislatura: "15", data: null, organ: "46",
    tipologia: null, numTram: null, grupCodi: null, diputatCodi: null, ruta: null, url: null, meta: { font: "DSPC" }, ...p,
  });

  it("cercador: la transcripció oficial queda fora per defecte", () => {
    expect(fontTextChunk("TORN", "torn:1", null)).toBe("OFICIAL");
    expect(fontTextChunk("DOCUMENT", "document:1", { tipusDocument: "DSPC" })).toBe("OFICIAL");
    expect(fontTextChunk("DOCUMENT", "document:1", { tipusDocument: "BOPC" })).toBeNull();
    expect(fontTextChunk("INTERVENCIO_VIDEO", "videoia:1", null)).toBe("IA");
    expect(aDocumentIndex({ ...chunk(), id: "c", espaiId: "e" }, null, false).fontText).toBe("OFICIAL");

    const r = restriccionsCerca(["plens.veure"], {});
    expect(filtreMeili("e", r)).toContain('NOT fontText = "OFICIAL"');
    expect(filtreMeili("e", r, { inclouOficial: true })).not.toContain("fontText");
    expect(JSON.stringify(wherePrisma("e", r))).toContain('{"NOT":{"tipus":"TORN"}}');
    expect(JSON.stringify(wherePrisma("e", r))).toContain('"path":["tipusDocument"],"equals":"DSPC"');
    expect(JSON.stringify(wherePrisma("e", r, { inclouOficial: true }))).not.toContain("TORN");
    const c = { ...chunk(), fontText: "OFICIAL" };
    expect(encaixaChunk(c, r)).toBe(false);
    expect(encaixaChunk(c, r, { inclouOficial: true })).toBe(true);
    expect(encaixaChunk({ ...c, fontText: "IA" }, r)).toBe(true);
  });
});
