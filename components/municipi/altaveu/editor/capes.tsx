"use client";

/**
 * Capes de la previsualització (WYSIWYG): subtítols amb plantilla i karaoke,
 * rètols, textos/ganxo i barra de progrés. Components purs f(t, edició, format)
 * en píxels de VISTA: `k` = px de vista per px de sortida; les mides de l'estil
 * són px de sortida per a 1080 px de costat curt (× escalaFormat).
 */

import { memo } from "react";
import {
  FONTS,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  duradaSortida,
  escalaFormat,
  paraulaActiva,
  pleASortida,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  type EdicioClip,
  type EstilText,
  type FormatClip,
  type LiniaSubtitol,
  type Retol,
  type TextSuperposat,
} from "@/lib/altaveu";
import { hexAmbAlfa, liniaActiva } from "./util";

/** Marge lateral dels subtítols (fracció de l'amplada) */
export const MARGE_SUBTITOLS = 0.08;

/** Mides de referència dels rètols (px de sortida a 1080) — mateixes al render. */
export const RETOL_MIDES = { nom: 44, linia2: 30, farcimentV: 14, farcimentH: 22, barra: 10, radi: 8, gap: 4 } as const;

export function familiaFont(id: EstilText["font"]): string {
  const f = FONTS[id];
  return `"${f.familia}", ${f.reserva}`;
}

/** Estil CSS del text a partir d'EstilText (en px de vista). */
export function estilTextCss(estil: EstilText, px: number): React.CSSProperties {
  const f = FONTS[estil.font];
  return {
    fontFamily: familiaFont(estil.font),
    fontWeight: f.pes,
    fontSize: estil.mida * px,
    lineHeight: estil.interlineat,
    color: estil.color,
    textTransform: estil.majuscules ? "uppercase" : undefined,
    textAlign: estil.alineacio === "esquerra" ? "left" : estil.alineacio === "dreta" ? "right" : "center",
    // El contorn d'ASS (Outline) és l'amplada a cada costat; el traç CSS és centrat al contorn: ×2
    WebkitTextStroke: estil.contorn > 0 ? `${estil.contorn * 2 * px}px ${estil.colorContorn}` : undefined,
    paintOrder: "stroke fill",
    textShadow: estil.ombra > 0 ? `${estil.ombra * px}px ${estil.ombra * px}px ${estil.ombra * px * 0.5}px rgba(0,0,0,0.75)` : undefined,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  };
}

function caixaCss(estil: EstilText, px: number): React.CSSProperties | undefined {
  const c = estil.caixa;
  if (!c) return undefined;
  return {
    background: hexAmbAlfa(c.color, c.opacitat),
    padding: `${c.farciment * 0.45 * px}px ${c.farciment * px}px`,
    borderRadius: c.radi * px,
    WebkitBoxDecorationBreak: "clone",
    boxDecorationBreak: "clone",
  };
}

/** Text d'un bloc amb karaoke opcional (paraula activa ressaltada). */
export function TextEstilitzat({ text, estil, px, actiu = -1, colorText }: { text: string; estil: EstilText; px: number; actiu?: number; colorText?: string }) {
  const linies = text.split("\n");
  const caixa = caixaCss(estil, px);
  let idx = 0;
  return (
    <>
      {linies.map((ln, li) => {
        const words = ln.split(/(\s+)/);
        return (
          <span key={li} style={{ display: "block" }}>
            <span style={caixa}>
              {words.map((w, wi) => {
                if (!w.trim()) return <span key={wi}>{w}</span>;
                const meu = idx++;
                const on = meu === actiu && estil.colorRessaltat;
                return (
                  <span key={wi} style={on ? { color: estil.colorRessaltat } : colorText ? { color: colorText } : undefined}>
                    {w}
                  </span>
                );
              })}
            </span>
          </span>
        );
      })}
    </>
  );
}

interface CapaProps {
  edicio: EdicioClip;
  format: FormatClip;
  /** px de vista per px de sortida */
  k: number;
  t: number;
}

/** Bloc de subtítols actiu. */
export const CapaSubtitols = memo(function CapaSubtitols({
  edicio,
  format,
  k,
  t,
  seleccionat,
  onPointerDown,
  forcaLinia,
}: CapaProps & { seleccionat?: boolean; onPointerDown?: (e: React.PointerEvent) => void; forcaLinia?: LiniaSubtitol | null }) {
  const s = edicio.subtitols;
  if (!s.activat) return null;
  const l = forcaLinia ?? liniaActiva(s.linies, t);
  if (!l || (!forcaLinia && pleASortida(edicio.trams, t) == null)) return null;
  const F = FORMATS[format];
  const px = k * escalaFormat(format);
  const plantilla = PLANTILLES_SUBTITOLS[s.plantilla];
  const y = s.posicioY[format] ?? plantilla.posicioY;
  const actiu = plantilla.karaoke ? paraulaActiva(l, t) : -1;
  const colorParlant = l.parlant ? s.colorPerParlant?.[l.parlant] : undefined;
  return (
    <div
      onPointerDown={onPointerDown}
      className={`absolute ${onPointerDown ? "cursor-grab active:cursor-grabbing touch-none" : "pointer-events-none"} ${seleccionat ? "outline outline-1 outline-sky-400 outline-offset-4" : ""}`}
      style={{
        left: "50%",
        top: `${y * 100}%`,
        width: F.w * (1 - 2 * MARGE_SUBTITOLS) * k,
        transform: "translate(-50%, -50%)",
        ...estilTextCss(s.estil, px),
      }}
      data-capa="subtitols"
    >
      <TextEstilitzat text={l.text} estil={s.estil} px={px} actiu={actiu} colorText={colorParlant} />
    </div>
  );
});

/** Rètol (lower third). */
export function CapaRetol({ r, format, k, seleccionat, onPointerDown }: { r: Retol; format: FormatClip; k: number; seleccionat?: boolean; onPointerDown?: (e: React.PointerEvent) => void }) {
  const px = k * escalaFormat(format);
  const pos = r.posicio[format] ?? posicioRetolDefecte(format);
  const M = RETOL_MIDES;
  const targeta = r.plantilla === "targeta";
  return (
    <div
      onPointerDown={onPointerDown}
      data-capa="retol"
      className={`absolute ${onPointerDown ? "cursor-grab active:cursor-grabbing touch-none" : "pointer-events-none"} ${seleccionat ? "outline outline-1 outline-sky-400 outline-offset-2" : ""}`}
      style={{ left: `${pos.x * 100}%`, bottom: `${(1 - pos.y) * 100}%`, maxWidth: `${(1 - pos.x - 0.04) * 100}%` }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: M.farcimentH * 0.6 * px,
          background: targeta ? "rgba(2,6,23,0.85)" : "rgba(255,255,255,0.96)",
          borderRadius: (targeta ? 999 : M.radi) * px,
          padding: `${M.farcimentV * px}px ${M.farcimentH * px}px`,
          paddingLeft: targeta ? M.farcimentH * px : M.farcimentH * 0.7 * px,
          fontFamily: familiaFont("inter"),
        }}
      >
        {!targeta && <span style={{ width: M.barra * px, borderRadius: M.barra * px, background: r.color, flexShrink: 0 }} />}
        {targeta && <span style={{ width: M.nom * 0.6 * px, height: M.nom * 0.6 * px, borderRadius: 999, background: r.color, alignSelf: "center", flexShrink: 0 }} />}
        <span style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: M.gap * px, minWidth: 0 }}>
          <span style={{ fontSize: M.nom * px, fontWeight: 800, lineHeight: 1.1, color: targeta ? "#FFFFFF" : "#0D1B2A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.nom || "Nom"}</span>
          {r.linia2 && (
            <span style={{ fontSize: M.linia2 * px, fontWeight: 500, lineHeight: 1.15, color: targeta ? "rgba(255,255,255,0.8)" : "#6B7A8D", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {r.linia2}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/** Text superposat (ganxo, títol...). */
export function CapaText({
  x,
  format,
  k,
  t,
  seleccionat,
  onPointerDown,
}: {
  x: TextSuperposat;
  format: FormatClip;
  k: number;
  t: number;
  seleccionat?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  const F = FORMATS[format];
  const px = k * escalaFormat(format);
  const pos = x.posicio[format] ?? posicioGanxoDefecte(format);
  const dt = t - x.inici;
  const dtFi = x.fi - t;
  let opacitat = 1;
  let despl = 0;
  if (x.animacio !== "cap") {
    const f = Math.max(0, Math.min(1, Math.min(dt, dtFi) / 0.3));
    opacitat = f;
    if (x.animacio === "puja") despl = (1 - Math.min(1, dt / 0.3)) * 24 * px;
  }
  return (
    <div
      onPointerDown={onPointerDown}
      data-capa="text"
      className={`absolute ${onPointerDown ? "cursor-grab active:cursor-grabbing touch-none" : "pointer-events-none"} ${seleccionat ? "outline outline-1 outline-sky-400 outline-offset-4" : ""}`}
      style={{
        left: `${pos.x * 100}%`,
        top: `${pos.y * 100}%`,
        width: x.ampladaMax * F.w * (1 - 2 * MARGE_SUBTITOLS) * k,
        transform: `translate(-50%, calc(-50% + ${despl}px))`,
        opacity: opacitat,
        ...estilTextCss(x.estil, px),
      }}
    >
      <TextEstilitzat text={x.text || " "} estil={x.estil} px={px} />
    </div>
  );
}

/** Barra de progrés de la sortida. */
export function CapaBarra({ edicio, format, k, t }: CapaProps) {
  const b = edicio.barraProgres;
  if (!b.activat) return null;
  const s = pleASortida(edicio.trams, t);
  const d = duradaSortida(edicio.trams);
  const f = s == null || d <= 0 ? 0 : Math.max(0, Math.min(1, s / d));
  const px = k * escalaFormat(format);
  return (
    <div className="absolute left-0 pointer-events-none" style={{ [b.posicio === "dalt" ? "top" : "bottom"]: 0, height: Math.max(1, b.gruix * px), width: `${f * 100}%`, background: b.color }} />
  );
}

/** Totes les capes en un temps. */
export function Capes({
  edicio,
  format,
  k,
  t,
  seleccio,
  onCapaPointerDown,
}: CapaProps & {
  seleccio?: { tipus: string; id?: string } | null;
  onCapaPointerDown?: (tipus: "subtitols" | "retol" | "text", id: string | null, e: React.PointerEvent) => void;
}) {
  const dins = pleASortida(edicio.trams, t) != null;
  return (
    <>
      {dins &&
        edicio.textos
          .filter((x) => t >= x.inici && t < x.fi)
          .map((x) => (
            <CapaText
              key={x.id}
              x={x}
              format={format}
              k={k}
              t={t}
              seleccionat={seleccio?.tipus === "text" && seleccio.id === x.id}
              onPointerDown={onCapaPointerDown ? (e) => onCapaPointerDown("text", x.id, e) : undefined}
            />
          ))}
      {dins &&
        edicio.retols
          .filter((r) => t >= r.inici && t < r.fi)
          .map((r) => (
            <CapaRetol
              key={r.id}
              r={r}
              format={format}
              k={k}
              seleccionat={seleccio?.tipus === "retol" && seleccio.id === r.id}
              onPointerDown={onCapaPointerDown ? (e) => onCapaPointerDown("retol", r.id, e) : undefined}
            />
          ))}
      <CapaSubtitols
        edicio={edicio}
        format={format}
        k={k}
        t={t}
        seleccionat={seleccio?.tipus === "subtitols" || seleccio?.tipus === "linia"}
        onPointerDown={onCapaPointerDown ? (e) => onCapaPointerDown("subtitols", null, e) : undefined}
      />
      <CapaBarra edicio={edicio} format={format} k={k} t={t} />
    </>
  );
}

