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
import { RETOL_BARRA, RETOL_TARGETA } from "@/lib/altaveu-ass";
import { hexAmbAlfa, liniaActiva } from "./util";

/** Marge lateral de les miniatures de plantilla (fracció de l'amplada) */
export const MARGE_SUBTITOLS = 0.08;

export function familiaFont(id: EstilText["font"]): string {
  const f = FONTS[id];
  return `"${f.familia}", ${f.reserva}`;
}

/**
 * Estil CSS del text a partir d'EstilText (en px de vista), calcat de
 * lib/altaveu-ass.ts (styleDe): amb caixa (BorderStyle 4) el fons envolta tot
 * el bloc amb un farciment uniforme i sense contorn ni ombra; sense caixa,
 * contorn (Outline) i ombra desplaçada (Shadow) amb el negre al 60 %.
 */
export function estilTextCss(estil: EstilText, px: number): React.CSSProperties {
  const f = FONTS[estil.font];
  const c = estil.caixa;
  return {
    fontFamily: familiaFont(estil.font),
    fontWeight: f.pes,
    // `mida` és la «em» (CSS); factorAss només s'aplica a l'ASS (Fontsize = ascender + descender)
    fontSize: estil.mida * px,
    lineHeight: "normal",
    color: estil.color,
    textTransform: estil.majuscules ? "uppercase" : undefined,
    textAlign: estil.alineacio === "esquerra" ? "left" : estil.alineacio === "dreta" ? "right" : "center",
    ...(c
      ? { background: hexAmbAlfa(c.color, c.opacitat), padding: c.farciment * px }
      : {
          // L'Outline d'ASS és l'amplada a cada costat; el traç CSS és centrat al contorn: ×2
          WebkitTextStroke: estil.contorn > 0 ? `${estil.contorn * 2 * px}px ${estil.colorContorn}` : undefined,
          paintOrder: "stroke fill",
          textShadow: estil.ombra > 0 ? `${estil.ombra * px}px ${estil.ombra * px}px 0 rgba(0,0,0,0.6)` : undefined,
        }),
  };
}

/** Text d'un bloc amb karaoke opcional (paraula activa ressaltada). Els salts són els «\n» explícits. */
export function TextEstilitzat({ text, estil, actiu = -1, colorText }: { text: string; estil: EstilText; px?: number; actiu?: number; colorText?: string }) {
  const linies = text.split("\n");
  let idx = 0;
  return (
    <>
      {linies.map((ln, li) => {
        const words = ln.split(/(\s+)/);
        return (
          <span key={li} style={{ display: "block" }}>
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
        );
      })}
    </>
  );
}

/** Posició d'un bloc segons l'alineació (\an4/5/6 a x i y del quadre). */
function posicioBloc(alineacio: EstilText["alineacio"], format: FormatClip, y: number): React.CSSProperties {
  const safe = FORMATS[format].safe;
  if (alineacio === "esquerra") return { left: `${safe.esquerra * 100}%`, top: `${y * 100}%`, transform: "translate(0, -50%)" };
  if (alineacio === "dreta") return { left: `${(1 - safe.dreta) * 100}%`, top: `${y * 100}%`, transform: "translate(-100%, -50%)" };
  return { left: "50%", top: `${y * 100}%`, transform: "translate(-50%, -50%)" };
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
        ...posicioBloc(s.estil.alineacio, format, y),
        // WrapStyle 2 al render: només hi ha els salts explícits
        whiteSpace: "pre",
        ...estilTextCss(s.estil, px),
      }}
      data-capa="subtitols"
    >
      <TextEstilitzat text={l.text} estil={s.estil} actiu={actiu} colorText={colorParlant} />
    </div>
  );
});

/**
 * Rètol (lower third), calcat d'eventsRetol (lib/altaveu-ass.ts): l'angle
 * inferior esquerre a la posició, barra del color del grup a tota l'alçada i
 * caixa amb farciment uniforme; nom en Inter 900 i segona línia en Inter 600.
 */
export function CapaRetol({ r, format, k, seleccionat, onPointerDown }: { r: Retol; format: FormatClip; k: number; seleccionat?: boolean; onPointerDown?: (e: React.PointerEvent) => void }) {
  const px = k * escalaFormat(format);
  const pos = r.posicio[format] ?? posicioRetolDefecte(format);
  const cfg = r.plantilla === "targeta" ? RETOL_TARGETA : RETOL_BARRA;
  if (!r.nom.trim() && !r.linia2?.trim()) return null;
  return (
    <div
      onPointerDown={onPointerDown}
      data-capa="retol"
      className={`absolute flex items-stretch ${onPointerDown ? "cursor-grab active:cursor-grabbing touch-none" : "pointer-events-none"} ${seleccionat ? "outline outline-1 outline-sky-400 outline-offset-2" : ""}`}
      style={{ left: `${pos.x * 100}%`, bottom: `${(1 - pos.y) * 100}%`, fontFamily: familiaFont("inter"), whiteSpace: "pre" }}
    >
      <span style={{ width: cfg.barra * px, background: r.color, flexShrink: 0 }} />
      <span style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: cfg.farciment * px, background: hexAmbAlfa(cfg.colorFons, cfg.opacitatFons) }}>
        {r.nom.trim() && <span style={{ fontSize: cfg.midaNom * px, fontWeight: 900, lineHeight: 1, color: cfg.colorNom }}>{r.nom.trim()}</span>}
        {r.linia2?.trim() && <span style={{ fontSize: cfg.midaLinia2 * px, fontWeight: 600, lineHeight: 1, color: cfg.colorLinia2 }}>{r.linia2.trim()}</span>}
      </span>
    </div>
  );
}

/** Text superposat (ganxo, títol...), calcat d'eventsText (lib/altaveu-ass.ts). */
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
  // Amplada màxima: fracció de l'amplada útil (entre les zones segures)
  const util = F.w * (1 - F.safe.esquerra - F.safe.dreta);
  const ample = Math.max(100, x.ampladaMax * util);
  const dt = t - x.inici;
  const dtFi = x.fi - t;
  let opacitat = 1;
  let despl = 0;
  if (x.animacio !== "cap") {
    // \fad(200,300) i, per a «puja», \move de +2 % de l'alçada en 250 ms
    opacitat = Math.max(0, Math.min(1, dt / 0.2, dtFi / 0.3));
    if (x.animacio === "puja") despl = (1 - Math.min(1, Math.max(0, dt) / 0.25)) * 0.02 * F.h * k;
  }
  return (
    <div
      onPointerDown={onPointerDown}
      data-capa="text"
      className={`absolute ${onPointerDown ? "cursor-grab active:cursor-grabbing touch-none" : "pointer-events-none"} ${seleccionat ? "outline outline-1 outline-sky-400 outline-offset-4" : ""}`}
      style={{
        left: `${pos.x * 100}%`,
        top: `${pos.y * 100}%`,
        maxWidth: ample * k,
        width: "max-content",
        transform: `translate(-50%, calc(-50% + ${despl}px))`,
        opacity: opacitat,
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
        ...estilTextCss(x.estil, px),
        textAlign: "center",
      }}
    >
      <TextEstilitzat text={x.text || " "} estil={x.estil} />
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
  const g = Math.max(2, Math.round(b.gruix * escalaFormat(format)));
  return (
    <div className="absolute left-0 pointer-events-none" style={{ [b.posicio === "dalt" ? "top" : "bottom"]: 0, height: Math.max(1, g * k), width: `${f * 100}%`, background: b.color }} />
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

