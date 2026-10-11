import { describe, expect, it } from "vitest";
import { edicioPerDefecte, type EdicioClip } from "@/lib/altaveu";
import {
  argsPlans,
  argsPreparacio,
  argsSprite,
  argsYtdlpSeccions,
  calculaPics,
  construeixRender,
  escapaCamiFiltre,
  fontsDeYtdlp,
  parametresSprite,
  parsePlans,
} from "@/lib/altaveu-ffmpeg";

function edicio(mode: "retall" | "encaixat" | "difuminat", trams = [{ id: "a", inici: 1001.2, fi: 1006.4 }, { id: "b", inici: 1008, fi: 1014.5 }]): EdicioClip {
  const e = edicioPerDefecte({ inici: 1001.2, fi: 1014.5, format: "9:16", enquadre: { mode, cx: 0.5, cy: 0.5, zoom: 1.25 } });
  return { ...e, trams };
}

const base = {
  format: "9:16" as const, fontInici: 1000, fontAmplada: 1920, fontAlcada: 1080, fontFps: 25,
  entrada: "/d/font.mp4", assPath: "/d/tmp/x.ass", fontsDir: "/app/public/fonts/altaveu", sortida: "/d/tmp/x.mp4", preset: "veryfast", threads: 2,
};

describe("Altaveu ffmpeg — yt-dlp", () => {
  it("fontsDeYtdlp: vídeo i àudio separats", () => {
    const f = fontsDeYtdlp({
      duration: 7200, format_id: "137+140",
      requested_formats: [
        { url: "https://v", vcodec: "avc1.640028", acodec: "none", width: 1920, height: 1080, fps: 25, format_id: "137", http_headers: { "User-Agent": "UA" } },
        { url: "https://a", vcodec: "none", acodec: "mp4a.40.2", format_id: "140" },
      ],
    })!;
    expect(f).toMatchObject({ videoUrl: "https://v", audioUrl: "https://a", amplada: 1920, alcada: 1080, fps: 25, durada: 7200, formatId: "137+140", enDirecte: false });
    expect(f.headers["User-Agent"]).toBe("UA");
  });
  it("fontsDeYtdlp: format combinat i directe", () => {
    expect(fontsDeYtdlp({ url: "https://c", width: 1280, height: 720 })).toMatchObject({ videoUrl: "https://c", audioUrl: null });
    expect(fontsDeYtdlp({ url: "https://c", is_live: true })?.enDirecte).toBe(true);
    expect(fontsDeYtdlp({})).toBeNull();
  });
  it("--download-sections amb el tall exacte", () => {
    expect(argsYtdlpSeccions("u", 1234, 1479, "/o.mp4")).toEqual(expect.arrayContaining(["--download-sections", "*1234.000-1479.000", "--force-keyframes-at-cuts"]));
  });
});

describe("Altaveu ffmpeg — preparació i derivats", () => {
  it("una passada amb seek HTTP, recodificació i dues sortides", () => {
    const a = argsPreparacio({
      fonts: { videoUrl: "https://v", audioUrl: "https://a", headers: { "User-Agent": "UA", Referer: "https://www.youtube.com" } },
      inici: 1234, durada: 245, fontPath: "/f.mp4", proxyPath: "/p.mp4", preset: "veryfast", threads: 0,
    });
    expect(a.filter((x) => x === "-ss")).toHaveLength(2);
    expect(a[a.indexOf("-ss") + 1]).toBe("1234.000");
    expect(a).toContain("-user_agent");
    expect(a[a.indexOf("-headers") + 1]).toBe("Referer: https://www.youtube.com\r\n");
    expect(a.filter((x) => x === "-t")).toHaveLength(2);
    expect(a.filter((x) => x === "+faststart")).toHaveLength(2);
    expect(a.slice(-1)[0]).toBe("/p.mp4");
    expect(a).toContain("/f.mp4");
    expect(a).toContain("1:a:0");
    expect(a).not.toContain("copy");
  });
  it("sprite: 1 fotograma cada 2 s en graella de 20 columnes", () => {
    const s = parametresSprite(245);
    expect(s).toMatchObject({ interval: 2, columnes: 20, files: 7, n: 123 });
    expect(argsSprite("/p.mp4", "/s.jpg", s).join(" ")).toContain("fps=1/2,scale=-2:90,tile=20x7");
    expect(parametresSprite(3600).interval).toBe(16);
  });
  it("ona: pics 0-127 per finestra", () => {
    const pcm = new Int16Array(8000);
    pcm[10] = 32767;
    pcm[200] = -16384;
    const p = calculaPics(pcm, 8000, 50);
    expect(p).toHaveLength(50);
    expect(p[0]).toBe(127);
    expect(p[1]).toBe(64);
    expect(p[2]).toBe(0);
  });
  it("plans: parseja scdet i descarta canvis massa propers", () => {
    const out = "frame:12 pts:12 pts_time:0.48\nlavfi.scd.score=40.1\nlavfi.scd.time=0.48\nlavfi.scd.time=0.9\nlavfi.scd.time=5.123\n";
    expect(parsePlans(out)).toEqual([0.48, 5.12]);
    expect(argsPlans("/p.mp4").join(" ")).toContain("scdet=threshold=10:sc_pass=0,metadata=print:file=-");
  });
});

describe("Altaveu ffmpeg — render", () => {
  it("dos trams amb trim/atrim, microfoses i concat; temps relatius a la font", () => {
    const { filtre, durada, args } = construeixRender({ ...base, edicio: edicio("retall") });
    expect(durada).toBeCloseTo(11.7, 5);
    expect(filtre).toContain("[0:v]trim=start=1.200:end=6.400,setpts=PTS-STARTPTS[v0]");
    expect(filtre).toContain("[0:a]atrim=start=1.200:end=6.400,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=5.180:d=0.02[a0]");
    expect(filtre).toContain("[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][ac]");
    expect(filtre).toContain("crop=486:864:717:108,scale=1080:1920:flags=lanczos,setsar=1");
    expect(filtre).toContain("ass=filename='/d/tmp/x.ass':fontsdir='/app/public/fonts/altaveu'");
    expect(filtre).toContain("loudnorm=I=-14:TP=-1.5:LRA=11");
    expect(filtre).toContain("aresample=48000[aout]");
    expect(args).toEqual(expect.arrayContaining(["-movflags", "+faststart", "-progress", "pipe:1", "libx264", "aac", "-threads", "2"]));
    expect(args[args.indexOf("-r") + 1]).toBe("25");
    expect(args.slice(-1)[0]).toBe("/d/tmp/x.mp4");
  });

  it("un sol tram: sense concat ni microfoses", () => {
    const { filtre } = construeixRender({ ...base, edicio: edicio("retall", [{ id: "a", inici: 1001, fi: 1011 }]) });
    expect(filtre).not.toContain("concat");
    expect(filtre).toContain("[0:a]atrim=start=1.000:end=11.000,asetpts=PTS-STARTPTS[a0]");
  });

  it("encaixat amb bandes i difuminat amb fons ampliat", () => {
    const enc = construeixRender({ ...base, edicio: edicio("encaixat") }).filtre;
    expect(enc).toContain("scale=1080:608:flags=lanczos,pad=1080:1920:0:656:color=0x0F172A");
    const dif = construeixRender({ ...base, edicio: edicio("difuminat") }).filtre;
    expect(dif).toContain("split=2[bga][fga]");
    expect(dif).toContain("gblur=sigma=8");
    expect(dif).toContain("[bg][fg]overlay=x=0:y=656");
  });

  it("volum, foses i sense normalització", () => {
    const e = edicio("retall");
    e.audio = { normalitzar: false, volum: -3, fosaEntrada: 0.5, fosaSortida: 1 };
    const { filtre } = construeixRender({ ...base, edicio: e, assPath: null });
    expect(filtre).not.toContain("loudnorm");
    expect(filtre).not.toContain("ass=filename");
    expect(filtre).toContain("volume=-3.0dB");
    expect(filtre).toContain("fade=t=out:st=10.700:d=1.000");
    expect(filtre).toContain("afade=t=in:st=0:d=0.500");
  });

  it("rebutja camins que trencarien el filtre", () => {
    expect(() => escapaCamiFiltre("/a'b.ass")).toThrow();
    expect(escapaCamiFiltre("/a:b.ass")).toBe("'/a:b.ass'");
  });
});
