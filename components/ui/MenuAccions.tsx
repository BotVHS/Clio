"use client";

/**
 * Menú d'accions desplegable (botó «···» i similars) que no queda mai retallat:
 * es pinta en un portal a document.body amb posició fixa, s'obre cap amunt si
 * no hi ha espai a sota i es reposiciona en fer scroll o canviar la mida.
 * A mòbil (< 640 px) es mostra com un full inferior amb objectius tàctils grans.
 *
 * Teclat: ↑/↓ i Inici/Fi per moure's, Intro/Espai per triar, Esc o Tab per
 * tancar (el focus torna al botó). Clicar fora també el tanca.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

export interface ItemMenu {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** Text secundari sota l'etiqueta */
  hint?: string;
  onSelect?: () => void;
  /** Enllaç intern (Next) en lloc d'acció */
  href?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  /** Línia separadora abans de l'element */
  separat?: boolean;
}

interface Posicio {
  top: number;
  left: number;
  amunt: boolean;
}

const MARGE = 8;
/** Sense avís de useLayoutEffect en el render del servidor */
const useLayoutEffectIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const AMPLE_DEFECTE = 240;

function useMobil(): boolean {
  const [mobil, setMobil] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const f = () => setMobil(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return mobil;
}

export function MenuAccions({
  label,
  items,
  titol,
  icon,
  width = AMPLE_DEFECTE,
  size = 32,
  className = "",
  triggerClassName = "",
  children,
}: {
  /** Etiqueta accessible del botó i del menú */
  label: string;
  items: ItemMenu[];
  /** Títol del full inferior a mòbil (per defecte, l'etiqueta) */
  titol?: string;
  /** Icona del botó (per defecte, ···) */
  icon?: React.ReactNode;
  width?: number;
  size?: number;
  className?: string;
  triggerClassName?: string;
  /** Contingut visible del botó (si n'hi ha, el botó no és només d'icona) */
  children?: React.ReactNode;
}) {
  const [obert, setObert] = useState(false);
  const [pos, setPos] = useState<Posicio | null>(null);
  const [muntat, setMuntat] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobil = useMobil();
  const menuId = useId();
  const visibles = items.filter(Boolean);

  useEffect(() => setMuntat(true), []);

  const tanca = useCallback((tornaFocus = true) => {
    setObert(false);
    setPos(null);
    if (tornaFocus) requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const recalcula = useCallback(() => {
    const t = triggerRef.current;
    const m = menuRef.current;
    if (!t || !m) return;
    const r = t.getBoundingClientRect();
    const alt = m.offsetHeight;
    const ample = m.offsetWidth;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const sota = vh - r.bottom - MARGE;
    const sobre = r.top - MARGE;
    const amunt = sota < alt + 4 && sobre > sota;
    let top = amunt ? r.top - alt - 4 : r.bottom + 4;
    top = Math.max(MARGE, Math.min(top, vh - alt - MARGE));
    // Alineat a la dreta del botó, sense sortir de la pantalla
    let left = r.right - ample;
    left = Math.max(MARGE, Math.min(left, vw - ample - MARGE));
    setPos({ top, left, amunt });
  }, []);

  // Posició inicial (abans de pintar) i focus al primer element
  useLayoutEffectIso(() => {
    if (!obert || mobil) return;
    recalcula();
  }, [obert, mobil, recalcula]);

  const enfocat = useRef(false);
  useEffect(() => {
    if (!obert) {
      enfocat.current = false;
      return;
    }
    // Un sol cop per obertura, quan el menú ja és visible
    if (enfocat.current || (!mobil && !pos)) return;
    const primer = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    if (primer) {
      primer.focus({ preventScroll: true });
      enfocat.current = true;
    }
  }, [obert, pos, mobil]);

  // Reposiciona amb scroll/resize; tanca en clicar fora
  useEffect(() => {
    if (!obert) return;
    const onScroll = () => !mobil && recalcula();
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (menuRef.current?.contains(n) || triggerRef.current?.contains(n)) return;
      tanca(false);
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [obert, mobil, recalcula, tanca]);

  function onKeyDown(e: React.KeyboardEvent) {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      tanca();
    } else if (e.key === "Tab") {
      e.preventDefault();
      tanca();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      els[(i + 1) % els.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      els[(i - 1 + els.length) % els.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      els[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      els[els.length - 1]?.focus();
    }
  }

  function tria(item: ItemMenu) {
    if (item.disabled) return;
    tanca(!item.href);
    item.onSelect?.();
  }

  const itemCls = (it: ItemMenu) =>
    `w-full flex items-center gap-10 px-10 rounded-small text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
      mobil ? "min-h-[44px] text-[14px]" : "min-h-[36px] text-[13px]"
    } ${
      it.disabled
        ? "opacity-40 cursor-not-allowed"
        : it.tone === "danger"
          ? "text-red-700 hover:bg-red-50 focus:bg-red-50"
          : "text-text-primary hover:bg-background focus:bg-background"
    }`;

  const llista = visibles.map((it) => {
    const contingut = (
      <>
        {it.icon && <span className={`shrink-0 ${it.tone === "danger" ? "text-red-600" : "text-text-tertiary"}`} aria-hidden>{it.icon}</span>}
        <span className="flex-1 min-w-0 py-6">
          <span className="block truncate">{it.label}</span>
          {it.hint && <span className="block text-[11px] text-text-tertiary leading-snug">{it.hint}</span>}
        </span>
      </>
    );
    return (
      <div key={it.id} role="none">
        {it.separat && <div className="my-4 border-t border-border" role="separator" />}
        {it.href && !it.disabled ? (
          <Link href={it.href} role="menuitem" tabIndex={-1} className={itemCls(it)} onClick={() => tria(it)}>
            {contingut}
          </Link>
        ) : (
          <button type="button" role="menuitem" tabIndex={-1} aria-disabled={it.disabled || undefined} className={itemCls(it)} onClick={() => tria(it)}>
            {contingut}
          </button>
        )}
      </div>
    );
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={children ? undefined : label}
        title={children ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={obert}
        aria-controls={obert ? menuId : undefined}
        onClick={() => (obert ? tanca(false) : setObert(true))}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !obert) {
            e.preventDefault();
            setObert(true);
          }
        }}
        style={children ? undefined : { width: size, height: size }}
        className={
          children
            ? triggerClassName
            : `inline-flex items-center justify-center shrink-0 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                obert ? "bg-background text-text-primary" : ""
              } ${className} ${triggerClassName}`
        }
      >
        {children ?? icon ?? <MoreHorizontal size={16} aria-hidden />}
      </button>
      {obert &&
        muntat &&
        createPortal(
          mobil ? (
            <div className="fixed inset-0 z-[180] flex flex-col justify-end">
              <div className="absolute inset-0 bg-slate-900/40" aria-hidden onClick={() => tanca()} />
              <div
                ref={menuRef}
                id={menuId}
                role="menu"
                aria-label={label}
                onKeyDown={onKeyDown}
                className="relative bg-surface rounded-t-[16px] shadow-2xl border-t border-border px-8 pt-8 pb-[max(12px,env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto overscroll-contain"
              >
                <div className="mx-auto mb-6 h-[4px] w-[36px] rounded-full bg-slate-300" aria-hidden />
                <p className="px-10 pb-6 text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary truncate">{titol ?? label}</p>
                {llista}
                <div className="my-4 border-t border-border" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => tanca()}
                  className="w-full min-h-[44px] rounded-small text-[14px] font-semibold text-text-secondary hover:bg-background focus:bg-background outline-none"
                >
                  Cancel·la
                </button>
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={onKeyDown}
              style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width, maxWidth: "calc(100vw - 16px)", visibility: pos ? "visible" : "hidden" }}
              className={`fixed z-[180] max-h-[min(420px,80vh)] overflow-y-auto overscroll-contain bg-surface text-text-primary border border-border rounded-card shadow-[0_12px_32px_-8px_rgba(13,27,42,0.22),0_2px_6px_-2px_rgba(13,27,42,0.08)] p-6 ${
                pos?.amunt ? "origin-bottom-right" : "origin-top-right"
              }`}
            >
              {llista}
            </div>
          ),
          document.body,
        )}
    </>
  );
}
