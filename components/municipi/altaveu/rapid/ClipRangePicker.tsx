"use client";

/**
 * Línia de temps del modal ràpid: blocs de parlant (color de grup), la
 * intervenció d'origen marcada, el tall amb mànecs d'entrada/sortida
 * arrossegables (imantació a límits de torn, segment i paraula; Alt la
 * desactiva), capçal que segueix el vídeo i clic/arrossegament per saltar.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { textSobre } from "@/components/municipi/plens/regidors-ui";
import { hms, imanta, limita, pasRegle, tempsEnParaules, vibra, type ObjectiuIman, type Tall, type TornClip } from "./utils";
import { DURADA_MAX, DURADA_MIN } from "@/lib/altaveu";

type Manec = "inici" | "fi";

export function ClipRangePicker({
  finestra,
  tall,
  onTall,
  intervencio,
  torns,
  objectius,
  temps,
  onSeek,
  durada,
  disabled,
}: {
  finestra: Tall;
  tall: Tall;
  onTall: (t: Tall, fix: Manec) => void;
  intervencio: { start: number; end: number };
  torns: TornClip[];
  objectius: ObjectiuIman[];
  temps: number;
  /** Salta (sense reproduir) a un temps del ple */
  onSeek: (t: number) => void;
  durada: number;
  disabled?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [actiu, setActiu] = useState<Manec | null>(null);
  const [snapT, setSnapT] = useState<number | null>(null);
  const drag = useRef<{ tipus: Manec | "capcal"; id: number; ultimSnap: number | null; ultimSeek: number } | null>(null);
  const D = Math.max(1, finestra.fi - finestra.inici);
  const pct = (t: number) => ((t - finestra.inici) / D) * 100;

  useEffect(() => {
    if (snapT == null) return;
    const id = window.setTimeout(() => setSnapT(null), 300);
    return () => window.clearTimeout(id);
  }, [snapT]);

  const tempsDe = useCallback(
    (clientX: number) => {
      const r = trackRef.current?.getBoundingClientRect();
      if (!r || r.width <= 0) return finestra.inici;
      return finestra.inici + limita((clientX - r.left) / r.width, 0, 1) * D;
    },
    [finestra.inici, D],
  );

  const tolerancia = useCallback(() => {
    const w = trackRef.current?.getBoundingClientRect().width || 600;
    return (8 / w) * D;
  }, [D]);

  function mouManec(m: Manec, t: number, ambIman: boolean) {
    const d = drag.current;
    let v = t;
    if (ambIman) {
      const r = imanta(t, objectius, tolerancia());
      v = r.t;
      const nou = r.objectiu ? r.objectiu.t : null;
      if (nou != null && nou !== d?.ultimSnap) {
        vibra(8);
        setSnapT(nou);
      }
      if (d) d.ultimSnap = nou;
    }
    if (m === "inici") {
      v = limita(v, Math.max(0, tall.fi - DURADA_MAX), tall.fi - DURADA_MIN);
      onTall({ inici: v, fi: tall.fi }, "inici");
    } else {
      v = limita(v, tall.inici + DURADA_MIN, Math.min(durada, tall.inici + DURADA_MAX));
      onTall({ inici: tall.inici, fi: v }, "fi");
    }
  }

  function onHandleDown(m: Manec) {
    return (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      (e.currentTarget as HTMLElement).focus({ preventScroll: true });
      drag.current = { tipus: m, id: e.pointerId, ultimSnap: null, ultimSeek: 0 };
      setActiu(m);
    };
  }

  function onTrackDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { tipus: "capcal", id: e.pointerId, ultimSnap: null, ultimSeek: performance.now() };
    onSeek(tempsDe(e.clientX));
  }

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const t = tempsDe(e.clientX);
    if (d.tipus === "capcal") {
      const ara = performance.now();
      if (ara - d.ultimSeek > 80) {
        d.ultimSeek = ara;
        onSeek(t);
      }
      return;
    }
    mouManec(d.tipus, t, !e.altKey);
  }

  function onUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.tipus === "capcal") onSeek(tempsDe(e.clientX));
    else onSeek(d.tipus === "inici" ? tall.inici : Math.max(tall.inici, tall.fi - 2));
    drag.current = null;
    setActiu(null);
  }

  function onHandleKey(m: Manec) {
    return (e: React.KeyboardEvent) => {
      if (disabled) return;
      const pas = e.shiftKey ? 5 : 0.5;
      const actual = m === "inici" ? tall.inici : tall.fi;
      let t: number | null = null;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") t = actual - pas;
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") t = actual + pas;
      else if (e.key === "Home") t = m === "inici" ? 0 : tall.inici + DURADA_MIN;
      else if (e.key === "End") t = m === "inici" ? tall.fi - DURADA_MIN : durada;
      if (t == null) return;
      e.preventDefault();
      e.stopPropagation();
      mouManec(m, t, false);
      onSeek(m === "inici" ? limita(t, 0, durada) : Math.max(0, limita(t, 0, durada) - 2));
    };
  }

  // Regle
  const pas = pasRegle(D);
  const marques: number[] = [];
  for (let t = Math.ceil(finestra.inici / pas) * pas; t <= finestra.fi; t += pas) marques.push(t);

  const blocs = torns.filter((t) => t.end > finestra.inici && t.start < finestra.fi);
  const capcalVisible = temps >= finestra.inici && temps <= finestra.fi;

  function manec(m: Manec) {
    const t = m === "inici" ? tall.inici : tall.fi;
    const on = actiu === m;
    return (
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={m === "inici" ? "Entrada del clip" : "Sortida del clip"}
        aria-valuemin={m === "inici" ? 0 : Math.round(tall.inici + DURADA_MIN)}
        aria-valuemax={m === "inici" ? Math.round(tall.fi - DURADA_MIN) : Math.round(durada)}
        aria-valuenow={Math.round(t)}
        aria-valuetext={tempsEnParaules(t)}
        aria-disabled={disabled || undefined}
        onPointerDown={onHandleDown(m)}
        onKeyDown={onHandleKey(m)}
        className={`group/manec absolute -top-4 -bottom-4 z-20 -translate-x-1/2 w-[24px] [@media(pointer:coarse)]:w-[44px] flex justify-center touch-none outline-none ${disabled ? "cursor-default" : "cursor-ew-resize"}`}
        style={{ left: `${pct(t)}%` }}
      >
        <span
          className={`relative h-full w-[10px] rounded-[4px] bg-amber-400 shadow-sm flex items-center justify-center transition-transform motion-reduce:transition-none group-focus-visible/manec:ring-2 group-focus-visible/manec:ring-brand group-focus-visible/manec:ring-offset-1 ${
            on ? "scale-x-125" : ""
          }`}
          aria-hidden
        >
          <span className="w-[2px] h-[14px] rounded-full bg-slate-950/50" />
        </span>
        {on && (
          <span
            className="absolute bottom-full mb-6 [@media(pointer:coarse)]:mb-48 left-1/2 -translate-x-1/2 h-[22px] px-6 inline-flex items-center rounded-[6px] bg-slate-900 text-white text-[11px] font-semibold tabular-nums whitespace-nowrap shadow"
            aria-hidden
          >
            {hms(t)}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`select-none ${disabled ? "opacity-70" : ""}`}>
      {/* Regle (temps del ple) */}
      <div className="relative h-[18px] text-[10px] text-text-tertiary tabular-nums" aria-hidden>
        {marques.map((t) => (
          <span key={t} className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${pct(t)}%` }}>
            {hms(t)}
          </span>
        ))}
      </div>

      <div
        ref={trackRef}
        className={`relative h-[44px] [@media(pointer:coarse)]:h-[52px] rounded-small bg-slate-100 touch-none ${disabled ? "" : "cursor-pointer"}`}
        onPointerDown={onTrackDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {/* Blocs de parlant */}
        <div className="absolute inset-0 overflow-hidden rounded-small" aria-hidden>
          {blocs.map((b) => {
            const a = Math.max(b.start, finestra.inici);
            const z = Math.min(b.end, finestra.fi);
            const w = pct(z) - pct(a);
            return (
              <div
                key={b.idx}
                className="absolute top-[6px] bottom-[6px] rounded-[4px] overflow-hidden flex items-center px-4 border-r border-white/60"
                style={{ left: `${pct(a)}%`, width: `${w}%`, backgroundColor: b.color, color: textSobre(b.color) }}
                title={`${b.nom} · ${hms(b.start)}`}
              >
                <span className="text-[10px] font-semibold truncate">{b.nom}</span>
              </div>
            );
          })}
          {/* Fora del tall: atenuat */}
          <div className="absolute inset-y-0 left-0 bg-white/60" style={{ width: `${Math.max(0, pct(tall.inici))}%` }} />
          <div className="absolute inset-y-0 right-0 bg-white/60" style={{ width: `${Math.max(0, 100 - pct(tall.fi))}%` }} />
        </div>

        {/* Intervenció d'origen */}
        {[intervencio.start, intervencio.end].map((t, i) =>
          t >= finestra.inici && t <= finestra.fi ? (
            <span key={i} className="absolute -top-[2px] -bottom-[2px] border-l-2 border-dashed border-brand/60 pointer-events-none" style={{ left: `${pct(t)}%` }} aria-hidden />
          ) : null,
        )}

        {/* Tall */}
        <div
          className="absolute inset-y-0 ring-2 ring-inset ring-amber-400 rounded-[6px] pointer-events-none"
          style={{ left: `${pct(tall.inici)}%`, width: `${pct(tall.fi) - pct(tall.inici)}%` }}
          aria-hidden
        />

        {snapT != null && <span className="absolute -top-4 -bottom-4 w-px bg-sky-400 pointer-events-none" style={{ left: `${pct(snapT)}%` }} aria-hidden />}

        {/* Capçal */}
        {capcalVisible && (
          <span className="absolute -top-6 -bottom-2 z-10 w-[2px] -translate-x-1/2 bg-text-primary pointer-events-none" style={{ left: `${pct(temps)}%` }} aria-hidden>
            <span className="absolute -top-[3px] left-1/2 -translate-x-1/2 w-[8px] h-[8px] rounded-full bg-text-primary" />
          </span>
        )}

        {manec("inici")}
        {manec("fi")}
      </div>

      <div className="relative h-[16px] mt-2 text-[10px] font-semibold text-brand/80" aria-hidden>
        {intervencio.start >= finestra.inici && intervencio.start <= finestra.fi && (
          <span className="absolute top-0 pl-4 whitespace-nowrap" style={{ left: `${pct(intervencio.start)}%` }}>
            Intervenció
          </span>
        )}
      </div>
    </div>
  );
}
