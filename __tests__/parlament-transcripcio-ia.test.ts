import { describe, expect, it } from "vitest";
import {
  alineaAmbTorns,
  ambParaules,
  analitzaPlaylist,
  argsFfmpeg,
  atribueixParlants,
  calReintentar,
  CLAU_PRESIDENCIA,
  configIa,
  mencioTeLaParaula,
  motiuCandidat,
  ordenaCandidats,
  origensDe,
  parseProgresFfmpeg,
  potTransicio,
  resolNom,
  resumIa,
  segonsRestantsAvui,
  seleccionaLot,
  tornsPerVisor,
  type SegmentIa,
  type TornOficial,
  type VideoCandidat,
} from "@/lib/parlament-transcripcio-ia-core";
import { normalitzarSortidaRunpod } from "@/lib/municipi-plens";

const ara = new Date("2026-10-06T10:00:00Z");
const diesAbans = (n: number) => new Date(ara.getTime() - n * 86_400_000);
const cfg = { diesEspera: 7, maxDuradaHores: 12 };

function video(p: Partial<VideoCandidat> = {}): VideoCandidat {
  return {
    id: "v1", data: diesAbans(10), signes: false, nIntervencions: 0, numEstrats: 0, estratsAt: diesAbans(2), urlAudio: "https://x/audio.m3u8",
    urlHls: "https://x/index.m3u8", duradaSeg: 3600, organCodi: "46", ia: null, ...p,
  };
}

describe("selecció de candidats", () => {
  it("tria vídeos llegits pel Canal i encara sense torns passat el termini", () => {
    expect(motiuCandidat(video(), ara, cfg)).toBe("CANAL_SENSE_TORNS");
  });
  it("exclou les còpies en llengua de signes, els vídeos amb torns i els que no tenen HLS", () => {
    expect(motiuCandidat(video({ signes: true }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ nIntervencions: 4 }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ numEstrats: 12 }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ urlAudio: null, urlHls: null }), ara, cfg)).toBeNull();
  });
  it("espera el Canal: massa recent o mai llegit", () => {
    expect(motiuCandidat(video({ data: diesAbans(3) }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ estratsAt: null }), ara, cfg)).toBeNull();
  });
  it("lectura esgotada: no cal esperar el termini (però sí un dia)", () => {
    expect(motiuCandidat(video({ data: diesAbans(2), estratsAt: null, estratsEsgotats: true }), ara, cfg)).toBe("CANAL_ESGOTAT");
    expect(motiuCandidat(video({ data: new Date(ara.getTime() - 3_600_000), estratsEsgotats: true }), ara, cfg)).toBeNull();
  });
  it("descarta els massa llargs i respecta els reintents", () => {
    expect(motiuCandidat(video({ duradaSeg: 13 * 3600 }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ ia: { estat: "COMPLETAT", intents: 0, updatedAt: diesAbans(1) } }), ara, cfg)).toBeNull();
    expect(motiuCandidat(video({ ia: { estat: "ERROR", intents: 1, updatedAt: diesAbans(1) } }), ara, cfg)).toBe("REINTENT");
    expect(motiuCandidat(video({ ia: { estat: "ERROR", intents: 3, updatedAt: diesAbans(5) } }), ara, cfg)).toBeNull();
  });
  it("ordena: Ple, òrgans prioritaris, resta; del més nou al més antic", () => {
    const items = [
      { id: "a", organCodi: "999", data: diesAbans(1) },
      { id: "b", organCodi: "46", data: diesAbans(30) },
      { id: "c", organCodi: "474", data: diesAbans(20) },
      { id: "d", organCodi: "46", data: diesAbans(10) },
    ];
    expect(ordenaCandidats(items, new Set(["474"])).map((x) => x.id)).toEqual(["d", "b", "c", "a"]);
  });
  it("límit de cost: hores restants i màxim per execució", () => {
    expect(segonsRestantsAvui(12, 10 * 3600)).toBe(2 * 3600);
    expect(segonsRestantsAvui(2, 5 * 3600)).toBe(0);
    const c = [{ duradaSeg: 5000 }, { duradaSeg: 9000 }, { duradaSeg: null }, { duradaSeg: 1000 }];
    expect(seleccionaLot(c, 7200, 10)).toEqual([{ duradaSeg: 5000 }, { duradaSeg: 1000 }]);
    expect(seleccionaLot(c, 100_000, 2)).toHaveLength(2);
  });
  it("configuració per defecte i variables d'entorn", () => {
    const d = configIa({});
    expect(d).toMatchObject({ auto: true, diesEspera: 7, maxHoresDia: 12, idioma: "ca", model: "large-v3", esborraAudio: true, audioKbps: 32 });
    const e = configIa({ PARLAMENT_IA_AUTO: "0", PARLAMENT_IA_MAX_HORES_DIA: "3", PLENS_IDIOMA: "", PARLAMENT_IA_ESBORRA_AUDIO: "false" });
    expect(e).toMatchObject({ auto: false, maxHoresDia: 3, idioma: null, esborraAudio: false });
  });
});

describe("màquina d'estats", () => {
  it("transicions permeses i prohibides", () => {
    expect(potTransicio("PENDENT", "EXTRAIENT")).toBe(true);
    expect(potTransicio("EXTRAIENT", "ENVIAT")).toBe(true);
    expect(potTransicio("ENVIAT", "TRANSCRIVINT")).toBe(true);
    expect(potTransicio("TRANSCRIVINT", "COMPLETAT")).toBe(true);
    expect(potTransicio("TRANSCRIVINT", "TRANSCRIVINT")).toBe(true);
    expect(potTransicio("COMPLETAT", "TRANSCRIVINT")).toBe(false);
    expect(potTransicio("COMPLETAT", "COMPLETAT")).toBe(false);
    expect(potTransicio("ERROR", "PENDENT")).toBe(true);
    expect(potTransicio("ERROR", "ENVIAT")).toBe(false);
    expect(potTransicio("XYZ", "PENDENT")).toBe(false);
  });
  it("origens d'una transició (per als updates condicionals)", () => {
    expect(origensDe("COMPLETAT").sort()).toEqual(["ENVIAT", "TRANSCRIVINT"]);
    expect(origensDe("PENDENT").sort()).toEqual(["CANCELLAT", "COMPLETAT", "ERROR", "EXTRAIENT", "PENDENT"]);
  });
  it("reintents amb espera creixent", () => {
    expect(calReintentar({ estat: "ERROR", intents: 1, updatedAt: new Date(ara.getTime() - 3 * 3_600_000) }, ara)).toBe(true);
    expect(calReintentar({ estat: "ERROR", intents: 2, updatedAt: new Date(ara.getTime() - 3 * 3_600_000) }, ara)).toBe(false);
    expect(calReintentar({ estat: "ERROR", intents: 3, updatedAt: diesAbans(10) }, ara)).toBe(false);
    expect(calReintentar({ estat: "COMPLETAT", intents: 0, updatedAt: diesAbans(10) }, ara)).toBe(false);
  });
  it("resum per a la salut", () => {
    const r = resumIa(
      [
        { estat: "PENDENT", audioSeg: null, enviatAt: null },
        { estat: "TRANSCRIVINT", audioSeg: 3600, enviatAt: new Date(ara.getTime() - 3_600_000) },
        { estat: "COMPLETAT", audioSeg: 7200, enviatAt: diesAbans(3) },
        { estat: "ERROR", audioSeg: null, enviatAt: null },
      ],
      ara
    );
    expect(r).toEqual({ pendents: 1, enCurs: 1, fets: 1, errors: 1, horesAudio: 2, horesUltimes24h: 1 });
  });
});

describe("àudio", () => {
  it("ffmpeg: mono 16 kHz mp3, amb límit opcional", () => {
    const a = argsFfmpeg("https://x/a.m3u8", "/tmp/o.mp3", { kbps: 32, maxSeg: 120 });
    expect(a).toEqual(expect.arrayContaining(["-ac", "1", "-ar", "16000", "-b:a", "32k", "-t", "120", "-progress", "pipe:1"]));
    expect(a.indexOf("-t")).toBeLessThan(a.indexOf("-i"));
    expect(a[a.length - 1]).toBe("/tmp/o.mp3");
    expect(argsFfmpeg("u", "o", { kbps: 32 })).not.toContain("-t");
  });
  it("progrés d'ffmpeg", () => {
    expect(parseProgresFfmpeg("out_time_us=9975125")).toBeCloseTo(9.975, 2);
    expect(parseProgresFfmpeg("out_time=01:02:03.500000")).toBeCloseTo(3723.5, 2);
    expect(parseProgresFfmpeg("speed=13x")).toBeNull();
  });
  it("llistes HLS: durada i variant de la mestra", () => {
    const media = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.0,\na1.ts\n#EXTINF:1.5,\na2.ts\n";
    expect(analitzaPlaylist(media, "https://h/x/index.m3u8")).toEqual({ duradaSeg: 3.5, variant: null });
    const mestra = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=128000\naudio_only-128k-aac.m3u8\n";
    expect(analitzaPlaylist(mestra, "https://h/x/index.m3u8")).toEqual({ duradaSeg: null, variant: "https://h/x/audio_only-128k-aac.m3u8" });
  });
  it("paraules de la sortida del worker", () => {
    const out = { segments: [{ start: 0, end: 2, text: "Bon dia", speaker: "SPEAKER_00", words: [{ word: "Bon", start: 0, end: 0.5 }, { word: "dia", start: 0.6, end: 1 }, { word: "x" }] }, { start: 2, end: 3, text: " " }, { start: 3, end: 4, text: "Gràcies", speaker: "SPEAKER_01" }] };
    const t = ambParaules(normalitzarSortidaRunpod(out)!, out);
    expect(t.segments).toHaveLength(2);
    expect(t.segments[0].words).toEqual([{ start: 0, end: 0.5, word: "Bon" }, { start: 0.6, end: 1, word: "dia" }]);
    expect(t.segments[1].words).toBeUndefined();
  });
});

// ─── Atribució ────────────────────────────────────────────────────────────────

const persones = [
  { codi: "100", nomComplet: "Josep Rull i Andreu" },
  { codi: "201", nomComplet: "Sílvia Orriols Serra" },
  { codi: "202", nomComplet: "Alejandro Fernández Álvarez" },
  { codi: "203", nomComplet: "Jordi Serra Pujol" },
];
const presidencia = persones[0];

const torns: TornOficial[] = [
  { id: "t0", orador: "El president", nom: null, carrec: "president", diputatCodi: null, text: "Bon dia a tothom. Comencem la sessió. Té la paraula la diputada Sílvia Orriols, en nom del seu grup parlamentari." },
  { id: "t1", orador: "Sílvia Orriols Serra", nom: "Sílvia Orriols Serra", carrec: null, diputatCodi: "201", text: "Gràcies, president. Avui venim a parlar de la situació dels serveis públics a les comarques de Girona i de les llistes d'espera que pateixen els veïns cada dia." },
  { id: "t2", orador: "El president", nom: null, carrec: "president", diputatCodi: null, text: "Gràcies, senyora diputada. Té la paraula el diputat Alejandro Fernández." },
  { id: "t3", orador: "Alejandro Fernández Álvarez", nom: "Alejandro Fernández Álvarez", carrec: null, diputatCodi: "202", text: "Moltes gràcies, president. El nostre grup votarà en contra d'aquesta proposta perquè no resol cap dels problemes reals de l'economia catalana." },
];

/** Sortida simulada de WhisperX: el mateix discurs amb errors de reconeixement i talls diferents. */
const segs: SegmentIa[] = [
  { start: 0, end: 5, speaker: "SPEAKER_00", text: "Bon dia a tothom, comencem la sessió." },
  { start: 5, end: 9, speaker: "SPEAKER_00", text: "Té la paraula la diputada Sílvia Orriols, en nom del seu grup parlamentari." },
  { start: 10, end: 14, speaker: "SPEAKER_01", text: "Gràcies president, avui venim a parlar de la situació dels serveis públics" },
  { start: 14, end: 22, speaker: "SPEAKER_01", text: "a les comarques de Girona i de les llistes d'espera que pateixen els veïns cada dia." },
  { start: 23, end: 27, speaker: "SPEAKER_00", text: "Gràcies, senyora diputada. Té la paraula el diputat Alejandro Fernández." },
  { start: 28, end: 35, speaker: "SPEAKER_02", text: "Moltes gràcies president. El nostre grup votarà en contra d'aquesta proposta" },
  { start: 35, end: 44, speaker: "SPEAKER_02", text: "perquè no resol cap dels problemes reals de l'economia catalana." },
];

describe("alineació i atribució", () => {
  it("alinea per n-grames únics de manera monòtona", () => {
    const a = alineaAmbTorns(segs, torns);
    expect(a.tornDeSegment).toEqual([0, 0, 1, 1, 2, 3, 3]);
    expect(a.cobertura).toBe(1);
  });
  it("no alinea textos sense relació", () => {
    const a = alineaAmbTorns([{ text: "res a veure amb res del que es diu aquí avui" }], torns);
    expect(a.tornDeSegment).toEqual([null]);
  });
  it("resol noms complets, cognoms i ambigüitats", () => {
    expect(resolNom("Sílvia Orriols", persones)?.codi).toBe("201");
    expect(resolNom("la senyora Orriols", persones)?.codi).toBe("201");
    expect(resolNom("Serra", persones)).toBeNull();
    expect(resolNom("Serra", persones, new Set(["203"]))?.codi).toBe("203");
  });
  it("detecta les mencions de «té la paraula»", () => {
    expect(mencioTeLaParaula("Té la paraula la diputada Sílvia Orriols, en nom del seu grup.")).toBe("Sílvia Orriols");
    expect(mencioTeLaParaula("Ara té la paraula, en nom del Grup Parlamentari Socialistes, el senyor Jordi Serra.")).toBe("Jordi Serra");
    expect(mencioTeLaParaula("Senyora Orriols, quan vulgui.")).toBe("Orriols");
    expect(mencioTeLaParaula("Gràcies a tots.")).toBeNull();
  });
  it("atribueix els parlants pel text oficial (DSPC) amb confiança", () => {
    const r = atribueixParlants(segs, { torns, persones, presidencia });
    expect(r.parlants.SPEAKER_00).toMatchObject({ codi: "100", presidencia: true });
    expect(r.parlants.SPEAKER_01).toMatchObject({ codi: "201", nom: "Sílvia Orriols Serra", metode: "TEXT" });
    expect(r.parlants.SPEAKER_02).toMatchObject({ codi: "202" });
    expect(r.parlants.SPEAKER_01.confianca).toBeGreaterThan(0.1);
    expect(r.tornsSegments).toEqual(["t0", "t0", "t1", "t1", "t2", "t3", "t3"]);
  });
  it("sense DSPC: les mencions i les frases de presidència bastan", () => {
    const r = atribueixParlants(segs, { torns: [], persones, presidencia });
    expect(r.parlants.SPEAKER_00).toMatchObject({ presidencia: true, metode: "PRESIDENCIA" });
    expect(r.parlants.SPEAKER_01).toMatchObject({ codi: "201", metode: "MENCIO" });
    expect(r.parlants.SPEAKER_02).toMatchObject({ codi: "202", metode: "MENCIO" });
    expect(r.cobertura).toBe(0);
  });
  it("agrupa en intervencions per al visor i aplica les correccions manuals", () => {
    const atr = atribueixParlants(segs, { torns, persones, presidencia });
    const oficials = new Map([
      ["t0", { clau: CLAU_PRESIDENCIA, codi: "100", nom: "Josep Rull i Andreu" }],
      ["t1", { clau: "c:201", codi: "201", nom: "Sílvia Orriols Serra" }],
      ["t2", { clau: CLAU_PRESIDENCIA, codi: "100", nom: "Josep Rull i Andreu" }],
      ["t3", { clau: "c:202", codi: "202", nom: "Alejandro Fernández Álvarez" }],
    ]);
    const t = { idioma: "ca", model: "large-v3", diaritzat: true, segments: segs };
    const v = tornsPerVisor(t, atr, {}, oficials);
    expect(v.map((x) => x.codi)).toEqual(["100", "201", "100", "202"]);
    expect(v[1]).toMatchObject({ iniciSeg: 10, fiSeg: 22, torns: ["t1"], primer: 2 });
    expect(v[1].alineacio).toHaveLength(2);
    const manual = tornsPerVisor(t, atr, { SPEAKER_02: { codi: "203", nom: "Jordi Serra Pujol" } }, oficials);
    expect(manual[3]).toMatchObject({ codi: "203", metode: "MANUAL", confianca: 1 });
  });
  it("parlants sense identificar es mantenen separats", () => {
    const t = { idioma: "ca", model: null, diaritzat: true, segments: [
      { start: 0, end: 2, speaker: "SPEAKER_00", text: "u" },
      { start: 2, end: 4, speaker: "SPEAKER_01", text: "dos" },
      { start: 4, end: 6, speaker: "SPEAKER_01", text: "tres" },
    ] };
    const v = tornsPerVisor(t, null, {}, new Map());
    expect(v.map((x) => [x.speaker, x.clau, x.text])).toEqual([["SPEAKER_00", null, "u"], ["SPEAKER_01", null, "dos tres"]]);
  });
});
