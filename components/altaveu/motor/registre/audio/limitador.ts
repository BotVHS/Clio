/** D2 · «limitador» a la previsualització: DynamicsCompressorNode (ràtio 20, genoll 0). */

import { limitadorWebAudio, sostreLimitador } from "@/lib/altaveu/audio/dinamica";
import { nodeDinamica } from "../../audio/nodes";
import type { NodeAudioReg } from "../tipus";

export const limitador: NodeAudioReg = {
  id: "limitador",
  crea: (ctx, p) => {
    const n = nodeDinamica(ctx, limitadorWebAudio(sostreLimitador(p)));
    return { ...n, actualitza: (q) => n.aplica(limitadorWebAudio(sostreLimitador(q))) };
  },
};
