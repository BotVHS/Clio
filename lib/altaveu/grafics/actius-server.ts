/**
 * Altaveu v3 (P5, E3/E11) — prepara els ACTIUS PUJATS que fa servir una
 * edició abans de renderitzar-la (NOMÉS servidor):
 *   - fonts (VideoActiu FONT): es registren (./fonts.ts) per als pintors per
 *     CPU i, si són TTF/OTF, es posen en un `fontsdir` temporal amb les fonts
 *     incloses perquè libass (subtítols) les trobi pel nom de família;
 *   - animacions Lottie (VideoActiu LOTTIE): es llegeixen i es registren
 *     (./actius-render.ts) per al pintor de la capa «lottie».
 * Retorna el directori de fonts que cal passar a l'ASS (o null si no cal canviar-lo).
 */

import { existsSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { brotliDecompressSync } from "zlib";
import { prisma } from "../../prisma";
import { resolvePhysicalPath } from "../../drive-storage";
import { analitzaLottie } from "../capes/lottie/reproductor";
import { lottiesDeEdicio, registraLottieActiu } from "./actius-render";
import { MAX_WOFF2_DESCOMPRIMIT } from "./actius-validacio";
import { fontsActiusDeEdicio, registraFontActiu, validaFont, type MetadadesFont } from "./fonts";

/** Efectes «lut-propia» (`{ efecte: "lut-propia", params: { actiu } }`) d'una edició o marca */
function efectesLut(arrels: unknown[]): Array<{ params: Record<string, unknown> }> {
  const out: Array<{ params: Record<string, unknown> }> = [];
  const visita = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(visita);
    const o = v as Record<string, unknown>;
    if (o.efecte === "lut-propia" && o.params && typeof o.params === "object" && typeof (o.params as Record<string, unknown>).actiu === "string") out.push(o as { params: Record<string, unknown> });
    for (const x of Object.values(o)) if (x && typeof x === "object") visita(x);
  };
  arrels.forEach(visita);
  return out;
}

/**
 * Seguretat (revisio-seguretat S6b): les LUT pròpies es resolen per id al render
 * (lut-propia.ts). Abans de planificar, es buida la referència de les que no són
 * de l'àmbit del projecte (o sense àmbit): l'efecte passa a no fer res.
 */
export async function netejaLutsAlienes(arrels: unknown[], ambit: { espaiMunicipalId: string | null }): Promise<number> {
  const efs = efectesLut(arrels);
  const ids = Array.from(new Set(efs.map((e) => String(e.params.actiu)).filter((x) => /^[A-Za-z0-9_-]{1,64}$/.test(x))));
  if (!efs.length) return 0;
  const permeses = ids.length
    ? new Set(
        (
          await prisma.videoActiu.findMany({
            where: { id: { in: ids }, tipus: "LUT", OR: [{ espaiMunicipalId: null }, ...(ambit.espaiMunicipalId ? [{ espaiMunicipalId: ambit.espaiMunicipalId }] : [])] },
            select: { id: true },
          })
        ).map((r) => r.id),
      )
    : new Set<string>();
  let n = 0;
  for (const e of efs) {
    if (e.params.actiu && !permeses.has(String(e.params.actiu))) {
      e.params.actiu = "";
      n++;
    }
  }
  return n;
}

export async function preparaActiusRender(
  edicio: unknown,
  marca: { fontsActius?: string[] } | null | undefined,
  dirTmp: string,
  fontsDirBase: string | null,
  /** Seguretat (revisio-seguretat S6): àmbit del projecte; mai s'usen actius d'un altre municipi */
  ambit?: { espaiMunicipalId: string | null },
): Promise<string | null> {
  if (ambit) await netejaLutsAlienes([edicio, marca], ambit);
  const fontIds = fontsActiusDeEdicio(edicio, marca);
  const lottieIds = lottiesDeEdicio(edicio);
  if (!fontIds.length && !lottieIds.length) return null;
  const rows = await prisma.videoActiu.findMany({
    where: {
      id: { in: [...fontIds, ...lottieIds] },
      tipus: { in: ["FONT", "LOTTIE"] },
      ...(ambit ? { OR: [{ espaiMunicipalId: null }, ...(ambit.espaiMunicipalId ? [{ espaiMunicipalId: ambit.espaiMunicipalId }] : [])] } : {}),
    },
    select: { id: true, tipus: true, fitxerPath: true, dades: true },
  });
  const perAss: Array<{ id: string; cami: string; ext: string }> = [];
  for (const r of rows) {
    if (!r.fitxerPath) continue;
    const cami = resolvePhysicalPath(r.fitxerPath);
    if (!existsSync(cami)) continue;
    if (r.tipus === "LOTTIE") {
      try {
        registraLottieActiu(r.id, analitzaLottie(JSON.parse(await fs.readFile(cami, "utf8"))).anim);
      } catch {
        /* el pintor no dibuixa res si no es pot llegir */
      }
      continue;
    }
    let meta = r.dades as unknown as MetadadesFont | null;
    if (!meta?.familia || !meta.format) {
      try {
        meta = validaFont(await fs.readFile(cami), (x) => brotliDecompressSync(x, { maxOutputLength: MAX_WOFF2_DESCOMPRIMIT }));
      } catch {
        continue;
      }
    }
    registraFontActiu({ ...meta, id: r.id, fitxer: cami });
    if (meta.format !== "woff2") perAss.push({ id: r.id, cami, ext: meta.format });
  }
  if (!perAss.length) return null;
  // fontsdir temporal: les fonts incloses + les pujades
  const dir = path.join(dirTmp, "fonts");
  await fs.mkdir(dir, { recursive: true });
  if (fontsDirBase && existsSync(fontsDirBase)) {
    for (const f of await fs.readdir(fontsDirBase)) if (/\.(ttf|otf)$/i.test(f)) await fs.copyFile(path.join(fontsDirBase, f), path.join(dir, f)).catch(() => null);
  }
  for (const f of perAss) await fs.copyFile(f.cami, path.join(dir, `actiu-${f.id}.${f.ext}`));
  return dir;
}
