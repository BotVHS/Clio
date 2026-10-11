/**
 * Altaveu — regressió dels pendents de docs/altaveu/revisio-bugs.md: lot de les
 * exportacions diferides, procedència de les seqüències niades, ordre efectes GL →
 * pre-renders, lease de la represa de la cua i retenció dels recursos de marca.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { edicioPerDefecte, nouClipVideo, type Clip, type Edicio, type PistaVideo } from "@/lib/altaveu/edicio";
import { trossosProcedencia, type RecursProcedencia } from "@/lib/altaveu/render/procedencia";

const st = vi.hoisted(() => ({
  projecte: null as Record<string, unknown> | null,
  exportsCreats: [] as Array<Record<string, unknown>>,
  exps: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ where: Record<string, unknown>; data: Record<string, unknown> }>,
  recursosVells: [] as Array<Record<string, unknown>>,
  recursUpdates: [] as Array<{ where: Record<string, unknown>; data: Record<string, unknown> }>,
  marques: [] as Array<{ dades: unknown }>,
  encuats: [] as string[],
  ordre: [] as string[],
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/redis", () => ({ createQueueConnection: () => null }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (r: string) => `/tmp/altaveu-test-inexistent/${r}` }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    videoProjecte: { findUnique: vi.fn(async () => st.projecte), updateMany: vi.fn(async () => ({ count: 1 })), findMany: vi.fn(async () => []) },
    videoConfiguracio: { findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => null) },
    videoExport: {
      create: vi.fn(async (a: { data: Record<string, unknown> }) => {
        st.exportsCreats.push(a.data);
        return { id: `e${st.exportsCreats.length}` };
      }),
      findMany: vi.fn(async () => st.exps),
      findUnique: vi.fn(async () => ({ tipus: "FINAL" })),
      updateMany: vi.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        st.updates.push(a);
        return { count: 1 };
      }),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    videoRecurs: {
      findMany: vi.fn(async (a: { where: Record<string, unknown> }) => ("estat" in a.where && a.where.estat === "LLEST" ? st.recursosVells : [])),
      updateMany: vi.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        st.recursUpdates.push(a);
        return { count: 1 };
      }),
    },
    videoMarca: { findMany: vi.fn(async () => st.marques) },
  },
}));
vi.mock("@/lib/altaveu/render/feina", () => ({
  renderitzarExport: vi.fn(async (id: string) => void st.encuats.push(`render:${id}`)),
  esborrarFitxersExport: vi.fn(async () => undefined),
}));

function clip(id: string, inici: number, dur: number, extra: Partial<Clip> = {}): Clip {
  return { ...nouClipVideo("rv", 0, dur), id, inici, ...extra } as Clip;
}

// ─── Lot de les exportacions diferides ────────────────────────────────────────

describe("exportarEnLlest conserva el lot (F10)", () => {
  it("encuaExportarEnLlest crea les exportacions amb el lotId desat", async () => {
    vi.doMock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(async () => undefined), abortar: vi.fn() }));
    const { encuaExportarEnLlest } = await import("@/lib/altaveu/db");
    st.exportsCreats = [];
    st.projecte = {
      id: "p1", edicio: edicioPerDefecte({ tipus: "buit", format: "9:16" }), formatPrincipal: "9:16", propietariId: "u1", editorId: "u1", espaiMunicipalId: null,
      estat: "ESBORRANY", revisio: 1, aprovatRevisio: null, propostaEstat: null, recursos: [],
      exportarEnLlest: [{ format: "9:16", preset: "web", lotId: "lot_abc" }, { format: "1:1", preset: "web", lotId: "lot_abc" }, { format: "16:9", preset: "web" }],
    };
    await encuaExportarEnLlest("p1");
    vi.doUnmock("@/lib/altaveu/cua");
    expect(st.exportsCreats.map((x) => x.lotId)).toEqual(["lot_abc", "lot_abc", undefined]);
  });
});

// ─── Procedència de les seqüències niades ─────────────────────────────────────

describe("procedència (G6) — recorre les seqüències niades", () => {
  it("els clips de dins d'una seqüència surten amb el temps de la sortida i el de l'origen", () => {
    const e: Edicio = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    const pista = e.pistes[0] as PistaVideo;
    // Seqüència niada: clip del recurs «ple» de 0 a 10 s (origen 100..110)
    const interior = { ...pista, id: "pi", clips: [{ ...nouClipVideo("ple", 100, 110), id: "in", inici: 0 }] };
    const seqClip = { ...nouClipVideo(null, 2, 6), tipus: "sequencia", sequenciaId: "sq", id: "sc", inici: 5 } as unknown as Clip;
    pista.clips = [clip("a", 0, 5, { recursId: "ple", entrada: 0, sortida: 5 } as never), seqClip] as never;
    const ed = { ...e, sequencies: [{ id: "sq", nom: "S", tipus: "niada", pistes: [interior], transicions: [] }] } as unknown as Edicio;
    const recursos = new Map<string, RecursProcedencia>([["ple", { id: "ple", tipus: "VIDEO", nom: "Ple", origenTipus: "PLE_MUNICIPAL", origenRef: null, origenMeta: { titol: "Ple" } }]]);
    const t = trossosProcedencia(ed, recursos);
    expect(t).toHaveLength(2);
    // el clip de la seqüència mostra la seqüència de 2 a 6 s → sortida 5..9, origen 102..106
    expect(t[1]).toMatchObject({ inici: 5, fi: 9, origenInici: 102, origenFi: 106, recursId: "ple" });
  });
});

// ─── Ordre efectes GL → pre-renders → finestres ──────────────────────────────

describe("preparaRenderGl — els pre-renders veuen els clips re-apuntats per l'efecte GL", () => {
  it("crida `prerenders` amb l'edició que retorna preparaEfectesGl", async () => {
    vi.resetModules();
    vi.doMock("@/lib/altaveu/render/efectes-gl", () => ({
      preparaEfectesGl: vi.fn(async (e: Edicio) => {
        st.ordre.push("efectes");
        return { ...e, marcaGl: true };
      }),
    }));
    const { preparaRenderGl } = await import("@/lib/altaveu/render/finestres-gl");
    st.ordre = [];
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0] as PistaVideo).clips = [clip("a", 0, 3)] as never;
    const metes = new Map([["rv", { id: "rv", tipus: "VIDEO", amplada: 1280, alcada: 720, fps: 30, fitxerOffset: 0, origenInici: null, origenFi: null, durada: 10 }]]) as never;
    let vista: unknown = null;
    const entorn = { fitxer: () => "/tmp/altaveu-test-inexistent.mp4", teAudio: () => true, fitxerAdhesiu: () => null, lutsDir: "/tmp", fontsDir: null, dirTmp: "/tmp/x" } as never;
    const res = await preparaRenderGl(e, metes, entorn, { format: "9:16", escala: 1, marca: null, dirTmp: "/tmp/altaveu-test-gl", prerenders: async (x) => {
      st.ordre.push("prerenders");
      vista = x;
    } });
    vi.doUnmock("@/lib/altaveu/render/efectes-gl");
    expect(st.ordre).toEqual(["efectes", "prerenders"]);
    expect((vista as { marcaGl?: boolean }).marcaGl).toBe(true);
    expect(res).toBe(vista);
  }, 60_000);
});

// ─── Lease de la represa ──────────────────────────────────────────────────────

describe("represa de la cua — lease per procés", () => {
  beforeEach(() => {
    st.updates = [];
    st.encuats = [];
  });
  it("leaseAlie", async () => {
    const { leaseAlie, PROCES_ID } = await import("@/lib/altaveu/cua");
    const ara = new Date("2026-01-01T00:00:00Z");
    const futur = new Date(ara.getTime() + 60_000);
    const passat = new Date(ara.getTime() - 1);
    expect(leaseAlie({ procesId: "altre", leaseFins: futur }, ara)).toBe(true);
    expect(leaseAlie({ procesId: "altre", leaseFins: passat }, ara)).toBe(false);
    expect(leaseAlie({ procesId: PROCES_ID, leaseFins: futur }, ara)).toBe(false);
    expect(leaseAlie({ procesId: null, leaseFins: null }, ara)).toBe(false);
  });
  it("recuperarAltaveu no toca els renders amb lease vigent d'un altre procés", async () => {
    const { recuperarAltaveu } = await import("@/lib/altaveu/cua");
    const futur = new Date(Date.now() + 60_000);
    st.exps = [
      { id: "viu", intents: 0, procesId: "altre:1", leaseFins: futur },
      { id: "mort", intents: 0, procesId: "altre:2", leaseFins: new Date(Date.now() - 5_000) },
    ];
    await recuperarAltaveu();
    const tocats = st.updates.filter((u) => u.data.estat === "PENDENT").map((u) => u.where.id);
    expect(tocats).toEqual(["mort"]);
    // el render «mort» s'ha tornat a executar (cua en memòria) i el «viu» no
    await new Promise((r) => setTimeout(r, 20));
    expect(st.encuats).toContain("render:mort");
    expect(st.encuats).not.toContain("render:viu");
    // el render pren i allibera el lease d'aquest procés
    expect(st.updates.some((u) => u.where.id === "mort" && typeof u.data.procesId === "string")).toBe(true);
    expect(st.updates.some((u) => u.where.id === "mort" && u.data.procesId === null && u.data.leaseFins === null)).toBe(true);
  });
});

// ─── Retenció: recursos de marca en ús ────────────────────────────────────────

describe("retenció — els recursos de marca no s'arxiven", () => {
  it("netejarAltaveu salta el logo/intro d'una marca i en renova usatAt", async () => {
    const { netejarAltaveu, recursosDeMarques } = await import("@/lib/altaveu/cua");
    st.marques = [{ dades: { logoRecursId: "logo", introRecursId: "intro", outroRecursId: null } }, { dades: null }];
    expect(Array.from(await recursosDeMarques()).sort()).toEqual(["intro", "logo"]);
    st.recursUpdates = [];
    st.exps = [];
    st.recursosVells = [
      { id: "logo", projectes: [] },
      { id: "intro", projectes: [] },
      { id: "vell", projectes: [] },
    ];
    const r = await netejarAltaveu();
    expect(r.arxivats).toBe(1);
    const arxivats = st.recursUpdates.filter((u) => u.data.estat === "ARXIVAT").map((u) => u.where.id);
    expect(arxivats).toEqual(["vell"]);
    const renovats = st.recursUpdates.find((u) => "usatAt" in u.data);
    expect(renovats?.where).toEqual({ id: { in: ["logo", "intro"] } });
  });
});
