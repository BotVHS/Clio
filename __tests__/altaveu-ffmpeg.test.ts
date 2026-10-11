import { describe, expect, it } from "vitest";
import { edicioPerDefecte, type EdicioClip } from "@/lib/altaveu";
// La preparació (yt-dlp, derivats) es prova a altaveu-preparacio-ffmpeg.test.ts
import { construeixRender, escapaCamiFiltre } from "@/lib/altaveu-ffmpeg";

function edicio(mode: "retall" | "encaixat" | "difuminat", trams = [{ id: "a", inici: 1001.2, fi: 1006.4 }, { id: "b", inici: 1008, fi: 1014.5 }]): EdicioClip {
  const e = edicioPerDefecte({ inici: 1001.2, fi: 1014.5, format: "9:16", enquadre: { mode, cx: 0.5, cy: 0.5, zoom: 1.25 } });
  return { ...e, trams };
}

const base = {
  format: "9:16" as const, fontInici: 1000, fontAmplada: 1920, fontAlcada: 1080, fontFps: 25,
  entrada: "/d/font.mp4", assPath: "/d/tmp/x.ass", fontsDir: "/app/public/fonts/altaveu", sortida: "/d/tmp/x.mp4", preset: "veryfast", threads: 2,
};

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
