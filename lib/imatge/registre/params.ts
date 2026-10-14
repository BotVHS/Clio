/**
 * Altaveu Imatge — utilitats dels paràmetres dels registres (docs/imatge/contracte.md §5.1):
 * esquema zod a partir de `ParamDef[]`, valors per defecte i uniforms GLSL.
 */

import { z } from "zod";
import { ColorSchema, PuntSchema } from "../model/base";
import type { ParamDef, Params } from "./tipus";

function esquemaParam(p: ParamDef): z.ZodType {
  switch (p.tipus) {
    case "numero":
      return z.number().finite().min(p.min).max(p.max);
    case "enter":
      return z.number().int().min(p.min).max(p.max);
    case "boolea":
      return z.boolean();
    case "opcio":
      return z.enum(p.opcions.map((o) => o.valor) as [string, ...string[]]);
    case "color":
      return ColorSchema;
    case "punt":
      return PuntSchema;
    case "corba":
      return z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(2).max(64);
    case "actiu":
      return z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable();
    case "json":
      return p.esquema;
  }
}

/** Esquema dels paràmetres: els absents prenen el valor per defecte; els desconeguts es rebutgen */
export function esquemaParams(defs: ParamDef[]): z.ZodType<Params> {
  const forma: Record<string, z.ZodType> = {};
  for (const p of defs) forma[p.id] = esquemaParam(p).optional();
  return z
    .strictObject(forma)
    .transform((v) => ({ ...paramsPerDefecte(defs), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) })) as unknown as z.ZodType<Params>;
}

export function paramsPerDefecte(defs: ParamDef[]): Params {
  const out: Params = {};
  for (const p of defs) out[p.id] = structuredClone(p.defecte);
  return out;
}

/** Valida i completa; llança si no són vàlids */
export function resolParams(defs: ParamDef[], p: unknown): Params {
  return esquemaParams(defs).parse(p ?? {});
}

/** Uniforms per defecte: numero/enter/boolea → float, opcio → índex, color → vec4, punt → vec2 */
export function uniformsParams(defs: ParamDef[], p: Params): Record<string, number | number[]> {
  const out: Record<string, number | number[]> = {};
  for (const d of defs) {
    const v = p[d.id];
    if (d.tipus === "numero" || d.tipus === "enter") out[`u_${d.id}`] = Number(v);
    else if (d.tipus === "boolea") out[`u_${d.id}`] = v ? 1 : 0;
    else if (d.tipus === "opcio") out[`u_${d.id}`] = Math.max(0, d.opcions.findIndex((o) => o.valor === v));
    else if (d.tipus === "color") {
      const c = v as { r: number; g: number; b: number; a?: number };
      out[`u_${d.id}`] = [c.r, c.g, c.b, c.a ?? 1];
    } else if (d.tipus === "punt") {
      const q = v as { x: number; y: number };
      out[`u_${d.id}`] = [q.x, q.y];
    }
  }
  return out;
}
