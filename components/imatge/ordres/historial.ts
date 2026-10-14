/** Ordres «Desfés» i «Refés» (dreceres de Photoshop) — exemple real del registre d'ordres. */

import type { OrdreImatge } from "../registre/tipus";

export const ORDRE_DESFES: OrdreImatge = {
  id: "edicio.desfes",
  nom: "Desfés",
  drecera: "mod+z",
  menu: { menu: "edicio", seccio: "historial", ordre: 10 },
  edita: true,
  disponible: (api) => api.sessio.potDesfer,
  executa: (api) => {
    api.sessio.desfes();
    api.vista.repinta();
  },
};

export const ORDRE_REFES: OrdreImatge = {
  id: "edicio.refes",
  nom: "Refés",
  drecera: ["mod+shift+z", "mod+y"],
  menu: { menu: "edicio", seccio: "historial", ordre: 20 },
  edita: true,
  disponible: (api) => api.sessio.potRefer,
  executa: (api) => {
    api.sessio.refes();
    api.vista.repinta();
  },
};
