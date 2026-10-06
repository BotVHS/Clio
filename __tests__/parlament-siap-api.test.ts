/**
 * API JSON «SIAP» (/api/siap/v1), cercador d'adscripcions i cercador del Canal
 * Parlament — analitzadors i fusió de l'historial, amb mostres reals
 * (__tests__/fixtures/parlament-siap-api/, descarregades el 6/10/2026).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  aprenCodis,
  catalegs,
  clauCerca,
  clauComposicio,
  clauNom,
  codiMesaComissio,
  composicioDesDeApi,
  cronologia,
  diaIso,
  emparellaAdscripcio,
  esCarrecPersonal,
  indexResolucio,
  legislaturesPerPersona,
  membresOrganDesDeHistorial,
  parseAdscripcions,
  parseCarrecs,
  parseCercaCanal,
  parseComposicions,
  parseEntitats,
  parseParlamentaris,
  parseRespostaApi,
  parseTipusExpedients,
  rangPuntVideo,
  reproductorWatchity,
  urlWatchity,
  type PertinencaExistent,
} from "@/lib/parlament-siap-api-core";
import { nomTipologia, titolSensePrefix, etiquetaCodiSiap, TEXT_PREDEFINIT_SIAP } from "@/lib/parlament-iniciatives-core";
import { tipologia } from "@/components/parlament/ui/viz/tokens";
import { parseComposicioJson } from "@/lib/parlament-composicio";

const F = join(__dirname, "fixtures", "parlament-siap-api");
const llegeix = (n: string) => readFileSync(join(F, n), "utf8");

const parlamentaris = parseParlamentaris(llegeix("parlamentaris.json"));
const entitats = parseEntitats(llegeix("entitats.json"));
const carrecs = parseCarrecs(llegeix("carrecs.json"));
const composicions = parseComposicions(llegeix("composicions-xv.json"));
const cat = catalegs(parlamentaris, entitats, carrecs);

describe("API /api/siap/v1: analitzadors", () => {
  it("resposta genèrica (meta, llista amb nom irregular)", () => {
    const r = parseRespostaApi(llegeix("entitats.json"));
    expect(r.meta.totalCount).toBe(1247);
    expect(r.files.length).toBe(1247);
    expect(() => parseRespostaApi({ errors: [{ code: "ERROR_RECURS", detail: "no existeix" }] })).toThrow(/ERROR_RECURS/);
  });

  it("parlamentaris: 1.670 persones de totes les legislatures", () => {
    expect(parlamentaris.length).toBe(1670);
    const rull = parlamentaris.find((p) => p.codi === "683")!;
    expect(rull.nomComplet).toMatch(/Rull/);
    expect(rull.clauNom).toBe(clauNom(rull.nomComplet));
    expect(rull.raw.codi_parlamentari).toBe("683");
    // Cognoms amb espais sobrers
    expect(parlamentaris.find((p) => p.codi === "2669")!.nomComplet).toBe("Marta Poll");
  });

  it("entitats: tipus i codis = p_codi de /web", () => {
    expect(entitats.length).toBe(1247);
    expect(entitats.find((e) => e.codi === "474")!.tipus).toBe("COM");
    expect(entitats.find((e) => e.codi === "46")!.tipus).toBe("PLE");
    expect(entitats.find((e) => e.codi === "1302")!.descripcio).toBe("Grup Parlamentari de Junts");
  });

  it("càrrecs i tipus d'expedient", () => {
    expect(carrecs.length).toBe(137);
    expect(carrecs.find((c) => c.codi === "53")!.descripcio).toBe("Membre");
    const t = parseTipusExpedients(llegeix("tipus_expedients.json"));
    expect(t.length).toBe(39);
    expect(t.find((x) => x.tipologia === "314")!.textPredefinit).toBe("Pregunta al Govern a respondre per escrit sobre");
    expect(t.find((x) => x.tipologia === "244")!.textPredefinit).toBeNull();
  });

  it("composicions: dates, baixes absents i clau estable", () => {
    expect(composicions.length).toBe(2574);
    const c = composicions[0];
    expect(c.dataAlta).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(composicions.some((x) => x.dataBaixa === null)).toBe(true);
    expect(clauComposicio(c)).toBe(`a:${c.personaCodi}:${c.entitatCodi}:${c.carrecCodi}:${c.dataAlta}`);
    expect(new Set(composicions.map(clauComposicio)).size).toBeGreaterThan(2500);
  });

  it("dates en tots els formats", () => {
    expect(diaIso("2024-07-30T00:00:00Z")).toBe("2024-07-30");
    expect(diaIso("01/10/2026")).toBe("2026-10-01");
    expect(diaIso("23/07/25 08:59")).toBe("2025-07-23");
    expect(diaIso("-")).toBeNull();
  });

  it("personal vs càrrecs de representació", () => {
    expect(esCarrecPersonal("71", "Lletrat")).toBe(true);
    expect(esCarrecPersonal("667")).toBe(true);
    expect(esCarrecPersonal("53", "Membre")).toBe(false);
    expect(esCarrecPersonal(null, "Cap de l'oposició")).toBe(false);
    expect(esCarrecPersonal(null, "Funcionària")).toBe(true);
  });
});

describe("composició de la XV des de l'API", () => {
  const comp = composicioDesDeApi(composicions, cat, 15);
  const actius = comp.diputats.filter((d) => !d.dataBaixa);

  it("135 diputats vigents repartits per grups (PSC 42, Junts 35, ERC 20, PP 15, VOX 11, Comuns 6, CUP 4, Mixt 2)", () => {
    expect(actius.length).toBe(135);
    const perGrup = new Map(comp.grups.map((g) => [g.sigles, g.nDiputats]));
    expect(perGrup.get("PSC-Units")).toBe(42);
    expect(perGrup.get("Junts")).toBe(35);
    expect(perGrup.get("ERC")).toBe(20);
    expect(perGrup.get("PPC")).toBe(15);
    expect(perGrup.get("VOX")).toBe(11);
    expect(comp.grups.reduce((s, g) => s + g.nDiputats, 0)).toBe(135);
  });

  it("diputats donats de baixa (substitucions) amb data i grup", () => {
    const baixes = comp.diputats.filter((d) => d.dataBaixa);
    expect(baixes.length).toBeGreaterThan(0);
    for (const d of baixes) expect(d.dataBaixa! >= (d.dataAlta ?? "")).toBe(true);
  });

  it("circumscripció, càrrecs amb dates i portaveus", () => {
    const d = actius.find((x) => x.circumscripcio && x.carrecs.length > 2)!;
    expect(["Barcelona", "Girona", "Lleida", "Tarragona"]).toContain(d.circumscripcio);
    expect(d.carrecs[0]).toMatchObject({ organ: expect.any(String), carrec: expect.any(String) });
    expect(comp.grups.every((g) => g.carrecs.some((c) => /portaveu/i.test(c.carrec)))).toBe(true);
    // Cap lletrat ni gestor entre els diputats
    expect(comp.diputats.some((x) => x.codi === "1254")).toBe(false);
  });

  it("es pot importar amb el format JSON v1 (parseComposicioJson)", () => {
    const parsed = parseComposicioJson({ versio: 1, legislatura: 15, grups: comp.grups, diputats: comp.diputats.map((d) => ({ ...d, xarxes: {} })) });
    expect(parsed.errors).toEqual([]);
    expect(parsed.diputats.filter((d) => d.actiu).length).toBe(135);
    expect(parsed.grups.length).toBe(comp.grups.length);
  });

  it("legislatures per persona", () => {
    const l = legislaturesPerPersona(composicions, cat);
    expect(l.get(actius[0].codi)!.diputat).toEqual([15]);
  });
});

describe("cercador d'adscripcions (pàg. 50)", () => {
  const files = parseAdscripcions(llegeix("adscripcions-p50-xv.html"));

  it("100 files amb motius, codis i personal", () => {
    expect(files.length).toBe(100);
    const f0 = files[0];
    expect(f0).toMatchObject({ personaNom: "Marc Vaccaro Rodríguez", carrec: "Funcionari", entitatNom: "Gabinet de Presidència", dataAlta: "2026-10-01", motiuAlta: "Reingrés", dataBaixa: null, motiuBaixa: null, personaCodi: null });
    expect(f0.raw.MOTIU_ALTA).toBe("Reingrés");
    const dip = files.find((f) => f.personaCodi === "2699")!;
    expect(dip.personaNom).toBe("Mònica Gallardo Montornès");
    expect(dip.tractament).toBe("I. Sra.");
    expect(files.some((f) => f.motiuBaixa === "Dissolució de l'òrgan")).toBe(true);
    expect(files.some((f) => f.entitatCodi === "1320")).toBe(true);
  });

  it("emparella amb l'historial de l'API (motius) o crea una fila nova (personal)", () => {
    const idx = indexResolucio(entitats, carrecs);
    const capelleras = files.find((f) => f.personaCodi === "2451" && f.entitatCodi === "1088")!;
    const existent: PertinencaExistent = {
      clau: "a:2451:1088:71:2026-06-03", personaCodi: "2451", entitatCodi: "1088", carrecCodi: "71", dataAlta: capelleras.dataAlta,
      dataBaixa: null, motiuAlta: null, motiuBaixa: null, deCerca: false,
    };
    const acc = emparellaAdscripcio(capelleras, idx, new Map([["2451", [existent]]]), new Map([[existent.clau, existent]]));
    expect(acc).toMatchObject({ tipus: "ACTUALITZA", clau: existent.clau, motiuAlta: "Adscripció", canvia: true });

    const funcionari = files[0];
    const nova = emparellaAdscripcio(funcionari, idx, new Map(), new Map());
    expect(nova).toMatchObject({ tipus: "NOVA", clau: clauCerca(funcionari), personal: true });
    // Idempotent: una segona passada troba la mateixa fila
    const ja: PertinencaExistent = { clau: clauCerca(funcionari), personaCodi: null, entitatCodi: null, carrecCodi: null, dataAlta: funcionari.dataAlta, dataBaixa: null, motiuAlta: "Reingrés", motiuBaixa: null, deCerca: true };
    expect(emparellaAdscripcio(funcionari, idx, new Map(), new Map([[ja.clau, ja]]))).toMatchObject({ tipus: "ACTUALITZA", canvia: false });
  });

  it("resol entitats pel nom quan l'enllaç no porta codi", () => {
    const idx = indexResolucio(entitats, carrecs);
    expect(idx.entitatPerNom.get(clauNom("Diputació Permanent"))).toBe("147");
    expect(idx.carrecPerNom.get(clauNom("Gestora parlamentària"))).toBe("667");
  });
});

describe("historial: cronologia i òrgans", () => {
  it("cronologia ordenada amb altes, baixes i motius (sense circumscripcions)", () => {
    const c = cronologia([
      { entitatCodi: "1302", entitatNom: "GP Junts", entitatTipus: "GP", carrec: "Portaveu", legislatura: 15, dataAlta: "2024-06-10", dataBaixa: "2025-01-15", motiuAlta: "Designació", motiuBaixa: "Canvi de càrrec" },
      { entitatCodi: "1302", entitatNom: "GP Junts", entitatTipus: "GP", carrec: "Membre", legislatura: 15, dataAlta: "2025-01-15", dataBaixa: null, motiuAlta: "Canvi de càrrec", motiuBaixa: null },
      { entitatCodi: "156", entitatNom: "Circumscripció", entitatTipus: "CIR", carrec: "Diputat", legislatura: 15, dataAlta: "2024-06-10", dataBaixa: null, motiuAlta: null, motiuBaixa: null },
    ]);
    expect(c.map((e) => `${e.tipus}:${e.data}:${e.carrec}`)).toEqual(["BAIXA:2025-01-15:Portaveu", "ALTA:2025-01-15:Membre", "ALTA:2024-06-10:Portaveu"]);
    expect(c[0].motiu).toBe("Canvi de càrrec");
  });

  it("membres d'una comissió amb la seva Mesa (sense personal) i fusió de períodes", () => {
    const leg15 = new Set(composicions.map((c) => c.entitatCodi));
    const ents = entitats.filter((e) => leg15.has(e.codi));
    const cai = ents.find((e) => e.codi === "474")!;
    const mesa = codiMesaComissio(cai.descripcio, ents);
    expect(mesa).not.toBeNull();
    const fila = (c: (typeof composicions)[number]) => ({
      clau: clauComposicio(c), personaCodi: c.personaCodi, personaNom: cat.parlamentaris.get(c.personaCodi)?.nomComplet ?? null, entitatCodi: c.entitatCodi,
      carrec: cat.carrecs.get(c.carrecCodi ?? "")?.descripcio ?? null, dataAlta: c.dataAlta, dataBaixa: c.dataBaixa, motiuAlta: null, motiuBaixa: null,
      personal: esCarrecPersonal(c.carrecCodi),
    });
    const m = membresOrganDesDeHistorial(composicions.filter((c) => c.entitatCodi === "474").map(fila), composicions.filter((c) => c.entitatCodi === mesa).map(fila));
    expect(m.length).toBeGreaterThan(10);
    expect(m.some((x) => /^President/.test(x.carrecText) && !x.fins)).toBe(true);
    expect(m.some((x) => /lletrat|gestor/i.test(x.carrecText))).toBe(false);
    // Una sola entrada per persona i càrrec
    expect(new Set(m.map((x) => `${x.codi}|${x.carrecText}`)).size).toBe(m.length);
  });

  it("aprèn el text dels codis opacs (majoritari, ignora el mateix codi)", () => {
    const d = aprenCodis([
      { codi: "CP", text: "Cloenda política", n: 30 },
      { codi: "TR", text: "En tramitació", n: 12 },
      { codi: "TR", text: "Tramitació", n: 2 },
      { codi: "XX", text: "XX", n: 5 },
    ]);
    expect(d.get("TR")).toEqual({ text: "En tramitació", mostres: 12 });
    expect(d.has("XX")).toBe(false);
    expect(etiquetaCodiSiap("SITUACIO", "TR", { SITUACIO: { TR: "En tramitació" } })).toBe("En tramitació");
    expect(etiquetaCodiSiap("CLOENDA", "11")).toBe("Aprovació");
    expect(etiquetaCodiSiap("CLOENDA", "99")).toBeNull();
  });
});

describe("tipologies (catàleg tipus_expedients)", () => {
  it("etiquetes i prefixos", () => {
    expect(Object.keys(TEXT_PREDEFINIT_SIAP).length).toBe(32);
    expect(nomTipologia("359")).toBe("Sessió informativa");
    expect(nomTipologia("295")).toBe("Control del principi de subsidiarietat");
    expect(nomTipologia("999")).toBe("Tipologia 999");
    expect(titolSensePrefix("Pregunta al Govern a respondre per escrit sobre l'habitatge públic", "314")).toBe("L'habitatge públic");
    expect(titolSensePrefix("Projecte de llei de canvi d'adscripció comarcal", "200")).toBe("De canvi d'adscripció comarcal");
    expect(titolSensePrefix("Títol lliure", "314")).toBe("Títol lliure");
  });
  it("tokens visuals: les claus antigues continuen funcionant i n'hi ha de noves", () => {
    expect(tipologia("PR").key).toBe("PR");
    expect(tipologia("250-00700/15").key).toBe("PR");
    expect(tipologia("252-00001/15").key).toBe("PR");
    expect(tipologia("365").key).toBe("COMPAREIXENCA");
    expect(tipologia("204").key).toBe("ALTRES");
  });
});

describe("Canal Parlament", () => {
  it("cercador per expedient: 4 vídeos (normal i signes) amb data, durada i miniatura", () => {
    const r = parseCercaCanal(llegeix("canal-cerca-expedient-200-00012-15.html"));
    expect(r.total).toBe(4);
    expect(r.videos.map((v) => v.videoId)).toEqual(["16333190", "16333612", "16258949", "16268943"]);
    const v = r.videos[1];
    expect(v).toMatchObject({ agrupacio: "17488", titol: "Ple del Parlament. 23/07/2025", categoria: "Plens", dataIso: "2025-07-23", hora: "08:59", duradaSeg: 9 * 3600 + 6 * 60 + 48, signes: false });
    expect(v.keyframe).toMatch(/^https:\/\/media\.watchity\.com\/.+\.jpeg$/);
    expect(r.videos[0].signes).toBe(true);
    expect(r.videos[0].raw.videoId).toBe("16333190");
  });

  it("catàleg general (sense filtres)", () => {
    const r = parseCercaCanal(llegeix("canal-cerca-ultims-videos.html"));
    expect(r.videos[0]).toMatchObject({ videoId: "17702115", agrupacio: "17487", categoria: "Resum de Plens", dataIso: "2026-10-02" });
  });

  it("reproductor de Watchity (vídeo a la carta i emissió contínua)", () => {
    const vod = reproductorWatchity(llegeix("canal-video-17565437.html"));
    expect(vod).toEqual({ id: "1047c941-0bf9-4652-82cc-5e91369ddf0e", tipus: "MEDIA_ITEM" });
    const em = reproductorWatchity(llegeix("canal-video-17698708.html"));
    expect(em).toEqual({ id: "9eeda3d4-6d5b-4a40-b15b-45a6e1aa0c7a", tipus: "WATCHIT" });
    expect(urlWatchity(em!, 125.6)).toBe("https://player.watchity.com?wctWatchit=9eeda3d4-6d5b-4a40-b15b-45a6e1aa0c7a&t=125&disabledFeatures=captions");
  });

  it("rang del punt de la iniciativa dins del vídeo", () => {
    const punts = [
      { podId: "1", fragmentId: "2", titol: "Punt (200-00012/15)", numTram: "200-00012/15", iniciSeg: 3600, fiSeg: 5400, hora: "10:00" },
      { podId: "2", fragmentId: "2", titol: "Altre", numTram: null, iniciSeg: 5400, fiSeg: null, hora: null },
    ];
    expect(rangPuntVideo(punts, "200-00012/15")).toEqual({ iniciSeg: 3600, fiSeg: 5400 });
    expect(rangPuntVideo(punts, "250-00001/15")).toBeNull();
    expect(rangPuntVideo(null, "200-00012/15")).toBeNull();
  });
});
