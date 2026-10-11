/**
 * Altaveu v3 · P4 (D7) — expansor «fosos-creuats»: fosos creuats automàtics
 * d'àudio als talls. PUR (render i previsualització: sonen igual).
 *
 *  - Pistes d'àudio amb `fosCreuat > 0`: entre dos clips que es toquen, el
 *    primer s'allarga h = d/2 (si el recurs en té) i el segon comença h abans;
 *    tots dos fan una fosa lineal de 2h que se solapa: és un `acrossfade` amb
 *    corba triangular (la suma dels dos guanys és constant).
 *  - Pista principal amb `ext["p4.fosCreuat"] > 0`: als talls SENSE transició,
 *    l'àudio dels clips de vídeo es passa a clips d'àudio (pistes d'àudio
 *    sintètiques del mateix rol) amb el mateix encreuament; el vídeo no canvia.
 *
 * L'editor no veu aquests canvis (només l'edició expandida).
 */

import type { RecursMeta } from "../escena";
import type { Clip, ClipAudio, ClipVideo, Edicio, Keyframes, Pista, PistaAudio } from "../edicio";
import type { CtxExpansor, Expansor } from "./tipus";

/** Clau d'extensió de la pista principal (lib/altaveu/extensions/p4.ts) */
export const EXT_FOS_PRINCIPAL = "p4.fosCreuat";
const TOCA = 0.02;
const MIN_H = 0.005;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

function durada(c: ClipVideo | ClipAudio): number {
  return (c.sortida - c.entrada) / (c.velocitat || 1);
}

/** Marge del recurs disponible abans de l'entrada i després de la sortida (s de línia de temps) */
function marges(c: ClipVideo | ClipAudio, recursos: Map<string, RecursMeta>): { abans: number; despres: number } {
  const r = c.recursId ? recursos.get(c.recursId) : undefined;
  const v = c.velocitat || 1;
  if (!r) return { abans: 0, despres: 0 };
  const min = r.fitxerOffset ?? 0;
  const max = r.durada != null ? min + r.durada : c.sortida;
  return { abans: Math.max(0, (c.entrada - min) / v), despres: Math.max(0, (max - c.sortida) / v) };
}

function apte(c: Clip): c is ClipVideo | ClipAudio {
  return (c.tipus === "video" || c.tipus === "audio") && !!c.recursId && !c.audio.silenciat && !c.revers && !(c.rampa && c.rampa.length);
}

function desplacaKeyframes(k: Keyframes | undefined, dt: number): Keyframes | undefined {
  if (!k || !dt) return k;
  const out: Keyframes = {};
  for (const [p, ks] of Object.entries(k)) out[p] = ks.map((x) => ({ ...x, t: r3(x.t + dt) }));
  return out;
}

/** Aplica l'encreuament a una llista de clips d'àudio (ordenada; es tornen còpies) */
export function encreuaClips<T extends ClipVideo | ClipAudio>(clips: T[], d: number, recursos: Map<string, RecursMeta>): T[] {
  const out = clips.map((c) => ({ ...c, audio: { ...c.audio } }) as T);
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i];
    const b = out[i + 1];
    if (!apte(a) || !apte(b)) continue;
    const fiA = a.inici + durada(a);
    if (Math.abs(b.inici - fiA) > TOCA) continue;
    const mA = marges(a, recursos);
    const mB = marges(b, recursos);
    const h = Math.min(d / 2, mA.despres, mB.abans, durada(a) / 2, durada(b) / 2);
    if (h < MIN_H) continue;
    const va = a.velocitat || 1;
    const vb = b.velocitat || 1;
    a.sortida = r3(a.sortida + h * va);
    // Al punt d'unió el fos creuat substitueix les foses del clip (la suma ha de ser constant)
    a.audio.fosaSortida = r3(2 * h);
    b.inici = r3(b.inici - h);
    b.entrada = r3(b.entrada - h * vb);
    b.audio.fosaEntrada = r3(2 * h);
    b.keyframes = desplacaKeyframes(b.keyframes, h);
  }
  return out;
}

function principalDe(e: Edicio): Pista | undefined {
  return e.pistes.find((p) => p.tipus === "video" && p.principal);
}

export function aplicaFososCreuats(e: Edicio, ctx: Pick<CtxExpansor, "recursos">): Edicio {
  let canviat = false;
  let pistes = e.pistes.map((p) => {
    if (p.tipus !== "audio" || !(p.fosCreuat && p.fosCreuat > 0) || p.clips.length < 2) return p;
    canviat = true;
    return { ...p, clips: encreuaClips(p.clips, p.fosCreuat, ctx.recursos) };
  });
  const pr = principalDe(e);
  const dP = pr ? Number(pr.ext?.[EXT_FOS_PRINCIPAL] ?? 0) : 0;
  if (pr && pr.tipus === "video" && dP > 0 && !pr.silenciada && !pr.oculta) {
    const clips = pr.clips as Clip[];
    const ambTransicio = new Set<string>();
    for (const t of e.transicions) {
      ambTransicio.add(t.clipA);
      ambTransicio.add(t.clipB);
    }
    // Clips de vídeo amb un tall (sense transició) a algun costat
    const implicats = new Set<string>();
    for (let i = 0; i + 1 < clips.length; i++) {
      const a = clips[i];
      const b = clips[i + 1];
      if (!apte(a) || !apte(b) || a.tipus !== "video" || b.tipus !== "video") continue;
      if (ambTransicio.has(a.id) || ambTransicio.has(b.id)) continue;
      implicats.add(a.id);
      implicats.add(b.id);
    }
    if (implicats.size) {
      // Còpies d'àudio en dues pistes per rol (parell/senar) perquè no se solapin dins d'una pista
      const copies: Array<{ clip: ClipAudio; idx: number }> = [];
      clips.forEach((c, idx) => {
        if (c.tipus !== "video" || !implicats.has(c.id)) return;
        copies.push({ idx, clip: { id: `${c.id}~p4a`, tipus: "audio", inici: c.inici, recursId: c.recursId, entrada: c.entrada, sortida: c.sortida, velocitat: c.velocitat, audio: { ...c.audio, efectes: c.audio.efectes }, keyframes: c.keyframes?.volum ? { volum: c.keyframes.volum } : undefined, grupId: c.grupId } as ClipAudio });
      });
      // Encreuament només entre còpies consecutives
      const encreuades = encreuaClips(
        copies.map((x) => x.clip),
        dP,
        ctx.recursos,
      );
      const noves = new Map<string, PistaAudio>();
      encreuades.forEach((c, i) => {
        const rol = c.audio.rol;
        const clau = `${rol}:${i % 2}`;
        let p = noves.get(clau);
        if (!p) {
          p = { id: `p4-fos-${rol}-${i % 2}`, nom: "Fosos creuats", tipus: "audio", rol, volum: 0, clips: [] };
          noves.set(clau, p);
        }
        p.clips.push(c);
      });
      pistes = pistes.map((p) => (p.id !== pr.id ? p : { ...p, clips: (p.clips as Clip[]).map((c) => (c.tipus === "video" && implicats.has(c.id) ? { ...c, audio: { ...c.audio, silenciat: true } } : c)) } as Pista));
      pistes = [...pistes, ...Array.from(noves.values())];
      canviat = true;
    }
  }
  return canviat ? { ...e, pistes } : e;
}

export const EXPANSOR_FOSOS_CREUATS: Expansor = {
  id: "fosos-creuats",
  ambits: ["render", "previsualitzacio"],
  // Després de multicam (C11), abans de la marca (100)
  ordre: 60,
  aplica: (e, ctx) => aplicaFososCreuats(e, ctx),
};
