"use client";

/**
 * Altaveu v2 — carcassa de la secció i context d'àmbit (docs/altaveu/v2-pla.md §3.1, §3.6).
 *
 * El mateix component serveix la secció global (`/altaveu/**`, àmbit lliure) i
 * el muntatge acotat d'un espai municipal (`/municipi/[slug]/altaveu/**` o
 * `/altaveu/**` al subdomini del municipi), amb l'àmbit fixat a l'espai.
 *
 * Totes les pantalles (A, C i D) generen els enllaços interns amb
 * `useRutaAltaveu()("/p/" + id)` o `rutaAltaveu(ambit, "/p/" + id)`, i llegeixen
 * l'àmbit amb `useAmbitAltaveu()`: si `ambit.espai` no és null, les llistes es
 * filtren a l'espai (`ambit=mun:<slug>`) i la creació va amb `espaiSlug`.
 */

import { createContext, useContext, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAltaveuEstat } from "./useAltaveu";
import { enllacaFontsAltaveu } from "./motor/fonts-document";

// ─── Àmbit i rutes ────────────────────────────────────────────────────────────

export interface AmbitAltaveu {
  /** Espai municipal fixat (muntatge acotat) o null (secció global) */
  espai: { slug: string; nom: string } | null;
  /** Prefix visible de les rutes de pàgina: "/altaveu" o "/municipi/<slug>/altaveu" */
  arrel: string;
}

/** Capacitats de l'usuari per a la UI (el servidor les torna a comprovar sempre). */
export interface PotAltaveu {
  /** Crear projectes i importar dins l'àmbit */
  crear: boolean;
  /** Gestionar marques i plantilles de l'àmbit (espai: municipal altaveu.marca; global: altaveu.marca) */
  marca: boolean;
  /** Importar YouTube arbitrari (global altaveu.youtube) */
  youtube: boolean;
}

export const AMBIT_GLOBAL: AmbitAltaveu = { espai: null, arrel: "/altaveu" };

/** Ruta interna d'Altaveu: `rutaAltaveu(ambit, "/p/" + id)` → "/altaveu/p/…" o "/municipi/x/altaveu/p/…". */
export function rutaAltaveu(ambit: AmbitAltaveu | null | undefined, sub = ""): string {
  const arrel = ambit?.arrel ?? AMBIT_GLOBAL.arrel;
  if (!sub || sub === "/") return arrel;
  return `${arrel}${sub.startsWith("/") || sub.startsWith("?") ? "" : "/"}${sub}`;
}

/**
 * Enllaç de la pestanya «Altaveu» d'un espai (§3.6): al subdomini o per a comptes
 * `municipiOnly`, el muntatge acotat; si no, la secció global filtrada a l'espai.
 */
export function hrefAltaveuMunicipi(slug: string, municipiOnly: boolean, esSubdomini: boolean): string {
  if (esSubdomini) return "/altaveu";
  if (municipiOnly) return `/municipi/${slug}/altaveu`;
  return `/altaveu?ambit=mun:${encodeURIComponent(slug)}`;
}

/** Ruta relativa a l'arrel ("/", "/mitjans", "/p/abc"…). */
export function rutaRelativaAltaveu(pathname: string, arrel: string): string {
  return pathname.startsWith(arrel) ? pathname.slice(arrel.length) || "/" : pathname;
}

/** És la pantalla de l'editor (pantalla completa)? */
export function esRutaEditorAltaveu(pathname: string, arrel: string): boolean {
  return /^\/p\/[^/]+/.test(rutaRelativaAltaveu(pathname, arrel));
}

// ─── Context ──────────────────────────────────────────────────────────────────

interface ValorContext {
  ambit: AmbitAltaveu;
  pot: PotAltaveu;
}

const Ctx = createContext<ValorContext | null>(null);
const POT_RES: PotAltaveu = { crear: false, marca: false, youtube: false };

/** Àmbit actual (fora d'AltaveuApp: el global). */
export function useAmbitAltaveu(): AmbitAltaveu {
  return useContext(Ctx)?.ambit ?? AMBIT_GLOBAL;
}

export function usePotAltaveu(): PotAltaveu {
  return useContext(Ctx)?.pot ?? POT_RES;
}

/** `const ruta = useRutaAltaveu(); <Link href={ruta("/p/" + id)} />` */
export function useRutaAltaveu(): (sub?: string) => string {
  const ambit = useAmbitAltaveu();
  return useMemo(() => (sub?: string) => rutaAltaveu(ambit, sub), [ambit]);
}

// ─── Carcassa ─────────────────────────────────────────────────────────────────

const PESTANYES = [
  { sub: "", label: "Projectes" },
  { sub: "/mitjans", label: "Mitjans" },
  { sub: "/exportacions", label: "Exportacions" },
  { sub: "/calendari", label: "Calendari" },
  { sub: "/marca", label: "Marca" },
] as const;

/**
 * Proveïdor de l'àmbit + subpestanyes de la secció. A l'editor (`/p/*`) no es
 * mostra res més que el contingut (té carcassa pròpia a pantalla completa).
 */
export function AltaveuApp({ ambit, pot, children }: { ambit: AmbitAltaveu; pot: PotAltaveu; children: React.ReactNode }) {
  const valor = useMemo(() => ({ ambit, pot }), [ambit, pot]);
  const pathname = usePathname() ?? "";
  const editor = esRutaEditorAltaveu(pathname, ambit.arrel);
  // Fonts d'Altaveu (miniatures de plantilles, marca i editor): les mateixes que el render
  useEffect(() => void enllacaFontsAltaveu(), []);
  return (
    <Ctx.Provider value={valor}>
      {editor ? (
        children
      ) : (
        <div className="space-y-16">
          {!ambit.espai && <h1 className="text-[20px] font-semibold tracking-tight text-text-primary">Altaveu</h1>}
          <SubPestanyes ambit={ambit} pathname={pathname} />
          {children}
        </div>
      )}
    </Ctx.Provider>
  );
}

function SubPestanyes({ ambit, pathname }: { ambit: AmbitAltaveu; pathname: string }) {
  const rel = rutaRelativaAltaveu(pathname, ambit.arrel);
  const actiu = PESTANYES.slice()
    .reverse()
    .find((p) => p.sub && (rel === p.sub || rel.startsWith(`${p.sub}/`)))?.sub ?? "";
  return (
    <nav aria-label="Seccions d'Altaveu" className="flex items-end border-b border-border overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0 [mask-image:linear-gradient(to_right,#000_calc(100%_-_24px),transparent)] sm:[mask-image:none]">
      {PESTANYES.map((p) => {
        const on = actiu === p.sub;
        return (
          <Link
            key={p.sub}
            href={rutaAltaveu(ambit, p.sub)}
            aria-current={on ? "page" : undefined}
            className={`inline-flex items-center gap-6 px-12 h-[36px] -mb-px border-b-2 text-[13px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
              on ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary"
            }`}
          >
            {p.label}
            {p.sub === "/exportacions" && <AltaveuInsignia espaiSlug={ambit.espai?.slug} />}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Feines en curs (preparació de mitjans i exportacions): un número mono, sense
 * pastilla de color. També la fa servir la pestanya «Altaveu» del municipi.
 */
export function AltaveuInsignia({ espaiSlug, enabled = true }: { espaiSlug?: string; enabled?: boolean }) {
  const { data } = useAltaveuEstat({ enabled, espaiSlug });
  const n = data?.actius ?? 0;
  if (n <= 0) return null;
  return (
    <span className="font-mono tabular-nums text-[11px] text-text-tertiary" aria-label={`${n} ${n === 1 ? "feina en curs" : "feines en curs"}`} title="Feines en curs">
      {n}
    </span>
  );
}
