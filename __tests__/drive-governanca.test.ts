import { describe, it, expect } from "vitest";
import { planHandover, planShares, handoverFolderName, parseSharesMode } from "@/lib/drive-handover-core";
import { canManageGrupMembers, parseRolGrup, wouldLeaveGrupWithoutAdmin } from "@/lib/grup-roles-core";
import {
  computeLecturaStatus,
  mergeDestinataris,
  parseLecturaInput,
  shouldRemind,
  textRecordatori,
} from "@/lib/drive-lectures-core";

const n = (id: string, parentId: string | null, extra: Partial<{ ownerId: string | null; tipus: string; mida: number | null; esCompartit: boolean }> = {}) => ({
  id, parentId, ownerId: "a", tipus: "FITXER", mida: null, esCompartit: false, ...extra,
});

describe("planHandover", () => {
  it("suma bytes de fitxers i detecta arrels", () => {
    const plan = planHandover(
      [
        n("root", null, { tipus: "CARPETA" }),
        n("f1", "root", { mida: 100 }),
        n("f2", "root", { mida: 50 }),
        n("sub", "p-altre", { tipus: "CARPETA" }), // pare d'un altre: no es recol·loca
        n("sub2", "p-meu", { tipus: "CARPETA" }), // pare de l'origen fora del traspàs → arrel
        n("comu", null, { esCompartit: true, mida: 7 }),
        n("aliè", null, { ownerId: "b", mida: 1000 }),
      ],
      "a",
      new Map([["p-altre", "b"], ["p-meu", "a"]])
    );
    expect(plan.bytes).toBe(BigInt(157));
    expect(plan.nodeIds).not.toContain("aliè");
    expect(plan.rootIds.sort()).toEqual(["root", "sub2"]);
  });
});

describe("planShares", () => {
  const from = [
    { id: "s1", nodeId: "n1", permis: "LECTURA" as const },
    { id: "s2", nodeId: "n2", permis: "ESCRIPTURA" as const },
    { id: "s3", nodeId: "n3", permis: "LECTURA" as const },
  ];
  const to = new Map([
    ["n2", { id: "t2", nodeId: "n2", permis: "LECTURA" as const }],
    ["n9", { id: "t9", nodeId: "n9", permis: "LECTURA" as const }],
  ]);
  it("reassigna, resol duplicats i elimina les redundants", () => {
    const p = planShares(from, to, new Set(["n3", "n9"]), "reassign");
    expect(p.reassignIds).toEqual(["s1"]);
    expect(p.upgradeIds).toEqual(["t2"]);
    expect(p.deleteIds.sort()).toEqual(["s2", "s3", "t9"]);
  });
  it("delete / keep", () => {
    expect(planShares(from, new Map(), new Set(), "delete").deleteIds).toHaveLength(3);
    const k = planShares(from, to, new Set(["n9"]), "keep");
    expect(k).toEqual({ reassignIds: [], deleteIds: ["t9"], upgradeIds: [] });
  });
  it("helpers", () => {
    expect(handoverFolderName("Anna / B", new Date("2026-09-27T10:00:00Z"))).toBe("Traspàs de Anna B (2026-09-27)");
    expect(parseSharesMode("x", "keep")).toBe("keep");
  });
});

describe("rols de grup", () => {
  it("permisos i últim admin", () => {
    expect(parseRolGrup("TECNIC")).toBe("TECNIC");
    expect(parseRolGrup("ADMIN")).toBeNull();
    expect(canManageGrupMembers({ globalAdmin: false, rolAlGrup: "ADMIN_GRUP" })).toBe(true);
    expect(canManageGrupMembers({ globalAdmin: false, rolAlGrup: "SECRETARIA" })).toBe(false);
    expect(wouldLeaveGrupWithoutAdmin(["u1"], "u1", { remove: true })).toBe(true);
    expect(wouldLeaveGrupWithoutAdmin(["u1"], "u1", { newRol: "ADMIN_GRUP" })).toBe(false);
    expect(wouldLeaveGrupWithoutAdmin(["u1", "u2"], "u1", { newRol: "MEMBRE" })).toBe(false);
    expect(wouldLeaveGrupWithoutAdmin(["u1"], "u2", { remove: true })).toBe(false);
  });
});

describe("lectures obligatòries", () => {
  const now = new Date("2026-09-27T10:00:00Z");
  it("valida l'entrada", () => {
    expect(parseLecturaInput({}, now)).toBeTypeOf("string");
    expect(parseLecturaInput({ userIds: [1] }, now)).toBeTypeOf("string");
    expect(parseLecturaInput({ grupId: "g", dataLimit: "2020-01-01" }, now)).toBeTypeOf("string");
    expect(parseLecturaInput({ grupId: "g", userIds: ["a", "a"], dataLimit: "2026-10-01T00:00:00Z" }, now)).toEqual({
      grupId: "g", userIds: ["a"], dataLimit: new Date("2026-10-01T00:00:00Z"),
    });
  });
  it("destinataris", () => {
    expect(mergeDestinataris(["a", "b", "c"], ["b", "d"], "c")).toEqual(["a", "b", "d"]);
  });
  it("estat", () => {
    const users = new Map([["a", { id: "a" }], ["b", { id: "b" }], ["c", { id: "c" }]]);
    const st = computeLecturaStatus(
      ["a", "b", "c"], users,
      new Map([["a", new Date("2026-09-26T00:00:00Z")]]),
      new Map([["c", new Date("2026-09-26T01:00:00Z")]]),
      new Date("2026-09-27T00:00:00Z"), now
    );
    expect(st.percent).toBe(33);
    expect(st.pendents.map((p) => p.id)).toEqual(["b", "c"]);
    expect(st.pendents[1].obertAt).not.toBeNull();
    expect(st.vencuda).toBe(true);
  });
  it("recordatoris", () => {
    const dia = 86_400_000;
    expect(shouldRemind({ createdAt: new Date(now.getTime() - 3600_000), dataLimit: null }, now)).toBe(false);
    expect(shouldRemind({ createdAt: new Date(now.getTime() - 2 * dia), dataLimit: null }, now)).toBe(true);
    expect(shouldRemind({ createdAt: new Date(now.getTime() - 20 * dia), dataLimit: null }, now)).toBe(false);
    expect(shouldRemind({ createdAt: new Date(now.getTime() - 20 * dia), dataLimit: new Date(now.getTime() - dia) }, now)).toBe(true);
    expect(textRecordatori("X", new Date(now.getTime() + 3 * dia), now)).toContain("3 dies");
    expect(textRecordatori("X", new Date(now.getTime() - dia), now)).toContain("vençuda");
  });
});
