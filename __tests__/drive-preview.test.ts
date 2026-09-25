import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import {
  contentDisposition, parseRange, decodeText, looksBinary, serveFile, safeInlineType, thumbBucket,
} from "@/lib/drive-preview";
import { getPreviewCategory, resolveMimeType } from "@/lib/drive-file-types";
import { buildPreviewJson, PreviewTooLargeError } from "@/lib/drive-preview-content";
import { odtXmlToHtml } from "@/lib/drive-odt";

describe("contentDisposition", () => {
  it("codifica noms amb accents segons RFC 5987 amb fallback ASCII", () => {
    const h = contentDisposition("attachment", "Informació pública (2024).pdf");
    expect(h).toBe(
      `attachment; filename="Informacio publica (2024).pdf"; filename*=UTF-8''Informaci%C3%B3%20p%C3%BAblica%20%282024%29.pdf`
    );
  });
  it("neteja cometes i salts de línia", () => {
    const h = contentDisposition("inline", 'a"b\r\nc.txt');
    expect(h.startsWith('inline; filename="a_bc.txt"')).toBe(true);
    expect(h).not.toMatch(/[\r\n]/);
  });
  it("sense nom retorna només el tipus", () => {
    expect(contentDisposition("inline", "")).toBe("inline");
  });
});

describe("parseRange", () => {
  it("rang complet", () => expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 }));
  it("rang obert", () => expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 }));
  it("sufix", () => expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 }));
  it("final més enllà de la mida es retalla", () => expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 }));
  it("inici fora del fitxer → 416", () => expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable"));
  it("multi-rang s'ignora", () => expect(parseRange("bytes=0-1,5-6", 1000)).toBeNull());
  it("sintaxi invàlida s'ignora", () => expect(parseRange("items=0-1", 1000)).toBeNull());
  it("sense capçalera", () => expect(parseRange(null, 1000)).toBeNull());
});

describe("decodeText / looksBinary", () => {
  it("UTF-8 amb BOM", () => {
    expect(decodeText(Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0xc3, 0xa0])).text).toBe("aà");
  });
  it("Windows-1252 (CSV d'Excel)", () => {
    const r = decodeText(Buffer.from([0x63, 0x61, 0x6e, 0xe7, 0xf3]));
    expect(r.encoding).toBe("windows-1252");
    expect(r.text).toBe("cançó");
  });
  it("no trenca un caràcter multibyte tallat al final si està truncat", () => {
    const full = Buffer.from("abc·", "utf-8");
    const r = decodeText(full.subarray(0, full.length - 1), true);
    expect(r.encoding).toBe("utf-8");
    expect(r.text).toBe("abc");
  });
  it("detecta binari", () => {
    expect(looksBinary(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toBe(true);
    expect(looksBinary(Buffer.from("hola món\n", "utf-8"))).toBe(false);
  });
});

describe("safeInlineType (allowlist)", () => {
  it("HTML es serveix com a text pla amb sandbox", () => {
    const r = safeInlineType("text/html", "x.html");
    expect(r.contentType).toMatch(/^text\/plain/);
    expect(r.headers["Content-Security-Policy"]).toMatch(/^sandbox/);
  });
  it("SVG manté el tipus però amb sandbox", () => {
    const r = safeInlineType("image/svg+xml", "logo.svg");
    expect(r.contentType).toBe("image/svg+xml");
    expect(r.disposition).toBe("inline");
    expect(r.headers["Content-Security-Policy"]).toMatch(/^sandbox/);
  });
  it("tipus *+xml i XSL mai s'interpreten", () => {
    for (const m of ["application/x+xml", "application/atom+xml", "image/x+xml", "text/xsl", "application/xhtml+xml"]) {
      const r = safeInlineType(m, "fitxer");
      expect(r.contentType === "text/plain; charset=utf-8" || r.disposition === "attachment").toBe(true);
      expect(r.headers["Content-Security-Policy"]).toMatch(/^sandbox/);
    }
  });
  it("tipus desconeguts → attachment", () => {
    const r = safeInlineType("application/x-evil", "fitxer");
    expect(r.disposition).toBe("attachment");
    expect(r.contentType).toBe("application/octet-stream");
  });
  it("mana l'extensió si el mimetype desat no hi coincideix", () => {
    const r = safeInlineType("image/png", "atac.html");
    expect(r.contentType).toMatch(/^text\/plain/);
    const r2 = safeInlineType("text/html", "foto.png");
    expect(r2.contentType).toBe("image/png");
  });
  it("imatges, vídeo i àudio inline amb sandbox", () => {
    expect(safeInlineType("image/jpeg", "a.jpg").headers["Content-Security-Policy"]).toMatch(/^sandbox/);
    expect(safeInlineType("video/mp4", "a.mp4").disposition).toBe("inline");
    expect(safeInlineType("audio/mpeg", "a.mp3").disposition).toBe("inline");
  });
  it("PDF inline sense sandbox (el visor del navegador no funciona amb sandbox)", () => {
    const r = safeInlineType("application/pdf", "a.pdf");
    expect(r.disposition).toBe("inline");
    expect(r.headers["Content-Security-Policy"]).not.toMatch(/sandbox/);
  });
});

describe("file types", () => {
  it("dedueix el mimetype de l'extensió quan és octet-stream", () => {
    expect(resolveMimeType("application/octet-stream", "video.MP4")).toBe("video/mp4");
    expect(resolveMimeType(null, "full.xlsx")).toContain("spreadsheetml");
  });
  it("categories", () => {
    expect(getPreviewCategory("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "a.xlsx")).toBe("xlsx");
    expect(getPreviewCategory("application/vnd.openxmlformats-officedocument.presentationml.presentation", "a.pptx")).toBe("pptx");
    expect(getPreviewCategory("application/msword", "a.doc")).toBe("legacy-doc");
    expect(getPreviewCategory("text/plain", "dades.csv")).toBe("csv");
    expect(getPreviewCategory("text/plain", "README.md")).toBe("markdown");
    expect(getPreviewCategory("application/octet-stream", "main.py")).toBe("code");
    expect(getPreviewCategory("audio/mpeg", "a.mp3")).toBe("audio");
    expect(getPreviewCategory(null, "desconegut.bin")).toBe("unknown");
  });
  it("thumbBucket", () => {
    expect(thumbBucket(100)).toBe(160);
    expect(thumbBucket(321)).toBe(640);
    expect(thumbBucket(99999)).toBe(1280);
    expect(thumbBucket(NaN)).toBe(320);
  });
});

describe("ODT → HTML", () => {
  it("manté l'estructura HTML i no descodifica entitats perilloses", () => {
    const xml = `<office:document-content><office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles><office:body><office:text><text:h text:outline-level="1">Títol</text:h><text:p>Hola <text:span text:style-name="T1">món</text:span> &lt;script&gt;</text:p></office:text></office:body></office:document-content>`;
    const html = odtXmlToHtml(xml);
    expect(html).toContain("<h1>Títol</h1>");
    expect(html).toContain("<strong>món</strong>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
});

describe("serveFile / buildPreviewJson", () => {
  let dir: string;
  let file: string;
  const content = Buffer.from("0123456789".repeat(100)); // 1000 bytes

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "drive-preview-"));
    file = path.join(dir, "video.mp4");
    writeFileSync(file, content);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const opts = () => ({ absPath: file, filename: "vídeo.mp4", mime: "video/mp4", disposition: "inline" as const });

  it("200 amb el fitxer sencer i Accept-Ranges", async () => {
    const res = await serveFile(new Request("http://x/"), opts());
    expect(res.status).toBe(200);
    expect(res.headers.get("Accept-Ranges")).toBe("bytes");
    expect(res.headers.get("Content-Length")).toBe("1000");
    expect(res.headers.get("Content-Disposition")).toContain("filename*=UTF-8''v%C3%ADdeo.mp4");
    expect(Buffer.from(await res.arrayBuffer()).equals(content)).toBe(true);
  });

  it("206 amb Range", async () => {
    const res = await serveFile(new Request("http://x/", { headers: { Range: "bytes=10-19" } }), opts());
    expect(res.status).toBe(206);
    expect(res.headers.get("Content-Range")).toBe("bytes 10-19/1000");
    expect(res.headers.get("Content-Length")).toBe("10");
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("0123456789");
  });

  it("416 amb un rang fora del fitxer", async () => {
    const res = await serveFile(new Request("http://x/", { headers: { Range: "bytes=5000-" } }), opts());
    expect(res.status).toBe(416);
    expect(res.headers.get("Content-Range")).toBe("bytes */1000");
  });

  it("304 amb If-None-Match", async () => {
    const first = await serveFile(new Request("http://x/"), opts());
    await first.arrayBuffer();
    const etag = first.headers.get("ETag")!;
    const res = await serveFile(new Request("http://x/", { headers: { "If-None-Match": etag } }), opts());
    expect(res.status).toBe(304);
  });

  it("If-Range amb ETag antic ignora el Range", async () => {
    const res = await serveFile(
      new Request("http://x/", { headers: { Range: "bytes=0-9", "If-Range": 'W/"antic"' } }),
      opts()
    );
    expect(res.status).toBe(200);
    await res.arrayBuffer();
  });

  it("HEAD sense cos", async () => {
    const res = await serveFile(new Request("http://x/", { method: "HEAD" }), opts());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Length")).toBe("1000");
    expect(res.body).toBeNull();
  });

  it("previsualització de text truncada, però mode edit rebutja fitxers massa grans", async () => {
    const big = path.join(dir, "gran.txt");
    writeFileSync(big, Buffer.alloc(1024 * 1024 + 10, 0x61));
    const prev = await buildPreviewJson({ absPath: big, nom: "gran.txt", mime: "text/plain" });
    expect(prev.type).toBe("text");
    if (prev.type === "text") {
      expect(prev.truncated).toBe(true);
      expect(prev.content.length).toBe(1024 * 1024);
      expect(prev.size).toBe(1024 * 1024 + 10);
    }
    const edit = await buildPreviewJson({ absPath: big, nom: "gran.txt", mime: "text/plain", mode: "edit" });
    expect(edit.type === "text" && edit.truncated).toBe(false);

    const huge = path.join(dir, "enorme.txt");
    writeFileSync(huge, Buffer.alloc(10 * 1024 * 1024 + 10, 0x61));
    await expect(buildPreviewJson({ absPath: huge, nom: "enorme.txt", mime: "text/plain", mode: "edit" }))
      .rejects.toBeInstanceOf(PreviewTooLargeError);
  });

  it("fitxer desconegut binari → binary", async () => {
    const bin = path.join(dir, "x.bin");
    writeFileSync(bin, Buffer.from([0, 1, 2, 3, 0, 0, 255]));
    const r = await buildPreviewJson({ absPath: bin, nom: "x.bin", mime: null });
    expect(r.type).toBe("binary");
  });
});

describe("miniatures", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "drive-thumb-"));
    process.env.DRIVE_ROOT_PATH = dir;
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("genera i cacheja la miniatura d'una imatge", async () => {
    const { getOrCreateThumbnail } = await import("@/lib/drive-preview");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require("sharp");
    const png = await sharp({ create: { width: 2000, height: 1000, channels: 4, background: "#ff0000" } }).png().toBuffer();
    const img = path.join(dir, "foto.png");
    writeFileSync(img, png);
    const t1 = await getOrCreateThumbnail({ absPath: img, mime: "image/png", cacheKey: "n1", width: 320 });
    expect(t1).not.toBeNull();
    const meta = await sharp(t1!.buffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(320);
    const t2 = await getOrCreateThumbnail({ absPath: img, mime: "image/png", cacheKey: "n1", width: 320 });
    expect(t2!.etag).toBe(t1!.etag);
  });

  it("genera la miniatura de la primera pàgina d'un PDF", async () => {
    const { getOrCreateThumbnail } = await import("@/lib/drive-preview");
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();
    doc.text("Hola", 10, 10);
    const pdfPath = path.join(dir, "doc.pdf");
    writeFileSync(pdfPath, Buffer.from(doc.output("arraybuffer")));
    const t = await getOrCreateThumbnail({ absPath: pdfPath, mime: "application/pdf", cacheKey: "p1", width: 320 });
    expect(t).not.toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const meta = await require("sharp")(t!.buffer).metadata();
    expect(meta.width).toBe(320);
  }, 30_000);
});

describe("zip bombs", () => {
  it("rebutja documents que descomprimits superen el límit", async () => {
    const { inspectZipSafety, ZipBombError } = await import("@/lib/drive-preview-content");
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    // 210 MB de zeros → uns pocs centenars de KB comprimits
    zip.file("word/document.xml", Buffer.alloc(210 * 1024 * 1024));
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await expect(inspectZipSafety(buf)).rejects.toBeInstanceOf(ZipBombError);
  }, 60_000);

  it("accepta documents normals", async () => {
    const { inspectZipSafety } = await import("@/lib/drive-preview-content");
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    zip.file("word/document.xml", "<w:document>hola</w:document>");
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await expect(inspectZipSafety(buf)).resolves.toBeTruthy();
  });
});

describe("fitxers xifrats", () => {
  it("es desxifren i s'ignora el Range (Accept-Ranges: none)", async () => {
    process.env.ENCRYPTION_KEY = "a".repeat(64);
    const { encryptFile, encryptFileKey } = await import("@/lib/file-encryption");
    const dir = mkdtempSync(path.join(tmpdir(), "drive-enc-"));
    try {
      const plain = Buffer.from("contingut secret ".repeat(50));
      const enc = encryptFile(plain, "f");
      const file = path.join(dir, "secret.txt");
      writeFileSync(file, enc.encryptedBuffer);
      const encryption = {
        encryptedFileKey: encryptFileKey(enc.fileKey, "f"),
        encryptionIV: enc.iv.toString("hex"),
        encryptionAuthTag: enc.authTag.toString("hex"),
      };
      const res = await serveFile(
        new Request("http://x/", { headers: { Range: "bytes=0-9" } }),
        { absPath: file, filename: "secret.txt", mime: "text/plain", disposition: "attachment", encryption }
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("Accept-Ranges")).toBe("none");
      expect(Buffer.from(await res.arrayBuffer()).equals(plain)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
