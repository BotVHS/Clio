import { describe, it, expect, vi, beforeEach } from "vitest";
import { agrupaClips, mateixaComissio, mateixaPersona, type TramVideo } from "@/lib/intervencio-video-core";

describe("mateixaPersona", () => {
  it("accepta el nom curt dins del complet, sense accents ni «i»", () => {
    expect(mateixaPersona("Sílvia Orriols", "Sílvia Orriols i Serra")).toBe(true);
    expect(mateixaPersona("silvia orriols serra", "Sílvia Orriols i Serra")).toBe(true);
  });
  it("no confon persones amb un sol nom en comú", () => {
    expect(mateixaPersona("Orriols", "Sílvia Orriols i Serra")).toBe(false);
    expect(mateixaPersona("Joan Orriols", "Sílvia Orriols i Serra")).toBe(false);
  });
});

describe("agrupaClips", () => {
  const t = (iniciSeg: number, fiSeg: number, coincideix: boolean, tipus = "Pregunta", fontClau = "a"): TramVideo => ({ fontClau, iniciSeg, fiSeg, hora: null, tipus, coincideix });

  it("pregunta + resposta del Govern + rèplica = un sol clip", () => {
    const clips = agrupaClips([t(100, 160, true), t(160, 250, false, "Resposta"), t(250, 290, true, "Rèplica")]);
    expect(clips).toEqual([{ fontClau: "a", iniciSeg: 98, fiSeg: 290, hora: null, tipusCanal: ["Pregunta", "Rèplica"] }]);
  });
  it("intervencions llunyanes o en fonts diferents són clips separats", () => {
    expect(agrupaClips([t(100, 160, true), t(2000, 2100, true)])).toHaveLength(2);
    expect(agrupaClips([t(100, 160, true), t(170, 200, true, "Rèplica", "b")])).toHaveLength(2);
  });
  it("sense trams de la persona, cap clip", () => {
    expect(agrupaClips([t(0, 60, false)])).toEqual([]);
  });
});

describe("mateixaComissio", () => {
  it("compara sense articles ni accents", () => {
    expect(mateixaComissio("Comissió d'Educació", "Comissió d’Educació i Universitats")).toBe(true);
    expect(mateixaComissio("Comissió de Salut", "Comissió d'Educació")).toBe(false);
  });
});

// ─── Servidor: BD i permisos simulats ─────────────────────────────────────────

const prisma = {
  espaiParlamentari: { findMany: vi.fn(), findUnique: vi.fn() },
  parlamentSessioVideo: { findMany: vi.fn() },
  parlamentDiputat: { findMany: vi.fn() },
  parlamentIntervencioVideo: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/parlament-ple-visor-server", () => ({ carregaPleVisor: vi.fn(async () => null) }));
const potVeure = { valor: true };
vi.mock("@/lib/parlament-espai-access", () => ({
  currentParlamentUser: vi.fn(async () => ({ id: "u1", role: "USER" })),
  getParlamentAccess: vi.fn(async () => ({})),
  canEnterParlament: () => potVeure.valor,
  potSobreOrgan: () => potVeure.valor,
}));

const intervencio = { id: "i1", updatedAt: new Date(1), data: new Date("2026-10-08T00:00:00Z"), politic: "Sílvia Orriols", tipusSessio: "PLE" as const, comissio: null };
const session = { user: { id: "u1" } } as never;

beforeEach(() => {
  vi.clearAllMocks();
  potVeure.valor = true;
  prisma.espaiParlamentari.findMany.mockResolvedValue([{ id: "e1", slug: "grup" }]);
  prisma.parlamentSessioVideo.findMany.mockResolvedValue([
    {
      id: "row1", espaiId: "e1", sessioId: "s1", videoId: "900", agrupacio: "17488", titol: "Ple 8/10", organNom: "Ple", data: new Date("2026-10-08T07:00:00Z"),
      urlHls: "https://canal/900.m3u8", fitxerEstat: "COMPLETAT", fitxerPath: "drive/parlament/x.mp4", sessio: { organCodi: "46", organNom: "Ple del Parlament" }, transcripcioIa: null,
    },
  ]);
  prisma.parlamentDiputat.findMany.mockResolvedValue([{ codi: "1234", nomComplet: "Sílvia Orriols i Serra" }]);
  prisma.parlamentIntervencioVideo.findMany.mockResolvedValue([
    { videoId: "row1", offsetSeg: 600, fiSeg: 700, duradaSeg: 100, inici: "10:10:00", tipus: "Pregunta", orador: "Sílvia Orriols i Serra", diputatCodi: "1234", urlHls: null },
    { videoId: "row1", offsetSeg: 700, fiSeg: 800, duradaSeg: 100, inici: "10:11:40", tipus: "Resposta", orador: "Salvador Illa Roca", diputatCodi: null, urlHls: null },
    { videoId: "row1", offsetSeg: 5000, fiSeg: 5100, duradaSeg: 100, inici: "11:30:00", tipus: "Exposició", orador: "Altra Persona", diputatCodi: "9", urlHls: null },
  ]);
});

describe("fragmentVideoIntervencio", () => {
  it("amb accés a l'espai, reprodueix la còpia local del Drive al minut de la intervenció", async () => {
    const { fragmentVideoIntervencio } = await import("@/lib/intervencio-video");
    const { clips } = await fragmentVideoIntervencio(intervencio, session);
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({
      tipus: "mp4", url: "/api/parlament/espais/grup/sessions/s1/videos/row1", urlHls: "https://canal/900.m3u8",
      iniciSeg: 598, fiSeg: 700, hora: "10:10:00", visorUrl: "/parlament/grup/plens/s1", font: "CANAL",
    });
  });

  it("sense accés a l'espai, l'HLS públic del Canal i sense enllaç al visor", async () => {
    potVeure.valor = false;
    const { fragmentVideoIntervencio } = await import("@/lib/intervencio-video");
    const { clips } = await fragmentVideoIntervencio(intervencio, session);
    expect(clips[0]).toMatchObject({ tipus: "hls", url: "https://canal/900.m3u8", urlHls: null, visorUrl: null });
  });

  it("un vídeo d'un altre dia no compta", async () => {
    const { fragmentVideoIntervencio } = await import("@/lib/intervencio-video");
    const { clips } = await fragmentVideoIntervencio({ ...intervencio, id: "i2", data: new Date("2026-10-15T00:00:00Z") }, session);
    expect(clips).toEqual([]);
  });
});
