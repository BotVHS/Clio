import { describe, it, expect } from "vitest";
import {
  effectiveClassificacio,
  canPublicLink,
  canDownloadClassificacio,
  allowExternalAI,
  allowMCP,
  maxShareDays,
  requiresEncryption,
  resolveShareExpiry,
  decideClassificacioChange,
  maxClassificacio,
} from "@/lib/drive-classificacio";
import { decideNodeAccess, type DriveChainRow } from "@/lib/drive-access-core";

function row(id: string, parentId: string | null, extra: Partial<DriveChainRow> = {}): DriveChainRow {
  return { id, parentId, nom: id, tipus: "FITXER", ownerId: "owner", esCompartit: false, eliminat: false, ...extra };
}

describe("etiqueta efectiva", () => {
  it("per defecte INTERN", () => {
    expect(effectiveClassificacio([])).toBe("INTERN");
    expect(effectiveClassificacio([{ classificacio: null }, {}])).toBe("INTERN");
  });
  it("la més alta de la cadena", () => {
    expect(effectiveClassificacio([{ classificacio: "PUBLIC" }, { classificacio: "SECRET" }])).toBe("SECRET");
    expect(effectiveClassificacio([{ classificacio: "CONFIDENCIAL" }, { classificacio: null }])).toBe("CONFIDENCIAL");
    expect(effectiveClassificacio([{ classificacio: "PUBLIC" }])).toBe("PUBLIC");
    expect(maxClassificacio("bogus", null)).toBeNull();
  });
});

describe("matriu de polítiques", () => {
  it("enllaços públics", () => {
    expect(canPublicLink("PUBLIC")).toBe(true);
    expect(canPublicLink("INTERN")).toBe(true);
    expect(canPublicLink("CONFIDENCIAL")).toBe(false);
    expect(canPublicLink("SECRET")).toBe(false);
  });
  it("descàrrega", () => {
    const other = { isOwner: false, isAdmin: false };
    expect(canDownloadClassificacio("CONFIDENCIAL", other)).toBe(true);
    expect(canDownloadClassificacio("SECRET", other)).toBe(false);
    expect(canDownloadClassificacio("SECRET", { isOwner: true, isAdmin: false })).toBe(true);
    expect(canDownloadClassificacio("SECRET", { isOwner: false, isAdmin: true })).toBe(true);
  });
  it("IA externa, MCP, caducitat i xifratge", () => {
    expect(allowExternalAI("INTERN")).toBe(true);
    expect(allowExternalAI("CONFIDENCIAL")).toBe(false);
    expect(allowMCP("CONFIDENCIAL")).toBe(true);
    expect(allowMCP("SECRET")).toBe(false);
    expect(maxShareDays("INTERN")).toBeNull();
    expect(maxShareDays("CONFIDENCIAL")).toBe(90);
    expect(maxShareDays("SECRET")).toBe(30);
    expect(requiresEncryption("INTERN")).toBe(false);
    expect(requiresEncryption("INTERN", true)).toBe(true);
    expect(requiresEncryption("CONFIDENCIAL")).toBe(true);
  });
  it("caducitat de comparticions", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(resolveShareExpiry("INTERN", null, now)).toEqual({ ok: true, expiresAt: null, capped: false });
    const capped = resolveShareExpiry("SECRET", null, now);
    expect(capped.ok && capped.expiresAt?.toISOString()).toBe("2026-01-31T00:00:00.000Z");
    expect(resolveShareExpiry("CONFIDENCIAL", new Date("2026-06-01T00:00:00Z"), now).ok).toBe(false);
    expect(resolveShareExpiry("CONFIDENCIAL", new Date("2026-02-01T00:00:00Z"), now).ok).toBe(true);
  });
});

describe("canvi d'etiqueta", () => {
  const owner = { isOwner: true, isAdmin: false, canManage: true };
  const manager = { isOwner: false, isAdmin: false, canManage: true };
  const viewer = { isOwner: false, isAdmin: false, canManage: false };
  it("pujar: canManage", () => {
    expect(decideClassificacioChange([{}], "SECRET", manager)).toMatchObject({ ok: true, direction: "raise", after: "SECRET" });
    expect(decideClassificacioChange([{}], "SECRET", viewer).ok).toBe(false);
  });
  it("baixar: només propietari o admin", () => {
    const chain = [{ classificacio: "SECRET" }];
    expect(decideClassificacioChange(chain, "INTERN", manager)).toMatchObject({ ok: false, direction: "lower" });
    expect(decideClassificacioChange(chain, null, owner)).toMatchObject({ ok: true, direction: "lower", after: "INTERN" });
    expect(decideClassificacioChange(chain, "PUBLIC", { ...viewer, isAdmin: true }).ok).toBe(true);
  });
  it("l'heretada limita l'efectiva", () => {
    const chain = [{ classificacio: null }, { classificacio: "CONFIDENCIAL" }];
    expect(decideClassificacioChange(chain, "PUBLIC", owner)).toMatchObject({ ok: true, direction: "same", after: "CONFIDENCIAL" });
  });
});

describe("decideNodeAccess amb etiqueta", () => {
  it("afegeix classificacio i canDownload (compatible)", () => {
    const chain = [row("f", "d"), row("d", null, { tipus: "CARPETA", classificacio: "SECRET" })];
    const owner = decideNodeAccess(chain, { id: "owner" });
    expect(owner.classificacio).toBe("SECRET");
    expect(owner.canDownload).toBe(true);
    const shared = decideNodeAccess(chain, { id: "u2" }, new Map([["d", "LECTURA"]]));
    expect(shared.canView).toBe(true);
    expect(shared.canDownload).toBe(false);
    const plain = decideNodeAccess([row("f", null)], { id: "u2" }, new Map([["f", "LECTURA"]]));
    expect(plain.classificacio).toBe("INTERN");
    expect(plain.canDownload).toBe(true);
  });
});
