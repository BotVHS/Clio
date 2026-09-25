"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Cada quant es renova el bloqueig (el servidor el fa caducar als 2 minuts) */
const HEARTBEAT_MS = 60 * 1000;

export interface DriveLockHolder {
  id: string;
  nom: string;
}

export type DriveEditLockState =
  | { status: "pending" }
  | { status: "held"; fins: string }
  | { status: "blocked"; per: DriveLockHolder; fins: string }
  /** No s'ha pogut obtenir (sense permís, error de xarxa…): el desat informarà de l'error */
  | { status: "unavailable" };

/**
 * Bloqueig d'edició d'un document del Drive (POST/DELETE /api/drive/nodes/[id]/bloqueig):
 * l'adquireix en obrir l'editor, el renova cada 60 s i l'allibera en sortir
 * (desmuntar o `pagehide`, amb navigator.sendBeacon perquè arribi encara que es tanqui la pestanya).
 */
export function useDriveEditLock(nodeId: string | null | undefined) {
  const [state, setState] = useState<DriveEditLockState>({ status: "pending" });
  const heldRef = useRef(false);
  /** Invalida respostes d'un node anterior o arribades després de desmuntar */
  const genRef = useRef(0);

  const acquire = useCallback(async (forcar = false): Promise<DriveEditLockState> => {
    if (!nodeId) return { status: "pending" };
    const gen = genRef.current;
    let next: DriveEditLockState;
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/bloqueig`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(forcar ? { forcar: true } : {}),
      });
      const data = (await res.json().catch(() => null)) as
        | { fins?: string; bloquejatPer?: DriveLockHolder; error?: string }
        | null;
      if (res.ok && data?.fins) next = { status: "held", fins: data.fins };
      else if (res.status === 423 && data?.bloquejatPer) {
        next = { status: "blocked", per: data.bloquejatPer, fins: data.fins ?? "" };
      } else next = { status: "unavailable" };
    } catch {
      // Error de xarxa puntual: si ja el teníem, es manté (caduca sol si no es recupera)
      next = heldRef.current ? { status: "held", fins: "" } : { status: "unavailable" };
    }
    if (gen !== genRef.current) {
      // Resposta tardana d'un editor ja tancat: no deixar el bloqueig penjat
      if (next.status === "held") {
        fetch(`/api/drive/nodes/${nodeId}/bloqueig`, { method: "DELETE", keepalive: true }).catch(() => null);
      }
      return next;
    }
    heldRef.current = next.status === "held";
    setState(next);
    return next;
  }, [nodeId]);

  useEffect(() => {
    if (!nodeId) return;
    const url = `/api/drive/nodes/${nodeId}/bloqueig`;
    setState({ status: "pending" });
    acquire();
    const timer = setInterval(() => { if (heldRef.current) acquire(); }, HEARTBEAT_MS);

    const onPageHide = () => {
      if (!heldRef.current) return;
      heldRef.current = false;
      // sendBeacon només fa POST → variant ?release=1
      if (!navigator.sendBeacon?.(`${url}?release=1`)) {
        fetch(url, { method: "DELETE", keepalive: true }).catch(() => null);
      }
    };
    // Tornar a la pàgina des de la bfcache: el bloqueig s'havia alliberat
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) acquire(); };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      genRef.current++;
      if (heldRef.current) {
        heldRef.current = false;
        fetch(url, { method: "DELETE", keepalive: true }).catch(() => null);
      }
    };
  }, [nodeId, acquire]);

  /** El servidor ha rebutjat un desat (423): algú altre té el bloqueig */
  const markBlocked = useCallback((per: DriveLockHolder, fins: string) => {
    heldRef.current = false;
    setState({ status: "blocked", per, fins });
  }, []);

  return {
    state,
    retry: useCallback(() => acquire(false), [acquire]),
    force: useCallback(() => acquire(true), [acquire]),
    markBlocked,
  };
}
