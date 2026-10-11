"use client";

/**
 * Peces mínimes d'Altaveu que fa servir la pestanya «Altaveu» de cada espai
 * municipal (MunicipiTabs). Viuen apart d'AltaveuApp perquè el layout de
 * l'espai no arrossegui el codi de la secció (zod, catàleg, hooks…).
 */

import { useQuery } from "@tanstack/react-query";

/**
 * Enllaç de la pestanya «Altaveu» d'un espai (docs/altaveu/v2-pla.md §3.6): al
 * subdomini o per a comptes `municipiOnly`, el muntatge acotat; si no, la
 * secció global filtrada a l'espai.
 */
export function hrefAltaveuMunicipi(slug: string, municipiOnly: boolean, esSubdomini: boolean): string {
  if (esSubdomini) return "/altaveu";
  if (municipiOnly) return `/municipi/${slug}/altaveu`;
  return `/altaveu?ambit=mun:${encodeURIComponent(slug)}`;
}

/** Mateixa clau que `useAltaveuEstat` (useAltaveu.ts): comparteixen la memòria cau. */
function clauEstat(ambit: string) {
  return ["altaveu", "estat", ambit] as const;
}

/**
 * Feines en curs (preparació de mitjans i exportacions): un número mono, sense
 * pastilla de color.
 */
export function AltaveuInsignia({ espaiSlug, enabled = true }: { espaiSlug?: string; enabled?: boolean }) {
  const ambit = espaiSlug ? `mun:${espaiSlug}` : "";
  const { data } = useQuery({
    queryKey: clauEstat(ambit),
    queryFn: async () => {
      const res = await fetch(`/api/altaveu/estat${ambit ? `?ambit=${encodeURIComponent(ambit)}` : ""}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      return (await res.json()) as { actius?: number };
    },
    refetchInterval: (q) => ((q.state.data?.actius ?? 0) > 0 ? 3_000 : 30_000),
    enabled,
    staleTime: 2_000,
    retry: false,
  });
  const n = data?.actius ?? 0;
  if (n <= 0) return null;
  return (
    <span className="font-mono tabular-nums text-[11px] text-text-tertiary" aria-label={`${n} ${n === 1 ? "feina en curs" : "feines en curs"}`} title="Feines en curs">
      {n}
    </span>
  );
}
