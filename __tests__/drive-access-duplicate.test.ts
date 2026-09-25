import { describe, it, expect } from "vitest";
import {
  decideNodeAccess,
  canWriteDuplicateDest,
  type DriveChainRow,
  type DrivePermis,
} from "@/lib/drive-access-core";

function row(id: string, parentId: string | null, extra: Partial<DriveChainRow> = {}): DriveChainRow {
  return { id, parentId, nom: id.toUpperCase(), tipus: "CARPETA", ownerId: "u1", esCompartit: false, eliminat: false, ...extra };
}

const OWNER = { id: "u1", role: "ASSESSOR" };
const OTHER = { id: "u2", role: "ASSESSOR" };
const ADMIN = { id: "adm", role: "ADMIN" };
const shares = (entries: [string, DrivePermis][]) => new Map<string, DrivePermis>(entries);

// arrel a → b → f (fitxer), tot de u1
const fileChain = [row("f", "b", { tipus: "FITXER" }), row("b", "a"), row("a", null)];
const parentChain = fileChain.slice(1);
// fitxer a l'arrel
const rootFile = [row("r", null, { tipus: "FITXER" })];
const rootComuFile = [row("rc", null, { tipus: "FITXER", ownerId: null, esCompartit: true })];

function dup(user: { id: string; role: string }, s = shares([])) {
  return canWriteDuplicateDest(decideNodeAccess(fileChain, user, s), decideNodeAccess(parentChain, user, s));
}

describe("canWriteDuplicateDest", () => {
  it("propietari i admin → permès", () => {
    expect(dup(OWNER)).toBe(true);
    expect(dup(ADMIN)).toBe(true);
  });

  it("sense accés → denegat", () => {
    expect(dup(OTHER)).toBe(false);
  });

  it("compartició ESCRIPTURA sobre la carpeta pare (o heretada) → permès", () => {
    expect(dup(OTHER, shares([["b", "ESCRIPTURA"]]))).toBe(true);
    expect(dup(OTHER, shares([["a", "ESCRIPTURA"]]))).toBe(true);
  });

  it("compartició LECTURA → denegat (pot veure l'original, però no escriure al destí)", () => {
    expect(dup(OTHER, shares([["a", "LECTURA"]]))).toBe(false);
  });

  it("compartició ESCRIPTURA només sobre el fitxer → denegat (no pot escriure a la carpeta pare)", () => {
    expect(dup(OTHER, shares([["f", "ESCRIPTURA"]]))).toBe(false);
  });

  it("carpeta pare absent de la resposta → denegat", () => {
    expect(canWriteDuplicateDest(decideNodeAccess(fileChain, OWNER), undefined)).toBe(false);
  });

  it("arrel privada: només propietari/admin, mai per compartició", () => {
    expect(canWriteDuplicateDest(decideNodeAccess(rootFile, OWNER), undefined)).toBe(true);
    expect(canWriteDuplicateDest(decideNodeAccess(rootFile, ADMIN), undefined)).toBe(true);
    const shared = decideNodeAccess(rootFile, OTHER, shares([["r", "ESCRIPTURA"]]));
    expect(shared.canEdit).toBe(true);
    expect(canWriteDuplicateDest(shared, undefined)).toBe(false);
  });

  it("arrel de l'Espai Comú → qualsevol usuari", () => {
    expect(canWriteDuplicateDest(decideNodeAccess(rootComuFile, OTHER), undefined)).toBe(true);
  });

  it("original a la paperera → denegat", () => {
    const trashed = [row("f", "b", { tipus: "FITXER" }), row("b", "a", { eliminat: true }), row("a", null)];
    expect(canWriteDuplicateDest(decideNodeAccess(trashed, OWNER), decideNodeAccess(trashed.slice(1), OWNER))).toBe(false);
  });
});
