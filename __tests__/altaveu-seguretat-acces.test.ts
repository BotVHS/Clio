/**
 * Altaveu — regressions de seguretat d'ACCÉS (docs/altaveu/revisio-seguretat.md):
 *  S1 plantilles amb recursos aliens (IDOR via «nou projecte des de plantilla»);
 *  S2 exportacions diferides (`exportarEnLlest`) sense aprovació G2 / amb proposta pendent;
 *  S6 actius (fonts, Lottie) d'un altre municipi al render.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  videoRecurs: { findMany: vi.fn(), count: vi.fn() },
  videoProjecte: { findUnique: vi.fn(), updateMany: vi.fn() },
  videoConfiguracio: { findUnique: vi.fn(), findFirst: vi.fn() },
  videoExport: { create: vi.fn() },
  videoActiu: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));
const cua = vi.hoisted(() => ({ encuarRender: vi.fn(async () => undefined), posicionsCua: vi.fn(async () => new Map()), abortar: vi.fn(), encuarPreparacio: vi.fn() }));
vi.mock("@/lib/altaveu/cua", () => cua);
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({ carregarConsistori: vi.fn(), dataPleDe: vi.fn(), regidorsContext: vi.fn(() => []), regidorsRetol: vi.fn(() => []), segmentsContext: vi.fn() }));

import { construeixContext } from "@/lib/altaveu/acces";
import { fullMunicipiPermisos } from "@/lib/municipi-permissions";
import { edicioPerDefecte, nouClipVideo, type Edicio } from "@/lib/altaveu/edicio";
import { encuaExportarEnLlest, validaEdicioPlantilla } from "@/lib/altaveu/db";
import { preparaActiusRender } from "@/lib/altaveu/grafics/actius-server";

const ctx = () => construeixContext({ id: "u1", role: "USER" as never, municipiOnly: false }, { altaveu: "EDIT" }, [{ id: "espaiA", slug: "a", permisos: fullMunicipiPermisos() }]);

function edicioAmbRecurs(recursId: string): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
  const principal = e.pistes.find((p) => p.tipus === "video") ?? e.pistes[0];
  (principal.clips as unknown[]).push(nouClipVideo(recursId, 0, 2));
  return e;
}

beforeEach(() => vi.clearAllMocks());

describe("S1 · plantilles: només mitjans visibles", () => {
  it("rebutja una plantilla pròpia que referencia un recurs privat d'un altre usuari", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "alie", espaiMunicipalId: null }]);
    db.videoRecurs.count.mockResolvedValue(0);
    const r = await validaEdicioPlantilla(ctx(), edicioAmbRecurs("alie"), null, false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(422);
    // el filtre de visibilitat s'aplica a la consulta
    expect(JSON.stringify(db.videoRecurs.count.mock.calls[0][0])).toContain("OR");
  });
  it("accepta els recursos visibles i els que ja eren a la plantilla", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "propi", espaiMunicipalId: null }]);
    db.videoRecurs.count.mockResolvedValue(1);
    expect((await validaEdicioPlantilla(ctx(), edicioAmbRecurs("propi"), null, false)).ok).toBe(true);
    db.videoRecurs.count.mockClear();
    expect((await validaEdicioPlantilla(ctx(), edicioAmbRecurs("propi"), null, false, ["propi"])).ok).toBe(true);
    expect(db.videoRecurs.count).not.toHaveBeenCalled();
  });
});

describe("S2 · exportacions diferides i aprovació", () => {
  const base = {
    id: "p1",
    edicio: edicioPerDefecte({ tipus: "buit", format: "9:16" }),
    formatPrincipal: "9:16",
    exportarEnLlest: [{ format: "9:16", preset: "web" }],
    propietariId: "u1",
    editorId: "u1",
    espaiMunicipalId: "espaiA",
    estat: "ESBORRANY",
    revisio: 3,
    aprovatRevisio: null,
    propostaEstat: null,
    recursos: [],
  };
  beforeEach(() => {
    db.videoProjecte.updateMany.mockResolvedValue({ count: 1 });
    db.videoExport.create.mockResolvedValue({ id: "e1" });
  });
  it("no exporta si l'espai exigeix aprovació i el projecte no està aprovat", async () => {
    db.videoProjecte.findUnique.mockResolvedValue(base);
    db.videoConfiguracio.findUnique.mockResolvedValue({ exigirAprovacio: true });
    expect(await encuaExportarEnLlest("p1")).toEqual([]);
    expect(db.videoExport.create).not.toHaveBeenCalled();
  });
  it("no exporta una proposta MCP pendent", async () => {
    db.videoProjecte.findUnique.mockResolvedValue({ ...base, propostaEstat: "PENDENT" });
    db.videoConfiguracio.findUnique.mockResolvedValue({ exigirAprovacio: false });
    expect(await encuaExportarEnLlest("p1")).toEqual([]);
    expect(db.videoExport.create).not.toHaveBeenCalled();
  });
  it("exporta si està aprovat a la revisió actual", async () => {
    db.videoProjecte.findUnique.mockResolvedValue({ ...base, estat: "APROVAT", aprovatRevisio: 3 });
    db.videoConfiguracio.findUnique.mockResolvedValue({ exigirAprovacio: true });
    expect(await encuaExportarEnLlest("p1")).toEqual(["e1"]);
  });
});

describe("S6 · actius pujats al render: mai d'un altre municipi", () => {
  it("filtra per l'àmbit del projecte", async () => {
    db.videoActiu.findMany.mockResolvedValue([]);
    const e = { pistes: [{ clips: [{ estil: { fontActiu: "fontAliena" } }] }] };
    await preparaActiusRender(e, null, "/tmp/clio-test", null, { espaiMunicipalId: "espaiA" });
    const where = db.videoActiu.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ espaiMunicipalId: null }, { espaiMunicipalId: "espaiA" }]);
    await preparaActiusRender(e, null, "/tmp/clio-test", null, { espaiMunicipalId: null });
    expect(db.videoActiu.findMany.mock.calls[1][0].where.OR).toEqual([{ espaiMunicipalId: null }]);
  });
});
