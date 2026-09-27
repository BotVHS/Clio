"use client";

/**
 * Vista "col·lecció" de /arxius: ?colleccio=<id> a l'URL (des d'una altra
 * pàgina) o esdeveniment de finestra (ja a /arxius, sense recarregar).
 * La barra lateral (DriveColleccionsSidebar) l'obre amb openColleccio().
 */
import { useEffect, useRef } from "react";

export interface ColleccioActiva { id: string; nom: string }

export const DRIVE_COLLECCIO_EVENT = "clio:drive-colleccio";
/** Emès per la pàgina quan canvia la col·lecció activa (null = cap) */
export const DRIVE_COLLECCIO_ACTIVA_EVENT = "clio:drive-colleccio-activa";
/** Emès quan es crea/edita/elimina una col·lecció o un espai (refresca la barra lateral) */
export const DRIVE_COLLECCIONS_CHANGED_EVENT = "clio:drive-colleccions-changed";

export function openColleccio(c: ColleccioActiva, push: (url: string) => void): void {
  if (typeof window !== "undefined" && window.location.pathname === "/arxius") {
    window.dispatchEvent(new CustomEvent<ColleccioActiva>(DRIVE_COLLECCIO_EVENT, { detail: c }));
    return;
  }
  push(`/arxius?colleccio=${encodeURIComponent(c.id)}`);
}

export function announceColleccioActiva(id: string | null): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(DRIVE_COLLECCIO_ACTIVA_EVENT, { detail: { id } }));
}

/** La pàgina /arxius hi respon obrint la vista de la col·lecció. */
export function useDriveColleccio(handler: (c: ColleccioActiva) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get("colleccio");
    let t: ReturnType<typeof setTimeout> | null = null;
    if (id && /^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      window.history.replaceState(null, "", "/arxius");
      // Nom provisional fins que arribi la resposta de l'API
      t = setTimeout(() => ref.current({ id, nom: "Col·lecció" }), 0);
    }
    function onEvent(e: Event) {
      const d = (e as CustomEvent<ColleccioActiva>).detail;
      if (d && typeof d.id === "string") ref.current(d);
    }
    window.addEventListener(DRIVE_COLLECCIO_EVENT, onEvent);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener(DRIVE_COLLECCIO_EVENT, onEvent);
    };
  }, []);
}
