/**
 * Anàlisi IA de les sessions del Parlament: normalitzador tolerant, validació
 * de referències, prioritat de fonts del dossier (pròpia vs oficial), màquina
 * d'estats del disparador automàtic, fusió de parcials, indicadors
 * transversals i parts pures de les eines MCP.
 */
import { describe, expect, it } from "vitest";
import {
  analisiSessioSchema, clauEnum, decidirVerificacio, enllacMoment, enumTolerant, normalitzaContingut, refsDesconegudes, segonsTolerant, SENTIT_VOT,
  type AnalisiSessio,
} from "@/lib/parlament-plens-ia";
import { construeixDossier, contextDossier, enriqueixAmbDossier, partsDossier, refsDossier, triaFontDossier } from "@/lib/parlament-plens-dossier";
import { decideixAuto, fusionaParcials, llegeixConfigAnalisi, signaturaTranscripcions, type TranscripcioEstat } from "@/lib/parlament-plens-ia-pipeline";
import { calculaMulti } from "@/lib/parlament-plens-multi-calc";
import { accioEnviar, EntradaMcpError, guiaParlament, validaEntradaEnviar } from "@/lib/mcp-parlament-core";
import type { PleVisorDTO, VisorSegment } from "@/lib/parlament-ple-visor-contracte";

// ─── Normalitzador ────────────────────────────────────────────────────────────

describe("normalitzador tolerant", () => {
  it("clauEnum i enumTolerant: accents, «·», sinònims i prefixos", () => {
    expect(clauEnum("Al·lusió")).toBe("ALLUSIO");
    expect(clauEnum("a favor")).toBe("A_FAVOR");
    expect(enumTolerant(SENTIT_VOT, "A favor")).toBe("FAVOR");
    expect(enumTolerant(SENTIT_VOT, "Abstenció")).toBe("ABSTENCIO");
    expect(enumTolerant(SENTIT_VOT, "en contra")).toBe("CONTRA");
    expect(enumTolerant(SENTIT_VOT, "blabla")).toBeNull();
  });

  it("segonsTolerant", () => {
    expect(segonsTolerant("1:02:03")).toBe(3723);
    expect(segonsTolerant("12:05")).toBe(725);
    expect(segonsTolerant("62,5")).toBe(62.5);
    expect(segonsTolerant(-1)).toBeNull();
  });

  it("accepta JSON dins de ```json, corregeix enums, temps i escales i descarta només els elements invàlids", () => {
    const text = [
      "Aquí tens l'anàlisi:",
      "```json",
      JSON.stringify({
        resum: "Sessió sobre habitatge.",
        punts: [
          { puntId: "P1", titol: "Moció d'habitatge", resultat: "Aprovada", vots: { "10": "A favor", "11": "en contra", "12": "???" }, posicions: [{ grupCodi: "10", postura: "defensen", arguments: "Cal més parc públic", seg: "S2" }, { postura: "x" }] },
          { resum: "punt sense títol" },
        ],
        atacs: [{ tipus: "Al·lusió", descripcio: "Ens acusen d'obstruccionisme", gravetat: 80, t: "0:10:00" }],
        compromisos: { text: "Licitarem 500 habitatges", tipus: "inversió", termini: "abans de l'estiu", seg: 3 },
        temes: ["Habitatge", "Lloguer"],
        versio: 7,
      }),
      "```",
    ].join("\n");
    const ctx = { segments: new Map([["S2", { t: 120, font: "v1" }], ["S3", { t: 300, font: "v1" }]]), fontPerDefecte: "v1" };
    const r = normalitzaContingut("SESSIO", text, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const a = r.data as AnalisiSessio;
    expect(a.versio).toBe(1);
    expect(a.punts).toHaveLength(1);
    expect(a.punts[0].resultat).toBe("APROVAT");
    expect(a.punts[0].vots).toEqual({ "10": "FAVOR", "11": "CONTRA" });
    expect(a.punts[0].posicions[0]).toMatchObject({ postura: "DEFENSA", arguments: ["Cal més parc públic"], t: 120, font: "v1" });
    // La segona posició té postura no vàlida → NEUTRAL (enum obligatori amb valor per defecte)
    expect(a.punts[0].posicions[1].postura).toBe("NEUTRAL");
    expect(a.atacs[0]).toMatchObject({ tipus: "ALLUSIO", gravetat: 0.8, t: 600, font: "v1" });
    expect(a.compromisos[0]).toMatchObject({ tipus: "INVERSIO", seg: "S3", t: 300 });
    expect(a.temes.map((t) => t.titol)).toEqual(["Habitatge", "Lloguer"]);
    expect(r.avisos.some((x) => x.startsWith("punts[1] descartat"))).toBe(true);
    expect(r.avisos.some((x) => x.includes("???"))).toBe(true);
    expect(analisiSessioSchema.safeParse(a).success).toBe(true);
  });

  it("avisa i treu un `seg` desconegut", () => {
    const r = normalitzaContingut("SESSIO", { resum: "x", intervencionsClau: [{ resum: "y", seg: "S99" }] }, { segments: new Map() });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect((r.data as AnalisiSessio).intervencionsClau[0].seg).toBeUndefined();
      expect(r.avisos.some((x) => x.includes("S99"))).toBe(true);
    }
  });

  it("error si l'estructura principal no es pot salvar", () => {
    expect(normalitzaContingut("SESSIO", { punts: [] }).ok).toBe(false);
    expect(normalitzaContingut("SESSIO", "no és json").ok).toBe(false);
    expect(normalitzaContingut("SEGUIMENT", { verificacions: [] }).ok).toBe(false);
    const s = normalitzaContingut("SEGUIMENT", { verificacionsCompromisos: [{ compromisId: "c1", estat: "complerta", nota: "Ja s'ha aprovat" }] });
    expect(s.ok && s.data.verificacions[0].estat).toBe("COMPLERT");
  });

  it("MULTI: sessioIds mínim 2 i aliances amb força 0-1 → 0-100", () => {
    const r = normalitzaContingut("MULTI", { sessioIds: ["a", "b"], resum: "r", aliances: [{ grupCodis: ["1", "2"], tipus: "estable", forca: 0.7 }] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.aliances[0]).toMatchObject({ tipus: "ESTABLE", forca: 70 });
    expect(normalitzaContingut("MULTI", { sessioIds: ["a"], resum: "r" }).ok).toBe(false);
  });
});

describe("referències", () => {
  it("refsDesconegudes detecta grups, persones, punts, intervencions i compromisos inventats", () => {
    const avisos = refsDesconegudes(
      {
        punts: [{ puntId: "P9", vots: { "10": "FAVOR", "77": "CONTRA" }, posicions: [{ personaId: "999", seg: "S1" }] }],
        aliances: [{ grupCodis: ["10", "88"] }],
        verificacions: [{ compromisId: "zz" }],
      },
      { grups: new Set(["10"]), persones: new Set(["123"]), punts: new Set(["P1"]), segments: new Set(["S1"]), compromisos: new Set(["c1"]) }
    );
    expect(avisos).toEqual(expect.arrayContaining(["Punt desconegut: P9", "Grup desconegut: 77", "Persona desconegut: 999", "Grup desconegut: 88", "Compromís desconegut: zz"]));
    expect(avisos.some((a) => a.includes("S1"))).toBe(false);
  });

  it("enllacMoment: visor del Ple o de la comissió amb ?t i ?v", () => {
    expect(enllacMoment("/parlament/x", { id: "s1", organCodi: "46" }, { t: 125.7, font: "v99" })).toBe("/parlament/x/plens/s1?t=125&v=v99");
    expect(enllacMoment("/parlament/x", { id: "s2", organCodi: "420" }, null)).toBe("/parlament/x/comissions/420/s2");
  });

  it("decidirVerificacio: omet repeticions i respecta les decisions manuals posteriors", () => {
    const creada = new Date("2026-01-01T00:00:00Z");
    expect(decidirVerificacio({ estat: "EN_CURS", seguiment: [{ estat: "EN_CURS", sessioId: "s", t: 3, origen: "IA" }] }, { estat: "EN_CURS", sessioId: "s", t: 3 }, creada).accio).toBe("OMET");
    expect(decidirVerificacio({ estat: "COMPLERT", seguiment: [{ estat: "COMPLERT", origen: "MANUAL", data: "2026-02-01T00:00:00Z" }] }, { estat: "INCOMPLERT" }, creada)).toEqual({ accio: "NOMES_HISTORIAL", conflicteManual: true });
    expect(decidirVerificacio({ estat: "PENDENT_VERIFICACIO", seguiment: null }, { estat: "COMPLERT" }, creada).accio).toBe("APLICA");
  });
});

// ─── Dossier: prioritat de fonts ──────────────────────────────────────────────

function seg(p: Partial<VisorSegment> & { id: string; orador: string; iniciSeg: number }): VisorSegment {
  return { fontId: "v1", fiSeg: p.iniciSeg + 60, inici: null, tipus: null, punt: null, text: "text", torns: [], ...p };
}

function visor(segments: VisorSegment[]): PleVisorDTO {
  return {
    versio: 1,
    sessio: { id: "s1", organCodi: "46", organNom: "Ple del Parlament", numSessio: "12", data: "2026-10-01T07:00:00.000Z", dia: "2026-10-01", hora: "09:00", estat: "CELEBRADA", caracter: null, lloc: null },
    fonts: [{ id: "v1", videoId: "1", agrupacio: "17488", titol: "Ple", tipus: "hls", url: null, urlAudio: null, urlCanal: "", horaInici: null, offsetIniciSeg: 0, duradaSeg: 3600, dia: "2026-10-01", signes: false }],
    punts: [{ index: 0, ordre: 1, titol: "Moció", numTrams: ["302-00001/15"], tramit: null, proponents: null, resultat: "APROVAT", vots: { favor: 70, contra: 60, abstencio: 5 }, fontId: "v1", iniciSeg: 0, fiSeg: null, hora: null, origenTemps: "CANAL" }],
    segments,
    oradors: [
      { clau: "anna", nom: "Anna Puig", diputatId: "d1", diputatCodi: "123", foto: null, grup: { codi: "10", sigles: "AC", nom: "Aliança", color: null, propi: true }, carrec: null, rol: "DIPUTAT", propi: true },
      { clau: "consellera", nom: "Consellera X", diputatId: null, diputatCodi: null, foto: null, grup: null, carrec: "Departament de Salut", rol: "GOVERN", propi: false },
      { clau: "ia:t1:SPEAKER_03", nom: "Parlant 3", diputatId: null, diputatCodi: null, foto: null, grup: null, carrec: null, rol: "ALTRE", propi: false },
    ],
    torns: [],
    documents: [],
    cobertura: { video: true, segments: segments.length, segmentsAmbDiputat: 0, punts: 1, puntsAmbTemps: 1, torns: 0, segmentsAmbText: 0, fontText: null },
  };
}

const EXTRES = {
  grups: [{ codi: "10", nom: "Aliança", sigles: "AC", propi: true, govern: false }, { codi: "11", nom: "Altres", sigles: "ALT", propi: false, govern: true }],
  acords: [{ ordre: 1, titol: "Moció", numTram: "302-00001/15", text: "Aprovada", resultat: "APROVAT", votsGrups: { favor: ["AC"], contra: ["ALT"] } }],
  iniciatives: [],
  compromisosPrevis: [],
};

describe("dossier", () => {
  it("prioritza la transcripció pròpia (Qwen > WhisperX) i aparca l'oficial", () => {
    expect(triaFontDossier([{ font: "CANAL", text: "a" }, { font: "WHISPERX", text: "b" }])).toBe("WHISPERX");
    expect(triaFontDossier([{ font: "WHISPERX_QWEN", text: "a" }, { font: "WHISPERX", text: "b" }])).toBe("WHISPERX_QWEN");
    expect(triaFontDossier([{ font: "CANAL", text: "a" }])).toBe("OFICIAL");
    expect(triaFontDossier([{ font: "CANAL", text: null }])).toBe("CAP");

    const d = construeixDossier(
      visor([
        seg({ id: "e1", orador: "anna", iniciSeg: 0, font: "CANAL", text: "oficial" }),
        seg({ id: "w1", orador: "anna", iniciSeg: 10, font: "WHISPERX_QWEN", text: "pròpia 1", punt: 0 }),
        seg({ id: "w2", orador: "consellera", iniciSeg: 100, fiSeg: 400, font: "WHISPERX_QWEN", text: "Farem 500 habitatges" }),
        seg({ id: "w3", orador: "ia:t1:SPEAKER_03", iniciSeg: 500, font: "WHISPERX_QWEN", text: "?" }),
      ]),
      EXTRES
    );
    expect(d.font).toEqual({ principal: "WHISPERX_QWEN", avis: null });
    expect(d.intervencions.map((x) => x.text)).toEqual(["pròpia 1", "Farem 500 habitatges", "?"]);
    expect(d.intervencions[0]).toMatchObject({ id: "S1", personaId: "123", grupCodi: "10", punt: "P1", t: 10 });
    expect(d.intervencions[1]).toMatchObject({ personaId: "nom:consellera", rol: "GOVERN" });
    expect(d.intervencions[2].personaId).toBeNull();
    expect(d.punts[0].votsGrups).toEqual({ favor: ["AC"], contra: ["ALT"] });
    expect(d.metriques.govern).toBe(300);
    expect(d.metriques.perGrup[0]).toMatchObject({ grupCodi: "10", intervencions: 1 });
    const ctx = contextDossier(d);
    expect(ctx.segments?.get("S2")).toEqual({ t: 100, font: "v1" });
    expect(ctx.fontPerDefecte).toBe("v1");
    expect(refsDossier(d).persones?.has("nom:consellera")).toBe(true);
  });

  it("sense transcripció pròpia fa servir l'oficial i ho marca", () => {
    const d = construeixDossier(visor([seg({ id: "e1", orador: "anna", iniciSeg: 0, font: "CANAL", text: "oficial" })]), EXTRES);
    expect(d.font.principal).toBe("OFICIAL");
    expect(d.font.avis).toMatch(/aparcada/);
    expect(d.intervencions).toHaveLength(1);
  });

  it("parteix el dossier quan no hi cap i completa noms des de personaId", () => {
    const molts = Array.from({ length: 40 }, (_, i) => seg({ id: `w${i}`, orador: "anna", iniciSeg: i * 60, font: "WHISPERX", text: "x".repeat(400) }));
    const d = construeixDossier(visor(molts), EXTRES);
    const parts = partsDossier(d, 9000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.includes("GRUPS PARLAMENTARIS"))).toBe(true);
    expect(parts[0]).toContain("PART 1 DE");
    const e = enriqueixAmbDossier({ compromisos: [{ personaId: "123", text: "t" }], atacs: [{ dePersonaId: "123" }] }, d);
    expect(e.compromisos[0]).toMatchObject({ nom: "Anna Puig" });
    expect(e.atacs[0]).toMatchObject({ deNom: "Anna Puig" });
  });
});

// ─── Disparador automàtic ─────────────────────────────────────────────────────

describe("disparador automàtic (màquina d'estats)", () => {
  const cfg = llegeixConfigAnalisi(null);
  const t = (estat: string, revisioEstat: string | null = null, revisioVersio = 0): TranscripcioEstat => ({ id: `t-${estat}-${revisioVersio}`, estat, revisioEstat, revisioVersio, completatAt: "2026-10-01T10:00:00Z" });
  const base = { ambit: "PLE" as const, config: cfg, feinaActiva: false, darreraSignatura: null };

  it("configuració per defecte: Ple i comissions automàtics", () => {
    expect(cfg.auto).toEqual({ ple: true, comissions: true });
    expect(llegeixConfigAnalisi({ auto: { comissions: false }, maxDia: 5 })).toEqual({ auto: { ple: true, comissions: false }, maxDia: 5 });
    expect(llegeixConfigAnalisi({}, { PARLAMENT_ANALISI_MAX_DIA: "7" }).maxDia).toBe(7);
  });

  it("espera la transcripció de tots els vídeos i la revisió amb Qwen", () => {
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT"), t("TRANSCRIVINT")] }).motiu).toBe("TRANSCRIPCIO_EN_CURS");
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT", "EN_CURS")] })).toMatchObject({ accio: "ESPERA", motiu: "REVISIO_EN_CURS" });
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT", "PENDENT")] }).motiu).toBe("REVISIO_EN_CURS");
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT", "APLICADA", 1)] })).toMatchObject({ accio: "ENCUA", motiu: "LLEST" });
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT", "PROPOSTA")] }).accio).toBe("ENCUA");
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT"), t("ERROR")] }).accio).toBe("ENCUA");
    expect(decideixAuto({ ...base, transcripcions: [] }).motiu).toBe("SENSE_TRANSCRIPCIO");
  });

  it("no repeteix la mateixa versió, ni si ja hi ha feina, ni si està desactivat (excepte a mà)", () => {
    const ts = [t("COMPLETAT", "APLICADA", 2)];
    const sig = signaturaTranscripcions(ts);
    expect(decideixAuto({ ...base, transcripcions: ts, darreraSignatura: sig }).motiu).toBe("JA_ANALITZADA");
    expect(decideixAuto({ ...base, transcripcions: ts, darreraSignatura: sig, forca: true }).accio).toBe("ENCUA");
    // Una revisió nova (versió 3) canvia la signatura: es torna a analitzar
    expect(decideixAuto({ ...base, transcripcions: [t("COMPLETAT", "APLICADA", 3)], darreraSignatura: sig }).accio).toBe("ENCUA");
    expect(decideixAuto({ ...base, transcripcions: ts, feinaActiva: true }).motiu).toBe("JA_EN_CUA");
    const off = { ...cfg, auto: { ple: false, comissions: true } };
    expect(decideixAuto({ ...base, config: off, transcripcions: ts }).motiu).toBe("DESACTIVAT");
    expect(decideixAuto({ ...base, config: off, transcripcions: ts, manual: true }).accio).toBe("ENCUA");
    expect(decideixAuto({ ...base, ambit: "COMISSIONS", config: off, transcripcions: ts }).accio).toBe("ENCUA");
  });
});

describe("fusió i indicadors", () => {
  const parcial = (resum: string, vots: Record<string, "FAVOR" | "CONTRA">): AnalisiSessio =>
    analisiSessioSchema.parse({ versio: 1, resum, punts: [{ puntId: "P1", titol: "Moció", vots }], posicionaments: [{ grupCodi: "10", resum: resum, temes: ["a"] }], compromisos: [{ text: resum }] });

  it("fusionaParcials uneix punts per puntId i posicionaments per grup", () => {
    const f = fusionaParcials([parcial("u", { "10": "FAVOR" }), parcial("dos", { "11": "CONTRA" })]);
    expect(f.punts).toHaveLength(1);
    expect(f.punts[0].vots).toEqual({ "10": "FAVOR", "11": "CONTRA" });
    expect(f.posicionaments).toHaveLength(1);
    expect(f.compromisos).toHaveLength(2);
    expect(f.resum).toContain("u\n\ndos");
  });

  it("calculaMulti: coincidència de vot, temps i compromisos vençuts", () => {
    const a = parcial("x", { "10": "FAVOR", "11": "FAVOR" });
    const b = parcial("y", { "10": "FAVOR", "11": "CONTRA" });
    const c = calculaMulti(
      [
        { sessioId: "s1", analisi: a, metriques: { total: 100, govern: 20, presidencia: 0, perGrup: [{ grupCodi: "10", nom: "AC", segons: 50, intervencions: 2 }], perPersona: [] } },
        { sessioId: "s2", analisi: b, metriques: null },
      ],
      [{ estat: "PENDENT_VERIFICACIO", dataPrevista: "2020-01-01" }, { estat: "COMPLERT", dataPrevista: null }],
      [{ codi: "10", nom: "Aliança", sigles: "AC" }],
      new Date("2026-01-01")
    );
    expect(c.coincidencia).toEqual([{ grupA: "10", grupB: "11", percent: 50, n: 2 }]);
    expect(c.tempsPerGrup[0]).toMatchObject({ grupCodi: "10", segons: 50, sessions: 1 });
    expect(c.compromisos).toEqual({ total: 2, perEstat: { PENDENT_VERIFICACIO: 1, COMPLERT: 1 }, vencuts: 1 });
    expect(c.vots.find((v) => v.grupCodi === "11")).toMatchObject({ favor: 1, contra: 1 });
  });
});

// ─── MCP ──────────────────────────────────────────────────────────────────────

describe("eines MCP (parts pures)", () => {
  it("validaEntradaEnviar: fase, sessioId i contingut", () => {
    expect(() => validaEntradaEnviar({ fase: "PLE", contingut: {} })).toThrow(EntradaMcpError);
    expect(() => validaEntradaEnviar({ fase: "SESSIO", contingut: {} })).toThrow(/sessioId/);
    expect(() => validaEntradaEnviar({ fase: "MULTI", contingut: "{no" })).toThrow(/JSON/);
    expect(() => validaEntradaEnviar({ fase: "MULTI", contingut: [] })).toThrow(/objecte/);
    expect(validaEntradaEnviar({ fase: "SESSIO", sessioId: "s1", contingut: '{"resum":"x"}' })).toEqual({ fase: "SESSIO", sessioId: "s1", contingut: { resum: "x" } });
    expect(validaEntradaEnviar({ fase: "SEGUIMENT", sessioId: "s1", contingut: {} }).sessioId).toBeNull();
  });

  it("accioEnviar: Ple / transversal / seguiment → plens.analitzar; comissió → comissions.analitzar amb òrgan", () => {
    expect(accioEnviar("SESSIO", "46")).toEqual({ accio: "plens.analitzar", organ: "46" });
    expect(accioEnviar("SESSIO", "420")).toEqual({ accio: "comissions.analitzar", organ: "420" });
    expect(accioEnviar("MULTI", null)).toEqual({ accio: "plens.analitzar", organ: null });
    expect(accioEnviar("SEGUIMENT", "420")).toEqual({ accio: "plens.analitzar", organ: null });
  });

  it("la guia inclou els tres esquemes JSON i avisa si no pots enviar", () => {
    const g = guiaParlament(false);
    expect(Object.keys(g.esquemes)).toEqual(["SESSIO", "MULTI", "SEGUIMENT"]);
    expect(JSON.stringify(g.esquemes.SESSIO)).toContain("intervencionsClau");
    expect(g.avis).toMatch(/Analitzar amb IA/);
    expect(guiaParlament(true).avis).toBeUndefined();
  });
});
