/**
 * Altaveu v3 · P5 (títols i gràfics) — model, accions, camps (E4), plantilles
 * de projecte (E12), Lottie (E3), fonts (E11), arxiu extern (E5), targetes (E9)
 * i comptadors (E10). Sense ffmpeg (el render és a altaveu-p5-render).
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORMAT_LIST } from "@/lib/altaveu/base";
import { aplicaCampsAClips, creaCampDeClip, nouClipCapa, posaEstilTram, posaPesText, posaValorCamp, treuEstilsTram, convertiARanures, ompleRanura } from "@/lib/altaveu/accions/grafics";
import { tipusCapes, validaPropsCapa } from "@/lib/altaveu/capes";
import { propsFormaDe } from "@/lib/altaveu/capes/forma";
import { propsGraficDe } from "@/lib/altaveu/capes/grafic-dades";
import { COLECCIO_LOTTIE } from "@/lib/altaveu/capes/lottie/coleccio";
import { analitzaLottie, fotogramaLottie, valorProp } from "@/lib/altaveu/capes/lottie/reproductor";
import { estatDibuixa, geometriaForma, longitud } from "@/lib/altaveu/capes/pintura/forma";
import { segonsComptador } from "@/lib/altaveu/capes/pintura/grafic-dades";
import { estatUnitat } from "@/lib/altaveu/capes/pintura/text-ric";
import { esTextRic, estilDeCaracter, tipografiaDe } from "@/lib/altaveu/capes/text-ric";
import { FORMES, GRAFICS_DADES } from "@/lib/altaveu/cataleg/grafics";
import { edicioPerDefecte, normalitzaEdicio, nouClipText, parseEdicio, type Clip, type ClipCapa, type ClipRetol, type ClipText, type Edicio, type PistaGrafics } from "@/lib/altaveu/edicio";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { aplicaCamps } from "@/lib/altaveu/expansors/camps";
import { lottiesDeEdicio } from "@/lib/altaveu/grafics/actius-render";
import { familiaCss, fontsActiusDeEdicio, validaFont } from "@/lib/altaveu/grafics/fonts";
import { PLANTILLES_PROJECTE, edicioPlantillaProjecte } from "@/lib/altaveu/grafics/plantilles-projecte";
import { atribucioArxiu, cercaArxiuExtern, triaFitxerPexels, triaFitxerPixabay, urlPermesa } from "@/lib/altaveu/fonts/arxiu-extern";
import { dataLlarga, targetaDeElement } from "@/lib/altaveu/grafics/premsa";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));

const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function ambGrafics(...clips: Array<ClipText | ClipCapa | ClipRetol>): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
  e.pistes.push({ id: "pg", nom: "Gràfics", tipus: "grafics", clips: clips as PistaGrafics["clips"] });
  return normalitzaEdicio(e);
}

describe("capes P5 (registre i zod)", () => {
  it("totes les capes tenen props per defecte vàlides en tots els formats", () => {
    const ids = tipusCapes().map((t) => t.id);
    for (const id of ["forma", "grafic-dades", "lottie", "document", "targeta", "text-ric"]) expect(ids).toContain(id);
    for (const t of tipusCapes()) for (const f of FORMAT_LIST) expect(validaPropsCapa(t.id, t.defecte(f)), `${t.id} ${f}`).toBeNull();
    for (const f of FORMES) expect(validaPropsCapa("forma", propsFormaDe(f))).toBeNull();
    for (const g of GRAFICS_DADES) expect(validaPropsCapa("grafic-dades", propsGraficDe(g)), g).toBeNull();
    expect(validaPropsCapa("forma", { ...propsFormaDe("estrella"), costats: 99 })).not.toBeNull();
    expect(validaPropsCapa("grafic-dades", { ...propsGraficDe("columnes"), tipus: "radar" })).not.toBeNull();
  });

  it("parseEdicio accepta les capes i les extensions de P5 (i rebutja claus desconegudes)", () => {
    const t = nouClipText("Hola", 0, 3, "9:16", { id: "t1", ext: { "p5.tipografia": { pes: 900, trams: [{ inici: 0, fi: 2, pes: 400 }] } } });
    const e = ambGrafics(t, nouClipCapa("grafic-dades", "9:16", 4));
    const p = parseEdicio(e);
    expect((p.pistes[1] as PistaGrafics).clips.length).toBe(2);
    const dolent = clona(e);
    ((dolent.pistes[1] as PistaGrafics).clips[0] as ClipText).ext = { "p5.inventat": 1 };
    expect(() => parseEdicio(dolent)).toThrow();
  });
});

describe("text ric (E1)", () => {
  it("esTextRic: només els textos amb camps rics surten de l'ASS", () => {
    const t = nouClipText("Hola", 0, 3, "9:16");
    expect(esTextRic(t)).toBe(false);
    expect(esTextRic({ ...t, trams: [{ inici: 0, fi: 2, estil: { color: "#FF0000" } }] })).toBe(true);
    expect(esTextRic({ ...t, estilRic: { ombres: [{ color: "#000000", dx: 2, dy: 2, difuminat: 4, opacitat: 0.5 }] } })).toBe(true);
    expect(esTextRic({ ...t, animLletra: { id: "onada", unitat: "lletra", retard: 0.05, durada: 0.3 } })).toBe(true);
    expect(esTextRic({ ...t, estil: { ...t.estil, fontActiu: "f1" } })).toBe(true);
    expect(esTextRic({ ...t, ext: { "p5.tipografia": { espaiat: 4 } } })).toBe(true);
  });

  it("posaEstilTram parteix els trams i els posteriors manen; treuEstilsTram els neteja", () => {
    let e = ambGrafics(nouClipText("Hola món", 0, 3, "9:16", { id: "t" }));
    e = posaEstilTram(e, "t", 0, 4, { color: "#FF0000", mida: 90 });
    e = posaEstilTram(e, "t", 2, 6, { color: "#00FF00" });
    const c = (e.pistes[1] as PistaGrafics).clips[0] as ClipText;
    expect(estilDeCaracter(c, 0).color).toBe("#FF0000");
    expect(estilDeCaracter(c, 2).color).toBe("#00FF00");
    expect(estilDeCaracter(c, 2).mida).toBe(90);
    expect(estilDeCaracter(c, 5).mida).toBe(c.estil.mida);
    e = posaPesText(e, "t", 400, { inici: 0, fi: 4 });
    expect(tipografiaDe((e.pistes[1] as PistaGrafics).clips[0] as ClipText)?.trams).toEqual([{ inici: 0, fi: 4, pes: 400 }]);
    e = treuEstilsTram(e, "t");
    const net = (e.pistes[1] as PistaGrafics).clips[0] as ClipText;
    expect(net.trams).toBeUndefined();
    expect(net.ext).toBeUndefined();
    expect(() => parseEdicio(e)).not.toThrow();
  });

  it("animació per lletra amb retard escalonat (estat de cada unitat)", () => {
    const a = estatUnitat("onada", 0.1, 0, 0.4, 100);
    const b = estatUnitat("onada", 0.1, 0.2, 0.4, 100);
    expect(a.alfa).toBeGreaterThan(b.alfa);
    expect(b.alfa).toBe(0);
    expect(estatUnitat("onada", 2, 0, 0.4, 100)).toMatchObject({ alfa: 1, dy: 0 });
    expect(estatUnitat("maquina", 0.05, 0.1, 0.05, 100).alfa).toBe(0);
    expect(estatUnitat("maquina", 0.1, 0.1, 0.05, 100).alfa).toBe(1);
  });
});

describe("formes (E6)", () => {
  it("geometria tancada/oberta i traç «dibuixa»", () => {
    const est = geometriaForma(propsFormaDe("estrella"), 400, 400, 1, 0);
    expect(est.tancat).toBe(true);
    expect(est.punts.length).toBe(10);
    const lin = geometriaForma(propsFormaDe("linia"), 600, 40, 1, 0);
    expect(lin.tancat).toBe(false);
    expect(longitud(lin)).toBeCloseTo(600, 0);
    const p = { ...propsFormaDe("el·lipse"), dibuixa: { durada: 1, retard: 0.5, farcimentDespres: true } };
    expect(estatDibuixa(p, 0)).toEqual({ traç: 0, farciment: 0 });
    expect(estatDibuixa(p, 1).traç).toBeGreaterThan(0.3);
    expect(estatDibuixa(p, 3)).toEqual({ traç: 1, farciment: 1 });
  });
});

describe("comptadors (E10)", () => {
  it("compte enrere, cronòmetre, intervenció i rellotge", () => {
    expect(segonsComptador({ ...propsGraficDe("compte-enrere"), temps: { inici: 10, limit: 0, format: "mm:ss", colorAvis: "#E5484D" } }, 3)).toBe(7);
    expect(segonsComptador({ ...propsGraficDe("compte-enrere"), temps: { inici: 10, limit: 0, format: "mm:ss", colorAvis: "#E5484D" } }, 30)).toBe(0);
    expect(segonsComptador(propsGraficDe("cronometre"), 2.5)).toBe(2.5);
    expect(segonsComptador({ ...propsGraficDe("intervencio"), temps: { inici: 170, limit: 180, format: "mm:ss", colorAvis: "#E5484D" } }, 20)).toBe(190);
    expect(segonsComptador(propsGraficDe("rellotge"), 61)).toBe(19 * 3600 + 61);
  });
});

describe("Lottie (E3)", () => {
  it("la col·lecció inclosa és vàlida, té llicència i el reproductor la suporta sencera", () => {
    expect(existsSync(resolve(__dirname, "..", "lib", "altaveu", "capes", "lottie", "coleccio", "LICENSE"))).toBe(true);
    expect(COLECCIO_LOTTIE.length).toBeGreaterThanOrEqual(8);
    for (const x of COLECCIO_LOTTIE) {
      const { noSuportat } = analitzaLottie(x.anim);
      expect(noSuportat, x.id).toEqual([]);
      expect(x.llicencia).toBe("CC0-1.0");
    }
    expect(() => analitzaLottie({ hola: 1 })).toThrow();
    expect(analitzaLottie({ fr: 30, ip: 0, op: 10, w: 100, h: 100, layers: [{ ty: 2, ip: 0, op: 10, ks: {} }] }).noSuportat).toContain("imatges");
  });

  it("fotogrames clau amb Bézier i bucle", () => {
    const p = { a: 1 as const, k: [{ t: 0, s: [0], o: { x: [0.33], y: [0] }, i: { x: [0.67], y: [1] } }, { t: 10, s: [100] }] };
    expect(valorProp(p, 0, [0])).toEqual([0]);
    expect(valorProp(p, 10, [0])).toEqual([100]);
    const mig = (valorProp(p, 5, [0]) as number[])[0];
    expect(mig).toBeGreaterThan(40);
    expect(mig).toBeLessThan(60);
    const a = COLECCIO_LOTTIE[0].anim;
    expect(fotogramaLottie(a, 100, 1, true)).toBeLessThan(a.op);
    expect(fotogramaLottie(a, 100, 1, false)).toBeLessThan(a.op);
  });

  it("detecta els actius LOTTIE i les fonts pujades que fa servir una edició", () => {
    const l = nouClipCapa("lottie", "9:16", 0, { props: { origen: "actiu", ref: "act1", w: 300, h: 300, velocitat: 1, bucle: true, color: null } });
    const t = nouClipText("x", 5, 2, "9:16");
    t.estil = { ...t.estil, fontActiu: "fontA" };
    const e = ambGrafics(l, t);
    expect(lottiesDeEdicio(e)).toEqual(["act1"]);
    expect(fontsActiusDeEdicio(e, { fontsActius: ["fontB"] }).sort()).toEqual(["fontA", "fontB"]);
    expect(familiaCss("ab_1")).toBe("AltaveuFont-ab_1");
  });
});

describe("fonts pujades (E11)", () => {
  const brotli = (x: Uint8Array) => new Uint8Array(brotliDecompressSync(x));
  it("valida TTF i llegeix la família i les mètriques (factorAss com FONTS)", () => {
    const m = validaFont(readFileSync(resolve(__dirname, "..", "public", "fonts", "altaveu", "Montserrat-Black.ttf")), brotli);
    expect(m).toMatchObject({ format: "ttf", familia: "Montserrat", pes: 900 });
    expect(m.factorAss).toBeCloseTo(1.562, 2);
    expect(() => validaFont(Buffer.from("no és una font"), brotli)).toThrow(/TTF, OTF ni WOFF2/);
    expect(() => validaFont(Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(40)]), brotli)).toThrow();
  });
  const woff2 = resolve(__dirname, "..", "node_modules", "prisma", "build", "public", "assets", "inter-latin-ext-600-normal.88feb9e4.woff2");
  it.skipIf(!existsSync(woff2))("valida WOFF2 (Brotli) i en llegeix la família", () => {
    expect(validaFont(readFileSync(woff2), brotli)).toMatchObject({ format: "woff2", familia: "Inter", pes: 600 });
  });
});

describe("camps (E4) i plantilles de projecte (E12)", () => {
  it("l'expansor aplica els valors dels camps a la previsualització i al render; «regenera» els escriu", () => {
    const t = nouClipText("Original", 0, 3, "9:16", { id: "t" });
    const g = nouClipCapa("grafic-dades", "9:16", 4, { props: propsGraficDe("comptador") });
    let e = ambGrafics(t, g);
    const r1 = creaCampDeClip(e, "t", "text", "Titular");
    e = r1.e;
    const r2 = creaCampDeClip(e, g.id, "props.a", "Xifra");
    e = r2.e;
    expect(e.camps?.map((c) => c.tipus)).toEqual(["text", "numero"]);
    e = posaValorCamp(e, r1.campId!, "Nou titular");
    e = posaValorCamp(e, r2.campId!, "2500");
    expect(() => parseEdicio(e)).not.toThrow();
    for (const ambit of ["previsualitzacio", "render"] as const) {
      const x = expandeixEdicio(e, { ambit, recursos: new Map() });
      const clips = (x.pistes[1] as PistaGrafics).clips;
      expect((clips.find((c) => c.id === "t") as ClipText).text).toBe("Nou titular");
      expect((clips.find((c) => c.id === g.id) as ClipCapa).props.a).toBe(2500);
    }
    // l'original no canvia fins que es regenera
    expect(((e.pistes[1] as PistaGrafics).clips[0] as ClipText).text).toBe("Original");
    const fet = aplicaCampsAClips(e);
    expect(((fet.pistes[1] as PistaGrafics).clips[0] as ClipText).text).toBe("Nou titular");
    expect(fet.camps?.[0].valorDefecte).toBe("Nou titular");
    expect(fet.ext?.["p5.valors-camps"]).toBeUndefined();
    expect(aplicaCamps(ambGrafics(nouClipText("x", 0, 1, "9:16")))).toBeDefined();
  });

  it("valors no vàlids per a la capa no s'apliquen (zod del registre)", () => {
    const g = nouClipCapa("grafic-dades", "9:16", 0, { props: propsGraficDe("comptador") });
    let e = ambGrafics(g);
    const { e: e2, campId } = creaCampDeClip(e, g.id, "props.tipus", "Tipus");
    e = posaValorCamp(e2, campId!, "radar");
    const x = expandeixEdicio(e, { ambit: "previsualitzacio", recursos: new Map() });
    expect(((x.pistes[1] as PistaGrafics).clips[0] as ClipCapa).props.tipus).toBe("comptador");
  });

  it("les sis plantilles de projecte són vàlides, tenen ranures i camps, en tots els formats", () => {
    expect(PLANTILLES_PROJECTE.map((p) => p.id)).toEqual(["replica", "resum-ple", "compromis", "votacio", "entrevista", "cita"]);
    for (const p of PLANTILLES_PROJECTE)
      for (const f of FORMAT_LIST) {
        const e = edicioPlantillaProjecte(p.id, f);
        expect(() => parseEdicio(e), `${p.id} ${f}`).not.toThrow();
        const ranures = e.pistes.flatMap((x) => x.clips as Clip[]).filter((c) => c.ranura);
        expect(ranures.length, p.id).toBeGreaterThan(0);
        expect(e.camps?.length, p.id).toBeGreaterThan(0);
        for (const c of e.camps ?? []) for (const d of c.destins) expect(e.pistes.some((x) => x.clips.some((y) => y.id === d.clipId)), `${p.id}:${c.nom}`).toBe(true);
      }
  });

  it("ranures: convertir clips i omplir-les", () => {
    const e = edicioPlantillaProjecte("votacio", "9:16");
    const plena = ompleRanura(e, "votacio", { id: "rec1", durada: 6, origenInici: 100 });
    const v = plena.pistes[0].clips[0];
    expect(v).toMatchObject({ recursId: "rec1", entrada: 100 });
    const buida = convertiARanures(plena, [v.id]);
    expect(buida.pistes[0].clips[0]).toMatchObject({ recursId: null, ranura: "votacio" });
  });
});

describe("arxiu extern (E5)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("només descarrega de Pexels/Pixabay per https i tria fitxers ≤ 1080p", () => {
    expect(urlPermesa("https://videos.pexels.com/video-files/1/a.mp4")).toBe(true);
    expect(urlPermesa("https://cdn.pixabay.com/video/x.mp4")).toBe(true);
    expect(urlPermesa("http://videos.pexels.com/a.mp4")).toBe(false);
    expect(urlPermesa("https://exemple.com/a.mp4")).toBe(false);
    expect(urlPermesa("https://pexels.com.exemple.com/a.mp4")).toBe(false);
    const v = {
      id: 1,
      width: 3840,
      height: 2160,
      duration: 10,
      url: "https://www.pexels.com/video/1/",
      image: "https://images.pexels.com/1.jpg",
      user: { name: "Anna", url: "https://www.pexels.com/@anna" },
      video_files: [
        { quality: "uhd", file_type: "video/mp4", width: 3840, height: 2160, link: "https://videos.pexels.com/4k.mp4" },
        { quality: "hd", file_type: "video/mp4", width: 1920, height: 1080, link: "https://videos.pexels.com/hd.mp4" },
        { quality: "sd", file_type: "video/mp4", width: 640, height: 360, link: "https://videos.pexels.com/sd.mp4" },
      ],
    };
    expect(triaFitxerPexels(v)?.url).toBe("https://videos.pexels.com/hd.mp4");
    expect(triaFitxerPixabay({ id: 2, pageURL: "https://pixabay.com/videos/2/", duration: 5, user: "joan", user_id: 3, videos: { large: { url: "https://cdn.pixabay.com/l.mp4", width: 3840, height: 2160 }, medium: { url: "https://cdn.pixabay.com/m.mp4", width: 1920, height: 1080 } } })?.url).toBe("https://cdn.pixabay.com/m.mp4");
    expect(atribucioArxiu({ font: "pexels", tipus: "VIDEO", autor: "Anna" })).toBe("Vídeo de Anna a Pexels");
  });

  it("cerca amb la clau de l'entorn (i sense clau no és disponible)", async () => {
    await expect(cercaArxiuExtern("pexels", "plaça", "VIDEO")).rejects.toThrow();
    vi.stubEnv("PEXELS_API_KEY", "clau-prova");
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("api.pexels.com/videos/search?query=pla%C3%A7a");
      expect((init?.headers as Record<string, string>).Authorization).toBe("clau-prova");
      return new Response(JSON.stringify({ videos: [{ id: 7, width: 1920, height: 1080, duration: 9, url: "https://www.pexels.com/video/7/", image: "https://images.pexels.com/v7.jpg", user: { name: "Pere", url: "https://www.pexels.com/@pere" }, video_files: [] }], next_page: "x" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = await cercaArxiuExtern("pexels", "plaça", "VIDEO");
    expect(r.resultats[0]).toMatchObject({ font: "pexels", idExtern: "7", tipus: "VIDEO", autor: "Pere", urlPagina: "https://www.pexels.com/video/7/" });
    expect(r.seguent).toBe("2");
  });
});

describe("targetes de premsa (E9)", () => {
  it("notícia → titular i publicació → tuit, amb procedència", () => {
    const n = targetaDeElement({ tipus: "noticia", id: "n1", titol: "El ple aprova el pressupost", text: "Amb els vots…", mitja: "El Diari", autor: "", data: "2026-10-12T08:00:00.000Z", url: "https://www.eldiari.cat/noticia/1", plataforma: null, metriques: null });
    expect(n).toMatchObject({ plantilla: "titular", mitja: "El Diari", data: "12 d'octubre de 2026", url: "eldiari.cat/noticia/1", origen: { tipus: "noticia", id: "n1" } });
    expect(validaPropsCapa("targeta", n)).toBeNull();
    const t = targetaDeElement({ tipus: "post", id: "p1", titol: "Avui al ple…", text: "", mitja: "Grup", autor: "@grup", data: "2026-01-02T08:00:00.000Z", url: null, plataforma: "TWITTER", metriques: { respostes: 1, comparticions: 2, likes: 3 } });
    expect(t).toMatchObject({ plantilla: "tuit", autor: "@grup", metriques: { likes: 3 } });
    expect(validaPropsCapa("targeta", t)).toBeNull();
    expect(dataLlarga("2026-04-01T00:00:00Z")).toBe("1 d'abril de 2026");
  });
});
