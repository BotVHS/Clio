/**
 * Altaveu — regressions de seguretat (2a tanda, docs/altaveu/revisio-seguretat.md):
 *  S6b LUT pròpies d'un altre municipi al render; S11 «desar com a plantilla» amb
 *  recursos aliens; S12 transcripcions de plens sense el permís municipal `plens`;
 *  S13 logo de la marca llegit a través del projecte; S14 IP dels límits de freqüència.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  videoActiu: { findMany: vi.fn() },
  videoRecurs: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
  videoProjecte: { findFirst: vi.fn() },
  videoProjecteRecurs: { count: vi.fn() },
  municipiMembre: { findMany: vi.fn() },
  municipiPle: { findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", role: "USER" } })) }));
vi.mock("@/lib/permissions", () => ({ getEffectivePermissions: vi.fn(async () => ({ altaveu: "EDIT" })) }));
vi.mock("@/lib/municipi-access", async (orig) => ({
  ...(await orig<typeof import("@/lib/municipi-access")>()),
  currentMunicipiUser: vi.fn(async () => ({ id: "u1", role: "USER", municipiOnly: false })),
}));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));
vi.mock("@/lib/altaveu/cua", () => ({ encuarRender: vi.fn(), posicionsCua: vi.fn(async () => new Map()), abortar: vi.fn(), encuarPreparacio: vi.fn() }));

import { construeixContext, filtreTranscripcionsVisibles, potVeurePlens, requireRecurs, transcripcioVisible } from "@/lib/altaveu/acces";
import { fullMunicipiPermisos } from "@/lib/municipi-permissions";
import { netejaLutsAlienes } from "@/lib/altaveu/grafics/actius-server";
import { edicioAmbRanures, recursosNoCompartibles, validaLogoMarca } from "@/lib/altaveu/db";
import { edicioPerDefecte, nouClipVideo, recursosDe } from "@/lib/altaveu/edicio";
import { fontPleMunicipal } from "@/lib/altaveu/fonts/ple-municipal";
import { contextOperacions } from "@/lib/altaveu/mcp/servidor";
import { ipClientLimit } from "@/lib/rate-limit";

const ambPlens = fullMunicipiPermisos();
const sensePlens = { ...fullMunicipiPermisos(), plens: "NONE" } as ReturnType<typeof fullMunicipiPermisos>;
const ctx = (plens = true) =>
  construeixContext({ id: "u1", role: "USER" as never, municipiOnly: false }, { altaveu: "EDIT" }, [{ id: "espaiA", slug: "a", permisos: plens ? ambPlens : sensePlens }]);

beforeEach(() => vi.clearAllMocks());

describe("S6b · LUT pròpies al render", () => {
  it("buida les LUT que no són de l'àmbit del projecte", async () => {
    db.videoActiu.findMany.mockResolvedValue([{ id: "lutA" }]);
    const ed = { pistes: [{ clips: [{ efectes: [{ id: "f1", efecte: "lut-propia", params: { actiu: "lutA" } }, { id: "f2", efecte: "lut-propia", params: { actiu: "lutB" } }] }] }] };
    expect(await netejaLutsAlienes([ed, null], { espaiMunicipalId: "espaiA" })).toBe(1);
    const efs = ed.pistes[0].clips[0].efectes;
    expect(efs[0].params.actiu).toBe("lutA");
    expect(efs[1].params.actiu).toBe("");
    expect(db.videoActiu.findMany.mock.calls[0][0].where.OR).toEqual([{ espaiMunicipalId: null }, { espaiMunicipalId: "espaiA" }]);
  });
});

describe("S11 · desar com a plantilla", () => {
  it("global: els recursos d'altres usuaris es converteixen en ranures buides", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "propi" }]);
    const fora = await recursosNoCompartibles(ctx(), ["propi", "dAltri"], true);
    expect(fora).toEqual(["dAltri"]);
    expect(JSON.stringify(db.videoRecurs.findMany.mock.calls[0][0].where)).toContain("propietariId");
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0].clips as unknown[]).push(nouClipVideo("propi", 0, 2), nouClipVideo("dAltri", 0, 2));
    const nova = edicioAmbRanures(e, fora);
    expect(recursosDe(nova)).toEqual(["propi"]);
    expect((nova.pistes[0].clips as Array<{ ranura?: string | null }>).some((c) => c.ranura)).toBe(true);
  });
  it("no global: només els visibles per l'usuari", async () => {
    db.videoRecurs.findMany.mockResolvedValue([]);
    expect(await recursosNoCompartibles(ctx(), ["privatDAltri"], false)).toEqual(["privatDAltri"]);
  });
});

describe("S12 · transcripcions de plens i permís `plens`", () => {
  it("el context recull el permís municipal", () => {
    expect(potVeurePlens(ctx(true), "espaiA")).toBe(true);
    expect(potVeurePlens(ctx(false), "espaiA")).toBe(false);
    expect(transcripcioVisible(ctx(false), { origenTipus: "PLE_MUNICIPAL", espaiMunicipalId: "espaiA" })).toBe(false);
    expect(transcripcioVisible(ctx(false), { origenTipus: "PUJADA", espaiMunicipalId: "espaiA" })).toBe(true);
    expect(filtreTranscripcionsVisibles(ctx(false))).toEqual({ NOT: { origenTipus: "PLE_MUNICIPAL", espaiMunicipalId: { in: ["espaiA"] } } });
    expect(filtreTranscripcionsVisibles(ctx(true))).toEqual({});
  });
  it("no es pot importar un tall de ple sense `plens`", async () => {
    await expect(fontPleMunicipal.resol(ctx(false), { tipus: "PLE_MUNICIPAL", slug: "a", pleId: "p1", inici: 0, fi: 30 })).rejects.toThrow(/plens/);
    expect(db.municipiPle.findFirst).not.toHaveBeenCalled();
  });
  it("l'MCP no rep la transcripció dels plens", async () => {
    const row = { id: "r1", nom: "Tall", tipus: "VIDEO", estat: "LLEST", origenTipus: "PLE_MUNICIPAL", origenInici: 0, origenFi: 10, fitxerOffset: 0, fitxerRevisio: 0, durada: 10, amplada: null, alcada: null, espaiMunicipalId: "espaiA", pleId: null, transcripcio: [{ start: 0, end: 2, text: "secret", speaker: null }], parla: null, onaPath: null };
    expect((await contextOperacions([row] as never, { ctx: ctx(false) })).transcripcions.r1).toBeUndefined();
    expect((await contextOperacions([row] as never, { ctx: ctx(true) })).transcripcions.r1).toBeDefined();
  });
});

describe("S13 · logo de la marca a través del projecte", () => {
  beforeEach(() => {
    db.municipiMembre.findMany.mockResolvedValue([]);
    db.videoProjecte.findFirst.mockResolvedValue({ id: "p1", propietariId: "u1", espaiMunicipalId: null, visibilitat: "PRIVAT", membres: [] });
    db.videoProjecteRecurs.count.mockResolvedValue(0);
  });
  it("no dona accés al logo d'un altre municipi", async () => {
    db.videoRecurs.findUnique.mockResolvedValue({ id: "logoAlie", propietariId: "u2", espaiMunicipalId: "espaiB", visibilitat: "ESPAI", origenTipus: "PUJADA" });
    const r = await requireRecurs("logoAlie", "VIEW", { projecteId: "p1" });
    expect(r.ok).toBe(false);
  });
  it("sí al logo sense àmbit de la marca del projecte", async () => {
    db.videoRecurs.findUnique.mockResolvedValue({ id: "logo", propietariId: "u2", espaiMunicipalId: null, visibilitat: "PRIVAT", origenTipus: "PUJADA" });
    const r = await requireRecurs("logo", "VIEW", { projecteId: "p1" });
    expect(r.ok && r.viaProjecte).toBe(true);
  });
  it("en desar la marca, el logo ha de ser una imatge visible de l'àmbit", async () => {
    db.videoRecurs.count.mockResolvedValue(0);
    expect(await validaLogoMarca(ctx(), { logoRecursId: "privatDAltri" }, null)).toMatch(/logo/);
    expect(await validaLogoMarca(ctx(), { logoRecursId: "jaHiEra" }, null, "jaHiEra")).toBeNull();
    db.videoRecurs.count.mockResolvedValue(1);
    expect(await validaLogoMarca(ctx(), { logoRecursId: "propi" }, "espaiA")).toBeNull();
    expect(JSON.stringify(db.videoRecurs.count.mock.calls[1][0].where)).toContain("IMATGE");
  });
});

describe("S14 · IP dels límits de freqüència", () => {
  const h = (x: Record<string, string>) => ({ headers: new Headers(x) });
  it("només confia en les capçaleres de proxy si s'ha configurat", () => {
    const req = h({ "x-real-ip": "10.0.0.5", "x-forwarded-for": "6.6.6.6, 10.0.0.5" });
    expect(ipClientLimit(req, undefined)).toBeNull();
    expect(ipClientLimit(req, "x-real-ip")).toBe("10.0.0.5");
    expect(ipClientLimit(req, "x-forwarded-for")).toBe("10.0.0.5");
    expect(ipClientLimit(h({ "x-real-ip": "no és una ip" }), "x-real-ip")).toBeNull();
  });
});
