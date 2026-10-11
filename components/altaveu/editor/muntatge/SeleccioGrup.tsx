"use client";

/**
 * C9: seleccionar un clip d'un grup d'usuari (EdicioV3.grups) selecciona tot
 * el grup (Alt+clic a la línia de temps continua seleccionant-lo sol: el grup
 * només s'amplia si la selecció nova és d'un sol clip). Component sense
 * sortida visual registrat com a capa del visor.
 */

import { useEffect, useRef } from "react";
import { membresGrup } from "@/lib/altaveu/accions/muntatge";
import { useEditor } from "../EditorContext";
import type { CapaVisor } from "../registre/tipus";

function SeleccioGrup() {
  const { e, seleccio, selecciona } = useEditor();
  const ultima = useRef<string>("");
  useEffect(() => {
    const clau = seleccio.join(",");
    if (clau === ultima.current) return;
    ultima.current = clau;
    if (seleccio.length !== 1 || !e.grups?.length) return;
    const membres = membresGrup(e, seleccio[0]);
    if (membres.length > 1) {
      ultima.current = membres.join(",");
      selecciona(membres);
    }
  }, [e, seleccio, selecciona]);
  return null;
}

export const CAPA_SELECCIO_GRUP: CapaVisor = { id: "p3.seleccio-grup", ordre: 99, visible: (c) => !!c.e.grups?.length, Component: SeleccioGrup };
