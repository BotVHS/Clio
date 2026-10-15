import { describe, it, expect } from "vitest";
import {
  enllacVideoPle,
  esIpPublica,
  esPleYoutube,
  metadadesDeUrlDirecta,
  nomOrigenVideo,
  parseVideosPle,
  urlVideoDirecte,
  videoPleDeUrl,
} from "@/lib/municipi-plens";
import {
  argsYtdlpVideoPle,
  carpetaFisicaMunicipi,
  configVideosPlens,
  diffComparticions,
  esCandidatVideoPle,
  rutaVideoPle,
} from "@/lib/municipi-plens-videos-core";

const MP4 = "https://videoacta.rodadeter.site/vod/Genesys_PLENS/2026/07/21/Ple_21-07-2026/video_202607211900000000_FH.mp4";

describe("enllaços directes", () => {
  it("accepta el mp4 del videoacta", () => {
    const v = videoPleDeUrl(MP4);
    expect(v?.font).toBe("DIRECTE");
    expect(v?.url).toBe(MP4);
    expect(v?.id).toMatch(/^url-[0-9a-f]{16}$/);
    // Estable i sense el fragment #
    expect(videoPleDeUrl(`${MP4}#t=30`)?.id).toBe(v?.id);
  });

  it("YouTube continua sent YouTube", () => {
    expect(videoPleDeUrl("https://youtu.be/dQw4w9WgXcQ")).toEqual({ font: "YOUTUBE", id: "dQw4w9WgXcQ", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  });

  it.each([
    "https://exemple.cat/pagina.html",
    "https://exemple.cat/video",
    "ftp://exemple.cat/ple.mp4",
    "https://user:pass@exemple.cat/ple.mp4",
    "http://localhost/ple.mp4",
    "http://192.168.1.10/ple.mp4",
    "http://10.0.0.5/ple.mp4",
    "http://nas/ple.mp4",
    "https://[::1]/ple.mp4",
    "javascript:alert(1)//x.mp4",
  ])("rebutja %s", (url) => {
    expect(urlVideoDirecte(url)).toBeNull();
  });

  it("accepta webm i HLS", () => {
    expect(urlVideoDirecte("https://cdn.exemple.cat/plens/ple.webm")).toBeTruthy();
    expect(urlVideoDirecte("https://cdn.exemple.cat/plens/index.m3u8?token=1")).toBeTruthy();
  });

  it("parseVideosPle barreja YouTube i directes, sense repetits", () => {
    const r = parseVideosPle(`https://youtu.be/dQw4w9WgXcQ\n${MP4}\nhola, ${MP4} https://youtu.be/aaaaaaaaaaa,https://youtu.be/bbbbbbbbbbb`);
    expect(r.videos.map((v) => v.font)).toEqual(["YOUTUBE", "DIRECTE", "YOUTUBE", "YOUTUBE"]);
    expect(r.invalids).toEqual(["hola"]);
  });

  it("enllaç al minut", () => {
    expect(enllacVideoPle({ youtubeId: "dQw4w9WgXcQ" }, 65.7)).toBe("https://youtu.be/dQw4w9WgXcQ?t=65");
    expect(enllacVideoPle({ font: "DIRECTE", youtubeUrl: MP4, youtubeId: "url-x" }, 90)).toBe(`${MP4}#t=90`);
    expect(enllacVideoPle({ font: "DIRECTE", youtubeUrl: MP4, youtubeId: "url-x" })).toBe(MP4);
    expect(nomOrigenVideo({ font: "DIRECTE", youtubeUrl: MP4 })).toBe("videoacta.rodadeter.site");
    expect(esPleYoutube({ font: null })).toBe(true);
  });

  it("dedueix títol i data de l'enllaç", () => {
    const m = metadadesDeUrlDirecta(MP4);
    expect(m.titol).toBe("Ple 21-07-2026");
    expect(m.data?.toISOString().slice(0, 10)).toBe("2026-07-21");
    expect(m.canal).toBe("videoacta.rodadeter.site");
    expect(metadadesDeUrlDirecta("https://x.cat/media/sessio_2025_03_04.mp4").data?.toISOString().slice(0, 10)).toBe("2025-03-04");
    expect(metadadesDeUrlDirecta("https://x.cat/media/video.mp4").data).toBeNull();
  });

  it("esIpPublica (adreces resoltes per DNS)", () => {
    expect(esIpPublica("8.8.8.8")).toBe(true);
    expect(esIpPublica("2a00:1450:4003::200e")).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::"]) {
      expect(esIpPublica(ip), ip).toBe(false);
    }
  });
});

describe("còpia dels vídeos al Drive", () => {
  it("configuració per defecte i límits", () => {
    const c = configVideosPlens({});
    expect(c).toMatchObject({ actiu: true, concurrencia: 1, dirArrel: "drive/municipis", alcadaMax: 720 });
    expect(configVideosPlens({ PLENS_VIDEOS_DESCARREGA: "0", PLENS_VIDEOS_DIR: "../../etc", PLENS_VIDEOS_CONCURRENCIA: "99" })).toMatchObject({
      actiu: false,
      dirArrel: "etc",
      concurrencia: 4,
    });
  });

  it("ruta: any › mes › data - títol [id].mp4", () => {
    const r = rutaVideoPle({
      id: "p1", youtubeId: "url-abc", titol: "Ple ordinari: juliol", dataPle: new Date("2026-07-21T19:00:00Z"),
      periodeAny: null, periodeMes: null, createdAt: new Date("2026-08-01T00:00:00Z"),
    });
    expect(r.carpetes).toEqual(["2026", "07 - Juliol"]);
    expect(r.fitxer).toBe("2026-07-21 - Ple ordinari - juliol [url-abc].mp4");
    // Sense data de celebració: el període
    expect(rutaVideoPle({ id: "p", youtubeId: "x", titol: null, dataPle: null, periodeAny: 2025, periodeMes: 8, createdAt: new Date() }).carpetes).toEqual(["2025", "08 - Agost"]);
    expect(carpetaFisicaMunicipi("clx1ab2cd../x")).toBe("clx1ab2cd-x");
  });

  it("yt-dlp: l'URL sempre després de --", () => {
    const a = argsYtdlpVideoPle("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "/tmp/.x.%(ext)s", 720);
    expect(a.slice(-2)).toEqual(["--", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"]);
    expect(a.join(" ")).toContain("height<=720");
  });

  it("candidats a descarregar", () => {
    const cfg = { maxIntents: 5 };
    const ara = new Date("2026-10-15T12:00:00Z");
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: null, videoIntents: 0 }, cfg, ara)).toBe(true);
    expect(esCandidatVideoPle({ estat: "PENDENT", videoEstat: null, videoIntents: 0 }, cfg, ara)).toBe(true);
    expect(esCandidatVideoPle({ estat: "CANCELLAT", videoEstat: null, videoIntents: 0 }, cfg, ara)).toBe(false);
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "PENDENT", videoIntents: 0 }, cfg, ara)).toBe(false);
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "COMPLETAT", videoIntents: 0 }, cfg, ara, true)).toBe(false);
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "COMPLETAT", videoIntents: 0 }, cfg, ara, false)).toBe(true);
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "ERROR", videoIntents: 5 }, cfg, ara)).toBe(false);
    // 2 intents → espera 2 h
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "ERROR", videoIntents: 2, updatedAt: new Date(ara.getTime() - 3600_000) }, cfg, ara)).toBe(false);
    expect(esCandidatVideoPle({ estat: "COMPLETAT", videoEstat: "ERROR", videoIntents: 2, updatedAt: new Date(ara.getTime() - 3 * 3600_000) }, cfg, ara)).toBe(true);
  });

  it("accés: comparticions a crear i a treure", () => {
    const actuals = new Map([["u1", "s1"], ["u2", "s2"]]);
    expect(diffComparticions(["u2", "u3"], actuals)).toEqual({ crear: ["u3"], esborrar: ["s1"] });
    expect(diffComparticions([], actuals)).toEqual({ crear: [], esborrar: ["s1", "s2"] });
  });
});
