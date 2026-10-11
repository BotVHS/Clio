/**
 * D1 · «redueix-soroll-fft» a la previsualització: APROXIMACIÓ (passa-alts de
 * 70 Hz i prestatge d'aguts proporcional a la reducció). La reducció real
 * (afftdn) només s'aplica a l'exportació: l'efecte és `nomesRender` i la UI
 * ho indica.
 */

import { bandesSorollPrevisualitzacio, paramsSoroll } from "@/lib/altaveu/audio/dinamica";
import type { ValorParam } from "@/lib/altaveu/edicio";
import { cadenaBiquads } from "../../audio/nodes";
import type { NodeAudioReg } from "../tipus";

export const redueixSorollFft: NodeAudioReg = {
  id: "redueix-soroll-fft",
  crea: (ctx, p) => cadenaBiquads(ctx, 2, (q) => bandesSorollPrevisualitzacio(paramsSoroll(q as Record<string, ValorParam>)), p),
};
