/**
 * D2 · «de-esser» a la previsualització: APROXIMACIÓ estàtica (campana
 * negativa a la freqüència de les sibilants). El render fa servir `deesser`,
 * que només actua quan hi ha sibilants.
 */

import { bandaDeesserPrevisualitzacio, paramsDeesser } from "@/lib/altaveu/audio/dinamica";
import type { ValorParam } from "@/lib/altaveu/edicio";
import { cadenaBiquads } from "../../audio/nodes";
import type { NodeAudioReg } from "../tipus";

export const deEsser: NodeAudioReg = {
  id: "de-esser",
  crea: (ctx, p) => cadenaBiquads(ctx, 1, (q) => [bandaDeesserPrevisualitzacio(paramsDeesser(q as Record<string, ValorParam>))], p),
};
