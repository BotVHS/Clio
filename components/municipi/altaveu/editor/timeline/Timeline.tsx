"use client";

/**
 * Línia de temps multipista (docs/altaveu/disseny.md §7). Domini = material
 * descarregat ± zona no descarregada, en segons del ple.
 *
 * - Escriptori: capçal mòbil, clic/arrossegar al regle = moure el capçal,
 *   Ctrl+roda/pinça = zoom, roda = desplaçament, capçaleres de pista.
 * - Mòbil: capçal FIX al centre (estil CapCut); el material llisca per sota
 *   amb el scroll natiu (amb inèrcia); pinça = zoom.
 *
 * Mànecs d'entrada/sortida amb imantació (Alt la desactiva), zona recuperable,
 * zona no descarregada amb «＋30 s», talls interns recuperables, blocs de
 * subtítols i gràfics amb vores arrossegables.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronsLeft, ChevronsRight, CloudDownload, Eye, EyeOff, Loader2, Magnet, Scissors, Trash2, Undo2, Volume2, ZoomIn, ZoomOut } from "lucide-react";
import { TRAM_MIN, arrodoneix, nouId, tallDe, type LiniaSubtitol, type Retol, type TextSuperposat } from "@/lib/altaveu";
import { ESTUDI } from "../../estudi";
import { useEditor } from "../EditorContext";
import { useTempsDerivat } from "../usePlayer";
import { PistaOna, PistaParlants, PistaSprite, Regle, xDe, type Geo } from "./pistes";
import { avisosTall, buits, clamp, divideix, formatDelta, formatPle, formatTC, imanta, mouEntrada, mouSortida, recuperaBuit, tempsLlegible, tornsContext, vibra, type Objectiu } from "../util";

const PPS_MIN = 1.5;
const PPS_MAX = 400;

interface Pistes {
  regle: [number, number];
  video: [number, number];
  parlants: [number, number];
  ona: [number, number];
  sub: [number, number];
  graf: [number, number] | null;
  total: number;
}

function pistes(mobil: boolean): Pistes {
  if (mobil) {
    // Vídeo+parlants (banda inferior), àudio, subtítols
    return { regle: [0, 18], video: [20, 40], parlants: [56, 4], ona: [62, 30], sub: [94, 22], graf: null, total: 118 };
  }
  return { regle: [0, 22], video: [24, 48], parlants: [74, 18], ona: [94, 40], sub: [136, 26], graf: [164, 34], total: 200 };
}

/** Escoltem el ratolí/dit a tota la finestra durant un arrossegament. */
function arrossega(onMove: (ev: PointerEvent) => void, onUp: (ev: PointerEvent) => void) {
  const mv = (ev: PointerEvent) => onMove(ev);
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", mv);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    onUp(ev);
  };
  window.addEventListener("pointermove", mv);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

export function Timeline({ mobil }: { mobil: boolean }) {
  const c = useEditor();
  const { clip, e, ed, player, material, vista, paraules, objectius, imantacio, setImantacio, seleccio, setSeleccio, potEditar, amplia, ampliant, ajustaToken, zoomToken, parlant } = c;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(0);
  const [sl, setSl] = useState(0);
  const [pps, setPps] = useState(20);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const scrollPendent = useRef<number | null>(null);
  const [snapX, setSnapX] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ extrem: "entrada" | "sortida"; t: number; delta: number; x: number } | null>(null);
  const [limit, setLimit] = useState<"abans" | "despres" | null>(null);
  const [visibles, setVisibles] = useState({ sub: true, graf: true });
  const P = pistes(mobil);
  const padL = mobil ? vw / 2 : 16;
  const padR = mobil ? vw / 2 : 56;
  const D0 = vista.inici;
  const D1 = vista.fi;
  const totalW = padL + (D1 - D0) * pps + padR;
  const g: Geo = useMemo(() => ({ D0, D1, pps, padL, vx0: sl, vx1: sl + vw }), [D0, D1, pps, padL, sl, vw]);
  const tall = tallDe(e.trams);
  const torns = useMemo(() => tornsContext(clip.context.segments), [clip.context.segments]);

  // ─── Mida i scroll ──────────────────────────────────────────────────────────
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([en]) => setVw(en.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || scrollPendent.current == null) return;
    el.scrollLeft = scrollPendent.current;
    scrollPendent.current = null;
    setSl(el.scrollLeft);
  }, [pps, vw, totalW]);

  const tDeClient = useCallback(
    (clientX: number) => {
      const el = scrollRef.current;
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      return D0 + (clientX - r.left + el.scrollLeft - padL) / ppsRef.current;
    },
    [D0, padL],
  );

  /** Zoom mantenint `t` a la posició de pantalla `sx` */
  const zoomA = useCallback(
    (nou: number, t: number, sx: number) => {
      const p = clamp(nou, PPS_MIN, PPS_MAX);
      scrollPendent.current = Math.max(0, padL + (t - D0) * p - sx);
      setPps(p);
    },
    [D0, padL],
  );

  const ajusta = useCallback(() => {
    if (!vw) return;
    const d = Math.max(1, tall.fi - tall.inici);
    const util = mobil ? vw : vw - padL - padR;
    const p = clamp(util / (d * 1.15), PPS_MIN, PPS_MAX);
    if (mobil) zoomA(p, player.getT(), vw / 2);
    else zoomA(p, (tall.inici + tall.fi) / 2, vw / 2);
  }, [vw, tall.fi, tall.inici, mobil, padL, padR, zoomA, player]);

  // Ajusta en obrir i quan es demana (Maj+Z)
  const ajustat = useRef(false);
  useEffect(() => {
    if (vw && !ajustat.current) {
      ajustat.current = true;
      ajusta();
    }
  }, [vw, ajusta]);
  useEffect(() => {
    if (ajustaToken) ajusta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ajustaToken]);
  useEffect(() => {
    if (!zoomToken.n) return;
    const t = player.getT();
    const sx = mobil ? vw / 2 : clamp(xDe(g, t) - sl, 0, vw);
    zoomA(ppsRef.current * zoomToken.f, t, sx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomToken]);

  // Mòbil: el contingut segueix el capçal; el scroll de l'usuari mou el capçal
  const usuari = useRef(false);
  const dits = useRef(0);
  const fiUsuari = useRef<number | null>(null);
  const progScroll = useRef<number | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !mobil) return;
    const sync = () => {
      if (usuari.current) return;
      const target = (player.getT() - D0) * ppsRef.current;
      if (Math.abs(el.scrollLeft - target) > 0.5) {
        progScroll.current = target;
        el.scrollLeft = target;
      }
    };
    sync();
    return player.subscribe(sync);
  }, [mobil, player, D0, pps, vw]);

  // Escriptori: durant la reproducció, la vista segueix el capçal pàgina a pàgina
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || mobil) return;
    return player.subscribe(() => {
      if (!player.playing) return;
      const x = padL + (player.getT() - D0) * ppsRef.current;
      if (x > el.scrollLeft + el.clientWidth - 24 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 48);
    });
  }, [mobil, player, D0, padL]);

  const raf = useRef<number | null>(null);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (raf.current == null)
      raf.current = requestAnimationFrame(() => {
        raf.current = null;
        setSl(el.scrollLeft);
      });
    if (!mobil) return;
    if (progScroll.current != null && Math.abs(el.scrollLeft - progScroll.current) < 1) {
      progScroll.current = null;
      return;
    }
    if (!usuari.current) return;
    if (player.playing) player.pause();
    player.seek(D0 + el.scrollLeft / ppsRef.current, true);
    if (fiUsuari.current) window.clearTimeout(fiUsuari.current);
    fiUsuari.current = window.setTimeout(() => {
      if (dits.current === 0) {
        usuari.current = false;
        player.seek(D0 + el.scrollLeft / ppsRef.current);
      }
    }, 180);
  };

  // Roda (escriptori) i pinça (mòbil)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        const t = tDeClient(ev.clientX);
        const r = el.getBoundingClientRect();
        zoomA(ppsRef.current * Math.exp(-ev.deltaY * 0.01), t, ev.clientX - r.left);
      } else if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
        ev.preventDefault();
        usuari.current = true;
        el.scrollLeft += ev.deltaY;
      }
    };
    let pinca: { d0: number; p0: number; t: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    const onTs = (ev: TouchEvent) => {
      dits.current = ev.touches.length;
      usuari.current = true;
      if (ev.touches.length === 2) pinca = { d0: dist(ev.touches), p0: ppsRef.current, t: player.getT() };
    };
    const onTm = (ev: TouchEvent) => {
      if (pinca && ev.touches.length === 2) {
        ev.preventDefault();
        const nou = pinca.p0 * (dist(ev.touches) / pinca.d0);
        if ((nou <= PPS_MIN && ppsRef.current > PPS_MIN) || (nou >= PPS_MAX && ppsRef.current < PPS_MAX)) vibra(8);
        zoomA(nou, pinca.t, el.clientWidth / 2);
      }
    };
    const onTe = (ev: TouchEvent) => {
      dits.current = ev.touches.length;
      if (ev.touches.length < 2) pinca = null;
      // Un toc sense desplaçament: torna a seguir el capçal
      if (ev.touches.length === 0) {
        if (fiUsuari.current) window.clearTimeout(fiUsuari.current);
        fiUsuari.current = window.setTimeout(() => {
          if (dits.current === 0) usuari.current = false;
        }, 250);
      }
    };
    const onPd = (ev: PointerEvent) => {
      if (ev.pointerType === "mouse") usuari.current = true;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTs, { passive: true });
    el.addEventListener("touchmove", onTm, { passive: false });
    el.addEventListener("touchend", onTe);
    el.addEventListener("touchcancel", onTe);
    el.addEventListener("pointerdown", onPd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTs);
      el.removeEventListener("touchmove", onTm);
      el.removeEventListener("touchend", onTe);
      el.removeEventListener("touchcancel", onTe);
      el.removeEventListener("pointerdown", onPd);
    };
  }, [tDeClient, zoomA, player]);

  // ─── Imantació ──────────────────────────────────────────────────────────────
  const snapTimer = useRef<number | null>(null);
  const ultimSnap = useRef<number | null>(null);
  const imantaT = useCallback(
    (t: number, ev: { altKey: boolean }, extra: Objectiu[] = [], excloureCapcal = false) => {
      if (!imantacio || ev.altKey) {
        ultimSnap.current = null;
        return t;
      }
      const objs = excloureCapcal ? [...objectius, ...extra] : [...objectius, ...extra, { t: player.getT(), tipus: "capcal" as const }];
      const r = imanta(t, objs, ppsRef.current, mobil ? 14 : 8);
      if (r.objectiu) {
        if (ultimSnap.current !== r.t) {
          vibra(8);
          ultimSnap.current = r.t;
        }
        setSnapX(xDe({ ...g, pps: ppsRef.current }, r.t));
        if (snapTimer.current) window.clearTimeout(snapTimer.current);
        snapTimer.current = window.setTimeout(() => setSnapX(null), 300);
      } else ultimSnap.current = null;
      return r.t;
    },
    [imantacio, objectius, player, mobil, g],
  );

  // ─── Mànecs del tall ───────────────────────────────────────────────────────
  const original = { inici: clip.origenInici, fi: clip.origenFi };
  const iniciaManec = (extrem: "entrada" | "sortida") => (ev: React.PointerEvent) => {
    if (!potEditar) return;
    ev.stopPropagation();
    ev.preventDefault();
    const base = extrem === "entrada" ? tall.inici : tall.fi;
    let costatOriginal = Math.sign(base - (extrem === "entrada" ? original.inici : original.fi));
    setLimit(null);
    const r = scrollRef.current?.getBoundingClientRect();
    arrossega(
      (mv) => {
        let t = tDeClient(mv.clientX);
        t = imantaT(t, mv);
        t = clamp(t, material.inici, material.fi);
        if (t <= material.inici + 0.01 && material.inici > 0.01) setLimit("abans");
        else if (t >= material.fi - 0.01 && (!clip.duradaPle || material.fi < clip.duradaPle - 0.01)) setLimit("despres");
        const costat = Math.sign(t - (extrem === "entrada" ? original.inici : original.fi));
        if (costat !== costatOriginal && costat !== 0) {
          vibra(15);
          costatOriginal = costat;
        }
        ed.canvia(extrem === "entrada" ? "Mou l'entrada" : "Mou la sortida", (x) => ({ ...x, trams: extrem === "entrada" ? mouEntrada(x.trams, arrodoneix(t)) : mouSortida(x.trams, arrodoneix(t)) }), extrem);
        setDrag({ extrem, t, delta: t - base, x: mv.clientX - (r?.left ?? 0) });
        if (!player.playing) player.seek(extrem === "entrada" ? t : Math.max(t - 0.04, material.inici), true);
      },
      () => {
        ed.tancaGrup();
        setDrag(null);
      },
    );
  };

  const tecladoManec = (extrem: "entrada" | "sortida") => (ev: React.KeyboardEvent) => {
    if (!potEditar) return;
    const t0 = extrem === "entrada" ? tall.inici : tall.fi;
    let t: number | null = null;
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      const dir = ev.key === "ArrowLeft" ? -1 : 1;
      if (ev.altKey) {
        const ws = paraules.totes;
        const cand = dir > 0 ? ws.find((w) => (extrem === "entrada" ? w.inici : w.fi) > t0 + 0.02) : [...ws].reverse().find((w) => (extrem === "entrada" ? w.inici : w.fi) < t0 - 0.02);
        if (cand) t = extrem === "entrada" ? cand.inici : cand.fi;
      } else t = t0 + dir * (ev.shiftKey ? 1 : 0.1);
    }
    if (t == null) return;
    ev.preventDefault();
    ev.stopPropagation();
    const tt = clamp(t, material.inici, material.fi);
    ed.canvia(extrem === "entrada" ? "Mou l'entrada" : "Mou la sortida", (x) => ({ ...x, trams: extrem === "entrada" ? mouEntrada(x.trams, arrodoneix(tt)) : mouSortida(x.trams, arrodoneix(tt)) }), `${extrem}-tecl`);
  };

  // ─── Regle i pistes: moure el capçal ───────────────────────────────────────
  const scrub = (ev: React.PointerEvent) => {
    if (mobil || ev.button !== 0) return;
    ev.preventDefault();
    const t = clamp(tDeClient(ev.clientX), D0, D1);
    player.seek(t, true);
    arrossega(
      (mv) => player.seek(clamp(tDeClient(mv.clientX), D0, D1), true),
      (up) => player.seek(clamp(tDeClient(up.clientX), D0, D1)),
    );
  };

  const tocaPistaVideo = (ev: React.PointerEvent) => {
    const x0 = ev.clientX;
    const t = tDeClient(ev.clientX);
    if (!mobil && ev.button === 0) player.seek(clamp(t, D0, D1));
    const up = (u: PointerEvent) => {
      window.removeEventListener("pointerup", up);
      if (Math.abs(u.clientX - x0) > 6) return;
      const tr = e.trams.find((x) => t >= x.inici && t < x.fi);
      setSeleccio(tr ? { tipus: "tram", id: tr.id } : null);
    };
    window.addEventListener("pointerup", up);
  };

  // ─── Accions de la barra ───────────────────────────────────────────────────
  const divideixAlCapcal = () => {
    const t = player.getT();
    const nous = divideix(e.trams, t);
    if (!nous) {
      c.avisa("El capçal ha de ser dins d'un tram per dividir");
      return;
    }
    ed.canvia("Divideix al capçal", (x) => ({ ...x, trams: divideix(x.trams, t) ?? x.trams }));
    const seg = nous.find((x) => Math.abs(x.inici - arrodoneix(t)) < 0.002);
    if (seg) setSeleccio({ tipus: "tram", id: seg.id });
  };
  const trSel = seleccio?.tipus === "tram" ? e.trams.find((x) => x.id === seleccio.id) : null;
  const eliminaTram = () => {
    if (!trSel) return;
    if (e.trams.length < 2) {
      c.avisa("No es pot eliminar l'únic tram del clip");
      return;
    }
    ed.canvia("Elimina el tram", (x) => ({ ...x, trams: x.trams.filter((t) => t.id !== trSel.id) }));
    setSeleccio(null);
  };

  const zoomLog = Math.log(pps);
  const setZoomLog = (v: number) => zoomA(Math.exp(v), player.getT(), mobil ? vw / 2 : clamp(xDe(g, player.getT()) - sl, 0, vw));

  const tracksTop = P.video[0];
  const tracksBottom = P.sub[0] + P.sub[1];
  const espaiH = P.graf ? P.graf[0] + P.graf[1] : tracksBottom;

  const zonaND: Array<{ costat: "abans" | "despres"; a: number; b: number }> = [];
  if (material.inici - D0 > 0.05) zonaND.push({ costat: "abans", a: D0, b: material.inici });
  if (D1 - material.fi > 0.05) zonaND.push({ costat: "despres", a: material.fi, b: D1 });
  const gaps = buits(e.trams);
  const avisos = useMemo(() => avisosTall(e.trams, clip.context.segments, paraules.totes, material), [e.trams, clip.context.segments, paraules.totes, material]);
  const H = { manecVis: mobil ? 16 : 10, manecHit: mobil ? 44 : 24 };

  const contingut = (
    <div className="relative" style={{ width: totalW, height: espaiH + 6 }}>
      {/* Regle */}
      <div className={`absolute left-0 right-0 ${mobil ? "" : "cursor-pointer"}`} style={{ top: P.regle[0], height: P.regle[1] }} onPointerDown={scrub}>
        <Regle g={g} h={P.regle[1]} origen={tall.inici} compacte={mobil} />
        {[original.inici, original.fi].map((t, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            onDoubleClick={() =>
              potEditar &&
              ed.canvia("Torna al tall original", (x) => ({ ...x, trams: [{ id: nouId("t"), inici: clamp(original.inici, material.inici, material.fi), fi: clamp(original.fi, material.inici, material.fi) }] }))
            }
            title="Tall original (doble clic: torna al tall original)"
            className="absolute top-0 text-[9px] text-amber-200/80 px-2 leading-[12px] hover:text-amber-100"
            style={{ left: xDe(g, t) + (i === 0 ? 2 : -38) }}
          >
            Original
          </button>
        ))}
      </div>

      {/* Zones no descarregades */}
      {zonaND.map((z) => (
        <div
          key={z.costat}
          className="absolute bg-slate-950 border-x border-dashed border-slate-700"
          style={{ left: xDe(g, z.a), width: Math.max(0, (z.b - z.a) * pps), top: tracksTop, height: tracksBottom - tracksTop }}
        >
          {clip.estat === "AMPLIANT" || ampliant ? (
            <div className="absolute inset-0 overflow-hidden">
              <div className="absolute inset-y-0 left-0 bg-sky-500/20 transition-all duration-700 motion-reduce:transition-none" style={{ width: `${clip.estat === "AMPLIANT" ? clip.progres : 5}%` }} />
              {!mobil && (
                <span className="absolute inset-0 flex items-center justify-center gap-4 text-[10px] text-sky-200 whitespace-nowrap">
                  <Loader2 size={10} className="animate-spin motion-reduce:animate-none" aria-hidden /> Descarregant… {clip.estat === "AMPLIANT" ? `${Math.round(clip.progres)} %` : ""}
                </span>
              )}
            </div>
          ) : (
            potEditar &&
            clip.font &&
            !mobil && (
              <button
                type="button"
                onClick={() => amplia(z.costat, 30)}
                title={z.costat === "abans" ? "Recupera 30 s anteriors" : "Recupera 30 s posteriors"}
                className={`absolute top-1/2 -translate-y-1/2 inline-flex items-center gap-4 h-[28px] px-8 rounded-small bg-slate-800 border border-dashed border-slate-600 text-[11px] font-semibold text-slate-300 hover:border-sky-400 hover:text-white whitespace-nowrap ${ESTUDI.focus}`}
                style={z.costat === "abans" ? { right: 6 } : { left: 6 }}
              >
                {z.costat === "abans" ? <ChevronsLeft size={12} aria-hidden /> : null}＋30 s{z.costat === "despres" ? <ChevronsRight size={12} aria-hidden /> : null}
              </button>
            )
          )}
        </div>
      ))}

      {/* Pista de vídeo */}
      <div className="absolute" style={{ left: 0, right: 0, top: P.video[0], height: P.video[1] }} onPointerDown={tocaPistaVideo}>
        {clip.font ? (
          clip.font.spriteUrl && clip.font.spriteMeta ? (
            <PistaSprite g={g} font={clip.font} top={0} h={P.video[1]} />
          ) : (
            <div className="absolute rounded-[4px] bg-slate-800" style={{ left: xDe(g, material.inici), width: (material.fi - material.inici) * pps, top: 0, height: P.video[1] }} />
          )
        ) : (
          <div
            className={`absolute rounded-[4px] bg-slate-800/60 ${ESTUDI.ratllat} animate-pulse motion-reduce:animate-none flex items-center px-8 text-[10px] text-slate-400`}
            style={{ left: xDe(g, material.inici), width: (material.fi - material.inici) * pps, top: 0, height: P.video[1] }}
          >
            <span className="sticky left-8">Preparant el vídeo…</span>
          </div>
        )}
        {/* Trams (marc) */}
        {e.trams.map((tr) => {
          const sel = trSel?.id === tr.id;
          return (
            <div
              key={tr.id}
              className={`absolute pointer-events-none rounded-[4px] ${sel ? "ring-2 ring-sky-400 bg-sky-400/10" : ""}`}
              style={{ left: xDe(g, tr.inici), width: (tr.fi - tr.inici) * pps, top: 0, height: P.video[1] }}
            />
          );
        })}
        {/* Canvis de pla */}
        {!mobil &&
          clip.plans.map((p) =>
            p >= D0 && p <= D1 ? <span key={p} aria-hidden className="absolute top-0 w-px h-[6px] bg-white/50 pointer-events-none" style={{ left: xDe(g, p) }} title="Canvi de pla" /> : null,
          )}
      </div>

      {/* Parlants */}
      <PistaParlants g={g} torns={torns} info={parlant} top={P.parlants[0]} h={P.parlants[1]} banda={mobil} />

      {/* Àudio */}
      {clip.font ? (
        <PistaOna g={g} font={clip.font} trams={e.trams} top={P.ona[0]} h={P.ona[1]} />
      ) : (
        <div className={`absolute rounded-[4px] bg-slate-800/40 ${ESTUDI.ratllat}`} style={{ left: xDe(g, material.inici), width: (material.fi - material.inici) * pps, top: P.ona[0], height: P.ona[1] }} />
      )}

      {/* Zona recuperable (fora del tall) */}
      {[
        [material.inici, tall.inici],
        [tall.fi, material.fi],
      ].map(([a, b], i) =>
        b - a > 0.01 ? (
          <div key={i} aria-hidden className={`absolute pointer-events-none bg-slate-950/55 ${ESTUDI.ratllat}`} style={{ left: xDe(g, a), width: (b - a) * pps, top: tracksTop, height: tracksBottom - tracksTop }} />
        ) : null,
      )}

      {/* Talls interns: fragments eliminats */}
      {gaps.map((gp) => {
        const w = (gp.fi - gp.inici) * pps;
        return (
          <div
            key={gp.i}
            className="absolute bg-red-500/15 bg-[repeating-linear-gradient(135deg,rgba(248,113,113,0.18)_0_5px,transparent_5px_10px)] border-x-2 border-red-400"
            style={{ left: xDe(g, gp.inici), width: Math.max(2, w), top: tracksTop, height: P.ona[0] + P.ona[1] - tracksTop }}
          >
            {potEditar && (
              <button
                type="button"
                onClick={() => ed.canvia("Recupera el fragment eliminat", (x) => ({ ...x, trams: recuperaBuit(x.trams, gp.i) }))}
                title={`Recupera el fragment eliminat (${(gp.fi - gp.inici).toFixed(1).replace(".", ",")} s)`}
                aria-label={`Recupera el fragment eliminat (${(gp.fi - gp.inici).toFixed(1).replace(".", ",")} s)`}
                className={`absolute left-1/2 -translate-x-1/2 top-2 w-[22px] h-[22px] rounded-full bg-slate-900 border border-red-400/60 text-red-200 flex items-center justify-center hover:bg-slate-800 ${ESTUDI.focus}`}
              >
                <Undo2 size={11} aria-hidden />
              </button>
            )}
          </div>
        );
      })}

      {/* Línies del tall original */}
      {[original.inici, original.fi].map((t, i) => (
        <span key={i} aria-hidden className="absolute w-0 border-l border-dashed border-amber-300/70 pointer-events-none" style={{ left: xDe(g, t), top: 0, height: espaiH }} />
      ))}

      {/* Subtítols */}
      {visibles.sub && (
        <BlocsSubtitols g={g} top={P.sub[0]} h={P.sub[1]} mobil={mobil} imantaT={imantaT} tDeClient={tDeClient} />
      )}
      {/* Gràfics */}
      {P.graf && visibles.graf && <BlocsGrafics g={g} top={P.graf[0]} h={P.graf[1]} imantaT={imantaT} tDeClient={tDeClient} />}

      {/* Marc del tall + mànecs */}
      <div aria-hidden className="absolute pointer-events-none border-y-2 border-amber-400" style={{ left: xDe(g, tall.inici), width: (tall.fi - tall.inici) * pps, top: tracksTop - 1, height: P.ona[0] + P.ona[1] - tracksTop + 2 }} />
      {(["entrada", "sortida"] as const).map((extrem) => {
        const t = extrem === "entrada" ? tall.inici : tall.fi;
        const x = xDe(g, t);
        return (
          <div
            key={extrem}
            role="slider"
            tabIndex={potEditar ? 0 : -1}
            aria-label={extrem === "entrada" ? "Entrada del tall" : "Sortida del tall"}
            aria-valuemin={material.inici}
            aria-valuemax={material.fi}
            aria-valuenow={Math.round(t * 10) / 10}
            aria-valuetext={`${tempsLlegible(t)} al ple; ${formatDelta(t - (extrem === "entrada" ? original.inici : original.fi))} respecte del tall original`}
            onPointerDown={iniciaManec(extrem)}
            onKeyDown={tecladoManec(extrem)}
            className={`absolute z-10 flex ${extrem === "entrada" ? "justify-end" : "justify-start"} cursor-ew-resize touch-none group focus-visible:outline-none`}
            style={{ left: extrem === "entrada" ? x - H.manecHit : x, width: H.manecHit, top: tracksTop - 1, height: P.ona[0] + P.ona[1] - tracksTop + 2 }}
          >
            <span
              className={`h-full flex items-center justify-center gap-2 bg-amber-400 group-focus-visible:ring-2 group-focus-visible:ring-sky-400 ${extrem === "entrada" ? "rounded-l-[4px]" : "rounded-r-[4px]"}`}
              style={{ width: H.manecVis }}
            >
              <span className="w-[2px] h-[12px] rounded-full bg-slate-950/50" />
              {mobil && <span className="w-[2px] h-[12px] rounded-full bg-slate-950/50" />}
            </span>
            {avisos.some((x) => x.extrem === extrem) && (
              <span
                className={`absolute -top-[14px] ${extrem === "entrada" ? "right-0" : "left-0"} text-amber-200`}
                title={extrem === "entrada" ? "L'entrada talla a mitja frase" : "La sortida talla a mitja frase"}
              >
                <AlertTriangle size={10} aria-hidden />
              </span>
            )}
          </div>
        );
      })}

      {/* Línia d'imantació */}
      {snapX != null && <span aria-hidden className="absolute top-0 w-px bg-sky-400 pointer-events-none z-20" style={{ left: snapX, height: espaiH }} />}

      {/* Capçal (escriptori) */}
      {!mobil && <Capcal g={g} h={espaiH} />}
    </div>
  );

  return (
    <div className="h-full min-h-0 flex flex-col bg-slate-900 select-none">
      {!mobil && (
        <div className="h-[32px] shrink-0 px-8 flex items-center gap-4 border-b border-slate-800">
          <button
            type="button"
            aria-pressed={imantacio}
            onClick={() => setImantacio(!imantacio)}
            title="Imantació (N). Mantén Alt per desactivar-la temporalment"
            aria-label="Imantació"
            className={`${ESTUDI.icona} w-[28px] h-[28px] ${imantacio ? "!text-sky-300 bg-white/10" : ""}`}
          >
            <Magnet size={14} aria-hidden />
          </button>
          <button type="button" onClick={divideixAlCapcal} disabled={!potEditar} title="Divideix al capçal (S)" className={`${ESTUDI.botoFantasma} h-[28px] px-8 text-[12px]`}>
            <Scissors size={13} aria-hidden /> Divideix
          </button>
          <button
            type="button"
            onClick={eliminaTram}
            disabled={!potEditar || !trSel || e.trams.length < 2}
            title={trSel ? "Elimina el tram seleccionat (Supr)" : "Selecciona un tram a la pista de vídeo per eliminar-lo"}
            className={`${ESTUDI.botoFantasma} h-[28px] px-8 text-[12px]`}
          >
            <Trash2 size={13} aria-hidden /> Elimina el tram
          </button>
          <span className="flex-1 text-center">
            <CapcalTemps />
          </span>
          <button type="button" aria-label="Allunya (−)" title="Allunya (−)" onClick={() => setZoomLog(zoomLog - 0.4)} className={`${ESTUDI.icona} w-[28px] h-[28px]`}>
            <ZoomOut size={14} aria-hidden />
          </button>
          <input
            type="range"
            aria-label="Zoom de la línia de temps"
            min={Math.log(PPS_MIN)}
            max={Math.log(PPS_MAX)}
            step={0.01}
            value={zoomLog}
            onChange={(ev) => setZoomLog(Number(ev.target.value))}
            className="w-[120px] accent-sky-400"
          />
          <button type="button" aria-label="Apropa (+)" title="Apropa (+)" onClick={() => setZoomLog(zoomLog + 0.4)} className={`${ESTUDI.icona} w-[28px] h-[28px]`}>
            <ZoomIn size={14} aria-hidden />
          </button>
          <button type="button" onClick={ajusta} title="Ajusta al tall (Maj+Z)" className={`${ESTUDI.botoFantasma} h-[28px] px-8 text-[12px]`}>
            Ajusta
          </button>
        </div>
      )}
      <div className="relative flex-1 min-h-0 flex overflow-y-auto overflow-x-hidden">
        {!mobil && (
          <div className="w-[96px] shrink-0 relative border-r border-slate-800 bg-slate-900" style={{ height: espaiH + 6 }}>
            <CapPista top={P.video[0]} h={P.video[1]} label="Vídeo" />
            <CapPista top={P.parlants[0]} h={P.parlants[1]} label="Parlants" />
            <CapPista top={P.ona[0]} h={P.ona[1]} label="Àudio" icon={<Volume2 size={11} aria-hidden />} />
            <CapPista
              top={P.sub[0]}
              h={P.sub[1]}
              label="Subtítols"
              icon={
                <button type="button" aria-label={visibles.sub ? "Amaga la pista de subtítols" : "Mostra la pista de subtítols"} onClick={() => setVisibles((v) => ({ ...v, sub: !v.sub }))} className="hover:text-white">
                  {visibles.sub ? <Eye size={11} aria-hidden /> : <EyeOff size={11} aria-hidden />}
                </button>
              }
            />
            {P.graf && (
              <CapPista
                top={P.graf[0]}
                h={P.graf[1]}
                label="Gràfics"
                icon={
                  <button type="button" aria-label={visibles.graf ? "Amaga la pista de gràfics" : "Mostra la pista de gràfics"} onClick={() => setVisibles((v) => ({ ...v, graf: !v.graf }))} className="hover:text-white">
                    {visibles.graf ? <Eye size={11} aria-hidden /> : <EyeOff size={11} aria-hidden />}
                  </button>
                }
              />
            )}
          </div>
        )}
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className={`relative flex-1 min-w-0 overflow-x-auto overflow-y-hidden ${mobil ? "hide-scrollbar" : ""}`}
          style={{ height: espaiH + 6 }}
          aria-label="Línia de temps"
          role="group"
        >
          {contingut}
        </div>

        {/* Mòbil: capçal fix al centre */}
        {mobil && (
          <div aria-hidden className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-white pointer-events-none z-20" style={{ height: espaiH + 6 }}>
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-[10px] h-[10px] bg-white [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)]" />
          </div>
        )}

        {/* Globus del mànec mentre s'arrossega */}
        {drag && (
          <div className="absolute z-30 pointer-events-none" style={{ left: clamp(drag.x + (mobil ? 0 : 96), 8, (scrollRef.current?.clientWidth ?? 300) + (mobil ? 0 : 40)), top: mobil ? 0 : 2 }}>
            <div className="-translate-x-1/2 -translate-y-full mt-[-4px] flex flex-col items-center gap-4">
              <span className="bg-amber-400 text-slate-950 text-[11px] font-semibold tabular-nums rounded-[4px] px-6 py-2 whitespace-nowrap">
                {drag.extrem === "entrada" ? "Entrada" : "Sortida"} {formatTC(drag.t - original.inici)} ({formatDelta(drag.delta)})
              </span>
              <ParaulaTall t={drag.t} />
            </div>
          </div>
        )}
        {limit && !drag && (
          <div className="absolute z-30 left-1/2 -translate-x-1/2 top-4 flex items-center gap-8 rounded-small bg-slate-800 border border-slate-700 px-10 py-6 text-[12px] text-slate-200 shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
            <AlertTriangle size={12} className="text-amber-200" aria-hidden />
            Arriba al límit del que s&apos;ha descarregat.
            {potEditar && (
              <button type="button" onClick={() => (amplia(limit, 30), setLimit(null))} className="inline-flex items-center gap-4 font-semibold text-sky-300 hover:text-sky-200">
                <CloudDownload size={12} aria-hidden /> Recupera 30 s més
              </button>
            )}
            <button type="button" onClick={() => setLimit(null)} aria-label="Tanca l'avís" className="text-slate-400 hover:text-white">
              ×
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CapPista({ top, h, label, icon }: { top: number; h: number; label: string; icon?: React.ReactNode }) {
  return (
    <div className="absolute left-0 right-0 px-8 flex items-center gap-4 text-[11px] font-medium text-slate-400 border-b border-slate-800/70" style={{ top, height: h }}>
      <span className="flex-1 truncate">{label}</span>
      {icon}
    </div>
  );
}

/** Capçal de reproducció (escriptori): línia + cap al regle. */
function Capcal({ g, h }: { g: Geo; h: number }) {
  const { player } = useEditor();
  const x = useTempsDerivat(player, (t) => Math.round(xDe(g, t) * 2) / 2);
  return (
    <div aria-hidden className="absolute top-0 w-[2px] -ml-px bg-white pointer-events-none z-20" style={{ left: x, height: h }}>
      <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-[12px] h-[14px] bg-white [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
    </div>
  );
}

function CapcalTemps() {
  const { player, e } = useEditor();
  const s = useTempsDerivat(player, (t) => Math.floor(t * 10) / 10);
  const tall = tallDe(e.trams);
  return (
    <span className="text-[12px] font-semibold tabular-nums text-slate-200" title={`${formatPle(s)} al ple`}>
      {formatTC(s - tall.inici)}
      <span className="text-slate-500 font-medium"> · {formatPle(s)} al ple</span>
    </span>
  );
}

/** «…per això | Aquest pressupost…» al voltant d'un temps (per saber si tallem una paraula). */
function ParaulaTall({ t }: { t: number }) {
  const { paraules } = useEditor();
  const ws = paraules.totes;
  if (!ws.length) return null;
  let i = ws.findIndex((w) => w.fi > t);
  if (i < 0) i = ws.length;
  const abans = ws.slice(Math.max(0, i - 3), i).map((w) => w.t).join(" ");
  const despres = ws.slice(i, i + 3).map((w) => w.t).join(" ");
  const dins = ws[i] && t > ws[i].inici + 0.05 && t < ws[i].fi - 0.05;
  return (
    <span className="text-[11px] text-slate-300 bg-slate-800 px-6 py-2 rounded-[4px] whitespace-nowrap max-w-[300px] truncate">
      …{abans} <span className={dins ? "text-amber-300 font-semibold" : "text-amber-300"}>|</span> {despres}…
    </span>
  );
}

// ─── Blocs de subtítols ─────────────────────────────────────────────────────

type ModeBloc = "mou" | "inici" | "fi";

function iniciaBloc<T extends { id: string; inici: number; fi: number }>(op: {
  ev: React.PointerEvent;
  item: T;
  mode: ModeBloc;
  tDeClient: (x: number) => number;
  imantaT: (t: number, ev: { altKey: boolean }, extra?: Objectiu[], excloureCapcal?: boolean) => number;
  aplica: (inici: number, fi: number) => void;
  fi: (mogut: boolean) => void;
}) {
  const { ev, item, mode } = op;
  ev.stopPropagation();
  ev.preventDefault();
  const t0 = op.tDeClient(ev.clientX);
  const x0 = ev.clientX;
  let mogut = false;
  arrossega(
    (mv) => {
      if (Math.abs(mv.clientX - x0) > 3) mogut = true;
      if (!mogut) return;
      const d = op.tDeClient(mv.clientX) - t0;
      let a = item.inici;
      let b = item.fi;
      if (mode === "mou") {
        const na = op.imantaT(item.inici + d, mv);
        const delta = na - item.inici;
        a = item.inici + delta;
        b = item.fi + delta;
      } else if (mode === "inici") a = Math.min(op.imantaT(item.inici + d, mv), item.fi - TRAM_MIN);
      else b = Math.max(op.imantaT(item.fi + d, mv), item.inici + TRAM_MIN);
      op.aplica(arrodoneix(Math.max(0, a)), arrodoneix(b));
    },
    () => op.fi(mogut),
  );
}

function BlocsSubtitols({
  g,
  top,
  h,
  mobil,
  imantaT,
  tDeClient,
}: {
  g: Geo;
  top: number;
  h: number;
  mobil: boolean;
  imantaT: (t: number, ev: { altKey: boolean }, extra?: Objectiu[], excloureCapcal?: boolean) => number;
  tDeClient: (x: number) => number;
}) {
  const { e, ed, seleccio, setSeleccio, setEina, player, potEditar } = useEditor();
  if (!e.subtitols.activat) {
    return (
      <div className="absolute left-0 right-0 flex items-center text-[10px] text-slate-500" style={{ top, height: h, paddingLeft: Math.max(8, g.vx0 + 8) }}>
        Subtítols desactivats
      </div>
    );
  }
  const vores = mobil ? 14 : 6;
  const aplica = (l: LiniaSubtitol) => (inici: number, fi: number) =>
    ed.canvia("Ajusta el temps del subtítol", (x) => ({ ...x, subtitols: { ...x.subtitols, linies: x.subtitols.linies.map((y) => (y.id === l.id ? { ...y, inici, fi, paraules: undefined, manual: true } : y)) } }), `sub-${l.id}`);
  return (
    <>
      {e.subtitols.linies.map((l) => {
        const x0 = xDe(g, l.inici);
        const x1 = xDe(g, l.fi);
        if (x1 < g.vx0 - 40 || x0 > g.vx1 + 40) return null;
        const sel = seleccio?.tipus === "linia" && seleccio.id === l.id;
        const w = Math.max(3, x1 - x0 - 1);
        const potArrossegar = potEditar && (!mobil || sel);
        return (
          <div
            key={l.id}
            className={`absolute rounded-[4px] text-[10px] leading-none text-slate-100 overflow-hidden ${sel ? "bg-sky-500/30 ring-1 ring-sky-400" : "bg-slate-700 hover:bg-slate-600"} ${potArrossegar && !mobil ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
            style={{ left: x0, width: w, top, height: h }}
            title={l.text}
            onPointerDown={(ev) => {
              if (!potArrossegar || mobil) return;
              iniciaBloc({
                ev,
                item: l,
                mode: "mou",
                tDeClient,
                imantaT: (t, mv) => imantaT(t, mv, [], false),
                aplica: aplica(l),
                fi: (mogut) => {
                  ed.tancaGrup();
                  if (!mogut) {
                    setSeleccio({ tipus: "linia", id: l.id });
                    setEina("subtitols");
                    player.seek(l.inici);
                  }
                },
              });
            }}
            onClick={() => {
              if (!mobil) return;
              setSeleccio({ tipus: "linia", id: l.id });
              setEina("subtitols");
              player.seek(l.inici);
            }}
          >
            {w > 24 && <span className="absolute inset-0 px-4 flex items-center truncate pointer-events-none">{l.text.replace(/\n/g, " ")}</span>}
            {potArrossegar &&
              (["inici", "fi"] as const).map((m) => (
                <span
                  key={m}
                  aria-hidden
                  className={`absolute top-0 bottom-0 cursor-ew-resize touch-none ${m === "inici" ? "left-0" : "right-0"} ${sel ? "bg-sky-400/50" : "hover:bg-white/20"}`}
                  style={{ width: vores }}
                  onPointerDown={(ev) =>
                    iniciaBloc({
                      ev,
                      item: l,
                      mode: m,
                      tDeClient,
                      imantaT,
                      aplica: aplica(l),
                      fi: () => ed.tancaGrup(),
                    })
                  }
                />
              ))}
          </div>
        );
      })}
    </>
  );
}

function BlocsGrafics({
  g,
  top,
  h,
  imantaT,
  tDeClient,
}: {
  g: Geo;
  top: number;
  h: number;
  imantaT: (t: number, ev: { altKey: boolean }, extra?: Objectiu[], excloureCapcal?: boolean) => number;
  tDeClient: (x: number) => number;
}) {
  const { e, ed, seleccio, setSeleccio, setEina, potEditar } = useEditor();
  const carril = (h - 2) / 2;
  const blocs: Array<{ tipus: "retol" | "text"; item: Retol | TextSuperposat; label: string; cls: string; y: number }> = [
    ...e.retols.map((r) => ({ tipus: "retol" as const, item: r, label: `Rètol: ${r.nom}`, cls: "bg-violet-500/30 text-violet-100", y: top + carril + 2 })),
    ...e.textos.map((x) => ({ tipus: "text" as const, item: x, label: `${x.tipus === "ganxo" ? "Títol" : "Text"}: ${x.text}`, cls: "bg-teal-500/30 text-teal-100", y: top })),
  ];
  return (
    <>
      {blocs.map(({ tipus, item, label, cls, y }) => {
        const x0 = xDe(g, item.inici);
        const x1 = xDe(g, item.fi);
        const sel = seleccio?.tipus === tipus && seleccio.id === item.id;
        const aplica = (inici: number, fi: number) =>
          tipus === "retol"
            ? ed.canvia("Ajusta el rètol", (x) => ({ ...x, retols: x.retols.map((r) => (r.id === item.id ? { ...r, inici, fi } : r)) }), `g-${item.id}`)
            : ed.canvia("Ajusta el text", (x) => ({ ...x, textos: x.textos.map((r) => (r.id === item.id ? { ...r, inici, fi } : r)) }), `g-${item.id}`);
        return (
          <div
            key={item.id}
            className={`absolute rounded-[3px] text-[10px] leading-none overflow-hidden ${cls} ${sel ? "ring-1 ring-sky-400" : ""} ${potEditar ? "cursor-grab active:cursor-grabbing" : ""}`}
            style={{ left: x0, width: Math.max(3, x1 - x0 - 1), top: y, height: carril }}
            title={label}
            onPointerDown={(ev) =>
              potEditar &&
              iniciaBloc({
                ev,
                item,
                mode: "mou",
                tDeClient,
                imantaT,
                aplica,
                fi: (mogut) => {
                  ed.tancaGrup();
                  if (!mogut) {
                    setSeleccio({ tipus, id: item.id });
                    setEina(tipus === "retol" ? "retols" : "textos");
                  }
                },
              })
            }
          >
            <span className="absolute inset-0 px-4 flex items-center truncate pointer-events-none">{label}</span>
            {potEditar &&
              (["inici", "fi"] as const).map((m) => (
                <span
                  key={m}
                  aria-hidden
                  className={`absolute top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30 ${m === "inici" ? "left-0" : "right-0"}`}
                  onPointerDown={(ev) => iniciaBloc({ ev, item, mode: m, tDeClient, imantaT, aplica, fi: () => ed.tancaGrup() })}
                />
              ))}
          </div>
        );
      })}
    </>
  );
}
