/** D2 · «eq-parametric» a la previsualització: 6 BiquadFilterNode amb les mateixes bandes que el render. */

import { bandesEq } from "@/lib/altaveu/audio/biquad";
import type { ValorParam } from "@/lib/altaveu/edicio";
import { cadenaBiquads } from "../../audio/nodes";
import type { NodeAudioReg } from "../tipus";

export const eqParametric: NodeAudioReg = {
  id: "eq-parametric",
  crea: (ctx, p) => cadenaBiquads(ctx, 6, (q) => bandesEq(q as Record<string, ValorParam>), p),
};
