/**
 * Altaveu · MCP — eines per a clients MCP (lib/mcp-tools-altaveu.ts):
 *  - traducció de les operacions tipades als reducers existents i validació;
 *  - antifiltració: cap recurs ni projecte d'un municipi on l'usuari no és
 *    membre, i una edició no pot barrejar mitjans de dos municipis;
 *  - propostes: esquema, candidats a partir de l'anàlisi d'un ple i transicions.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeMunicipiPermisos } from "@/lib/municipi-permissions";

const st = vi.hoisted(() => ({
  globals: {} as Record<string, Record<string, string>>,
  membres: {} as Record<string, Array<{ espai: { id: string; slug: string }; rol: { sistema: boolean; permisos: Record<string, string> } }>>,
  projectes: new Map<string, Record<string, unknown>>(),
  recursos: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/permissions", () => ({ getEffectivePermissions: vi.fn(async (id: string) => st.globals[id] ?? {}) }));
vi.mock("@/lib/municipi-access", () => ({
  currentMunicipiUser: vi.fn(async (s: { user: { id: string; role: string; municipiOnly: boolean } }) => s.user),
  isMasterMunicipi: vi.fn(() => false),
  rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos),
  getMunicipiAccess: vi.fn(async () => null),
  canMunicipi: vi.fn(() => false),
  canEnterMunicipi: vi.fn(() => false),
}));
vi.mock("@/lib/municipi-db", () => ({ rolPermisos: (r: { permisos: unknown }) => normalizeMunicipiPermisos(r.permisos) }));
vi.mock("@/lib/audit-logger", () => ({ audit: vi.fn(async () => undefined), getClientIp: () => null, getUserAgent: () => null }));
vi.mock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(), encuarPreparacio: vi.fn(), abortar: vi.fn() }));
vi.mock("@/lib/municipi-plens-cerca-server", () => ({ cercaPlens: vi.fn(async () => ({ hits: [], mode: "literal", plensSenseIndex: 0 })) }));
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({
  carregarConsistori: vi.fn(async () => ({ regidors: new Map(), grups: new Map() })),
  dataPleDe: vi.fn(() => null),
  regidorsContext: vi.fn(() => []),
  regidorsRetol: vi.fn(() => []),
  segmentsContext: vi.fn(async () => ({ segments: [], paraulesReals: false })),
  espaiDeSlug: vi.fn(() => null),
  fontPleMunicipal: { origen: "PLE_MUNICIPAL" },
}));
vi.mock("@/lib/prisma", () => {
  const prisma = {
    user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, role: "ASSESSOR", municipiOnly: false, active: true })) },
    municipiMembre: { findMany: vi.fn(async ({ where }: { where: { userId: string } }) => st.membres[where.userId] ?? []) },
    espaiMunicipal: { findMany: vi.fn(async () => []) },
    videoProjecte: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => st.projectes.get(where.id) ?? null),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    videoRecurs: {
      findMany: vi.fn(async ({ where }: { where: { id?: { in: string[] } } }) => st.recursos.filter((r) => !where.id || where.id.in.includes(r.id as string))),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  return { prisma };
});

import { SEQUENCIA_PRINCIPAL, edicioPerDefecte, pistaPrincipal, totsElsClips, type Edicio } from "@/lib/altaveu/edicio";
import { retallaClip, canviaVelocitat, afegeixMarcador } from "@/lib/altaveu/accions";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { comprovaAmbit, construeixContext, nivellProjecte } from "@/lib/altaveu/acces";
import type { SegmentContext } from "@/lib/altaveu/base";
import { ErrorOperacio, aplicaOperacions, guiaOperacions, indexsDeText, parseOperacions, resumEdicio, NOMS_OPERACIONS, type ContextOperacions } from "@/lib/altaveu/mcp/operacions";
import { candidatsClips, dadesProposta, evidenciesAnalisi, tramAlVoltant, transicioProposta, zProposta } from "@/lib/altaveu/mcp/propostes";
import { ErrorAltaveuMcp, contextMcp, editaProjecte, projecteAmbAcces, recursosPerProjecte } from "@/lib/altaveu/mcp/servidor";

// ─── Dades ────────────────────────────────────────────────────────────────────

const SEGMENTS: SegmentContext[] = [
  { idx: 0, start: 100, end: 104, text: "Bon dia a tothom.", speaker: "A", regidorId: "regA", paraules: [[100, 100.5, "Bon"], [100.6, 101, "dia"], [101.1, 101.4, "a"], [101.5, 104, "tothom."]] },
  { idx: 1, start: 104.5, end: 110, text: "Eh doncs avui parlem d'habitatge.", speaker: "A", regidorId: "regA", paraules: [[104.5, 105, "Eh"], [105.1, 105.6, "doncs"], [105.7, 106.2, "avui"], [106.3, 107, "parlem"], [107.1, 110, "d'habitatge."]] },
  { idx: 2, start: 111, end: 118, text: "No és veritat el que diu.", speaker: "B", regidorId: "regB", paraules: [[111, 111.4, "No"], [111.5, 111.8, "és"], [111.9, 112.6, "veritat"], [112.7, 113, "el"], [113.1, 113.4, "que"], [113.5, 118, "diu."]] },
  { idx: 3, start: 119, end: 128, text: "Votem la moció.", speaker: "C", regidorId: null },
];

function ctxOps(extra: Partial<ContextOperacions> = {}): ContextOperacions {
  return {
    recursos: new Map([
      ["r1", { id: "r1", tipus: "VIDEO", nom: "Ple", durada: 60, origenInici: 90, origenFi: 150, fitxerOffset: 90, espaiMunicipalId: "A" }],
      ["mus", { id: "mus", tipus: "AUDIO", nom: "Música", durada: 120, origenInici: null, origenFi: null, fitxerOffset: 0, espaiMunicipalId: null }],
      ["img", { id: "img", tipus: "IMATGE", nom: "Logo", durada: null, origenInici: null, origenFi: null, fitxerOffset: 0, espaiMunicipalId: null }],
    ]),
    transcripcions: { r1: { segments: SEGMENTS, paraulesReals: true } },
    parla: { r1: [[100, 110], [111, 118], [119, 128]] },
    ...extra,
  };
}

function base(): Edicio {
  return edicioPerDefecte({ tipus: "ple", recursId: "r1", inici: 100, fi: 118, format: "9:16", segments: SEGMENTS });
}

const aplica = (e: Edicio, ops: unknown[], ctx = ctxOps()) => {
  const p = parseOperacions(ops);
  if (!p.ok) throw new Error(p.error);
  return aplicaOperacions(e, p.ops, ctx);
};

const principalId = (e: Edicio) => pistaPrincipal(e)!.clips[0].id;
const senseIds = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" ? undefined : x)));

// ─── Validació ────────────────────────────────────────────────────────────────

describe("parseOperacions", () => {
  it("accepta operacions vàlides i rebutja tipus desconeguts o camps erronis amb l'índex", () => {
    expect(parseOperacions([{ op: "dividir_clip", clipId: "c1", t: 3 }]).ok).toBe(true);
    const d = parseOperacions([{ op: "dividir_clip", clipId: "c1", t: 3 }, { op: "teletransporta" }]);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.error).toMatch(/Operació 1 .*tipus desconegut/);
    const c = parseOperacions([{ op: "afegir_text", text: "Hola", inici: -1, durada: 2 }]);
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.error).toMatch(/Operació 0 .*inici/);
    // camps sobrants: strict
    expect(parseOperacions([{ op: "dividir_clip", clipId: "c1", t: 3, hack: true }]).ok).toBe(false);
    expect(parseOperacions("no").ok).toBe(false);
  });

  it("la guia descriu totes les operacions", () => {
    const g = guiaOperacions();
    expect(Object.keys(g).sort()).toEqual([...NOMS_OPERACIONS].sort());
    expect(g.inserir_clip).toContain("recursId");
    expect(g.inserir_clip).toContain("entrada?");
  });
});

// ─── Traducció a reducers ─────────────────────────────────────────────────────

describe("aplicaOperacions — traducció als reducers", () => {
  it("retallar_clip i velocitat_clip donen el mateix resultat que el reducer directe", () => {
    const e = base();
    const id = principalId(e);
    const limits = () => ({ inici: 90, fi: 150 });
    expect(aplica(e, [{ op: "retallar_clip", clipId: id, costat: "fi", t: 12 }]).e).toEqual(retallaClip(e, id, "fi", 12, { limits }));
    expect(aplica(e, [{ op: "velocitat_clip", clipId: id, velocitat: 1.5 }]).e).toEqual(canviaVelocitat(e, id, 1.5, { limits }));
    const m = aplica(e, [{ op: "afegir_marcador", t: 4, nom: "Ganxo", tipus: "capitol" }]);
    expect(senseIds(m.e)).toEqual(senseIds(afegeixMarcador(e, 4, { nom: "Ganxo", tipus: "capitol" }).e));
    expect(m.resultats[0].ids?.marcadorId).toBe(m.e.marcadors[0].id);
  });

  it("insereix clips (amb subtítols), textos, transicions, efectes i divisions i retorna els ids", () => {
    const e = base();
    const r = aplica(e, [
      { op: "inserir_clip", recursId: "r1", entrada: 119, sortida: 128 },
      { op: "afegir_text", text: "Habitatge digne", inici: 0, durada: 3, funcio: "ganxo", estil: { color: "#FFCC00" } },
      { op: "afegir_efecte", clipId: principalId(e), efecte: "bn" },
    ]);
    const nou = r.resultats[0].ids!.clipId as string;
    const p = pistaPrincipal(r.e)!;
    expect(p.clips.map((c) => c.id)).toEqual([principalId(e), nou]);
    expect(duradaProjecte(r.e)).toBeCloseTo(18 + 9, 1);
    // subtítols generats de la transcripció per al clip nou
    expect(r.e.subtitols.linies.some((l) => l.clipId === nou && /moció/.test(l.text))).toBe(true);
    const text = totsElsClips(r.e).find((x) => x.clip.id === r.resultats[1].ids!.clipId)!;
    expect(text.pista.tipus).toBe("grafics");
    expect(text.clip.tipus === "text" && text.clip.estil.color).toBe("#FFCC00");
    expect(r.resultats[2].ids!.instancia).toBeTruthy();

    const t = aplica(r.e, [{ op: "posar_transicio", clipA: principalId(e), tipus: "fos", durada: 0.5 }, { op: "dividir_clip", clipId: nou, t: 22 }]);
    expect(t.e.transicions).toHaveLength(1);
    expect(t.resultats[0].ids!.transicioId).toBe(t.e.transicions[0].id);
    expect((t.resultats[1].ids!.nous as string[]).length).toBe(1);
  });

  it("edició per text: eliminar_paraules per text i treure_crosses escurcen el clip", () => {
    const e = base();
    const id = principalId(e);
    const r = aplica(e, [{ op: "eliminar_paraules", clipId: id, text: "a tothom" }]);
    expect(duradaProjecte(r.e)).toBeLessThan(duradaProjecte(e));
    expect(r.resultats[0].ids!.paraules).toEqual(["a", "tothom."]);
    const c = aplica(e, [{ op: "treure_crosses", llista: ["eh", "doncs"] }]);
    expect(duradaProjecte(c.e)).toBeLessThan(duradaProjecte(e));
    expect(indexsDeText([{ t: "Bon" }, { t: "dia," }, { t: "bon" }, { t: "dia" }], "bon dia", true)).toEqual([0, 1, 2, 3]);
  });

  it("treure_silencis fa servir la parla si no hi ha ona", () => {
    const e = base();
    const r = aplica(e, [{ op: "treure_silencis", minDurada: 0.5 }]);
    expect(duradaProjecte(r.e)).toBeLessThan(duradaProjecte(e));
  });

  it("muntar_cites crea una seqüència i les operacions següents hi poden treballar", () => {
    const e = base();
    const r = aplica(e, [
      { op: "muntar_cites", cites: [{ recursId: "r1", inici: 111, fi: 118 }, { recursId: "r1", inici: 100, fi: 104 }], nom: "Rèplica" },
    ]);
    const seq = r.resultats[0].ids!.sequenciaId as string;
    expect(seq).toBeTruthy();
    expect(r.e.sequencies?.find((q) => q.id === seq)).toBeTruthy();
    const s = aplica(r.e, [{ op: "activar_sequencia", sequenciaId: seq }, { op: "afegir_text", text: "Cites", inici: 0, durada: 2 }]);
    expect(s.sequenciaActiva).toBe(seq);
    // la principal no canvia; la seqüència rep el text
    expect(s.e.pistes).toEqual(r.e.pistes);
    expect(JSON.stringify(s.e.sequencies)).toContain("Cites");
  });

  it("subtítols, àudio, marca i publicació", () => {
    const e = base();
    const l = e.subtitols.linies[0];
    const r = aplica(e, [
      { op: "subtitols", plantilla: "caixa", maxLinies: 1 },
      { op: "editar_linia_subtitol", liniaId: l.id, text: "Bon dia!" },
      { op: "afegir_musica", recursId: "mus", volum: -18 },
      { op: "marca", logo: true },
      { op: "publicacio", text: "Mira què ha passat al ple #habitatge" },
      { op: "importar_subtitols", contingut: "1\n00:00:01,000 --> 00:00:02,000\nHola\n" },
    ]);
    expect(r.e.subtitols.plantilla).toBe("caixa");
    expect(r.e.subtitols.linies.find((x) => x.id === l.id)?.text).toBe("Bon dia!");
    expect(r.e.correccions?.length).toBe(1);
    expect(r.e.pistes.some((p) => p.tipus === "audio" && p.rol === "musica" && p.clips.length === 1)).toBe(true);
    expect(r.e.ducking.activat).toBe(true);
    expect(r.e.marca.logo).toBe(true);
    expect(r.e.publicacio?.text).toContain("habitatge");
    expect(r.e.subtitols.linies.some((x) => x.text === "Hola")).toBe(true);
  });

  it("referències inexistents i recursos fora del context fallen sense desar res", () => {
    const e = base();
    expect(() => aplica(e, [{ op: "dividir_clip", clipId: "no-hi-es", t: 2 }])).toThrow(ErrorOperacio);
    expect(() => aplica(e, [{ op: "inserir_clip", recursId: "rB" }])).toThrow(/no existeix, no hi tens accés o és d'un altre municipi/);
    expect(() => aplica(e, [{ op: "afegir_efecte", clipId: principalId(e), efecte: "inexistent" }])).toThrow(/efecte desconegut/);
    expect(() => aplica(e, [{ op: "eliminar_pista", pistaId: pistaPrincipal(e)!.id }])).toThrow(/principal/);
    // atòmic: la primera operació vàlida no es conserva si la segona falla
    let resultat: Edicio | null = null;
    try {
      resultat = aplica(e, [{ op: "afegir_text", text: "x", inici: 0, durada: 1 }, { op: "dividir_clip", clipId: "x", t: 1 }]).e;
    } catch {
      /* esperat */
    }
    expect(resultat).toBeNull();
  });

  it("avisa de les operacions que no canvien res", () => {
    const e = base();
    const r = aplica(e, [{ op: "marca", logo: false }]);
    expect(r.resultats[0].canvi).toBe(false);
    expect(r.avisos[0]).toMatch(/no ha canviat res/);
  });

  it("el resum és llegible: pistes, clips amb temps i tram, subtítols i paraules numerades", () => {
    const e = base();
    const r = resumEdicio(e, SEQUENCIA_PRINCIPAL, { paraules: true, transcripcions: ctxOps().transcripcions });
    const pistes = r.pistes as Array<{ principal?: boolean; clips: Array<{ tram?: number[]; inici: number }> }>;
    expect(pistes.find((p) => p.principal)!.clips[0].tram).toEqual([100, 118]);
    expect((r.subtitols as { total: number }).total).toBeGreaterThan(0);
    expect((r.paraules as Array<{ text: string }>)[0].text).toMatch(/^0:Bon 1:dia/);
  });
});

// ─── Antifiltració ────────────────────────────────────────────────────────────

const PERM = (altaveu: string, extra: Record<string, string> = {}) => normalizeMunicipiPermisos({ plens: "VIEW", altaveu, ...extra });

function projecte(id: string, espai: string | null, extra: Record<string, unknown> = {}) {
  const e = base();
  st.projectes.set(id, {
    id,
    titol: "P",
    descripcio: null,
    propietariId: "altre",
    espaiMunicipalId: espai,
    espaiMunicipal: espai ? { id: espai, slug: espai.toLowerCase(), nom: espai } : null,
    visibilitat: "ESPAI",
    estat: "ESBORRANY",
    propostaEstat: null,
    revisio: 3,
    formatPrincipal: "9:16",
    edicio: e,
    membres: [],
    recursos: [],
    exportacions: [],
    ple: null,
    ...extra,
  });
  return e;
}

describe("antifiltració", () => {
  beforeEach(() => {
    st.globals = { u1: {} };
    st.membres = { u1: [{ espai: { id: "A", slug: "a" }, rol: { sistema: false, permisos: PERM("EDIT") } }, { espai: { id: "V", slug: "v" }, rol: { sistema: false, permisos: PERM("VIEW") } }] };
    st.projectes.clear();
    st.recursos = [];
  });

  it("sense cap accés a Altaveu: NOT_FOUND", async () => {
    st.membres = { u2: [{ espai: { id: "A", slug: "a" }, rol: { sistema: false, permisos: PERM("NONE") } }] };
    await expect(contextMcp("u2")).rejects.toMatchObject({ codi: "NOT_FOUND" });
  });

  it("un projecte d'un municipi on no és membre no existeix; amb VIEW no es pot editar", async () => {
    projecte("pB", "B");
    projecte("pV", "V");
    const ctx = await contextMcp("u1");
    await expect(projecteAmbAcces(ctx, "pB", "VIEW")).rejects.toMatchObject({ codi: "NOT_FOUND" });
    await expect(projecteAmbAcces(ctx, "pV", "EDIT")).rejects.toMatchObject({ codi: "FORBIDDEN" });
    await expect(projecteAmbAcces(ctx, "pV", "VIEW")).resolves.toBeTruthy();
    expect(nivellProjecte(construeixContext({ id: "u1", role: "ASSESSOR", municipiOnly: true }, { altaveu: "EDIT" }, []), { propietariId: "u1", espaiMunicipalId: null, visibilitat: "PRIVAT", membres: [] })).toBe("NONE");
  });

  it("els recursos d'un altre municipi no entren al context d'un projecte", async () => {
    st.recursos = [
      { id: "rA", espaiMunicipalId: "A" },
      { id: "rB", espaiMunicipalId: "B" },
      { id: "rLliure", espaiMunicipalId: null },
    ];
    const ctx = await contextMcp("u1");
    const rows = await recursosPerProjecte(ctx, { id: "pA", espaiMunicipalId: "A" }, ["rA", "rB", "rLliure"]);
    expect(rows.map((r) => r.id).sort()).toEqual(["rA", "rLliure"]);
    expect(comprovaAmbit("A", ["A", "B"]).ok).toBe(false);
  });

  it("editar_projecte: inserir un mitjà d'un altre municipi falla i no desa res", async () => {
    projecte("pA", "A", { propietariId: "u1" });
    st.recursos = [
      { id: "r1", nom: "Ple", tipus: "VIDEO", espaiMunicipalId: "A", origenTipus: "PLE_MUNICIPAL", origenInici: 90, origenFi: 150, fitxerOffset: 90, fitxerRevisio: 0, durada: 60, transcripcio: null, parla: null, onaPath: null, pleId: null },
      { id: "rB", nom: "Ple B", tipus: "VIDEO", espaiMunicipalId: "B", origenTipus: "PLE_MUNICIPAL", origenInici: 0, origenFi: 60, fitxerOffset: 0, fitxerRevisio: 0, durada: 60, transcripcio: null, parla: null, onaPath: null, pleId: null },
    ];
    const peticio = { user: { id: "u1", email: "u1@x.cat" }, apiKeyId: "k1", origin: "https://clio.test" };
    const { prisma } = await import("@/lib/prisma");
    await expect(editaProjecte(peticio, { projecteId: "pA", revisio: 3, operacions: [{ op: "inserir_clip", recursId: "rB" }] })).rejects.toThrow(/altre municipi/);
    await expect(editaProjecte(peticio, { projecteId: "pA", revisio: 2, operacions: [] })).rejects.toMatchObject({ codi: "CONFLICT" });
    await expect(editaProjecte(peticio, { projecteId: "pA", revisio: 3, operacions: [{ op: "volar" }] })).rejects.toBeInstanceOf(ErrorAltaveuMcp);
    expect(prisma.videoProjecte.updateMany).not.toHaveBeenCalled();
  });
});

// ─── Propostes ────────────────────────────────────────────────────────────────

describe("propostes", () => {
  const ANALISI = {
    versio: 2,
    momentsClau: [{ inici: 101, titol: "Obertura", descripcio: "Comença el debat" }],
    confrontacions: [{ grupA: "g1", grupB: "g2", intensitat: 0.9, tema: "habitatge", inici: 112, cita: "No és veritat" }],
    votacions: [{ punt: "Moció habitatge", resultat: "APROVAT", vots: {}, inici: 120 }],
    preguntes: [],
  };

  it("evidències de l'anàlisi amb noms de grup i pes", () => {
    const ev = evidenciesAnalisi(ANALISI, { grup: (id) => ({ g1: "AAA", g2: "BBB" })[id] ?? null });
    expect(ev.map((x) => x.tipus).sort()).toEqual(["confrontacio", "moment", "votacio"]);
    expect(ev.find((x) => x.tipus === "confrontacio")!.titol).toBe("AAA vs BBB: habitatge");
    expect(evidenciesAnalisi(null)).toEqual([]);
  });

  it("candidats ajustats a frases senceres, sense solapaments i amb rèplica", () => {
    const ev = evidenciesAnalisi(ANALISI);
    const c = candidatsClips(ev, SEGMENTS, { duradaMin: 5, duradaMax: 30 });
    expect(c[0].tipus).toBe("confrontacio");
    // la confrontació (a 112, de B) comença a l'inici del segment i inclou la rèplica següent
    expect(c[0].inici).toBe(111);
    expect(c[0].fi).toBe(128);
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) expect(c[i].inici < c[j].fi - 1 && c[i].fi > c[j].inici + 1).toBe(false);
    const t = tramAlVoltant(SEGMENTS, 101, { duradaMin: 6, duradaMax: 30 });
    expect(t).toMatchObject({ inici: 100, fi: 110 });
  });

  it("esquema, dades desades i transicions d'estat", () => {
    const ok = zProposta.safeParse({ titol: "Rèplica", justificacio: "Moment fort", xarxes: ["instagram"], trams: [{ pleId: "p1", inici: 10, fi: 40 }] });
    expect(ok.success).toBe(true);
    expect(zProposta.safeParse({ titol: "x", justificacio: "y", trams: [{ pleId: "p1", inici: 10, fi: 10.5 }] }).success).toBe(false);
    expect(zProposta.safeParse({ titol: "x", justificacio: "y", xarxes: ["myspace"], trams: [{ pleId: "p1", inici: 1, fi: 9 }] }).success).toBe(false);
    if (ok.success) {
      const d = dadesProposta(ok.data, "k1", new Date("2026-10-11T10:00:00Z"));
      expect(d).toMatchObject({ versio: 1, justificacio: "Moment fort", xarxes: ["instagram"], clauMcp: "k1", creadaAt: "2026-10-11T10:00:00.000Z" });
    }
    expect(transicioProposta("PENDENT", "accepta")).toEqual({ ok: true, estat: "ACCEPTADA", estatProjecte: null });
    expect(transicioProposta("PENDENT", "descarta")).toEqual({ ok: true, estat: "DESCARTADA", estatProjecte: "ARXIVAT" });
    expect(transicioProposta("ACCEPTADA", "descarta").ok).toBe(false);
    expect(transicioProposta(null, "accepta").ok).toBe(false);
  });
});

// ─── Registre de les eines ────────────────────────────────────────────────────

describe("registre MCP", () => {
  it("registra les eines d'Altaveu amb anotacions de lectura/escriptura", async () => {
    const { registrarEinesAltaveu } = await import("@/lib/mcp-tools-altaveu");
    const eines = new Map<string, { annotations?: { readOnlyHint?: boolean } }>();
    registrarEinesAltaveu({ registerTool: (nom: string, def: { annotations?: { readOnlyHint?: boolean } }) => void eines.set(nom, def) } as never, { user: { id: "u1", email: "u1@x.cat", name: "U", role: "ASSESSOR" }, apiKeyId: "k1", origin: "https://clio.test" });
    for (const n of ["llistar_projectes_altaveu", "obtenir_projecte_altaveu", "llistar_recursos_altaveu", "cataleg_altaveu", "transcripcio_altaveu", "cercar_paraula_altaveu", "cercar_moments_plens_altaveu", "suggerir_clips_ple", "estat_exportacions_altaveu", "llistar_propostes_altaveu"]) {
      expect(eines.get(n)?.annotations?.readOnlyHint, n).toBe(true);
    }
    for (const n of ["editar_projecte_altaveu", "aplicar_edicio_altaveu", "crear_projecte_altaveu", "afegir_recurs_altaveu", "exportar_projecte_altaveu", "proposar_video_altaveu"]) {
      expect(eines.get(n)?.annotations?.readOnlyHint, n).toBe(false);
    }
  });
});
