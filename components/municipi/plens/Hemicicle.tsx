"use client";

/**
 * Hemicicle del ple: un seient per regidor, acolorit pel seu grup, de
 * l'esquerra (govern) a la dreta (oposició). L'alcalde/essa queda ressaltat.
 * Els seients `contorn` (regidors pendents d'assignar a un grup) es dibuixen
 * buits perquè no es confonguin amb cap grup.
 */

import { useMemo } from "react";

export interface Seient {
  id: string;
  nom: string;
  color: string;
  grup: string;
  alcalde: boolean;
  /** Seient buit amb contorn (p. ex. «sense grup») */
  contorn?: boolean;
}

const W = 320;
const H = 172;
const CX = W / 2;
const CY = 162;
const R_EXT = 150;

function filesPer(n: number): number {
  if (n <= 7) return 1;
  if (n <= 17) return 2;
  if (n <= 33) return 3;
  if (n <= 55) return 4;
  return 5;
}

interface Punt {
  x: number;
  y: number;
  angle: number;
  fila: number;
}

/** Posicions dels seients: files concèntriques, seients proporcionals al radi. */
function posicions(n: number): { punts: Punt[]; r: number } {
  if (n <= 0) return { punts: [], r: 0 };
  const files = filesPer(n);
  const rInt = files === 1 ? R_EXT * 0.78 : R_EXT * (files <= 2 ? 0.62 : 0.46);
  const radis = Array.from({ length: files }, (_, i) => (files === 1 ? R_EXT * 0.86 : rInt + ((R_EXT - rInt) * i) / (files - 1)));
  const suma = radis.reduce((a, b) => a + b, 0);
  const perFila = radis.map((r) => Math.max(1, Math.round((n * r) / suma)));
  // Ajusta l'arrodoniment a la fila exterior
  let dif = n - perFila.reduce((a, b) => a + b, 0);
  for (let i = files - 1; dif !== 0; i = (i - 1 + files) % files) {
    if (dif > 0) {
      perFila[i]++;
      dif--;
    } else if (perFila[i] > 1) {
      perFila[i]--;
      dif++;
    }
  }
  const punts: Punt[] = [];
  radis.forEach((r, fila) => {
    const k = perFila[fila];
    for (let j = 0; j < k; j++) {
      const angle = k === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (k - 1);
      punts.push({ x: CX + r * Math.cos(angle), y: CY - r * Math.sin(angle), angle, fila });
    }
  });
  // Esquerra → dreta (i de dins a fora en cas d'empat) perquè cada grup quedi en una falca
  punts.sort((a, b) => b.angle - a.angle || a.fila - b.fila);
  const gapFila = files > 1 ? (R_EXT - rInt) / (files - 1) : 40;
  const kInt = perFila[0];
  const arcInt = kInt > 1 ? (Math.PI * radis[0]) / (kInt - 1) : 40;
  const r = Math.min(13, gapFila * 0.42, arcInt * 0.42);
  return { punts, r };
}

export function Hemicicle({
  seients,
  majoria,
  className = "",
  etiqueta,
}: {
  seients: Seient[];
  majoria: number;
  className?: string;
  /** Context per a l'etiqueta accessible (p. ex. "a data 15 de març del 2024") */
  etiqueta?: string;
}) {
  const { punts, r } = useMemo(() => posicions(seients.length), [seients.length]);
  const resum = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of seients) m.set(s.grup, (m.get(s.grup) ?? 0) + 1);
    return Array.from(m.entries())
      .map(([g, n]) => `${g}: ${n}`)
      .join(", ");
  }, [seients]);

  return (
    <figure className={className}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Hemicicle de ${seients.length} regidors${etiqueta ? ` ${etiqueta}` : ""}. ${resum}. Majoria absoluta: ${majoria}.`}
        className="w-full h-auto max-w-[420px] mx-auto block overflow-visible"
      >
        {/* Línia de majoria (centre de l'hemicicle) */}
        <line x1={CX} y1={CY - R_EXT - 10} x2={CX} y2={CY + 4} stroke="#9AAABB" strokeWidth={1} strokeDasharray="3 3" aria-hidden />
        {punts.map((p, i) => {
          const s = seients[i];
          if (!s) return null;
          return (
            <g key={s.id}>
              <title>{`${s.nom} · ${s.grup}${s.alcalde ? " · Alcaldia" : ""}`}</title>
              {s.alcalde && <circle cx={p.x} cy={p.y} r={r + 3.5} fill="none" stroke="#0D1B2A" strokeWidth={1.75} />}
              {s.contorn ? (
                <circle cx={p.x} cy={p.y} r={r - 0.75} fill="#ffffff" stroke={s.color} strokeWidth={1.5} strokeDasharray="2.5 2" />
              ) : (
                <circle cx={p.x} cy={p.y} r={r} fill={s.color} stroke="#ffffff" strokeWidth={1} />
              )}
            </g>
          );
        })}
        <text x={CX} y={CY - 18} textAnchor="middle" className="fill-text-primary" style={{ fontSize: 30, fontWeight: 700 }}>
          {seients.length}
        </text>
        <text x={CX} y={CY - 2} textAnchor="middle" className="fill-text-secondary" style={{ fontSize: 10, fontWeight: 600, letterSpacing: 1.2 }}>
          {seients.length === 1 ? "REGIDOR" : "REGIDORS"}
        </text>
      </svg>
    </figure>
  );
}
