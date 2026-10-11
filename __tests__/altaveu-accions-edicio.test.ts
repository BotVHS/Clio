import { describe, expect, it } from "vitest";
import fixture from "@/__fixtures__/altaveu/projecte-replica.json";
import {
  afegeixEfecte,
  afegeixPista,
  alternaAnimacio,
  alternaKeyframe,
  alternaKeyframesAlCapcal,
  aplicaDisposicio,
  canviaEfecte,
  canviaPropietat,
  clipDeRecurs,
  congelaFotograma,
  divideixAlCapcal,
  divideixClip,
  duplicaClips,
  duradaTransicio,
  eliminaClips,
  imanta,
  imantaBloc,
  indexInsercio,
  insereixClip,
  mouClip,
  mouDePista,
  mouKeyframe,
  posaAjustDucking,
  posaKeyframe,
  posaTransicio,
  puntsImantacio,
  retallaClip,
  rollEdicio,
  slipClip,
  textCapitols,
  treuEfecte,
  treuKeyframe,
  treuTransicio,
  valorPropietat,
  carrils,
  type LimitsDe,
} from "@/lib/altaveu/accions-edicio";
import { edicioV2Schema, normalitzaEdicio, nouClipText, nouClipVideo, pistaPrincipal, trobaClip, type ClipVideo, type EdicioV2, type PistaVideo } from "@/lib/altaveu/edicio";
import { duradaClip, duradaProjecte, fiClip, liniesALaLiniaDeTemps } from "@/lib/altaveu/temps";

const base = (): EdicioV2 => normalitzaEdicio(fixture as unknown as EdicioV2);
const clip = (e: EdicioV2, id: string) => trobaClip(e, id)!.clip;
const vid = (e: EdicioV2, id: string) => clip(e, id) as ClipVideo;

/** Interval disponible dels recursos de la fixture */
const limits: LimitsDe = (id) => ({ rA: { inici: 1820, fi: 1880 }, rB: { inici: 1000, fi: 1020 }, rC: { inici: 0, fi: 60 }, rE: { inici: 0, fi: 120 }, rF: { inici: 0, fi: 5 } })[id] ?? null;

/** Invariants de la pista principal magnètica: seqüencial, sense forats, començant a 0 */
function invariantsPrincipal(e: EdicioV2) {
  const p = pistaPrincipal(e)!;
  let cursor = 0;
  for (const c of p.clips) {
    expect(c.inici).toBeCloseTo(cursor, 3);
    const tr = e.transicions.find((t) => t.clipA === c.id);
    cursor += duradaClip(c) - (tr?.durada ?? 0);
  }
  for (const pista of e.pistes) {
    if (pista === p) continue;
    const cl = pista.clips.slice().sort((a, b) => a.inici - b.inici);
    for (let i = 1; i < cl.length; i++) expect(cl[i].inici).toBeGreaterThanOrEqual(fiClip(cl[i - 1]) - 1e-6);
  }
  expect(edicioV2Schema.safeParse(e).success).toBe(true);
}

describe("accions d'edició: fixture", () => {
  it("la fixture compleix les invariants", () => invariantsPrincipal(base()));
  it("les accions no muten l'entrada i retornen la mateixa referència si no canvien res", () => {
    const e = base();
    const json = JSON.stringify(e);
    divideixClip(e, "cA", 3);
    retallaClip(e, "cB", "fi", 13);
    expect(JSON.stringify(e)).toBe(json);
    expect(slipClip(e, "cK", 1)).toBe(e);
    expect(divideixClip(e, "cA", 0).e).toBe(e);
  });
});

describe("divideix", () => {
  it("parteix un clip de vídeo de la principal en dos consecutius amb el temps de recurs correcte", () => {
    const e0 = base();
    const a0 = vid(e0, "cA");
    const { e, nous } = divideixClip(e0, "cA", 3);
    expect(nous).toHaveLength(1);
    const a = vid(e, "cA");
    const b = vid(e, nous[0]);
    expect(a.sortida).toBeCloseTo(a0.entrada + 3 * a0.velocitat, 3);
    expect(b.entrada).toBeCloseTo(a.sortida, 3);
    expect(b.sortida).toBe(a0.sortida);
    expect(b.inici).toBeCloseTo(fiClip(a), 3);
    expect(duradaProjecte(e)).toBeCloseTo(duradaProjecte(e0), 3);
    // La transició de sortida passa a la segona part
    expect(e.transicions.find((t) => t.clipB === "cB")?.clipA).toBe(nous[0]);
    invariantsPrincipal(e);
  });

  it("els subtítols lligats segueixen la part on cauen i els que creuen el tall es dupliquen", () => {
    const e0 = base();
    const a0 = vid(e0, "cA");
    const linies0 = e0.subtitols.linies.filter((l) => l.clipId === "cA");
    expect(linies0.length).toBeGreaterThan(0);
    const l = linies0[0];
    const tLinia = a0.inici + ((l.inici + l.fi) / 2 - a0.entrada) / a0.velocitat;
    const { e, nous } = divideixClip(e0, "cA", tLinia);
    const deA = e.subtitols.linies.filter((x) => x.clipId === "cA");
    const deB = e.subtitols.linies.filter((x) => x.clipId === nous[0]);
    expect(deA.length + deB.length).toBe(linies0.length + 1);
    // Projectades, ocupen el mateix temps que abans
    const abans = liniesALaLiniaDeTemps(e0).filter((x) => x.text === l.text);
    const despres = liniesALaLiniaDeTemps(e).filter((x) => x.text === l.text);
    expect(despres.length).toBe(2);
    expect(despres[0].inici).toBeCloseTo(abans[0].inici, 3);
    expect(despres[1].fi).toBeCloseTo(abans[0].fi, 3);
  });

  it("parteix els fotogrames clau amb un fotograma de frontera a cada part", () => {
    let e = base();
    e = posaKeyframe(e, "cC", "escala", 0, 0.4);
    e = posaKeyframe(e, "cC", "escala", 4, 0.8);
    const c0 = clip(e, "cC");
    const { e: e2, nous } = divideixClip(e, "cC", c0.inici + 2);
    const a = clip(e2, "cC");
    const b = clip(e2, nous[0]);
    expect(valorPropietat(a, "escala", 2)).toBeCloseTo(0.6, 5);
    expect(valorPropietat(b, "escala", 0)).toBeCloseTo(0.6, 5);
    expect(valorPropietat(b, "escala", 2)).toBeCloseTo(0.8, 5);
  });

  it("divideix al capçal tots els clips actius (i no toca els bloquejats)", () => {
    let e = base();
    const t = 5;
    const actius = e.pistes.flatMap((p) => p.clips.filter((c) => t > c.inici && t < fiClip(c)));
    e = { ...e, pistes: e.pistes.map((p) => (p.id === "pA2" ? { ...p, bloquejada: true } : p)) } as EdicioV2;
    const { nous } = divideixAlCapcal(e, t);
    const bloquejats = actius.filter((c) => trobaClip(e, c.id)!.pista.bloquejada).length;
    expect(nous.length).toBe(actius.length - bloquejats);
  });
});

describe("retallar: ripple, roll i slip", () => {
  it("retallar la sortida a la principal desplaça els posteriors (ripple)", () => {
    const e0 = base();
    const b0 = clip(e0, "cD").inici;
    const fiA = fiClip(clip(e0, "cB"));
    const e = retallaClip(e0, "cB", "fi", fiA - 1, { limits });
    expect(clip(e, "cD").inici).toBeCloseTo(b0 - 1, 3);
    invariantsPrincipal(e);
  });

  it("retallar l'entrada a la principal manté l'inici i mou el contingut", () => {
    const e0 = base();
    const a0 = vid(e0, "cB");
    const e = retallaClip(e0, "cB", "inici", a0.inici + 1, { limits });
    const a = vid(e, "cB");
    expect(a.inici).toBeCloseTo(a0.inici, 3);
    expect(a.entrada).toBeCloseTo(a0.entrada + a0.velocitat, 3);
    invariantsPrincipal(e);
  });

  it("no es pot allargar més enllà del material disponible", () => {
    const e0 = base();
    const b = vid(e0, "cB");
    const e = retallaClip(e0, "cB", "fi", fiClip(b) + 1000, { limits });
    expect(vid(e, "cB").sortida).toBeLessThanOrEqual(1020);
  });

  it("a una pista lliure, sense ripple, la vora queda limitada pel veí", () => {
    let e = base();
    e = insereixClip(e, nouClipText("Hola", 20, 2, "9:16", { id: "xA" }), { pistaId: "pT2", t: 20 });
    e = insereixClip(e, nouClipText("Adéu", 23, 2, "9:16", { id: "xB" }), { pistaId: "pT2", t: 23 });
    const r = retallaClip(e, "xA", "fi", 30);
    expect(fiClip(clip(r, "xA"))).toBeCloseTo(23, 3);
    const rr = retallaClip(e, "xA", "fi", 24, { ripple: true });
    expect(clip(rr, "xB").inici).toBeCloseTo(25, 3);
  });

  it("roll: mou el tall entre dos clips sense canviar la durada total", () => {
    const e0 = base();
    const total = duradaProjecte(e0);
    const a0 = vid(e0, "cA");
    const b0 = vid(e0, "cB");
    const e = rollEdicio(e0, "cA", -1, { limits });
    expect(vid(e, "cA").sortida).toBeCloseTo(a0.sortida - a0.velocitat, 3);
    expect(vid(e, "cB").entrada).toBeCloseTo(b0.entrada - b0.velocitat, 3);
    expect(duradaProjecte(e)).toBeCloseTo(total, 3);
    invariantsPrincipal(e);
  });

  it("roll: limitat pel material del clip següent", () => {
    const e0 = base();
    const b0 = vid(e0, "cB");
    const e = rollEdicio(e0, "cA", -100, { limits });
    expect(vid(e, "cB").entrada).toBeGreaterThanOrEqual(1000 - 1e-9);
    expect(vid(e, "cB").entrada).toBeLessThan(b0.entrada);
  });

  it("slip: mou entrada i sortida junts, dins el material, sense moure el clip", () => {
    const e0 = base();
    const b0 = vid(e0, "cB");
    const e = slipClip(e0, "cB", -1.5, { limits });
    const b = vid(e, "cB");
    expect(b.entrada).toBeCloseTo(b0.entrada - 1.5, 3);
    expect(b.sortida - b.entrada).toBeCloseTo(b0.sortida - b0.entrada, 3);
    expect(b.inici).toBe(b0.inici);
    const lim = slipClip(e0, "cB", -1000, { limits });
    expect(vid(lim, "cB").entrada).toBeCloseTo(1000, 3);
  });
});

describe("inserir, moure, eliminar", () => {
  it("inserir a la principal va al punt de tall més proper i desplaça la resta", () => {
    const e0 = base();
    const p = pistaPrincipal(e0) as PistaVideo;
    const idx = indexInsercio(p, 8.4);
    expect(p.clips[idx].id).toBe("cB");
    const nou = nouClipVideo("rC", 10, 12, { id: "nou" });
    const e = insereixClip(e0, nou, { pistaId: p.id, t: 8.4 });
    const ids = pistaPrincipal(e)!.clips.map((c) => c.id);
    expect(ids.indexOf("nou")).toBe(ids.indexOf("cB") - 1);
    expect(duradaProjecte(e)).toBeGreaterThan(duradaProjecte(e0));
    invariantsPrincipal(e);
  });

  it("inserir sobre un clip d'una pista lliure el porta a una altra pista (o una de nova)", () => {
    const e0 = base();
    const c = clip(e0, "cC");
    const nou = nouClipVideo("rC", 0, 2, { id: "pip", ajust: "contenir" });
    const e = insereixClip(e0, nou, { pistaId: "pV2", t: c.inici + 0.5 });
    const f = trobaClip(e, "pip")!;
    expect(f.pista.id).not.toBe("pV2");
    expect(f.pista.tipus).toBe("video");
    expect(e.pistes.filter((p) => p.tipus === "video").length).toBe(3);
    invariantsPrincipal(e);
  });

  it("no s'insereix un clip en una pista incompatible", () => {
    const e0 = base();
    expect(insereixClip(e0, nouClipText("x", 0, 1, "9:16"), { pistaId: "pV1", t: 0 })).toBe(e0);
  });

  it("moure entre pistes: de superposició a la principal i tornar", () => {
    const e0 = base();
    const e1 = mouClip(e0, "cC", { pistaId: "pV1", t: 0 });
    expect(trobaClip(e1, "cC")!.pista.id).toBe("pV1");
    expect(pistaPrincipal(e1)!.clips[0].id).toBe("cC");
    invariantsPrincipal(e1);
    const e2 = mouClip(e1, "cC", { pistaId: "pV2", t: 5 });
    expect(trobaClip(e2, "cC")!.pista.id).toBe("pV2");
    expect(clip(e2, "cC").inici).toBeCloseTo(5, 3);
    invariantsPrincipal(e2);
  });

  it("reordenar a la principal", () => {
    const e0 = base();
    const e = mouClip(e0, "cD", { pistaId: "pV1", t: 0 });
    expect(pistaPrincipal(e)!.clips[0].id).toBe("cD");
    // La transició A→B deixa de ser vàlida si ja no són consecutius
    invariantsPrincipal(e);
  });

  it("Alt+↑ crea una pista nova a dalt si no n'hi ha cap de compatible", () => {
    const e0 = base();
    const e = mouDePista(e0, "cC", 1);
    expect(trobaClip(e, "cC")!.pista.id).not.toBe("pV2");
    expect(e.pistes.filter((p) => p.tipus === "video").length).toBe(3);
  });

  it("eliminar a la principal tanca el forat; a les lliures, amb ripple, desplaça", () => {
    const e0 = base();
    const e = eliminaClips(e0, ["cB"]);
    expect(trobaClip(e, "cB")).toBeNull();
    expect(e.transicions.some((t) => t.clipA === "cB" || t.clipB === "cB")).toBe(false);
    invariantsPrincipal(e);
    const rt2 = clip(e0, "rt2").inici;
    const e2 = eliminaClips(e0, ["rt1"], { ripple: true });
    expect(clip(e2, "rt2").inici).toBeCloseTo(rt2 - duradaClip(clip(e0, "rt1")), 3);
  });

  it("duplicar a la principal posa la còpia just darrere", () => {
    const e0 = base();
    const { e, nous } = duplicaClips(e0, ["cD"]);
    const ids = pistaPrincipal(e)!.clips.map((c) => c.id);
    expect(ids[ids.indexOf("cD") + 1]).toBe(nous[0]);
    invariantsPrincipal(e);
  });

  it("clips enllaçats es mouen i s'eliminen junts", () => {
    let e = base();
    e = { ...e, pistes: e.pistes.map((p) => ({ ...p, clips: (p.clips as Array<{ id: string }>).map((c) => (c.id === "cC" || c.id === "cG" ? { ...c, grupId: "g1" } : c)) })) } as EdicioV2;
    const g0 = clip(e, "cG").inici;
    const c0 = clip(e, "cC").inici;
    const e1 = mouClip(e, "cC", { pistaId: "pV2", t: c0 + 1 });
    expect(clip(e1, "cG").inici).toBeCloseTo(g0 + 1, 3);
    const e2 = eliminaClips(e, ["cC"]);
    expect(trobaClip(e2, "cG")).toBeNull();
  });

  it("clip d'un recurs d'imatge a la principal: 4 s amb Ken Burns", () => {
    const c = clipDeRecurs({ id: "rD", tipus: "IMATGE", durada: null, origenInici: null, origenFi: null, fitxerOffset: 0 }, { principal: true });
    expect(c.tipus).toBe("imatge");
    expect(duradaClip(c)).toBe(4);
    const e = insereixClip(base(), c, { pistaId: "pV1", t: 0 });
    expect(trobaClip(e, c.id)!.clip.keyframes?.escala?.length).toBe(2);
  });

  it("congelar el fotograma del capçal insereix un clip «fotograma» a la principal", () => {
    const e0 = base();
    const { e, nou } = congelaFotograma(e0, "cA", 2, 1.5);
    const f = clip(e, nou!);
    expect(f.tipus).toBe("fotograma");
    expect(f.inici).toBeCloseTo(2, 3);
    expect(duradaProjecte(e)).toBeCloseTo(duradaProjecte(e0) + 1.5, 3);
    invariantsPrincipal(e);
  });
});

describe("transicions", () => {
  it("posar, canviar la durada (limitada) i treure", () => {
    const e0 = base();
    const { e, id } = posaTransicio(e0, "cB", "fos");
    expect(id).toBeTruthy();
    expect(e.transicions.find((t) => t.id === id)?.clipB).toBe("cD");
    // La principal s'escurça la durada de la transició
    const fiPrincipal = (x: EdicioV2) => fiClip(pistaPrincipal(x)!.clips.at(-1)!);
    expect(fiPrincipal(e)).toBeCloseTo(fiPrincipal(e0) - e.transicions.find((t) => t.id === id)!.durada, 3);
    invariantsPrincipal(e);
    const llarga = duradaTransicio(e, id!, 100);
    const t = llarga.transicions.find((x) => x.id === id)!;
    expect(t.durada).toBeLessThanOrEqual(Math.min(duradaClip(clip(e, "cB")), duradaClip(clip(e, "cD"))) / 2 + 1e-9);
    expect(treuTransicio(e, id!).transicions.some((x) => x.id === id)).toBe(false);
  });

  it("substitueix la transició existent del mateix tall", () => {
    const e0 = base();
    const { e } = posaTransicio(e0, "cA", "cercle");
    expect(e.transicions.filter((t) => t.clipA === "cA")).toHaveLength(1);
    expect(e.transicions.find((t) => t.clipA === "cA")?.tipus).toBe("cercle");
  });

  it("no es pot posar transició a l'últim clip", () => {
    const e0 = base();
    const ultim = pistaPrincipal(e0)!.clips.at(-1)!.id;
    expect(posaTransicio(e0, ultim, "fos").id).toBeNull();
  });
});

describe("fotogrames clau al capçal", () => {
  it("◆ crea un fotograma amb el valor actual; amb l'animació activa, canviar crea/actualitza (auto-key)", () => {
    let e = base();
    e = alternaAnimacio(e, "cC", "opacitat", 0);
    expect(clip(e, "cC").keyframes?.opacitat).toHaveLength(1);
    e = canviaPropietat(e, "cC", "opacitat", 0.2, 2);
    expect(clip(e, "cC").keyframes?.opacitat).toHaveLength(2);
    expect(valorPropietat(clip(e, "cC"), "opacitat", 1)).toBeCloseTo(0.6, 5);
    e = canviaPropietat(e, "cC", "opacitat", 0.4, 2);
    expect(clip(e, "cC").keyframes?.opacitat).toHaveLength(2);
    expect(valorPropietat(clip(e, "cC"), "opacitat", 2)).toBeCloseTo(0.4, 5);
  });

  it("sense animació, canviar la propietat canvia el valor base", () => {
    const e = canviaPropietat(base(), "cC", "rotacio", 15, 1);
    expect(clip(e, "cC").keyframes?.rotacio).toBeUndefined();
    expect(valorPropietat(clip(e, "cC"), "rotacio", 0)).toBe(15);
  });

  it("treure l'últim fotograma conserva el valor com a base", () => {
    let e = posaKeyframe(base(), "cC", "rotacio", 1, 30);
    e = treuKeyframe(e, "cC", "rotacio", 1);
    expect(clip(e, "cC").keyframes?.rotacio).toBeUndefined();
    expect(valorPropietat(clip(e, "cC"), "rotacio", 0)).toBe(30);
  });

  it("alterna i mou fotogrames clau", () => {
    let e = posaKeyframe(base(), "cC", "x", 0, 0.2);
    e = posaKeyframe(e, "cC", "x", 2, 0.8);
    e = alternaKeyframe(e, "cC", "x", 2);
    expect(clip(e, "cC").keyframes?.x).toHaveLength(1);
    e = posaKeyframe(e, "cC", "x", 2, 0.8);
    e = mouKeyframe(e, "cC", "x", 2, 3);
    expect(clip(e, "cC").keyframes?.x.map((k) => k.t)).toEqual([0, 3]);
  });

  it("◆ global (mòbil): afegeix a totes les propietats i les treu al mateix capçal", () => {
    const sense = { ...base() };
    sense.pistes = sense.pistes.map((p) => ({ ...p, clips: (p.clips as Array<{ id: string }>).map((c) => (c.id === "cC" ? { ...c, keyframes: undefined } : c)) })) as EdicioV2["pistes"];
    let e = alternaKeyframesAlCapcal(normalitzaEdicio(sense), "cC", 1);
    const props = Object.keys(clip(e, "cC").keyframes ?? {});
    expect(props).toEqual(expect.arrayContaining(["x", "y", "escala", "rotacio", "opacitat"]));
    e = alternaKeyframesAlCapcal(e, "cC", 1);
    expect(Object.keys(clip(e, "cC").keyframes ?? {})).toHaveLength(0);
  });

  it("efectes: afegir, animar un paràmetre i treure'l neteja els fotogrames clau", () => {
    const { e: e1, instancia } = afegeixEfecte(base(), "cC", "desenfocament");
    expect(instancia).toBeTruthy();
    const prop = `fx:${instancia}:sigma`;
    let e = posaKeyframe(e1, "cC", prop, 0, 0);
    e = posaKeyframe(e, "cC", prop, 1, 20);
    expect(valorPropietat(clip(e, "cC"), prop, 0.5)).toBeCloseTo(10, 5);
    e = canviaEfecte(e, "cC", instancia!, { actiu: false });
    expect((clip(e, "cC") as ClipVideo).efectes.find((x) => x.id === instancia)?.actiu).toBe(false);
    e = treuEfecte(e, "cC", instancia!);
    expect(clip(e, "cC").keyframes?.[prop]).toBeUndefined();
    // Els d'àudio van a la cadena d'àudio
    const { e: ea } = afegeixEfecte(base(), "cG", "veu-clara");
    expect((clip(ea, "cG") as { audio: { efectes: unknown[] } }).audio.efectes).toHaveLength(1);
    expect(afegeixEfecte(base(), "cG", "bn").instancia).toBeNull();
  });
});

describe("altres", () => {
  it("pistes noves respecten l'ordre de capes", () => {
    const { e, pistaId } = afegeixPista(base(), "video");
    const i = e.pistes.findIndex((p) => p.id === pistaId);
    expect(e.pistes.slice(0, i).every((p) => p.tipus === "video")).toBe(true);
    expect(e.pistes[i + 1].tipus).not.toBe("video");
  });

  it("disposició dalt-baix: dues capes que omplen cada meitat", () => {
    const e0 = base();
    const e = aplicaDisposicio(e0, ["cA", "cC"], "dalt-baix", "9:16", () => ({ w: 1920, h: 1080 }));
    const a = vid(e, "cA");
    const c = vid(e, "cC");
    expect(a.transform.y).toBeCloseTo(0.25);
    expect(c.transform.y).toBeCloseTo(0.75);
    expect(c.inici).toBeCloseTo(a.inici, 3);
    invariantsPrincipal(e);
  });

  it("imantació", () => {
    const e = base();
    const punts = puntsImantacio(e, { capcal: 6.66 });
    expect(punts).toContain(0);
    expect(imanta(6.7, punts, 0.1).t).toBeCloseTo(6.66);
    expect(imanta(30, punts, 0.1).punt).toBeNull();
    expect(imantaBloc(7.95, 9.95, [8], 0.1).delta).toBeCloseTo(0.05);
  });

  it("ajustos de ducking i capítols", () => {
    const e = posaAjustDucking(base(), 4, -6);
    expect(e.ducking.ajustos?.find((a) => a.t === 4)?.db).toBe(-6);
    expect(textCapitols(base())).toBe("0:00 Intervenció\n0:08 Rèplica");
  });

  it("carrils per intervals", () => {
    const r = carrils([{ inici: 0, fi: 2 }, { inici: 1, fi: 3 }, { inici: 2, fi: 4 }]);
    expect(r.map((x) => x.carril)).toEqual([0, 1, 0]);
  });
});
