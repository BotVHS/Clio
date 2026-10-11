"use client";

/**
 * B9 · Editor de màscares Bézier al visor (capa del registre). Amb una
 * màscara en edició (estat de color):
 *   - arrossega un punt per moure'l (si la forma està animada, posa un
 *     fotograma clau al capçal);
 *   - Alt + arrossega un punt per treure'n nanses simètriques; arrossega una
 *     nansa per ajustar-la; doble clic en un punt per treure'l (mínim 3);
 *   - clic sobre un tram per afegir-hi un punt; Esc o «Fet» per acabar.
 * Coordenades: normalitzades a la sortida (com el model i el render).
 */

import { useEffect, useRef } from "react";
import { afegeixPuntMascara, mouPuntMascara, treuPuntMascara } from "@/lib/altaveu/accions";
import { mascaraAvaluada } from "@/lib/altaveu/color/mascares";
import { trobaClip, type PuntBezier } from "@/lib/altaveu/edicio";
import { useEditor, useTemps } from "../EditorContext";
import { BotoText } from "../ui";
import { canviaEstatColor, useEstatColor } from "./estat";

type Arrossega = { tipus: "punt" | "ent" | "sor" | "simetric"; i: number; id: number };

export function EditorMascara({ k, w, h }: { k: number; w: number; h: number }) {
  const c = useEditor();
  const { e, ed, rep, editable } = c;
  const estat = useEstatColor();
  const t = useTemps(rep, 30);
  const svg = useRef<SVGSVGElement>(null);
  const arr = useRef<Arrossega | null>(null);
  const sel = estat.mascara;
  const f = sel ? trobaClip(e, sel.clipId) : null;
  const m0 = f && "mascares" in f.clip ? f.clip.mascares?.find((x) => x.id === sel!.mascaraId) : null;

  useEffect(() => {
    if (!sel) return;
    const tecla = (ev: KeyboardEvent) => ev.key === "Escape" && canviaEstatColor({ mascara: null });
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [sel]);

  if (!sel || !f || !m0 || m0.forma !== "bezier" || !m0.punts) return null;
  const clip = f.clip;
  const tRel = Math.max(0, t - clip.inici);
  const m = mascaraAvaluada(m0, clip.keyframes, tRel);
  const punts = m.punts ?? [];
  const P = (p: PuntBezier, d?: [number, number] | null): [number, number] => [(p.x + (d?.[0] ?? 0)) * w, (p.y + (d?.[1] ?? 0)) * h];
  const tram = (i: number) => {
    const a = punts[i];
    const b = punts[(i + 1) % punts.length];
    const [x0, y0] = P(a);
    const [x3, y3] = P(b);
    if (!a.sor && !b.ent) return `M${x0},${y0}L${x3},${y3}`;
    const [x1, y1] = P(a, a.sor);
    const [x2, y2] = P(b, b.ent);
    return `M${x0},${y0}C${x1},${y1} ${x2},${y2} ${x3},${y3}`;
  };
  const aNorm = (ev: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
  };
  const clau = `p2m:${m0.id}:edita`;
  const inici = (ev: React.PointerEvent, a: Arrossega) => {
    if (!editable || ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    arr.current = a;
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
  };
  const r = Math.max(4, 5 / Math.max(k, 0.01));
  return (
    <div className="absolute inset-0 z-10 pointer-events-none">
      <svg
        ref={svg}
        viewBox={`0 0 ${w} ${h}`}
        className="absolute inset-0 w-full h-full overflow-visible"
        aria-label="Editor de la màscara Bézier"
        onPointerMove={(ev) => {
          const a = arr.current;
          if (!a || a.id !== ev.pointerId) return;
          const [x, y] = aNorm(ev);
          const p = m.punts![a.i];
          let canvi: Partial<PuntBezier>;
          if (a.tipus === "punt") canvi = { x, y };
          else {
            const d: [number, number] = [x - p.x, y - p.y];
            canvi = a.tipus === "ent" ? { ent: d } : a.tipus === "sor" ? { sor: d } : { sor: d, ent: [-d[0], -d[1]] };
          }
          ed.canvia("Edita la màscara", (x0) => mouPuntMascara(x0, clip.id, m0.id, a.i, canvi, Math.max(0, rep.t - clip.inici)), clau);
        }}
        onPointerUp={() => {
          if (!arr.current) return;
          arr.current = null;
          ed.tancaGrup();
        }}
      >
        <path d={punts.map((_, i) => tram(i)).join(" ")} fill="rgba(76,139,217,0.12)" stroke="#4C8BD9" strokeWidth={1.25 / k} />
        {punts.map((_, i) => (
          <path
            key={`t${i}`}
            d={tram(i)}
            fill="none"
            stroke="transparent"
            strokeWidth={10 / k}
            className="pointer-events-auto cursor-copy"
            onPointerDown={(ev) => {
              if (!editable || ev.button !== 0) return;
              ev.stopPropagation();
              const [x, y] = aNorm(ev);
              ed.canvia("Afegeix un punt", (x0) => afegeixPuntMascara(x0, clip.id, m0.id, i, { x, y, ent: null, sor: null }));
            }}
          />
        ))}
        {punts.map((p, i) => (
          <g key={`n${i}`}>
            {(["ent", "sor"] as const).map((n) =>
              p[n] ? (
                <g key={n}>
                  <line x1={P(p)[0]} y1={P(p)[1]} x2={P(p, p[n])[0]} y2={P(p, p[n])[1]} stroke="#A3A3A3" strokeWidth={1 / k} />
                  <rect
                    x={P(p, p[n])[0] - r * 0.7}
                    y={P(p, p[n])[1] - r * 0.7}
                    width={r * 1.4}
                    height={r * 1.4}
                    fill="#141414"
                    stroke="#E6E6E6"
                    strokeWidth={1 / k}
                    className="pointer-events-auto cursor-move"
                    onPointerDown={(ev) => inici(ev, { tipus: n, i, id: ev.pointerId })}
                  />
                </g>
              ) : null,
            )}
            <circle
              cx={P(p)[0]}
              cy={P(p)[1]}
              r={r}
              fill="#141414"
              stroke="#4C8BD9"
              strokeWidth={1.5 / k}
              className="pointer-events-auto cursor-move"
              onPointerDown={(ev) => inici(ev, { tipus: ev.altKey ? "simetric" : "punt", i, id: ev.pointerId })}
              onDoubleClick={(ev) => {
                ev.stopPropagation();
                if (editable) ed.canvia("Treu el punt", (x0) => treuPuntMascara(x0, clip.id, m0.id, i));
              }}
            >
              <title>{`Punt ${i + 1}: arrossega per moure'l, Alt per les nanses, doble clic per treure'l`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <div className="absolute left-6 top-6 pointer-events-auto" onPointerDown={(ev) => ev.stopPropagation()}>
        <BotoText onClick={() => canviaEstatColor({ mascara: null })}>Fet</BotoText>
      </div>
    </div>
  );
}
