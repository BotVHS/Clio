"use client";

/**
 * Panell «Velocitat» de l'inspector (C1 rampes de velocitat, C2 revers):
 * velocitat constant o corba de velocitat editable (punts arrossegables, doble
 * clic per afegir, Supr o Alt+clic per treure, fletxes per ajustar), revers i
 * conservació del to. El render pre-renderitza el clip amb el mateix mapatge
 * (lib/altaveu/render/registre/clips/rampa.ts).
 */

import { useRef, useState } from "react";
import { canviaVelocitat } from "@/lib/altaveu/accions-edicio";
import { REVERS_MAX_TRAM, afegeixPuntRampa, alternaRevers, aplicaRampaPredefinida, mouPuntRampa, posaModeTo, posaRampa, treuPuntRampa } from "@/lib/altaveu/accions/muntatge";
import { esClipAmbTram, type ClipAmbTram, type PuntRampa } from "@/lib/altaveu/edicio";
import { RAMPA_AUDIO_MAX, RAMPA_AUDIO_MIN, RAMPES_PREDEFINIDES, rangRampa } from "@/lib/altaveu/muntatge/rampa";
import { duradaClip, tRecursDe, velocitatRampa } from "@/lib/altaveu/temps";
import { useEditor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import type { PanellInspector } from "../registre/tipus";
import { Avis, BotoText, CampNumeric, FOCUS, Fila, Interruptor, Seccio, Segmentat } from "../ui";

const W = 248;
const H = 112;
const LOG_MAX = 1; // log10(10)

const yDeV = (v: number) => (H / 2) * (1 - Math.log10(Math.min(10, Math.max(0.1, v))) / LOG_MAX);
const vDeY = (y: number) => Math.pow(10, (1 - (2 * y) / H) * LOG_MAX);
const fmtV = (v: number) => `${v >= 10 ? v.toFixed(0) : v.toFixed(2).replace(/0$/, "")}×`;

/** Editor de la corba de velocitat sobre el clip (x = posició al tram, y = velocitat en escala logarítmica) */
export function EditorCorbaVelocitat({ clip }: { clip: ClipAmbTram }) {
  const { ed, editable, rep } = useEditor();
  const t = useTemps(rep, 20);
  const ref = useRef<SVGSVGElement>(null);
  const [actiu, setActiu] = useState<number | null>(null);
  const rampa = clip.rampa ?? [];
  const tram = clip.sortida - clip.entrada;
  const capcal = t >= clip.inici && t <= clip.inici + duradaClip(clip) && tram > 0 ? Math.abs(tRecursDe(clip, t) - (clip.revers ? clip.sortida : clip.entrada)) / tram : null;

  const punt = (ev: React.PointerEvent | React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { p: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), v: vDeY(((ev.clientY - r.top) / r.height) * H) };
  };
  const canvia = (etiq: string, fn: Parameters<typeof ed.canvia>[1], clau?: string) => ed.canvia(etiq, fn, clau);

  // Corba mostrejada
  const mostres: string[] = [];
  if (rampa.length >= 2) for (let i = 0; i <= 96; i++) mostres.push(`${((i / 96) * W).toFixed(1)},${yDeV(velocitatRampa(rampa, i / 96)).toFixed(1)}`);

  return (
    <div className="space-y-4">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto bg-studio-0 rounded-[4px] border border-studio-line touch-none select-none"
        role="group"
        aria-label="Corba de velocitat: doble clic per afegir un punt"
        onDoubleClick={(ev) => {
          if (!editable) return;
          const p = punt(ev);
          canvia("Afegeix un punt de velocitat", (x) => afegeixPuntRampa(x, clip.id, p.p, p.v));
        }}
      >
        {/* Zones on l'àudio se silencia */}
        <rect x={0} y={0} width={W} height={yDeV(RAMPA_AUDIO_MAX)} className="fill-danger/10" />
        <rect x={0} y={yDeV(RAMPA_AUDIO_MIN)} width={W} height={H - yDeV(RAMPA_AUDIO_MIN)} className="fill-danger/10" />
        {[0.25, 0.5, 1, 2, 4].map((v) => (
          <g key={v}>
            <line x1={0} x2={W} y1={yDeV(v)} y2={yDeV(v)} className={v === 1 ? "stroke-studio-line-strong" : "stroke-studio-line"} strokeWidth={1} strokeDasharray={v === 1 ? undefined : "2 3"} />
            <text x={3} y={yDeV(v) - 2} className="fill-studio-mute font-mono" fontSize={8}>
              {fmtV(v)}
            </text>
          </g>
        ))}
        {capcal != null && <line x1={capcal * W} x2={capcal * W} y1={0} y2={H} className="stroke-studio-text" strokeWidth={1} />}
        {mostres.length > 0 && <polyline points={mostres.join(" ")} fill="none" className="stroke-accent" strokeWidth={1.5} />}
        {rampa.map((pt, i) => (
          <circle
            key={i}
            cx={pt.p * W}
            cy={yDeV(pt.v)}
            r={actiu === i ? 5 : 4}
            tabIndex={editable ? 0 : -1}
            role="slider"
            aria-label={`Punt ${i + 1}: ${fmtV(pt.v)} a ${Math.round(pt.p * 100)} %`}
            aria-valuenow={pt.v}
            aria-valuemin={0.1}
            aria-valuemax={10}
            className={`fill-studio-text stroke-accent cursor-grab ${FOCUS}`}
            strokeWidth={2}
            onPointerDown={(ev) => {
              if (!editable) return;
              ev.stopPropagation();
              if (ev.altKey) {
                canvia("Treu un punt de velocitat", (x) => treuPuntRampa(x, clip.id, i));
                return;
              }
              (ev.target as Element).setPointerCapture(ev.pointerId);
              setActiu(i);
            }}
            onPointerMove={(ev) => {
              if (actiu !== i) return;
              const p = punt(ev);
              canvia("Corba de velocitat", (x) => mouPuntRampa(x, clip.id, i, { p: p.p, v: p.v }), `rampa:${clip.id}`);
            }}
            onPointerUp={() => {
              setActiu(null);
              ed.tancaGrup();
            }}
            onKeyDown={(ev) => {
              if (!editable) return;
              const f = ev.shiftKey ? 1.5 : 1.1;
              let canvi: { p?: number; v?: number } | null = null;
              if (ev.key === "ArrowUp") canvi = { v: pt.v * f };
              else if (ev.key === "ArrowDown") canvi = { v: pt.v / f };
              else if (ev.key === "ArrowLeft") canvi = { p: pt.p - 0.01 };
              else if (ev.key === "ArrowRight") canvi = { p: pt.p + 0.01 };
              else if (ev.key === "Delete" || ev.key === "Backspace") {
                ev.preventDefault();
                ev.stopPropagation();
                canvia("Treu un punt de velocitat", (x) => treuPuntRampa(x, clip.id, i));
                return;
              }
              if (!canvi) return;
              ev.preventDefault();
              ev.stopPropagation();
              canvia("Corba de velocitat", (x) => mouPuntRampa(x, clip.id, i, canvi!), `rampa:${clip.id}`);
            }}
          />
        ))}
      </svg>
      <p className="text-[10px] text-studio-text-3">Doble clic per afegir un punt · Alt+clic o Supr per treure&apos;l · ↑↓ ajusten la velocitat</p>
    </div>
  );
}

function PanellVelocitat({ sel }: { sel: { clip: import("@/lib/altaveu/edicio").Clip | null } }) {
  const { ed, editable, limits } = useEditor();
  const c = sel.clip;
  if (!c || !esClipAmbTram(c)) return null;
  const clip = c;
  const rampa = clip.rampa && clip.rampa.length >= 2 ? (clip.rampa as PuntRampa[]) : null;
  const tram = clip.sortida - clip.entrada;
  const rang = rampa ? rangRampa(rampa) : null;
  const silencia = rang ? rang.max > RAMPA_AUDIO_MAX + 1e-6 || rang.min < RAMPA_AUDIO_MIN - 1e-6 : clip.velocitat > RAMPA_AUDIO_MAX || clip.velocitat < RAMPA_AUDIO_MIN;
  const revers = !!clip.revers;
  const reversMassaLlarg = tram > REVERS_MAX_TRAM;
  return (
    <div>
      <Seccio titol="Velocitat">
        <Fila etiqueta="Mode">
          <Segmentat
            label="Mode de velocitat"
            valor={rampa ? "rampa" : "constant"}
            opcions={[
              { id: "constant", nom: "Constant" },
              { id: "rampa", nom: "Rampa", title: "Corba de velocitat" },
            ]}
            onChange={(m) => {
              if (!editable) return;
              if (m === "rampa" && !rampa) ed.canvia("Rampa de velocitat", (x) => posaRampa(x, clip.id, [{ p: 0, v: clip.velocitat || 1 }, { p: 0.5, v: 0.5 }, { p: 1, v: clip.velocitat || 1 }]));
              if (m === "constant" && rampa) ed.canvia("Treu la rampa", (x) => posaRampa(x, clip.id, null));
            }}
          />
        </Fila>
        {!rampa && (
          <Fila etiqueta="Velocitat">
            <CampNumeric
              label="Velocitat"
              valor={clip.velocitat || 1}
              min={0.25}
              max={4}
              pas={0.05}
              decimals={2}
              unitat="×"
              disabled={!editable}
              onChange={(v) => ed.canvia("Velocitat", (x) => canviaVelocitat(x, clip.id, v, { limits }), `vel:${clip.id}`)}
              onFinal={() => ed.tancaGrup()}
              opcions={[0.5, 1, 1.5, 2].map((v) => ({ nom: `${v}×`, fes: () => ed.canvia("Velocitat", (x) => canviaVelocitat(x, clip.id, v, { limits })) }))}
            />
          </Fila>
        )}
        {rampa && (
          <>
            <EditorCorbaVelocitat clip={clip} />
            <div className="flex flex-wrap gap-2">
              {RAMPES_PREDEFINIDES.map((p) => (
                <BotoText key={p.id} disabled={!editable} onClick={() => ed.canvia(`Rampa: ${p.nom}`, (x) => aplicaRampaPredefinida(x, clip.id, p.id))}>
                  {p.nom}
                </BotoText>
              ))}
            </div>
          </>
        )}
        <Fila etiqueta="Durada">
          <span className="font-mono text-[11px] text-studio-text-2">
            {formatTC(duradaClip(clip), 2)} <span className="text-studio-text-3">· {formatTC(tram, 2)} de material</span>
          </span>
        </Fila>
        {silencia && clip.tipus !== "sequencia" && <Avis>Per sota de {RAMPA_AUDIO_MIN}× o per sobre de {RAMPA_AUDIO_MAX}× l&apos;àudio se silencia.</Avis>}
      </Seccio>
      <Seccio titol="Revers">
        <Fila etiqueta="Al revés">
          <Interruptor label="Reprodueix al revés" actiu={revers} disabled={!editable || (!revers && reversMassaLlarg)} onChange={(v) => ed.canvia(v ? "Revers" : "Treu el revers", (x) => alternaRevers(x, clip.id, v))} />
        </Fila>
        {!revers && reversMassaLlarg && <Avis>El revers es limita a {REVERS_MAX_TRAM} s de material: escurça el clip.</Avis>}
        {revers && <Avis>A la previsualització el revers es veu a salts i sense so; l&apos;exportació és fluida.</Avis>}
      </Seccio>
      {clip.tipus !== "sequencia" && (
        <Seccio titol="To de l'àudio" obert={false}>
          <Segmentat
            label="To de l'àudio"
            valor={clip.to ?? "atempo"}
            opcions={[
              { id: "atempo", nom: "Conserva", title: "Conserva el to (atempo)" },
              { id: "cap", nom: "Cinta", title: "El to canvia amb la velocitat" },
              { id: "rubberband", nom: "Alta qualitat", title: "Rubber Band si el servidor el té; si no, es conserva amb atempo" },
            ]}
            onChange={(v) => editable && ed.canvia("To de l'àudio", (x) => posaModeTo(x, clip.id, v))}
          />
        </Seccio>
      )}
    </div>
  );
}

export const PANELL_VELOCITAT: PanellInspector = {
  id: "p3.velocitat",
  nom: "Velocitat",
  ordre: 25,
  disponible: (s) => !s.multi && !!s.clip && (s.clip.tipus === "video" || s.clip.tipus === "audio" || s.clip.tipus === "sequencia"),
  Component: PanellVelocitat,
};
