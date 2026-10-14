/** Mode de fusió «Normal» (exemple del registre; F1.4 completa els 27). */
import type { ModeFusioDef } from "../registre/tipus";

export const FUSIO_NORMAL: ModeFusioDef = {
  id: "normal",
  nom: "Normal",
  grup: "normal",
  glsl: "return s;",
  cpu: (_b, s, out) => {
    out[0] = s[0];
    out[1] = s[1];
    out[2] = s[2];
  },
};
