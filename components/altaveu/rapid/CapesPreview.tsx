"use client";

/**
 * Previsualització HTML dels subtítols i del ganxo sobre la guia de retall del
 * modal ràpid. Mides relatives al costat curt del quadre (com el render:
 * vegeu escalaFormat a lib/altaveu.ts), de manera que el que es veu aquí
 * s'acosta al vídeo exportat.
 */

import { memo } from "react";
import {
  ESTIL_GANXO,
  FONTS,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  paraulaActiva,
  posicioGanxoDefecte,
  type EstilText,
  type FormatClip,
  type LiniaSubtitol,
  type PlantillaSubtitolsId,
} from "@/lib/altaveu/base";

function rgba(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function estilCss(e: EstilText, s: number): React.CSSProperties {
  const f = FONTS[e.font];
  return {
    fontFamily: `"${f.familia}", ${f.reserva}`,
    fontWeight: f.pes,
    fontSize: Math.max(6, e.mida * s),
    lineHeight: e.interlineat,
    color: e.color,
    textTransform: e.majuscules ? "uppercase" : "none",
    textAlign: e.alineacio === "esquerra" ? "left" : e.alineacio === "dreta" ? "right" : "center",
    WebkitTextStroke: e.contorn ? `${Math.max(0.5, e.contorn * s * 2)}px ${e.colorContorn}` : undefined,
    paintOrder: "stroke fill",
    textShadow: e.ombra ? `0 ${e.ombra * s}px ${e.ombra * s * 2}px rgba(0,0,0,0.65)` : undefined,
    whiteSpace: "pre-line",
    overflowWrap: "break-word",
  };
}

function caixaCss(e: EstilText, s: number): React.CSSProperties | undefined {
  if (!e.caixa) return undefined;
  return {
    backgroundColor: rgba(e.caixa.color, e.caixa.opacitat),
    padding: `${e.caixa.farciment * s * 0.5}px ${e.caixa.farciment * s}px`,
    borderRadius: e.caixa.radi * s,
    WebkitBoxDecorationBreak: "clone",
    boxDecorationBreak: "clone",
  };
}

export const CapesPreview = memo(function CapesPreview({
  format,
  w,
  h,
  t,
  linies,
  plantilla,
  subtitols,
  ganxo,
}: {
  format: FormatClip;
  /** Mida del quadre en píxels de pantalla */
  w: number;
  h: number;
  /** Temps del ple */
  t: number;
  linies: LiniaSubtitol[];
  plantilla: PlantillaSubtitolsId;
  subtitols: boolean;
  ganxo: string;
}) {
  if (w <= 0 || h <= 0) return null;
  const s = Math.min(w, h) / 1080;
  const p = PLANTILLES_SUBTITOLS[plantilla];
  const safe = FORMATS[format].safe;
  // Línia activa; fora del tall (o en un silenci), la primera perquè es vegi l'estil
  const linia = linies.find((l) => t >= l.inici && t <= l.fi) ?? (t < (linies[0]?.inici ?? 0) || t > (linies[linies.length - 1]?.fi ?? 0) ? linies[0] : undefined);
  const activa = linia && p.karaoke ? paraulaActiva(linia, t) : -1;
  const g = ganxo.trim();
  const posG = posicioGanxoDefecte(format);

  let comptador = 0;
  return (
    <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden>
      {g && (
        <div className="absolute flex justify-center" style={{ left: `${(1 - 0.86) * 50}%`, width: "86%", top: `${posG.y * 100}%`, transform: "translateY(-50%)" }}>
          <span style={{ ...estilCss(ESTIL_GANXO, s), ...caixaCss(ESTIL_GANXO, s) }}>{g}</span>
        </div>
      )}
      {subtitols && linia && (
        <div
          className="absolute"
          style={{ left: `${safe.esquerra * 100}%`, right: `${safe.dreta * 100}%`, top: `${p.posicioY * 100}%`, transform: "translateY(-50%)", ...estilCss(p.estil, s) }}
        >
          <span style={caixaCss(p.estil, s)}>
            {linia.text.split("\n").map((fila, fi, files) => (
              <span key={fi}>
                {fila.split(" ").map((paraula, pi, ws) => {
                  const i = comptador++;
                  return (
                    <span key={pi} style={i === activa && p.estil.colorRessaltat ? { color: p.estil.colorRessaltat } : undefined}>
                      {paraula}
                      {pi < ws.length - 1 ? " " : ""}
                    </span>
                  );
                })}
                {fi < files.length - 1 ? "\n" : ""}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
});
