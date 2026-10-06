"use client";

/**
 * Hemicicle (SVG) del Parlament, barra d'escons i llegenda per grup.
 *
 * Els escons es reparteixen en files concèntriques (proporcionals al radi) i
 * s'assignen als grups per angle, d'esquerra a dreta, de manera que cada grup
 * ocupa una falca. Una línia radial marca on s'assoleix la majoria absoluta.
 * Cada grup és focusable: en passar-hi el ratolí o el focus, el centre de
 * l'hemicicle en mostra els escons i el percentatge.
 */

import { useId, useMemo, useState } from "react";
import { Star } from "lucide-react";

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

const W = 400;
const R_EXT = 180;
const CX = W / 2;
const PAD_TOP = 34;
const CY = PAD_TOP + R_EXT;
const H = CY + 8;

function filesPer(n: number): number {
  if (n <= 7) return 1;
  if (n <= 17) return 2;
  if (n <= 33) return 3;
  if (n <= 55) return 4;
  if (n <= 90) return 5;
  if (n <= 160) return 7;
  return 9;
}

/** Posicions dels `n` escons en un semicercle de radi 1 (centre a l'origen, y cap amunt). */
export function posicionsHemicicle(n: number): { seients: Seient[]; radiSeient: number; radiInterior: number } {
  if (n <= 0) return { seients: [], radiSeient: 0, radiInterior: 0 };
  const files = filesPer(n);
  const r0 = files === 1 ? 0.8 : files <= 2 ? 0.6 : files <= 4 ? 0.5 : 0.42;
  const radis = Array.from({ length: files }, (_, i) => (files === 1 ? r0 : r0 + ((1 - r0) * i) / (files - 1)));
  const suma = radis.reduce((a, b) => a + b, 0);
  const perFila = radis.map((r) => Math.max(1, Math.round((n * r) / suma)));
  // Ajust de l'arrodoniment, començant per la fila exterior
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
  // Esquerra → dreta (i de dins a fora en cas d'empat): cada grup queda en una falca
  seients.sort((a, b) => b.angle - a.angle || a.r - b.r);
  const separacioFiles = files === 1 ? 0.3 : (1 - r0) / (files - 1);
  const arcMin = Math.min(...radis.map((r, i) => (perFila[i] > 1 ? (Math.PI * r) / (perFila[i] - 1) : 1)));
  const radiSeient = Math.min(separacioFiles, arcMin) * 0.4;
  return { seients, radiSeient, radiInterior: r0 };
}

const pct = (v: number, total: number) => (total > 0 ? ((v / total) * 100).toLocaleString("ca-ES", { maximumFractionDigits: 1 }) : "0");

export function Hemicicle({
  sectors,
  total,
  onSelect,
  seleccionat,
  compact,
  className = "",
}: {
  sectors: SectorHemicicle[];
  total: number;
  onSelect?: (key: string | null) => void;
  seleccionat?: string | null;
  /** Versió reduïda (resum d'Inici): sense línia de majoria etiquetada ni focus per grup */
  compact?: boolean;
  className?: string;
}) {
  const uid = useId();
  const [actiu, setActiu] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const { seients, radiSeient, radiInterior } = useMemo(() => posicionsHemicicle(total), [total]);

  const perSector = useMemo(() => {
    const out: Array<{ sector: SectorHemicicle | null; seients: Seient[] }> = [];
    let i = 0;
    for (const sector of sectors) {
      const llista: Seient[] = [];
      for (let k = 0; k < sector.escons && i < seients.length; k++) llista.push(seients[i++]);
      out.push({ sector, seients: llista });
    }
    if (i < seients.length) out.push({ sector: null, seients: seients.slice(i) });
    return out;
  }, [sectors, seients]);

  const majoria = Math.floor(total / 2) + 1;
  // Angle de la línia de majoria: entre l'escó «majoria» i el següent (ordre esquerra → dreta)
  const angleMajoria =
    seients.length >= majoria
      ? (seients[majoria - 1].angle + (seients[majoria]?.angle ?? seients[majoria - 1].angle)) / 2
      : Math.PI / 2;

  const destacat = actiu ?? seleccionat ?? null;
  const sectorDestacat = destacat ? sectors.find((s) => s.key === destacat) ?? null : null;
  const px = (v: number) => v * R_EXT;
  const rs = px(radiSeient);
  const interactiu = !!onSelect && !compact;

  const linia = (r: number) => ({ x: CX + px(r) * Math.cos(angleMajoria), y: CY - px(r) * Math.sin(angleMajoria) });
  const l0 = linia(radiInterior - radiSeient * 2.2);
  const l1 = linia(1 + radiSeient * 1.7);

  return (
    <figure className={`w-full ${className}`}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`w-full h-auto ${compact ? "max-h-[180px]" : "max-h-[300px]"} mx-auto block`}
        role={interactiu ? "group" : "img"}
        aria-label={`Hemicicle de ${total} escons. ${sectors.map((s) => `${s.label}: ${s.escons}`).join(", ")}. Majoria absoluta: ${majoria}.`}
        onMouseLeave={() => setActiu(null)}
      >
        {/* Línia de majoria absoluta */}
        {total > 1 && (
          <g aria-hidden>
            <line x1={l0.x} y1={l0.y} x2={l1.x} y2={l1.y} stroke="#0D1B2A" strokeOpacity={0.55} strokeWidth={1.25} strokeDasharray="3 3" />
            {!compact && (
              <text x={l1.x} y={l1.y - 6} textAnchor="middle" fill="#6B7A8D" style={{ fontSize: 10, fontWeight: 600, letterSpacing: 0.3 }}>
                Majoria · {majoria}
              </text>
            )}
          </g>
        )}

        {perSector.map(({ sector, seients: llista }, gi) => {
          const key = sector?.key ?? `__buit-${gi}`;
          const apagat = !!destacat && sector?.key !== destacat;
          const focusat = focus === key;
          const props =
            interactiu && sector
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": `${sector.nom}: ${sector.escons} escons (${pct(sector.escons, total)} %)`,
                  "aria-pressed": seleccionat === sector.key,
                  onClick: () => onSelect?.(seleccionat === sector.key ? null : sector.key),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect?.(seleccionat === sector.key ? null : sector.key);
                    }
                  },
                  onFocus: () => { setFocus(key); setActiu(sector.key); },
                  onBlur: () => { setFocus(null); setActiu(null); },
                  onMouseEnter: () => setActiu(sector.key),
                  className: "cursor-pointer focus-visible:outline-none",
                }
              : { onMouseEnter: () => sector && !compact && setActiu(sector.key) };
          return (
            <g key={key} {...props}>
              {llista.map((s, i) => (
                <circle
                  key={i}
                  cx={CX + px(s.x)}
                  cy={CY - px(s.y)}
                  r={rs}
                  fill={sector?.color ?? "#E2E8F0"}
                  stroke={focusat ? "#0D1B2A" : sector ? "rgba(255,255,255,0.9)" : "#CBD5E1"}
                  strokeWidth={focusat ? 1.6 : 0.8}
                  opacity={apagat ? 0.18 : 1}
                  className="transition-opacity duration-150 motion-reduce:transition-none"
                />
              ))}
              {!interactiu && sector && <title>{`${sector.nom}: ${sector.escons} escons`}</title>}
            </g>
          );
        })}

        {/* Lectura central */}
        <g aria-hidden>
          {sectorDestacat ? (
            <>
              <text x={CX} y={CY - (compact ? 22 : 30)} textAnchor="middle" fill="#0D1B2A" style={{ fontSize: compact ? 30 : 36, fontWeight: 700, letterSpacing: -1 }}>
                {sectorDestacat.escons}
              </text>
              <text x={CX} y={CY - (compact ? 6 : 10)} textAnchor="middle" fill="#0D1B2A" style={{ fontSize: compact ? 11 : 12, fontWeight: 600 }}>
                {sectorDestacat.label.length > 18 ? `${sectorDestacat.label.slice(0, 17)}…` : sectorDestacat.label} · {pct(sectorDestacat.escons, total)} %
              </text>
            </>
          ) : (
            <>
              <text x={CX} y={CY - (compact ? 22 : 30)} textAnchor="middle" fill="#0D1B2A" style={{ fontSize: compact ? 30 : 36, fontWeight: 700, letterSpacing: -1 }}>
                {total}
              </text>
              <text x={CX} y={CY - (compact ? 6 : 10)} textAnchor="middle" fill="#6B7A8D" style={{ fontSize: compact ? 11 : 12, fontWeight: 500 }}>
                escons
              </text>
            </>
          )}
        </g>
      </svg>
      {interactiu && (
        <p className="sr-only" aria-live="polite" id={`${uid}-viu`}>
          {sectorDestacat ? `${sectorDestacat.nom}: ${sectorDestacat.escons} escons, ${pct(sectorDestacat.escons, total)} %` : ""}
        </p>
      )}
    </figure>
  );
}

/** Barra horitzontal apilada amb la marca de la majoria absoluta. */
export function BarraEscons({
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
  if (total <= 0) return null;
  const majoria = Math.floor(total / 2) + 1;
  return (
    <div className="pt-16">
      <div className="relative">
        <span
          className="absolute -top-[16px] text-[10px] font-semibold text-text-secondary whitespace-nowrap -translate-x-1/2"
          style={{ left: `${(majoria / total) * 100}%` }}
          aria-hidden
        >
          {majoria}
        </span>
        <div className="flex h-[10px] w-full overflow-hidden rounded-full bg-slate-100">
          {sectors.filter((s) => s.escons > 0).map((s) => (
            <button
              key={s.key}
              type="button"
              title={`${s.nom}: ${s.escons} escons (${pct(s.escons, total)} %)`}
              aria-label={`${s.nom}: ${s.escons} escons`}
              aria-pressed={onSelect ? seleccionat === s.key : undefined}
              tabIndex={onSelect ? 0 : -1}
              onClick={onSelect ? () => onSelect(seleccionat === s.key ? null : s.key) : undefined}
              style={{ width: `${(s.escons / total) * 100}%`, background: s.color, opacity: seleccionat && seleccionat !== s.key ? 0.25 : 1 }}
              className="h-full border-r-2 border-white last:border-r-0 transition-opacity motion-reduce:transition-none focus-visible:outline-offset-1"
            />
          ))}
        </div>
        <span
          className="absolute -top-[3px] -bottom-[3px] w-[2px] bg-text-primary rounded-full"
          style={{ left: `calc(${(majoria / total) * 100}% - 1px)` }}
          title={`Majoria absoluta: ${majoria}`}
          aria-hidden
        />
      </div>
      <p className="sr-only">La majoria absoluta és de {majoria} escons de {total}.</p>
    </div>
  );
}

/**
 * Llegenda dels grups: color, sigles, nom complet, escons i percentatge.
 * Cada fila filtra pel grup (aria-pressed).
 */
export function LlegendaEscons({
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
  return (
    <ul className="divide-y divide-border">
      {sectors.map((s) => {
        const on = seleccionat === s.key;
        const apagat = !!seleccionat && !on;
        const contingut = (
          <>
            <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ background: s.color }} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-5 text-[13px] font-semibold text-text-primary">
                <span className="truncate">{s.label}</span>
                {s.propi && <Star size={11} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
              </span>
            </span>
            <span className="w-[56px] hidden sm:block" aria-hidden>
              <span className="block h-[4px] rounded-full bg-slate-100 overflow-hidden">
                <span className="block h-full rounded-full" style={{ width: `${total ? (s.escons / total) * 100 : 0}%`, background: s.color }} />
              </span>
            </span>
            <span className="w-[28px] text-right text-[13px] font-semibold text-text-primary tabular-nums">{s.escons}</span>
            <span className="w-[44px] text-right text-[11px] text-text-secondary tabular-nums">{pct(s.escons, total)} %</span>
          </>
        );
        return (
          <li key={s.key} className={`transition-opacity motion-reduce:transition-none ${apagat ? "opacity-45" : ""}`}>
            {onSelect ? (
              <button
                type="button"
                aria-pressed={on}
                title={s.nom}
                onClick={() => onSelect(on ? null : s.key)}
                className={`w-full flex items-center gap-10 px-8 min-h-[36px] rounded-small text-left transition-colors ${on ? "bg-brand-light" : "hover:bg-slate-50"}`}
              >
                {contingut}
              </button>
            ) : (
              <div className="flex items-center gap-10 px-8 min-h-[32px]" title={s.nom}>{contingut}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
