import { beforeEach, describe, expect, it, vi } from "vitest";

// ─── Mocks (BD i mòduls de servidor) ──────────────────────────────────────────

const db = vi.hoisted(() => ({
  municipiPle: { findFirst: vi.fn(), findUnique: vi.fn() },
  municipiRegidor: { findMany: vi.fn(async () => []) },
  municipiGrup: { findMany: vi.fn(async () => []) },
  municipiPleParaules: { findUnique: vi.fn(async () => null) },
  videoRecurs: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), aggregate: vi.fn() },
  videoProjecte: { findUnique: vi.fn(), update: vi.fn() },
  videoProjecteRecurs: { upsert: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
const cua = vi.hoisted(() => ({ encuarPreparacio: vi.fn(async () => undefined), encuarRender: vi.fn(), abortar: vi.fn(), posicionsCua: vi.fn(async () => new Map()) }));
vi.mock("@/lib/altaveu/cua", () => cua);
vi.mock("@/lib/drive-access", () => ({ getNodeAccess: vi.fn(), filterViewableIds: vi.fn(), getSharedSubtreeIds: vi.fn() }));
vi.mock("@/lib/parlament-espai-access", () => ({ getParlamentAccess: vi.fn(), canEnterParlament: vi.fn(), potSobreOrgan: vi.fn() }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (p: string) => `/tmp/clio-test/${p}` }));
vi.mock("@/lib/municipi-plens-pipeline", () => ({ runYtdlp: vi.fn(), ytdlpBaseArgs: () => [] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { construeixContext } from "@/lib/altaveu/acces";
import { fullMunicipiPermisos } from "@/lib/municipi-permissions";
import { decideixTros, hashOrigen, nomNet, tipusDeFitxer, type Tros } from "@/lib/altaveu/fonts/comu";
import { fontPleMunicipal, regidorPrincipal } from "@/lib/altaveu/fonts/ple-municipal";
import { tempsDeEnllac, youtubeIdDe } from "@/lib/altaveu/fonts/youtube";
import { crearRecurs, demanaAmpliacio, ErrorFont, BIBLIOTECA } from "@/lib/altaveu/fonts";
import { validaPujada } from "@/lib/altaveu/preparacio/pujades";
import type { SegmentContext } from "@/lib/altaveu/base";

const ESPAI = "espai1";
function ctx(nivell: "VIEW" | "EDIT" = "EDIT", extra: { youtube?: boolean } = {}) {
  const permisos = fullMunicipiPermisos();
  (permisos as Record<string, string>).altaveu = nivell;
  return construeixContext(
    { id: "u1", role: "USER" as never, municipiOnly: false },
    { altaveu: "EDIT", "altaveu.youtube": extra.youtube ? "EDIT" : "NONE", "drive.exportar": "VIEW" },
    [{ id: ESPAI, slug: "vic", permisos }],
  );
}

const PLE = { id: "ple1", espaiId: ESPAI, youtubeUrl: "https://www.youtube.com/watch?v=abcdefghijk", youtubeId: "abcdefghijk", titol: "Ple ordinari", dataPle: new Date("2026-09-24T00:00:00Z"), periodeAny: null, periodeMes: null, duradaSegons: 7200 };

beforeEach(() => {
  vi.clearAllMocks();
  db.municipiPle.findFirst.mockResolvedValue(PLE);
  db.videoRecurs.findMany.mockResolvedValue([]);
  db.videoRecurs.aggregate.mockResolvedValue({ _sum: { mida: null } });
  db.videoRecurs.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "nou", intents: 0, espaiMunicipalId: ESPAI, ...data }));
});

// ─── Purs ─────────────────────────────────────────────────────────────────────

describe("decideixTros (reutilització de trossos de ple)", () => {
  const op = { marge: 60, maxTros: 1800 };
  const tros = (id: string, inici: number, fi: number, estat = "LLEST"): Tros => ({ id, estat, origenInici: inici, origenFi: fi });

  it("reutilitza un tros que cobreix el tall", () => {
    expect(decideixTros([tros("a", 900, 1200)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op)).toEqual({ tipus: "reutilitza", id: "a" });
  });
  it("prefereix un tros LLEST a un de pendent", () => {
    const d = decideixTros([tros("p", 900, 1300, "PENDENT"), tros("l", 950, 1150)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op);
    expect(d).toEqual({ tipus: "reutilitza", id: "l" });
  });
  it("amplia un tros que se solapa (unió de l'interval)", () => {
    expect(decideixTros([tros("a", 900, 1050)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op)).toEqual({ tipus: "amplia", id: "a", inici: 900, fi: 1160 });
  });
  it("amplia un tros proper (forat < marge) però no un de llunyà", () => {
    expect(decideixTros([tros("a", 800, 900)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op).tipus).toBe("amplia");
    expect(decideixTros([tros("a", 100, 200)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op)).toEqual({ tipus: "crea" });
  });
  it("no amplia si el tros resultant supera el màxim", () => {
    expect(decideixTros([tros("a", 0, 1000)], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, { marge: 60, maxTros: 1000 })).toEqual({ tipus: "crea" });
  });
  it("no toca trossos en curs de descàrrega ni amb error", () => {
    expect(decideixTros([tros("a", 900, 1050, "DESCARREGANT"), tros("b", 0, 7200, "ERROR")], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op)).toEqual({ tipus: "crea" });
    // però un tros en curs que ja cobreix el tall sí que serveix
    expect(decideixTros([tros("a", 900, 1200, "DESCARREGANT")], { inici: 1000, fi: 1100 }, { inici: 940, fi: 1160 }, op)).toEqual({ tipus: "reutilitza", id: "a" });
  });
});

describe("utilitats de fonts", () => {
  it("hashOrigen és estable i depèn de l'interval", () => {
    expect(hashOrigen("PLE_MUNICIPAL", "p", 1, 2)).toBe(hashOrigen("PLE_MUNICIPAL", "p", 1.0001, 2));
    expect(hashOrigen("PLE_MUNICIPAL", "p", 1, 2)).not.toBe(hashOrigen("PLE_MUNICIPAL", "p", 1, 3));
  });
  it("tipusDeFitxer per MIME i extensió", () => {
    expect(tipusDeFitxer("video/quicktime", "a.mov")).toBe("VIDEO");
    expect(tipusDeFitxer("audio/webm;codecs=opus", "gravacio.webm")).toBe("AUDIO");
    expect(tipusDeFitxer("", "foto.HEIC")).toBe("IMATGE");
    expect(tipusDeFitxer("application/pdf", "doc.pdf")).toBeNull();
  });
  it("nomNet treu camins i controls", () => {
    expect(nomNet("../a/b\u0000c.mp4")).toBe(".. a bc.mp4");
    expect(nomNet("   ")).toBe("Recurs");
  });
  it("youtubeIdDe i tempsDeEnllac", () => {
    expect(youtubeIdDe("https://youtu.be/abcdefghijk?t=30")).toBe("abcdefghijk");
    expect(youtubeIdDe("youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeIdDe("https://www.youtube.com/watch?v=abcdefghijk&list=x")).toBe("abcdefghijk");
    expect(youtubeIdDe("https://vimeo.com/123")).toBeNull();
    expect(tempsDeEnllac("https://youtu.be/abcdefghijk?t=1m30s")).toBe(90);
    expect(tempsDeEnllac("https://youtu.be/abcdefghijk?t=42")).toBe(42);
  });
  it("validaPujada: tipus, mida i gravacions", () => {
    expect(() => validaPujada({ nom: "a.mp4", mime: "video/mp4", mida: 10 }, 100)).not.toThrow();
    expect(() => validaPujada({ nom: "a.mp4", mime: "video/mp4", mida: 1000 }, 100)).toThrow(ErrorFont);
    expect(() => validaPujada({ nom: "a.exe", mime: "application/octet-stream", mida: 10 }, 100)).toThrow(/Format no admès/);
    expect(() => validaPujada({ nom: "g.mp4", mime: "video/mp4", mida: 10, rol: "GRAVACIO" }, 100)).toThrow(/àudio/);
    expect(() => validaPujada({ nom: "g.webm", mime: "audio/webm;codecs=opus", mida: 10, rol: "GRAVACIO" }, 100)).not.toThrow();
  });
  it("regidorPrincipal: qui parla més estona dins l'interval", () => {
    const s = (start: number, end: number, regidorId: string | null): SegmentContext => ({ idx: 0, start, end, text: "x", speaker: null, regidorId });
    expect(regidorPrincipal([s(0, 10, "a"), s(10, 30, "b"), s(30, 35, "a")], 0, 40)).toBe("b");
    expect(regidorPrincipal([s(0, 10, "a"), s(10, 30, "b")], 0, 12)).toBe("a");
  });
  it("biblioteca: sons CC0 i formes, amb claus úniques", () => {
    const claus = BIBLIOTECA.map((b) => b.clau);
    expect(new Set(claus).size).toBe(claus.length);
    expect(BIBLIOTECA.filter((b) => b.tipus === "AUDIO").length).toBeGreaterThanOrEqual(4);
    expect(BIBLIOTECA.every((b) => b.fitxer.startsWith("/altaveu/"))).toBe(true);
  });
});

// ─── Resolució del ple municipal ──────────────────────────────────────────────

describe("fontPleMunicipal.resol", () => {
  it("crea un recurs nou amb tall ± marge, àmbit de l'espai i visibilitat ESPAI", async () => {
    const r = await fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 });
    expect("crear" in r).toBe(true);
    if (!("crear" in r)) return;
    expect(r.crear).toMatchObject({
      tipus: "VIDEO",
      origenTipus: "PLE_MUNICIPAL",
      origenRef: "ple1",
      origenInici: 940,
      origenFi: 1120,
      fitxerOffset: 940,
      visibilitat: "ESPAI",
      espaiMunicipal: { connect: { id: ESPAI } },
    });
    expect(r.crear.hashOrigen).toBe(hashOrigen("PLE_MUNICIPAL", "ple1", 940, 1120));
    expect((r.crear.origenMeta as Record<string, unknown>).youtubeId).toBe("abcdefghijk");
  });
  it("limita l'interval a la durada del ple", async () => {
    const r = await fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 7150, fi: 7300 });
    expect("crear" in r && r.crear.origenFi).toBe(7200);
  });
  it("reutilitza un tros existent de l'espai que cobreix el tall", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "t1", estat: "LLEST", origenInici: 900, origenFi: 1200 }]);
    const r = await fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 });
    expect(r).toEqual({ reutilitza: "t1" });
    const where = db.videoRecurs.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ pleId: "ple1", espaiMunicipalId: ESPAI });
  });
  it("demana ampliar un tros que se solapa", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "t1", estat: "LLEST", origenInici: 900, origenFi: 1030 }]);
    const r = await fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 });
    expect(r).toEqual({ reutilitza: "t1", ampliar: { inici: 900, fi: 1120 } });
  });
  it("permisos: sense EDIT a l'espai → 403; espai d'un altre → 404", async () => {
    await expect(fontPleMunicipal.resol(ctx("VIEW"), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1, fi: 20 })).rejects.toMatchObject({ status: 403 });
    await expect(fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "altre", pleId: "ple1", inici: 1, fi: 20 })).rejects.toMatchObject({ status: 404 });
  });
  it("rebutja talls massa llargs o buits", async () => {
    await expect(fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 10, fi: 10.2 })).rejects.toMatchObject({ status: 422 });
    await expect(fontPleMunicipal.resol(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 0, fi: 5000 })).rejects.toMatchObject({ codi: "TOO_LONG" });
  });
});

// ─── crearRecurs i ampliació ──────────────────────────────────────────────────

describe("crearRecurs", () => {
  it("crea i encua un recurs nou", async () => {
    const { recurs, reutilitzat } = await crearRecurs(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 }, { espaiSlug: "vic" });
    expect(reutilitzat).toBe(false);
    expect(recurs.id).toBe("nou");
    expect(cua.encuarPreparacio).toHaveBeenCalledWith("nou", 0);
  });
  it("reutilitza i amplia un tros LLEST (AMPLIANT + encua amb l'interval)", async () => {
    db.videoRecurs.findMany.mockResolvedValue([{ id: "t1", estat: "LLEST", origenInici: 900, origenFi: 1030 }]);
    const existent = { id: "t1", estat: "LLEST", origenInici: 900, origenFi: 1030, espaiMunicipalId: ESPAI, intents: 0 };
    db.videoRecurs.findUnique.mockResolvedValue(existent);
    db.videoRecurs.updateMany.mockResolvedValue({ count: 1 });
    db.videoRecurs.findUniqueOrThrow.mockResolvedValue({ ...existent, estat: "AMPLIANT", intents: 1 });
    const { recurs, reutilitzat } = await crearRecurs(ctx(), { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 });
    expect(reutilitzat).toBe(true);
    expect(recurs.estat).toBe("AMPLIANT");
    expect(cua.encuarPreparacio).toHaveBeenCalledWith("t1", 1, { inici: 900, fi: 1120 });
    expect(db.videoRecurs.create).not.toHaveBeenCalled();
  });
  it("rebutja barrejar recursos de dos municipis en un projecte (422)", async () => {
    db.videoProjecte.findUnique.mockResolvedValue({ id: "pr1", propietariId: "u1", espaiMunicipalId: "altreEspai", visibilitat: "PRIVAT", membres: [] });
    const c = ctx();
    c.espais.set("altreEspai", { slug: "manlleu", nivell: "EDIT", eliminar: false, marca: false });
    await expect(crearRecurs(c, { tipus: "PLE_MUNICIPAL", slug: "vic", pleId: "ple1", inici: 1000, fi: 1060 }, { projecteId: "pr1" })).rejects.toMatchObject({ status: 422, codi: "AMBIT_INCOMPATIBLE" });
    expect(db.videoRecurs.create).not.toHaveBeenCalled();
  });
  it("YouTube arbitrari sense altaveu.youtube → 403; amb permís, crea", async () => {
    db.municipiPle.findFirst.mockResolvedValue(null);
    db.videoRecurs.findFirst.mockResolvedValue(null);
    await expect(crearRecurs(ctx(), { tipus: "YOUTUBE", url: "https://youtu.be/zzzzzzzzzzz" })).rejects.toMatchObject({ status: 403 });
    const { recurs } = await crearRecurs(ctx("EDIT", { youtube: true }), { tipus: "YOUTUBE", url: "https://youtu.be/zzzzzzzzzzz", inici: 10, fi: 70 });
    expect(recurs).toMatchObject({ origenTipus: "YOUTUBE", origenInici: 10, origenFi: 70, fitxerOffset: 10 });
  });
  it("YouTube d'un ple municipal va pel camí del ple (sense altaveu.youtube)", async () => {
    db.municipiPle.findFirst.mockResolvedValueOnce({ id: "ple1", espai: { slug: "vic" } }).mockResolvedValue(PLE);
    const { recurs } = await crearRecurs(ctx(), { tipus: "YOUTUBE", url: "https://youtu.be/abcdefghijk", inici: 1000, fi: 1060 });
    expect(recurs).toMatchObject({ origenTipus: "PLE_MUNICIPAL", origenRef: "ple1" });
  });
});

describe("demanaAmpliacio", () => {
  const base = { id: "r", estat: "LLEST", origenInici: 100, origenFi: 200, intents: 0 } as never;
  it("no fa res si l'interval ja és dins", async () => {
    const enc = vi.fn();
    expect(await demanaAmpliacio(base, { inici: 120, fi: 180 }, enc)).toBe(base);
    expect(enc).not.toHaveBeenCalled();
  });
  it("PENDENT: només estén l'interval", async () => {
    db.videoRecurs.update.mockResolvedValue({ id: "r" });
    const enc = vi.fn();
    await demanaAmpliacio({ ...(base as object), estat: "PENDENT" } as never, { inici: 50, fi: 250 }, enc);
    expect(db.videoRecurs.update).toHaveBeenCalledWith({ where: { id: "r" }, data: { origenInici: 50, origenFi: 250, fitxerOffset: 50 } });
    expect(enc).not.toHaveBeenCalled();
  });
  it("LLEST: AMPLIANT i encua la unió", async () => {
    db.videoRecurs.updateMany.mockResolvedValue({ count: 1 });
    db.videoRecurs.findUniqueOrThrow.mockResolvedValue({ id: "r", intents: 2 });
    const enc = vi.fn(async () => undefined);
    await demanaAmpliacio(base, { inici: 150, fi: 260 }, enc);
    expect(enc).toHaveBeenCalledWith("r", 2, { inici: 100, fi: 260 });
  });
});
