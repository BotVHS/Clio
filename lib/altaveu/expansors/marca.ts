/**
 * Expansor «marca» (exemple migrat, v3): intro i outro del kit de marca com a
 * clips de la pista principal. Abans era `aplicaMarcaEdicio` a
 * render/planificador.ts (que ara el reexporta). Només al render: a la
 * previsualització l'editor no mostra la intro ni l'outro.
 */

import { clonaJson } from "../estructura";
import { ENQUADRE_DEFECTE } from "../base";
import { audioDeClipDefecte, normalitzaEdicio, pistaPrincipal, transformDefecte, type ClipVideo, type Edicio, type MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";
import { duradaClip } from "../temps";
import type { Expansor } from "./tipus";

/**
 * Edició efectiva amb la intro i l'outro de la marca (si `edicio.marca` ho
 * demana i el recurs existeix): la intro s'insereix al principi de la pista
 * principal (i tota la resta es desplaça la seva durada) i l'outro, al final.
 */
export function aplicaMarcaEdicio(entrada: Edicio, marca: MarcaV2 | null | undefined, recursos: Map<string, RecursMeta>): Edicio {
  const intro = entrada.marca.intro && marca?.introRecursId ? recursos.get(marca.introRecursId) : undefined;
  const outro = entrada.marca.outro && marca?.outroRecursId ? recursos.get(marca.outroRecursId) : undefined;
  const valid = (r: RecursMeta | undefined) => !!r && r.tipus === "VIDEO" && !!r.durada && r.durada > 0.05;
  if (!valid(intro) && !valid(outro)) return entrada;
  const e = clonaJson(entrada);
  const principal = pistaPrincipal(e);
  if (!principal) return entrada;
  const clipMarca = (r: RecursMeta, id: string): ClipVideo => ({
    id,
    tipus: "video",
    inici: 0,
    nom: id === "marca-intro" ? "Intro" : "Outro",
    recursId: r.id,
    entrada: r.fitxerOffset,
    sortida: Math.round((r.fitxerOffset + (r.durada ?? 0)) * 1000) / 1000,
    velocitat: 1,
    transform: transformDefecte(),
    encaix: { [e.formatPrincipal]: { ...ENQUADRE_DEFECTE } },
    efectes: [],
    mascares: [],
    audio: { ...audioDeClipDefecte("efectes"), fosaEntrada: 0, fosaSortida: 0 },
  });
  if (valid(intro)) {
    const c = clipMarca(intro!, "marca-intro");
    const d = duradaClip(c);
    for (const p of e.pistes) {
      if (p === principal) continue;
      for (const x of p.clips) x.inici = Math.round((x.inici + d) * 1000) / 1000;
    }
    for (const l of e.subtitols.linies) {
      if (l.clipId) continue;
      l.inici += d;
      l.fi += d;
      l.paraules = l.paraules?.map((w) => ({ ...w, inici: w.inici + d, fi: w.fi + d }));
    }
    e.marcadors = e.marcadors.map((m) => ({ ...m, t: m.t + d }));
    if (e.ducking.ajustos) e.ducking.ajustos = e.ducking.ajustos.map((a) => ({ ...a, t: a.t + d }));
    principal.clips.unshift(c);
  }
  if (valid(outro)) principal.clips.push(clipMarca(outro!, "marca-outro"));
  return normalitzaEdicio(e);
}

export const expansorMarca: Expansor = {
  id: "marca",
  ambits: ["render"],
  ordre: 100,
  aplica: (e, ctx) => aplicaMarcaEdicio(e, ctx.marca, ctx.recursos),
};
