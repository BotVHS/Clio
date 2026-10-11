import { describe, expect, it } from "vitest";
import fixture from "../__fixtures__/altaveu/projecte-replica.json";
import type { Clip, ClipText, EdicioV2 } from "@/lib/altaveu/edicio";
import { estatGrafic } from "@/lib/altaveu/escena";
import { liniesALaLiniaDeTemps } from "@/lib/altaveu/temps";
import {
  capitolsDe,
  caractersVisibles,
  cuesSubtitols,
  escapaAss,
  ffmetadata,
  generarAssV2,
  hexAAss,
  limitFotograma,
  srtAVtt,
  srtV2,
  tempsAss,
  textCapitols,
  vttV2,
} from "@/lib/altaveu/render/ass";

const E = fixture as unknown as EdicioV2;
const clona = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Temps ASS «H:MM:SS.cc» → segons */
const seg = (t: string) => {
  const [h, m, s] = t.split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
};

interface Ev {
  layer: number;
  inici: number;
  fi: number;
  style: string;
  text: string;
}
function events(ass: string): Ev[] {
  return ass
    .split("\n")
    .filter((l) => l.startsWith("Dialogue: "))
    .map((l) => {
      const p = l.slice(10).split(",");
      return { layer: Number(p[0]), inici: seg(p[1]), fi: seg(p[2]), style: p[3], text: p.slice(9).join(",") };
    });
}
/** Event actiu (com libass: inici ≤ t < fi, en ms truncats) d'un estil a t */
const actiu = (evs: Ev[], style: string, t: number) => evs.filter((e) => e.style === style && e.inici <= Math.floor(t * 1000) / 1000 && Math.floor(t * 1000) / 1000 < e.fi);

describe("ASS v2: utilitats", () => {
  it("colors, temps i escapament (com a la V1)", () => {
    expect(hexAAss("#FFE500")).toBe("&H0000E5FF");
    expect(hexAAss("#000000", 0.5)).toBe("&H80000000");
    expect(tempsAss(3723.456)).toBe("1:02:03.46");
    expect(escapaAss("a{b}c\\d\ne")).toBe("a\\{b\\}c＼d\\Ne");
  });
  it("límits a mig fotograma", () => {
    expect(limitFotograma(0, 30)).toBe(0);
    expect(limitFotograma(0.3, 30)).toBeCloseTo(8.5 / 30);
    expect(limitFotograma(0.31, 30)).toBeCloseTo(9.5 / 30);
    expect(caractersVisibles(0.5, 7)).toBe(3);
    expect(caractersVisibles(1, 7)).toBe(7);
  });
});

describe("ASS v2: fixture", () => {
  const ass = generarAssV2(E, "9:16", { titol: "Rèplica" });
  const evs = events(ass);

  it("capçalera amb la resolució del format", () => {
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("Title: Rèplica");
    expect(generarAssV2(E, "16:9")).toContain("PlayResX: 1920");
  });

  it("cada fotograma del text animat mostra exactament l'estat de l'escena (estatGrafic)", () => {
    const tx = E.pistes.flatMap((p) => p.clips as Clip[]).filter((c): c is ClipText => c.tipus === "text");
    tx.forEach((c, i) => {
      const style = `Text${i}`;
      for (let k = Math.ceil(c.inici * 30); k < Math.ceil((c.inici + c.durada) * 30 - 1e-6); k++) {
        const t = k / 30;
        const st = estatGrafic(c, t, "9:16");
        const a = actiu(evs, style, t);
        if (st.opacitat <= 0.001) {
          expect(a).toHaveLength(0);
          continue;
        }
        expect(a, `${c.id} @${t}`).toHaveLength(1);
        const pf = c.transformPerFormat?.["9:16"] ?? {};
        const pos = /\\pos\(([\d.-]+),([\d.-]+)\)/.exec(a[0].text)!;
        expect(Number(pos[1])).toBeCloseTo(((pf.x ?? c.transform.x) + st.dx) * 1080, 0);
        expect(Number(pos[2])).toBeCloseTo(((pf.y ?? c.transform.y) + st.dy) * 1920, 0);
        const fsc = /\\fscx([\d.]+)/.exec(a[0].text);
        expect(fsc ? Number(fsc[1]) / 100 : 1).toBeCloseTo(st.escala, 2);
        const frz = /\\frz([\d.-]+)/.exec(a[0].text);
        expect(frz ? -Number(frz[1]) : 0).toBeCloseTo(st.rotacio, 0);
        const alfa = /\\1a&H([0-9A-F]{2})&/.exec(a[0].text);
        expect(alfa ? 1 - parseInt(alfa[1], 16) / 255 : 1).toBeCloseTo(st.opacitat, 2);
      }
    });
  });

  it("rètols: dues capes (caixa i barra de color) durant el clip", () => {
    const r = evs.filter((e) => e.style === "RetolBarra");
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].inici).toBeCloseTo(limitFotograma(0.3, 30), 2);
    expect(r[r.length - 1].fi).toBeCloseTo(limitFotograma(4.3, 30), 2);
    expect(r[0].text).toContain("Maria Puig");
    expect(evs.some((e) => e.style === "RetolTargeta" && e.text.includes("Joan Serra"))).toBe(true);
    expect(evs.filter((e) => e.style === "Dibuix" && e.text.includes("\\p1")).length).toBeGreaterThanOrEqual(3);
  });

  it("subtítols projectats a la línia de temps (karaoke) i a dalt de tot", () => {
    const linies = liniesALaLiniaDeTemps(E).filter((l) => l.text.trim());
    const subs = evs.filter((e) => e.style === "Sub");
    expect(subs.length).toBeGreaterThan(linies.length);
    expect(subs.every((s) => s.layer === 900)).toBe(true);
    // l1 (clip cA, entrada 1832): la línia comença a 1831,5 → es retalla a l'inici del clip (0 s)
    expect(subs[0].inici).toBe(0);
    expect(subs[0].text).toMatch(/\{\\1c&H15CCFA&\}AIXÒ\{\\r/);
    // La línia fora del tall no hi és
    expect(subs.some((s) => s.text.includes("FORA DEL TALL"))).toBe(false);
  });

  it("barra de progrés: un \\clip lineal de 0 a W en tota la durada", () => {
    const b = evs.find((e) => e.layer === 950)!;
    expect(b.fi).toBeCloseTo(20.5);
    expect(b.text).toContain("\\t(0,20500,\\clip(0,0,1080,1920))");
  });

  it("text ocult i opacitat 0: sense events", () => {
    const e = clona(E);
    for (const p of e.pistes) if (p.tipus === "grafics") p.oculta = true;
    e.barraProgres.activat = false;
    e.subtitols.activat = false;
    expect(events(generarAssV2(e, "9:16"))).toEqual([]);
  });

  it("revela (escriu): caràcters visibles creixents i la resta transparent", () => {
    const e = clona(E);
    const tx = e.pistes.flatMap((p) => p.clips as Clip[]).find((c) => c.id === "tx1") as ClipText;
    tx.animEntrada = { id: "escriu", durada: 1 };
    const t = events(generarAssV2(e, "9:16")).filter((x) => x.style === "Text0");
    expect(t[0].text).toMatch(/\{\\alpha&HFF&\}/);
    expect(t[t.length - 1].text).not.toContain("\\alpha&HFF&");
  });
});

describe("SRT, VTT i capítols", () => {
  it("SRT a la línia de temps, sense solapaments", () => {
    const cues = cuesSubtitols(E);
    for (let i = 1; i < cues.length; i++) expect(cues[i].inici).toBeGreaterThanOrEqual(cues[i - 1].fi);
    const srt = srtV2(E);
    expect(srt.startsWith("1\n00:00:00,000 --> ")).toBe(true);
    expect(srt).toContain("Això no és\ncert, senyor alcalde");
    expect(vttV2(E).startsWith("WEBVTT")).toBe(true);
    expect(srtAVtt(srt)).toBe(vttV2(E));
  });

  it("capítols: FFMETADATA i text per a YouTube", () => {
    const caps = capitolsDe(E);
    expect(caps).toEqual([{ t: 0, nom: "Intervenció" }, { t: 8, nom: "Rèplica" }]);
    const meta = ffmetadata(caps, 20.5, "Títol = prova");
    expect(meta).toContain(";FFMETADATA1\ntitle=Títol \\= prova");
    expect(meta).toContain("START=8000\nEND=20500\ntitle=Rèplica");
    expect(textCapitols(caps)).toBe("0:00 Intervenció\n0:08 Rèplica");
  });
});
