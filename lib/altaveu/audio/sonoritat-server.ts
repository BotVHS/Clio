/**
 * Altaveu v3 · P4 (D3, D9) — mesures de sonoritat amb ffmpeg al SERVIDOR.
 *
 *  - `mesuraPrimeraPassada`: primera passada de loudnorm (només àudio) abans
 *    del render; el resultat va a `construeixFiltre(gr, entorn, { loudnorm })`
 *    perquè la segona passada sigui lineal i precisa.
 *  - `desaInformeSonoritat`: després d'exportar, mesura l'MP4 amb `ebur128`
 *    (integrat, LRA, pic real, màxims M/S) i escriu `<id>.sonoritat.json` al
 *    costat del fitxer (API: GET /api/altaveu/exportacions/[id]/sonoritat).
 */

import { spawn } from "child_process";
import fs from "fs/promises";
import type { AudioMaster } from "../edicio";
import { construeixFiltreMesuraAudio } from "../render/filtres";
import type { EntornRender, GrafRender } from "../render/planificador";
import { parseMesuraLoudnorm, parseResumEbur128, type InformeSonoritat, type MesuraLoudnorm } from "./loudnorm";

interface OpcionsExec {
  signal?: AbortSignal;
  timeoutMs: number;
}

/** Executa ffmpeg i en retorna el stderr (els filtres de mesura hi escriuen) */
function executaStderr(bin: string, args: string[], op: OpcionsExec): Promise<string> {
  return new Promise((resolve, reject) => {
    if (op.signal?.aborted) return reject(new Error("cancel·lat"));
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, op.timeoutMs);
    op.signal?.addEventListener("abort", kill, { once: true });
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString();
      // Les línies periòdiques d'ebur128 poden ser moltes: es conserva el final
      if (err.length > 4_000_000) err = err.slice(-2_000_000);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      op.signal?.removeEventListener("abort", kill);
      if (code === 0) resolve(err);
      else reject(new Error(`ffmpeg ha fallat (codi ${code}): ${err.trim().split("\n").slice(-2).join(" · ").slice(0, 300)}`));
    });
  });
}

/** Camí de l'informe al costat de l'MP4 (`…/<id>.mp4` → `…/<id>.sonoritat.json`) */
export function camiInformeSonoritat(mp4: string): string {
  return mp4.replace(/\.mp4$/i, "") + ".sonoritat.json";
}

/**
 * Primera passada de loudnorm (només àudio). Null si no cal normalitzar, si
 * el senyal és silenci o si la mesura falla (el render fa llavors una sola
 * passada, com a la v2).
 */
export async function mesuraPrimeraPassada(gr: GrafRender, entorn: EntornRender, op: { bin: string; dirTmp: string; signal?: AbortSignal }): Promise<MesuraLoudnorm | null> {
  const f = construeixFiltreMesuraAudio(gr, entorn);
  if (!f) return null;
  await fs.mkdir(op.dirTmp, { recursive: true });
  const script = `${op.dirTmp.replace(/\/+$/, "")}/filtre-loudnorm.txt`;
  await fs.writeFile(script, f.filtre, "utf8");
  const args = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "info", "-y"];
  for (const e of gr.entrades) args.push(...e.args);
  args.push("-filter_complex_script", script, "-map", `[${f.aout}]`, "-vn", "-f", "null", "-");
  try {
    const err = await executaStderr(op.bin, args, { signal: op.signal, timeoutMs: Math.round((3 * gr.durada + 60) * 1000) });
    return parseMesuraLoudnorm(err);
  } catch (e) {
    if (op.signal?.aborted) throw e;
    return null;
  }
}

/** Mesura un fitxer amb ebur128 */
export async function mesuraFitxer(bin: string, fitxer: string, op: { signal?: AbortSignal; durada: number }): Promise<ReturnType<typeof parseResumEbur128>> {
  const err = await executaStderr(bin, ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "info", "-i", fitxer, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], { signal: op.signal, timeoutMs: Math.round((op.durada + 60) * 1000) });
  return parseResumEbur128(err);
}

/** Mesura l'MP4 exportat i desa l'informe al costat (no llança: retorna null si falla) */
export async function desaInformeSonoritat(bin: string, mp4Abs: string, master: AudioMaster, op: { signal?: AbortSignal; durada: number }): Promise<InformeSonoritat | null> {
  try {
    const r = await mesuraFitxer(bin, mp4Abs, op);
    if (!r) return null;
    const inf: InformeSonoritat = { ...r, objectiu: master.normalitzar ? master.lufs : null, picMaxim: master.picMaxim ?? null, plataforma: master.plataforma ?? null, mesuratAt: new Date().toISOString() };
    const json = JSON.stringify(inf, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? null : v));
    await fs.writeFile(camiInformeSonoritat(mp4Abs), json, "utf8");
    return inf;
  } catch {
    return null;
  }
}
