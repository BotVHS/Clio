"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { escriuEstatUrl, llegeixEstatUrl, type EstatUrlAtles, type FiltresAtles } from "./filtres";

export interface CanviEstatUrl extends Partial<Omit<EstatUrlAtles, "filtres">> {
  filtres?: Partial<FiltresAtles>;
}

/**
 * Estat de l'Atles desat a la URL (compartible; el botó enrere funciona).
 * Els canvis de capa i filtres fan `replace` (no omplen l'historial); la selecció fa `push`.
 *
 * Es fa servir directament `history.pushState/replaceState` (Next ≥ 14.1 els sincronitza
 * amb useSearchParams): canviar de capa, de filtre o de selecció és instantani i no fa
 * cap petició al servidor (router.push tornaria a renderitzar el layout al servidor).
 */
export function useEstatUrl() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const cadena = sp?.toString() ?? "";
  const estat = useMemo(() => llegeixEstatUrl(new URLSearchParams(cadena)), [cadena]);

  const actualitza = useCallback(
    (canvi: CanviEstatUrl, opcions: { push?: boolean } = {}) => {
      const actual = llegeixEstatUrl(new URLSearchParams(window.location.search));
      const nou: EstatUrlAtles = { ...actual, ...canvi, filtres: { ...actual.filtres, ...(canvi.filtres ?? {}) } };
      // Canviar de capa desfà l'aïllament de la llegenda (les classes són d'una altra capa)
      if (canvi.capa && canvi.capa !== actual.capa && canvi.iso === undefined) nou.iso = null;
      const q = escriuEstatUrl(nou).toString();
      const url = q ? `${pathname}?${q}` : pathname;
      if (url === `${window.location.pathname}${window.location.search}`) return;
      if (opcions.push) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [pathname]
  );

  return { ...estat, actualitza, cadena };
}
