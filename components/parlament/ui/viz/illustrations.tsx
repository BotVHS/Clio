/**
 * Il·lustracions SVG (línia fina, to sobri) per als estats buits de les
 * visualitzacions parlamentàries, i skeletons específics (fila d'iniciativa,
 * targeta de sessió, pista de vídeo, setmana d'agenda).
 */

import { EmptyState } from "../states";

export type IlCasu = "iniciatives" | "agenda" | "sessio" | "video" | "sync" | "comissio" | "cerca" | "tramits";

const S = { stroke: "#9AAABB", fill: "none", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const ACC = "#0f4c81";

/** Il·lustració d'estat buit (120×88). Decorativa. */
export function Illustration({ cas, className = "" }: { cas: IlCasu; className?: string }) {
  return (
    <svg width="120" height="88" viewBox="0 0 120 88" aria-hidden className={className}>
      <ellipse cx="60" cy="80" rx="44" ry="4" fill="#E8EDF3" />
      {cas === "iniciatives" && (
        <g>
          <rect x="30" y="14" width="52" height="62" rx="6" fill="#fff" {...S} />
          <rect x="38" y="8" width="52" height="62" rx="6" fill="#fff" {...S} />
          <path d="M47 24h26M47 32h34M47 40h20" {...S} />
          <rect x="47" y="50" width="16" height="8" rx="4" fill={ACC} opacity="0.15" />
          <circle cx="92" cy="58" r="12" fill="#fff" {...S} stroke={ACC} />
          <path d="M101 67l7 7" {...S} stroke={ACC} strokeWidth={2} />
        </g>
      )}
      {cas === "tramits" && (
        <g>
          <path d="M18 44h84" {...S} strokeDasharray="3 4" />
          <circle cx="24" cy="44" r="7" fill={ACC} />
          <path d="M21 44l2 2 4-4" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinecap="round" />
          <circle cx="60" cy="44" r="8" fill="#fff" stroke={ACC} strokeWidth={2} />
          <circle cx="60" cy="44" r="3" fill={ACC} />
          <circle cx="96" cy="44" r="6" fill="#fff" {...S} />
          <rect x="44" y="18" width="32" height="12" rx="6" fill="#fff" {...S} />
          <path d="M52 24h16" {...S} />
        </g>
      )}
      {cas === "agenda" && (
        <g>
          <rect x="24" y="14" width="72" height="60" rx="8" fill="#fff" {...S} />
          <path d="M24 30h72M40 9v10M80 9v10" {...S} />
          {[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => <rect key={`${c}-${r}`} x={33 + c * 15} y={37 + r * 11} width="9" height="6" rx="2" fill={c === 2 && r === 1 ? ACC : "#E8EDF3"} />))}
        </g>
      )}
      {cas === "sessio" && (
        <g>
          <path d="M24 66a36 36 0 0172 0" {...S} />
          <path d="M36 66a24 24 0 0148 0" {...S} />
          {[-60, -30, 0, 30, 60].map((a, i) => {
            const rad = ((a - 90) * Math.PI) / 180;
            return <circle key={a} cx={60 + Math.cos(rad) * 30} cy={66 + Math.sin(rad) * 30} r="3.5" fill={i === 2 ? ACC : "#C9D3DE"} />;
          })}
          <rect x="52" y="58" width="16" height="10" rx="2" fill="#fff" {...S} />
        </g>
      )}
      {cas === "video" && (
        <g>
          <rect x="20" y="14" width="80" height="48" rx="8" fill="#fff" {...S} />
          <path d="M55 30v16l13-8z" fill={ACC} opacity="0.85" />
          <rect x="20" y="68" width="80" height="5" rx="2.5" fill="#E8EDF3" />
          <rect x="20" y="68" width="22" height="5" rx="2.5" fill={ACC} opacity="0.5" />
          <rect x="46" y="68" width="12" height="5" rx="2.5" fill="#C9D3DE" />
        </g>
      )}
      {cas === "sync" && (
        <g>
          <rect x="22" y="18" width="34" height="44" rx="6" fill="#fff" {...S} />
          <rect x="64" y="18" width="34" height="44" rx="6" fill="#fff" {...S} />
          <path d="M30 30h18M30 38h14M72 30h18M72 38h12" {...S} />
          <path d="M50 70c6 4 14 4 20 0M66 66l4 4-5 2" {...S} stroke={ACC} />
        </g>
      )}
      {cas === "comissio" && (
        <g>
          <rect x="22" y="44" width="76" height="22" rx="6" fill="#fff" {...S} />
          {[34, 50, 66, 82].map((x, i) => (
            <g key={x}>
              <circle cx={x + 2} cy="30" r="7" fill={i === 1 ? ACC : "#fff"} {...(i === 1 ? {} : S)} />
              <path d={`M${x - 6} 44a8 8 0 0116 0`} {...S} />
            </g>
          ))}
        </g>
      )}
      {cas === "cerca" && (
        <g>
          <circle cx="54" cy="40" r="20" fill="#fff" {...S} />
          <path d="M69 55l14 14" {...S} strokeWidth={2.5} />
          <path d="M46 40h16" {...S} stroke={ACC} />
        </g>
      )}
    </svg>
  );
}

/** Estat buit amb il·lustració (embolcalla `EmptyState` de la capa de disseny). */
export function VizEmptyState({
  cas,
  ...rest
}: { cas: IlCasu } & Omit<React.ComponentProps<typeof EmptyState>, "icon" | "illustration">) {
  return <EmptyState illustration={<Illustration cas={cas} className={rest.compact ? "scale-[0.8] -my-6" : ""} />} {...rest} />;
}
