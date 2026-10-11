/**
 * Altaveu — regressions de seguretat de les ENTRADES (docs/altaveu/revisio-seguretat.md):
 *  S3 signatura multimèdia (HLS/ffconcat disfressats), extensions de pujada;
 *  S4 arguments de yt-dlp; S5 bomba Brotli dels WOFF2; S8 noms de font a l'ASS;
 *  S9 URL del manifest de procedència (revisió pública).
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { brotliCompressSync, constants as zc } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));
vi.mock("@/lib/altaveu/cua", () => ({ encuarPreparacio: vi.fn(), encuarRender: vi.fn(), abortar: vi.fn(), posicionsCua: vi.fn(async () => new Map()) }));

import { comprovaSignaturaMedia, signaturaMedia } from "@/lib/altaveu/fonts/comu";
import { nomOriginal } from "@/lib/altaveu/fonts/pujada";
import { validaPujada } from "@/lib/altaveu/preparacio/pujades";
import { argsYtdlpInfo, argsYtdlpSeccions, urlYoutubeSegura } from "@/lib/altaveu/preparacio/ffmpeg";
import { validaFontActiu } from "@/lib/altaveu/grafics/actius-validacio";
import { fontAssActiu, registraFontActiu } from "@/lib/altaveu/grafics/fonts";
import { resumPublic, urlSegura, descripcioRecurs } from "@/lib/altaveu/render/procedencia";

const b = (...xs: Array<number | string>) => {
  const out: number[] = [];
  for (const x of xs) if (typeof x === "string") out.push(...Array.from(Buffer.from(x, "latin1"))); else out.push(x);
  return new Uint8Array(out);
};

describe("S3 · signatura multimèdia abans d'ffmpeg", () => {
  it("accepta contenidors reals", () => {
    expect(signaturaMedia(b(0, 0, 0, 0x20, "ftypisom"))).toBe("video");
    expect(signaturaMedia(b(0x1a, 0x45, 0xdf, 0xa3, 0, 0))).toBe("video");
    expect(signaturaMedia(b("RIFF", 0, 0, 0, 0, "WAVE"))).toBe("audio");
    expect(signaturaMedia(b("ID3", 4, 0))).toBe("audio");
    expect(signaturaMedia(b("OggS", 0))).toBe("audio");
    expect(signaturaMedia(b(0xff, 0xd8, 0xff, 0xe0))).toBe("imatge");
    expect(signaturaMedia(b(0x89, "PNG", 0x0d, 0x0a))).toBe("imatge");
  });
  it("rebutja llistes HLS, guions ffconcat i text", () => {
    expect(signaturaMedia(b("#EXTM3U\n#EXTINF:2,\n/srv/altre/original.mp4\n"))).toBeNull();
    expect(signaturaMedia(b("ffconcat version 1.0\nfile /etc/passwd\n"))).toBeNull();
    expect(signaturaMedia(b("<html>"))).toBeNull();
    expect(signaturaMedia(b("G\n#EXTM3U"))).toBeNull();
  });
  it("comprovaSignaturaMedia llença amb un fitxer de text", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "altaveu-seg-"));
    const f = path.join(dir, "original.mp4");
    await fs.writeFile(f, "#EXTM3U\n#EXTINF:2,\nhttp://169.254.169.254/x.ts\n");
    await expect(comprovaSignaturaMedia(f)).rejects.toThrow(/no és un vídeo/);
    await fs.writeFile(f, Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42")]));
    await expect(comprovaSignaturaMedia(f)).resolves.toBeUndefined();
    await fs.rm(dir, { recursive: true, force: true });
  });
  it("una extensió no admesa es rebutja encara que el MIME sigui webm", () => {
    expect(() => validaPujada({ nom: "x.m3u8", mime: "video/webm", mida: 10 }, 100)).toThrow(/Format no admès/);
    expect(() => validaPujada({ nom: "gravacio.webm", mime: "audio/webm", mida: 10, rol: "GRAVACIO" }, 100)).not.toThrow();
  });
  it("el fitxer original només pren extensions admeses", () => {
    expect(nomOriginal("x.m3u8", "video/webm")).toBe("original.webm");
    expect(nomOriginal("x.ffc", "application/octet-stream")).toBe("original.bin");
    expect(nomOriginal("clip.MP4", "video/mp4")).toBe("original.mp4");
  });
});

describe("S4 · yt-dlp", () => {
  it("només URL https de YouTube i sempre després de «--»", () => {
    const a = argsYtdlpInfo("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(a.slice(-2)).toEqual(["--", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"]);
    expect(argsYtdlpSeccions("https://youtu.be/dQw4w9WgXcQ", null, null, "/o.mp4").slice(-2)[0]).toBe("--");
    for (const u of ["--exec=touch /tmp/x", "http://www.youtube.com/watch?v=x", "https://evil.example/watch?v=x", "https://youtube.com.evil.example/x", "https://u:p@www.youtube.com/x", "file:///etc/passwd", "https://169.254.169.254/"]) {
      expect(() => urlYoutubeSegura(u)).toThrow();
    }
  });
});

describe("S5 · WOFF2 amb bomba de descompressió", () => {
  it("es rebutja sense esgotar la memòria", () => {
    const enorme = Buffer.alloc(80 * 1024 * 1024);
    const comp = brotliCompressSync(enorme, { params: { [zc.BROTLI_PARAM_QUALITY]: 1 } });
    const cap = Buffer.alloc(48);
    cap.write("wOF2", 0, "latin1");
    cap.writeUInt16BE(1, 12); // 1 taula
    cap.writeUInt32BE(comp.length, 20);
    // Directori: «name» (índex 5), versió 0, longitud original en UIntBase128 (80 MiB)
    const len = enorme.length;
    const base128 = [((len >>> 21) & 0x7f) | 0x80, ((len >>> 14) & 0x7f) | 0x80, ((len >>> 7) & 0x7f) | 0x80, len & 0x7f];
    const woff2 = Buffer.concat([cap, Buffer.from([5, ...base128]), comp]);
    const r = validaFontActiu(woff2);
    expect(r.ok).toBe(false);
    // Falla al descompressor (límit), no després d'haver reservat els 80 MiB
    expect(r.ok ? "" : r.error).not.toMatch(/glifs/);
  }, 30_000);
});

describe("S8 · nom de família d'una font pujada a l'ASS", () => {
  it("un nom amb caràcters de control d'ASS fa servir la font de reserva", () => {
    registraFontActiu({ id: "fmala", fitxer: "/tmp/f.ttf", format: "ttf", familia: "X,0,0{\\pos(0,0)}", subfamilia: "Regular", pes: 400, factorAss: 1 });
    registraFontActiu({ id: "fbona", fitxer: "/tmp/f.ttf", format: "ttf", familia: "Inter Display", subfamilia: "Regular", pes: 400, factorAss: 1 });
    expect(fontAssActiu("fmala")).toBeNull();
    expect(fontAssActiu("fbona")?.nom).toBe("Inter Display");
  });
});

describe("S9 · URL de la procedència (revisió pública)", () => {
  it("només http(s)", () => {
    expect(urlSegura("javascript:alert(1)")).toBeNull();
    expect(urlSegura("data:text/html,<script>")).toBeNull();
    expect(urlSegura("https://www.pexels.com/video/1/")).toBe("https://www.pexels.com/video/1/");
  });
  it("resumPublic neteja els manifests antics", () => {
    const m = { versio: 1, exportatAt: "2026-01-01", trossos: [{ descripcio: "x", url: "javascript:alert(1)", origenInici: 0, origenFi: 1 }], avisos: [] } as unknown as Parameters<typeof resumPublic>[0];
    expect(resumPublic(m).fonts[0].url).toBeNull();
  });
  it("descripcioRecurs descarta URL no http de les metadades", () => {
    const r = { id: "r1", nom: "Vídeo", origenTipus: "ARXIU_EXTERN", origenRef: null, origenMeta: { urlPagina: "javascript:alert(1)", font: "pexels" }, ple: null } as unknown as Parameters<typeof descripcioRecurs>[0];
    expect(descripcioRecurs(r).url).toBeNull();
  });
});
