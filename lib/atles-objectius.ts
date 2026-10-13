/**
 * Atles — progrés dels objectius (PUR).
 *
 * Un objectiu penja d'un àmbit. Per a un municipi o barri es mesura el valor propi;
 * per a un àmbit agregat (Catalunya, vegueria, demarcació, districte) es compten o se
 * sumen els municipis del subarbre (a Barcelona, els barris quan l'objectiu és del
 * municipi 08019 o d'un districte):
 *
 *  ESTAT_IMPLANTACIO  unitat: ordre de l'estat · agregat: nº d'unitats amb presència
 *  CAP_DE_LLISTA      nº d'unitats amb cap de llista
 *  LLISTA_COMPLETA    nº d'unitats amb llista completa
 *  ORGAN_CONSTITUIT   nº d'unitats amb agrupació constituïda
 *  AFILIATS, MILITANTS_JOVES, REGIDORS   suma
 *  PERCENTATGE_VOT    % del resultat de referència de l'àmbit (o mitjana ponderada)
 */

import type { ObjectiuDada } from "./atles-model";
import { estatDe, indicadorsDe, municipisDe, type ContextAtles } from "./atles-resum";

export interface ProgresObjectiu {
  actual: number;
  objectiu: number;
  pct: number;
  assolit: boolean;
  vencut: boolean;
  diesRestants: number | null;
}

const DIA = 86400000;

function unitatsObjectiu(ctx: ContextAtles, ambitId: string): string[] {
  const a = ctx.ambits.get(ambitId);
  if (!a) return [];
  if (a.tipus === "BARRI" || a.tipus === "ALTRE") return [ambitId];
  if (a.tipus === "MUNICIPI") {
    // Barcelona: si hi ha barris amb dades, el municipi compta pels seus barris
    return [ambitId];
  }
  if (a.tipus === "DISTRICTE") return ctx.arbre.descendents(ambitId).filter((id) => ctx.ambits.get(id)?.tipus === "BARRI");
  return municipisDe(ctx, ambitId);
}

export function progresObjectiu(ctx: ContextAtles, o: ObjectiuDada): ProgresObjectiu {
  const a = ctx.ambits.get(o.ambitId);
  const unitari = a?.tipus === "MUNICIPI" || a?.tipus === "BARRI" || a?.tipus === "ALTRE";
  const us = unitatsObjectiu(ctx, o.ambitId);
  let actual = 0;
  switch (o.tipus) {
    case "ESTAT_IMPLANTACIO":
      actual = unitari ? estatDe(ctx, o.ambitId).estat?.ordre ?? 0 : us.filter((u) => estatDe(ctx, u).estat?.presencia).length;
      break;
    case "CAP_DE_LLISTA":
      actual = us.filter((u) => indicadorsDe(ctx, u).capDeLlista).length;
      break;
    case "LLISTA_COMPLETA":
      actual = us.filter((u) => indicadorsDe(ctx, u).llistaCompleta).length;
      break;
    case "ORGAN_CONSTITUIT":
      actual = us.filter((u) => indicadorsDe(ctx, u).organConstituit).length;
      break;
    case "AFILIATS":
      actual = us.reduce((s, u) => s + indicadorsDe(ctx, u).afiliats, 0);
      break;
    case "MILITANTS_JOVES":
      actual = us.reduce((s, u) => s + indicadorsDe(ctx, u).joves, 0);
      break;
    case "REGIDORS":
      actual = us.reduce((s, u) => s + indicadorsDe(ctx, u).regidors, 0);
      break;
    case "PERCENTATGE_VOT": {
      const r = ctx.ix.dades.resultats.get(o.ambitId);
      if (r?.percentatge != null) actual = r.percentatge;
      else {
        let vots = 0, pes = 0;
        for (const u of us) {
          const ru = ctx.ix.dades.resultats.get(u);
          if (ru?.percentatge != null && ru.percentatge > 0) {
            vots += ru.vots;
            pes += ru.vots / (ru.percentatge / 100);
          }
        }
        actual = pes ? Math.round((vots / pes) * 1000) / 10 : 0;
      }
      break;
    }
  }
  const objectiu = o.valorObjectiu;
  const assolit = !!o.assolitAt || actual >= objectiu;
  const avui = ctx.ix.dades.avui;
  const diesRestants = o.dataLimit ? Math.ceil((o.dataLimit.getTime() - avui.getTime()) / DIA) : null;
  const pct = objectiu > 0 ? Math.min(100, Math.round((actual / objectiu) * 100)) : assolit ? 100 : 0;
  return { actual, objectiu, pct, assolit, vencut: !assolit && diesRestants !== null && diesRestants < 0, diesRestants };
}
