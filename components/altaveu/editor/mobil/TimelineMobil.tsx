"use client";

/**
 * Línia de temps mòbil (model CapCut, v2-pla.md §11.2): capçal fix al centre,
 * es desplaça el contingut; carril compacte de «capes» (superposicions, textos,
 * àudios) com a fitxes; pista principal amb miniatures, mànecs de retall a la
 * selecció i botó «+» al final. Pinça per fer zoom; pressió llarga per moure
 * una capa en el temps.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Plus } from "lucide-react";
import { carrils, mouClip, retallaClip } from "@/lib/altaveu/accions-edicio";
import { pistaPrincipal, type Clip, type EdicioV2, type Pista } from "@/lib/altaveu/edicio";
import { duradaClip, fiClip } from "@/lib/altaveu/temps";
import { Miniatures } from "../timeline/Blocs";
import { nomClip } from "../timeline/util";
import { useEditor } from "../EditorContext";
import { alFotograma, formatTC } from "../format";
import { FOCUS } from "../ui";

const COLOR_CAPA: Record<string, string> = { video: "#4A5A70", imatge: "#4A5A70", fotograma: "#4A5A70", color: "#4A4A4A", audio: "#3E5A50", text: "#3F5A55", retol: "#4F4A6A", adhesiu: "#4F4A6A" };

export function TimelineMobil({ onAfegeix, onTransicio }: { onAfegeix: () => void; onTransicio: (id: string) => void }) {
  const { e, ed, rep, seleccio, selecciona, recursos, limits, editable, seleccionaTransicio } = useEditor();
  const scroll = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(48);
  const [ample, setAmple] = useState(360);
  const programat = useRef(false);
  const principal = pistaPrincipal(e);
  const durada = rep.durada;
  const fps = e.fps || 30;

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
        }
      }),
    [rep, pps],
  );
  const onScroll = () => {
    const el = scroll.current;
    if (!el) return;
    if (programat.current) {
      programat.current = false;
      return;
    }
    if (rep.estatActual.reproduint) rep.pausa();
    rep.seek(alFotograma(el.scrollLeft / pps, fps));
  };

  // Pinça
  const punters = useRef(new Map<number, number>());
  const pinca = useRef<{ d0: number; pps0: number } | null>(null);
  const onPointerDown = (ev: React.PointerEvent) => {
    punters.current.set(ev.pointerId, ev.clientX);
    if (punters.current.size === 2) {
      const [a, b] = Array.from(punters.current.values());
      pinca.current = { d0: Math.abs(a - b) || 1, pps0: pps };
    }
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    if (!punters.current.has(ev.pointerId)) return;
    punters.current.set(ev.pointerId, ev.clientX);
    if (pinca.current && punters.current.size === 2) {
      const [a, b] = Array.from(punters.current.values());
      setPps(Math.min(400, Math.max(6, pinca.current.pps0 * (Math.abs(a - b) / pinca.current.d0))));
    }
  };
  const onPointerUp = (ev: React.PointerEvent) => {
    punters.current.delete(ev.pointerId);
    if (punters.current.size < 2) pinca.current = null;
  };

  // Capes (tot el que no és la principal), en carrils
  const capes = useMemo(() => {
    const items: Array<{ clip: Clip; pista: Pista; inici: number; fi: number }> = [];
    for (const p of e.pistes) {
      if (p === principal) continue;
      for (const c of p.clips as Clip[]) items.push({ clip: c, pista: p, inici: c.inici, fi: fiClip(c) });
    }
    return carrils(items);
  }, [e, principal]);
  const nCarrils = Math.min(3, Math.max(1, ...capes.map((c) => c.carril + 1)));

  // Pressió llarga per moure una capa
  const llarga = useRef<{ timer: number; id: string; x0: number; t0: number; snapshot: EdicioV2; pistaId: string; actiu: boolean } | null>(null);
  const capaDown = (ev: React.PointerEvent, c: Clip, p: Pista) => {
    ev.stopPropagation();
    selecciona([c.id]);
    if (!editable || p.bloquejada) return;
    const el = ev.currentTarget as HTMLElement;
    const pid = ev.pointerId;
    llarga.current = {
      id: c.id,
      x0: ev.clientX,
      t0: c.inici,
      snapshot: e,
      pistaId: p.id,
      actiu: false,
      timer: window.setTimeout(() => {
        if (!llarga.current) return;
        llarga.current.actiu = true;
        try {
          el.setPointerCapture(pid);
        } catch {
          /* res */
        }
        navigator.vibrate?.(10);
      }, 350),
    };
  };
  const capaMove = (ev: React.PointerEvent) => {
    const l = llarga.current;
    if (!l) return;
    if (!l.actiu) {
      if (Math.abs(ev.clientX - l.x0) > 8) {
        window.clearTimeout(l.timer);
        llarga.current = null;
      }
      return;
    }
    ev.preventDefault();
    const t = alFotograma(Math.max(0, l.t0 + (ev.clientX - l.x0) / pps), fps);
    ed.canvia("Mou la capa", () => mouClip(l.snapshot, l.id, { pistaId: l.pistaId, t }), `mou:${l.id}`);
  };
  const capaUp = () => {
    if (llarga.current) window.clearTimeout(llarga.current.timer);
    llarga.current = null;
    ed.tancaGrup();
  };

  // Mànecs de retall a la principal
  const vora = useRef<{ id: string; costat: "inici" | "fi"; x0: number; t0: number; snapshot: EdicioV2 } | null>(null);
  const voraDown = (ev: React.PointerEvent, c: Clip, costat: "inici" | "fi") => {
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    vora.current = { id: c.id, costat, x0: ev.clientX, t0: costat === "inici" ? c.inici : fiClip(c), snapshot: e };
  };
  const voraMove = (ev: React.PointerEvent) => {
    const v = vora.current;
    if (!v) return;
    const t = alFotograma(v.t0 + (ev.clientX - v.x0) / pps, fps);
    ed.canvia("Retalla", () => retallaClip(v.snapshot, v.id, v.costat, t, { limits }), `vora:${v.id}`);
  };
  const voraUp = () => {
    vora.current = null;
    ed.tancaGrup();
  };

  const meitat = ample / 2;
  const amplaContingut = durada * pps;
  const ALT_CAPES = nCarrils * 14 + 8;
  return (
    <div className="relative bg-studio-1 border-t border-studio-line select-none">
      <div className="h-16 relative overflow-hidden" aria-hidden>
        <span className="absolute left-1/2 top-2 -translate-x-1/2 font-mono text-[10px] text-studio-text-3">{formatTC(rep.t)}</span>
      </div>
      <div
        ref={scroll}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative overflow-x-auto overflow-y-hidden hide-scrollbar touch-pan-x"
        style={{ height: ALT_CAPES + 56 }}
      >
        <div className="relative" style={{ width: amplaContingut + ample, height: "100%" }}>
          {/* Capes */}
          <div className="absolute" style={{ left: meitat, top: 4, height: ALT_CAPES }}>
            {capes.map(({ clip: c, pista: p, carril }) => {
              if (carril >= 3) return null;
              const sel = seleccio.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={nomClip(c, recursos)}
                  aria-pressed={sel}
                  onPointerDown={(ev) => capaDown(ev, c, p)}
                  onPointerMove={capaMove}
                  onPointerUp={capaUp}
                  onPointerCancel={capaUp}
                  onContextMenu={(ev) => ev.preventDefault()}
                  className={`absolute h-12 rounded-[2px] overflow-hidden text-left px-3 ${sel ? "ring-1 ring-accent" : ""} ${FOCUS}`}
                  style={{ left: c.inici * pps, width: Math.max(6, duradaClip(c) * pps - 1), top: carril * 14, background: COLOR_CAPA[c.tipus] ?? "#444" }}
                >
                  <span className="block text-[9px] leading-[12px] text-white/85 truncate">{nomClip(c, recursos)}</span>
                </button>
              );
            })}
          </div>
          {/* Principal */}
          <div className="absolute flex items-center" style={{ left: meitat, top: ALT_CAPES + 6, height: 48 }}>
            {principal?.clips.map((c) => {
              const w = Math.max(4, duradaClip(c) * pps);
              const sel = seleccio.includes(c.id);
              const recurs = "recursId" in c && c.recursId ? recursos.get(c.recursId) : undefined;
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={sel}
                  aria-label={nomClip(c, recursos)}
                  onClick={() => selecciona(sel ? [] : [c.id])}
                  className={`absolute top-0 h-[48px] rounded-[2px] overflow-hidden ${sel ? "ring-2 ring-trim z-[2]" : "ring-1 ring-black/40"}`}
                  style={{ left: c.inici * pps, width: w, background: c.tipus === "color" ? c.color : "#262626" }}
                >
                  {recurs && (c.tipus === "video" || c.tipus === "fotograma") && (
                    <Miniatures recurs={recurs} entrada={c.tipus === "video" ? c.entrada : c.tRecurs} velocitat={c.tipus === "video" ? c.velocitat : 1} durada={duradaClip(c)} pps={pps} h={48} fix={c.tipus === "fotograma" ? c.tRecurs : undefined} />
                  )}
                  {sel && editable && (
                    <>
                      <span className="absolute inset-y-0 left-0 w-[14px] bg-trim flex items-center justify-center touch-none" onPointerDown={(ev) => voraDown(ev, c, "inici")} onPointerMove={voraMove} onPointerUp={voraUp} aria-hidden>
                        <span className="w-2 h-16 bg-black/50" />
                      </span>
                      <span className="absolute inset-y-0 right-0 w-[14px] bg-trim flex items-center justify-center touch-none" onPointerDown={(ev) => voraDown(ev, c, "fi")} onPointerMove={voraMove} onPointerUp={voraUp} aria-hidden>
                        <span className="w-2 h-16 bg-black/50" />
                      </span>
                    </>
                  )}
                </div>
              );
            })}
            {e.transicions.map((tr) => {
              const b = principal?.clips.find((x) => x.id === tr.clipB);
              if (!b) return null;
              return (
                <button
                  key={tr.id}
                  type="button"
                  aria-label="Transició"
                  onClick={() => {
                    seleccionaTransicio(tr.id);
                    onTransicio(tr.id);
                  }}
                  className={`absolute z-[3] top-[14px] -ml-10 w-20 h-20 rounded-[4px] bg-studio-2 border border-studio-line-strong text-studio-text-2 flex items-center justify-center ${FOCUS}`}
                  style={{ left: (b.inici + tr.durada / 2) * pps }}
                >
                  <ArrowLeftRight size={10} aria-hidden />
                </button>
              );
            })}
            {editable && (
              <button
                type="button"
                aria-label="Afegeix mitjans"
                onClick={onAfegeix}
                className={`absolute top-[6px] w-36 h-36 rounded-[4px] bg-studio-text text-studio-0 flex items-center justify-center ${FOCUS}`}
                style={{ left: amplaContingut + 8 }}
              >
                <Plus size={18} aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
      {/* Capçal fix al centre */}
      <div className="absolute top-16 bottom-0 left-1/2 w-[2px] -ml-1 bg-[#F2F2F2] pointer-events-none" aria-hidden />
    </div>
  );
}
