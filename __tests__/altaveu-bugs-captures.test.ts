/**
 * Altaveu — regressió dels bugs trobats en fer les captures (docs/altaveu/bugs-captures.md)
 * i de les limitacions anotades pels paquets (docs/altaveu/revisio-bugs.md).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { nomParlant } from "@/lib/altaveu/base";
import { edicioPerDefecte, marcaV2Defecte, nouClipVideo, type Clip, type Edicio, type PistaVideo } from "@/lib/altaveu/edicio";
import { clipDinsFinestra } from "@/lib/altaveu/render/finestra-clips";
import { desfesRecursosGl, PREFIX_RECURS_GL } from "@/lib/altaveu/render/efectes-gl";
import { trossosProcedencia, type RecursProcedencia } from "@/lib/altaveu/render/procedencia";

const st = vi.hoisted(() => ({
  recurs: null as Record<string, unknown> | null,
  logo: null as Record<string, unknown> | null,
  findFirstArgs: [] as unknown[],
  serveFile: vi.fn(async () => new Response("img", { status: 200 })),
  projecte: null as Record<string, unknown> | null,
  exportsCreats: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    videoRecurs: {
      findUnique: vi.fn(async () => st.recurs),
      findFirst: vi.fn(async (a: unknown) => {
        st.findFirstArgs.push(a);
        return st.logo;
      }),
    },
    videoProjecte: {
      findUnique: vi.fn(async () => st.projecte),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    videoConfiguracio: { findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => null) },
    videoExport: {
      create: vi.fn(async (a: { data: Record<string, unknown> }) => {
        st.exportsCreats.push(a.data);
        return { id: `e${st.exportsCreats.length}` };
      }),
    },
  },
}));
vi.mock("@/lib/altaveu/acces", async (orig) => ({
  ...(await orig<typeof import("@/lib/altaveu/acces")>()),
  requireRecurs: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/drive-preview", async (orig) => ({ ...(await orig<typeof import("@/lib/drive-preview")>()), serveFile: st.serveFile }));
vi.mock("@/lib/drive-storage", () => ({ resolvePhysicalPath: (r: string) => `/tmp/altaveu-test/${r}` }));
vi.mock("@/lib/altaveu/cua", () => ({ posicionsCua: vi.fn(async () => new Map()), encuarRender: vi.fn(async () => undefined), abortar: vi.fn() }));
vi.mock("@/lib/altaveu/fonts/ple-municipal", () => ({
  carregarConsistori: vi.fn(async () => ({ regidors: new Map(), grups: new Map() })),
  dataPleDe: vi.fn(() => null),
  regidorsContext: vi.fn(() => []),
  regidorsRetol: vi.fn(() => []),
  segmentsContext: vi.fn(async () => ({ segments: [] })),
}));

const ARREL = path.resolve(__dirname, "..");
const font = (rel: string) => readFileSync(path.join(ARREL, rel), "utf8");

// ─── 1. exports/ abans del rename ─────────────────────────────────────────────

describe("bug 1 — feina.ts crea exports/ abans de moure-hi l'MP4", () => {
  it("no fa servir ensureDir (crea el PARE) per al directori d'exportacions", () => {
    const s = font("lib/altaveu/render/feina.ts");
    expect(s).not.toMatch(/ensureDir\(resolvePhysicalPath\(exportsRel\)\)/);
    expect(s).toMatch(/fs\.mkdir\(resolvePhysicalPath\(exportsRel\), \{ recursive: true \}\)/);
    // l'ordre: primer el directori, després el rename
    expect(s.indexOf("fs.mkdir(resolvePhysicalPath(exportsRel)")).toBeLessThan(s.indexOf("fs.rename(sortidaTmp"));
  });
});

// ─── 2. Miniatures d'imatges ──────────────────────────────────────────────────

describe("bug 2 — /media/poster d'un recurs IMATGE", () => {
  const recurs = (tipus: string) => ({ tipus, fitxerRevisio: 1, fontPath: "a/font.png", proxyPath: "a/proxy.webp", proxyMobilPath: null, spritePath: null, onaPath: null, posterPath: "a/poster.jpg" });
  const crida = async (tipus: string) => {
    const { GET } = await import("@/app/api/altaveu/recursos/[id]/media/[tipus]/route");
    return GET(new NextRequest(`http://x/api/altaveu/recursos/r1/media/${tipus}`), { params: { id: "r1", tipus } });
  };
  beforeEach(() => st.serveFile.mockClear());

  it("serveix el pòster d'una imatge (abans 404)", async () => {
    st.recurs = recurs("IMATGE");
    const r = await crida("poster");
    expect(r.status).toBe(200);
    expect(st.serveFile).toHaveBeenCalledTimes(1);
  });
  it("continua servint el pòster d'un vídeo", async () => {
    st.recurs = recurs("VIDEO");
    expect((await crida("poster")).status).toBe(200);
  });
  it("manté la coherència tipus ↔ fitxer per a la resta", async () => {
    st.recurs = recurs("VIDEO");
    expect((await crida("imatge")).status).toBe(404);
    st.recurs = recurs("IMATGE");
    expect((await crida("proxy")).status).toBe(404);
    expect((await crida("proxy-imatge")).status).toBe(200);
  });
});

// ─── 3. Logo de la marca al visor ─────────────────────────────────────────────

function filaRecurs(id: string, extra: Record<string, unknown> = {}) {
  const d = new Date("2026-01-01T00:00:00Z");
  return {
    id, tipus: "IMATGE", nom: id, origenTipus: "PUJADA", origenRef: null, estat: "LLEST", progres: 100, fase: null, error: null,
    durada: null, amplada: 512, alcada: 512, posterPath: `${id}/poster.jpg`, spritePath: null, fontPath: `${id}/logo.png`, proxyPath: `${id}/proxy.webp`,
    proxyMobilPath: null, onaPath: null, transcripcio: null, fitxerRevisio: 2, espaiMunicipal: null, visibilitat: "PRIVAT", propietari: { id: "u1", name: "U" },
    mida: null, _count: { projectes: 0 }, createdAt: d, updatedAt: d, fps: null, teVideo: false, teAudio: false, origenInici: null, origenFi: null,
    fitxerOffset: 0, origenMeta: null, pleId: null, espaiParlamentId: null, spriteMeta: null, plans: null, parla: null, ...extra,
  };
}

describe("bug 3 — projecteDetall inclou el logo de la marca", () => {
  it("afegeix el recurs del logo (no és a VideoProjecteRecurs) amb URL a través del projecte", async () => {
    const { projecteDetall } = await import("@/lib/altaveu/db");
    st.logo = filaRecurs("logo1");
    st.findFirstArgs = [];
    const d = new Date("2026-01-01T00:00:00Z");
    const row = {
      id: "p1", titol: "P", descripcio: null, estat: "ESBORRANY", visibilitat: "PRIVAT", origenTipus: "BUIT", formatPrincipal: "9:16", duradaSegons: 0,
      propietariId: "u1", propietari: { id: "u1", name: "U" }, espaiMunicipalId: null, espaiMunicipal: null, ple: null, regidorId: null,
      membres: [], recursos: [], exportacions: [], edicio: edicioPerDefecte({ tipus: "buit", format: "9:16" }), revisio: 3, editatAt: null, createdAt: d, updatedAt: d,
      aprovatAt: null, aprovatRevisio: null, propostaEstat: null, proposta: null, exportarEnLlest: [],
      marca: { id: "m1", nom: "M", global: false, dades: { ...marcaV2Defecte(), logoRecursId: "logo1" }, propietariId: "u1", espaiMunicipalId: null, updatedAt: d, espaiMunicipal: null },
    };
    const ctx = { userId: "u1", global: "EDIT", espais: new Map(), admin: false } as never;
    const p = await projecteDetall(row as never, ctx, "EDIT");
    const logo = p.recursos.find((r) => r.id === "logo1");
    expect(logo).toBeTruthy();
    expect(logo!.urls.imatge).toContain("projecte=p1");
    // no compta com a mitjà del projecte en preparació
    expect(p.preparacio.total).toBe(0);
    expect(st.findFirstArgs[0]).toMatchObject({ where: { id: "logo1", estat: "LLEST" } });
  });

  it("l'accés per ?projecte= accepta el logo de la marca del projecte", () => {
    const s = font("lib/altaveu/acces.ts");
    expect(s).toMatch(/marca: \{ dades: \{ path: \["logoRecursId"\], equals: id \} \}/);
  });
});

// ─── 4. Fonts d'Altaveu al visor ──────────────────────────────────────────────

describe("bug 4 — el visor enllaça public/fonts/altaveu/fonts.css", () => {
  it("enllacaFontsAltaveu afegeix un sol <link> i força la càrrega de les cares", async () => {
    const { enllacaFontsAltaveu, URL_FONTS_ALTAVEU } = await import("@/components/altaveu/motor/fonts-document");
    const fills: Array<Record<string, unknown>> = [];
    const carregues: string[] = [];
    const listeners: Record<string, () => void> = {};
    const doc = {
      getElementById: (id: string) => fills.find((x) => x.id === id) ?? null,
      createElement: () => ({ addEventListener: (ev: string, f: () => void) => (listeners[ev] = f) }) as Record<string, unknown>,
      head: { appendChild: (x: Record<string, unknown>) => fills.push(x) },
      fonts: { load: (f: string) => (carregues.push(f), Promise.resolve([])) },
    } as unknown as Document;
    const a = enllacaFontsAltaveu(doc);
    const b = enllacaFontsAltaveu(doc);
    expect(a).toBe(b);
    expect(fills).toHaveLength(1);
    expect(fills[0]).toMatchObject({ rel: "stylesheet", href: URL_FONTS_ALTAVEU });
    listeners.load();
    expect(carregues.some((x) => x.includes('"Archivo Black"'))).toBe(true);
    expect(enllacaFontsAltaveu(undefined)).toBeNull();
  });
  it("el Visor i AltaveuApp el criden", () => {
    expect(font("components/altaveu/editor/visor/Visor.tsx")).toMatch(/enllacaFontsAltaveu\(\)/);
    expect(font("components/altaveu/AltaveuApp.tsx")).toMatch(/enllacaFontsAltaveu\(\)/);
  });
});

// ─── 5. Nom del parlant a la transcripció ─────────────────────────────────────

describe("bug 5 — TranscripcioSync mostra el regidor i no «SPEAKER_xx»", () => {
  const regidors = [{ id: "r1", nom: "Anna Puig" }];
  it("regidor identificat", () => expect(nomParlant({ speaker: "SPEAKER_04", regidorId: "r1" }, regidors)).toBe("Anna Puig"));
  it("etiqueta crua de diarització", () => expect(nomParlant({ speaker: "SPEAKER_04", regidorId: null }, regidors)).toBe("Parlant 4"));
  it("regidor desconegut → speaker", () => expect(nomParlant({ speaker: "Alcaldessa", regidorId: "rX" }, regidors)).toBe("Alcaldessa"));
  it("sense res", () => expect(nomParlant({ speaker: null, regidorId: null }, [])).toBe("Parlant"));
  it("el component fa servir nomParlant", () => expect(font("components/altaveu/editor/TranscripcioSync.tsx")).toMatch(/nomParlant\(s, projecte\.context\.regidors\)/));
});

// ─── 6. Menú contextual dins la pantalla ──────────────────────────────────────

describe("bug 6 — TornContextMenu es posiciona quan ja té mida", () => {
  it("posicioMenu el gira cap a l'esquerra/amunt si no hi cap", async () => {
    const { posicioMenu } = await import("@/components/altaveu/rapid/TornContextMenu");
    expect(posicioMenu(100, 100, 260, 300, 1280, 800)).toEqual({ top: 100, left: 100 });
    expect(posicioMenu(1200, 700, 260, 300, 1280, 800)).toEqual({ top: 400, left: 940 });
    // més alt que la finestra: enganxat al marge superior
    expect(posicioMenu(10, 10, 260, 900, 1280, 800).top).toBe(8);
  });
  it("es recalcula quan el portal munta el node (callback ref + ResizeObserver)", () => {
    const s = font("components/altaveu/rapid/TornContextMenu.tsx");
    expect(s).toMatch(/\[node, x, y, isSheet\]/);
    expect(s).toMatch(/new ResizeObserver\(calc\)/);
    expect(s).not.toMatch(/ref=\{ref\}/);
  });
});

// ─── Fotograma de comprovació: preparacions limitades a la finestra ──────────

function clip(id: string, inici: number, dur: number, extra: Partial<Clip> = {}): Clip {
  return { ...nouClipVideo("rv", 0, dur), id, inici, ...extra } as Clip;
}

describe("fotograma — els pre-renders i el GL només per als clips de la finestra", () => {
  it("clipDinsFinestra", () => {
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0] as PistaVideo).clips = [clip("a", 0, 10), clip("b", 10, 10), clip("c", 40, 5)] as never;
    const dins = clipDinsFinestra(e, { de: 12, a: 12.04 }, 0);
    expect(dins({ id: "a" })).toBe(false);
    expect(dins({ id: "b" })).toBe(true);
    expect(dins({ id: "c" })).toBe(false);
    // clips de dins de seqüències: només si hi ha una seqüència activa
    expect(dins({ id: "intern" })).toBe(false);
    // amb el marge, les transicions que hi entren
    expect(clipDinsFinestra(e, { de: 12, a: 12.04 }, 5)({ id: "a" })).toBe(true);
  });
  it("fotograma.ts executa els mateixos passos previs que feina.ts", () => {
    const s = font("lib/altaveu/render/fotograma.ts");
    expect(s).toMatch(/preparaPrerenders\(/);
    expect(s).toMatch(/preparaRenderGl\(/);
    expect(s).toMatch(/preparaActiusRender\(/);
  });
});

// ─── Procedència amb efectes GL ───────────────────────────────────────────────

describe("procedència (G6) — els clips re-apuntats a gl-<clip> conserven l'origen", () => {
  it("desfesRecursosGl torna el recurs original i el manifest el troba", () => {
    const original: Edicio = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (original.pistes[0] as PistaVideo).clips = [clip("k1", 0, 4, { recursId: "ple1" } as never)] as never;
    const re: Edicio = JSON.parse(JSON.stringify(original));
    ((re.pistes[0] as PistaVideo).clips[0] as { recursId: string }).recursId = `${PREFIX_RECURS_GL}k1`;
    const recursos = new Map<string, RecursProcedencia>([["ple1", { id: "ple1", tipus: "VIDEO", nom: "Ple", origenTipus: "PLE_MUNICIPAL", origenRef: null, origenMeta: { titol: "Ple de gener" } }]]);
    expect(trossosProcedencia(re, recursos)).toHaveLength(0);
    const desfeta = desfesRecursosGl(re, original);
    const t = trossosProcedencia(desfeta, recursos);
    expect(t).toHaveLength(1);
    expect(t[0].recursId).toBe("ple1");
    // l'edició sense efectes GL no canvia
    expect(desfesRecursosGl(original, original)).toEqual(original);
  });
});

// ─── Exportacions diferides (exportarEnLlest) d'una altra seqüència ──────────

describe("exportarEnLlest conserva la seqüència (C10)", () => {
  it("encuaExportarEnLlest congela la vista de la seqüència demanada", async () => {
    const { encuaExportarEnLlest } = await import("@/lib/altaveu/db");
    const e = edicioPerDefecte({ tipus: "buit", format: "9:16" });
    (e.pistes[0] as PistaVideo).clips = [clip("pp", 0, 3)] as never;
    const sb = { id: "seqB", nom: "B", tipus: "linia", transicions: [], pistes: [{ ...e.pistes[0], clips: [clip("bb", 0, 7)] }] };
    const edicio = { ...e, sequencies: [sb] };
    st.exportsCreats = [];
    st.projecte = {
      id: "p1", edicio, formatPrincipal: "9:16", propietariId: "u1", editorId: "u1", espaiMunicipalId: null, estat: "ESBORRANY", revisio: 1, aprovatRevisio: null, propostaEstat: null,
      recursos: [{ recurs: { id: "rv", estat: "LLEST", fitxerRevisio: 1 } }],
      exportarEnLlest: [{ format: "9:16", preset: "web" }, { format: "9:16", preset: "web", sequenciaId: "seqB" }],
    };
    const ids = await encuaExportarEnLlest("p1");
    expect(ids).toHaveLength(2);
    expect(st.exportsCreats[0].sequenciaId).toBeUndefined();
    expect(st.exportsCreats[1].sequenciaId).toBe("seqB");
    const ed1 = st.exportsCreats[1].edicio as Edicio;
    expect((ed1.pistes[0] as PistaVideo).clips.map((c) => c.id)).toEqual(["bb"]);
    expect(st.exportsCreats[0].edicioHash).not.toBe(st.exportsCreats[1].edicioHash);
  });
  it("la ruta POST i feina.ts desen la seqüència a exportarEnLlest", () => {
    expect(font("app/api/altaveu/projectes/[id]/exportacions/route.ts")).toMatch(/sequenciaId: seq/);
    expect(font("lib/altaveu/render/feina.ts")).toMatch(/sequenciaId: seq/);
  });
});

// ─── Altres correccions de la caça sistemàtica (guardes de codi) ──────────────

describe("caça sistemàtica — regressions", () => {
  it("useEdicio espera TOTS els desats en curs abans d'enviar-ne un altre (409 fals)", () => {
    expect(font("components/altaveu/editor/useEdicio.ts")).toMatch(/while \(enCurs\.current\)/);
  });
  it("Descodificador tanca els VideoFrame si la descodificació falla", () => {
    expect(font("components/altaveu/motor/Descodificador.ts")).toMatch(/catch \(err\) \{\s*\/\/[^\n]*\n\s*gop\.forEach\(\(f\) => f\.close\(\)\)/);
  });
  it("Compositor reutilitza una textura per clip per als VideoFrame i les esborra", () => {
    const s = font("components/altaveu/motor/Compositor.ts");
    expect(s).toMatch(/texturaDe\(f, capa\.clipId\)/);
    expect(s).toMatch(/texturesFrame\.forEach\(\(e\) => gl\.deleteTexture\(e\.tex\)\)/);
  });
  it("la neteja esborra el manifest i l'informe de sonoritat de les files que elimina", () => {
    expect(font("lib/altaveu/cua.ts")).toMatch(/esborrarFitxersExport\(e\)/);
  });
  it("restaurar una versió sincronitza els recursos i reobre l'aprovació", () => {
    const s = font("app/api/altaveu/projectes/[id]/versions/[vid]/restaura/route.ts");
    expect(s).toMatch(/sincronitzaRecursos\(tx, params\.id, existents\)/);
    expect(s).toMatch(/reobreSiAprovat\(tx/);
  });
  it("regenerar subtítols reobre un projecte aprovat", () => {
    expect(font("app/api/altaveu/projectes/[id]/accions/route.ts")).toMatch(/reobreSiAprovat\(tx, row\.id/);
  });
});
