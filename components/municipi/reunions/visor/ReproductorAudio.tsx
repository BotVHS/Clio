"use client";

/**
 * Reproductor d'àudio de la reunió: substitueix el reproductor de YouTube del
 * visor del ple. Mateix contracte d'ordres que YoutubePlayerHandle (seek, play,
 * pause, getTime) més `playClip` per a les mostres de veu.
 *
 *   Fila 1: ▶/❚❚ · ⟲10 · ⟳10 · 12:31 / 58:10 ··········· [⌨] [1×]
 *   Fila 2: pista de parlants (un tram per torn, color per persona o per bloc)
 *           amb capçal; és un slider accessible (←/→ ±5 s, PgUp/PgDn ±30 s, Inici/Fi)
 *   Fila 3: `children` (la franja «qui parla · Segueix l'àudio» del visor)
 *
 * El temps arriba de `timeupdate` (~4 Hz) i s'interpola amb requestAnimationFrame
 * només per al capçal (el visor rep `onTime` a ~4 Hz, com amb YouTube).
 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlertTriangle, Keyboard, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { IconButton, MenuItem, MenuLabel, Modal, Popover } from "@/components/municipi/tauler/ui";
import { formatTemps } from "@/lib/municipi-plens";

export interface ReproductorAudioHandle {
  /** Salta al segon indicat i reprodueix (amb `{ play: false }` només salta). */
  seek: (segons: number, opts?: { play?: boolean }) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** Temps actual (s) */
  getTime: () => number;
  /** Reprodueix un fragment i s'atura a `fi` (mostres de veu). */
  playClip: (inici: number, fi: number) => void;
  /** Atura el fragment en curs (i la reproducció). */
  stopClip: () => void;
  /** Canvia la velocitat un pas amunt (+1) o avall (-1). */
  canviaVelocitat: (pas: 1 | -1) => void;
}

export interface TramPista {
  inici: number;
  fi: number;
  color: string;
  /** Fora del filtre actiu: es pinta atenuat */
  atenuat?: boolean;
}

export const VELOCITATS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const CLAU_VELOCITAT = "clio.audio.velocitat";

export function formatVelocitat(v: number): string {
  return `${String(v).replace(".", ",")}×`;
}

function textDurada(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : "", `${sec} s`].filter(Boolean).join(" ");
}

export const ReproductorAudio = forwardRef<
  ReproductorAudioHandle,
  {
    src: string;
    /** Durada coneguda (s); si no, la de les metadades */
    durada?: number | null;
    /** Etiqueta accessible del reproductor */
    titol: string;
    onTime?: (segons: number) => void;
    onPlayingChange?: (playing: boolean) => void;
    /** Fragment en curs (mostra de veu) o null */
    onClipChange?: (clip: { inici: number; fi: number } | null) => void;
    pista?: TramPista[];
    /** Qui parla en un moment (per al tooltip i l'aria-valuetext) */
    nomEn?: (segons: number) => string | null;
    /** Amaga la pista (reproductor reduït a mòbil) */
    compacte?: boolean;
    /** Obre l'ajuda de dreceres (botó ⌨) */
    onDreceres?: () => void;
    children?: React.ReactNode;
  }
>(function ReproductorAudio({ src, durada: duradaProp, titol, onTime, onPlayingChange, onClipChange, pista = [], nomEn, compacte = false, onDreceres, children }, ref) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [temps, setTemps] = useState(0);
  const [duradaMeta, setDuradaMeta] = useState(0);
  const [reproduint, setReproduint] = useState(false);
  const [error, setError] = useState(false);
  const [carregant, setCarregant] = useState(true);
  const [velocitat, setVelocitat] = useState(1);
  const clip = useRef<{ inici: number; fi: number } | null>(null);
  const pendent = useRef<{ t: number; play: boolean } | null>(null);
  const onTimeRef = useRef(onTime);
  const onPlayingRef = useRef(onPlayingChange);
  const onClipRef = useRef(onClipChange);
  onTimeRef.current = onTime;
  onPlayingRef.current = onPlayingChange;
  onClipRef.current = onClipChange;

  const durada = duradaMeta || duradaProp || 0;

  // Velocitat desada
  useEffect(() => {
    const v = Number(window.localStorage.getItem(CLAU_VELOCITAT));
    if ((VELOCITATS as readonly number[]).includes(v)) setVelocitat(v);
  }, []);
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = velocitat;
  }, [velocitat]);

  const triaVelocitat = useCallback((v: number) => {
    setVelocitat(v);
    try {
      window.localStorage.setItem(CLAU_VELOCITAT, String(v));
    } catch {
      /* mode privat */
    }
  }, []);

  const acabaClip = useCallback(() => {
    if (!clip.current) return;
    clip.current = null;
    onClipRef.current?.(null);
  }, []);

  const seek = useCallback((s: number, opts?: { play?: boolean }) => {
    const a = audioRef.current;
    const t = Math.max(0, s);
    const play = opts?.play ?? true;
    setTemps(t);
    onTimeRef.current?.(t);
    if (!a) return;
    if (a.readyState < 1) {
      pendent.current = { t, play };
      a.load();
      return;
    }
    a.currentTime = t;
    if (play) void a.play().catch(() => undefined);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      seek: (s, opts) => {
        acabaClip();
        seek(s, opts);
      },
      play: () => void audioRef.current?.play().catch(() => undefined),
      pause: () => audioRef.current?.pause(),
      toggle: () => {
        const a = audioRef.current;
        if (!a) return;
        if (a.paused) void a.play().catch(() => undefined);
        else a.pause();
      },
      getTime: () => audioRef.current?.currentTime ?? 0,
      playClip: (inici, fi) => {
        clip.current = { inici, fi };
        onClipRef.current?.({ inici, fi });
        seek(inici, { play: true });
      },
      stopClip: () => {
        audioRef.current?.pause();
        acabaClip();
      },
      canviaVelocitat: (pas) => {
        setVelocitat((v) => {
          const i = VELOCITATS.indexOf(v as (typeof VELOCITATS)[number]);
          const nou = VELOCITATS[Math.max(0, Math.min(VELOCITATS.length - 1, (i < 0 ? 1 : i) + pas))];
          try {
            window.localStorage.setItem(CLAU_VELOCITAT, String(nou));
          } catch {
            /* mode privat */
          }
          return nou;
        });
      },
    }),
    [seek, acabaClip],
  );

  // Capçal fluid mentre reprodueix (només repinta el reproductor)
  useEffect(() => {
    if (!reproduint) return;
    let raf = 0;
    const pas = () => {
      const a = audioRef.current;
      if (a) {
        setTemps(a.currentTime);
        const c = clip.current;
        if (c && a.currentTime >= c.fi) {
          a.pause();
          acabaClip();
        }
      }
      raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [reproduint, acabaClip]);

  function reintenta() {
    setError(false);
    setCarregant(true);
    audioRef.current?.load();
  }

  const fraccio = durada ? Math.min(1, temps / durada) : 0;
  const nomAra = nomEn?.(temps) ?? null;

  return (
    <div>
      {/* Sense subtítols: la transcripció sincronitzada és al costat */}
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(e) => {
          setCarregant(false);
          setError(false);
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuradaMeta(d);
          e.currentTarget.playbackRate = velocitat;
          const p = pendent.current;
          if (p) {
            pendent.current = null;
            e.currentTarget.currentTime = p.t;
            if (p.play) void e.currentTarget.play().catch(() => undefined);
          }
        }}
        onTimeUpdate={(e) => onTimeRef.current?.(e.currentTarget.currentTime)}
        onSeeked={(e) => onTimeRef.current?.(e.currentTarget.currentTime)}
        onPlay={() => {
          setReproduint(true);
          onPlayingRef.current?.(true);
        }}
        onPause={(e) => {
          setReproduint(false);
          setTemps(e.currentTarget.currentTime);
          onPlayingRef.current?.(false);
        }}
        onEnded={() => {
          setReproduint(false);
          onPlayingRef.current?.(false);
          acabaClip();
        }}
        onWaiting={() => setCarregant(true)}
        onCanPlay={() => setCarregant(false)}
        onError={() => {
          setError(true);
          setCarregant(false);
          setReproduint(false);
          onPlayingRef.current?.(false);
        }}
      />

      {/* Fila 1: controls */}
      <div className="flex items-center gap-6 px-10 pt-10">
        {error ? (
          <div role="alert" className="flex flex-1 flex-wrap items-center gap-8 min-h-[40px]">
            <span className="inline-flex items-center gap-6 text-[12px] font-medium text-red-700">
              <AlertTriangle size={14} aria-hidden /> No s&apos;ha pogut carregar l&apos;àudio
            </span>
            <button
              type="button"
              onClick={reintenta}
              className="inline-flex items-center gap-5 h-[28px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                const a = audioRef.current;
                if (!a) return;
                if (a.paused) void a.play().catch(() => undefined);
                else a.pause();
              }}
              aria-label={reproduint ? "Pausa" : "Reprodueix"}
              title={reproduint ? "Pausa (K)" : "Reprodueix (K)"}
              className="w-[40px] h-[40px] rounded-full bg-brand text-white hover:bg-brand-hover inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2"
            >
              {reproduint ? <Pause size={17} className="fill-current" aria-hidden /> : <Play size={17} className="fill-current ml-[2px]" aria-hidden />}
            </button>
            <IconButton label="Enrere 10 segons" title="Enrere 10 segons (J)" onClick={() => seek(Math.max(0, (audioRef.current?.currentTime ?? temps) - 10), { play: reproduint })} size={32}>
              <RotateCcw size={15} />
            </IconButton>
            <IconButton label="Endavant 10 segons" title="Endavant 10 segons (L)" onClick={() => seek(Math.min(durada || Infinity, (audioRef.current?.currentTime ?? temps) + 10), { play: reproduint })} size={32}>
              <RotateCw size={15} />
            </IconButton>
            <span className="text-[12px] tabular-nums whitespace-nowrap ml-2">
              <span className="font-semibold text-text-primary">{formatTemps(temps)}</span>
              <span className="text-text-tertiary"> / {durada ? formatTemps(durada) : "–:––"}</span>
            </span>
            {carregant && !reproduint && <span className="sr-only">Carregant l&apos;àudio</span>}
          </>
        )}
        <span className="ml-auto" />
        {onDreceres && (
          <IconButton label="Dreceres de teclat" onClick={onDreceres} size={30} className="hidden md:inline-flex">
            <Keyboard size={15} />
          </IconButton>
        )}
        <Popover
          align="right"
          width={160}
          trigger={(open, toggle) => (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label={`Velocitat de reproducció: ${formatVelocitat(velocitat)}`}
              className={`inline-flex items-center justify-center h-[32px] min-w-[44px] px-8 rounded-small border text-[12px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                velocitat !== 1 ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary hover:border-slate-300"
              }`}
            >
              {formatVelocitat(velocitat)}
            </button>
          )}
        >
          {(close) => (
            <div role="menu" aria-label="Velocitat de reproducció">
              <MenuLabel>Velocitat</MenuLabel>
              {VELOCITATS.map((v) => (
                <MenuItem
                  key={v}
                  role="menuitemradio"
                  aria-checked={velocitat === v}
                  selected={velocitat === v}
                  onClick={() => {
                    triaVelocitat(v);
                    close();
                  }}
                >
                  <span className="tabular-nums">{formatVelocitat(v)}</span>
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>
      </div>

      {/* Fila 2: pista de parlants */}
      {!compacte && (
        <PistaParlants
          durada={durada}
          temps={temps}
          fraccio={fraccio}
          pista={pista}
          nomEn={nomEn}
          nomAra={nomAra}
          desactivada={error}
          onSeek={(s) => seek(s, { play: reproduint })}
          titol={titol}
        />
      )}
      {compacte && <div className="h-[8px]" aria-hidden />}

      {children}
    </div>
  );
});

function PistaParlants({
  durada,
  temps,
  fraccio,
  pista,
  nomEn,
  nomAra,
  desactivada,
  onSeek,
  titol,
}: {
  durada: number;
  temps: number;
  fraccio: number;
  pista: TramPista[];
  nomEn?: (s: number) => string | null;
  nomAra: string | null;
  desactivada: boolean;
  onSeek: (s: number) => void;
  titol: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const [arrossegant, setArrossegant] = useState(false);

  const tempsDe = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !durada) return null;
    const x = Math.max(0, Math.min(r.width, clientX - r.left));
    return { x, t: (x / r.width) * durada };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!durada) return;
    const salts: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5, PageDown: -30, PageUp: 30 };
    if (e.key in salts) {
      e.preventDefault();
      e.stopPropagation();
      onSeek(Math.max(0, Math.min(durada, temps + salts[e.key])));
    } else if (e.key === "Home") {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === "End") {
      e.preventDefault();
      onSeek(Math.max(0, durada - 1));
    }
  };

  const nomHover = hover ? nomEn?.(hover.t) : null;

  return (
    <div className="px-10 py-4">
      <div
        ref={ref}
        role="slider"
        tabIndex={desactivada ? -1 : 0}
        aria-label={`Posició de l'àudio · ${titol}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(durada)}
        aria-valuenow={Math.round(temps)}
        aria-valuetext={`${textDurada(temps)} de ${textDurada(durada)}${nomAra ? `; parla ${nomAra}` : ""}`}
        aria-disabled={desactivada || !durada || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (desactivada || !durada) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setArrossegant(true);
          const p = tempsDe(e.clientX);
          if (p) setHover(p);
        }}
        onPointerMove={(e) => {
          const p = tempsDe(e.clientX);
          if (p) setHover(p);
        }}
        onPointerUp={(e) => {
          if (!arrossegant) return;
          setArrossegant(false);
          const p = tempsDe(e.clientX);
          if (p) onSeek(p.t);
          if (e.pointerType !== "mouse") setHover(null);
        }}
        onPointerCancel={() => {
          setArrossegant(false);
          setHover(null);
        }}
        onPointerLeave={() => !arrossegant && setHover(null)}
        className="group relative h-[32px] flex items-center cursor-pointer touch-none select-none rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {/* Pista */}
        <div className="relative w-full h-[10px] rounded-full overflow-hidden bg-slate-100" aria-hidden>
          {durada > 0 &&
            pista.map((tr, i) => (
              <span
                key={i}
                className={`absolute top-0 bottom-0 transition-opacity motion-reduce:transition-none ${tr.atenuat ? "opacity-25" : ""}`}
                style={{
                  left: `${(tr.inici / durada) * 100}%`,
                  width: `max(1px, ${((tr.fi - tr.inici) / durada) * 100}%)`,
                  backgroundColor: tr.color,
                }}
              />
            ))}
          {/* Part reproduïda: vel tènue a sobre */}
          <span className="absolute inset-y-0 left-0 bg-brand/10" style={{ width: `${fraccio * 100}%` }} />
        </div>
        {/* Capçal */}
        {durada > 0 && (
          <span className="absolute top-[4px] bottom-[4px] w-[2px] -ml-[1px] bg-brand rounded-full pointer-events-none" style={{ left: `${(arrossegant && hover ? hover.x / (ref.current?.clientWidth || 1) : fraccio) * 100}%` }} aria-hidden>
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[12px] h-[12px] rounded-full bg-brand ring-2 ring-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity motion-reduce:transition-none" />
          </span>
        )}
        {/* Tooltip */}
        {hover && durada > 0 && (
          <span
            className="absolute bottom-full mb-2 -translate-x-1/2 px-6 py-[2px] rounded-[6px] bg-slate-900 text-white text-[11px] font-medium tabular-nums whitespace-nowrap pointer-events-none shadow-card-md"
            style={{ left: Math.max(40, Math.min((ref.current?.clientWidth ?? 0) - 40, hover.x)) }}
            aria-hidden
          >
            {formatTemps(hover.t)}
            {nomHover && <span className="font-normal text-white/80"> · {nomHover}</span>}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Dreceres de teclat ──────────────────────────────────────────────────────

export interface AccionsDreceres {
  toggle: () => void;
  salta: (delta: number) => void;
  tornAnterior: () => void;
  tornSeguent: () => void;
  velocitat: (pas: 1 | -1) => void;
  segueix: () => void;
  cerca: () => void;
  ajuda: () => void;
}

function esCampEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  return !!t.closest("input, textarea, select, [contenteditable], [role='slider'], [role='dialog'], [role='menu'], [role='listbox']");
}

/** Dreceres del reproductor: no actuen dins de camps de text, menús ni diàlegs. */
export function useDreceresAudio(actiu: boolean, accions: AccionsDreceres) {
  const ref = useRef(accions);
  ref.current = accions;
  useEffect(() => {
    if (!actiu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (esCampEditable(e.target)) return;
      if (document.querySelector("[aria-modal='true']")) return;
      const a = ref.current;
      // Botons amb focus: l'espai ja els activa
      if (e.key === " " && e.target instanceof HTMLElement && e.target.closest("button, a, label")) return;
      const accio: Record<string, (() => void) | undefined> = {
        " ": a.toggle,
        k: a.toggle,
        K: a.toggle,
        j: () => a.salta(-10),
        J: () => a.salta(-10),
        l: () => a.salta(10),
        L: () => a.salta(10),
        ArrowLeft: () => a.salta(-5),
        ArrowRight: () => a.salta(5),
        ",": a.tornAnterior,
        ".": a.tornSeguent,
        "<": () => a.velocitat(-1),
        ">": () => a.velocitat(1),
        f: a.segueix,
        F: a.segueix,
        "/": a.cerca,
        "?": a.ajuda,
      };
      const fn = accio[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actiu]);
}

const DRECERES: Array<{ tecles: string[]; text: string }> = [
  { tecles: ["Espai", "K"], text: "Reprodueix o pausa" },
  { tecles: ["J", "L"], text: "Enrere o endavant 10 segons" },
  { tecles: ["←", "→"], text: "Enrere o endavant 5 segons" },
  { tecles: [",", "."], text: "Torn anterior o següent" },
  { tecles: ["<", ">"], text: "Més lent o més ràpid" },
  { tecles: ["F"], text: "Activa o desactiva «Segueix l'àudio»" },
  { tecles: ["/"], text: "Cerca a la transcripció" },
  { tecles: ["?"], text: "Mostra aquesta ajuda" },
];

export function ModalDreceres({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Dreceres de teclat" subtitle="Funcionen quan no estàs escrivint en un camp de text." width={420}>
      <dl className="divide-y divide-border">
        {DRECERES.map((d) => (
          <div key={d.text} className="flex items-center gap-12 py-8">
            <dt className="flex items-center gap-4 w-[96px] shrink-0">
              {d.tecles.map((k) => (
                <kbd key={k} className="inline-flex items-center justify-center min-w-[24px] h-[24px] px-6 rounded-[6px] border border-border bg-background text-[11px] font-semibold text-text-primary shadow-card">
                  {k}
                </kbd>
              ))}
            </dt>
            <dd className="text-[13px] text-text-secondary">{d.text}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

// ─── Mostres de veu fora del visor ───────────────────────────────────────────

/**
 * Reproductor ocult per escoltar mostres de veu (pestanya «Parlants i blocs»,
 * on no hi ha el reproductor del visor). Un sol fragment alhora.
 */
export function useMostraAudio(src: string | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [clip, setClip] = useState<{ inici: number; fi: number } | null>(null);
  const [temps, setTemps] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!src) return;
    const a = new Audio();
    a.preload = "none";
    a.src = src;
    audio.current = a;
    const onError = () => {
      setError(true);
      setClip(null);
    };
    a.addEventListener("error", onError);
    return () => {
      a.pause();
      a.removeEventListener("error", onError);
      a.removeAttribute("src");
      audio.current = null;
    };
  }, [src]);

  useEffect(() => {
    if (!clip) return;
    let raf = 0;
    const pas = () => {
      const a = audio.current;
      if (!a) return;
      setTemps(a.currentTime);
      if (a.currentTime >= clip.fi || a.ended) {
        a.pause();
        setClip(null);
        return;
      }
      raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [clip]);

  const playClip = useCallback((inici: number, fi: number) => {
    const a = audio.current;
    if (!a) return;
    setError(false);
    const arrenca = () => {
      a.currentTime = inici;
      void a.play().catch(() => setClip(null));
    };
    setTemps(inici);
    setClip({ inici, fi });
    if (a.readyState < 1) {
      a.preload = "metadata";
      a.addEventListener("loadedmetadata", arrenca, { once: true });
      a.load();
    } else arrenca();
  }, []);

  const stop = useCallback(() => {
    audio.current?.pause();
    setClip(null);
  }, []);

  return { clip, temps, error, playClip, stop };
}
