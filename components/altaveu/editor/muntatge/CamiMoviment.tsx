"use client";

/**
 * Capa del visor amb el CAMÍ DE MOVIMENT del clip seleccionat (C7): la
 * trajectòria de la posició, els nodes (fotogrames clau de X/Y, arrossegables)
 * i, amb camí corb, les nanses de Bézier de cada node (Alt: independents;
 * doble clic: torna a les automàtiques). Coordenades: quadre de sortida × k.
 */

import { useState } from "react";
import { mouNodeCami, posaNansaCami } from "@/lib/altaveu/accions/muntatge";
import { trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { nodesCami, polilineaCami, type NodeCami } from "@/lib/altaveu/muntatge/cami";
import { useEditor, useTemps } from "../EditorContext";
import type { CapaVisor } from "../registre/tipus";
import { estatMuntatge, useEstatMuntatge } from "./estat";

function clipAmbCami(c: Clip | null | undefined): c is Clip & { transform: { x: number; y: number }; cami?: "lineal" | "corba" } {
  return !!c && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "capa" || c.tipus === "sequencia") && ((c.keyframes?.x?.length ?? 0) + (c.keyframes?.y?.length ?? 0) >= 2);
}

function CapaCami({ k, w, h }: { k: number; w: number; h: number }) {
  const c = useEditor();
  const m = useEstatMuntatge();
  const t = useTemps(c.rep, 20);
  const [arr, setArr] = useState<{ tipus: "node" | "ent" | "sor"; i: number } | null>(null);
  const clip = c.seleccio.length === 1 ? trobaClip(c.e, c.seleccio[0])?.clip : null;
  if (!m.mostraCami || !clipAmbCami(clip)) return null;
  const nodes = nodesCami(clip);
  if (nodes.length < 2) return null;
  const corba = clip.cami === "corba";
  const W = w * k;
  const H = h * k;
  const px = (x: number) => x * W;
  const py = (y: number) => y * H;
  const punts = corba ? polilineaCami(nodes) : nodes;
  const tRel = t - clip.inici;
  const desDe = (ev: React.PointerEvent) => {
    const r = (ev.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };
  const mou = (ev: React.PointerEvent, n: NodeCami) => {
    if (!arr) return;
    const p = desDe(ev);
    if (arr.tipus === "node") c.ed.canvia("Mou el node del camí", (x) => mouNodeCami(x, clip.id, n.t, p.x, p.y), `cami:${clip.id}`);
    else {
      const d: [number, number] = [p.x - n.x, p.y - n.y];
      c.ed.canvia("Nansa del camí", (x) => posaNansaCami(x, clip.id, n.t, arr.tipus === "ent" ? { ent: d, sor: ev.altKey ? n.sor : undefined } : { sor: d, ent: ev.altKey ? n.ent : undefined }, !ev.altKey), `cami:${clip.id}`);
    }
  };
  const gest = (n: NodeCami, tipus: "node" | "ent" | "sor", i: number) => ({
    onPointerDown: (ev: React.PointerEvent) => {
      if (!c.editable) return;
      ev.stopPropagation();
      (ev.target as Element).setPointerCapture(ev.pointerId);
      setArr({ tipus, i });
    },
    onPointerMove: (ev: React.PointerEvent) => arr?.i === i && arr.tipus === tipus && mou(ev, n),
    onPointerUp: () => {
      setArr(null);
      c.ed.tancaGrup();
    },
  });
  return (
    <svg className="absolute left-0 top-0 pointer-events-none overflow-visible" width={W} height={H} aria-label="Camí de moviment">
      <polyline points={punts.map((p) => `${px(p.x)},${py(p.y)}`).join(" ")} fill="none" stroke="#4C8BD9" strokeWidth={1.5} strokeDasharray={corba ? undefined : "4 3"} />
      {nodes.map((n, i) => {
        const actiu = Math.abs(n.t - tRel) < 1 / 30;
        return (
          <g key={n.t}>
            {corba && i > 0 && (
              <>
                <line x1={px(n.x)} y1={py(n.y)} x2={px(n.x + n.ent[0])} y2={py(n.y + n.ent[1])} stroke="#F2F2F2" strokeOpacity={0.6} />
                <circle
                  cx={px(n.x + n.ent[0])}
                  cy={py(n.y + n.ent[1])}
                  r={4}
                  fill={n.manual ? "#F2F2F2" : "#9A9A9A"}
                  className="pointer-events-auto cursor-grab"
                  onDoubleClick={() => c.ed.canvia("Nanses automàtiques", (x) => posaNansaCami(x, clip.id, n.t, null))}
                  {...gest(n, "ent", i)}
                />
              </>
            )}
            {corba && i < nodes.length - 1 && (
              <>
                <line x1={px(n.x)} y1={py(n.y)} x2={px(n.x + n.sor[0])} y2={py(n.y + n.sor[1])} stroke="#F2F2F2" strokeOpacity={0.6} />
                <circle
                  cx={px(n.x + n.sor[0])}
                  cy={py(n.y + n.sor[1])}
                  r={4}
                  fill={n.manual ? "#F2F2F2" : "#9A9A9A"}
                  className="pointer-events-auto cursor-grab"
                  onDoubleClick={() => c.ed.canvia("Nanses automàtiques", (x) => posaNansaCami(x, clip.id, n.t, null))}
                  {...gest(n, "sor", i)}
                />
              </>
            )}
            <rect
              x={px(n.x) - 5}
              y={py(n.y) - 5}
              width={10}
              height={10}
              transform={`rotate(45 ${px(n.x)} ${py(n.y)})`}
              fill={actiu ? "#4C8BD9" : "#141414"}
              stroke="#4C8BD9"
              strokeWidth={1.5}
              className="pointer-events-auto cursor-move"
              onDoubleClick={() => c.rep.seek(clip.inici + n.t)}
              {...gest(n, "node", i)}
            >
              <title>{`Node a ${n.t.toFixed(2)} s (doble clic: ves-hi)`}</title>
            </rect>
          </g>
        );
      })}
    </svg>
  );
}

export const CAPA_CAMI: CapaVisor = {
  id: "p3.cami",
  ordre: 30,
  visible: (c) => estatMuntatge().mostraCami && c.seleccio.length === 1 && clipAmbCami(trobaClip(c.e, c.seleccio[0])?.clip),
  Component: CapaCami,
};
