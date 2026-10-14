/** Mode de fusió «Multiplica»: B(b, s) = b · s (W3C Compositing). Exemple del registre. */
import type { ModeFusioDef } from "../registre/tipus";

export const FUSIO_MULTIPLICA: ModeFusioDef = {
  id: "multiplica",
  nom: "Multiplica",
  grup: "enfosqueix",
  glsl: "return b * s;",
  cpu: (b, s, out) => {
    out[0] = b[0] * s[0];
    out[1] = b[1] * s[1];
    out[2] = b[2] * s[2];
  },
};
