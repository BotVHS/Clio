/**
 * Altaveu v3 (C4) — edició «de mitjans» per a la previsualització de les
 * seqüències niades (pur). El compositor pinta una seqüència niada avaluant-ne
 * l'escena recursivament, però els vídeos i els àudios dels seus clips els
 * han de carregar, sincronitzar i sonar el GestorMedia, el Sincronitzador i el
 * MotorAudio, que només miren `e.pistes`. Aquesta funció hi afegeix (en pistes
 * noves al final) els clips de dins de cada ClipSequencia, CONSERVANT ELS IDS
 * (el compositor els busca per id) i amb els temps traslladats a la línia de
 * temps de fora: tRecursDe(clip traslladat, t) = tRecursDe(clip, tSeq).
 *
 * Exacte per a velocitat constant; amb rampa o revers del clip niat, el
 * sincronitzador corregeix amb salts (la previsualització ho avisa).
 */

import { vistaSequencia, type Clip, type Edicio, type Pista } from "../edicio";
import { esClipAmbTram } from "../edicio";
import { fiClip } from "../temps";

const PROFUNDITAT_MAX = 4;

function clipsTraslladats(e: Edicio, c: Clip & { tipus: "sequencia" }, prof: number, vistes: Set<string>): Array<{ pista: Pista; clips: Clip[] }> {
  if (prof > PROFUNDITAT_MAX || vistes.has(c.sequenciaId)) return [];
  let vista: Edicio;
  try {
    vista = vistaSequencia(e, c.sequenciaId);
  } catch {
    return [];
  }
  vistes.add(c.sequenciaId);
  const interna = aplanaPerMitjans(vista, prof + 1, vistes);
  vistes.delete(c.sequenciaId);
  const v = c.velocitat || 1;
  const a = c.entrada;
  const b = c.sortida;
  const out: Array<{ pista: Pista; clips: Clip[] }> = [];
  for (const p of interna.pistes) {
    const clips: Clip[] = [];
    for (const k of p.clips as Clip[]) {
      if (k.tipus === "sequencia") continue;
      if (k.tipus === "text" || k.tipus === "retol" || k.tipus === "adhesiu" || k.tipus === "capa") continue;
      const ini = Math.max(k.inici, a);
      const fi = Math.min(fiClip(k), b);
      if (fi - ini <= 1e-3) continue;
      const x = { ...k, inici: c.inici + (ini - a) / v } as Clip;
      if (esClipAmbTram(x) && esClipAmbTram(k)) {
        // Retall al tram visible (velocitat constant; amb rampa o revers, el clip sencer)
        if (!k.rampa && !k.revers) {
          const vk = k.velocitat || 1;
          x.entrada = k.entrada + (ini - k.inici) * vk;
          x.sortida = x.entrada + (fi - ini) * vk;
        } else x.inici = c.inici + (k.inici - a) / v;
        x.velocitat = (k.velocitat || 1) * v;
      } else if ("durada" in x) (x as { durada: number }).durada = (fi - ini) / v;
      if ((x.tipus === "video" || x.tipus === "audio") && "audio" in c) {
        x.audio = { ...x.audio, silenciat: x.audio.silenciat || c.audio.silenciat, volum: Math.max(-60, Math.min(12, x.audio.volum + c.audio.volum)) };
      }
      clips.push(x);
    }
    if (clips.length) out.push({ pista: p, clips });
  }
  return out;
}

/**
 * Edició amb els clips de les seqüències niades afegits (vegeu la capçalera).
 * Retorna la mateixa referència si no n'hi ha cap.
 */
export function aplanaPerMitjans(e: Edicio, prof = 0, vistes: Set<string> = new Set()): Edicio {
  const niats: Array<{ c: Clip & { tipus: "sequencia" }; pista: Pista }> = [];
  for (const p of e.pistes) for (const c of p.clips as Clip[]) if (c.tipus === "sequencia" && (p.tipus !== "video" || !p.oculta)) niats.push({ c, pista: p });
  if (!niats.length) return e;
  const noves: Pista[] = [];
  for (const { c, pista } of niats) {
    const traslladades = clipsTraslladats(e, c, prof, vistes);
    // El SOLO d'una pista de dins de la seqüència només val a dins: aquí es tradueix en
    // silenci de les germanes (si no, pistaAudible veia un solo a l'edició de fora i
    // deixava muda TOTA la resta del projecte)
    const soloIntern = traslladades.some(({ pista: pi }) => pi.tipus === "audio" && pi.solo);
    for (const { pista: pi, clips } of traslladades) {
      const id = `${pi.id}~${c.id}`;
      const mutPerSolo = soloIntern && pi.tipus === "audio" && !pi.solo;
      const base = {
        ...pi,
        id,
        nom: `${pi.nom} (${c.nom ?? "niada"})`,
        oculta: false,
        bloquejada: true,
        ...(pi.tipus === "audio" ? { solo: false } : {}),
        ...(pista.silenciada || mutPerSolo ? { silenciada: true } : {}),
      };
      if (pi.tipus === "video") noves.push({ ...base, tipus: "video", principal: false, clips } as Pista);
      else noves.push({ ...base, clips } as Pista);
    }
  }
  return noves.length ? { ...e, pistes: [...e.pistes, ...noves] } : e;
}
