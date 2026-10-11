/**
 * Altaveu v3 · P6 — flux de treball (pur i integració lleugera): versions
 * (diferències), marcadors, intercanvi EDL/FCPXML, paleta d'ordres i dreceres,
 * mode rendiment, demultiplexor MP4 (WebCodecs) i compilació dels shaders de
 * PREVISUALITZACIÓ de P6 amb altaveu-gl (mateix compilador GLSL ES 3.00 de Mesa).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { teFfmpeg, videoSintetic } from "../__fixtures__/altaveu/sintetic";
import { diferenciesEdicio, textDiferencies } from "@/lib/altaveu/accions/flux";
import { afegeixMarcador, marcadorVei, marcadorsOrdenats } from "@/lib/altaveu/accions/marcadors";
import { edicioPerDefecte, normalitzaEdicio, nouClipVideo, type ClipVideo, type Edicio, type PistaVideo } from "@/lib/altaveu/edicio";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { configuraRendiment, simplificaEfectes } from "@/lib/altaveu/expansors/rendiment";
import { exportaEdl, exportaFcpxml, type RecursIntercanvi } from "@/lib/altaveu/intercanvi";
import { timecode } from "@/lib/altaveu/intercanvi/comu";
import { llistaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { preparaCos } from "@/lib/altaveu/biblioteca/glsl";
import { analitzaMoov, gopDe, mostraA } from "@/components/altaveu/motor/demux-mp4";
import { fsEfecte } from "@/components/altaveu/motor/shaders/comuns";
import { fsTransicioAltaveu, fsTransicioGlTransitions } from "@/components/altaveu/motor/shaders/transicions";
import { transicioGlsl } from "@/components/altaveu/motor/registre";
import { TRANSICIONS_V3_GLSL } from "@/components/altaveu/motor/registre/transicions/v3";
import { transicioGlitch } from "@/components/altaveu/motor/registre/transicions/glitch";
import { puntuaOrdre } from "@/components/altaveu/editor/flux/Paleta";
import { conflictesDreceres } from "@/components/altaveu/editor/flux/Dreceres";
import { ORDRES, taulaDreceres } from "@/components/altaveu/editor/registre";
import { descendents, passaFiltre, type Organitzacio } from "@/components/altaveu/mitjans/Organitzacio";

function edicio(): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format: "16:9" });
  (e.pistes[0] as PistaVideo).clips = [
    nouClipVideo("rA", 10, 14, { id: "a", nom: "Intervenció" }),
    nouClipVideo("rB", 100, 104, { id: "b", inici: 3.5, velocitat: 2 }),
    nouClipVideo("rA", 20, 23, { id: "c", inici: 5.5 }),
  ];
  e.transicions = [{ id: "t1", clipA: "a", clipB: "b", tipus: "fos", durada: 0.5 }];
  e.marcadors = [{ id: "m1", t: 2, nom: "Capítol 1", color: "#E2B93B", tipus: "capitol" }];
  return normalitzaEdicio(e);
}

describe("F3: diferències entre versions", () => {
  it("detecta clips afegits, eliminats i modificats i ho resumeix", () => {
    const a = edicio();
    const b = JSON.parse(JSON.stringify(a)) as Edicio;
    const p = b.pistes[0] as PistaVideo;
    (p.clips[0] as ClipVideo).entrada = 11;
    p.clips = p.clips.filter((c) => c.id !== "c");
    p.clips.push(nouClipVideo("rC", 0, 2, { id: "d", inici: 7.5 }));
    b.marcadors.push({ id: "m2", t: 4, nom: "Nou", color: "#fff", tipus: "nota" });
    const d = diferenciesEdicio(a, normalitzaEdicio(b));
    expect(d.iguals).toBe(false);
    expect(d.clipsAfegits.map((x) => x.id)).toEqual(["d"]);
    expect(d.clipsEliminats.map((x) => x.id)).toEqual(["c"]);
    expect(d.clipsModificats.find((x) => x.id === "a")?.camps).toContain("entrada");
    expect(d.marcadors.afegits).toBe(1);
    const text = textDiferencies(d).join("\n");
    expect(text).toContain("1 clip afegit");
    expect(text).toContain("Intervenció");
    expect(diferenciesEdicio(a, a).iguals).toBe(true);
    expect(textDiferencies(diferenciesEdicio(a, a))).toEqual(["Sense diferències."]);
  });
});

describe("F6: marcadors", () => {
  it("llista ordenada i navegació al següent/anterior", () => {
    let e = edicio();
    e = afegeixMarcador(e, 6, { nom: "B" }).e;
    e = afegeixMarcador(e, 1, { nom: "A" }).e;
    expect(marcadorsOrdenats(e).map((m) => m.t)).toEqual([1, 2, 6]);
    expect(marcadorVei(e, 2, 1)?.t).toBe(6);
    expect(marcadorVei(e, 2, -1)?.t).toBe(1);
    expect(marcadorVei(e, 6, 1)).toBeNull();
  });
});

describe("F12: intercanvi EDL i FCPXML", () => {
  const recursos = new Map<string, RecursIntercanvi>([
    ["rA", { id: "rA", nom: "Ple de març", tipus: "VIDEO", durada: 600, fitxer: "ple-marc.mp4", teAudio: true }],
    ["rB", { id: "rB", nom: "Roda de premsa", tipus: "VIDEO", durada: 600, fitxer: "roda.mp4", teAudio: true }],
  ]);
  const entrada = { edicio: edicio(), recursos, titol: "Prova & <proves>", amplada: 1920, alcada: 1080 };

  it("timecode HH:MM:SS:FF", () => {
    expect(timecode(3661.5, 30)).toBe("01:01:01:15");
  });

  it("EDL CMX3600: talls, encadenat (D) amb durada en fotogrames, M2 i noms de clip", () => {
    const edl = exportaEdl(entrada);
    const l = edl.split("\n");
    expect(l[0]).toBe("TITLE: Prova & <proves>");
    expect(l[1]).toBe("FCM: NON-DROP FRAME");
    expect(edl).toMatch(/^001 {2}PLEDE001 V {5}C {8}00:00:10:00 00:00:13:15 00:00:00:00 00:00:03:15$/m);
    // Encadenat de 15 fotogrames (0,5 s a 30 fps) cap a B
    expect(edl).toMatch(/^002 {2}PLEDE001 V {5}C {8}00:00:13:15 00:00:13:15 00:00:03:15 00:00:03:15$/m);
    expect(edl).toMatch(/^002 {2}RODAD002 V {5}D {4}015 00:01:40:00 00:01:44:00 00:00:03:15 00:00:05:15$/m);
    expect(edl).toMatch(/^M2 {3}RODAD002 060\.0 {16}00:01:40:00$/m);
    expect(edl).toContain("* FROM CLIP NAME: Intervenció");
    expect(edl).toContain("* SOURCE FILE: roda.mp4");
    expect(edl).toContain("* LOC: 00:00:02:00 RED Capítol 1");
  });

  it("FCPXML 1.10 ben format: actius, història principal amb transició, capítol i XML escapat", () => {
    const x = exportaFcpxml(entrada);
    expect(x.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(x).toContain('<fcpxml version="1.10">');
    expect(x).toContain('<format id="r1" name="FFVideoFormat1080p30" frameDuration="1/30s" width="1920" height="1080"/>');
    expect(x).toContain('name="Ple de març"');
    expect(x).toContain('<project name="Prova &amp; &lt;proves&gt;">');
    expect(x).toMatch(/<transition name="Cross Dissolve" offset="105\/30s" duration="15\/30s"\/>/);
    expect(x).toContain("<timeMap>");
    expect(x).toContain('<chapter-marker start="60/30s"');
    // Etiquetes equilibrades
    const obertes = (x.match(/<(spine|gap|sequence|project|event|library|resources|fcpxml|asset)[\s>]/g) ?? []).length;
    const tancades = (x.match(/<\/(spine|gap|sequence|project|event|library|resources|fcpxml|asset)>/g) ?? []).length;
    const autotancades = (x.match(/<gap [^>]*\/>/g) ?? []).length;
    expect(obertes - autotancades).toBe(tancades);
    if (spawnSync("xmllint", ["--version"]).status === 0) {
      const r = spawnSync("xmllint", ["--noout", "-"], { input: x });
      expect(r.status).toBe(0);
    }
  });
});

describe("F7: carpetes, col·leccions i etiquetes", () => {
  const org: Organitzacio = {
    carpetes: [
      { id: "c1", nom: "Plens", tipus: "CARPETA", pareId: null, color: null, recursos: 1, editable: true },
      { id: "c2", nom: "2026", tipus: "CARPETA", pareId: "c1", color: null, recursos: 1, editable: true },
      { id: "k1", nom: "Millors moments", tipus: "COLLECCIO", pareId: null, color: null, recursos: 1, editable: true },
    ],
    recursos: { r1: { etiquetes: ["Pressupost"], carpetes: ["c2"] }, r2: { etiquetes: [], carpetes: ["k1"] } },
    etiquetes: [{ nom: "Pressupost", n: 1 }],
  };
  it("una carpeta inclou les subcarpetes; les etiquetes no distingeixen majúscules", () => {
    expect(Array.from(descendents(org.carpetes, "c1")).sort()).toEqual(["c1", "c2"]);
    expect(passaFiltre(org, "r1", { carpeta: "c1", etiqueta: null })).toBe(true);
    expect(passaFiltre(org, "r2", { carpeta: "c1", etiqueta: null })).toBe(false);
    expect(passaFiltre(org, "r2", { carpeta: "k1", etiqueta: null })).toBe(true);
    expect(passaFiltre(org, "r1", { carpeta: null, etiqueta: "pressupost" })).toBe(true);
    expect(passaFiltre(org, "r3", { carpeta: null, etiqueta: null })).toBe(true);
    expect(passaFiltre(org, "r3", { carpeta: "c1", etiqueta: null })).toBe(false);
  });
});

describe("F9 i F4: paleta d'ordres i dreceres", () => {
  it("la paleta és Ctrl+K i «divideix» Ctrl+Maj+K, sense conflictes per defecte", () => {
    const t = taulaDreceres();
    expect(t.get("mod+k")?.id).toBe("p6.paleta");
    expect(t.get("mod+shift+k")?.id).toBe("edicio.divideix");
    expect(conflictesDreceres({}).size).toBe(0);
    expect(conflictesDreceres({ "edicio.divideix": ["mod+k"] }).get("mod+k")).toEqual(expect.arrayContaining(["edicio.divideix", "p6.paleta"]));
    expect(ORDRES.filter((o) => o.id.startsWith("p6.")).length).toBeGreaterThanOrEqual(15);
  });
  it("cerca aproximada (sense accents, inicials)", () => {
    expect(puntuaOrdre("Divideix al capçal", "divid")).toBeGreaterThan(0);
    expect(puntuaOrdre("Divideix al capçal", "capcal")).toBeGreaterThan(0);
    expect(puntuaOrdre("Exporta per lots…", "epl")).toBeGreaterThan(0);
    expect(puntuaOrdre("Divideix al capçal", "xyz")).toBe(0);
    expect(puntuaOrdre("Versions del projecte", "versions")).toBeGreaterThan(puntuaOrdre("Versions del projecte", "vrs"));
  });
});

describe("F13: mode rendiment", () => {
  it("l'expansor de previsualització desactiva els efectes cars només si està activat", () => {
    const e = edicio();
    ((e.pistes[0] as PistaVideo).clips[0] as ClipVideo).efectes = [
      { id: "f1", efecte: "bib:semito-color", params: {}, actiu: true },
      { id: "f2", efecte: "vinyeta", params: {}, actiu: true },
    ];
    expect(simplificaEfectes(e).pistes[0].clips[0]).toMatchObject({ efectes: [{ id: "f1", actiu: false }, { id: "f2", actiu: true }] });
    const ctx = { ambit: "previsualitzacio" as const, recursos: new Map() };
    expect(((expandeixEdicio(e, ctx).pistes[0] as PistaVideo).clips[0] as { efectes: Array<{ actiu: boolean }> }).efectes[0].actiu).toBe(true);
    configuraRendiment(true);
    try {
      expect(((expandeixEdicio(e, ctx).pistes[0] as PistaVideo).clips[0] as { efectes: Array<{ actiu: boolean }> }).efectes[0].actiu).toBe(false);
      expect(((expandeixEdicio(e, { ...ctx, ambit: "render" }).pistes[0] as PistaVideo).clips[0] as { efectes: Array<{ actiu: boolean }> }).efectes[0].actiu).toBe(true);
    } finally {
      configuraRendiment(false);
    }
  });
});

// ─── Integració ───────────────────────────────────────────────────────────────

const dir = mkdtempSync(join(tmpdir(), "altaveu-p6-flux-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!teFfmpeg())("F2: demultiplexor MP4 propi (WebCodecs)", () => {
  it("taula de mostres i configuració avc1 iguals que les d'ffprobe (proxy faststart amb fotogrames B)", () => {
    const f = videoSintetic(dir, { nom: "proxy.mp4", durada: 3, w: 320, h: 180, fps: 30 })!;
    // Com els proxys: x264 amb B, GOP fix i faststart
    const p = join(dir, "proxy-b.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", f, "-c:v", "libx264", "-preset", "veryfast", "-g", "15", "-keyint_min", "15", "-sc_threshold", "0", "-bf", "2", "-c:a", "copy", "-movflags", "+faststart", p]);
    const bytes = new Uint8Array(readFileSync(p));
    const pista = analitzaMoov(bytes);
    expect(pista.codec).toMatch(/^avc1\.[0-9a-f]{6}$/);
    expect([pista.amplada, pista.alcada]).toEqual([320, 180]);
    expect(pista.mostres).toHaveLength(90);
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_packets", "-show_entries", "packet=pts_time,dts_time,pos,size,flags", "-of", "json", p], { encoding: "utf8" })) as { packets: Array<{ pts_time: string; pos: string; size: string; flags: string }> };
    probe.packets.forEach((k, i) => {
      const m = pista.mostres[i];
      expect(m.offset).toBe(Number(k.pos));
      expect(m.mida).toBe(Number(k.size));
      expect(m.clau).toBe(k.flags.startsWith("K"));
      expect(m.cts).toBeCloseTo(Number(k.pts_time), 3);
    });
    // Fotograma del capçal i el seu GOP (clau al principi)
    const i = mostraA(pista, 1.0);
    expect(pista.mostres[i].cts).toBeCloseTo(1.0, 3);
    const [a, b] = gopDe(pista, i);
    expect(pista.mostres[a].clau).toBe(true);
    expect(b - a + 1).toBe(15);
    expect(mostraA(pista, 0.01)).toBe(pista.perCts[0]);
  });
});

/** Compila altaveu-gl (si hi ha gcc + EGL) per validar els shaders de la previsualització */
function compilaGl(): string | null {
  const bin = join(dir, "altaveu-gl");
  const r = spawnSync("gcc", ["-O2", "-o", bin, resolve(__dirname, "..", "tools", "altaveu-gl", "altaveu-gl.c"), "-lEGL", "-lGLESv2"]);
  if (r.status !== 0 || !existsSync(bin)) return null;
  return spawnSync(bin, ["--info", "--w", "2", "--h", "2"], { env: { ...process.env, GALLIUM_DRIVER: "llvmpipe", LIBGL_ALWAYS_SOFTWARE: "1" } }).status === 0 ? bin : null;
}
const GL = compilaGl();

describe.skipIf(!GL)("shaders de PREVISUALITZACIÓ de P6 (GLSL ES 3.00, compilador de Mesa)", () => {
  /** El vertex shader d'altaveu-gl no té v_uv: s'hi posa una constant */
  const comprova = (id: string, fs: string, mode: "transicio" | "efecte") => {
    const f = join(dir, `${id.replace(/[^\w-]/g, "_")}.frag`);
    writeFileSync(f, fs.replace("in vec2 v_uv;", "vec2 v_uv = vec2(0.5);"));
    const r = spawnSync(GL!, ["--w", "32", "--h", "18", "--frag", f, "--comprova", "--mode", mode], { encoding: "utf8", env: { ...process.env, GALLIUM_DRIVER: "llvmpipe", LIBGL_ALWAYS_SOFTWARE: "1" } });
    expect(r.status, `${id}: ${r.stderr}`).toBe(0);
  };
  it("transicions v3 (ports de vf_xfade.c) i glitch", () => {
    for (const t of TRANSICIONS_V3_GLSL) comprova(t.id, fsTransicioAltaveu(t.glsl), "transicio");
    comprova("glitch", fsTransicioGlTransitions(transicioGlitch.glsl), "transicio");
  });
  it("totes les entrades de la biblioteca amb l'embolcall de l'editor", () => {
    for (const e of llistaBiblioteca()) {
      if (e.tipus === "transicio") {
        const t = transicioGlsl(`bib:${e.id}`);
        comprova(`p-${e.id}`, t.convencio === "gl-transitions" ? fsTransicioGlTransitions(t.glsl) : fsTransicioAltaveu(t.glsl), "transicio");
      }
      else comprova(`p-${e.id}`, fsEfecte(preparaCos(e)), "efecte");
    }
  }, 60_000);
});
