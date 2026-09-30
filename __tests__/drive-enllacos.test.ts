/**
 * Vincles Drive ↔ registres de Clio — helpers purs (lib/drive-enllacos-core.ts).
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  ENLLAC_TIPUS,
  ENLLAC_TIPUS_INFO,
  asVector,
  entitatKey,
  entitatUrl,
  intervencioTitle,
  isEnllacTipus,
  isValidEntitatId,
  normalizeEntitatQuery,
  parseEnllacInput,
  postSocialTitle,
  rankBySimilarity,
  truncateText,
} from "@/lib/drive-enllacos-core";
import { FEATURE_MAP } from "@/lib/permissions-catalog";

describe("tipus d'entitat", () => {
  it("coincideixen amb l'enum DriveEnllacTipus de l'esquema", () => {
    const schema = fs.readFileSync(path.resolve(__dirname, "..", "prisma", "schema.prisma"), "utf-8");
    const block = schema.match(/enum DriveEnllacTipus \{([^}]*)\}/)?.[1] ?? "";
    const values = block.split(/\s+/).filter(Boolean);
    expect(values).toEqual([...ENLLAC_TIPUS]);
  });

  it("els decrets municipals queden fora del catàleg global (compartimentats)", () => {
    expect(ENLLAC_TIPUS_INFO.MUNICIPI_DECRET.permKey).toBeNull();
  });

  it("cada tipus té una clau de permís existent al catàleg", () => {
    for (const t of ENLLAC_TIPUS) {
      const key = ENLLAC_TIPUS_INFO[t].permKey;
      if (key === null) continue; // compartimentat (decrets municipals)
      expect(FEATURE_MAP[key], t).toBeDefined();
    }
  });

  it("isEnllacTipus", () => {
    expect(isEnllacTipus("INTERVENCIO")).toBe(true);
    expect(isEnllacTipus("intervencio")).toBe(false);
    expect(isEnllacTipus(null)).toBe(false);
    expect(isEnllacTipus("DriveNode")).toBe(false);
  });
});

describe("parseEnllacInput", () => {
  it("accepta un cos vàlid", () => {
    expect(parseEnllacInput({ entitatTipus: "CONEIXEMENT", entitatId: "clx123abc" })).toEqual({
      ok: true, entitatTipus: "CONEIXEMENT", entitatId: "clx123abc",
    });
  });

  it("rebutja cossos invàlids", () => {
    expect(parseEnllacInput(null).ok).toBe(false);
    expect(parseEnllacInput("x").ok).toBe(false);
    expect(parseEnllacInput({ entitatTipus: "ALTRE", entitatId: "a" }).ok).toBe(false);
    expect(parseEnllacInput({ entitatTipus: "INTERVENCIO" }).ok).toBe(false);
    expect(parseEnllacInput({ entitatTipus: "INTERVENCIO", entitatId: "" }).ok).toBe(false);
    expect(parseEnllacInput({ entitatTipus: "INTERVENCIO", entitatId: "a b" }).ok).toBe(false);
    expect(parseEnllacInput({ entitatTipus: "INTERVENCIO", entitatId: "x".repeat(65) }).ok).toBe(false);
  });

  it("isValidEntitatId accepta cuid i uuid", () => {
    expect(isValidEntitatId("cm1abcd0000xyz")).toBe(true);
    expect(isValidEntitatId("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isValidEntitatId("../etc")).toBe(false);
    expect(isValidEntitatId(42)).toBe(false);
  });
});

describe("entitatUrl / entitatKey", () => {
  it("construeix l'URL de detall de cada tipus", () => {
    expect(entitatUrl("INTERVENCIO", "a1")).toBe("/intervencio/a1");
    expect(entitatUrl("PROPOSTA_RESOLUCIO", "a1")).toBe("/propostes-resolucio/a1");
    expect(entitatUrl("MUNICIPI_DECRET", "a1")).toBe("/municipi/decrets/a1");
    expect(entitatUrl("CONEIXEMENT", "a1")).toBe("/coneixement/a1");
  });

  it("els posts socials enllacen al compte (o res si no se sap)", () => {
    expect(entitatUrl("POST_SOCIAL", "p1", { compteId: "c9" })).toBe("/xarxes-socials/c9");
    expect(entitatUrl("POST_SOCIAL", "p1")).toBeNull();
  });

  it("entitatKey", () => {
    expect(entitatKey("INTERVENCIO", "x")).toBe("INTERVENCIO:x");
  });
});

describe("títols i text", () => {
  it("truncateText", () => {
    expect(truncateText(null)).toBeNull();
    expect(truncateText("   ")).toBeNull();
    expect(truncateText("  a \n b ")).toBe("a b");
    const t = truncateText("x".repeat(100), 10)!;
    expect(t.length).toBe(10);
    expect(t.endsWith("…")).toBe(true);
  });

  it("intervencioTitle", () => {
    expect(intervencioTitle("Joan Garriga", "PREGUNTA_GOVERN")).toBe("Joan Garriga — pregunta govern");
  });

  it("postSocialTitle", () => {
    expect(postSocialTitle("AC Vic", null)).toBe("Post de AC Vic");
    expect(postSocialTitle("AC Vic", "Hola   món")).toBe("AC Vic: Hola món");
  });

  it("normalizeEntitatQuery", () => {
    expect(normalizeEntitatQuery(null)).toBeNull();
    expect(normalizeEntitatQuery(" a ")).toBeNull();
    expect(normalizeEntitatQuery("  pressupost   2026 ")).toBe("pressupost 2026");
    expect(normalizeEntitatQuery("x".repeat(500))!.length).toBe(200);
  });
});

describe("rankBySimilarity", () => {
  it("asVector només accepta arrays numèrics", () => {
    expect(asVector([1, 2])).toEqual([1, 2]);
    expect(asVector([])).toBeNull();
    expect(asVector([1, "2"])).toBeNull();
    expect(asVector([1, NaN])).toBeNull();
    expect(asVector({ a: 1 })).toBeNull();
    expect(asVector(null)).toBeNull();
  });

  it("ordena per similitud, filtra per llindar i limita", () => {
    const ranked = rankBySimilarity(
      [1, 0],
      [
        { item: "ortogonal", embedding: [0, 1] },
        { item: "igual", embedding: [2, 0] },
        { item: "proper", embedding: [1, 0.5] },
        { item: "invalid", embedding: "x" },
        { item: "altra-dimensio", embedding: [1, 0, 0] },
      ],
      { minScore: 0.5, limit: 5 }
    );
    expect(ranked.map((r) => r.item)).toEqual(["igual", "proper"]);
    expect(ranked[0].score).toBeCloseTo(1);
    expect(rankBySimilarity([1, 0], [{ item: "a", embedding: [1, 0] }, { item: "b", embedding: [1, 0.1] }], { limit: 1 })).toHaveLength(1);
  });
});
