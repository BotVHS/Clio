"use client";

/**
 * Eina «Mou» (V) — exemple real del registre d'eines. Un arrossegament = un gest
 * (un sol pas d'historial). La lògica és pura a lib/imatge/eines/mou.ts.
 */

import { Move } from "lucide-react";
import { opsMou } from "@/lib/imatge/eines/mou";
import type { EinaImatge } from "../registre/tipus";

let inici: { x: number; y: number } | null = null;
let aplicat = { x: 0, y: 0 };

export const EINA_MOU: EinaImatge = {
  id: "mou",
  nom: "Mou",
  icona: Move,
  tecla: "V",
  grup: "mou",
  ordre: 10,
  cursor: "move",
  avall: (api, p) => {
    const ids = api.sessio.capesSeleccionades;
    if (!ids.length) return;
    inici = { x: p.x, y: p.y };
    aplicat = { x: 0, y: 0 };
    api.sessio.iniciaGest("Mou", "mou");
  },
  mou: (api, p) => {
    if (!inici) return;
    let dx = p.x - inici.x, dy = p.y - inici.y;
    // Maj: restringeix a l'eix dominant
    if (p.mod.shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const ddx = Math.round(dx) - aplicat.x, ddy = Math.round(dy) - aplicat.y;
    if (!ddx && !ddy) return;
    for (const op of opsMou(api.sessio.document, api.sessio.capesSeleccionades, ddx, ddy)) api.sessio.aplicaGest(op);
    aplicat = { x: aplicat.x + ddx, y: aplicat.y + ddy };
    api.vista.repinta();
  },
  amunt: (api) => {
    if (!inici) return;
    inici = null;
    api.sessio.confirmaGest();
  },
  cancela: (api) => {
    inici = null;
    api.sessio.cancelaGest();
    api.vista.repinta();
  },
  teclat: (api, ev) => {
    const d = ev.shiftKey ? 10 : 1;
    const v = ({ arrowleft: [-d, 0], arrowright: [d, 0], arrowup: [0, -d], arrowdown: [0, d] } as Record<string, [number, number]>)[ev.key.toLowerCase()];
    if (!v || !api.sessio.capesSeleccionades.length) return false;
    api.sessio.executa(opsMou(api.sessio.document, api.sessio.capesSeleccionades, v[0], v[1]), "Desplaça");
    api.vista.repinta();
    return true;
  },
};
