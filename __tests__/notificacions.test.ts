import { describe, it, expect, vi, beforeEach } from "vitest";

const createMany = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: { notificacio: { createMany: (...a: unknown[]) => createMany(...a) } },
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import {
  activeMentionQuery,
  extractPlainMentions,
  formatMention,
  matchPlainMentions,
  mentionsToPlainText,
  parseMentionTokens,
  splitMentionSegments,
} from "@/lib/mencions";
import { buildNotificacioRows, notify, safeInternalUrl, TITOL_MAX } from "@/lib/notificacions";
import { parseUploadCount, uploadCos } from "@/lib/notificacions-drive";

describe("mencions — tokens @[Nom](id)", () => {
  it("extreu els tokens sense repetir usuaris", () => {
    const t = "Hola @[Joan Puig](cuid_1) i @[Maria](cuid2), @[Joan Puig](cuid_1) mira-ho";
    expect(parseMentionTokens(t)).toEqual([
      { nom: "Joan Puig", userId: "cuid_1" },
      { nom: "Maria", userId: "cuid2" },
    ]);
  });

  it("ignora tokens mal formats", () => {
    expect(parseMentionTokens("@[Joan](id amb espais) @[](x) @Joan(abc)")).toEqual([]);
  });

  it("formatMention neteja els caràcters que trencarien el token", () => {
    const tok = formatMention("Anna [cap] (Premsa)", "u1");
    expect(tok).toBe("@[Anna cap Premsa](u1)");
    expect(parseMentionTokens(tok)).toEqual([{ nom: "Anna cap Premsa", userId: "u1" }]);
  });

  it("divideix en segments per renderitzar xips", () => {
    expect(splitMentionSegments("a @[B](u1) c")).toEqual([
      { type: "text", text: "a " },
      { type: "mention", nom: "B", userId: "u1" },
      { type: "text", text: " c" },
    ]);
    expect(mentionsToPlainText("Mira @[Joan Puig](u1)!")).toBe("Mira @Joan Puig!");
  });
});

describe("mencions — @nom escrit a mà", () => {
  it("detecta handles i no els correus ni els tokens", () => {
    expect(extractPlainMentions("@joan i @maria.puig, escriu a info@exemple.cat @[X](u9)")).toEqual([
      "joan",
      "maria.puig",
    ]);
  });

  it("no repeteix handles equivalents (accents i majúscules)", () => {
    expect(extractPlainMentions("@Jòrdi @jordi")).toEqual(["Jòrdi"]);
  });

  it("resol contra el directori d'usuaris", () => {
    const users = [
      { id: "u1", name: "Joan Puig", email: "jpuig@clio.cat" },
      { id: "u2", name: "Joan Serra", email: "joan.serra@clio.cat" },
      { id: "u3", name: "Mònica Vidal", email: "mvidal@clio.cat" },
    ];
    // nom complet sense espais, part local del correu, primer nom únic
    expect(matchPlainMentions(["JoanPuig"], users)).toEqual(["u1"]);
    expect(matchPlainMentions(["jpuig"], users)).toEqual(["u1"]);
    expect(matchPlainMentions(["monica"], users)).toEqual(["u3"]);
    // primer nom ambigu → ningú
    expect(matchPlainMentions(["joan"], users)).toEqual([]);
    expect(matchPlainMentions(["ningu"], users)).toEqual([]);
  });

  it("consulta d'autocompletat just abans del cursor", () => {
    expect(activeMentionQuery("Hola @jo", 8)).toEqual({ query: "jo", start: 5 });
    expect(activeMentionQuery("@", 1)).toEqual({ query: "", start: 0 });
    expect(activeMentionQuery("mail@jo", 7)).toBeNull();
    expect(activeMentionQuery("Hola @jo i", 10)).toBeNull();
  });
});

describe("notificacions — buildNotificacioRows / notify", () => {
  beforeEach(() => {
    createMany.mockReset();
    createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
  });

  const base = { tipus: "DRIVE_COMENTARI" as const, titol: "Nova nota", url: "/arxius?obrir=n1", actorId: "actor" };

  it("treu duplicats, buits i l'actor", () => {
    const rows = buildNotificacioRows(["a", "b", "a", "", null, undefined, "actor", "b"], base);
    expect(rows.map((r) => r.userId)).toEqual(["a", "b"]);
    expect(rows[0]).toMatchObject({ tipus: "DRIVE_COMENTARI", titol: "Nova nota", actorId: "actor", url: "/arxius?obrir=n1" });
  });

  it("sense títol no crea res; retalla títols llargs", () => {
    expect(buildNotificacioRows(["a"], { ...base, titol: "   " })).toEqual([]);
    const [row] = buildNotificacioRows(["a"], { ...base, titol: "x".repeat(500) });
    expect(row.titol.length).toBe(TITOL_MAX);
  });

  it("només accepta URL internes", () => {
    expect(safeInternalUrl("/arxius")).toBe("/arxius");
    expect(safeInternalUrl("https://evil.example")).toBeNull();
    expect(safeInternalUrl("//evil.example")).toBeNull();
    expect(safeInternalUrl("/\\evil.example")).toBeNull();
  });

  it("fa una sola createMany amb els destinataris deduplicats", async () => {
    const n = await notify(["u1", "u2", "u1", "actor"], base);
    expect(n).toBe(2);
    expect(createMany).toHaveBeenCalledTimes(1);
    const data = createMany.mock.calls[0][0].data as Array<{ userId: string }>;
    expect(data.map((d) => d.userId)).toEqual(["u1", "u2"]);
  });

  it("no toca la BD si només queda l'actor", async () => {
    expect(await notify(["actor", "actor"], base)).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });

  it("no llança si la BD falla", async () => {
    createMany.mockRejectedValueOnce(new Error("db down"));
    await expect(notify(["u1"], base)).resolves.toBe(0);
  });
});

describe("notificacions — agregació de pujades", () => {
  it("el recompte fa el viatge d'anada i tornada pel cos", () => {
    expect(uploadCos(1, "Joan")).toBe("1 fitxer nou pujat per Joan");
    expect(uploadCos(3, null)).toBe("3 fitxers nous pujats per diverses persones");
    expect(parseUploadCount(uploadCos(1, "Joan"))).toBe(1);
    expect(parseUploadCount(uploadCos(12, "Joan"))).toBe(12);
    expect(parseUploadCount(null)).toBe(0);
  });
});
