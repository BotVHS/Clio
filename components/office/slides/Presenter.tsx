"use client";

/**
 * Mode presentació a pantalla completa: transicions, animacions d'entrada, teclat
 * (→/Espai/AvPàg, ←/RePàg, Inici/Fi, número+Intro, B/W pantalla negra/blanca, Esc),
 * clic per avançar, lliscar en tàctil, punter làser i vista del presentador
 * (diapositiva actual i següent, notes, cronòmetre).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X, Crosshair, Square, MonitorPlay, Timer, RotateCcw, Pause, Play } from "lucide-react";
import type { DeckModel, SlideElement, SlideModel, Animation } from "@/lib/office/slides/model";
import { SlideContent, SlideStyles, SlideView } from "./render";

const KEYFRAMES = `
@keyframes clio-tr-fade{from{opacity:0}to{opacity:1}}
@keyframes clio-tr-zoom{from{opacity:0;transform:scale(.35)}to{opacity:1;transform:scale(1)}}
@keyframes clio-tr-push-l{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes clio-tr-push-r{from{transform:translateX(-100%)}to{transform:translateX(0)}}
@keyframes clio-tr-push-u{from{transform:translateY(100%)}to{transform:translateY(0)}}
@keyframes clio-tr-push-d{from{transform:translateY(-100%)}to{transform:translateY(0)}}
@keyframes clio-tr-out-l{from{transform:translateX(0)}to{transform:translateX(-100%)}}
@keyframes clio-tr-out-r{from{transform:translateX(0)}to{transform:translateX(100%)}}
@keyframes clio-tr-out-u{from{transform:translateY(0)}to{transform:translateY(-100%)}}
@keyframes clio-tr-out-d{from{transform:translateY(0)}to{transform:translateY(100%)}}
@keyframes clio-tr-wipe-l{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-tr-wipe-r{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-tr-wipe-u{from{clip-path:inset(100% 0 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-tr-wipe-d{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-tr-split{from{clip-path:inset(0 50% 0 50%)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-tr-dissolve{0%{opacity:0;filter:blur(6px)}100%{opacity:1;filter:blur(0)}}
@keyframes clio-tr-flip{from{transform:perspective(1600px) rotateY(-90deg);opacity:.2}to{transform:perspective(1600px) rotateY(0);opacity:1}}
@keyframes clio-an-fade{from{opacity:0}to{opacity:1}}
@keyframes clio-an-zoom{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:scale(1)}}
@keyframes clio-an-float{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:translateY(0)}}
@keyframes clio-an-fly-d{from{transform:translateY(110vh)}to{transform:translateY(0)}}
@keyframes clio-an-fly-u{from{transform:translateY(-110vh)}to{transform:translateY(0)}}
@keyframes clio-an-fly-l{from{transform:translateX(-110vw)}to{transform:translateX(0)}}
@keyframes clio-an-fly-r{from{transform:translateX(110vw)}to{transform:translateX(0)}}
@keyframes clio-an-wipe-d{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-an-wipe-u{from{clip-path:inset(100% 0 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-an-wipe-l{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes clio-an-wipe-r{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
`;

/** Grups d'animació d'una diapositiva: el grup 0 (si n'hi ha) s'inicia sol */
export function animationGroups(slide: SlideModel): { auto: boolean; groups: { el: SlideElement; a: Animation; delay: number }[][] } {
  const anims = slide.elements.filter((e) => e.animation && !e.hidden).sort((a, b) => a.animation!.order - b.animation!.order);
  const groups: { el: SlideElement; a: Animation; delay: number }[][] = [];
  let auto = false;
  let t = 0;
  anims.forEach((el, i) => {
    const a = el.animation!;
    const trig = a.trigger ?? "click";
    if (trig === "click" || !groups.length) {
      if (i === 0 && trig !== "click") auto = true;
      groups.push([]);
      t = 0;
    }
    const g = groups[groups.length - 1];
    if (trig === "after" && g.length) {
      const prev = g[g.length - 1];
      t = prev.delay + prev.a.durationMs;
    }
    g.push({ el, a, delay: t + (a.delayMs ?? 0) });
  });
  return { auto, groups };
}

function animStyle(a: Animation, delay: number, el: SlideElement): CSSProperties {
  const dir = a.dir ?? "d";
  const name = a.type === "appear" ? "clio-an-fade" : a.type === "fly" ? `clio-an-fly-${dir}` : a.type === "wipe" ? `clio-an-wipe-${dir}` : `clio-an-${a.type}`;
  const dur = a.type === "appear" ? 1 : a.durationMs;
  return {
    position: "absolute", inset: 0,
    animation: `${name} ${dur}ms cubic-bezier(.2,.7,.2,1) ${delay}ms both`,
    transformOrigin: `${el.x + el.w / 2}px ${el.y + el.h / 2}px`,
    ...(a.type === "wipe" ? { clipPath: undefined } : {}),
  };
}

function transitionStyle(s: SlideModel, entering: boolean): CSSProperties {
  const t = s.transition;
  if (!t || t.type === "none" || t.type === "cut") return {};
  const d = t.durationMs || 700;
  const dir = t.dir ?? "l";
  const ease = "cubic-bezier(.3,.7,.2,1)";
  if (!entering) {
    if (t.type === "push") return { animation: `clio-tr-out-${dir} ${d}ms ${ease} both` };
    return {};
  }
  switch (t.type) {
    case "fade": return { animation: `clio-tr-fade ${d}ms ease both` };
    case "zoom": return { animation: `clio-tr-zoom ${d}ms ${ease} both` };
    case "push": case "cover": return { animation: `clio-tr-push-${dir} ${d}ms ${ease} both` };
    case "wipe": return { animation: `clio-tr-wipe-${dir} ${d}ms ${ease} both` };
    case "split": return { animation: `clio-tr-split ${d}ms ${ease} both` };
    case "dissolve": return { animation: `clio-tr-dissolve ${d}ms ease both` };
    case "flip": return { animation: `clio-tr-flip ${d}ms ${ease} both` };
    default: return { animation: `clio-tr-fade ${d}ms ease both` };
  }
}

interface Props {
  deck: DeckModel;
  startIndex: number;
  presenterView?: boolean;
  onExit: (lastIndex: number) => void;
  /** Mode lectura: dins la finestra, sense pantalla completa */
  windowed?: boolean;
}

export function Presenter({ deck, startIndex, presenterView = false, onExit, windowed = false }: Props) {
  const visible = useMemo(() => {
    const v = deck.slides.map((s, i) => ({ s, i })).filter((x) => !x.s.hidden);
    return v.length ? v : deck.slides.map((s, i) => ({ s, i }));
  }, [deck.slides]);
  const startPos = Math.max(0, visible.findIndex((v) => v.i >= startIndex));
  const [pos, setPos] = useState(startPos === -1 ? 0 : startPos);
  const [prevPos, setPrevPos] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [blank, setBlank] = useState<null | "black" | "white">(null);
  const [laser, setLaser] = useState(false);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const [chrome, setChrome] = useState(true);
  const [typed, setTyped] = useState("");
  const [presenter, setPresenter] = useState(presenterView);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [vp, setVp] = useState({ w: 1280, h: 720 });
  const rootRef = useRef<HTMLDivElement>(null);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const cur = visible[pos];
  const slide = cur?.s;
  const curIdxRef = useRef(startIndex);
  curIdxRef.current = cur?.i ?? startIndex;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const groups = useMemo(() => (slide ? animationGroups(slide) : { auto: false, groups: [] }), [slide]);

  // Entrada a la diapositiva: el grup automàtic es mostra de seguida
  useEffect(() => { setStep(groups.auto ? 1 : 0); }, [pos, groups.auto]);

  const exit = useCallback(() => {
    // En sortir de pantalla completa, l'esdeveniment fullscreenchange crida onExit
    if (document.fullscreenElement && !windowed) { document.exitFullscreen().catch(() => onExit(cur?.i ?? startIndex)); return; }
    onExit(cur?.i ?? startIndex);
  }, [cur?.i, onExit, startIndex, windowed]);

  const go = useCallback((p: number, opts: { allSteps?: boolean } = {}) => {
    if (p < 0 || p >= visible.length) return;
    setPrevPos(pos);
    setPos(p);
    if (opts.allSteps) {
      const g = animationGroups(visible[p].s);
      setTimeout(() => setStep(g.groups.length), 0);
    }
    setBlank(null);
  }, [pos, visible]);

  const next = useCallback(() => {
    if (blank) { setBlank(null); return; }
    if (step < groups.groups.length) { setStep((s) => s + 1); return; }
    if (pos < visible.length - 1) go(pos + 1);
    else if (!windowed) setBlank("black");
  }, [blank, step, groups.groups.length, pos, visible.length, go, windowed]);

  const prev = useCallback(() => {
    if (blank) { setBlank(null); return; }
    if (step > (groups.auto ? 1 : 0)) { setStep((s) => s - 1); return; }
    if (pos > 0) go(pos - 1, { allSteps: true });
  }, [blank, step, groups.auto, pos, go]);

  // Pantalla completa
  useEffect(() => {
    if (windowed) return;
    const el = rootRef.current;
    el?.requestFullscreen?.().catch(() => { /* el navegador pot denegar-ho: es mostra a tota la finestra */ });
    const onFs = () => { if (!document.fullscreenElement) onExitRef.current(curIdxRef.current); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mida de la finestra
  useEffect(() => {
    const upd = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    upd();
    window.addEventListener("resize", upd);
    return () => window.removeEventListener("resize", upd);
  }, []);

  // Cronòmetre
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [paused]);

  // Avançar automàticament
  useEffect(() => {
    const ms = slide?.transition?.advanceAfterMs;
    if (!ms || step < groups.groups.length) return;
    const t = setTimeout(() => next(), ms);
    return () => clearTimeout(t);
  }, [slide, step, groups.groups.length, next]);

  // Teclat
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (/^[0-9]$/.test(k)) { setTyped((t) => (t + k).slice(-4)); return; }
      if (k === "Enter" && typed) {
        const n = Number(typed) - 1;
        const p = visible.findIndex((v) => v.i === n);
        if (p >= 0) go(p);
        setTyped("");
        return;
      }
      setTyped("");
      switch (k) {
        case "ArrowRight": case "ArrowDown": case " ": case "PageDown": case "Enter": case "n": case "N":
          e.preventDefault(); next(); break;
        case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": case "p": case "P":
          e.preventDefault(); prev(); break;
        case "Home": e.preventDefault(); go(0); break;
        case "End": e.preventDefault(); go(visible.length - 1); break;
        case "b": case "B": case ".": setBlank((b) => (b === "black" ? null : "black")); break;
        case "w": case "W": case ",": setBlank((b) => (b === "white" ? null : "white")); break;
        case "l": case "L": setLaser((l) => !l); break;
        case "Escape": e.preventDefault(); exit(); break;
        default: break;
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [next, prev, go, exit, typed, visible]);

  const showChrome = () => {
    setChrome(true);
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => setChrome(false), 2500);
  };
  useEffect(() => { showChrome(); return () => { if (chromeTimer.current) clearTimeout(chromeTimer.current); }; }, []);

  if (!mounted || !slide) return null;

  const stage = (width: number, height: number, interactive = true): ReactNode => {
    const scale = Math.min(width / deck.widthPt, height / deck.heightPt);
    const sw = deck.widthPt * scale, sh = deck.heightPt * scale;
    const hidden = new Set<string>();
    const animating = new Map<string, { a: Animation; delay: number }>();
    groups.groups.forEach((g, gi) => g.forEach((it) => {
      if (gi >= step) hidden.add(it.el.id);
      else if (gi === step - 1) animating.set(it.el.id, { a: it.a, delay: it.delay });
    }));
    const prevSlide = prevPos !== null && prevPos !== pos ? visible[prevPos]?.s : null;
    const content = (s: SlideModel, idx: number, h: Set<string> | undefined, anim: Map<string, { a: Animation; delay: number }> | undefined) => (
      <div style={{ position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <SlideContent
          deck={deck}
          slide={s}
          index={idx}
          links={interactive}
          hiddenIds={h}
          renderElement={anim && anim.size ? (el, node) => {
            const an = anim.get(el.id);
            return an ? <div key={el.id + step} style={animStyle(an.a, an.delay, el)}>{node}</div> : node;
          } : undefined}
        />
      </div>
    );
    return (
      <div style={{ position: "relative", width: sw, height: sh, overflow: "hidden", background: "#000" }}>
        {prevSlide && (
          <div key={"p" + prevPos} style={{ position: "absolute", inset: 0, ...transitionStyle(slide, false) }}>{content(prevSlide, visible[prevPos!].i, undefined, undefined)}</div>
        )}
        <div key={"c" + pos} style={{ position: "absolute", inset: 0, ...(prevSlide ? transitionStyle(slide, true) : {}) }} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setPrevPos(null); }}>
          {content(slide, cur.i, hidden, animating)}
        </div>
        {blank && <div style={{ position: "absolute", inset: 0, background: blank === "black" ? "#000" : "#fff", transition: "opacity .2s" }} />}
      </div>
    );
  };

  const fmt = (s: number) => `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const nextVisible = visible[pos + 1];

  const onPointerDown = (e: React.PointerEvent) => {
    touchStart.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = touchStart.current;
    touchStart.current = null;
    if (!s) return;
    if ((e.target as HTMLElement).closest("a,button,[data-chrome]")) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) next(); else prev(); return; }
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && e.button === 0) next();
  };

  const toolbarBtn = "inline-flex items-center justify-center w-[34px] h-[34px] rounded-full text-white/85 hover:text-white hover:bg-white/15 transition-colors";

  const node = (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Presentació"
      className="fixed inset-0 z-[600] select-none"
      style={{ background: presenter ? "#14171c" : "#000", cursor: laser ? "none" : chrome ? "default" : "none" }}
      onMouseMove={(e) => { showChrome(); if (laser) setMouse({ x: e.clientX, y: e.clientY }); }}
      onContextMenu={(e) => { e.preventDefault(); prev(); }}
    >
      <style>{KEYFRAMES}</style>
      <SlideStyles />
      {!presenter ? (
        <div className="absolute inset-0 flex items-center justify-center" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          {stage(vp.w, vp.h)}
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col text-white">
          <div className="flex items-center gap-12 px-16 h-[48px] border-b border-white/10 shrink-0">
            <span className="text-[13px] font-medium text-white/80">Vista del presentador</span>
            <span className="flex-1" />
            <span className="inline-flex items-center gap-6 text-[13px] tabular-nums"><Timer size={14} /> {fmt(elapsed)}</span>
            <button type="button" className={toolbarBtn} onClick={() => setPaused((p) => !p)} title={paused ? "Reprendre" : "Pausa"} aria-label={paused ? "Reprendre" : "Pausa"}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
            <button type="button" className={toolbarBtn} onClick={() => setElapsed(0)} title="Reiniciar el cronòmetre" aria-label="Reiniciar el cronòmetre"><RotateCcw size={15} /></button>
            <span className="text-[13px] tabular-nums text-white/70">{new Date().toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit" })}</span>
            <button type="button" className={toolbarBtn} onClick={() => setPresenter(false)} title="Mostrar només la diapositiva" aria-label="Mostrar només la diapositiva"><MonitorPlay size={15} /></button>
            <button type="button" className={toolbarBtn} onClick={exit} title="Finalitzar la presentació (Esc)" aria-label="Finalitzar la presentació"><X size={16} /></button>
          </div>
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-16 p-16">
            <div className="flex-[1.6] min-w-0 min-h-0 flex flex-col gap-8">
              <div className="text-[12px] text-white/60">Diapositiva actual · {cur.i + 1} de {deck.slides.length}</div>
              <div className="flex-1 min-h-0 flex items-center justify-center" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
                {stage(Math.min(vp.w * (vp.w >= 1024 ? 0.58 : 0.92), 1400), vp.h * (vp.w >= 1024 ? 0.72 : 0.42))}
              </div>
              <div className="flex items-center justify-center gap-8">
                <button type="button" className={toolbarBtn} onClick={prev} aria-label="Anterior"><ChevronLeft size={18} /></button>
                <span className="text-[13px] tabular-nums w-[70px] text-center">{pos + 1} / {visible.length}</span>
                <button type="button" className={toolbarBtn} onClick={next} aria-label="Següent"><ChevronRight size={18} /></button>
                <button type="button" className={toolbarBtn} onClick={() => setBlank((b) => (b === "black" ? null : "black"))} title="Pantalla negra (B)" aria-label="Pantalla negra"><Square size={15} fill="currentColor" /></button>
                <button type="button" className={toolbarBtn} onClick={() => setLaser((l) => !l)} title="Punter làser (L)" aria-label="Punter làser"><Crosshair size={15} /></button>
              </div>
            </div>
            <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-12">
              <div className="text-[12px] text-white/60">Següent</div>
              <div className="rounded-[6px] overflow-hidden bg-black/40 self-start">
                {nextVisible ? <SlideView deck={deck} slide={nextVisible.s} index={nextVisible.i} width={Math.min(360, vp.w * 0.3)} /> : <div className="w-[240px] h-[135px] flex items-center justify-center text-[12px] text-white/50">Final de la presentació</div>}
              </div>
              <div className="text-[12px] text-white/60">Notes</div>
              <div className="flex-1 min-h-[80px] overflow-auto rounded-[6px] bg-white/5 p-12 text-[16px] leading-relaxed whitespace-pre-wrap">{slide.notes || <span className="text-white/40">Sense notes</span>}</div>
            </div>
          </div>
        </div>
      )}
      {/* Barra flotant */}
      {!presenter && (
        <div data-chrome className={`absolute left-16 bottom-16 flex items-center gap-2 px-6 py-4 rounded-full bg-black/55 backdrop-blur transition-opacity ${chrome ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
          <button type="button" className={toolbarBtn} onClick={prev} aria-label="Anterior"><ChevronLeft size={18} /></button>
          <span className="text-[12.5px] text-white/85 tabular-nums px-6">{typed ? `Anar a ${typed}…` : `${cur.i + 1} / ${deck.slides.length}`}</span>
          <button type="button" className={toolbarBtn} onClick={next} aria-label="Següent"><ChevronRight size={18} /></button>
          <button type="button" className={toolbarBtn} onClick={() => setLaser((l) => !l)} title="Punter làser (L)" aria-label="Punter làser" aria-pressed={laser}><Crosshair size={15} /></button>
          <button type="button" className={toolbarBtn} onClick={() => setPresenter(true)} title="Vista del presentador" aria-label="Vista del presentador"><MonitorPlay size={15} /></button>
          <button type="button" className={toolbarBtn} onClick={exit} title="Finalitzar (Esc)" aria-label="Finalitzar la presentació"><X size={16} /></button>
        </div>
      )}
      {laser && mouse && (
        <div aria-hidden className="pointer-events-none fixed rounded-full" style={{ left: mouse.x - 7, top: mouse.y - 7, width: 14, height: 14, background: "radial-gradient(circle, #ff3b30 0%, #ff3b30 45%, rgba(255,59,48,0.25) 70%, transparent 72%)", boxShadow: "0 0 12px 4px rgba(255,40,30,0.6)" }} />
      )}
    </div>
  );
  return createPortal(node, document.body);
}
