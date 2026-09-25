"use client";

import { useCallback, useEffect, useRef } from "react";

export interface LongPressPoint {
  x: number;
  y: number;
}

/** Temps (ms) que cal mantenir el dit per considerar-ho una pulsació llarga */
export const LONG_PRESS_MS = 450;
/** Desplaçament màxim (px) abans de considerar que l'usuari fa scroll */
const MOVE_TOLERANCE = 10;

/**
 * Pulsació llarga per a pantalles tàctils (targetes i files del Drive).
 * - Cancel·la si el dit es mou (scroll) o si hi ha més d'un dit.
 * - Després d'una pulsació llarga, el `touchend` fa preventDefault per evitar el clic sintètic.
 * - Permet ignorar el `contextmenu` natiu d'Android que arriba durant la mateixa pulsació.
 */
export function useLongPress(onLongPress?: (point: LongPressPoint) => void, delay = LONG_PRESS_MS) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef<LongPressPoint | null>(null);
  const firedRef = useRef(false);
  const touchingRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const clear = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  useEffect(() => clear, [clear]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchingRef.current = true;
    lastTouchAtRef.current = Date.now();
    firedRef.current = false;
    clear();
    if (!callbackRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY };
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      firedRef.current = true;
      const point = startRef.current ?? { x: 0, y: 0 };
      try { navigator.vibrate?.(15); } catch { /* no suportat */ }
      callbackRef.current?.(point);
    }, delay);
  }, [clear, delay]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!timerRef.current || !startRef.current) return;
    const t = e.touches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - startRef.current.x, t.clientY - startRef.current.y) > MOVE_TOLERANCE) clear();
  }, [clear]);

  /** Retorna true si el toc ha estat una pulsació llarga (i ja s'ha gestionat) */
  const onTouchEnd = useCallback((e: React.TouchEvent): boolean => {
    touchingRef.current = false;
    lastTouchAtRef.current = Date.now();
    clear();
    if (firedRef.current) {
      if (e.cancelable) e.preventDefault();
      return true;
    }
    return false;
  }, [clear]);

  const onTouchCancel = useCallback(() => {
    touchingRef.current = false;
    clear();
  }, [clear]);

  /** Consumeix l'estat "acaba de disparar-se" (per ignorar el clic posterior) */
  const consumeFired = useCallback(() => {
    const fired = firedRef.current;
    firedRef.current = false;
    return fired;
  }, []);

  /** Cert si la interacció actual/recent és tàctil */
  const isRecentTouch = useCallback(() => touchingRef.current || Date.now() - lastTouchAtRef.current < 800, []);

  return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, consumeFired, isRecentTouch };
}
