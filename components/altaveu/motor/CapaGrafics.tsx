"use client";

/**
 * Capa de gràfics (DOM) sobre el llenç: textos, rètols, subtítols i barra de
 * progrés, a partir de l'escena (`Escena.grafics`, `subtitol`, `barra`) amb
 * l'estat de les animacions ja avaluat. Port de la V1 (capes.tsx), que es va
 * validar contra libass: mateixos TTF, `white-space: pre` per als subtítols,
 * mides en px de sortida sobre el costat curt de 1080 (escalaFormat).
 *
 * `k` = px de vista per px de sortida.
 */

import { memo } from "react";
import { FONTS, FORMATS, PLANTILLES_SUBTITOLS, escalaFormat, posicioRetolDefecte, type EstilText, type FormatClip } from "@/lib/altaveu/base";
import type { ClipRetol, ClipText, Edicio } from "@/lib/altaveu/edicio";
import type { Escena, EstatGrafic } from "@/lib/altaveu/escena";
// v3 (P5, E1/E7/E11): text ric amb el pintor compartit amb el render i fonts pujades
import { esTextRic } from "@/lib/altaveu/capes/text-ric";
import { familiaEstil } from "./registre/capes/entorn";
import { TextRicPreview } from "./registre/capes/text-ric";
// Disposició per format (posició, mida i amplada) compartida amb el render ASS
import { disposicioSubtitols, escalaRetol, intervalSubtitols } from "@/lib/altaveu/disposicio";

/**
 * Estil dels rètols (ha de coincidir amb el render: lib/altaveu/render/ass.ts,
 * abans lib/altaveu-ass.ts: RETOL_BARRA / RETOL_TARGETA).
 */
export const RETOL_BARRA = { midaNom: 54, midaLinia2: 36, colorFons: "#FFFFFF", opacitatFons: 0.96, colorNom: "#0D1B2A", colorLinia2: "#6B7A8D", farciment: 18, barra: 14 } as const;
export const RETOL_TARGETA = { midaNom: 50, midaLinia2: 34, colorFons: "#020617", opacitatFons: 0.85, colorNom: "#FFFFFF", colorLinia2: "#CBD5E1", farciment: 20, barra: 10 } as const;

export function hexAmbAlfa(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const v = parseInt(h.slice(0, 6).padEnd(6, "0"), 16) || 0;
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${Math.max(0, Math.min(1, a))})`;
}

export function familiaFont(id: EstilText["font"]): string {
  const f = FONTS[id];
  return `"${f.familia}", ${f.reserva}`;
}

/** Estil CSS d'un EstilText (px de vista), calcat del render ASS */
export function estilTextCss(estil: EstilText, px: number): React.CSSProperties {
  const f = FONTS[estil.font];
  const c = estil.caixa;
  return {
    fontFamily: estil.fontActiu ? familiaEstil(estil.font, estil.fontActiu) : familiaFont(estil.font),
    fontWeight: f.pes,
    fontSize: estil.mida * px,
    lineHeight: "normal",
    color: estil.color,
    textTransform: estil.majuscules ? "uppercase" : undefined,
    textAlign: estil.alineacio === "esquerra" ? "left" : estil.alineacio === "dreta" ? "right" : "center",
    ...(c
      ? { background: hexAmbAlfa(c.color, c.opacitat), padding: c.farciment * px }
      : {
          WebkitTextStroke: estil.contorn > 0 ? `${estil.contorn * 2 * px}px ${estil.colorContorn}` : undefined,
          paintOrder: "stroke fill",
          textShadow: estil.ombra > 0 ? `${estil.ombra * px}px ${estil.ombra * px}px 0 rgba(0,0,0,0.6)` : undefined,
        }),
  };
}

/** Text amb karaoke opcional i revelat per caràcter (animació «escriu») */
export function TextEstilitzat({ text, estil, actiu = -1, colorText, revela = 1 }: { text: string; estil: EstilText; actiu?: number; colorText?: string; revela?: number }) {
  const total = text.replace(/\n/g, "").length;
  let visibles = revela >= 1 ? Infinity : Math.floor(Math.max(0, revela) * total);
  let idx = 0;
  return (
    <>
      {text.split("\n").map((ln, li) => (
        <span key={li} style={{ display: "block" }}>
          {ln.split(/(\s+)/).map((w, wi) => {
            const amagat = visibles <= 0;
            let cos: React.ReactNode = w;
            if (!amagat && visibles < w.length) {
              cos = (
                <>
                  {w.slice(0, visibles)}
                  <span style={{ visibility: "hidden" }}>{w.slice(visibles)}</span>
                </>
              );
            }
            visibles -= w.length;
            if (!w.trim()) return <span key={wi}>{w}</span>;
            const meu = idx++;
            const on = meu === actiu && estil.colorRessaltat;
            return (
              <span key={wi} style={{ ...(on ? { color: estil.colorRessaltat } : colorText ? { color: colorText } : {}), ...(amagat ? { visibility: "hidden" } : {}) }}>
                {cos}
              </span>
            );
          })}
        </span>
      ))}
    </>
  );
}

interface Interaccio {
  seleccionat?: string | null;
  onPointerDown?: (clipId: string, e: React.PointerEvent) => void;
  onDoubleClick?: (clipId: string) => void;
}

function TextClip({ c, estat, format, k, it, t }: { c: ClipText; estat: EstatGrafic; format: FormatClip; k: number; it: Interaccio; t: number }) {
  const ric = esTextRic(c);
  const F = FORMATS[format];
  const px = k * escalaFormat(format);
  const pf = c.transformPerFormat?.[format] ?? {};
  const x = (pf.x ?? c.transform.x) + estat.dx;
  const y = (pf.y ?? c.transform.y) + estat.dy;
  const util = F.w * (1 - F.safe.esquerra - F.safe.dreta);
  const ample = Math.max(100, c.ampladaMax * util);
  const interactiu = !!it.onPointerDown;
  return (
    <div
      data-clip={c.id}
      onPointerDown={interactiu ? (e) => it.onPointerDown!(c.id, e) : undefined}
      onDoubleClick={it.onDoubleClick ? () => it.onDoubleClick!(c.id) : undefined}
      className={`absolute ${interactiu ? "cursor-move touch-none pointer-events-auto" : "pointer-events-none"}`}
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        maxWidth: ric ? undefined : ample * k,
        width: "max-content",
        transform: `translate(-50%, -50%) rotate(${estat.rotacio}deg) scale(${estat.escala})`,
        opacity: estat.opacitat,
        filter: estat.difuminat ? `blur(${estat.difuminat * k}px)` : undefined,
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
        ...(ric ? {} : estilTextCss(c.estil, px)),
      }}
    >
      {ric ? <TextRicPreview c={c} t={t} format={format} k={k} revela={estat.revela} /> : <TextEstilitzat text={c.text || " "} estil={c.estil} revela={estat.revela} />}
    </div>
  );
}

function RetolClip({ r, estat, format, k, it }: { r: ClipRetol; estat: EstatGrafic; format: FormatClip; k: number; it: Interaccio }) {
  const px = k * escalaFormat(format) * escalaRetol(r, format);
  const pos = r.posicio[format] ?? posicioRetolDefecte(format);
  const cfg = r.plantilla === "targeta" ? RETOL_TARGETA : RETOL_BARRA;
  if (!r.nom.trim() && !r.linia2?.trim()) return null;
  const interactiu = !!it.onPointerDown;
  return (
    <div
      data-clip={r.id}
      onPointerDown={interactiu ? (e) => it.onPointerDown!(r.id, e) : undefined}
      className={`absolute flex items-stretch ${interactiu ? "cursor-move touch-none pointer-events-auto" : "pointer-events-none"}`}
      style={{ left: `${pos.x * 100}%`, bottom: `${(1 - pos.y) * 100}%`, fontFamily: familiaFont("inter"), whiteSpace: "pre", opacity: estat.opacitat }}
    >
      <span style={{ width: cfg.barra * px, background: r.color, flexShrink: 0 }} />
      <span style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: cfg.farciment * px, background: hexAmbAlfa(cfg.colorFons, cfg.opacitatFons) }}>
        {r.nom.trim() && <span style={{ fontSize: cfg.midaNom * px, fontWeight: 900, lineHeight: 1, color: cfg.colorNom }}>{r.nom.trim()}</span>}
        {r.linia2?.trim() && <span style={{ fontSize: cfg.midaLinia2 * px, fontWeight: 600, lineHeight: 1, color: cfg.colorLinia2 }}>{r.linia2.trim()}</span>}
      </span>
    </div>
  );
}

/** Bloc de subtítols ancorat a (x, y) segons l'alineació (= \an4/5/6 + \pos del render ASS) */
function posicioBloc(alineacio: EstilText["alineacio"], x: number, y: number): React.CSSProperties {
  const tx = alineacio === "esquerra" ? "0" : alineacio === "dreta" ? "-100%" : "-50%";
  return { left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(${tx}, -50%)` };
}

// ─── Firmes (rendiment) ───────────────────────────────────────────────────────

const idsObjecte = new WeakMap<object, number>();
let seguentId = 1;
/** Identitat estable d'un objecte (els clips sense canvis conserven la referència) */
export function idObjecte(o: object): number {
  let id = idsObjecte.get(o);
  if (id == null) {
    id = seguentId++;
    idsObjecte.set(o, id);
  }
  return id;
}

/**
 * Firma del que pinta `CapaGrafics` per a una escena: si no canvia, el DOM
 * tampoc (la capa no es torna a renderitzar a cada fotograma de reproducció).
 */
export function firmaGrafics(escena: Escena | null): string {
  if (!escena) return "";
  let s = escena.format;
  for (const { clip, estat } of escena.grafics) {
    const e = estat as unknown as Record<string, number>;
    s += `|${idObjecte(clip)}:${e.dx},${e.dy},${e.rotacio},${e.escala},${e.opacitat},${e.difuminat},${e.revela}`;
    if (clip.tipus === "text" && esTextRic(clip)) s += `@${escena.t}`;
  }
  const sub = escena.subtitol;
  if (sub) s += `#${sub.linia.id}:${sub.linia.inici}:${sub.paraulaActiva}:${sub.linia.parlant ?? ""}:${sub.linia.text}`;
  if (escena.barra) s += `#${escena.barra.progres.toFixed(4)}`;
  return s;
}

/** Totes les capes de gràfics d'una escena */
export const CapaGrafics = memo(function CapaGrafics({
  escena,
  edicio,
  k,
  seleccionat,
  onPointerDown,
  onDoubleClick,
  onSubtitolPointerDown,
}: {
  escena: Escena | null;
  edicio: Edicio;
  k: number;
  seleccionat?: string | null;
  onPointerDown?: (clipId: string, e: React.PointerEvent) => void;
  onDoubleClick?: (clipId: string) => void;
  onSubtitolPointerDown?: (e: React.PointerEvent) => void;
}) {
  if (!escena) return null;
  const format = escena.format;
  const it: Interaccio = { seleccionat, onPointerDown, onDoubleClick };
  const s = edicio.subtitols;
  const sub = escena.subtitol;
  const plantilla = PLANTILLES_SUBTITOLS[s.plantilla];
  const disp = disposicioSubtitols(s, format);
  const interval = intervalSubtitols(disp, format);
  const b = edicio.barraProgres;
  const gruix = Math.max(2, Math.round(b.gruix * escalaFormat(format)));
  return (
    <>
      {escena.grafics.map(({ clip, estat }) =>
        clip.tipus === "text" ? (
          <TextClip key={clip.id} c={clip} estat={estat} format={format} k={k} it={it} t={escena.t} />
        ) : (
          <RetolClip key={clip.id} r={clip} estat={estat} format={format} k={k} it={it} />
        ),
      )}
      {sub && (
        <div
          data-clip="subtitols"
          onPointerDown={onSubtitolPointerDown}
          className={`absolute ${onSubtitolPointerDown ? "cursor-move touch-none pointer-events-auto" : "pointer-events-none"}`}
          style={{
            ...posicioBloc(s.estil.alineacio, disp.x, disp.y),
            // Amb amplada màxima: ajust automàtic als espais (\q1 entre marges al render)
            ...(interval ? { whiteSpace: "pre-wrap", width: "max-content", maxWidth: (interval.dreta - interval.esquerra) * k } : { whiteSpace: "pre" }),
            ...estilTextCss(disp.estil, k * escalaFormat(format)),
          }}
        >
          <TextEstilitzat
            text={sub.linia.text}
            estil={disp.estil}
            actiu={plantilla.karaoke ? sub.paraulaActiva : -1}
            colorText={sub.linia.parlant ? s.colorPerParlant?.[sub.linia.parlant] : undefined}
          />
        </div>
      )}
      {escena.barra && (
        <div
          className="absolute left-0 pointer-events-none"
          style={{ [b.posicio === "dalt" ? "top" : "bottom"]: 0, height: Math.max(1, gruix * k), width: `${escena.barra.progres * 100}%`, background: b.color }}
        />
      )}
    </>
  );
});
