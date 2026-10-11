/**
 * Generador de projectes sintètics GRANS per al banc de proves de rendiment
 * d'Altaveu (docs/altaveu/rendiment.md). Determinista (llavor fixa): les
 * mesures d'abans i després són comparables.
 *
 * Per defecte: 20 pistes (8 de vídeo, 6 d'àudio, 6 de gràfics), ~360 clips,
 * 2.000 línies de subtítols i 1 h de durada. Supera els límits de validació
 * de producte (LIMITS_EDICIO, DURADA_MAX): és una prova d'estrès de les
 * funcions pures, no una edició que es pugui desar.
 */

import { audioDeClipDefecte, edicioPerDefecte, normalitzaEdicio, nouClipText, nouClipVideo, transformDefecte, type Clip, type Edicio, type Pista } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";

export interface OpcionsFixture {
  /** durada aproximada (s) */
  durada?: number;
  pistesVideo?: number;
  pistesAudio?: number;
  pistesGrafics?: number;
  /** clips de la pista principal */
  clipsPrincipal?: number;
  /** clips per pista secundària */
  clipsPerPista?: number;
  liniesSubtitols?: number;
  recursos?: number;
}

/** PRNG determinista (mulberry32) */
function prng(llavor: number) {
  let a = llavor >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function projecteGran(op: OpcionsFixture = {}): { e: Edicio; recursos: Map<string, RecursMeta> } {
  const durada = op.durada ?? 3600;
  const nV = op.pistesVideo ?? 8;
  const nA = op.pistesAudio ?? 6;
  const nG = op.pistesGrafics ?? 6;
  const nPrincipal = op.clipsPrincipal ?? 120;
  const perPista = op.clipsPerPista ?? 14;
  const nLinies = op.liniesSubtitols ?? 2000;
  const nRecursos = op.recursos ?? 40;
  const rnd = prng(20261011);
  let seq = 0;
  const id = (p: string) => `${p}${(seq++).toString(36)}`;

  const recursos = new Map<string, RecursMeta>();
  for (let i = 0; i < nRecursos; i++) {
    const rid = `rec${i}`;
    const audio = i % 5 === 4;
    recursos.set(rid, {
      id: rid,
      tipus: audio ? "AUDIO" : "VIDEO",
      amplada: audio ? 0 : 1920,
      alcada: audio ? 0 : 1080,
      fps: audio ? null : 30,
      fitxerOffset: 0,
      origenInici: null,
      origenFi: null,
      durada: 7200,
      parla: audio ? null : [[0, 3000]],
    });
  }
  const ids = Array.from(recursos.keys());
  const videos = ids.filter((_, i) => i % 5 !== 4);
  const audios = ids.filter((_, i) => i % 5 === 4);
  const recursVideo = (i: number) => videos[i % videos.length];
  const recursAudio = (i: number) => audios[i % audios.length];

  const e = edicioPerDefecte({ tipus: "buit", format: "16:9", fps: 30 });
  const pistes: Pista[] = [];

  // Pista principal: clips encadenats que omplen la durada
  const dPrincipal = durada / nPrincipal;
  const principal: Clip[] = [];
  for (let i = 0; i < nPrincipal; i++) {
    const ent = r3(rnd() * 3000);
    principal.push(
      nouClipVideo(recursVideo(i), ent, r3(ent + dPrincipal), {
        id: id("v"),
        efectes: i % 7 === 0 ? [{ id: `fx${i}`, actiu: true, efecte: "ajustos", params: { brillantor: 0.05, contrast: 1.1, saturacio: 1, gamma: 1 } }] : [],
        keyframes: i % 11 === 0 ? { opacitat: [{ t: 0, v: 0, interp: "lineal" }, { t: 1, v: 1, interp: "lineal" }] } : undefined,
      }),
    );
  }
  pistes.push({ id: "pV1", nom: "Principal", tipus: "video", principal: true, clips: principal as never });
  const transicions: Edicio["transicions"] = [];
  for (let i = 0; i + 1 < nPrincipal; i += 6) transicions.push({ id: id("t"), clipA: principal[i].id, clipB: principal[i + 1].id, tipus: "fos", durada: 0.5 });

  // Superposicions de vídeo
  for (let p = 1; p < nV; p++) {
    const clips: Clip[] = [];
    const pas = durada / perPista;
    for (let i = 0; i < perPista; i++) {
      const ent = r3(rnd() * 3000);
      const d = r3(pas * (0.3 + rnd() * 0.5));
      clips.push(nouClipVideo(recursVideo(i + p * 3), ent, r3(ent + d), { id: id("o"), inici: r3(i * pas + rnd() * pas * 0.2), transform: { ...transformDefecte(), escala: 0.35, x: 0.75, y: 0.25 } }));
    }
    pistes.push({ id: `pV${p + 1}`, nom: `Vídeo ${p + 1}`, tipus: "video", principal: false, clips: clips as never });
  }
  // Gràfics
  for (let p = 0; p < nG; p++) {
    const clips: Clip[] = [];
    const pas = durada / perPista;
    for (let i = 0; i < perPista; i++) {
      const inici = r3(i * pas + rnd() * pas * 0.3);
      if (p % 2 === 0) clips.push(nouClipText(`Text ${p}-${i}`, inici, r3(pas * 0.4), "16:9", { id: id("x") }));
      else
        clips.push({ id: id("r"), tipus: "retol", inici, durada: r3(pas * 0.4), nom: `Regidor ${i}`, linia2: "Grup municipal", color: "#3366CC", plantilla: "barra", posicio: {} } as Clip);
    }
    pistes.push({ id: `pG${p + 1}`, nom: `Gràfics ${p + 1}`, tipus: "grafics", clips: clips as never });
  }
  // Àudio
  for (let p = 0; p < nA; p++) {
    const clips: Clip[] = [];
    const pas = durada / perPista;
    const rol = p === 0 ? "musica" : p < 3 ? "veu" : "efectes";
    for (let i = 0; i < perPista; i++) {
      const ent = r3(rnd() * 3000);
      const d = r3(pas * (0.5 + rnd() * 0.4));
      clips.push({
        id: id("a"),
        tipus: "audio",
        inici: r3(i * pas),
        recursId: recursAudio(i + p),
        entrada: ent,
        sortida: r3(ent + d),
        velocitat: 1,
        audio: { ...audioDeClipDefecte(rol), volum: rol === "musica" ? -12 : 0 },
        keyframes: i % 4 === 0 ? { volum: [{ t: 0, v: -30, interp: "lineal" }, { t: 2, v: 0, interp: "lineal" }] } : undefined,
      } as Clip);
    }
    pistes.push({ id: `pA${p + 1}`, nom: `Àudio ${p + 1}`, tipus: "audio", rol, volum: 0, clips: clips as never } as Pista);
  }

  // Subtítols: línies de temps de la línia de temps (sense clipId), amb paraules
  const linies: Edicio["subtitols"]["linies"] = [];
  const dl = durada / nLinies;
  for (let i = 0; i < nLinies; i++) {
    const inici = r3(i * dl);
    const fi = r3(inici + dl * 0.9);
    const n = 6;
    const paraules = Array.from({ length: n }, (_, k) => ({ t: `paraula${k}`, inici: r3(inici + (k * (fi - inici)) / n), fi: r3(inici + ((k + 1) * (fi - inici)) / n) }));
    linies.push({ id: id("s"), inici, fi, text: paraules.map((p) => p.t).join(" "), paraules });
  }

  const marcadors = Array.from({ length: 60 }, (_, i) => ({ id: id("m"), t: r3((i * durada) / 60), nom: `Marcador ${i}`, color: "#E8C547", tipus: "nota" as const }));

  const out: Edicio = normalitzaEdicio({
    ...e,
    pistes,
    transicions,
    marcadors,
    subtitols: { ...e.subtitols, activat: true, linies },
    ducking: { ...e.ducking, activat: true },
  });
  return { e: out, recursos };
}

/** Nombre de clips d'una edició (totes les pistes) */
export function compteClips(e: Edicio): number {
  return e.pistes.reduce((n, p) => n + p.clips.length, 0);
}
