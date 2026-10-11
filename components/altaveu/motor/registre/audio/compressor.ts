/** D2 · «compressor» a la previsualització: DynamicsCompressorNode amb la compensació de l'acompressor. */

import { compressorWebAudio, paramsCompressor } from "@/lib/altaveu/audio/dinamica";
import { nodeDinamica } from "../../audio/nodes";
import type { NodeAudioReg } from "../tipus";

export const compressor: NodeAudioReg = {
  id: "compressor",
  crea: (ctx, p) => {
    const n = nodeDinamica(ctx, compressorWebAudio(paramsCompressor(p)));
    return { ...n, actualitza: (q) => n.aplica(compressorWebAudio(paramsCompressor(q))) };
  },
};
