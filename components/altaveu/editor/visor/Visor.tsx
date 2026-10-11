"use client";

/**
 * Visor: capçalera (format, avisos, guies, pantalla completa), llenç del
 * compositor + capa de gràfics (DOM), nanses de transformació, guies de zona
 * segura i edició de text en línia (doble clic). A mòbil: gestos de dos dits
 * per moure, escalar i girar el clip seleccionat.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Grid2x2, Maximize2, Minimize2, Volume2 } from "lucide-react";
import { actualitzaClip, canviaPropietat } from "@/lib/altaveu/accions-edicio";
import { FORMATS, FORMAT_LIST, type FormatClip } from "@/lib/altaveu/base";
import { trobaClip } from "@/lib/altaveu/edicio";
import { CapaGrafics, firmaGrafics } from "../../motor/CapaGrafics";
import { MAX_PIXELS_LLENC, MAX_PIXELS_LLENC_FEBLE, MODES_QUALITAT, esDispositiuFeble, infoDispositiu, midaLlenc, type ModeQualitat } from "../../motor/Qualitat";
import { useEditor, useEscena, useEstatReproductor } from "../EditorContext";
import type { Edicio } from "@/lib/altaveu/edicio";
import type { Escena } from "@/lib/altaveu/escena";
import { BotoIcona, FOCUS, ItemMenu, Menu, SeparadorMenu } from "../ui";
import { GuiesSegures, Nanses, mouTransform } from "./Nanses";
import { edicioTransitoria, useMagatzem } from "./transformacio/estat";
import { CAPES_VISOR } from "../registre";
import { desaPreferencies, usePreferencies } from "../flux/preferencies";
import { enllacaFontsAltaveu } from "../../motor/fonts-document";

const NOMS_FORMAT: Record<FormatClip, string> = { "9:16": "Vertical · Reels, TikTok, Shorts", "1:1": "Quadrat", "4:5": "Feed d'Instagram", "16:9": "Horitzontal · YouTube, X, web" };

/** Menú de format compacte `9:16 ▾` (el format actiu del visor i els que s'exporten) */
export function SelectorFormat({ compacte }: { compacte?: boolean }) {
  const { format, setFormat, e, ed } = useEditor();
  const [obert, setObert] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={obert}
        onClick={() => setObert((o) => !o)}
        title="Format"
        className={`${compacte ? "h-32 px-8" : "h-24 px-6"} inline-flex items-center gap-4 rounded-[4px] font-mono text-[12px] text-studio-text hover:bg-studio-4 ${FOCUS}`}
      >
        {format}
        <ChevronDown size={10} className="text-studio-text-3" aria-hidden />
      </button>
      {obert && (
        <Menu onTanca={() => setObert(false)} className={`${compacte ? "top-[36px] right-0" : "top-[28px] left-0"} w-[240px]`} label="Format">
          {FORMAT_LIST.map((f) => (
            <ItemMenu
              key={f}
              actiu={f === format}
              onClick={() => {
                setFormat(f);
                setObert(false);
              }}
            >
              <span className="font-mono">{f}</span>
              <span className="ml-8 text-studio-text-3">{f === e.formatPrincipal ? "principal" : e.formats.includes(f) ? "s'exporta" : ""}</span>
            </ItemMenu>
          ))}
          <SeparadorMenu />
          <div className="px-10 py-4 text-[11px] text-studio-text-3">S&apos;exporta en</div>
          {FORMAT_LIST.map((f) => {
            const on = e.formats.includes(f);
            return (
              <button
                key={f}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                disabled={f === e.formatPrincipal}
                title={NOMS_FORMAT[f]}
                onClick={() =>
                  ed.canvia(on ? "Treu un format" : "Afegeix un format", (x) => ({ ...x, formats: on ? x.formats.filter((y) => y !== f) : [...x.formats, f] }))
                }
                className={`w-full h-28 px-10 flex items-center gap-8 text-left text-[12px] text-studio-text hover:bg-studio-4 disabled:opacity-50 ${FOCUS}`}
              >
                <span className={`w-12 h-12 rounded-[2px] border flex items-center justify-center ${on ? "bg-accent border-accent" : "border-studio-line-strong"}`} aria-hidden>
                  {on && <span className="w-6 h-6 bg-white rounded-[1px]" />}
                </span>
                <span className="font-mono">{f}</span>
              </button>
            );
          })}
        </Menu>
      )}
    </div>
  );
}

/** Selector de qualitat de la previsualització (Auto / Completa / Mitja / Baixa), desat a les preferències */
export function SelectorQualitat({ compacte }: { compacte?: boolean }) {
  const { rep } = useEditor();
  const prefs = usePreferencies();
  const estat = useEstatReproductor(rep);
  const mode: ModeQualitat = prefs.qualitatPrevisualitzacio ?? "auto";
  const [obert, setObert] = useState(false);
  const nom = MODES_QUALITAT.find((m) => m.id === mode)?.nom ?? "Auto";
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={obert}
        onClick={() => setObert((o) => !o)}
        title={estat.qualitatReduida ? "Qualitat de la previsualització: rebaixada automàticament perquè es perdien fotogrames" : "Qualitat de la previsualització"}
        className={`${compacte ? "h-40 px-10 bg-studio-1/90 border border-studio-line-strong" : "h-24 px-6"} inline-flex items-center gap-4 rounded-[4px] font-mono text-[11px] ${estat.qualitatReduida || prefs.modeRendiment ? "text-warn" : "text-studio-text-2"} hover:bg-studio-4 ${FOCUS}`}
      >
        {nom}
        {estat.qualitatReduida && mode === "auto" ? "↓" : ""}
        <ChevronDown size={10} className="text-studio-text-3" aria-hidden />
      </button>
      {obert && (
        <Menu onTanca={() => setObert(false)} className={`${compacte ? "top-[44px] left-0 max-w-[calc(100vw-16px)]" : "top-[28px] right-0"} w-[280px]`} label="Qualitat de la previsualització">
          {MODES_QUALITAT.map((m) => (
            <ItemMenu
              key={m.id}
              actiu={m.id === mode}
              onClick={() => {
                desaPreferencies({ qualitatPrevisualitzacio: m.id });
                setObert(false);
              }}
            >
              <span className="flex flex-col items-start">
                <span>{m.nom}</span>
                <span className="text-[11px] leading-[14px] text-studio-text-3 whitespace-normal">{m.descripcio}</span>
              </span>
            </ItemMenu>
          ))}
          <SeparadorMenu />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={prefs.modeRendiment}
            onClick={() => desaPreferencies({ modeRendiment: !prefs.modeRendiment })}
            className={`w-full min-h-28 px-10 py-4 flex items-center gap-8 text-left text-[12px] text-studio-text hover:bg-studio-4 ${FOCUS}`}
          >
            <span className={`w-12 h-12 shrink-0 rounded-[2px] border flex items-center justify-center ${prefs.modeRendiment ? "bg-accent border-accent" : "border-studio-line-strong"}`} aria-hidden>
              {prefs.modeRendiment && <span className="w-6 h-6 bg-white rounded-[1px]" />}
            </span>
            <span>
              Mode rendiment
              <span className="block text-[11px] text-studio-text-3">Proxy de 360p, llenç reduït i sense efectes cars (només a la previsualització)</span>
            </span>
          </button>
        </Menu>
      )}
    </div>
  );
}

/** «Toca per activar el so»: el navegador ha bloquejat l'àudio (autoplay, iOS en tornar de segon pla) */
function AvisAudioBloquejat({ mobil }: { mobil?: boolean }) {
  const { rep } = useEditor();
  const estat = useEstatReproductor(rep);
  if (!estat.audioBloquejat) return null;
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        rep.desbloquejaAudio();
      }}
      onPointerDown={(ev) => ev.stopPropagation()}
      className={`absolute z-30 left-1/2 -translate-x-1/2 ${mobil ? "bottom-12 h-40" : "bottom-16 h-32"} px-12 inline-flex items-center gap-8 rounded-full bg-black/75 text-white text-[13px] shadow-lg ${FOCUS}`}
    >
      <Volume2 size={16} aria-hidden />
      {mobil ? "Toca per activar el so" : "Fes clic per activar el so"}
    </button>
  );
}

/** Diagnosi de l'àudio (només en desenvolupament): estat del context i dels elements */
function DiagnosiAudio() {
  const { rep } = useEditor();
  const estat = useEstatReproductor(rep);
  const [d, setD] = useState<ReturnType<typeof rep.diagnosiAudio> | null>(null);
  useEffect(() => {
    if (!estat.reproduint) return;
    const id = window.setInterval(() => setD(rep.diagnosiAudio()), 500);
    return () => window.clearInterval(id);
  }, [rep, estat.reproduint]);
  if (process.env.NODE_ENV === "production") return null;
  const so = d && d.picMaster != null && d.picMaster > -90;
  return (
    <span
      className="font-mono text-[10px] text-studio-text-3"
      title={d ? JSON.stringify(d, null, 1) : "window.__altaveuAudio() a la consola"}
      data-testid="diagnosi-audio"
      data-estat={estat.audio}
      data-pic={d?.picMaster ?? ""}
    >
      àudio:{estat.audio}
      {d ? ` · ${d.elements.filter((x) => !x.paused).length}/${d.elements.length} el · ${so ? `${Math.round(d.picMaster!)} dB` : "silenci"}` : ""}
    </span>
  );
}

/** Resolució d'origen més baixa dels clips visibles al format (avís «es veurà borrós») */
function useResolucioBaixa(): number | null {
  const { e, metes } = useEditor();
  let min: number | null = null;
  for (const p of e.pistes) {
    if (p.tipus !== "video" || !p.principal) continue;
    for (const c of p.clips) {
      if (!("recursId" in c) || !c.recursId) continue;
      const m = metes.get(c.recursId);
      if (!m || !m.amplada) continue;
      const curt = Math.min(m.amplada, m.alcada);
      if (curt < 720 && (min == null || curt < min)) min = curt;
    }
  }
  return min;
}

export function Visor({ mobil, children }: { mobil?: boolean; children?: React.ReactNode }) {
  const c = useEditor();
  const { rep, format, e, ed, seleccio, selecciona, editable } = c;
  // Rendiment: el visor NO es torna a renderitzar a cada fotograma; només les capes que
  // depenen de l'escena (CapesEscena) s'hi subscriuen
  const estat = useEstatReproductor(rep);
  const escenari = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mida, setMida] = useState({ w: 0, h: 0 });
  const [guies, setGuies] = useState(false);
  const [completa, setCompleta] = useState(false);
  const [editaText, setEditaText] = useState<string | null>(null);
  const resBaixa = useResolucioBaixa();
  const F = FORMATS[format];

  // Mida del quadre (encaixat a l'escenari)
  useLayoutEffect(() => {
    const el = escenari.current;
    if (!el) return;
    const calc = () => {
      const marge = mobil ? 8 : 24;
      const aw = Math.max(40, el.clientWidth - marge * 2);
      const ah = Math.max(40, el.clientHeight - marge * 2);
      const r = F.w / F.h;
      const w = Math.min(aw, ah * r);
      setMida({ w: Math.floor(w), h: Math.floor(w / r) });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [F.w, F.h, mobil]);

  // Llenç: resolució = mida VISIBLE × dpr (fins a 2×) × escala de qualitat, amb un màxim de píxels
  // (docs/altaveu/rendiment.md, «Qualitat»)
  const prefs = usePreferencies();
  const rendiment = prefs.modeRendiment && (prefs.qualitatPrevisualitzacio ?? "auto") === "auto";
  const [escalaQualitat, setEscalaQualitat] = useState(() => rep.qualitat.actual.escala);
  useEffect(() => {
    setEscalaQualitat(rep.qualitat.actual.escala);
    return rep.qualitat.subscriu((n) => setEscalaQualitat(n.escala));
  }, [rep]);
  const [dprActual, setDprActual] = useState(() => (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1));
  useEffect(() => {
    // El DPR canvia en moure la finestra a una altra pantalla o fer zoom del navegador
    const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const on = () => setDprActual(window.devicePixelRatio || 1);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [dprActual]);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !mida.w) return;
    // v3 (F13, P6): en mode rendiment el llenç es fa a 0,6× de la mida CSS (menys píxels per compondre)
    const max = esDispositiuFeble(infoDispositiu()) ? MAX_PIXELS_LLENC_FEBLE : MAX_PIXELS_LLENC;
    const { w, h } = rendiment ? midaLlenc(mida.w, mida.h, 1, 0.6, max) : midaLlenc(mida.w, mida.h, dprActual, escalaQualitat, max);
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    rep.setCanvas(cv);
    rep.invalida();
  }, [mida, rep, rendiment, escalaQualitat, dprActual]);

  useEffect(() => () => rep.setCanvas(null), [rep]);
  // Paritat amb el render: les mateixes fonts TTF que libass (public/fonts/altaveu)
  useEffect(() => void enllacaFontsAltaveu(), []);

  useEffect(() => {
    const on = (ev: Event) => setEditaText((ev as CustomEvent<string>).detail);
    window.addEventListener("altaveu:edita-text", on);
    return () => window.removeEventListener("altaveu:edita-text", on);
  }, []);

  useEffect(() => {
    const on = () => setCompleta(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const k = mida.w / F.w;

  // Clic al quadre: selecciona la superposició de dalt de tot sota el punter (o la principal)
  const seleccionaAlPunt = useCallback(
    (ev: React.PointerEvent) => {
      const escena = rep.escena;
      if (!escena || !frame.current) return;
      const r = frame.current.getBoundingClientRect();
      const x = (ev.clientX - r.left) / k;
      const y = (ev.clientY - r.top) / k;
      const capes = [...escena.superposicions].reverse();
      if (escena.principal.tipus === "simple") capes.push(escena.principal.capa);
      for (const cp of capes) {
        const d = cp.desti;
        const a = (-d.rotacio * Math.PI) / 180;
        const lx = (x - d.cx) * Math.cos(a) - (y - d.cy) * Math.sin(a);
        const ly = (x - d.cx) * Math.sin(a) + (y - d.cy) * Math.cos(a);
        if (Math.abs(lx) <= d.w / 2 && Math.abs(ly) <= d.h / 2) {
          selecciona([cp.clipId], ev.shiftKey ? "alterna" : "substitueix");
          return;
        }
      }
      selecciona([]);
    },
    [rep, k, selecciona],
  );

  // Gestos de dos dits (mòbil): moure, escalar i girar la selecció
  const punters = useRef(new Map<number, { x: number; y: number }>());
  const gest2 = useRef<null | { d0: number; a0: number; c0: { x: number; y: number }; base: { x: number; y: number; escala: number; rotacio: number }; snapshot: typeof e; tRel: number; id: string }>(null);
  const onPointerDown = (ev: React.PointerEvent) => {
    punters.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (punters.current.size === 2 && seleccio.length === 1 && editable) {
      const f = trobaClip(e, seleccio[0]);
      if (!f || !("transform" in f.clip)) return;
      const [p1, p2] = Array.from(punters.current.values());
      const tr = f.clip.transform as { x: number; y: number; escala: number; rotacio: number };
      gest2.current = {
        d0: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        a0: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        c0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
        base: { x: tr.x, y: tr.y, escala: tr.escala, rotacio: tr.rotacio },
        snapshot: e,
        tRel: Math.max(0, rep.t - f.clip.inici),
        id: f.clip.id,
      };
    } else if (punters.current.size === 1 && ev.target === frame.current) seleccionaAlPunt(ev);
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    if (!punters.current.has(ev.pointerId)) return;
    punters.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const g = gest2.current;
    if (!g || punters.current.size < 2) return;
    const [p1, p2] = Array.from(punters.current.values());
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const a = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const v = {
      x: Math.round((g.base.x + (cx - g.c0.x) / (F.w * k)) * 1000) / 1000,
      y: Math.round((g.base.y + (cy - g.c0.y) / (F.h * k)) * 1000) / 1000,
      escala: Math.round(Math.min(8, Math.max(0.05, g.base.escala * (d / Math.max(1, g.d0)))) * 1000) / 1000,
      rotacio: Math.round((g.base.rotacio + ((a - g.a0) * 180) / Math.PI) * 10) / 10,
    };
    ed.canvia("Transforma", () => mouTransform(g.snapshot, g.id, v, g.tRel, format), `gest:${g.id}`);
  };
  const onPointerUp = (ev: React.PointerEvent) => {
    punters.current.delete(ev.pointerId);
    if (gest2.current && punters.current.size < 2) {
      gest2.current = null;
      ed.tancaGrup();
    }
  };

  // Subtítols: arrossegar en vertical canvia la posició del format
  const arrSub = useRef<{ y0: number; v0: number } | null>(null);
  const onSubtitol = editable
    ? (ev: React.PointerEvent) => {
        ev.stopPropagation();
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        const v0 = e.subtitols.posicioY[format] ?? 0.7;
        arrSub.current = { y0: ev.clientY, v0 };
        const el = ev.currentTarget as HTMLElement;
        const mou = (m: PointerEvent) => {
          if (!arrSub.current) return;
          const y = Math.min(0.95, Math.max(0.05, arrSub.current.v0 + (m.clientY - arrSub.current.y0) / (F.h * k)));
          ed.canvia("Posició dels subtítols", (x) => ({ ...x, subtitols: { ...x.subtitols, posicioY: { ...x.subtitols.posicioY, [format]: Math.round(y * 1000) / 1000 } } }), "subtitols:y");
        };
        const fi = () => {
          arrSub.current = null;
          ed.tancaGrup();
          el.removeEventListener("pointermove", mou);
          el.removeEventListener("pointerup", fi);
        };
        el.addEventListener("pointermove", mou);
        el.addEventListener("pointerup", fi);
      }
    : undefined;

  const textEditat = editaText ? trobaClip(e, editaText)?.clip : null;
  const onGrafic = useMemo(
    () =>
      editable
        ? (id: string, ev: React.PointerEvent) => {
            ev.stopPropagation();
            selecciona([id], ev.shiftKey ? "alterna" : "substitueix");
          }
        : undefined,
    [editable, selecciona],
  );

  return (
    <section aria-label="Visor" className="flex-1 min-w-0 min-h-0 flex flex-col bg-studio-0">
      {!mobil && (
        <div className="h-28 px-8 flex items-center gap-6 border-b border-studio-line bg-studio-1 shrink-0">
          <SelectorFormat />
          <div className="flex-1" />
          {estat.aproximada && <span className="font-mono text-[11px] text-studio-text-3" title="Sense WebGL2: els efectes i les transicions són aproximats">Aproximada</span>}
          {estat.simplificat && <span className="font-mono text-[11px] text-studio-text-3" title="Hi ha més capes de vídeo de les que es poden descodificar alhora">Capes simplificades</span>}
          <DiagnosiAudio />
          <SelectorQualitat />
          {estat.audioReserva && <span className="font-mono text-[11px] text-studio-text-3" title="Aquest navegador no permet el ducking a la previsualització">Àudio simplificat</span>}
          {resBaixa != null && (
            <span className="inline-flex items-center gap-4 font-mono text-[11px] text-studio-text-2" title="Resolució d'origen baixa: es veurà borrós">
              <AlertTriangle size={12} className="text-warn" aria-hidden />
              {resBaixa} px
            </span>
          )}
          <BotoIcona icona={Grid2x2} label="Guies de zona segura" commuta actiu={guies} onClick={() => setGuies((g) => !g)} />
          <BotoIcona
            icona={completa ? Minimize2 : Maximize2}
            label={completa ? "Surt de la pantalla completa" : "Pantalla completa"}
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
              else escenari.current?.parentElement?.requestFullscreen?.().catch(() => undefined);
            }}
          />
        </div>
      )}
      <div ref={escenari} className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <div
          ref={frame}
          className="relative bg-black outline outline-1 outline-black touch-none select-none"
          style={{ width: mida.w, height: mida.h }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <canvas ref={canvas} className="absolute inset-0 w-full h-full pointer-events-none" aria-label="Previsualització" role="img" />
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <CapesEscena
              capa="grafics"
              edicio={e}
              k={k}
              frame={frame}
              seleccionat={seleccio[0] ?? null}
              onPointerDown={onGrafic}
              onDoubleClick={setEditaText}
              onSubtitolPointerDown={onSubtitol}
            />
          </div>
          {(guies || (mobil && seleccio.length > 0)) && <GuiesSegures format={format} />}
          {/* Manipulació directa (caixa, nanses, pinça): capa del registre «p8.transforma» */}
          {/* v3: capes del visor del registre (scopes, camins de moviment, seguiment…) */}
          {CAPES_VISOR.filter((x) => x.visible(c)).map((x) => {
            const C = x.Component;
            return <C key={x.id} k={k} w={F.w} h={F.h} />;
          })}
          {textEditat && textEditat.tipus === "text" && (
            <EditorTextEnLinia
              valor={textEditat.text}
              onDesa={(v) => {
                ed.canvia("Edita el text", (x) => actualitzaClip(x, textEditat.id, (cc) => {
                  if (cc.tipus === "text") cc.text = v;
                }));
                setEditaText(null);
              }}
              onCancela={() => setEditaText(null)}
            />
          )}
          {children}
          <AvisAudioBloquejat mobil={mobil} />
        </div>
      </div>
    </section>
  );
}

function EditorTextEnLinia({ valor, onDesa, onCancela }: { valor: string; onDesa: (v: string) => void; onCancela: () => void }) {
  const [v, setV] = useState(valor);
  return (
    <div className="absolute inset-x-12 top-1/2 -translate-y-1/2 z-20">
      <textarea
        autoFocus
        aria-label="Text"
        value={v}
        onChange={(ev) => setV(ev.target.value)}
        onBlur={() => onDesa(v)}
        onKeyDown={(ev) => {
          ev.stopPropagation();
          if (ev.key === "Escape") onCancela();
          else if (ev.key === "Enter" && !ev.shiftKey) {
            ev.preventDefault();
            onDesa(v);
          }
        }}
        rows={3}
        className="w-full p-8 text-[15px] leading-[1.4] bg-studio-1/95 text-studio-text border border-accent rounded-[4px] outline-none resize-none"
      />
    </div>
  );
}

/** Canvia una propietat (auto-key) del clip seleccionat des de fora del visor */
export function useCanviaPropietat() {
  const { ed, rep } = useEditor();
  return useCallback(
    (clipId: string, prop: string, v: number, etiqueta: string, clau?: string) => {
      ed.canvia(
        etiqueta,
        (x) => {
          const f = trobaClip(x, clipId);
          if (!f) return x;
          return canviaPropietat(x, clipId, prop, v, Math.max(0, rep.t - f.clip.inici));
        },
        clau,
      );
    },
    [ed, rep],
  );
}

/**
 * Capes del visor que depenen de l'escena de cada fotograma (gràfics DOM i
 * nanses). Són les úniques que es tornen a renderitzar durant la reproducció.
 */
const CapesEscena = memo(function CapesEscena({
  capa,
  edicio,
  k,
  frame,
  seleccionat,
  onPointerDown,
  onDoubleClick,
  onSubtitolPointerDown,
}: {
  capa: "grafics" | "nanses";
  edicio: Edicio;
  k: number;
  frame: React.RefObject<HTMLDivElement>;
  seleccionat?: string | null;
  onPointerDown?: (id: string, ev: React.PointerEvent) => void;
  onDoubleClick?: (id: string) => void;
  onSubtitolPointerDown?: (ev: React.PointerEvent) => void;
}) {
  const { rep, seleccio } = useEditor();
  const sel = seleccio.length === 1 ? seleccio[0] : null;
  const firma = useCallback(
    (es: Escena | null) => {
      if (capa === "grafics") return firmaGrafics(es);
      if (!sel || !es) return "";
      // Nanses: la caixa de la capa seleccionada (o, si és un gràfic, el seu estat animat)
      const cp = es.principal.tipus === "simple" ? [es.principal.capa] : es.principal.tipus === "transicio" ? [es.principal.a, es.principal.b] : [];
      const c = [...cp, ...es.superposicions].find((x) => x.clipId === sel);
      if (c) return `${c.desti.cx},${c.desti.cy},${c.desti.w},${c.desti.h},${c.desti.rotacio}`;
      const g = es.grafics.find((x) => x.clip.id === sel);
      return g ? firmaGrafics({ ...es, grafics: [g], subtitol: null, barra: null }) : "-";
    },
    [capa, sel],
  );
  const escena = useEscena(rep, firma);
  // Edició provisional mentre s'arrossega al visor (subtítols): sense re-renderitzar l'editor
  const transitoria = useMagatzem(edicioTransitoria);
  if (capa === "nanses") return <Nanses escena={escena} k={k} frame={frame} />;
  return (
    <CapaGrafics
      escena={escena}
      edicio={transitoria ?? edicio}
      k={k}
      seleccionat={seleccionat}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onSubtitolPointerDown={onSubtitolPointerDown}
    />
  );
});
