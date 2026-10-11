"use client";

/** E6: galeria de formes vectorials (rectangle, el·lipse, línia, fletxa, polígon, estrella, camí). */

import { useState } from "react";
import { propsFormaDe } from "@/lib/altaveu/capes/forma";
import { FORMES, NOMS_FORMES } from "@/lib/altaveu/cataleg/grafics";
import { useEditor } from "../EditorContext";
import { Fila, Interruptor } from "../ui";
import { BotoGaleria, MiniaturaCapa, insereixCapa } from "./comuns";

export function GaleriaFormes() {
  const c = useEditor();
  const [dibuixa, setDibuixa] = useState(false);
  return (
    <div className="px-10 py-8">
      <Fila etiqueta="Traç animat">
        <Interruptor label="Traç animat (es dibuixa)" actiu={dibuixa} onChange={setDibuixa} />
      </Fila>
      <div className="grid grid-cols-3 gap-4 mt-6">
        {FORMES.map((f) => {
          const props = propsFormaDe(f);
          return (
            <BotoGaleria key={f} nom={NOMS_FORMES[f]} disabled={!c.editable} onClick={() => insereixCapa(c, "forma", { ...props, ...(dibuixa ? { dibuixa: { durada: 1, retard: 0, farcimentDespres: true } } : {}) }, { nom: NOMS_FORMES[f] })}>
              <MiniaturaCapa capa="forma" props={props as unknown as Record<string, unknown>} w={72} h={56} />
            </BotoGaleria>
          );
        })}
      </div>
    </div>
  );
}
