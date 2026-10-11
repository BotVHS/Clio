"use client";

/**
 * Reproductor de previsualització de l'editor. Treballa en SEGONS DEL PLE:
 * `tFitxer = tPle − font.inici`. Reprodueix NOMÉS els trams (salta els buits
 * dels talls interns), amb bucle opcional. Si encara no hi ha vídeo (font en
 * preparació), fa servir un rellotge virtual perquè els subtítols, el karaoke i
 * la transcripció es puguin previsualitzar igualment.
 *
 * El temps no és estat de React: es publica en un petit «store» (subscribe /
 * getT) perquè només es tornin a pintar els components que el necessiten
 * (capçal, capes, temps), via useSyncExternalStore.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Tram } from "@/lib/altaveu";

export interface Player {
  /** Ref de callback per al <video> */
  videoRef: (el: HTMLVideoElement | null) => void;
  getVideo: () => HTMLVideoElement | null;
  getT: () => number;
  subscribe: (fn: () => void) => () => void;
  playing: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** Salta a un temps del ple. `rapid`: arrossegant (throttle + fastSeek) */
  seek: (t: number, rapid?: boolean) => void;
  seekRel: (d: number) => void;
  rate: number;
  setRate: (r: number) => void;
  loop: boolean;
  setLoop: (v: boolean) => void;
  fps: number;
  /** Hi ha un <video> carregat */
  teVideo: boolean;
  carregant: boolean;
  errorVideo: string | null;
  /** Volum de previsualització (dB) */
  setVolumDb: (db: number) => void;
}

export function usePlayer(op: { trams: Tram[]; fontInici: number | null; proxyUrl: string | null; fps: number | null; tInicial: number }): Player {
  const vRef = useRef<HTMLVideoElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const videoRef = useCallback((el: HTMLVideoElement | null) => {
    vRef.current = el;
    setVideoEl(el);
  }, []);
  const getVideo = useCallback(() => vRef.current, []);
  const tRef = useRef(op.tInicial);
  const listeners = useRef(new Set<() => void>());
  const tramsRef = useRef(op.trams);
  tramsRef.current = op.trams;
  const fontIniciRef = useRef(op.fontInici);
  fontIniciRef.current = op.fontInici;
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const [rate, setRateState] = useState(1);
  const rateRef = useRef(1);
  const [loop, setLoop] = useState(true);
  const loopRef = useRef(true);
  loopRef.current = loop;
  const [carregant, setCarregant] = useState(!!op.proxyUrl);
  const [errorVideo, setErrorVideo] = useState<string | null>(null);
  const teVideo = !!op.proxyUrl && op.fontInici != null && !errorVideo;
  const teVideoRef = useRef(teVideo);
  teVideoRef.current = teVideo;
  const raf = useRef<number | null>(null);
  const ultimTick = useRef(0);
  const ultimSeek = useRef(0);
  const seekPendent = useRef<number | null>(null);

  const emit = useCallback(() => {
    listeners.current.forEach((f) => f());
  }, []);

  const subscribe = useCallback((fn: () => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);
  const getT = useCallback(() => tRef.current, []);

  const posaVideo = useCallback((t: number, rapid = false) => {
    const v = vRef.current;
    const fi = fontIniciRef.current;
    if (!v || fi == null || !teVideoRef.current) return;
    const tf = Math.max(0, Math.min(t - fi, (v.duration || Infinity) - 0.01));
    const vv = v as HTMLVideoElement & { fastSeek?: (t: number) => void };
    if (rapid && typeof vv.fastSeek === "function") vv.fastSeek(tf);
    else v.currentTime = tf;
  }, []);

  const seek = useCallback(
    (t: number, rapid = false) => {
      tRef.current = t;
      emit();
      if (!rapid) {
        posaVideo(t);
        return;
      }
      // Arrossegant: com a màxim un seek cada 60 ms
      const ara = performance.now();
      if (ara - ultimSeek.current > 60) {
        ultimSeek.current = ara;
        posaVideo(t, true);
      } else {
        seekPendent.current = t;
        window.setTimeout(() => {
          if (seekPendent.current != null) {
            posaVideo(seekPendent.current);
            seekPendent.current = null;
          }
        }, 70);
      }
    },
    [emit, posaVideo],
  );

  /** Si `t` cau fora dels trams, el temps on ha de continuar la reproducció (o null per aturar). */
  const corregeix = useCallback((t: number): number | null | "ok" => {
    const trams = tramsRef.current;
    if (!trams.length) return "ok";
    for (const x of trams) if (t >= x.inici && t < x.fi - 0.02) return "ok";
    const seg = trams.find((x) => x.inici > t - 0.001);
    if (seg) return seg.inici;
    return loopRef.current ? trams[0].inici : null;
  }, []);

  const atura = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    vRef.current?.pause();
  }, []);

  const tick = useCallback(() => {
    if (!playingRef.current) return;
    const ara = performance.now();
    const v = vRef.current;
    let t: number;
    if (teVideoRef.current && v && fontIniciRef.current != null) {
      t = v.currentTime + fontIniciRef.current;
    } else {
      t = tRef.current + ((ara - ultimTick.current) / 1000) * rateRef.current;
    }
    ultimTick.current = ara;
    const c = corregeix(t);
    if (c === null) {
      const trams = tramsRef.current;
      tRef.current = trams[trams.length - 1]?.fi ?? t;
      emit();
      atura();
      return;
    }
    if (c !== "ok") {
      tRef.current = c;
      posaVideo(c);
    } else tRef.current = t;
    emit();
    raf.current = requestAnimationFrame(tick);
  }, [atura, corregeix, emit, posaVideo]);

  const play = useCallback(() => {
    if (playingRef.current) return;
    const trams = tramsRef.current;
    let t = tRef.current;
    // Fora dels trams o al final: comença pel tram següent (o pel primer)
    const dins = trams.some((x) => t >= x.inici && t < x.fi - 0.05);
    if (!dins && trams.length) {
      const seg = trams.find((x) => x.inici > t);
      t = seg ? seg.inici : trams[0].inici;
      tRef.current = t;
      posaVideo(t);
      emit();
    }
    playingRef.current = true;
    setPlaying(true);
    ultimTick.current = performance.now();
    const v = vRef.current;
    if (teVideoRef.current && v) {
      v.playbackRate = rateRef.current;
      v.play().catch(() => {
        // Autoplay bloquejat o vídeo no disponible: continua amb el rellotge virtual
      });
    }
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
  }, [emit, posaVideo, tick]);

  const pause = useCallback(() => atura(), [atura]);
  const toggle = useCallback(() => (playingRef.current ? atura() : play()), [atura, play]);
  const seekRel = useCallback((d: number) => seek(tRef.current + d), [seek]);

  const setRate = useCallback((r: number) => {
    rateRef.current = r;
    setRateState(r);
    if (vRef.current) vRef.current.playbackRate = r;
  }, []);

  const setVolumDb = useCallback((db: number) => {
    if (vRef.current) vRef.current.volume = Math.max(0, Math.min(1, 10 ** (db / 20)));
  }, []);

  // Esdeveniments del <video>
  useEffect(() => {
    const v = videoEl;
    if (!v || !op.proxyUrl) return;
    setCarregant(true);
    setErrorVideo(null);
    const onMeta = () => {
      setCarregant(false);
      posaVideo(tRef.current);
    };
    const onWaiting = () => setCarregant(true);
    const onPlaying = () => setCarregant(false);
    const onError = () => {
      setCarregant(false);
      setErrorVideo("No s'ha pogut carregar el vídeo de previsualització.");
    };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("waiting", onWaiting);
    v.addEventListener("playing", onPlaying);
    v.addEventListener("canplay", onPlaying);
    v.addEventListener("error", onError);
    if (v.readyState >= 1) onMeta();
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("waiting", onWaiting);
      v.removeEventListener("playing", onPlaying);
      v.removeEventListener("canplay", onPlaying);
      v.removeEventListener("error", onError);
    };
  }, [videoEl, op.proxyUrl, posaVideo]);

  useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  // Pausa en amagar la pestanya (mòbil: canvi d'app)
  useEffect(() => {
    const f = () => document.visibilityState === "hidden" && atura();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [atura]);

  return useMemo(
    () => ({
      videoRef,
      getVideo,
      getT,
      subscribe,
      playing,
      play,
      pause,
      toggle,
      seek,
      seekRel,
      rate,
      setRate,
      loop,
      setLoop,
      fps: op.fps && op.fps > 0 ? op.fps : 25,
      teVideo,
      carregant: teVideo && carregant,
      errorVideo,
      setVolumDb,
    }),
    [videoRef, getVideo, getT, subscribe, playing, play, pause, toggle, seek, seekRel, rate, setRate, loop, op.fps, teVideo, carregant, errorVideo, setVolumDb],
  );
}

/** Temps actual del ple (es torna a pintar a cada fotograma mentre es reprodueix). */
export function useTemps(p: Pick<Player, "subscribe" | "getT">): number {
  return useSyncExternalStore(p.subscribe, p.getT, p.getT);
}

/** Valor derivat del temps: només es torna a pintar quan canvia el resultat (primitiu). */
export function useTempsDerivat<T extends string | number | boolean | null>(p: Pick<Player, "subscribe" | "getT">, sel: (t: number) => T): T {
  const selRef = useRef(sel);
  selRef.current = sel;
  const get = useCallback(() => selRef.current(p.getT()), [p]);
  return useSyncExternalStore(p.subscribe, get, get);
}
