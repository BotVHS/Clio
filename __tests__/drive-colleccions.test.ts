import { describe, it, expect } from "vitest";
import {
  buildColleccioWhere,
  colleccioInputSchema,
  mimeCatWhere,
  parsePagina,
  parseRegles,
  reglesBuides,
  type ColleccioRegles,
} from "@/lib/drive-colleccions-core";

const ctx = { viewerId: "u1", isAdmin: false, sharedIds: ["s1"] };
const R = (r: Partial<ColleccioRegles> = {}) => parseRegles(r)!;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const and = (w: any) => w.AND as any[];

describe("parseRegles", () => {
  it("aplica valors per defecte i accepta regles buides", () => {
    const r = parseRegles({});
    expect(r).toEqual({ tags: [], mimeCats: [] });
    expect(reglesBuides(r!)).toBe(true);
  });
  it("rebutja camps desconeguts, categories invàlides i intervals invertits", () => {
    expect(parseRegles({ foo: 1 })).toBeNull();
    expect(parseRegles({ mimeCats: ["exe"] })).toBeNull();
    expect(parseRegles({ dataDes: "2026-05-01", dataFins: "2026-01-01" })).toBeNull();
    expect(parseRegles({ dataDes: "no-data" })).toBeNull();
    expect(parseRegles({ entitatId: "abc" })).toBeNull(); // cal entitatTipus
    expect(parseRegles({ carpetaId: "x'; drop" })).toBeNull();
  });
  it("valida l'entrada completa d'una col·lecció", () => {
    expect(colleccioInputSchema.safeParse({ nom: "", regles: {} }).success).toBe(false);
    expect(colleccioInputSchema.safeParse({ nom: "Esmenes", color: "#112233", regles: { tags: ["a"] } }).success).toBe(true);
    expect(colleccioInputSchema.safeParse({ nom: "X", color: "red", regles: {} }).success).toBe(false);
  });
});

describe("buildColleccioWhere", () => {
  it("sempre exclou la paperera i pre-filtra la visibilitat dels no-admins", () => {
    const w = buildColleccioWhere(R(), ctx);
    expect(and(w)[0]).toEqual({ eliminat: false });
    expect(and(w)[1]).toEqual({ OR: [{ ownerId: "u1" }, { esCompartit: true }, { id: { in: ["s1"] } }] });
  });
  it("els admins no tenen pre-filtre de visibilitat", () => {
    expect(and(buildColleccioWhere(R(), { viewerId: "a", isAdmin: true }))).toEqual([{ eliminat: false }]);
  });
  it("etiquetes: alguna o totes", () => {
    expect(and(buildColleccioWhere(R({ tags: ["a", "b"] }), ctx))).toContainEqual({ tags: { hasSome: ["a", "b"] } });
    expect(and(buildColleccioWhere(R({ tags: ["a", "b"], tagsMode: "all" }), ctx))).toContainEqual({ tags: { hasEvery: ["a", "b"] } });
  });
  it("categories de tipus → OR de condicions", () => {
    const w = and(buildColleccioWhere(R({ mimeCats: ["pdf", "carpeta"] }), ctx));
    expect(w).toContainEqual({ OR: [mimeCatWhere("pdf"), { tipus: "CARPETA" }] });
    expect(mimeCatWhere("pdf")).toMatchObject({ tipus: "FITXER" });
  });
  it("interval de dates: dataFins sense hora inclou tot el dia", () => {
    const w = and(buildColleccioWhere(R({ dataDes: "2026-01-01", dataFins: "2026-01-31" }), ctx));
    const f = w.find((c) => c.updatedAt);
    expect(f.updatedAt.gte.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(f.updatedAt.lte.toISOString()).toBe("2026-01-31T23:59:59.999Z");
    const c = and(buildColleccioWhere(R({ dataDes: "2026-01-01", dataCamp: "createdAt" }), ctx));
    expect(c.find((x) => x.createdAt)).toBeTruthy();
  });
  it("vincles (DriveEnllac) acceptats, amb o sense id", () => {
    expect(and(buildColleccioWhere(R({ entitatTipus: "INTERVENCIO" }), ctx))).toContainEqual({
      enllacos: { some: { entitatTipus: "INTERVENCIO", suggerit: false } },
    });
    expect(and(buildColleccioWhere(R({ entitatTipus: "MUNICIPI", entitatId: "m1" }), ctx))).toContainEqual({
      enllacos: { some: { entitatTipus: "MUNICIPI", suggerit: false, entitatId: "m1" } },
    });
  });
  it("propietari 'me', carpeta (subarbre), destacats i estat", () => {
    const w = and(buildColleccioWhere(
      R({ ownerId: "me", carpetaId: "c1", estelat: true, estat: "REVISIO" }),
      { ...ctx, subtreeIds: ["n1", "n2"] }
    ));
    expect(w).toContainEqual({ ownerId: "u1" });
    expect(w).toContainEqual({ id: { in: ["n1", "n2"] } });
    expect(w).toContainEqual({ stars: { some: { userId: "u1" } } });
    expect(w).toContainEqual({ estat: "REVISIO" });
    expect(and(buildColleccioWhere(R({ estelat: false }), ctx))).toContainEqual({ stars: { none: { userId: "u1" } } });
  });
  it("carpeta sense subarbre resolt → cap resultat", () => {
    expect(and(buildColleccioWhere(R({ carpetaId: "c1" }), ctx))).toContainEqual({ id: { in: [] } });
  });
  it("text: full-text amb ids de l'índex + nom/etiqueta; semàntica només ids", () => {
    const ft = and(buildColleccioWhere(R({ q: "pressupost" }), { ...ctx, textIds: ["t1"] }));
    expect(ft).toContainEqual({
      OR: [{ id: { in: ["t1"] } }, { nom: { contains: "pressupost", mode: "insensitive" } }, { tags: { has: "pressupost" } }],
    });
    const sem = and(buildColleccioWhere(R({ q: "pressupost", semantic: true }), { ...ctx, textIds: null }));
    expect(sem).toContainEqual({ id: { in: [] } });
  });
});

describe("parsePagina", () => {
  it("limita la mida i la pàgina", () => {
    expect(parsePagina(new URLSearchParams(""))).toEqual({ page: 1, pageSize: 50 });
    expect(parsePagina(new URLSearchParams("page=-3&pageSize=9999"))).toEqual({ page: 1, pageSize: 200 });
    expect(parsePagina(new URLSearchParams("page=2&pageSize=10"))).toEqual({ page: 2, pageSize: 10 });
  });
});
