"use client";

/**
 * Hemicicle (SVG) i barra d'escons per grup. Els escons es reparteixen per
 * files concèntriques proporcionalment al radi i s'assignen als grups per angle
 * (d'esquerra a dreta), de manera que cada grup ocupa un sector.
 */

import { useMemo } from "react";

export interface SectorHemicicle {
  key: string;
  label: string;
  nom: string;
  color: string;
  escons: number;
  propi?: boolean;
}

interface Seient {
  x: number;
  y: number;
  angle: number;
  r: number;
}

/** Posicions dels `n` escons en un semicercle de radi 1 (centre a l'origen, y cap amunt). */
export function posicionsHemicicle(n: number): { seients: Seient[]; radiSeient: number } {
  if (n <= 0) return { seients: [], radiSeient: 0 };
  const files = Math.min(12, Math.max(n < 12 ? 1 : 2, Math.round(Math.sqrt(n) / 2)));
  const r0 = files === 1 ? 0.75 : 0.38;
  const radis = Array.from({ length: files }, (_, i) => (files === 1 ? r0 : r0 + ((1 - r0) * i) / (files - 1)));
  const suma = radis.reduce((a, b) => a + b, 0);
  const perFila = radis.map((r) => Math.max(1, Math.round((n * r) / suma)));
  // Ajust de l'arrodoniment a la fila exterior (o la que en tingui prou)
  let dif = n - perFila.reduce((a, b) => a + b, 0);
  for (let i = files - 1; dif !== 0; i = (i - 1 + files) % files) {
    if (dif > 0) { perFila[i]++; dif--; }
    else if (perFila[i] > 1) { perFila[i]--; dif++; }
  }
  const seients: Seient[] = [];
  radis.forEach((r, i) => {
    const k = perFila[i];
    for (let j = 0; j < k; j++) {
      const angle = k === 1 ? Math.PI / 2 : Math.PI * (1 - j / (k - 1));
      seients.push({ x: r * Math.cos(angle), y: r * Math.sin(angle), angle, r });
    }
  });
  seients.sort((a, b) => b.angle - a.angle || a.r - b.r);
  const separacioFiles = files === 1 ? 0.3 : (1 - r0) / (files - 1);
  const arcMin = Math.min(...radis.map((r, i) => (perFila[i] > 1 ? (Math.PI * r) / (perFila[i] - 1) : 1)));
  const radiSeient = Math.min(separacioFiles, arcMin) * 0.42;
  return { seients, radiSeient };
}

export function Hemicicle({
  sectors,
  total,
  onSelect,
  seleccionat,
}: {
  sectors: SectorHemicicle[];
  total: number;
  onSelect?: (key: string | null) => void;
  seleccionat?: string | null;
}) {
  const { seients, radiSeient } = useMemo(() => posicionsHemicicle(total), [total]);
  const assignats = useMemo(() => {
    const out: Array<{ s: Seient; sector: SectorHemicicle | null }> = [];
    let i = 0;
    for (const sector of sectors) {
      for (let k = 0; k < sector.escons && i < seients.length; k++) out.push({ s: seients[i++], sector });
    }
    while (i < seients.length) out.push({ s: seients[i++], sector: null });
    return out;
  }, [sectors, seients]);

  const majoria = Math.floor(total / 2) + 1;
  const pad = radiSeient + 0.02;

  return (
    <figure className="w-full">
      <svg
        viewBox={`${-1 - pad} ${-pad} ${2 + 2 * pad} ${1 + 2 * pad}`}
        className="w-full h-auto max-h-[260px]"
        role="img"
        aria-label={`Hemicicle: ${sectors.map((s) => `${s.label} ${s.escons}`).join(", ")}`}
      >
        <g transform="scale(1,-1) translate(0,-1)">
          {assignats.map(({ s, sector }, i) => {
            const apagat = seleccionat && sector?.key !== seleccionat;
            return (
              <circle
                key={i}
                cx={s.x}
                cy={s.y}
                r={radiSeient}
                fill={sector?.color ?? "#e2e8f0"}
                opacity={apagat ? 0.18 : 1}
                className={onSelect && sector ? "cursor-pointer transition-opacity" : "transition-opacity"}
                onClick={onSelect && sector ? () => onSelect(seleccionat === sector.key ? null : sector.key) : undefined}
              >
                <title>{sector ? `${sector.nom}: ${sector.escons} escons` : "Escó sense grup"}</title>
              </circle>
            );
          })}
        </g>
        <text x={0} y={0.86} textAnchor="middle" className="fill-slate-800" style={{ fontSize: 0.2, fontWeight: 700 }}>
          {total}
        </text>
        <text x={0} y={0.98} textAnchor="middle" className="fill-slate-500" style={{ fontSize: 0.07 }}>
          majoria absoluta: {majoria}
        </text>
      </svg>
    </figure>
  );
}

/** Barra horitzontal apilada amb la marca de la majoria absoluta. */
export function BarraEscons({ sectors, total, onSelect, seleccionat }: { sectors: SectorHemicicle[]; total: number; onSelect?: (key: string | null) => void; seleccionat?: string | null }) {
  if (total <= 0) return null;
  const majoria = Math.floor(total / 2) + 1;
  return (
    <div className="space-y-6">
      <div className="relative">
        <div className="flex h-[14px] w-full overflow-hidden rounded-pill bg-slate-100">
          {sectors.filter((s) => s.escons > 0).map((s) => (
            <button
              key={s.key}
              type="button"
              title={`${s.nom}: ${s.escons} escons (${Math.round((s.escons / total) * 100)}%)`}
              aria-label={`${s.nom}: ${s.escons} escons`}
              onClick={onSelect ? () => onSelect(seleccionat === s.key ? null : s.key) : undefined}
              style={{ width: `${(s.escons / total) * 100}%`, background: s.color, opacity: seleccionat && seleccionat !== s.key ? 0.25 : 1 }}
              className="h-full border-r border-white/70 last:border-r-0 transition-opacity"
            />
          ))}
        </div>
        <span
          className="absolute -top-[3px] -bottom-[3px] w-[2px] bg-slate-800 rounded"
          style={{ left: `calc(${(majoria / total) * 100}% - 1px)` }}
          title={`Majoria absoluta: ${majoria}`}
          aria-hidden
        />
      </div>
      <p className="text-[11px] text-text-tertiary">
        La línia marca la majoria absoluta ({majoria} de {total} escons).
      </p>
    </div>
  );
}
