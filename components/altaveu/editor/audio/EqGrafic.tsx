"use client";

/**
 * D2 — EQ paramètric gràfic: corba de resposta (la mateixa fórmula RBJ que
 * el render i la previsualització, lib/altaveu/audio/biquad.ts) i nanses
 * arrossegables per banda (x = freqüència, y = guany; roda o Maj+↑/↓ = Q).
 * Teclat: ←/→ freqüència, ↑/↓ guany.
 */

import { useMemo, useRef, useState } from "react";
import { bandesEq, EQ_FREQS_DEFECTE, EQ_PASSA_ALTS_OFF, EQ_PASSA_BAIXOS_OFF, freqsLog, respostaDb } from "@/lib/altaveu/audio/biquad";
import type { ValorParam } from "@/lib/altaveu/edicio";
import { CampNumeric, FOCUS, Fila, Segmentat } from "../ui";

const W = 300;
const H = 120;
const GMAX = 18;
const FMIN = 20;
const FMAX = 20000;

const xDeF = (f: number) => (Math.log10(f / FMIN) / Math.log10(FMAX / FMIN)) * W;
const fDeX = (x: number) => FMIN * Math.pow(FMAX / FMIN, Math.min(1, Math.max(0, x / W)));
const yDeG = (g: number) => H / 2 - (g / GMAX) * (H / 2 - 6);
const gDeY = (y: number) => ((H / 2 - y) / (H / 2 - 6)) * GMAX;

type IdNansa = "passaAlts" | "1" | "2" | "3" | "4" | "passaBaixos";
const NANSES: IdNansa[] = ["passaAlts", "1", "2", "3", "4", "passaBaixos"];
const NOM: Record<IdNansa, string> = { passaAlts: "Passa-alts", "1": "Banda 1", "2": "Banda 2", "3": "Banda 3", "4": "Banda 4", passaBaixos: "Passa-baixos" };

const num = (p: Record<string, ValorParam>, k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
const r = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

function posicio(p: Record<string, ValorParam>, id: IdNansa): { f: number; g: number } {
  if (id === "passaAlts") return { f: num(p, "passaAlts", EQ_PASSA_ALTS_OFF), g: 0 };
  if (id === "passaBaixos") return { f: num(p, "passaBaixos", EQ_PASSA_BAIXOS_OFF), g: 0 };
  return { f: num(p, `f${id}`, EQ_FREQS_DEFECTE[Number(id) - 1]), g: num(p, `g${id}`, 0) };
}

function textF(f: number): string {
  return f >= 1000 ? `${r(f / 1000, f >= 10000 ? 0 : 1).toString().replace(".", ",")} k` : `${Math.round(f)}`;
}

export function EqGrafic({ params, onChange, onFinal, disabled }: { params: Record<string, ValorParam>; onChange: (p: Record<string, ValorParam>) => void; onFinal?: () => void; disabled?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const [sel, setSel] = useState<IdNansa>("2");
  const fs = useMemo(() => freqsLog(160), []);
  const corba = useMemo(() => {
    const db = respostaDb(bandesEq(params), fs);
    return fs.map((f, i) => `${i ? "L" : "M"}${xDeF(f).toFixed(1)},${yDeG(Math.max(-GMAX, Math.min(GMAX, db[i]))).toFixed(1)}`).join(" ");
  }, [params, fs]);

  const mou = (id: IdNansa, f: number, g: number) => {
    if (id === "passaAlts") return onChange({ passaAlts: Math.round(Math.min(400, Math.max(20, f))) });
    if (id === "passaBaixos") return onChange({ passaBaixos: Math.round(Math.min(20000, Math.max(1000, f))) });
    onChange({ [`f${id}`]: Math.round(Math.min(20000, Math.max(20, f))), [`g${id}`]: r(Math.min(24, Math.max(-24, g))) });
  };
  const q = (id: IdNansa, factor: number) => {
    if (id === "passaAlts" || id === "passaBaixos") return;
    onChange({ [`q${id}`]: r(Math.min(10, Math.max(0.1, num(params, `q${id}`, 1) * factor)), 2) });
  };

  const arrossega = (id: IdNansa) => (ev: React.PointerEvent) => {
    if (disabled) return;
    ev.preventDefault();
    setSel(id);
    const el = svg.current;
    if (!el) return;
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    const rect = el.getBoundingClientRect();
    const mov = (e: PointerEvent) => {
      const x = ((e.clientX - rect.left) / rect.width) * W;
      const y = ((e.clientY - rect.top) / rect.height) * H;
      mou(id, fDeX(x), gDeY(y));
    };
    const fi = () => {
      window.removeEventListener("pointermove", mov);
      window.removeEventListener("pointerup", fi);
      onFinal?.();
    };
    window.addEventListener("pointermove", mov);
    window.addEventListener("pointerup", fi);
  };

  const tecla = (id: IdNansa) => (ev: React.KeyboardEvent) => {
    const { f, g } = posicio(params, id);
    const k = ev.key;
    if (k === "ArrowLeft" || k === "ArrowRight") mou(id, f * (k === "ArrowRight" ? 1.06 : 1 / 1.06), g);
    else if ((k === "ArrowUp" || k === "ArrowDown") && ev.shiftKey) q(id, k === "ArrowUp" ? 1.15 : 1 / 1.15);
    else if (k === "ArrowUp" || k === "ArrowDown") mou(id, f, g + (k === "ArrowUp" ? 0.5 : -0.5));
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  const s = posicio(params, sel);
  const esBanda = sel !== "passaAlts" && sel !== "passaBaixos";
  return (
    <div className="space-y-6">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full h-[120px] bg-studio-0 rounded-[4px] touch-none select-none" role="group" aria-label="EQ paramètric">
        {[100, 1000, 10000].map((f) => (
          <g key={f}>
            <line x1={xDeF(f)} x2={xDeF(f)} y1={0} y2={H} stroke="#2E2E2E" strokeWidth={1} />
            <text x={xDeF(f) + 2} y={H - 3} fontSize={8} fill="#858585" className="font-mono">
              {textF(f)}
            </text>
          </g>
        ))}
        {[-12, 0, 12].map((g) => (
          <line key={g} x1={0} x2={W} y1={yDeG(g)} y2={yDeG(g)} stroke={g === 0 ? "#3D3D3D" : "#2E2E2E"} strokeWidth={1} />
        ))}
        <path d={corba} fill="none" stroke="#4C8BD9" strokeWidth={1.5} />
        {NANSES.map((id) => {
          const p = posicio(params, id);
          const off = (id === "passaAlts" && p.f <= EQ_PASSA_ALTS_OFF + 0.5) || (id === "passaBaixos" && p.f >= EQ_PASSA_BAIXOS_OFF - 0.5);
          return (
            <circle
              key={id}
              cx={xDeF(p.f)}
              cy={yDeG(p.g)}
              r={sel === id ? 6 : 5}
              tabIndex={disabled ? -1 : 0}
              role="slider"
              aria-label={NOM[id]}
              aria-valuemin={20}
              aria-valuemax={20000}
              aria-valuenow={Math.round(p.f)}
              aria-valuetext={`${Math.round(p.f)} Hz${id === "passaAlts" || id === "passaBaixos" ? "" : `, ${r(p.g)} dB`}`}
              onPointerDown={arrossega(id)}
              onFocus={() => setSel(id)}
              onKeyDown={tecla(id)}
              onKeyUp={() => onFinal?.()}
              onWheel={(ev) => {
                if (disabled) return;
                q(id, ev.deltaY < 0 ? 1.1 : 1 / 1.1);
              }}
              className={`cursor-grab ${FOCUS}`}
              fill={sel === id ? "#4C8BD9" : off ? "#5C5C5C" : "#E6E6E6"}
              stroke="#141414"
              strokeWidth={1}
            />
          );
        })}
      </svg>
      <div className="flex items-center gap-6 font-mono text-[11px] text-studio-text-2">
        <span className="text-studio-text">{NOM[sel]}</span>
        <span>{textF(s.f)} Hz</span>
        {esBanda && <span>{r(s.g).toString().replace(".", ",")} dB</span>}
        {esBanda && <span>Q {r(num(params, `q${sel}`, 1), 2).toString().replace(".", ",")}</span>}
      </div>
      {esBanda && (
        <Fila etiqueta="Q">
          <CampNumeric label={`Q de la ${NOM[sel]}`} valor={num(params, `q${sel}`, 1)} min={0.1} max={10} pas={0.05} decimals={2} onChange={(v) => onChange({ [`q${sel}`]: v })} onFinal={onFinal} disabled={disabled} />
        </Fila>
      )}
      {(sel === "1" || sel === "4") && (
        <Fila etiqueta="Tipus">
          <Segmentat
            label={`Tipus de la ${NOM[sel]}`}
            valor={params[`t${sel}`] === "prestatge" ? "prestatge" : "campana"}
            opcions={[
              { id: "campana", nom: "Campana" },
              { id: "prestatge", nom: sel === "1" ? "Prestatge greus" : "Prestatge aguts" },
            ]}
            onChange={(v) => {
              onChange({ [`t${sel}`]: v });
              onFinal?.();
            }}
          />
        </Fila>
      )}
    </div>
  );
}
