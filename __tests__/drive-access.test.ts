import { describe, it, expect } from "vitest";
import {
  decideNodeAccess,
  canMoveWithinShare,
  needsShareLookup,
  maxPermis,
  type DriveChainRow,
  type DrivePermis,
} from "@/lib/drive-access-core";

function row(id: string, parentId: string | null, extra: Partial<DriveChainRow> = {}): DriveChainRow {
  return { id, parentId, nom: id.toUpperCase(), tipus: "CARPETA", ownerId: "u1", esCompartit: false, eliminat: false, ...extra };
}

const OWNER = { id: "u1", role: "ASSESSOR" };
const OTHER = { id: "u2", role: "ASSESSOR" };
const ADMIN = { id: "adm", role: "ADMIN" };

// arrel a → b → f (fitxer), tot de u1
const chain = [row("f", "b", { tipus: "FITXER" }), row("b", "a"), row("a", null)];
const shares = (entries: [string, DrivePermis][]) => new Map<string, DrivePermis>(entries);

describe("decideNodeAccess", () => {
  it("node inexistent → cap accés", () => {
    const acc = decideNodeAccess([], OWNER);
    expect(acc).toMatchObject({ canView: false, canEdit: false, canManage: false, via: null, node: null });
  });

  it("propietari → tot", () => {
    expect(decideNodeAccess(chain, OWNER)).toMatchObject({
      canView: true, canEdit: true, canManage: true, isOwner: true, via: "owner",
    });
  });

  it("admin → tot (també si no és propietari)", () => {
    expect(decideNodeAccess(chain, ADMIN)).toMatchObject({
      canView: true, canEdit: true, canManage: true, isOwner: false, via: "admin",
    });
  });

  it("un altre usuari sense compartició → res", () => {
    expect(decideNodeAccess(chain, OTHER)).toMatchObject({ canView: false, canEdit: false, via: null });
  });

  it("Espai Comú → veure i editar, però no gestionar (si no és propietari)", () => {
    const comu = chain.map((r) => ({ ...r, ownerId: null, esCompartit: true }));
    expect(decideNodeAccess(comu, OTHER)).toMatchObject({
      canView: true, canEdit: true, canManage: false, via: "comu",
    });
    // Carpeta compartida a l'Espai Comú amb propietari: el propietari la gestiona
    const comuOwned = chain.map((r) => ({ ...r, esCompartit: true }));
    expect(decideNodeAccess(comuOwned, OWNER)).toMatchObject({ canManage: true, via: "owner" });
  });

  it("paperera (node o avantpassat) → cap accés, ni per a l'admin ni el propietari", () => {
    const deadNode = [{ ...chain[0], eliminat: true }, chain[1], chain[2]];
    const deadAnc = [chain[0], chain[1], { ...chain[2], eliminat: true }];
    for (const c of [deadNode, deadAnc]) {
      for (const u of [OWNER, ADMIN]) {
        const acc = decideNodeAccess(c, u);
        expect(acc.canView).toBe(false);
        expect(acc.trashed).toBe(true);
      }
    }
  });

  it("allowTrashed: propietari/admin/Espai Comú conserven l'accés; les comparticions no", () => {
    const dead = [chain[0], chain[1], { ...chain[2], eliminat: true }];
    expect(decideNodeAccess(dead, OWNER, new Map(), { allowTrashed: true })).toMatchObject({ canView: true, via: "owner", trashed: true });
    expect(decideNodeAccess(dead, ADMIN, new Map(), { allowTrashed: true })).toMatchObject({ canView: true, via: "admin" });
    expect(
      decideNodeAccess(dead, OTHER, shares([["a", "ESCRIPTURA"]]), { allowTrashed: true })
    ).toMatchObject({ canView: false, via: null });
  });

  it("compartició LECTURA directa → només veure", () => {
    expect(decideNodeAccess(chain, OTHER, shares([["f", "LECTURA"]]))).toMatchObject({
      canView: true, canEdit: false, canManage: false, via: "share", permis: "LECTURA",
    });
  });

  it("compartició ESCRIPTURA heretada d'un avantpassat → veure i editar, no gestionar", () => {
    const acc = decideNodeAccess(chain, OTHER, shares([["a", "ESCRIPTURA"]]));
    expect(acc).toMatchObject({ canView: true, canEdit: true, canManage: false, via: "share", permis: "ESCRIPTURA" });
    expect(acc.writeShareRootIds).toEqual(["a"]);
  });

  it("diverses comparticions a la cadena → el permís més alt", () => {
    const acc = decideNodeAccess(chain, OTHER, shares([["f", "LECTURA"], ["a", "ESCRIPTURA"]]));
    expect(acc.permis).toBe("ESCRIPTURA");
    expect(acc.canEdit).toBe(true);
  });

  it("comparticions sobre nodes fora de la cadena no compten", () => {
    expect(decideNodeAccess(chain, OTHER, shares([["altre", "ESCRIPTURA"]])).canView).toBe(false);
  });
});

describe("needsShareLookup", () => {
  it("només per a no-admins sense propietat ni Espai Comú, fora de la paperera", () => {
    expect(needsShareLookup(chain, OTHER)).toBe(true);
    expect(needsShareLookup(chain, OWNER)).toBe(false);
    expect(needsShareLookup(chain, ADMIN)).toBe(false);
    expect(needsShareLookup(chain.map((r) => ({ ...r, esCompartit: true })), OTHER)).toBe(false);
    expect(needsShareLookup([{ ...chain[0], eliminat: true }], OTHER)).toBe(false);
    expect(needsShareLookup([], OTHER)).toBe(false);
  });
});

describe("maxPermis", () => {
  it("ESCRIPTURA > LECTURA", () => {
    expect(maxPermis("LECTURA", "ESCRIPTURA")).toBe("ESCRIPTURA");
    expect(maxPermis(undefined, "LECTURA")).toBe("LECTURA");
    expect(maxPermis(undefined, undefined)).toBeUndefined();
  });
});

describe("canMoveWithinShare", () => {
  // a (compartida ESCRIPTURA) → b → f ; a → c ; x (una altra arrel de u1)
  const c = [row("c", "a"), row("a", null)];
  const x = [row("x", null)];
  const w = shares([["a", "ESCRIPTURA"]]);

  it("dins el mateix subarbre compartit amb ESCRIPTURA → permès", () => {
    expect(canMoveWithinShare(decideNodeAccess(chain, OTHER, w), decideNodeAccess(c, OTHER, w))).toBe(true);
    // a l'arrel compartida mateixa
    expect(canMoveWithinShare(decideNodeAccess(chain, OTHER, w), decideNodeAccess([row("a", null)], OTHER, w))).toBe(true);
  });

  it("no es pot moure l'arrel compartida", () => {
    const root = decideNodeAccess([row("a", null)], OTHER, w);
    expect(canMoveWithinShare(root, decideNodeAccess(c, OTHER, w))).toBe(false);
  });

  it("fora del subarbre compartit → denegat", () => {
    const both = shares([["a", "ESCRIPTURA"], ["x", "ESCRIPTURA"]]);
    expect(canMoveWithinShare(decideNodeAccess(chain, OTHER, both), decideNodeAccess(x, OTHER, both))).toBe(false);
  });

  it("amb LECTURA → denegat", () => {
    const r = shares([["a", "LECTURA"]]);
    expect(canMoveWithinShare(decideNodeAccess(chain, OTHER, r), decideNodeAccess(c, OTHER, r))).toBe(false);
  });

  it("LECTURA a l'arrel però ESCRIPTURA a una subcarpeta: només dins la subcarpeta", () => {
    // a (LECTURA) → b (ESCRIPTURA) → f ; a → c
    const mixed = shares([["a", "LECTURA"], ["b", "ESCRIPTURA"]]);
    const f = decideNodeAccess(chain, OTHER, mixed);
    expect(canMoveWithinShare(f, decideNodeAccess(c, OTHER, mixed))).toBe(false);
    expect(canMoveWithinShare(f, decideNodeAccess(chain.slice(1), OTHER, mixed))).toBe(true);
  });

  it("de l'espai propi a una carpeta compartida (o a la inversa) → denegat", () => {
    const mine = [row("m", null, { ownerId: "u2" })];
    const own = decideNodeAccess(mine, OTHER);
    expect(canMoveWithinShare(own, decideNodeAccess(c, OTHER, w))).toBe(false);
    expect(canMoveWithinShare(decideNodeAccess(chain, OTHER, w), own)).toBe(false);
  });
});
