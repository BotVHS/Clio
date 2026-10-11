"use client";

/**
 * Línia de temps mòbil (model CapCut, v2-pla.md §11.2): capçal FIX al centre i
 * el contingut es desplaça (un dit = scroll, mai no mou clips per error).
 *
 * Una fila per pista: les visuals (superposicions, textos) a dalt, la principal
 * (miniatures) al mig i les d'ÀUDIO (música, veu en off, efectes; amb ona i
 * botó de silenci) a sota. Gestos (./gestos.ts, Pointer Events):
 *   - toc: selecciona (en mode de selecció múltiple, afegeix/treu);
 *   - pressió llarga (vibració curta) i deixar anar: menú contextual del clip;
 *   - pressió llarga i arrossegar: mou el clip al llarg del temps i entre
 *     pistes, amb auto-scroll a les vores i imantació (capçal, vores, 0);
 *   - nanses de retall de ≥ 44 px a la selecció;
 *   - pinça amb dos dits: zoom.
 * `touch-action: pan-x pan-y` al contenidor (scroll natiu); durant un
 * arrossegament, un retall o una pinça, `touchmove` es cancel·la (listener no
 * passiu) perquè el navegador no desplaci alhora.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, AudioLines, Image as ImageIcon, Plus, Type, Volume2, VolumeX } from "lucide-react";
import { mouClip, retallaClip } from "@/lib/altaveu/accions-edicio";
import { alternaEstatPista } from "@/lib/altaveu/accions/muntatge";
import { pistaPrincipal, type Clip, type ClipAudio, type ClipVideo, type Edicio, type Pista } from "@/lib/altaveu/edicio";
import { duradaClip, fiClip } from "@/lib/altaveu/temps";
import { Miniatures, OnaClip, colorOna, fonsBloc } from "../timeline/Blocs";
import { nomClip } from "../timeline/util";
import { useEditor } from "../EditorContext";
import { alFotograma, formatTC } from "../format";
import { FOCUS } from "../ui";
import { ALT_PRINCIPAL, GestClip, RETARD_LLARG, autoScroll, filaAY, filesMobil, imanta, imantaClip, zonaNansa, zoomPinca } from "./gestos";

const ALT_CAPCALERA = 18;
const AMPLE_ETIQUETA = 36;

function IconaPista({ p }: { p: Pista }) {
  if (p.tipus === "grafics") return <Type size={14} aria-hidden />;
  if (p.tipus === "audio") return <AudioLines size={14} aria-hidden />;
  return <ImageIcon size={14} aria-hidden />;
}

interface Arrossegament {
  g: GestClip;
  clipId: string;
  pistaId: string;
  pointerId: number;
  el: HTMLElement;
  snapshot: Edicio;
  inici0: number;
  durada: number;
  scroll0: number;
  timer: number;
  punts: number[];
  x: number;
  y: number;
  avisat: boolean;
}

interface Retall {
  id: string;
  costat: "inici" | "fi";
  x0: number;
  scroll0: number;
  t0: number;
  snapshot: Edicio;
  punts: number[];
  x: number;
}

export function TimelineMobil({
  onAfegeix,
  onTransicio,
  onMenu,
  multi = false,
}: {
  onAfegeix: () => void;
  onTransicio: (id: string) => void;
  /** pressió llarga sense moure's: menú contextual del clip */
  onMenu?: (clipId: string) => void;
  /** mode de selecció múltiple (un toc afegeix o treu) */
  multi?: boolean;
}) {
  const { e, ed, rep, seleccio, selecciona, recursos, limits, editable, seleccionaTransicio } = useEditor();
  const scroll = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(48);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const [ample, setAmple] = useState(360);
  const [scrollTop, setScrollTop] = useState(0);
  const programat = useRef(false);
  const ultimScrollLeft = useRef(0);
  const principal = pistaPrincipal(e);
  const durada = rep.durada;
  const fps = e.fps || 30;
  const { files, alt: altContingut } = useMemo(() => filesMobil(e), [e]);
  const filaDe = useMemo(() => new Map(files.map((f) => [f.pista.id, f])), [files]);
  const [premut, setPremut] = useState<string | null>(null);
  const [guia, setGuia] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAmple(el.clientWidth));
    ro.observe(el);
    setAmple(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Capçal fix: el temps mou el desplaçament
  useEffect(
    () =>
      rep.subscriu((t) => {
        const el = scroll.current;
        if (!el) return;
        const x = t * pps;
        if (Math.abs(el.scrollLeft - x) > 0.5) {
          programat.current = true;
          el.scrollLeft = x;
          ultimScrollLeft.current = el.scrollLeft;
        }
      }),
    [rep, pps],
  );
  const onScroll = () => {
    const el = scroll.current;
    if (!el) return;
    if (el.scrollTop !== scrollTop) setScrollTop(el.scrollTop);
    // Només el desplaçament horitzontal mou el capçal (el vertical és per veure més pistes)
    if (Math.abs(el.scrollLeft - ultimScrollLeft.current) < 0.5) return;
    ultimScrollLeft.current = el.scrollLeft;
    if (programat.current) {
      programat.current = false;
      return;
    }
    if (rep.estatActual.reproduint) rep.pausa();
    rep.seek(alFotograma(el.scrollLeft / pps, fps));
  };

  // ─── Estat dels gestos ──────────────────────────────────────────────────────
  const arr = useRef<Arrossegament | null>(null);
  const vora = useRef<Retall | null>(null);
  const punters = useRef(new Map<number, number>());
  const pinca = useRef<{ d0: number; pps0: number } | null>(null);
  const raf = useRef(0);

  // touchmove no passiu: mentre s'arrossega, es retalla o es fa pinça, el navegador no desplaça
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const bloqueja = (ev: TouchEvent) => {
      if (pinca.current || vora.current || arr.current?.g.bloquejaScroll || ev.touches.length > 1) ev.preventDefault();
    };
    el.addEventListener("touchmove", bloqueja, { passive: false });
    return () => el.removeEventListener("touchmove", bloqueja);
  }, []);

  /** Punts d'imantació: 0, capçal i vores dels altres clips */
  const puntsImant = useCallback(
    (excepte: string): number[] => {
      const out = [0, rep.t];
      for (const p of e.pistes) for (const c of p.clips as Clip[]) if (c.id !== excepte) out.push(c.inici, fiClip(c));
      return out;
    },
    [e, rep],
  );

  const aplicaArrossegament = useCallback(() => {
    const a = arr.current;
    const el = scroll.current;
    if (!a || a.g.fase !== "arrossega" || !el) return;
    const dx = a.x - a.g.x0 + (el.scrollLeft - a.scroll0);
    const brut = Math.max(0, a.inici0 + dx / ppsRef.current);
    const im = imantaClip(brut, a.durada, a.punts, ppsRef.current);
    const t = alFotograma(Math.max(0, im.inici), fps);
    setGuia(im.punt);
    const r = el.getBoundingClientRect();
    const fila = filaAY(a.y - r.top + el.scrollTop, files);
    const pistaId = fila?.pista.id ?? a.pistaId;
    ed.canvia("Mou el clip", () => {
      const nou = mouClip(a.snapshot, a.clipId, { pistaId, t });
      // Pista incompatible (p. ex. un àudio sobre una de vídeo): es queda a la seva
      return nou === a.snapshot && pistaId !== a.pistaId ? mouClip(a.snapshot, a.clipId, { pistaId: a.pistaId, t }) : nou;
    }, `mou:${a.clipId}`);
  }, [ed, files, fps]);

  const aplicaRetall = useCallback(() => {
    const v = vora.current;
    const el = scroll.current;
    if (!v || !el) return;
    const dx = v.x - v.x0 + (el.scrollLeft - v.scroll0);
    const im = imanta(v.t0 + dx / ppsRef.current, v.punts, ppsRef.current);
    setGuia(im.punt);
    const t = alFotograma(im.t, fps);
    ed.canvia("Retalla", () => retallaClip(v.snapshot, v.id, v.costat, t, { limits }), `vora:${v.id}`);
  }, [ed, fps, limits]);

  /** Auto-scroll a les vores mentre s'arrossega o es retalla */
  const bucleAutoScroll = useCallback(() => {
    raf.current = 0;
    const el = scroll.current;
    const x = arr.current?.g.fase === "arrossega" ? arr.current.x : vora.current?.x;
    if (!el || x == null) return;
    const r = el.getBoundingClientRect();
    const v = autoScroll(x, r.left, r.right);
    if (!v) return;
    el.scrollLeft = Math.max(0, el.scrollLeft + v);
    if (arr.current) aplicaArrossegament();
    else aplicaRetall();
    raf.current = window.requestAnimationFrame(bucleAutoScroll);
  }, [aplicaArrossegament, aplicaRetall]);
  const engegaAutoScroll = () => {
    if (!raf.current) raf.current = window.requestAnimationFrame(bucleAutoScroll);
  };
  useEffect(() => () => window.cancelAnimationFrame(raf.current), []);

  const empassaClic = () => {
    const bloqueja = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", bloqueja, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", bloqueja, { capture: true }), 450);
  };

  const acabaArrossegament = (final: "toc" | "menu" | "arrossegat" | "res", a: Arrossegament) => {
    window.clearTimeout(a.timer);
    arr.current = null;
    setPremut(null);
    setGuia(null);
    // Després d'una pressió llarga, el navegador encara envia un «click» sintètic al mateix
    // punt: el menú (o el full) que acaba d'aparèixer-hi a sota no l'ha de rebre
    if (final === "menu" || final === "arrossegat") empassaClic();
    if (final === "arrossegat") ed.tancaGrup();
    else if (final === "toc") {
      if (multi) selecciona([a.clipId], "alterna");
      else selecciona(seleccio.length === 1 && seleccio[0] === a.clipId ? [] : [a.clipId]);
    } else if (final === "menu") {
      if (!(multi && seleccio.includes(a.clipId))) selecciona(multi ? [...seleccio, a.clipId] : [a.clipId]);
      onMenu?.(a.clipId);
    }
  };

  // ─── Contenidor: pinça (veu tots els punters, també els que cauen sobre clips) ─
  const onPointerDownCapture = (ev: React.PointerEvent) => {
    if (ev.pointerType === "mouse") return;
    punters.current.set(ev.pointerId, ev.clientX);
    if (punters.current.size === 2) {
      // Segon dit: s'anul·la qualsevol gest d'un dit i comença la pinça
      if (arr.current) acabaArrossegament(arr.current.g.cancela(), arr.current);
      if (vora.current) {
        vora.current = null;
        ed.tancaGrup();
      }
      const [a, b] = Array.from(punters.current.values());
      pinca.current = { d0: Math.abs(a - b) || 1, pps0: pps };
    }
  };
  const onPointerMoveCapture = (ev: React.PointerEvent) => {
    if (!punters.current.has(ev.pointerId)) return;
    punters.current.set(ev.pointerId, ev.clientX);
    if (pinca.current && punters.current.size === 2) {
      const [a, b] = Array.from(punters.current.values());
      setPps(zoomPinca(pinca.current.pps0, pinca.current.d0, Math.abs(a - b)));
    }
  };
  const onPointerUpCapture = (ev: React.PointerEvent) => {
    punters.current.delete(ev.pointerId);
    if (punters.current.size < 2) pinca.current = null;
  };

  // ─── Clip: toc, pressió llarga, arrossegar ──────────────────────────────────
  const clipDown = (ev: React.PointerEvent, c: Clip, p: Pista) => {
    if (ev.button > 0 || punters.current.size > 1) return;
    ev.stopPropagation();
    const el = ev.currentTarget as HTMLElement;
    const g = new GestClip(ev.clientX, ev.clientY, performance.now());
    const pid = ev.pointerId;
    const a: Arrossegament = {
      g,
      clipId: c.id,
      pistaId: p.id,
      pointerId: pid,
      el,
      snapshot: e,
      inici0: c.inici,
      durada: duradaClip(c),
      scroll0: scroll.current?.scrollLeft ?? 0,
      punts: puntsImant(c.id),
      x: ev.clientX,
      y: ev.clientY,
      avisat: false,
      timer: window.setTimeout(() => {
        if (arr.current !== a || g.tic(performance.now()) !== "llarg") return;
        avisaLlarg(a);
      }, RETARD_LLARG),
    };
    arr.current = a;
  };
  /** Pressió llarga reconeguda: vibració curta, el clip «s'aixeca» i captura el punter */
  const avisaLlarg = (a: Arrossegament) => {
    if (a.avisat) return;
    a.avisat = true;
    setPremut(a.clipId);
    navigator.vibrate?.(15);
    // A partir d'aquí els moviments són del clip (encara que el dit en surti)
    try {
      a.el.setPointerCapture(a.pointerId);
    } catch {
      /* el punter ja no hi és */
    }
  };
  const clipMove = (ev: React.PointerEvent) => {
    const a = arr.current;
    if (!a || ev.pointerId !== a.pointerId) return;
    a.x = ev.clientX;
    a.y = ev.clientY;
    const abans = a.g.fase;
    const fase = a.g.mou(ev.clientX, ev.clientY, performance.now());
    if (fase === "desplaca") {
      // És un scroll: el clip no es toca
      acabaArrossegament("res", a);
      return;
    }
    if (fase === "llarg" && abans === "pendent") avisaLlarg(a);
    if (fase !== "arrossega") return;
    if (!editable || (filaDe.get(a.pistaId)?.pista.bloquejada ?? false)) return;
    ev.preventDefault();
    aplicaArrossegament();
    engegaAutoScroll();
  };
  const clipUp = (ev: React.PointerEvent) => {
    const a = arr.current;
    if (!a || ev.pointerId !== a.pointerId) return;
    acabaArrossegament(a.g.allibera(performance.now()), a);
  };
  const clipCancel = (ev: React.PointerEvent) => {
    const a = arr.current;
    if (!a || ev.pointerId !== a.pointerId) return;
    acabaArrossegament(a.g.cancela(), a);
  };

  // ─── Nanses de retall ───────────────────────────────────────────────────────
  const voraDown = (ev: React.PointerEvent, c: Clip, costat: "inici" | "fi") => {
    ev.stopPropagation();
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    vora.current = { id: c.id, costat, x0: ev.clientX, x: ev.clientX, scroll0: scroll.current?.scrollLeft ?? 0, t0: costat === "inici" ? c.inici : fiClip(c), snapshot: e, punts: puntsImant(c.id) };
    navigator.vibrate?.(8);
  };
  const voraMove = (ev: React.PointerEvent) => {
    if (!vora.current) return;
    vora.current.x = ev.clientX;
    aplicaRetall();
    engegaAutoScroll();
  };
  const voraUp = () => {
    if (!vora.current) return;
    vora.current = null;
    setGuia(null);
    ed.tancaGrup();
  };

  const silenciaPista = (p: Pista) => ed.canvia(p.silenciada ? "Activa el so de la pista" : "Silencia la pista", (x) => alternaEstatPista(x, p.id, "silenciada"));

  const meitat = ample / 2;
  const amplaContingut = durada * pps;
  const sel1 = seleccio.length === 1 ? seleccio[0] : null;

  return (
    <div className="relative bg-studio-1 border-t border-studio-line select-none" style={{ WebkitTouchCallout: "none" }}>
      <div className="relative overflow-hidden" style={{ height: ALT_CAPCALERA }} aria-hidden>
        <span className="absolute left-1/2 top-2 -translate-x-1/2 font-mono text-[10px] text-studio-text-3">{formatTC(rep.t)}</span>
      </div>
      <div
        ref={scroll}
        data-testid="timeline-mobil"
        onScroll={onScroll}
        onPointerDownCapture={onPointerDownCapture}
        onPointerMoveCapture={onPointerMoveCapture}
        onPointerUpCapture={onPointerUpCapture}
        onPointerCancelCapture={onPointerUpCapture}
        onContextMenu={(ev) => ev.preventDefault()}
        className="relative overflow-auto hide-scrollbar overscroll-contain"
        style={{ touchAction: "pan-x pan-y", height: Math.min(altContingut, 44 * 5 + ALT_PRINCIPAL), maxHeight: "34dvh" }}
      >
        <div className="relative" style={{ width: amplaContingut + ample, height: altContingut }}>
          {/* Fons de les files (un toc al buit treu la selecció) */}
          {files.map((f) => (
            <div
              key={f.pista.id}
              className={`absolute inset-x-0 ${f.principal ? "bg-studio-0/40" : f.pista.tipus === "audio" ? "bg-[#1A2320]/40" : ""}`}
              style={{ top: f.top, height: f.alt }}
              onClick={(ev) => {
                if (ev.target === ev.currentTarget && !multi) selecciona([]);
              }}
            />
          ))}
          {/* Clips (una sola capa: el mateix node DOM quan el clip canvia de pista) */}
          {files.flatMap((f) =>
            (f.pista.clips as Clip[]).map((c) => {
              const w = Math.max(6, duradaClip(c) * pps - 1);
              const sel = seleccio.includes(c.id);
              const recurs = "recursId" in c && c.recursId ? recursos.get(c.recursId) : undefined;
              const pad = f.principal ? 0 : 4;
              const h = f.alt - pad * 2;
              const mut = (c.tipus === "video" || c.tipus === "audio") && (c.audio.silenciat || f.pista.silenciada);
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  data-clip={c.id}
                  aria-label={nomClip(c, recursos)}
                  aria-pressed={sel}
                  onPointerDown={(ev) => clipDown(ev, c, f.pista)}
                  onPointerMove={clipMove}
                  onPointerUp={clipUp}
                  onPointerCancel={clipCancel}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      selecciona([c.id], multi ? "alterna" : "substitueix");
                    } else if (ev.key === "ContextMenu" || (ev.shiftKey && ev.key === "F10")) onMenu?.(c.id);
                  }}
                  className={`absolute rounded-[3px] overflow-hidden text-left transition-[box-shadow,transform] duration-100 motion-reduce:transition-none ${
                    sel ? "ring-2 ring-trim z-[3]" : "ring-1 ring-black/40 z-[1]"
                  } ${premut === c.id ? "scale-[1.03] shadow-[0_6px_16px_rgba(0,0,0,0.5)] z-[5]" : ""} ${FOCUS}`}
                  style={{
                    left: meitat + c.inici * pps,
                    top: f.top + pad,
                    width: w,
                    height: h,
                    background: c.tipus === "color" ? c.color : fonsBloc(c),
                    touchAction: "pan-x pan-y",
                    WebkitUserSelect: "none",
                  }}
                >
                  {recurs && (c.tipus === "video" || c.tipus === "fotograma") && (
                    <Miniatures recurs={recurs} entrada={c.tipus === "video" ? c.entrada : c.tRecurs} velocitat={c.tipus === "video" ? c.velocitat : 1} durada={duradaClip(c)} pps={pps} h={h} fix={c.tipus === "fotograma" ? c.tRecurs : undefined} />
                  )}
                  {recurs && c.tipus === "audio" && <OnaClip recurs={recurs} clip={c as ClipAudio} ample={w} h={h} color={colorOna(c as ClipAudio)} />}
                  {recurs && c.tipus === "video" && !f.principal && <OnaClip recurs={recurs} clip={c as ClipVideo} ample={w} h={Math.round(h / 2)} />}
                  <span className="absolute left-4 top-2 right-4 text-[10px] leading-[12px] text-white/90 truncate pointer-events-none [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">
                    {mut ? "🔇 " : ""}
                    {nomClip(c, recursos)}
                  </span>
                </div>
              );
            }),
          )}
          {/* Nanses de retall (≥ 44 px) del clip seleccionat */}
          {sel1 && editable && !multi && (() => {
            for (const f of files) {
              const c = (f.pista.clips as Clip[]).find((x) => x.id === sel1);
              if (!c || f.pista.bloquejada) continue;
              const x = meitat + c.inici * pps;
              const w = Math.max(6, duradaClip(c) * pps - 1);
              return (["inici", "fi"] as const).map((costat) => {
                const z = zonaNansa(costat, x, w);
                return (
                  <span
                    key={costat}
                    role="slider"
                    aria-label={costat === "inici" ? "Retalla l'inici" : "Retalla el final"}
                    aria-valuenow={Math.round((costat === "inici" ? c.inici : fiClip(c)) * 100) / 100}
                    data-nansa={costat}
                    className="absolute z-[6] flex items-center justify-center"
                    style={{ left: z.left, width: z.width, top: f.top - 2, height: f.alt + 4, touchAction: "none" }}
                    onPointerDown={(ev) => voraDown(ev, c, costat)}
                    onPointerMove={voraMove}
                    onPointerUp={voraUp}
                    onPointerCancel={voraUp}
                  >
                    <span className="w-[12px] h-full rounded-[3px] bg-trim flex items-center justify-center shadow">
                      <span className="w-2 h-16 bg-black/50 rounded-full" />
                    </span>
                  </span>
                );
              });
            }
            return null;
          })()}
          {/* Transicions de la principal */}
          {principal &&
            e.transicions.map((tr) => {
              const b = principal.clips.find((x) => x.id === tr.clipB);
              const f = filaDe.get(principal.id);
              if (!b || !f) return null;
              return (
                <button
                  key={tr.id}
                  type="button"
                  aria-label="Transició"
                  onClick={() => {
                    seleccionaTransicio(tr.id);
                    onTransicio(tr.id);
                  }}
                  className={`absolute z-[4] -ml-14 w-28 h-28 rounded-[4px] bg-studio-2 border border-studio-line-strong text-studio-text-2 flex items-center justify-center ${FOCUS}`}
                  style={{ left: meitat + (b.inici + tr.durada / 2) * pps, top: f.top + f.alt / 2 - 14 }}
                >
                  <ArrowLeftRight size={12} aria-hidden />
                </button>
              );
            })}
          {editable && principal && (
            <button
              type="button"
              aria-label="Afegeix mitjans"
              onClick={onAfegeix}
              className={`absolute z-[2] w-40 h-40 rounded-[4px] bg-studio-text text-studio-0 flex items-center justify-center ${FOCUS}`}
              style={{ left: meitat + amplaContingut + 8, top: (filaDe.get(principal.id)?.top ?? 0) + 8 }}
            >
              <Plus size={18} aria-hidden />
            </button>
          )}
          {/* Guia d'imantació */}
          {guia != null && <div className="absolute top-0 bottom-0 w-px bg-accent z-[7] pointer-events-none" style={{ left: meitat + guia * pps }} aria-hidden />}
        </div>
      </div>
      {/* Etiquetes de les pistes (fixes a l'esquerra; segueixen el scroll vertical) */}
      <div className="absolute left-0 overflow-hidden pointer-events-none" style={{ top: ALT_CAPCALERA, width: AMPLE_ETIQUETA, bottom: 0 }}>
        <div style={{ transform: `translateY(${-scrollTop}px)` }}>
          {files.map((f) => (
            <div key={f.pista.id} className="absolute left-0 flex items-center justify-center" style={{ top: f.top, height: f.alt, width: AMPLE_ETIQUETA }}>
              {f.pista.tipus === "audio" || (f.pista.tipus === "video" && f.pista.clips.length) ? (
                <button
                  type="button"
                  aria-label={f.pista.silenciada ? `Activa el so de ${f.pista.nom}` : `Silencia ${f.pista.nom}`}
                  aria-pressed={!!f.pista.silenciada}
                  disabled={!editable}
                  onClick={() => silenciaPista(f.pista)}
                  className={`pointer-events-auto w-[34px] h-full rounded-r-[6px] bg-studio-1/90 flex items-center justify-center ${f.pista.silenciada ? "text-warn" : "text-studio-text-2"} ${FOCUS}`}
                >
                  {f.pista.silenciada ? <VolumeX size={15} aria-hidden /> : f.pista.tipus === "audio" ? <Volume2 size={15} aria-hidden /> : <IconaPista p={f.pista} />}
                </button>
              ) : (
                <span className="w-[34px] h-full rounded-r-[6px] bg-studio-1/70 flex items-center justify-center text-studio-text-3">
                  <IconaPista p={f.pista} />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      {/* Capçal fix al centre */}
      <div className="absolute bottom-0 left-1/2 w-[2px] -ml-1 bg-[#F2F2F2] pointer-events-none z-[8]" style={{ top: ALT_CAPCALERA - 2 }} aria-hidden />
    </div>
  );
}
