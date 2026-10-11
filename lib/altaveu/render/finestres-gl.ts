/**
 * Altaveu v3 (P6) — FINESTRES de les transicions GL. NOMÉS servidor.
 *
 * Abans del render, per a cada transició de la pista principal amb
 * `cami: "prerender"` (biblioteca `render: ["gl"]`, glitch):
 *   1. CAPTURA: es renderitza només la finestra [T, T+D] de la línia de temps
 *      amb el planificador (finestra) i ffmpeg n'escriu la cua d'A i el cap de B
 *      tal com arriben a la transició (efectes, transformacions i fons ja aplicats);
 *   2. GL: `impl.prerender` (altaveu-gl) en fa la transició → fitxer de D segons;
 *   3. el render principal l'enganxa (./transicions-gl.ts) via `entorn.prerender("tr:<clipB>")`.
 * Si altaveu-gl no hi és o falla: RESERVA (un fos d'xfade, o l'xfade base del
 * catàleg) i es registra l'avís; l'exportació no es trenca.
 */

import fs from "fs/promises";
import path from "path";
import { logger } from "../../logger";
import type { FormatClip } from "../base";
import type { Edicio, MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";
import { construeixFiltre } from "./filtres";
import { executaFfmpeg } from "./gl";
import { planificaRender, type EntornRender } from "./planificador";
import { implTransicio } from "./registre";
import type { FitxerPrerender } from "./registre/tipus";
import { clauFinestra, etiquetesCaptura, marcaCaptura } from "./transicions-gl";
import { BASE_FF as BASE, INTERMEDI } from "./prerender-gl";
import { preparaEfectesGl } from "./efectes-gl";
import type { FinestraTemps } from "./finestra-clips";


export interface OpcionsFinestres {
  format: FormatClip;
  escala: number;
  marca: MarcaV2 | null;
  recursos: Map<string, RecursMeta>;
  dirTmp: string;
  signal?: AbortSignal;
  /** Només les transicions que toquen aquesta finestra (fotograma de comprovació) */
  finestra?: FinestraTemps | null;
}

/** Transicions de la principal que necessiten finestra (per als tests i la UI) */
export function transicionsAmbFinestra(e: Edicio, recursos: Map<string, RecursMeta>, entorn: EntornRender, op: Pick<OpcionsFinestres, "format" | "escala" | "marca">): Array<{ clipB: string; tipus: string; t: number; durada: number; params: Record<string, number | string | boolean> }> {
  const gr = planificaRender(e, recursos, entorn, { format: op.format, escala: op.escala, marca: op.marca, senseAudio: true });
  return gr.principal
    .filter((s) => s.transicio && s.capa && implTransicio(s.transicio.tipus)?.cami === "prerender")
    .map((s) => ({ clipB: s.capa!.id, tipus: s.transicio!.tipus, t: gr.T0 + s.transicio!.offset, durada: s.transicio!.durada, params: s.transicio!.params ?? {} }));
}

/**
 * Prepara les finestres GL i encadena `entorn.prerender` perquè el graf les
 * trobi. Retorna quantes n'ha preparat (0 = cap transició GL o reserva dins del graf).
 */
export async function preparaFinestresGl(e: Edicio, entorn: EntornRender, op: OpcionsFinestres): Promise<number> {
  const fin = op.finestra;
  const trs = transicionsAmbFinestra(e, op.recursos, entorn, op).filter((tr) => !fin || (tr.t < fin.a && tr.t + tr.durada > fin.de));
  if (!trs.length) return 0;
  await fs.mkdir(op.dirTmp, { recursive: true });
  const fets = new Map<string, FitxerPrerender>();
  for (let i = 0; i < trs.length; i++) {
    const tr = trs[i];
    if (op.signal?.aborted) break;
    const impl = implTransicio(tr.tipus);
    if (impl?.cami !== "prerender") continue;
    try {
      const dir = path.join(op.dirTmp, `gl-${i}`);
      await fs.mkdir(dir, { recursive: true });
      // 1. Captura de la cua d'A i el cap de B (render de la finestra, sense àudio)
      const ent: EntornRender = marcaCaptura({ ...entorn, dirTmp: dir });
      const gr = planificaRender(e, op.recursos, ent, { format: op.format, escala: op.escala, marca: op.marca, senseAudio: true, finestra: { de: tr.t, a: tr.t + tr.durada } });
      const f = construeixFiltre(gr, ent);
      const { a, b } = etiquetesCaptura(tr.clipB);
      if (!f.filtre.includes(`[${a}]`)) continue;
      for (const x of f.auxiliars) await fs.writeFile(x.cami, x.contingut, "utf8");
      const script = path.join(dir, "filtre.txt");
      await fs.writeFile(script, f.filtre, "utf8");
      const fa = path.join(dir, "a.mkv");
      const fb = path.join(dir, "b.mkv");
      await executaFfmpeg(
        [...BASE, ...gr.entrades.flatMap((x) => x.args), "-filter_complex_script", script, "-map", `[${a}]`, ...INTERMEDI, "-r", String(gr.fps), fa, "-map", `[${b}]`, ...INTERMEDI, "-r", String(gr.fps), fb, "-map", `[${f.vout}]`, "-f", "null", "-"],
        op.signal,
        Math.round((60 + tr.durada * 60) * 1000),
      );
      // 2. Transició (GL o reserva)
      const fitxer = await impl.prerender({ a: fa, b: fb, durada: tr.durada, params: tr.params, w: gr.W, h: gr.H, fps: gr.fps, dirTmp: dir, signal: op.signal });
      fets.set(clauFinestra(tr.clipB), fitxer);
    } catch (err) {
      if (op.signal?.aborted) throw err;
      // Sense finestra el graf fa la reserva (fos / xfade base): l'exportació continua
      logger.warn({ err: String(err), transicio: tr.tipus }, "[altaveu] No s'ha pogut preparar la finestra GL: reserva dins del graf");
    }
  }
  if (fets.size) {
    const anterior = entorn.prerender;
    entorn.prerender = (id) => fets.get(id) ?? anterior?.(id) ?? null;
  }
  return fets.size;
}

/**
 * Punt d'entrada des de feina.ts (v3, P6): efectes GL de la biblioteca (el clip
 * es re-apunta al fitxer amb l'efecte; `recursos` i `entorn` s'amplien) i
 * finestres de les transicions GL. Retorna l'edició que s'ha de planificar.
 * Mai no fa fallar l'exportació per culpa del GL (reserves).
 */
export async function preparaRenderGl(
  e: Edicio,
  recursos: Map<string, RecursMeta>,
  entorn: EntornRender,
  op: Omit<OpcionsFinestres, "recursos"> & {
    /**
     * Pre-renders (rampes, revers, seqüències niades…): s'executen DESPRÉS dels efectes GL
     * (que re-apunten el clip al fitxer amb l'efecte) i ABANS de les finestres de transició
     * (que capturen amb el planificador i ja els necessiten). En l'ordre invers, un clip amb
     * rampa/revers i efecte GL perdia l'efecte: el pre-render, fet des del recurs original,
     * tenia prioritat sobre el re-apuntament.
     */
    prerenders?: (e: Edicio) => Promise<void>;
  },
): Promise<Edicio> {
  const e2 = await preparaEfectesGl(e, recursos, entorn, { dirTmp: path.join(op.dirTmp, "efectes"), escala: op.escala, signal: op.signal, finestra: op.finestra });
  if (op.prerenders) await op.prerenders(e2);
  await preparaFinestresGl(e2, entorn, { ...op, recursos, dirTmp: path.join(op.dirTmp, "finestres") });
  return e2;
}
