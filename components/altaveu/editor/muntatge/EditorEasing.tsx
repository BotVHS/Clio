"use client";

/**
 * Panell «Corbes» de l'inspector (C6 corbes d'easing Bézier, C7 camí de
 * moviment): gràfic de valors d'una propietat animada amb els seus fotogrames
 * clau, editor de la corba Bézier del tram seleccionat (dues nanses
 * arrossegables, com CSS cubic-bezier) i predefinits ease-in/out. També
 * l'interruptor del camí de moviment corb (les nanses es mouen al visor).
 */

import { useRef, useState } from "react";
import { EASINGS_PREDEFINITS, posaCamiClip, posaEasingClip, posaEasingKeyframe } from "@/lib/altaveu/accions/muntatge";
import type { Clip, CorbaBezier, Keyframe } from "@/lib/altaveu/edicio";
import { avaluaKeyframes, cubicBezier, duradaClip, easing } from "@/lib/altaveu/temps";
import { useEditor, useTemps } from "../EditorContext";
import { formatNum } from "../format";
import { nomPropietat } from "../timeline/util";
import type { PanellInspector, SeleccioInspector } from "../registre/tipus";
import { Avis, BotoText, FOCUS, Fila, Interruptor, Seccio, Seleccio } from "../ui";
import { posaEstatMuntatge, useEstatMuntatge } from "./estat";

const GW = 248;
const GH = 96;
const BW = 160;
const BH = 160;
/** marge vertical de l'editor Bézier (permet y fora de [0, 1]: rebot, anticipació) */
const BM = 40;

function bezierDe(k: Keyframe): CorbaBezier {
  if (k.interp === "bezier" && k.bezier) return k.bezier;
  switch (k.interp) {
    case "lineal":
      return [0, 0, 1, 1];
    case "entrada":
      return [0.42, 0, 1, 1];
    case "sortida":
      return [0, 0, 0.58, 1];
    default:
      return [0.42, 0, 0.58, 1];
  }
}

/** Editor d'una corba cubic-bezier (x ∈ [0,1], y lliure dins [-0,25, 1,25]) */
export function EditorBezier({ valor, onChange, onFinal, disabled }: { valor: CorbaBezier; onChange: (b: CorbaBezier) => void; onFinal: () => void; disabled?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [arr, setArr] = useState<0 | 1 | null>(null);
  const X = (x: number) => x * BW;
  const Y = (y: number) => BM + (1 - y) * BH;
  const corba: string[] = [];
  for (let i = 0; i <= 48; i++) corba.push(`${X(i / 48).toFixed(1)},${Y(cubicBezier(valor, i / 48)).toFixed(1)}`);
  const mou = (ev: React.PointerEvent, quin: 0 | 1) => {
    const r = ref.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, ((ev.clientX - r.left) / r.width) * ((BW + 0) / BW)));
    const y = 1 - (((ev.clientY - r.top) / r.height) * (BH + 2 * BM) - BM) / BH;
    const b = [...valor] as CorbaBezier;
    b[quin * 2] = Math.round(x * 100) / 100;
    b[quin * 2 + 1] = Math.round(Math.min(1.6, Math.max(-0.6, y)) * 100) / 100;
    onChange(b);
  };
  const nansa = (quin: 0 | 1) => {
    const ox = quin === 0 ? 0 : 1;
    const oy = quin === 0 ? 0 : 1;
    const x = valor[quin * 2];
    const y = valor[quin * 2 + 1];
    return (
      <g key={quin}>
        <line x1={X(ox)} y1={Y(oy)} x2={X(x)} y2={Y(y)} className="stroke-studio-text-3" strokeWidth={1} />
        <circle
          cx={X(x)}
          cy={Y(y)}
          r={arr === quin ? 6 : 5}
          tabIndex={disabled ? -1 : 0}
          role="slider"
          aria-label={`Nansa ${quin + 1}: ${x}, ${y}`}
          aria-valuenow={y}
          className={`fill-accent cursor-grab ${FOCUS}`}
          onPointerDown={(ev) => {
            if (disabled) return;
            (ev.target as Element).setPointerCapture(ev.pointerId);
            setArr(quin);
          }}
          onPointerMove={(ev) => arr === quin && mou(ev, quin)}
          onPointerUp={() => {
            setArr(null);
            onFinal();
          }}
          onKeyDown={(ev) => {
            const d = ev.shiftKey ? 0.1 : 0.02;
            const b = [...valor] as CorbaBezier;
            if (ev.key === "ArrowLeft") b[quin * 2] = Math.max(0, x - d);
            else if (ev.key === "ArrowRight") b[quin * 2] = Math.min(1, x + d);
            else if (ev.key === "ArrowUp") b[quin * 2 + 1] = y + d;
            else if (ev.key === "ArrowDown") b[quin * 2 + 1] = y - d;
            else return;
            ev.preventDefault();
            ev.stopPropagation();
            onChange(b.map((v) => Math.round(v * 100) / 100) as CorbaBezier);
            onFinal();
          }}
        />
      </g>
    );
  };
  return (
    <svg ref={ref} viewBox={`0 0 ${BW} ${BH + 2 * BM}`} className="w-[160px] h-auto bg-studio-0 rounded-[4px] border border-studio-line touch-none select-none" role="group" aria-label="Corba d'easing">
      <rect x={0} y={BM} width={BW} height={BH} className="fill-none stroke-studio-line" />
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} className="stroke-studio-line" strokeDasharray="2 3" />
      <polyline points={corba.join(" ")} fill="none" className="stroke-studio-text" strokeWidth={1.5} />
      {nansa(0)}
      {nansa(1)}
    </svg>
  );
}

/** Gràfic de valors de la propietat al llarg del clip, amb els fotogrames clau i el capçal */
function GraficValors({ clip, prop, kfs, seleccionat, onTria }: { clip: Clip; prop: string; kfs: Keyframe[]; seleccionat: number; onTria: (i: number) => void }) {
  const { rep } = useEditor();
  const t = useTemps(rep, 20);
  const dur = Math.max(0.01, duradaClip(clip));
  const vals = kfs.map((k) => k.v);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  // inclou els sobrepassos de les Bézier
  const mostres: Array<[number, number]> = [];
  for (let i = 0; i <= 120; i++) {
    const tt = (i / 120) * dur;
    const v = avaluaKeyframes(kfs, tt, kfs[0]?.v ?? 0);
    mostres.push([tt, v]);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  if (max - min < 1e-6) {
    max += 1;
    min -= 1;
  }
  const X = (tt: number) => (tt / dur) * GW;
  const Y = (v: number) => 6 + (1 - (v - min) / (max - min)) * (GH - 12);
  const tRel = t - clip.inici;
  return (
    <svg viewBox={`0 0 ${GW} ${GH}`} className="w-full h-auto bg-studio-0 rounded-[4px] border border-studio-line" role="img" aria-label={`Gràfic de ${nomPropietat(prop)}`}>
      {tRel >= 0 && tRel <= dur && <line x1={X(tRel)} x2={X(tRel)} y1={0} y2={GH} className="stroke-studio-text-3" />}
      <polyline points={mostres.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(" ")} fill="none" className="stroke-accent" strokeWidth={1.5} />
      {kfs.map((k, i) => (
        <rect
          key={i}
          x={X(k.t) - 4}
          y={Y(k.v) - 4}
          width={8}
          height={8}
          transform={`rotate(45 ${X(k.t)} ${Y(k.v)})`}
          className={`cursor-pointer ${i === seleccionat ? "fill-accent" : "fill-studio-text"}`}
          onClick={() => onTria(i)}
        >
          <title>{`${formatNum(k.t, 2)} s · ${formatNum(k.v, 2)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

function PanellCorbes({ sel }: { sel: SeleccioInspector }) {
  const { ed, editable, rep } = useEditor();
  const t = useTemps(rep, 10);
  const m = useEstatMuntatge();
  const clip = sel.clip;
  const props = clip ? Object.keys(clip.keyframes ?? {}).filter((p) => (clip.keyframes?.[p]?.length ?? 0) >= 2) : [];
  const [prop, setProp] = useState<string | null>(null);
  const [triat, setTriat] = useState<number | null>(null);
  if (!clip) return null;
  const p = prop && props.includes(prop) ? prop : props[0] ?? null;
  const kfs = p ? clip.keyframes?.[p] ?? [] : [];
  // tram seleccionat: el triat o el que conté el capçal
  const tRel = t - clip.inici;
  const perCapcal = Math.max(0, kfs.findIndex((k, i) => i < kfs.length - 1 && tRel >= k.t && tRel < kfs[i + 1].t));
  const i = triat != null && triat < kfs.length - 1 ? triat : perCapcal;
  const k = kfs[i];
  const teCami = "cami" in clip && (clip.tipus === "video" || clip.tipus === "imatge" || clip.tipus === "fotograma" || clip.tipus === "capa" || clip.tipus === "sequencia");
  const posAnimada = (clip.keyframes?.x?.length ?? 0) + (clip.keyframes?.y?.length ?? 0) >= 2;
  return (
    <div>
      {!props.length && (
        <div className="p-10">
          <Avis>Aquest clip no té cap propietat amb dos o més fotogrames clau. Afegeix-ne amb ◆ a l&apos;inspector o Alt+K.</Avis>
        </div>
      )}
      {p && k && (
        <Seccio titol="Corba d'easing">
          <Fila etiqueta="Propietat">
            <Seleccio label="Propietat animada" valor={p} opcions={props.map((x) => ({ id: x, nom: nomPropietat(x) }))} onChange={(v) => (setProp(v), setTriat(null))} />
          </Fila>
          <GraficValors clip={clip} prop={p} kfs={kfs} seleccionat={i} onTria={setTriat} />
          <p className="text-[10px] text-studio-text-3">
            Tram {i + 1} de {kfs.length - 1}: {formatNum(k.t, 2)} s → {formatNum(kfs[i + 1].t, 2)} s
          </p>
          <div className="flex gap-8 items-start">
            <EditorBezier
              valor={bezierDe(k)}
              disabled={!editable}
              onChange={(b) => ed.canvia("Corba d'easing", (x) => posaEasingKeyframe(x, clip.id, p, k.t, b), `ease:${clip.id}:${p}:${i}`)}
              onFinal={() => ed.tancaGrup()}
            />
            <div className="flex flex-col gap-2 min-w-0">
              {EASINGS_PREDEFINITS.map((e) => (
                <BotoText key={e.id} disabled={!editable} onClick={() => ed.canvia(`Easing: ${e.nom}`, (x) => posaEasingKeyframe(x, clip.id, p, k.t, e.bezier))}>
                  <MiniCorba b={e.bezier} />
                  {e.nom}
                </BotoText>
              ))}
            </div>
          </div>
          <div className="flex gap-4">
            <BotoText disabled={!editable} onClick={() => ed.canvia("Easing a tota la propietat", (x) => posaEasingClip(x, clip.id, bezierDe(k), [p]))}>
              Aplica a tota la propietat
            </BotoText>
            <BotoText disabled={!editable} onClick={() => ed.canvia("Easing a tot el clip", (x) => posaEasingClip(x, clip.id, bezierDe(k)))}>
              A tot el clip
            </BotoText>
          </div>
        </Seccio>
      )}
      {teCami && (
        <Seccio titol="Camí de moviment">
          <Fila etiqueta="Camí corb">
            <Interruptor
              label="Camí de moviment corb"
              actiu={(clip as { cami?: string }).cami === "corba"}
              disabled={!editable}
              onChange={(v) => ed.canvia(v ? "Camí corb" : "Camí recte", (x) => posaCamiClip(x, clip.id, v ? "corba" : "lineal"))}
            />
          </Fila>
          <Fila etiqueta="Al visor">
            <Interruptor label="Mostra el camí al visor" actiu={m.mostraCami} onChange={(v) => posaEstatMuntatge({ mostraCami: v })} />
          </Fila>
          {!posAnimada && <Avis>Anima la posició (X/Y) amb dos o més fotogrames clau per veure el camí.</Avis>}
          {posAnimada && <p className="text-[10px] text-studio-text-3">Al visor: arrossega els nodes per moure&apos;ls i les nanses per corbar el camí (Alt: nanses independents; doble clic: automàtiques).</p>}
        </Seccio>
      )}
    </div>
  );
}

function MiniCorba({ b }: { b: CorbaBezier }) {
  const pts: string[] = [];
  for (let i = 0; i <= 16; i++) pts.push(`${(i / 16) * 14},${14 - easing("bezier", i / 16, b) * 12 - 1}`);
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden className="shrink-0">
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={1.2} />
    </svg>
  );
}

export const PANELL_CORBES: PanellInspector = {
  id: "p3.corbes",
  nom: "Corbes",
  ordre: 65,
  disponible: (s) => !s.multi && !!s.clip && !!s.clip.keyframes && Object.values(s.clip.keyframes).some((l) => l.length >= 2),
  Component: PanellCorbes,
};
