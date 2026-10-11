/**
 * Altaveu v2 — matriu d'accés i antifiltració (docs/altaveu/v2-pla.md §3.5, §3.6).
 * Funcions pures de lib/altaveu/acces.ts + capacitats de UI (lib/altaveu/db.ts)
 * + rutes del muntatge acotat (components/altaveu/AltaveuApp.tsx).
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(), abortar: vi.fn() }));
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({
  carregarConsistori: vi.fn(),
  dataPleDe: vi.fn(),
  regidorsContext: vi.fn(() => []),
  regidorsRetol: vi.fn(() => []),
  segmentsContext: vi.fn(),
}));

import type { Role } from "@prisma/client";
import { fullMunicipiPermisos, normalizeMunicipiPermisos } from "@/lib/municipi-permissions";
import {
  comprovaAmbit,
  construeixContext,
  filtreProjectesVisibles,
  filtreRecursosVisibles,
  nivellEntrada,
  nivellProjecte,
  nivellRecurs,
  potCompartir,
  potCrear,
  potEliminarProjecte,
  potGestionarMarca,
  potImportar,
  visibilitatsPermeses,
  type ContextAltaveu,
  type ProjecteAcces,
} from "@/lib/altaveu/acces";
import { espaiPerSlug, potAltaveu, potEditarPlantillaOMarca, urlProjecte, esVisibleMarcaPlantilla } from "@/lib/altaveu/db";
import { hrefAltaveuMunicipi, rutaAltaveu, esRutaEditorAltaveu, rutaRelativaAltaveu } from "@/components/altaveu/AltaveuApp";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const E1 = "espai1";
const E2 = "espai2";

function permisos(altaveu: "NONE" | "VIEW" | "EDIT", extra: Record<string, string> = {}) {
  // `altaveu` penja de `plens` (lib/municipi-permissions.ts)
  return normalizeMunicipiPermisos({ plens: "VIEW", altaveu, ...extra });
}

interface OpcionsUsuari {
  id?: string;
  role?: Role;
  municipiOnly?: boolean;
  globals?: Record<string, string>;
  espais?: Array<{ id: string; slug: string; altaveu: "NONE" | "VIEW" | "EDIT"; eliminar?: boolean; marca?: boolean }>;
}

function ctx(o: OpcionsUsuari = {}): ContextAltaveu {
  return construeixContext(
    { id: o.id ?? "u1", role: o.role ?? ("ASSESSOR" as Role), municipiOnly: !!o.municipiOnly },
    o.globals ?? {},
    (o.espais ?? []).map((e) => ({
      id: e.id,
      slug: e.slug,
      permisos: permisos(e.altaveu, { ...(e.eliminar ? { "altaveu.eliminar": "EDIT" } : {}), ...(e.marca ? { "altaveu.marca": "EDIT" } : {}) }),
    })),
  );
}

const projecte = (p: Partial<ProjecteAcces> = {}): ProjecteAcces => ({ propietariId: "altre", espaiMunicipalId: null, visibilitat: "PRIVAT", membres: [], ...p });

const GLOBAL_EDIT = { altaveu: "EDIT", "altaveu.organitzacio": "VIEW" };
const GLOBAL_VIEW = { altaveu: "VIEW", "altaveu.organitzacio": "VIEW" };

// ─── Context ──────────────────────────────────────────────────────────────────

describe("context d'Altaveu", () => {
  it("un compte municipiOnly no té mai permisos globals", () => {
    const c = ctx({ municipiOnly: true, globals: { altaveu: "EDIT", "altaveu.youtube": "EDIT", "altaveu.marca": "EDIT", "drive.exportar": "EDIT" }, espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] });
    expect(c.global).toBe("NONE");
    expect(c.globalYoutube).toBe(false);
    expect(c.globalMarca).toBe(false);
    expect(c.globalDriveExportar).toBe(false);
    expect(nivellEntrada(c)).toBe("EDIT");
  });

  it("els espais sense altaveu no entren al context", () => {
    const c = ctx({ espais: [{ id: E1, slug: "a", altaveu: "NONE" }, { id: E2, slug: "b", altaveu: "VIEW" }] });
    expect(c.espais.has(E1)).toBe(false);
    expect(c.espais.get(E2)?.nivell).toBe("VIEW");
    expect(nivellEntrada(c)).toBe("VIEW");
  });

  it("sense global ni espais no es pot entrar a l'API", () => {
    expect(nivellEntrada(ctx())).toBe("NONE");
    expect(nivellEntrada(ctx({ globals: { altaveu: "NONE" } }))).toBe("NONE");
  });

  it("youtube, eliminar i marca globals depenen de tenir la secció", () => {
    const c = ctx({ globals: { altaveu: "NONE", "altaveu.youtube": "EDIT", "altaveu.eliminar": "EDIT" } });
    expect(c.globalYoutube).toBe(false);
    expect(c.globalEliminar).toBe(false);
  });

  it("MASTER: tots els permisos municipals de l'espai", () => {
    const c = construeixContext({ id: "m", role: "MASTER" as Role, municipiOnly: false }, GLOBAL_EDIT, [{ id: E1, slug: "a", permisos: fullMunicipiPermisos() }]);
    expect(c.espais.get(E1)).toMatchObject({ nivell: "EDIT", eliminar: true, marca: true });
  });
});

// ─── Matriu de projectes ──────────────────────────────────────────────────────

describe("nivellProjecte: projectes amb àmbit municipal", () => {
  const membreEdit = ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] });
  const membreView = ctx({ espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] });
  const altreEspai = ctx({ globals: GLOBAL_EDIT, espais: [{ id: E2, slug: "b", altaveu: "EDIT" }] });

  it("ESPAI: tots els membres amb altaveu; EDIT només amb altaveu = EDIT", () => {
    const p = projecte({ espaiMunicipalId: E1, visibilitat: "ESPAI" });
    expect(nivellProjecte(membreEdit, p)).toBe("EDIT");
    expect(nivellProjecte(membreView, p)).toBe("VIEW");
  });

  it("no membre de l'espai: NONE encara que tingui el permís global", () => {
    for (const vis of ["ESPAI", "PRIVAT", "ORGANITZACIO"]) {
      expect(nivellProjecte(altreEspai, projecte({ espaiMunicipalId: E1, visibilitat: vis }))).toBe("NONE");
    }
  });

  it("perdre l'accés a l'espai treu l'accés encara que en sigui propietari", () => {
    const propi = projecte({ propietariId: "u1", espaiMunicipalId: E1, visibilitat: "PRIVAT" });
    expect(nivellProjecte(ctx({ globals: GLOBAL_EDIT }), propi)).toBe("NONE");
    expect(nivellProjecte(ctx({ globals: GLOBAL_EDIT, espais: [{ id: E1, slug: "a", altaveu: "NONE" }] }), propi)).toBe("NONE");
  });

  it("PRIVAT dins un espai: propietari o membre explícit; EDITOR amb altaveu = EDIT", () => {
    const p = projecte({ espaiMunicipalId: E1, visibilitat: "PRIVAT", membres: [{ userId: "u1", rol: "EDITOR" }] });
    expect(nivellProjecte(membreEdit, p)).toBe("EDIT");
    expect(nivellProjecte(membreView, p)).toBe("VIEW");
    expect(nivellProjecte(ctx({ id: "u9", espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), p)).toBe("NONE");
    const lector = projecte({ espaiMunicipalId: E1, visibilitat: "PRIVAT", membres: [{ userId: "u1", rol: "LECTOR" }] });
    expect(nivellProjecte(membreEdit, lector)).toBe("VIEW");
  });

  it("municipiOnly: només els projectes dels seus espais", () => {
    const mo = ctx({ municipiOnly: true, globals: GLOBAL_EDIT, espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] });
    expect(nivellProjecte(mo, projecte({ espaiMunicipalId: E1, visibilitat: "ESPAI" }))).toBe("EDIT");
    expect(nivellProjecte(mo, projecte({ espaiMunicipalId: E2, visibilitat: "ESPAI" }))).toBe("NONE");
    // Sense àmbit (encara que en sigui propietari o sigui de l'organització): mai
    expect(nivellProjecte(mo, projecte({ propietariId: "u1" }))).toBe("NONE");
    expect(nivellProjecte(mo, projecte({ visibilitat: "ORGANITZACIO" }))).toBe("NONE");
  });
});

describe("nivellProjecte: projectes sense àmbit", () => {
  it("PRIVAT: propietari i membres; la resta NONE", () => {
    const p = projecte({ propietariId: "u1" });
    expect(nivellProjecte(ctx({ globals: GLOBAL_EDIT }), p)).toBe("EDIT");
    expect(nivellProjecte(ctx({ globals: GLOBAL_VIEW }), p)).toBe("VIEW");
    expect(nivellProjecte(ctx({ id: "u2", globals: GLOBAL_EDIT }), p)).toBe("NONE");
  });

  it("membres: EDITOR edita només amb global EDIT; LECTOR sempre lectura", () => {
    const p = projecte({ membres: [{ userId: "u1", rol: "EDITOR" }, { userId: "u2", rol: "LECTOR" }] });
    expect(nivellProjecte(ctx({ globals: GLOBAL_EDIT }), p)).toBe("EDIT");
    expect(nivellProjecte(ctx({ globals: GLOBAL_VIEW }), p)).toBe("VIEW");
    expect(nivellProjecte(ctx({ id: "u2", globals: GLOBAL_EDIT }), p)).toBe("VIEW");
    // Un membre que ha perdut la secció global ja no hi entra
    expect(nivellProjecte(ctx({ globals: { altaveu: "NONE" } }), p)).toBe("NONE");
  });

  it("ORGANITZACIO: lectura amb altaveu.organitzacio ≥ VIEW", () => {
    const p = projecte({ visibilitat: "ORGANITZACIO" });
    expect(nivellProjecte(ctx({ globals: GLOBAL_EDIT }), p)).toBe("VIEW");
    expect(nivellProjecte(ctx({ globals: { altaveu: "EDIT", "altaveu.organitzacio": "NONE" } }), p)).toBe("NONE");
    // Un membre d'espai sense permís global no veu l'organització
    expect(nivellProjecte(ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), p)).toBe("NONE");
  });
});

describe("recursos", () => {
  it("un recurs d'un espai només el veuen els membres; PRIVAT només el propietari", () => {
    const r = { propietariId: "altre", espaiMunicipalId: E1, visibilitat: "ESPAI" };
    expect(nivellRecurs(ctx({ espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), r)).toBe("VIEW");
    expect(nivellRecurs(ctx({ globals: GLOBAL_EDIT, espais: [{ id: E2, slug: "b", altaveu: "EDIT" }] }), r)).toBe("NONE");
    expect(nivellRecurs(ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), { ...r, visibilitat: "PRIVAT" })).toBe("NONE");
  });

  it("la biblioteca lliure la pot veure tothom que entra a l'API, també un municipiOnly", () => {
    const r = { propietariId: null, espaiMunicipalId: null, visibilitat: "ORGANITZACIO", origenTipus: "BIBLIOTECA" };
    expect(nivellRecurs(ctx({ municipiOnly: true, espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), r)).toBe("VIEW");
    expect(nivellRecurs(ctx(), r)).toBe("NONE");
  });

  it("els filtres de Prisma no deixen veure res a qui no té accés", () => {
    expect(filtreProjectesVisibles(ctx())).toEqual({ id: { in: [] } });
    expect(filtreRecursosVisibles(ctx())).toEqual({ id: { in: [] } });
  });

  it("un municipiOnly només rep condicions sobre els seus espais (cap branca sense àmbit)", () => {
    const f = filtreProjectesVisibles(ctx({ municipiOnly: true, espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] })) as { OR: Array<Record<string, unknown>> };
    expect(f.OR).toHaveLength(1);
    expect(f.OR[0].espaiMunicipalId).toEqual({ in: [E1] });
  });

  it("amb global, la branca sense àmbit exigeix espaiMunicipalId null", () => {
    const f = filtreProjectesVisibles(ctx({ globals: GLOBAL_EDIT })) as { OR: Array<Record<string, unknown>> };
    expect(f.OR).toHaveLength(1);
    expect(f.OR[0].espaiMunicipalId).toBeNull();
  });
});

// ─── No-barreja d'àmbits ──────────────────────────────────────────────────────

describe("invariant de no-barreja", () => {
  it("rebutja recursos de dos municipis", () => {
    const r = comprovaAmbit(null, [E1, E2]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toEqual({ codi: "AMBIT_INCOMPATIBLE", espais: [E1, E2].sort() });
  });

  it("rebutja un recurs d'un altre espai que el del projecte", () => {
    expect(comprovaAmbit(E1, [null, E2]).ok).toBe(false);
  });

  it("un projecte sense àmbit adopta el del primer recurs municipal", () => {
    expect(comprovaAmbit(null, [null, E1, E1])).toEqual({ ok: true, espaiMunicipalId: E1, adopta: true });
    expect(comprovaAmbit(E1, [E1, null])).toEqual({ ok: true, espaiMunicipalId: E1, adopta: false });
    expect(comprovaAmbit(null, [null])).toEqual({ ok: true, espaiMunicipalId: null, adopta: false });
  });
});

// ─── Compartir, eliminar, visibilitats i creació ──────────────────────────────

describe("compartir i eliminar", () => {
  it("només el propietari amb accés d'edició pot compartir", () => {
    const p = projecte({ propietariId: "u1", espaiMunicipalId: E1, visibilitat: "ESPAI" });
    expect(potCompartir(ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), p)).toBe(true);
    // Propietari que ara només té lectura a l'espai
    expect(potCompartir(ctx({ espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), p)).toBe(false);
    // Un altre membre amb EDIT a l'espai: no
    expect(potCompartir(ctx({ id: "u2", espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), p)).toBe(false);
  });

  it("eliminar: propietari, o altaveu.eliminar de l'espai (no el global) si té àmbit", () => {
    const p = projecte({ espaiMunicipalId: E1, visibilitat: "ESPAI" });
    expect(potEliminarProjecte(ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] }), p)).toBe(false);
    expect(potEliminarProjecte(ctx({ espais: [{ id: E1, slug: "a", altaveu: "EDIT", eliminar: true }] }), p)).toBe(true);
    expect(potEliminarProjecte(ctx({ globals: { ...GLOBAL_EDIT, "altaveu.eliminar": "EDIT" }, espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), p)).toBe(false);
    // Sense àmbit: el global
    expect(potEliminarProjecte(ctx({ globals: { ...GLOBAL_EDIT, "altaveu.eliminar": "EDIT" } }), projecte({ visibilitat: "ORGANITZACIO" }))).toBe(true);
    // Qui no el veu no el pot eliminar
    expect(potEliminarProjecte(ctx({ globals: { ...GLOBAL_EDIT, "altaveu.eliminar": "EDIT" } }), projecte())).toBe(false);
  });

  it("visibilitats: ESPAI només amb àmbit; ORGANITZACIO només sense àmbit i amb EDIT", () => {
    expect(visibilitatsPermeses(ctx({ globals: GLOBAL_EDIT }), E1)).toEqual(["PRIVAT", "ESPAI"]);
    expect(visibilitatsPermeses(ctx({ globals: GLOBAL_EDIT }), null)).toEqual(["PRIVAT"]);
    expect(visibilitatsPermeses(ctx({ globals: { altaveu: "EDIT", "altaveu.organitzacio": "EDIT" } }), null)).toEqual(["PRIVAT", "ORGANITZACIO"]);
  });

  it("crear i importar", () => {
    const mo = ctx({ municipiOnly: true, espais: [{ id: E1, slug: "a", altaveu: "EDIT" }] });
    expect(potCrear(mo, E1)).toBe(true);
    expect(potCrear(mo, null)).toBe(false);
    expect(potImportar(mo, "YOUTUBE", E1)).toBe(false);
    expect(potImportar(mo, "PLE_MUNICIPAL", E1)).toBe(true);
    expect(potCrear(ctx({ espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), E1)).toBe(false);
  });

  it("marques i plantilles", () => {
    const c = ctx({ globals: GLOBAL_EDIT, espais: [{ id: E1, slug: "a", altaveu: "EDIT", marca: true }, { id: E2, slug: "b", altaveu: "EDIT" }] });
    expect(potGestionarMarca(c, E1)).toBe(true);
    expect(potGestionarMarca(c, E2)).toBe(false);
    expect(potGestionarMarca(c, null, true)).toBe(false);
    expect(potEditarPlantillaOMarca(c, { propietariId: "u1", espaiMunicipalId: null, global: false })).toBe(true);
    expect(potEditarPlantillaOMarca(c, { propietariId: "u2", espaiMunicipalId: null, global: false })).toBe(false);
    // Visibilitat: les d'un espai aliè, mai
    expect(esVisibleMarcaPlantilla(c, { propietariId: "x", espaiMunicipalId: "espai3", global: false })).toBe(false);
    expect(esVisibleMarcaPlantilla(c, { propietariId: "x", espaiMunicipalId: null, global: true })).toBe(true);
    expect(esVisibleMarcaPlantilla(ctx({ municipiOnly: true, espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] }), { propietariId: "x", espaiMunicipalId: null, global: true })).toBe(false);
  });
});

// ─── Capacitats de UI i muntatge acotat ───────────────────────────────────────

describe("UI i rutes del muntatge acotat", () => {
  it("potAltaveu: dins un espai, els permisos d'aquell espai", () => {
    const c = ctx({ globals: { ...GLOBAL_VIEW, "altaveu.youtube": "EDIT" }, espais: [{ id: E1, slug: "a", altaveu: "EDIT", marca: true }, { id: E2, slug: "b", altaveu: "VIEW" }] });
    expect(potAltaveu(c, E1)).toEqual({ crear: true, marca: true, youtube: true });
    expect(potAltaveu(c, E2)).toEqual({ crear: false, marca: false, youtube: true });
    expect(potAltaveu(c)).toEqual({ crear: true, marca: true, youtube: true });
  });

  it("espaiPerSlug només resol espais del context", () => {
    const c = ctx({ espais: [{ id: E1, slug: "a", altaveu: "VIEW" }] });
    expect(espaiPerSlug(c, "a")).toBe(E1);
    expect(espaiPerSlug(c, "b")).toBeNull();
    expect(espaiPerSlug(c, null)).toBeNull();
  });

  it("rutaAltaveu i hrefAltaveuMunicipi", () => {
    expect(rutaAltaveu(null, "/p/x")).toBe("/altaveu/p/x");
    expect(rutaAltaveu({ espai: { slug: "a", nom: "A" }, arrel: "/municipi/a/altaveu" }, "/p/x")).toBe("/municipi/a/altaveu/p/x");
    expect(rutaAltaveu({ espai: { slug: "a", nom: "A" }, arrel: "/altaveu" }, "")).toBe("/altaveu");
    expect(hrefAltaveuMunicipi("a", false, false)).toBe("/altaveu?ambit=mun:a");
    expect(hrefAltaveuMunicipi("a", true, false)).toBe("/municipi/a/altaveu");
    expect(hrefAltaveuMunicipi("a", false, true)).toBe("/altaveu");
    expect(esRutaEditorAltaveu("/municipi/a/altaveu/p/x", "/municipi/a/altaveu")).toBe(true);
    expect(esRutaEditorAltaveu("/altaveu/mitjans", "/altaveu")).toBe(false);
    expect(rutaRelativaAltaveu("/altaveu", "/altaveu")).toBe("/");
  });

  it("urlProjecte: municipiOnly pel muntatge de l'espai", () => {
    const p = { id: "p1", espaiMunicipal: { slug: "a" } };
    expect(urlProjecte(p, { municipiOnly: true })).toBe("/municipi/a/altaveu/p/p1");
    expect(urlProjecte(p, { municipiOnly: false })).toBe("/altaveu/p/p1");
    expect(urlProjecte({ id: "p1", espaiMunicipal: null }, { municipiOnly: true })).toBe("/altaveu/p/p1");
  });
});
