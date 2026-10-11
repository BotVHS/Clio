"use client";

/** E1/E7: presets de text ric (degradat, contorns, ombres, lletra a lletra, camí, vídeo dins). */

import { useEffect, useRef } from "react";
import { pistaPrincipal } from "@/lib/altaveu/edicio";
import { PRESETS_TEXT_RIC } from "@/lib/altaveu/grafics/presets-text";
import { mesuraTextRic, pintaTextRic } from "@/lib/altaveu/capes/pintura/text-ric";
import type { ClipText } from "@/lib/altaveu/edicio";
import { fiClip, tRecursDe } from "@/lib/altaveu/temps";
import { ENTORN_NAVEGADOR, escoltaActius } from "../../motor/registre/capes/entorn";
import { useEditor } from "../EditorContext";
import { BotoGaleria, insereixGrafic } from "./comuns";

function MiniaturaText({ clip, w = 120, h = 56 }: { clip: ClipText; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { format } = useEditor();
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const pinta = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#3A3A3A";
      ctx.fillRect(0, 0, cv.width, cv.height);
      const m = mesuraTextRic(ctx, clip, ENTORN_NAVEGADOR, format, 1);
      const k = Math.min((cv.width * 0.9) / m.w, (cv.height * 0.9) / m.h);
      pintaTextRic(ctx, clip, ENTORN_NAVEGADOR, { format, tRel: 5, kOut: k, centre: { x: cv.width / 2, y: cv.height / 2 }, revela: 1 });
    };
    pinta();
    return escoltaActius(pinta);
  }, [clip, format, w, h]);
  return <canvas ref={ref} aria-hidden style={{ width: w, height: h }} className="block rounded-[2px]" />;
}

export function GaleriaTextRic() {
  const c = useEditor();
  const exemples = PRESETS_TEXT_RIC.map((p) => ({ p, mostra: p.crea(0, c.format, null) }));
  return (
    <section className="pb-10">
      <h3 className="px-10 pt-14 pb-6 text-[11px] font-semibold text-studio-text-2">Text ric</h3>
      <div className="px-10 grid grid-cols-2 gap-x-8 gap-y-6">
        {exemples.map(({ p, mostra }) => (
          <BotoGaleria
            key={p.id}
            nom={p.nom}
            disabled={!c.editable}
            onClick={() => {
              let recursId: string | null = null;
              let entrada = 0;
              if (p.ambRecurs) {
                // Vídeo dins del text: el clip de la principal al capçal
                const clip = pistaPrincipal(c.e)?.clips.find((x) => c.rep.t >= x.inici && c.rep.t < fiClip(x));
                if (clip && (clip.tipus === "video" || clip.tipus === "imatge") && clip.recursId) {
                  recursId = clip.recursId;
                  entrada = clip.tipus === "video" ? tRecursDe(clip, c.rep.t) : 0;
                } else {
                  c.avisa("Situa el capçal sobre un clip de vídeo de la pista principal");
                  return;
                }
              }
              insereixGrafic(c, p.crea(c.rep.t, c.format, recursId, entrada), "Afegeix un text");
            }}
          >
            <MiniaturaText clip={mostra} />
          </BotoGaleria>
        ))}
      </div>
    </section>
  );
}
