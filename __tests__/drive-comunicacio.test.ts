import { describe, it, expect } from "vitest";
import { buildNoticiaPdf, pdfSafeText, premsaMesCarpeta, premsaNomFitxer } from "@/lib/premsa-snapshot";
import { buildArgumentariPrompt, fontsCitades, parseArgumentari, totalPunts } from "@/lib/drive-argumentari-prompt";
import { nomArgumentari } from "@/lib/drive-argumentari-core";
import {
  CANAL_INFO,
  charLength,
  chunkText,
  fitXThread,
  formatInstagram,
  normalizeHashtags,
  parseAdaptacions,
  splitThread,
  validaTextCanal,
} from "@/lib/drive-adaptacions-core";

describe("premsa-snapshot", () => {
  it("normalitza el text per a Latin-1", () => {
    expect(pdfSafeText("«Hola» — “món”… l’ŀ 😀")).toBe(`«Hola» - "món"... l'l· `);
  });

  it("carpeta AAAA-MM en hora de Madrid", () => {
    expect(premsaMesCarpeta(new Date("2026-08-31T23:30:00Z"))).toBe("2026-09");
    expect(premsaMesCarpeta(new Date("2026-03-15T10:00:00Z"))).toBe("2026-03");
  });

  it("nom del fitxer", () => {
    expect(premsaNomFitxer({ titol: "Títol  llarg", publicatAt: new Date("2026-05-02T10:00:00Z"), periodic: { nom: "Ara" } })).toBe(
      "2026-05-02 Ara - Títol llarg"
    );
  });

  it("genera un PDF vàlid, amb diverses pàgines si cal", () => {
    const buf = buildNoticiaPdf({
      titol: "El Govern aprova el pressupost",
      url: "https://example.cat/noticia",
      publicatAt: new Date("2026-09-20T08:00:00Z"),
      contingut: "Paràgraf amb accents: àèéíòóúç. ".repeat(400),
      resumIA: "Resum curt.",
      temes: ["pressupost", "govern"],
      periodic: { nom: "Diari de prova" },
    });
    const s = buf.toString("latin1");
    expect(s.startsWith("%PDF-")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect((s.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });
});

describe("argumentari", () => {
  it("prompt amb fonts numerades i seccions", () => {
    const p = buildArgumentariPrompt("Educació", [{ n: 1, nom: "a.pdf", text: "text A" }]);
    expect(p).toContain("[1] (a.pdf)");
    expect(p).toContain("atacsRespostes");
    expect(p).toContain("TEMA: Educació");
  });

  it("descarta punts sense cites vàlides", () => {
    const { seccions, descartats } = parseArgumentari(
      {
        missatgesClau: ["Missatge [1]", "Sense cita", "Cita fora de rang [9]"],
        dadesXifres: [{ text: "3 escoles [2]" }],
        atacsRespostes: [{ atac: "Diuen que és car", resposta: "Costa menys [1][2]" }, { atac: "x" }],
        queNoDir: ["No dir «gratis» [2]"],
      },
      2
    );
    expect(seccions.missatgesClau).toEqual([{ text: "Missatge [1]", cites: [1] }]);
    expect(seccions.atacsRespostes[0]).toMatchObject({ resposta: "Costa menys [1][2]", cites: [1, 2] });
    expect(descartats).toBe(2);
    expect(totalPunts(seccions)).toBe(4);
    expect(fontsCitades(seccions)).toEqual([1, 2]);
  });

  it("resposta no JSON → buit", () => {
    expect(totalPunts(parseArgumentari(null, 3).seccions)).toBe(0);
  });

  it("nom del fitxer", () => {
    expect(nomArgumentari("Tema/amb:caràcters", new Date("2026-09-26T10:00:00Z"))).toBe("Argumentari - Tema amb caràcters (2026-09-26).docx");
  });
});

describe("adaptacions", () => {
  it("chunkText respecta el límit", () => {
    const parts = chunkText("Frase u. ".repeat(100), 50);
    expect(parts.every((p) => charLength(p) <= 50)).toBe(true);
    expect(parts.join(" ").replace(/\s+/g, " ")).toBe("Frase u. ".repeat(100).trim());
  });

  it("fil d'X numerat i ≤280", () => {
    const posts = fitXThread(["1/3 Primer missatge", "x".repeat(600), "Últim 😀"]);
    expect(posts[0]).toMatch(/^1\/\d+ Primer missatge$/);
    expect(posts.length).toBeGreaterThan(3);
    for (const p of posts) expect(charLength(p)).toBeLessThanOrEqual(CANAL_INFO.X.max);
    expect(posts[posts.length - 1]).toMatch(new RegExp(`^${posts.length}/${posts.length} `));
  });

  it("hashtags normalitzats i únics", () => {
    expect(normalizeHashtags(["#Educació", "educació", "Escola Pública", "123", "", 5])).toEqual(["#Educació", "#EscolaPública"]);
  });

  it("peu d'Instagram ≤2200", () => {
    const t = formatInstagram("a".repeat(3000), ["Tag"]);
    expect(charLength(t)).toBeLessThanOrEqual(2200);
    expect(t.endsWith("\n\n#Tag")).toBe(true);
  });

  it("parseAdaptacions per canal", () => {
    const out = parseAdaptacions(
      { x: ["U", "Dos"], instagram: { caption: "Hola", hashtags: ["Clio"] }, whatsapp: "**Important**", telegram: "T", notaBreu: "N" },
      ["X", "INSTAGRAM", "WHATSAPP", "TELEGRAM", "NOTA_BREU"],
      (md) => md.replace(/\*\*([^*]+)\*\*/g, "*$1*")
    );
    expect(splitThread(out.X!)).toEqual(["1/2 U", "2/2 Dos"]);
    expect(out.INSTAGRAM).toBe("Hola\n\n#Clio");
    expect(out.WHATSAPP).toBe("*Important*");
    expect(out.TELEGRAM).toBe("T");
    expect(out.NOTA_BREU).toBe("N");
  });

  it("validaTextCanal", () => {
    expect(validaTextCanal("X", `ok\n\n---\n\n${"x".repeat(281)}`)).toMatch(/missatge 2/);
    expect(validaTextCanal("NOTA_BREU", "x".repeat(1201))).toMatch(/1200/);
    expect(validaTextCanal("TELEGRAM", "  ")).toMatch(/buit/);
    expect(validaTextCanal("WHATSAPP", "ok")).toBeNull();
  });
});
