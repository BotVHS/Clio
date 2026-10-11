"use client";

/**
 * G4 · Franja d'avís del bloqueig suau: «Maria està editant. Ets en mode
 * lectura.» amb «Pren el control» (confirmació). Mentre és en lectura, recarrega
 * el projecte quan l'altra persona desa; en recuperar l'edició, també.
 */

import { useEffect, useRef, useState } from "react";
import { useEditor } from "../EditorContext";
import { BotoText } from "../ui";
import { useBloqueigActual } from "./useBloqueig";
import { BATEC_CLIENT_S } from "@/lib/altaveu/colaboracio/regles";

export function FranjaBloqueig() {
  const { ed, dades, projecte } = useEditor();
  const b = useBloqueigActual();
  const [confirma, setConfirma] = useState(false);
  const abans = useRef(b.lectura);

  // Lectura: segueix els canvis de qui edita; en recuperar el control, parteix de la darrera versió
  useEffect(() => {
    const recarrega = async () => {
      try {
        const p = await dades.carrega(projecte.id);
        if (p.revisio !== ed.revisio()) ed.reinicia(p);
      } catch {
        /* es tornarà a provar */
      }
    };
    if (abans.current && !b.lectura) void recarrega();
    abans.current = b.lectura;
    if (!b.lectura) return;
    const id = window.setInterval(() => void recarrega(), BATEC_CLIENT_S * 1000);
    return () => window.clearInterval(id);
  }, [b.lectura, dades, projecte.id, ed]);

  if (!b.lectura || !b.estat?.usuari) return null;
  const nom = b.estat.usuari.name || "Una altra persona";
  return (
    <div className="h-32 px-12 flex items-center gap-8 bg-studio-2 border-b border-studio-line text-[12px] text-studio-text-2 shrink-0" role="status">
      <span className="w-6 h-6 rounded-full bg-warn shrink-0" aria-hidden />
      <span className="flex-1 truncate">
        {nom} està editant aquest projecte. Ets en mode lectura.
      </span>
      {b.potEditar &&
        (confirma ? (
          <>
            <span className="text-studio-text">Prendre-li el control?</span>
            <BotoText
              onClick={() => {
                setConfirma(false);
                void b.pren();
              }}
            >
              Sí, pren-lo
            </BotoText>
            <BotoText onClick={() => setConfirma(false)}>No</BotoText>
          </>
        ) : (
          <BotoText onClick={() => setConfirma(true)}>Pren el control</BotoText>
        ))}
    </div>
  );
}
