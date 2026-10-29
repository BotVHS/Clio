/**
 * MCP · escriptura de decrets i Junta de Govern (lib/mcp-municipis-escriptura.ts):
 *  - permisos (membre + decrets/juntes EDIT, decrets.analisi per a l'anàlisi);
 *  - crear decret amb text (dedupe per contingut) i modificar-lo;
 *  - anàlisi d'una JGL: validació, avisos i aplicació per ordre d'acord.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  permisos: {} as Record<string, "NONE" | "VIEW" | "EDIT">,
  decrets: [] as Array<Record<string, unknown>>,
  junta: null as null | { id: string; iaEstat: string | null; resum: string | null; acords: Array<{ id: string; ordre: number; importTotal: number | null; beneficiaris: string[] }> },
  aplicat: null as null | { analisi: { resum: string; acords: Array<{ ordre: number }> }; model: string | null },
  encuats: [] as string[][],
}));

const NIVELL = { NONE: 0, VIEW: 1, EDIT: 2 } as const;
vi.mock("@/lib/municipi-access", () => ({
  getMunicipiAccess: vi.fn(async (_u: unknown, slug: string) => (slug === "vila" ? { espai: { id: "e1", slug }, membre: true } : null)),
  canEnterMunicipi: vi.fn(() => true),
  canMunicipi: vi.fn((_a: unknown, clau: string, min: "VIEW" | "EDIT") => NIVELL[st.permisos[clau] ?? "NONE"] >= NIVELL[min]),
}));
vi.mock("@/lib/mcp-municipis", () => ({ auditDenegacioMcp: vi.fn(async () => undefined) }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/municipi-plens-documents", () => ({ extreureText: vi.fn(async () => ({ text: "", pagines: null })) }));
vi.mock("@/lib/municipi-decrets-ia-server", () => ({
  desarAnalisiExternaDecret: vi.fn(),
  encuarDecrets: vi.fn(async (_e: string, ids: string[]) => ids.length),
  encuarEmbeddingsDecrets: vi.fn(async () => undefined),
  encuarImportats: vi.fn(async (_e: string, ids: string[]) => {
    st.encuats.push(ids);
    return ids.length;
  }),
  regenerarEmbeddingsDecrets: vi.fn(async () => undefined),
}));
vi.mock("@/lib/municipi-juntes-server", () => ({
  JUNTA_MAX_BYTES: 25 * 1024 * 1024,
  importarActa: vi.fn(),
  encuarJuntes: vi.fn(async () => 0),
  generarEmbeddingsJunta: vi.fn(async () => undefined),
  aplicarAnalisiJunta: vi.fn(async (_id: string, acords: Array<{ ordre: number }>, analisi: { resum: string; acords: Array<{ ordre: number }> }, model: string | null) => {
    st.aplicat = { analisi, model };
    const ordres = new Set(acords.map((a) => a.ordre));
    return { aplicats: analisi.acords.filter((a) => ordres.has(a.ordre)).length, ordresDesconeguts: analisi.acords.map((a) => a.ordre).filter((o) => !ordres.has(o)) };
  }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => ({ role: "ASSESSOR", municipiOnly: false })) },
    municipiDecret: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string; contingutHash?: string } }) =>
        st.decrets.find((d) => (where.id ? d.id === where.id : d.contingutHash === where.contingutHash)) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const d = { ...data, id: `d${st.decrets.length + 1}` };
        st.decrets.push(d);
        return d;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const d = st.decrets.find((x) => x.id === where.id)!;
        Object.assign(d, data);
        return d;
      }),
    },
    municipiJunta: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => (st.junta?.id === where.id ? st.junta : null)),
      findUnique: vi.fn(async () => (st.junta ? { resum: st.junta.resum } : null)),
    },
  },
}));

import {
  actualitzarDecretMcp,
  crearDecretMcp,
  enviarAnalisiDecretMcp,
  enviarAnalisiJuntaMcp,
} from "@/lib/mcp-municipis-escriptura";

const USER = { id: "u1", email: "u@x.cat", name: "U", role: "ASSESSOR" as const };
const TEXT = "DECRET 2026/245 D'ALCALDIA\nAdjudicació del servei de so de la Festa Major\nData: 10/06/2026\n" + "Fets i fonaments. ".repeat(10);

beforeEach(() => {
  st.permisos = {};
  st.decrets = [];
  st.junta = null;
  st.aplicat = null;
  st.encuats = [];
});

describe("crear_decret / actualitzar_decret", () => {
  it("cal permís d'edició de decrets", async () => {
    st.permisos = { decrets: "VIEW" };
    await expect(crearDecretMcp(USER, "k", { slug: "vila", text: TEXT })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(crearDecretMcp(USER, "k", { slug: "altra", text: TEXT })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("crea el decret amb número i data del text, encua la IA i no duplica", async () => {
    st.permisos = { decrets: "EDIT" };
    const r = await crearDecretMcp(USER, "k", { slug: "vila", text: TEXT });
    expect(r.creat).toBe(true);
    expect(st.decrets[0]).toMatchObject({ espaiId: "e1", autorId: "u1", numero: "2026/245" });
    expect((st.decrets[0].data as Date).toISOString().slice(0, 10)).toBe("2026-06-10");
    expect(st.encuats).toEqual([["d1"]]);

    const dup = await crearDecretMcp(USER, "k", { slug: "vila", text: TEXT });
    expect(dup).toMatchObject({ creat: false, duplicat: { id: "d1" } });
    expect(st.decrets).toHaveLength(1);
  });

  it("analitzarAmbIaClio: false no encua l'anàlisi", async () => {
    st.permisos = { decrets: "EDIT" };
    await crearDecretMcp(USER, "k", { slug: "vila", text: TEXT, analitzarAmbIaClio: false });
    expect(st.encuats).toEqual([]);
  });

  it("rebutja un decret sense text suficient", async () => {
    st.permisos = { decrets: "EDIT" };
    await expect(crearDecretMcp(USER, "k", { slug: "vila", text: "curt" })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(crearDecretMcp(USER, "k", { slug: "vila" })).rejects.toMatchObject({ code: "BAD_INPUT" });
  });

  it("modifica només els camps indicats", async () => {
    st.permisos = { decrets: "EDIT" };
    await crearDecretMcp(USER, "k", { slug: "vila", text: TEXT, titol: "Original" });
    const r = await actualitzarDecretMcp(USER, "k", { slug: "vila", decretId: "d1", titol: "Nou títol", alcalde: null, data: "2026-06-11" });
    expect(r.campsModificats.sort()).toEqual(["alcalde", "data", "titol"]);
    expect(st.decrets[0]).toMatchObject({ titol: "Nou títol", alcalde: null });
    await expect(actualitzarDecretMcp(USER, "k", { slug: "vila", decretId: "d1", data: "no-data" })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(actualitzarDecretMcp(USER, "k", { slug: "vila", decretId: "d1" })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(actualitzarDecretMcp(USER, "k", { slug: "vila", decretId: "x", titol: "a" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("enviar l'anàlisi d'un decret exigeix el permís «Analitzar decrets»", async () => {
    st.permisos = { decrets: "EDIT" };
    await expect(enviarAnalisiDecretMcp(USER, "k", { slug: "vila", decretId: "d1", contingut: {} })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("enviar_analisi_junta", () => {
  beforeEach(() => {
    st.permisos = { juntes: "EDIT" };
    st.junta = {
      id: "j1", iaEstat: "COMPLETAT", resum: "Resum anterior",
      acords: [
        { id: "a1", ordre: 1, importTotal: null, beneficiaris: [] },
        { id: "a2", ordre: 2, importTotal: 1000, beneficiaris: ["X SL"] },
      ],
    };
  });

  it("aplica per ordre, marca el model i avisa dels ordres i categories desconeguts", async () => {
    const r = await enviarAnalisiJuntaMcp(USER, "k", {
      slug: "vila", juntaId: "j1", model: "claude",
      contingut: JSON.stringify({ resum: "", acords: [{ ordre: 1, resum: "Contracte", categoria: "CONTRACTACIO", rellevancia: 4 }, { ordre: 9, categoria: "INVENT" }] }),
    });
    expect(r.acordsAplicats).toBe(1);
    expect(r.acordsSenseAnalisi).toBe(1);
    expect(r.avisos.join(" ")).toMatch(/INVENT/);
    expect(r.avisos.join(" ")).toMatch(/ordre 9/);
    // Sense resum nou es conserva l'anterior
    expect(st.aplicat?.analisi.resum).toBe("Resum anterior");
    expect(st.aplicat?.model).toBe("MCP: claude");
  });

  it("rebutja contingut no JSON, buit o sessions en procés", async () => {
    await expect(enviarAnalisiJuntaMcp(USER, "k", { slug: "vila", juntaId: "j1", contingut: "no és json" })).rejects.toMatchObject({ code: "BAD_INPUT" });
    await expect(enviarAnalisiJuntaMcp(USER, "k", { slug: "vila", juntaId: "j1", contingut: { resum: "", acords: [] } })).rejects.toMatchObject({ code: "BAD_INPUT" });
    st.junta!.iaEstat = "PROCESSANT";
    await expect(enviarAnalisiJuntaMcp(USER, "k", { slug: "vila", juntaId: "j1", contingut: { resum: "x" } })).rejects.toMatchObject({ code: "BAD_INPUT" });
  });

  it("sense permís d'edició de juntes no es desa res", async () => {
    st.permisos = { juntes: "VIEW" };
    await expect(enviarAnalisiJuntaMcp(USER, "k", { slug: "vila", juntaId: "j1", contingut: { resum: "x" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(st.aplicat).toBeNull();
  });
});
