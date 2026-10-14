"use client";

/**
 * App de camp — navegació interna sense anar al servidor.
 *
 * Tota l'app viu en una sola ruta (`app/interventor/[[...vista]]`) i canvia de pantalla amb
 * `history.pushState` (Next 14 sincronitza `usePathname`/`useSearchParams`). Així es pot
 * navegar entre pantalles sense cobertura, i les URL continuen sent enllaçables i recarregables.
 */

import { usePathname, useSearchParams } from "next/navigation";
import { forwardRef, useCallback, type AnchorHTMLAttributes, type MouseEvent } from "react";

export const BASE = "/interventor";

/** Segments de la vista actual: /interventor/incidencia/abc → ["incidencia", "abc"]. */
export function useVista(): { segments: string[]; params: URLSearchParams; ruta: string } {
  const pathname = usePathname() ?? BASE;
  const sp = useSearchParams();
  const resta = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  const segments = resta.split("/").filter(Boolean).map(decodeURIComponent);
  return { segments, params: new URLSearchParams(sp?.toString() ?? ""), ruta: `/${segments.join("/")}` };
}

/** Ruta interna ("/acta", "/incidencia/nova?codi=…") → URL completa. */
export function url(ruta: string): string {
  if (!ruta || ruta === "/") return BASE;
  return `${BASE}${ruta.startsWith("/") ? ruta : `/${ruta}`}`;
}

/** Pantalles visitades dins l'app en aquesta sessió (per saber si «enrere» surt de l'app). */
let profunditat = 0;

export function navega(ruta: string, opts: { substitueix?: boolean } = {}) {
  const desti = url(ruta);
  if (opts.substitueix) window.history.replaceState(null, "", desti);
  else {
    window.history.pushState(null, "", desti);
    profunditat++;
  }
  window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    profunditat = Math.max(0, profunditat - 1);
  });
}

/** Torna enrere dins l'app; si s'hi ha entrat directament (enllaç, recàrrega), va a `perDefecte`. */
export function useEnrere(perDefecte = "/") {
  return useCallback(() => {
    if (profunditat > 0) window.history.back();
    else navega(perDefecte, { substitueix: true });
  }, [perDefecte]);
}

type PropsEnllac = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { a: string; substitueix?: boolean };

/** Enllaç intern: és un <a> de debò (es pot obrir en una pestanya nova) però navega sense servidor. */
export const EnllacCamp = forwardRef<HTMLAnchorElement, PropsEnllac>(function EnllacCamp({ a, substitueix, onClick, ...props }, ref) {
  const href = url(a);
  return (
    <a
      ref={ref}
      href={href}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navega(a, { substitueix });
      }}
      {...props}
    />
  );
});
