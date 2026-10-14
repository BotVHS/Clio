/**
 * Dia D — regressions de la revisió funcional amb Prisma simulat: purga programada,
 * represa de l'escalada en entrar en directe i accions de triatge concurrents (409).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const db = vi.hoisted(() => {
  const tx = {
    diaDPersona: { updateMany: vi.fn(async () => ({ count: 3 })), findMany: vi.fn(), update: vi.fn() },
    $executeRaw: vi.fn(async () => 3),
    diaDAcces: { updateMany: vi.fn(async () => ({ count: 1 })) },
    diaDSessio: { deleteMany: vi.fn(async () => ({ count: 1 })) },
    diaDMissatgeFil: { updateMany: vi.fn(async () => ({ count: 0 })) },
    diaDEleccio: { update: vi.fn(async () => ({})) },
  };
  return {
    tx,
    diaDEleccio: { findMany: vi.fn() },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown, _opts?: unknown) => fn(tx)),
    diaDIncidencia: { findMany: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    diaDSollicitud: { findMany: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
    diaDMissatgeFil: { create: vi.fn(async () => ({})) },
    diaDCoordinacio: { findMany: vi.fn(async () => []) },
  };
});
const auditMock = vi.hoisted(() => vi.fn(async () => undefined));
const actor = vi.hoisted(() => ({ value: null as unknown }));
const carregaElementMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/audit-logger", () => ({ audit: auditMock, getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/notificacions", () => ({ notify: vi.fn(async () => 1) }));
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppMessage: vi.fn(async () => undefined) }));
vi.mock("@/lib/diad-acces", () => ({
  requireActorDiaD: vi.fn(async () => ({ ok: true, actor: actor.value })),
  autorAudit: () => ({ userId: null }),
}));
vi.mock("@/lib/diad-triatge", async (orig) => ({ ...(await orig<typeof import("@/lib/diad-triatge")>()), carregaElement: carregaElementMock }));

import { purgaDades, reactivaEscalats } from "@/lib/diad-escalat";
import { PATCH } from "@/app/api/public/dia-d/coord/[entitat]/[id]/route";
import { creaIncidencia } from "@/lib/diad-triatge";

beforeEach(() => vi.clearAllMocks());

describe("purga programada", () => {
  it("anonimitza els noms amb una sola sentència i amb un temps de transacció ampli", async () => {
    db.diaDEleccio.findMany.mockResolvedValue([{ id: "e1", nom: "E" }]);
    const r = await purgaDades(new Date("2027-09-01T03:40:00Z"));
    expect(r).toEqual({ eleccions: 1, persones: 3 });
    expect(db.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(db.tx.diaDPersona.update).not.toHaveBeenCalled();
    expect(db.$transaction.mock.calls[0][1]).toMatchObject({ timeout: 120_000 });
    // Mai abans del dia de l'elecció
    expect(db.diaDEleccio.findMany.mock.calls[0][0].where).toMatchObject({ data: { lt: expect.any(Date) } });
  });
  it("una elecció que falla no atura les altres", async () => {
    db.diaDEleccio.findMany.mockResolvedValue([{ id: "e1", nom: "A" }, { id: "e2", nom: "B" }]);
    db.$transaction.mockRejectedValueOnce(new Error("timeout"));
    const r = await purgaDades(new Date("2027-09-01T03:40:00Z"));
    expect(r.eleccions).toBe(1);
    expect(auditMock).toHaveBeenCalledTimes(1);
  });
});

describe("represa de l'escalada en entrar en directe", () => {
  it("programa escalaAt per als elements oberts sense atendre segons la prioritat", async () => {
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 1 });
    db.diaDSollicitud.updateMany.mockResolvedValue({ count: 0 });
    const ara = new Date("2027-05-23T07:00:00Z");
    const n = await reactivaEscalats({ id: "e1", configEscalat: null }, ara);
    expect(n).toBe(4);
    const urgent = db.diaDIncidencia.updateMany.mock.calls.find((c) => c[0].where.prioritat === "URGENT")![0];
    expect(urgent.where).toMatchObject({ eleccioId: "e1", estat: "OBERTA", escalaAt: null, presaAt: null, primeraRespostaAt: null });
    expect(urgent.data.escalaAt).toEqual(new Date(ara.getTime() + 3 * 60_000));
  });
});

describe("triatge: concurrència i escalada", () => {
  const ARA = new Date("2027-05-23T09:00:00Z");
  const raw = (extra: object = {}) => ({
    id: "i1",
    eleccioId: "e1",
    estat: "OBERTA",
    nivellActual: "COLEGI",
    prioritat: "ALTA",
    creadaPerPersonaId: "p0",
    assignadaAId: null,
    mesaId: "m1",
    colegiId: "c1",
    municipiIne: "08187",
    comarcaCodi: "40",
    vegueriaCodi: "01",
    presaAt: null,
    primeraRespostaAt: null,
    escalaAt: new Date(ARA.getTime() + 5 * 60_000),
    updatedAt: ARA,
    ...extra,
  });
  const peticio = (cos: object) => new NextRequest("http://x/api/public/dia-d/coord/incidencia/i1", { method: "PATCH", body: JSON.stringify(cos), headers: { "content-type": "application/json" } });
  beforeEach(() => {
    actor.value = { eleccioId: "e1", eleccio: { id: "e1", configEscalat: null, estat: "ACTIVA" }, personaId: "pc", userId: null, clauAssignacio: "pc", nomAutor: "Coord", ambits: [{ nivell: "COLEGI", colegiId: "c1" }], warroom: false, warroomEdit: false };
    carregaElementMock.mockResolvedValue({ id: "i1", titol: "T" });
  });

  it("dos coordinadors que prenen alhora: el segon rep 409 (UPDATE condicionat a la versió llegida)", async () => {
    db.diaDIncidencia.findUnique.mockResolvedValue(raw());
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 0 });
    const res = await PATCH(peticio({ accio: "prendre" }), { params: { entitat: "incidencia", id: "i1" } });
    expect(res.status).toBe(409);
    expect(db.diaDIncidencia.updateMany.mock.calls[0][0].where).toEqual({ id: "i1", updatedAt: ARA });
    expect(auditMock).not.toHaveBeenCalled();
  });

  it("tornar a OBERTA un element pres l'allibera i en reprèn l'escalada", async () => {
    db.diaDIncidencia.findUnique.mockResolvedValue(raw({ estat: "PRESA", assignadaAId: "pc", presaAt: ARA, escalaAt: null }));
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 1 });
    const res = await PATCH(peticio({ accio: "estat", estat: "OBERTA" }), { params: { entitat: "incidencia", id: "i1" } });
    expect(res.status).toBe(200);
    const data = db.diaDIncidencia.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ estat: "OBERTA", assignadaAId: null, presaAt: null });
    expect(data.escalaAt).toBeInstanceOf(Date);
  });

  it("passar a PRESA amb el canvi d'estat atura l'escalada i l'assigna a qui actua", async () => {
    db.diaDIncidencia.findUnique.mockResolvedValue(raw());
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 1 });
    await PATCH(peticio({ accio: "estat", estat: "PRESA" }), { params: { entitat: "incidencia", id: "i1" } });
    expect(db.diaDIncidencia.updateMany.mock.calls[0][0].data).toMatchObject({ estat: "PRESA", escalaAt: null, assignadaAId: "pc" });
  });
});

describe("idempotència de les incidències creades pel sistema", () => {
  it("la incidència automàtica d'una acta (sense persona) es crea sota bloqueig i no es duplica", async () => {
    const existent = { id: "auto1", titol: "Acta" };
    const txInc = { $executeRaw: vi.fn(async () => 1), diaDIncidencia: { findFirst: vi.fn(async () => existent), create: vi.fn() } };
    db.$transaction.mockImplementationOnce(async (fn: (t: never) => unknown) => fn(txInc as never));
    db.diaDIncidencia.findFirst.mockResolvedValue(null);
    const r = await creaIncidencia(
      { id: "e1", estat: "ACTIVA", data: new Date("2027-05-23"), horaTancament: "20:00", configEscalat: null },
      { clientId: "auto-acta-a1", codi: "INC-AUTO-01", ubicacio: { municipiIne: "08187", mesaId: "m1" }, creadaPerPersonaId: null, creadaPerUserId: null }
    );
    expect(r).toEqual({ incidencia: existent, duplicat: true });
    expect(txInc.$executeRaw).toHaveBeenCalledTimes(1);
    expect(txInc.diaDIncidencia.create).not.toHaveBeenCalled();
  });
});
