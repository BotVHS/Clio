/**
 * Dia D — escalat automàtic (lib/diad-escalat.ts) amb Prisma simulat: UPDATE atòmic
 * condicionat, salt de nivells sense coordinador, registre DiaDEscalat i auditoria.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  diaDIncidencia: { findMany: vi.fn(), updateMany: vi.fn() },
  diaDSollicitud: { findMany: vi.fn(), updateMany: vi.fn() },
  diaDCoordinacio: { findMany: vi.fn() },
  diaDEscalat: { create: vi.fn() },
  diaDPersona: { findMany: vi.fn() },
}));
const auditMock = vi.hoisted(() => vi.fn(async () => undefined));
const notifyMock = vi.hoisted(() => vi.fn(async () => 1));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/audit-logger", () => ({ audit: auditMock, getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/notificacions", () => ({ notify: notifyMock }));
vi.mock("@/lib/whatsapp", () => ({ sendWhatsAppMessage: vi.fn(async () => undefined) }));

import { processaEscalats } from "@/lib/diad-escalat";

const ARA = new Date("2027-05-23T10:00:00Z");

function incidencia(extra: object = {}) {
  return {
    id: "i1",
    eleccio: { id: "e1", estat: "ACTIVA", configEscalat: null },
    estat: "OBERTA",
    nivellActual: "COLEGI",
    escalaAt: new Date(ARA.getTime() - 1000),
    prioritat: "ALTA",
    mesaId: "m1",
    colegiId: "c1",
    municipiIne: "08187",
    comarcaCodi: "40",
    vegueriaCodi: "01",
    escalats: 0,
    clientId: "abc12345",
    updatedAt: ARA,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  db.diaDSollicitud.findMany.mockResolvedValue([]);
  db.diaDIncidencia.updateMany.mockResolvedValue({ count: 1 });
  db.diaDSollicitud.updateMany.mockResolvedValue({ count: 1 });
  db.diaDEscalat.create.mockResolvedValue({});
  db.diaDPersona.findMany.mockResolvedValue([{ id: "pv", userId: "u-v", telefonXifrat: null }]);
  // Coordinadors: col·legi i vegueria (la comarca i el municipi no en tenen)
  db.diaDCoordinacio.findMany.mockResolvedValue([
    { id: "k1", personaId: "pc", nivell: "COLEGI", colegiId: "c1", vegueriaCodi: null, comarcaCodi: null, municipiIne: null, principal: true, actiu: true, tornInici: null, tornFi: null },
    { id: "k2", personaId: "pv", nivell: "VEGUERIA", vegueriaCodi: "01", colegiId: null, comarcaCodi: null, municipiIne: null, principal: true, actiu: true, tornInici: null, tornFi: null },
  ]);
});

describe("processaEscalats", () => {
  it("escala al següent nivell amb coordinador (salta municipi i comarca)", async () => {
    db.diaDIncidencia.findMany.mockResolvedValue([incidencia()]);
    const r = await processaEscalats(ARA);
    expect(r).toEqual({ revisats: 1, escalats: 1 });
    const crida = db.diaDIncidencia.updateMany.mock.calls[0][0];
    // UPDATE condicionat al nivell i escalaAt llegits (atòmic)
    expect(crida.where).toMatchObject({ id: "i1", nivellActual: "COLEGI" });
    expect(crida.data).toMatchObject({ nivellActual: "VEGUERIA", escalats: { increment: 1 }, assignadaAId: null });
    expect(crida.data.escalaAt.getTime()).toBeGreaterThan(ARA.getTime());
    expect(db.diaDEscalat.create).toHaveBeenCalledWith({ data: expect.objectContaining({ entitat: "INCIDENCIA", deNivell: "COLEGI", aNivell: "VEGUERIA", motiu: "TIMEOUT" }) });
    expect(notifyMock).toHaveBeenCalledWith(["u-v"], expect.objectContaining({ tipus: "DIA_D" }));
    expect(auditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "DIAD_ESCALAT", resourceId: "i1" }));
  });

  it("a nacional sense coordinador: motiu SENSE_COORDINADOR i sense nova escalada", async () => {
    db.diaDIncidencia.findMany.mockResolvedValue([incidencia({ nivellActual: "VEGUERIA" })]);
    db.diaDCoordinacio.findMany.mockResolvedValue([]);
    await processaEscalats(ARA);
    const crida = db.diaDIncidencia.updateMany.mock.calls[0][0];
    expect(crida.data).toMatchObject({ nivellActual: "NACIONAL", escalaAt: null });
    expect(db.diaDEscalat.create).toHaveBeenCalledWith({ data: expect.objectContaining({ motiu: "SENSE_COORDINADOR" }) });
  });

  it("si un altre procés ja l'ha escalat (count 0), no registra res", async () => {
    db.diaDIncidencia.findMany.mockResolvedValue([incidencia()]);
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 0 });
    const r = await processaEscalats(ARA);
    expect(r.escalats).toBe(0);
    expect(db.diaDEscalat.create).not.toHaveBeenCalled();
    expect(auditMock).not.toHaveBeenCalled();
  });

  it("fora del directe no escala (excepte simulacres)", async () => {
    db.diaDIncidencia.findMany.mockResolvedValue([incidencia({ eleccio: { id: "e1", estat: "PREPARACIO", configEscalat: null } })]);
    await processaEscalats(ARA);
    expect(db.diaDIncidencia.updateMany.mock.calls[0][0].data).toEqual({ escalaAt: null });
    expect(db.diaDEscalat.create).not.toHaveBeenCalled();

    vi.clearAllMocks();
    db.diaDIncidencia.updateMany.mockResolvedValue({ count: 1 });
    db.diaDIncidencia.findMany.mockResolvedValue([incidencia({ eleccio: { id: "e1", estat: "PREPARACIO", configEscalat: null }, clientId: "simulacre-1234" })]);
    const r = await processaEscalats(ARA);
    expect(r.escalats).toBe(1);
  });
});
