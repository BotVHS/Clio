import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FILTRE_HDR,
  argsNormalitzaAudio,
  argsNormalitzaVideo,
  argsPlans,
  argsSondeig,
  argsSprite,
  argsYtdlpSeccions,
  calculaPics,
  calculaRms,
  detectaParla,
  entradaHttp,
  entradaLocal,
  filtreEscala,
  fontsDeYtdlp,
  fpsCfr,
  fusionaIntervals,
  intervalAmbMarge,
  intervalAmpliat,
  missatgeErrorYtdlp,
  parametresSprite,
  parsePlans,
  parseProgresFfmpeg,
  parseSondeig,
} from "@/lib/altaveu/preparacio/ffmpeg";
import { audioSintetic, imatgeSintetica, teFfmpeg, videoSintetic } from "@/__fixtures__/altaveu/sintetic";

const OP = { preset: "veryfast", threads: 2 };

describe("yt-dlp", () => {
  it("fontsDeYtdlp: vídeo i àudio separats, amb metadades d'atribució", () => {
    const f = fontsDeYtdlp({
      id: "abcdefghijk", title: "Ple de setembre", channel: "Ajuntament", webpage_url: "https://www.youtube.com/watch?v=abcdefghijk",
      duration: 7200, format_id: "137+140",
      requested_formats: [
        { url: "https://v", vcodec: "avc1.640028", acodec: "none", width: 1920, height: 1080, fps: 25, format_id: "137", http_headers: { "User-Agent": "UA" } },
        { url: "https://a", vcodec: "none", acodec: "mp4a.40.2", format_id: "140" },
      ],
    })!;
    expect(f).toMatchObject({ videoUrl: "https://v", audioUrl: "https://a", amplada: 1920, fps: 25, durada: 7200, formatId: "137+140", enDirecte: false, titol: "Ple de setembre", canal: "Ajuntament", youtubeId: "abcdefghijk" });
  });
  it("fontsDeYtdlp: combinat, directe i buit", () => {
    expect(fontsDeYtdlp({ url: "https://c" })).toMatchObject({ videoUrl: "https://c", audioUrl: null });
    expect(fontsDeYtdlp({ url: "https://c", live_status: "is_upcoming" })?.enDirecte).toBe(true);
    expect(fontsDeYtdlp(null)).toBeNull();
  });
  it("argsYtdlpSeccions amb i sense interval", () => {
    expect(argsYtdlpSeccions("https://www.youtube.com/watch?v=dQw4w9WgXcQ", 10, 20, "/o.mp4")).toEqual(expect.arrayContaining(["--download-sections", "*10.000-20.000", "--force-keyframes-at-cuts"]));
    expect(argsYtdlpSeccions("https://www.youtube.com/watch?v=dQw4w9WgXcQ", null, null, "/o.mp4")).not.toContain("--download-sections");
  });
  it("missatgeErrorYtdlp en llenguatge humà", () => {
    expect(missatgeErrorYtdlp("ERROR: [youtube] x: Private video. Sign in")).toBe("Vídeo privat o eliminat a YouTube");
    expect(missatgeErrorYtdlp("HTTP Error 429: Too Many Requests")).toMatch(/limitat/);
  });
});

describe("entrades", () => {
  it("entradaHttp: capçaleres, reconnexió i seek", () => {
    const a = entradaHttp("https://v", { "User-Agent": "UA", Cookie: "c=1" }, 12.3456);
    expect(a.slice(0, 4)).toEqual(["-user_agent", "UA", "-headers", "Cookie: c=1\r\n"]);
    expect(a).toEqual(expect.arrayContaining(["-reconnect", "1", "-ss", "12.346", "-i", "https://v"]));
    expect(entradaHttp("https://v", {}, null)).not.toContain("-ss");
  });
  it("entradaLocal", () => {
    expect(entradaLocal("/f.mp4", 5)).toEqual(["-ss", "5.000", "-i", "/f.mp4"]);
    expect(entradaLocal("/f.mp4", 0)).toEqual(["-i", "/f.mp4"]);
  });
});

describe("normalització", () => {
  it("fpsCfr arrodoneix a 24/25/30", () => {
    expect([fpsCfr(23.976), fpsCfr(25), fpsCfr(29.97), fpsCfr(59.94), fpsCfr(null), fpsCfr(12)]).toEqual([24, 25, 30, 30, 25, 24]);
  });
  it("filtreEscala limita el costat curt i el llarg", () => {
    expect(filtreEscala(1080, 1920)).toContain("min(1920,iw)");
    expect(filtreEscala(1080, 1920)).toContain("force_divisible_by=2");
  });
  it("vídeo: tres sortides (mezzanine, 540p, 360p) amb GOP i CFR", () => {
    const a = argsNormalitzaVideo({ entradaVideo: ["-i", "/in.mp4"], teAudio: true, durada: 10, fps: 29.97, sortides: { font: "/f.mp4", proxy: "/p.mp4", proxyMobil: "/m.mp4" }, ...OP });
    const fc = a[a.indexOf("-filter_complex") + 1];
    expect(fc).toContain("fps=30");
    expect(fc).toContain("split=3[vf][v5][v3]");
    expect(fc).toContain("[0:a:0]aresample=48000");
    expect(fc).not.toContain("tonemap");
    expect(a.filter((x) => x === "-map").length).toBe(6);
    // GOP d'1 s al mezzanine i 0,5 s als proxys
    expect(a.join(" ")).toContain("-crf 18 -g 30 -keyint_min 30");
    expect(a.join(" ")).toContain("-crf 23 -g 15");
    expect(a.join(" ")).toContain("-crf 25 -g 15");
    // Qualitat dels proxys: sense «fastdecode» (desactivava el desbloqueig) i escalat lanczos
    expect(a.join(" ")).not.toContain("fastdecode");
    expect(a.join(" ")).toContain("flags=lanczos");
    expect(a.slice(-1)[0]).toBe("/m.mp4");
    expect(a.filter((x) => x === "-t").length).toBe(3);
  });
  it("vídeo sense àudio: pista muda anullsrc; YouTube: àudio separat; HDR: tonemap", () => {
    const mut = argsNormalitzaVideo({ entradaVideo: ["-i", "/in.mp4"], teAudio: false, durada: null, fps: 25, sortides: { font: "f", proxy: "p", proxyMobil: "m" }, ...OP });
    expect(mut).toEqual(expect.arrayContaining(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]));
    expect(mut[mut.indexOf("-filter_complex") + 1]).toContain("[1:a:0]");
    expect(mut).not.toContain("-t");
    const yt = argsNormalitzaVideo({ entradaVideo: ["-i", "v"], entradaAudio: ["-i", "a"], teAudio: true, durada: 5, fps: 25, hdr: true, sortides: { font: "f", proxy: "p", proxyMobil: "m" }, ...OP });
    const fc = yt[yt.indexOf("-filter_complex") + 1];
    expect(fc).toContain("[1:a:0]");
    expect(fc).toContain(FILTRE_HDR);
  });
  it("àudio: AAC 48 kHz estèreo", () => {
    const a = argsNormalitzaAudio({ entrada: ["-i", "/g.webm"], durada: null, sortida: "/f.m4a", threads: 0 });
    expect(a.join(" ")).toContain("-c:a aac -b:a 192k -ar 48000 -ac 2");
    expect(a).toContain("aresample=48000,aformat=channel_layouts=stereo");
  });
});

describe("sondeig", () => {
  it("parseSondeig: vídeo girat (mòbil), HDR i àudio", () => {
    const i = parseSondeig({
      streams: [
        { codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, avg_frame_rate: "30000/1001", color_transfer: "arib-std-b67", side_data_list: [{ rotation: -90 }] },
        { codec_type: "audio", codec_name: "aac", channels: 1 },
      ],
      format: { duration: "12.5", format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
    });
    expect(i).toMatchObject({ teVideo: true, teAudio: true, amplada: 1080, alcada: 1920, fps: 29.97, durada: 12.5, rotacio: 270, hdr: true, canals: 1, imatgeFixa: false });
  });
  it("parseSondeig: àudio amb portada (mjpeg) no compta com a vídeo; imatge fixa", () => {
    const mp3 = parseSondeig({ streams: [{ codec_type: "audio", codec_name: "mp3" }, { codec_type: "video", codec_name: "mjpeg", width: 500, height: 500, nb_frames: "1" }], format: { duration: "60", format_name: "mp3" } });
    expect(mp3.teVideo).toBe(false);
    expect(mp3.teAudio).toBe(true);
    const png = parseSondeig({ streams: [{ codec_type: "video", codec_name: "png", width: 10, height: 10 }], format: { format_name: "png_pipe" } });
    expect(png).toMatchObject({ teVideo: false, imatgeFixa: true });
  });
  it("argsSondeig demana rotació i transferència", () => {
    expect(argsSondeig("/x").join(" ")).toMatch(/color_transfer.*rotate.*rotation/);
  });
});

describe("derivats", () => {
  it("parametresSprite: 1 s per a clips curts, ≤ 400 fotogrames", () => {
    expect(parametresSprite(30)).toMatchObject({ interval: 1, n: 30, columnes: 20, files: 2 });
    const llarg = parametresSprite(3 * 3600);
    expect(llarg.n).toBeLessThanOrEqual(400);
    expect(argsSprite("/p.mp4", "/s.jpg", parametresSprite(30))).toContain("fps=1/1,scale=-2:90,tile=20x2");
  });
  it("calculaPics i calculaRms", () => {
    const pcm = new Int16Array(320).fill(16384);
    expect(calculaPics(pcm)).toEqual([64, 64]);
    expect(calculaRms(pcm)[0]).toBeCloseTo(0.5, 3);
  });
  it("parsePlans: temps separats ≥ 1 s", () => {
    expect(parsePlans("lavfi.scd.time=1.2\nlavfi.scd.time=1.5\nlavfi.scd.time=4.04\n")).toEqual([1.2, 4.04]);
    expect(argsPlans("/p.mp4").join(" ")).toContain("scdet=threshold=10");
  });
  it("parseProgresFfmpeg", () => {
    expect(parseProgresFfmpeg("out_time_us=2500000")).toBe(2.5);
    expect(parseProgresFfmpeg("out_time=00:01:02.500000")).toBe(62.5);
    expect(parseProgresFfmpeg("speed=1x")).toBeNull();
  });
});

describe("VAD (intervals de parla per al ducking)", () => {
  const hz = 50;
  /** energia: silenci (-60 dB) amb trams de veu (-20 dB) */
  function energia(trams: Array<[number, number]>, durada: number): number[] {
    return Array.from({ length: durada * hz }, (_, i) => (trams.some(([a, b]) => i / hz >= a && i / hz < b) ? 0.1 : 0.001 * (1 + (i % 3) * 0.1)));
  }
  it("detecta els trams de veu", () => {
    expect(detectaParla(energia([[1, 3], [5, 6]], 8), hz)).toEqual([[1, 3], [5, 6]]);
  });
  it("tapa forats curts (< 300 ms) i descarta trams curts (< 250 ms)", () => {
    expect(detectaParla(energia([[1, 2], [2.2, 3], [5, 5.1]], 8), hz)).toEqual([[1, 3]]);
  });
  it("silenci total: cap interval; to constant: tot", () => {
    expect(detectaParla(new Array(200).fill(0), hz)).toEqual([]);
    expect(detectaParla(new Array(200).fill(0.2), hz)).toEqual([[0, 4]]);
  });
  it("fusionaIntervals", () => {
    expect(fusionaIntervals([[5, 6], [1, 2], [2.1, 3], [3, 1]])).toEqual([[1, 3], [5, 6]]);
  });
});

describe("intervals de l'origen", () => {
  it("intervalAmbMarge dins de [0, durada]", () => {
    expect(intervalAmbMarge(30, 100, 7200, 60)).toEqual({ inici: 0, fi: 160 });
    expect(intervalAmbMarge(7100, 7190, 7200, 60)).toEqual({ inici: 7040, fi: 7200 });
  });
  it("intervalAmpliat: unió limitada a la durada", () => {
    expect(intervalAmpliat({ inici: 100, fi: 200 }, { inici: 150, fi: 400 }, 300)).toEqual({ inici: 100, fi: 300 });
    expect(intervalAmpliat(null, { inici: 10, fi: 20 }, null)).toEqual({ inici: 10, fi: 20 });
  });
});

// ─── Integració: processarRecurs amb fitxers sintètics (si hi ha ffmpeg) ──────

const estat = vi.hoisted(() => ({ recursos: new Map<string, Record<string, unknown>>() }));
vi.mock("@/lib/prisma", () => {
  const aplica = (r: Record<string, unknown>, data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object" && "increment" in (v as object)) r[k] = Number(r[k] ?? 0) + (v as { increment: number }).increment;
      else r[k] = v;
    }
  };
  return {
    prisma: {
      videoRecurs: {
        findUnique: async ({ where }: { where: { id: string } }) => (estat.recursos.has(where.id) ? { ...estat.recursos.get(where.id) } : null),
        updateMany: async ({ where, data }: { where: { id: string; estat: { in: string[] } }; data: Record<string, unknown> }) => {
          const r = estat.recursos.get(where.id);
          if (!r || !where.estat.in.includes(String(r.estat))) return { count: 0 };
          aplica(r, data);
          return { count: 1 };
        },
      },
      videoProjecte: { findMany: async () => [] },
    },
  };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/altaveu/cua", () => ({ encuarPreparacio: vi.fn(), encuarRender: vi.fn(), abortar: vi.fn(), posicionsCua: async () => new Map() }));

describe.skipIf(!teFfmpeg())("processarRecurs (integració amb ffmpeg)", () => {
  let arrel: string;
  let fonts: string;
  beforeAll(() => {
    arrel = mkdtempSync(join(tmpdir(), "altaveu-prep-"));
    fonts = mkdtempSync(join(tmpdir(), "altaveu-fonts-"));
    process.env.DRIVE_ROOT_PATH = arrel;
    process.env.ALTAVEU_NICE = "0";
    process.env.ALTAVEU_PRESET = "ultrafast";
  });
  afterAll(() => {
    rmSync(arrel, { recursive: true, force: true });
    rmSync(fonts, { recursive: true, force: true });
  });

  function pujada(id: string, origen: string, tipus: string, nomOriginal: string): void {
    mkdirSync(join(arrel, "altaveu", "recursos", id), { recursive: true });
    copyFileSync(origen, join(arrel, "altaveu", "recursos", id, nomOriginal));
    estat.recursos.set(id, {
      id, tipus, nom: id, estat: "PENDENT", origenTipus: "PUJADA", origenRef: null, origenInici: null, origenFi: null,
      origenMeta: { original: nomOriginal }, fontPath: null, fitxerRevisio: 0, intents: 0,
    });
  }

  it("vídeo pujat (vertical 25 fps → CFR 25): mezzanine, proxys, sprite, pòster, ona i parla", async () => {
    const v = videoSintetic(fonts, { nom: "v.mp4", durada: 3, w: 720, h: 1280, fps: 25 })!;
    pujada("rvideo", v, "VIDEO", "original.mp4");
    const { processarRecurs } = await import("@/lib/altaveu/preparacio");
    await processarRecurs("rvideo");
    const r = estat.recursos.get("rvideo")!;
    expect(r.error ?? null).toBeNull();
    expect(r).toMatchObject({ estat: "LLEST", tipus: "VIDEO", amplada: 720, alcada: 1280, fps: 25, teVideo: true, teAudio: true, fitxerOffset: 0 });
    expect(Number(r.durada)).toBeGreaterThan(2.8);
    for (const camp of ["fontPath", "proxyPath", "proxyMobilPath", "spritePath", "onaPath", "posterPath"]) {
      expect(existsSync(join(arrel, String(r[camp])))).toBe(true);
    }
    expect(r.spriteMeta).toMatchObject({ interval: 1, n: 3 });
    const ona = JSON.parse(readFileSync(join(arrel, String(r.onaPath)), "utf8"));
    expect(ona.hz).toBe(50);
    expect(Array.isArray(r.parla)).toBe(true);
    expect(Number(r.mida)).toBeGreaterThan(0);
  }, 120_000);

  it("àudio pujat: font.m4a + ona", async () => {
    const a = audioSintetic(fonts, { nom: "a.m4a", durada: 2 })!;
    pujada("raudio", a, "AUDIO", "original.m4a");
    const { processarRecurs } = await import("@/lib/altaveu/preparacio");
    await processarRecurs("raudio");
    const r = estat.recursos.get("raudio")!;
    expect(r).toMatchObject({ estat: "LLEST", tipus: "AUDIO", teVideo: false });
    expect(String(r.fontPath)).toMatch(/font\.m4a$/);
    expect(r.proxyPath).toBeNull();
  }, 60_000);

  it("imatge pujada: sharp → imatge.jpg + proxy.webp + pòster", async () => {
    const i = imatgeSintetica(fonts, { nom: "i.png", w: 5000, h: 1000 })!;
    pujada("rimatge", i, "IMATGE", "original.png");
    const { processarRecurs } = await import("@/lib/altaveu/preparacio");
    await processarRecurs("rimatge");
    const r = estat.recursos.get("rimatge")!;
    expect(r).toMatchObject({ estat: "LLEST", tipus: "IMATGE", amplada: 4096, alcada: 819 });
    expect(String(r.fontPath)).toMatch(/imatge\.(png|jpg)$/);
    expect(String(r.proxyPath)).toMatch(/proxy\.webp$/);
  }, 60_000);

  it("fitxer il·legible → ERROR amb missatge", async () => {
    mkdirSync(join(fonts, "x"), { recursive: true });
    const dolent = join(fonts, "x", "dolent.mp4");
    writeFileSync(dolent, "no és un vídeo");
    pujada("rdolent", dolent, "VIDEO", "original.mp4");
    const { processarRecurs } = await import("@/lib/altaveu/preparacio");
    await processarRecurs("rdolent");
    expect(estat.recursos.get("rdolent")).toMatchObject({ estat: "ERROR" });
    expect(String(estat.recursos.get("rdolent")!.error)).toMatch(/llegible/);
  }, 30_000);
});
