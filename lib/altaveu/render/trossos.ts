/**
 * Altaveu v3 (F1, P6) — RENDER PER TROSSOS EN PARAL·LEL. NOMÉS servidor (el pla és pur).
 *
 * La línia de temps es parteix en trossos (preferentment a límits de clip de la
 * principal SENSE transició, mai dins d'una transició) que es renderitzen en
 * paral·lel amb el mateix planificador en mode finestra (vídeo sol, mateixos
 * paràmetres d'x264: cada tros comença amb un fotograma clau). L'àudio es
 * renderitza en una passada a part (només àudio: el vídeo del graf és un color).
 * Al final, `concat` sense recodificar (`-c copy`) + l'àudio + capítols i metadades.
 *
 * Límit de paral·lelisme: ALTAVEU_RENDER_FILS (o ALTAVEU_MAX_NUCLIS; per
 * defecte la meitat dels nuclis, màx. 4). Amb 1 fil, o vídeos curts
 * (< 2 × ALTAVEU_RENDER_TROS_MIN, defecte 8 s), es fa una sola passada.
 * Si un tros falla (no per cancel·lació), `renderitzaPerTrossos` retorna false
 * i feina.ts fa la passada única de sempre.
 */

import os from "os";
import fs from "fs/promises";
import path from "path";
import { logger } from "../../logger";
import type { Edicio, MarcaV2 } from "../edicio";
import type { RecursMeta } from "../escena";
import type { FormatClip } from "../base";
import { argsRender, construeixFiltre, type OpcionsFiltre, type OpcionsSortida, type ResultatFiltre } from "./filtres";
import { planificaRender, type EntornRender, type GrafRender } from "./planificador";

export interface Tros {
  de: number;
  a: number;
}

function numEnv(nom: string): number | null {
  const v = Number(process.env[nom] ?? "");
  return process.env[nom]?.trim() && Number.isFinite(v) ? v : null;
}

/** Fils de render (trossos simultanis) */
export function filsRender(): number {
  const v = numEnv("ALTAVEU_RENDER_FILS") ?? numEnv("ALTAVEU_MAX_NUCLIS");
  if (v != null) return Math.max(1, Math.min(16, Math.round(v)));
  return Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
}

export function trosMinim(): number {
  return Math.max(2, numEnv("ALTAVEU_RENDER_TROS_MIN") ?? 8);
}

/**
 * Pla de trossos a partir del graf complet (pur). Null si no val la pena.
 * Els talls queden a la graella de fotogrames i fora de les transicions.
 */
export function planTrossos(gr: Pick<GrafRender, "principal" | "durada" | "fps" | "finestra">, fils: number, minim = trosMinim()): Tros[] | null {
  const D = gr.durada;
  if (gr.finestra || fils < 2 || D < minim * 2) return null;
  const n = Math.max(2, Math.min(fils * 2, Math.floor(D / minim)));
  // Límits dels segments i zones prohibides (transicions)
  const limits: number[] = [];
  const prohibit: Array<[number, number]> = [];
  let t = 0;
  for (const [i, s] of gr.principal.entries()) {
    const inici = s.transicio ? s.transicio.offset : t;
    if (s.transicio) prohibit.push([s.transicio.offset - 1e-6, s.transicio.offset + s.transicio.durada + 1e-6]);
    else if (i > 0) limits.push(inici);
    t = inici + s.durada;
  }
  const valid = (x: number) => x > minim / 2 && x < D - minim / 2 && !prohibit.some(([a, b]) => x > a && x < b);
  const fps = gr.fps || 30;
  const graella = (x: number) => Math.round(x * fps) / fps;
  const talls: number[] = [];
  const pas = D / n;
  for (let k = 1; k < n; k++) {
    const ideal = k * pas;
    // Límit de clip proper (±25 % del tros) o, si no n'hi ha, el punt ideal
    const proper = limits.filter((x) => Math.abs(x - ideal) <= pas * 0.25 && valid(x)).sort((x, y) => Math.abs(x - ideal) - Math.abs(y - ideal))[0];
    let x = graella(proper ?? ideal);
    if (!valid(x)) {
      const zona = prohibit.find(([a, b]) => x > a && x < b);
      x = zona ? graella(zona[1] + 1 / fps) : x;
      if (!valid(x)) continue;
    }
    if (talls.length && x - talls[talls.length - 1] < minim / 2) continue;
    talls.push(x);
  }
  if (!talls.length) return null;
  const punts = [0, ...talls, D];
  const out: Tros[] = [];
  for (let i = 0; i < punts.length - 1; i++) if (punts[i + 1] - punts[i] > 1 / fps) out.push({ de: punts[i], a: punts[i + 1] });
  return out.length > 1 ? out : null;
}

/** Executa tasques amb un límit de concurrència */
export async function ambLimit<T>(n: number, tasques: Array<() => Promise<T>>): Promise<T[]> {
  const out: T[] = new Array(tasques.length);
  let seg = 0;
  let error: unknown = null;
  const treballador = async () => {
    while (seg < tasques.length && !error) {
      const i = seg++;
      try {
        out[i] = await tasques[i]();
      } catch (e) {
        error = e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, tasques.length)) }, treballador));
  if (error) throw error;
  return out;
}

type Executa = (bin: string, args: string[], op: { signal?: AbortSignal; timeoutMs?: number; onLine?: (l: string) => void; nice?: boolean }) => Promise<unknown>;

export interface OpcionsTrossos {
  edicio: Edicio;
  recursos: Map<string, RecursMeta>;
  entorn: EntornRender;
  pla: { format: FormatClip; escala: number; marca: MarcaV2 | null; titol?: string };
  /** graf complet ja planificat (per al pla i l'àudio) */
  gr: GrafRender;
  opcionsFiltre?: OpcionsFiltre;
  sortida: OpcionsSortida;
  dirTmp: string;
  bin: string;
  executa: Executa;
  parseProgres: (linia: string) => number | null;
  onProgres?: (pct: number) => void;
  signal?: AbortSignal;
}

/** Renderitza per trossos. Retorna false si no s'aplica o si falla (cal la passada única). */
export async function renderitzaPerTrossos(o: OpcionsTrossos): Promise<boolean> {
  const fils = filsRender();
  const trossos = planTrossos(o.gr, fils);
  if (!trossos) return false;
  const dir = path.join(o.dirTmp, "trossos");
  const t0 = Date.now();
  try {
    await fs.mkdir(dir, { recursive: true });
    const nuclis = os.cpus().length;
    const threads = Math.max(1, Math.floor(nuclis / Math.min(fils, trossos.length)));
    const fet = new Array<number>(trossos.length + 1).fill(0);
    const avisa = () => o.onProgres?.((fet.reduce((s, x) => s + x, 0) / (o.gr.durada * 2)) * 100 * 0.97);
    const escriu = async (sub: string, f: ResultatFiltre) => {
      const d = path.join(dir, sub);
      await fs.mkdir(d, { recursive: true });
      for (const a of f.auxiliars) await fs.writeFile(a.cami, a.contingut, "utf8");
      const script = path.join(d, "filtre.txt");
      await fs.writeFile(script, f.filtre, "utf8");
      return script;
    };
    // ── Àudio (una passada): vídeo trivial, àudio complet ──
    const tascaAudio = async () => {
      const d = path.join(dir, "audio");
      const grA: GrafRender = { ...o.gr, principal: [{ capa: null, durada: o.gr.durada }], capes: [], ass: null };
      const f = construeixFiltre(grA, { ...o.entorn, dirTmp: d }, o.opcionsFiltre);
      if (!f.aout) return null;
      const script = await escriu("audio", f);
      const sortida = path.join(d, "audio.m4a");
      const args = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y", "-progress", "pipe:1", ...grA.entrades.flatMap((x) => x.args), "-filter_complex_script", script, "-map", `[${f.aout}]`, "-c:a", "aac", "-b:a", `${o.sortida.audioKbps ?? 160}k`, "-ar", "48000", "-ac", "2", "-t", o.gr.durada.toFixed(3), sortida, "-map", `[${f.vout}]`, "-f", "null", "-"];
      await o.executa(o.bin, args, { signal: o.signal, nice: true, timeoutMs: Math.round((6 * o.gr.durada + 60) * 1000), onLine: (l) => {
        const s = o.parseProgres(l);
        if (s != null) {
          fet[trossos.length] = Math.min(o.gr.durada, s);
          avisa();
        }
      } });
      return sortida;
    };
    // ── Vídeo: un render de finestra per tros ──
    const tasques = trossos.map((tr, i) => async () => {
      const d = path.join(dir, `t${i}`);
      const ent = { ...o.entorn, dirTmp: d };
      const g = planificaRender(o.edicio, o.recursos, ent, { ...o.pla, finestra: tr, senseAudio: true });
      const f = construeixFiltre(g, ent, o.opcionsFiltre);
      const script = await escriu(`t${i}`, f);
      const sortida = path.join(d, "video.mp4");
      const args = argsRender(g, f, { ...o.sortida, sortida, mode: "mp4", threads, metadades: undefined, capitols: null, filtreScript: script });
      await o.executa(o.bin, args, { signal: o.signal, nice: true, timeoutMs: Math.round((12 * (tr.a - tr.de) + 60) * 1000), onLine: (l) => {
        const s = o.parseProgres(l);
        if (s != null) {
          fet[i] = Math.min(tr.a - tr.de, s) * (o.gr.durada / Math.max(o.gr.durada, 1e-6));
          avisa();
        }
      } });
      return sortida;
    });
    const [audio, ...videos] = await ambLimit(fils, [tascaAudio, ...tasques] as Array<() => Promise<string | null>>);
    // ── Concatenació sense recodificar ──
    const llista = path.join(dir, "llista.txt");
    await fs.writeFile(llista, videos.map((v) => `file '${String(v).replace(/'/g, "'\\''")}'`).join("\n") + "\n", "utf8");
    const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", llista];
    let idx = 1;
    if (audio) {
      args.push("-i", audio);
      idx++;
    }
    if (o.sortida.capitols) args.push("-f", "ffmetadata", "-i", o.sortida.capitols);
    args.push("-map", "0:v");
    if (audio) args.push("-map", "1:a");
    if (o.sortida.capitols) args.push("-map_metadata", String(idx), "-map_chapters", String(idx));
    args.push("-c", "copy", "-t", o.gr.durada.toFixed(3), "-movflags", "+faststart");
    if (o.sortida.metadades?.titol) args.push("-metadata", `title=${o.sortida.metadades.titol.replace(/[\r\n]+/g, " ").slice(0, 200)}`);
    if (o.sortida.metadades?.comentari) args.push("-metadata", `comment=${o.sortida.metadades.comentari.replace(/[\r\n]+/g, " ").slice(0, 500)}`);
    args.push(o.sortida.sortida);
    await o.executa(o.bin, args, { signal: o.signal, timeoutMs: 600_000 });
    logger.info({ trossos: trossos.length, fils, ms: Date.now() - t0 }, "[altaveu] Render per trossos");
    return true;
  } catch (err) {
    if (o.signal?.aborted) throw err;
    logger.warn({ err: String(err) }, "[altaveu] El render per trossos ha fallat: es fa en una sola passada");
    return false;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => null);
  }
}
