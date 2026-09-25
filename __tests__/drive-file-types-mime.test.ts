/**
 * El client (resolveMimeType / getPreviewCategory / getEditorKind) ha de coincidir
 * amb el servidor (trustedMimeType): si l'extensió és coneguda, mana l'extensió.
 */
import { describe, it, expect } from "vitest";
import {
  resolveMimeType, trustedMimeType, getPreviewCategory, getEditorKind,
} from "@/lib/drive-file-types";

describe("resolveMimeType prefereix l'extensió coneguda", () => {
  it(".ts pujat per Firefox com a video/mp2t no és un vídeo", () => {
    expect(resolveMimeType("video/mp2t", "index.ts")).toBe("text/typescript");
    expect(getPreviewCategory("video/mp2t", "index.ts")).not.toBe("video");
    expect(getEditorKind("video/mp2t", "index.ts")).toBe("text");
  });

  it(".csv desat per Windows com a application/vnd.ms-excel obre l'editor CSV", () => {
    expect(resolveMimeType("application/vnd.ms-excel", "dades.csv")).toBe("text/csv");
    expect(getPreviewCategory("application/vnd.ms-excel", "dades.csv")).toBe("csv");
    expect(getEditorKind("application/vnd.ms-excel", "dades.csv")).toBe("csv");
  });

  it("coincideix amb trustedMimeType del servidor", () => {
    const cases: [string | null, string][] = [
      ["video/mp2t", "a.ts"], ["application/vnd.ms-excel", "b.csv"], ["image/png", "c.html"],
      ["application/octet-stream", "d.pdf"], [null, "e.xlsx"],
    ];
    for (const [mime, nom] of cases) {
      expect(resolveMimeType(mime, nom)).toBe(trustedMimeType(mime, nom));
    }
  });

  it("extensió desconeguda: es manté el desat o octet-stream", () => {
    expect(resolveMimeType("application/x-foo", "fitxer.zzz")).toBe("application/x-foo");
    expect(resolveMimeType(null, "fitxer.zzz")).toBe("application/octet-stream");
    expect(resolveMimeType("application/octet-stream", "sense-extensio")).toBe("application/octet-stream");
  });
});
