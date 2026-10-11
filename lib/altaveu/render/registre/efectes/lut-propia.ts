/**
 * B4 · «lut-propia» al render: `lut3d` amb el .cube pujat (VideoActiu LUT,
 * altaveu/actius/<id>/lut.cube) barrejat amb la intensitat (com la LUT base).
 * Sense actiu o sense fitxer: no fa res (la UI ja avisa).
 */

import { existsSync } from "node:fs";
import { resolvePhysicalPath } from "../../../../drive-storage";
import { camiRelatiuLut, ID_ACTIU } from "../../../color/actius";
import { clamp, num } from "../../../color/comuns";
import { escapaCamiFiltre } from "../../efectes-ffmpeg";
import { n } from "../../expressions";
import type { ImplEfecteVideoRender } from "../tipus";

/** Camí absolut del .cube d'un actiu (o null). Es pot substituir als tests. */
export let resolLutPropia = (actiuId: string): string | null => {
  if (!ID_ACTIU.test(actiuId)) return null;
  try {
    const abs = resolvePhysicalPath(camiRelatiuLut(actiuId));
    return existsSync(abs) ? abs : null;
  } catch {
    return null;
  }
};
export function setResolLutPropia(fn: (actiuId: string) => string | null): void {
  resolLutPropia = fn;
}

export const lutPropia: ImplEfecteVideoRender = {
  id: "lut-propia",
  ffmpeg: (p, ctx) => {
    const cami = typeof p.actiu === "string" && p.actiu ? resolLutPropia(p.actiu) : null;
    const animat = ctx.anim.intensitat;
    const i = clamp(num(p, "intensitat", 1), 0, 1);
    if (!cami || (!animat && i <= 0.001)) return `[${ctx.ent}]null[${ctx.sort}]`;
    const lut = `lut3d=file=${escapaCamiFiltre(cami)}:interp=tetrahedral`;
    if (!animat && i >= 0.999) return `[${ctx.ent}]${lut}[${ctx.sort}]`;
    const a = `${ctx.id}la`;
    const b = `${ctx.id}lb`;
    const l = `${ctx.id}ll`;
    const barreja = animat ? `blend=all_expr='A*clip(${animat},0,1)+B*(1-clip(${animat},0,1))'` : `blend=all_mode=normal:all_opacity=${n(i)}`;
    return `[${ctx.ent}]split=2[${a}][${b}];[${b}]${lut}[${l}];[${l}][${a}]${barreja}[${ctx.sort}]`;
  },
};
