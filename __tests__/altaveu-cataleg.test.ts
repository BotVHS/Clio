import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FORMAT_LIST } from "@/lib/altaveu/base";
import {
  ADHESIUS,
  ANIMACIONS,
  ANIMACIO_IDS,
  DISPOSICIONS,
  DISPOSICIO_IDS,
  EFECTES,
  EFECTE_IDS,
  LUTS,
  LUT_IDS,
  PLANTILLES_SISTEMA,
  PLANTILLA_SISTEMA_IDS,
  PRESETS_EXPORT,
  PRESET_EXPORT_IDS,
  SONS,
  TRANSICIONS,
  TRANSICIO_IDS,
  avisosPreset,
  codiEmoji,
  paramsAmbDefectes,
  transformPerCaixa,
} from "@/lib/altaveu/cataleg";

describe("catàleg: dades", () => {
  it("els mapes tenen exactament els ids declarats", () => {
    expect(Object.keys(EFECTES).sort()).toEqual([...EFECTE_IDS].sort());
    expect(Object.keys(TRANSICIONS).sort()).toEqual([...TRANSICIO_IDS].sort());
    expect(Object.keys(ANIMACIONS).sort()).toEqual([...ANIMACIO_IDS].sort());
    expect(Object.keys(LUTS).sort()).toEqual([...LUT_IDS].sort());
    expect(Object.keys(PRESETS_EXPORT).sort()).toEqual([...PRESET_EXPORT_IDS].sort());
    expect(Object.keys(DISPOSICIONS).sort()).toEqual([...DISPOSICIO_IDS].sort());
    expect(Object.keys(PLANTILLES_SISTEMA).sort()).toEqual([...PLANTILLA_SISTEMA_IDS].sort());
    for (const [k, v] of Object.entries({ ...EFECTES, ...TRANSICIONS, ...ANIMACIONS, ...LUTS, ...PRESETS_EXPORT, ...DISPOSICIONS })) expect(v.id).toBe(k);
  });

  it.each(EFECTE_IDS)("efecte %s: cada paràmetre té rang i valor per defecte vàlids", (id) => {
    const def = EFECTES[id];
    expect(def.aplicaA.length).toBeGreaterThan(0);
    expect([1, 2, 3, 5]).toContain(def.cost);
    const ids = new Set<string>();
    for (const p of def.params) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.defecte).not.toBeUndefined();
      if (p.tipus === "numero") {
        expect(typeof p.defecte).toBe("number");
        expect(typeof p.min).toBe("number");
        expect(typeof p.max).toBe("number");
        expect(p.min!).toBeLessThan(p.max!);
        expect(p.defecte as number).toBeGreaterThanOrEqual(p.min!);
        expect(p.defecte as number).toBeLessThanOrEqual(p.max!);
      } else {
        expect(p.animable).toBeFalsy();
      }
      if (p.tipus === "opcio" || p.tipus === "lut") expect(p.opcions?.some((o) => o.id === p.defecte)).toBe(true);
      if (p.tipus === "color") expect(p.defecte).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    // Els efectes d'àudio no s'apliquen a res visual i a l'inrevés
    expect(def.categoria === "audio").toBe(def.aplicaA.includes("audio"));
    expect(paramsAmbDefectes(id, {})).toEqual(Object.fromEntries(def.params.map((p) => [p.id, p.defecte])));
  });

  it("cssReserva retorna un filtre CSS", () => {
    for (const def of Object.values(EFECTES)) if (def.cssReserva) expect(def.cssReserva(paramsAmbDefectes(def.id, {}))).toMatch(/^[a-z-]+\(/);
  });

  it.each(TRANSICIO_IDS)("transició %s: durades coherents", (id) => {
    const t = TRANSICIONS[id];
    expect(t.duradaMin).toBeGreaterThan(0);
    expect(t.duradaDefecte).toBeGreaterThanOrEqual(t.duradaMin);
    expect(t.duradaDefecte).toBeLessThanOrEqual(t.duradaMax);
    expect(t.xfade === "custom").toBe(!!t.expr);
  });

  it.each(ANIMACIO_IDS)("animació %s: pistes amb p dins [0,1], ordenades i acabades en l'estat neutre", (id) => {
    const a = ANIMACIONS[id];
    const neutre: Record<string, number> = { opacitat: 1, escala: 1, dx: 0, dy: 0, rotacio: 0, revela: 1, difuminat: 0 };
    const pistes = Object.entries(a.pistes);
    expect(pistes.length).toBeGreaterThan(0);
    for (const [prop, kfs] of pistes) {
      expect(kfs!.length).toBeGreaterThan(1);
      expect(kfs!.every((k, i) => k.p >= 0 && k.p <= 1 && (i === 0 || k.p > kfs![i - 1].p))).toBe(true);
      expect(kfs![kfs!.length - 1].v).toBe(neutre[prop]);
    }
  });

  it("presets d'exportació", () => {
    for (const p of Object.values(PRESETS_EXPORT)) {
      expect(p.formatsAdmesos).toContain(p.format);
      expect(p.formatsAdmesos.every((f) => FORMAT_LIST.includes(f))).toBe(true);
      expect(p.crf).toBeGreaterThanOrEqual(15);
      expect(p.crf).toBeLessThanOrEqual(30);
    }
    expect(avisosPreset("whatsapp-estat", "16:9", 90)).toHaveLength(3);
    expect(avisosPreset("web", "16:9", 9000)).toEqual([]);
  });

  it.each(DISPOSICIO_IDS)("disposició %s: una caixa per ranura, dins del quadre", (id) => {
    const d = DISPOSICIONS[id];
    for (const f of d.formats) {
      for (const opcio of d.opcions?.map((o) => o.id) ?? [undefined]) {
        const caixes = d.caixes(f, opcio);
        expect(caixes).toHaveLength(d.ranures.length);
        for (const c of caixes) {
          expect(c.cx - c.w / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(c.cx + c.w / 2).toBeLessThanOrEqual(1 + 1e-9);
          expect(c.cy - c.h / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(c.cy + c.h / 2).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
  });

  it("transformPerCaixa: la font retallada omple la caixa", () => {
    // Pla 16:9 a la meitat de dalt d'un 9:16 (1080×960): es retallen els costats
    const t = transformPerCaixa({ cx: 0.5, cy: 0.25, w: 1, h: 0.5 }, 1920, 1080, "9:16");
    expect(t.x).toBe(0.5);
    expect(t.y).toBe(0.25);
    const ample = 1920 * (1 - t.retall.esquerra - t.retall.dreta);
    expect(ample / 1080).toBeCloseTo(1080 / 960);
    // contenir de la font retallada (1215×1080) en 1080×1920 → k = 1080/1215; escala = 1080 / (1215·k) = 1
    expect(t.escala).toBeCloseTo(1);
  });

  it("adhesius, LUTs i sons", () => {
    expect(codiEmoji("👏")).toBe("1f44f");
    expect(codiEmoji("⚠️")).toBe("26a0");
    expect(new Set(ADHESIUS.map((a) => a.id)).size).toBe(ADHESIUS.length);
    expect(ADHESIUS.every((a) => a.fitxer.startsWith("/altaveu/adhesius/"))).toBe(true);
    expect(Object.values(LUTS).every((l) => l.fitxer.endsWith(`/${l.id}.cube`))).toBe(true);
    expect(new Set(SONS.map((s) => s.clau)).size).toBe(SONS.length);
  });
});

// ─── Cobertura de les implementacions (paquets B i C) ─────────────────────────
// Contracte: B exporta EFECTES_FFMPEG / TRANSICIONS_FFMPEG; C exporta
// EFECTES_GLSL / TRANSICIONS_GLSL i EFECTES_WEBAUDIO. Es comproven tots els ids
// de fase «mvp» (els nomesRender no necessiten previsualització). Mentre els
// fitxers no existeixin, aquests tests queden saltats i hi ha els `todo`.

const arrel = resolve(__dirname, "..");
const existeix = (rel: string) => ["ts", "tsx"].some((ext) => existsSync(resolve(arrel, `${rel}.${ext}`)));
const MVP_VISUALS = EFECTE_IDS.filter((id) => EFECTES[id].fase === "mvp" && EFECTES[id].categoria !== "audio");
const MVP_AUDIO = EFECTE_IDS.filter((id) => EFECTES[id].fase === "mvp" && EFECTES[id].categoria === "audio");
const MVP_TRANSICIONS = TRANSICIO_IDS.filter((id) => TRANSICIONS[id].fase === "mvp");

describe("catàleg: cobertura de les implementacions", () => {
  it.todo("cada efecte té implementació ffmpeg (lib/altaveu/render/efectes-ffmpeg.ts: EFECTES_FFMPEG) — paquet B");
  it.todo("cada transició té implementació ffmpeg (lib/altaveu/render/transicions-ffmpeg.ts: TRANSICIONS_FFMPEG) — paquet B");
  it.todo("cada efecte visual té shader (components/altaveu/motor/shaders/efectes.ts: EFECTES_GLSL) — paquet C");
  it.todo("cada transició té shader (components/altaveu/motor/shaders/transicions.ts: TRANSICIONS_GLSL) — paquet C");
  it.todo("cada efecte d'àudio previsualitzable té WebAudio (components/altaveu/motor/MotorAudio.ts: EFECTES_WEBAUDIO) — paquet C");

  it("ffmpeg: efectes (registre del render, v3)", async () => {
    const m = await import("@/lib/altaveu/render/registre");
    for (const id of MVP_VISUALS) expect(typeof m.implEfecteVideo(id)?.ffmpeg, id).toBe("function");
    for (const id of MVP_AUDIO) expect(typeof m.implEfecteAudio(id)?.ffmpeg, id).toBe("function");
    // Tot el que no és fase "3" té render
    expect(m.efectesSenseRender()).toEqual([]);
  });
  it.skipIf(!existeix("lib/altaveu/render/transicions-ffmpeg"))("ffmpeg: transicions", async () => {
    const m = (await import("@/lib/altaveu/render/transicions-ffmpeg" as string)) as { TRANSICIONS_FFMPEG: Record<string, unknown> };
    for (const id of MVP_TRANSICIONS) expect(m.TRANSICIONS_FFMPEG[id], id).toBeTruthy();
  });
  // v3: les implementacions es busquen als registres del motor (components/altaveu/motor/registre)
  it("GLSL: efectes (registre del motor)", async () => {
    const m = await import("@/components/altaveu/motor/registre");
    for (const id of MVP_VISUALS.filter((x) => !EFECTES[x].nomesRender)) expect(m.efecteGlsl(id)?.glsl, id).toBeTruthy();
  });
  it("GLSL: transicions (registre del motor)", async () => {
    const m = await import("@/components/altaveu/motor/registre");
    for (const id of MVP_TRANSICIONS) expect(m.teTransicioGlsl(id), id).toBe(true);
  });
  it("WebAudio: efectes d'àudio (registre del motor)", async () => {
    const m = await import("@/components/altaveu/motor/registre");
    for (const id of MVP_AUDIO.filter((x) => !EFECTES[x].nomesRender)) expect(m.nodeAudio(id), id).toBeTruthy();
  });
  it("v3: tot efecte o transició que no és fase «3» té render i previsualització", async () => {
    const r = await import("@/lib/altaveu/render/registre");
    const m = await import("@/components/altaveu/motor/registre");
    for (const id of EFECTE_IDS.filter((x) => EFECTES[x].fase !== "3")) {
      const def = EFECTES[id];
      if (def.categoria === "audio") {
        expect(r.implEfecteAudio(id), id).toBeTruthy();
        if (!def.nomesRender) expect(m.nodeAudio(id), id).toBeTruthy();
      } else {
        expect(r.implEfecteVideo(id), id).toBeTruthy();
        if (!def.nomesRender) expect(m.efecteGlsl(id), id).toBeTruthy();
      }
    }
    for (const id of TRANSICIO_IDS.filter((x) => TRANSICIONS[x].fase !== "3")) {
      expect(r.implTransicio(id), id).toBeTruthy();
      expect(m.teTransicioGlsl(id), id).toBe(true);
    }
  });
});
