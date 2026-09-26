"use client";

/**
 * Accions del Drive disparades des de fora de la pàgina /arxius (paleta Ctrl+K,
 * carpetes fixades de la barra lateral...).
 *
 * - Des d'una altra pàgina: es navega a /arxius?accio=<accio>[&id=|&vista=].
 * - Ja a /arxius: s'envia un esdeveniment de finestra (sense recarregar), perquè
 *   l'efecte inicial de la pàgina només llegeix l'URL en muntar-se.
 *
 * La pàgina hi respon amb useDriveUrlActions(handlers).
 */
import { useEffect, useRef } from "react";

export type DriveUrlAction =
  | { accio: "obrir"; id: string }
  | { accio: "nova-carpeta" }
  | { accio: "pujar" }
  | { accio: "vista"; vista: string };

export const DRIVE_ACTION_EVENT = "clio:drive-action";

export function driveActionUrl(a: DriveUrlAction): string {
  if (a.accio === "obrir") return `/arxius?obrir=${encodeURIComponent(a.id)}`;
  const qs = new URLSearchParams({ accio: a.accio });
  if (a.accio === "vista") qs.set("vista", a.vista);
  return `/arxius?${qs}`;
}

/** Executa l'acció: esdeveniment si ja som a /arxius; si no, navegació. */
export function triggerDriveAction(a: DriveUrlAction, push: (url: string) => void): void {
  if (typeof window !== "undefined" && window.location.pathname === "/arxius") {
    window.dispatchEvent(new CustomEvent<DriveUrlAction>(DRIVE_ACTION_EVENT, { detail: a }));
    return;
  }
  push(driveActionUrl(a));
}

/** Llegeix ?accio= de l'URL (i el treu) o null. `obrir` el gestiona la pàgina mateixa. */
function readUrlAction(): DriveUrlAction | null {
  const sp = new URLSearchParams(window.location.search);
  const accio = sp.get("accio");
  if (!accio) return null;
  sp.delete("accio");
  const vista = sp.get("vista");
  sp.delete("vista");
  const rest = sp.toString();
  window.history.replaceState(null, "", `/arxius${rest ? `?${rest}` : ""}`);
  if (accio === "nova-carpeta" || accio === "pujar") return { accio };
  if (accio === "vista" && vista) return { accio, vista };
  return null;
}

export function useDriveUrlActions(handler: (a: DriveUrlAction) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const initial = readUrlAction();
    // Després del primer render (la pàgina ja ha inicialitzat la vista)
    const t = initial ? setTimeout(() => ref.current(initial), 0) : null;
    function onEvent(e: Event) {
      const detail = (e as CustomEvent<DriveUrlAction>).detail;
      if (detail && typeof detail === "object" && "accio" in detail) ref.current(detail);
    }
    window.addEventListener(DRIVE_ACTION_EVENT, onEvent);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener(DRIVE_ACTION_EVENT, onEvent);
    };
  }, []);
}
