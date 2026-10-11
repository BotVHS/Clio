"use client";

/**
 * Menú contextual d'una intervenció de la transcripció (docs/altaveu/disseny.md §14).
 * Dues presentacions amb el mateix contingut:
 *  - "popover": menú flotant a la posició del cursor (escriptori), sense sortir de la pantalla.
 *  - "sheet": full inferior (mòbil, mantenir premut) amb el parlant i un extracte a dalt.
 * Teclat: ↑/↓/Inici/Fi, Intro, Esc i Tab tanquen; lletra de drecera (p. ex. C).
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BodyPortal } from "@/components/municipi/tauler/ui";

export interface ItemMenuContextual {
  key: string;
  label: string;
  icon: React.ElementType;
  onClick: () => void;
  /** Acció principal: text de marca a l'escriptori, botó ample al full inferior */
  destacat?: boolean;
  /** Lletra de drecera (es mostra a la dreta i s'activa amb la tecla) */
  drecera?: string;
  disabled?: boolean;
}

export function MenuContextual({
  x,
  y,
  variant,
  label,
  capcalera,
  grups,
  onClose,
}: {
  x: number;
  y: number;
  variant: "popover" | "sheet";
  /** Nom accessible del menú */
  label: string;
  capcalera: React.ReactNode;
  grups: ItemMenuContextual[][];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isSheet = variant === "sheet";
  const [pos, setPos] = useState({ top: y, left: x });
  const reduce = useReducedMotion();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Retorna el focus a qui l'ha obert
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    return () => {
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true });
    };
  }, []);

  // Tanca amb clic fora, Esc, scroll (només el popover) o redimensionament
  useEffect(() => {
    const tanca = () => onCloseRef.current();
    const obert = performance.now();
    function onDown(e: MouseEvent | TouchEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) tanca();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        tanca();
      }
    }
    function onScroll(e: Event) {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      if (performance.now() - obert < 300) return;
      tanca();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    if (!isSheet) {
      window.addEventListener("resize", tanca);
      window.addEventListener("scroll", onScroll, true);
    }
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", tanca);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [isSheet]);

  // Posició dins la pantalla
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isSheet) return;
    const m = 8;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (left + width > vw - m) left = Math.max(m, x - width);
    if (top + height > vh - m) top = Math.max(m, Math.min(y - height, vh - height - m));
    left = Math.max(m, Math.min(left, vw - width - m));
    top = Math.max(m, top);
    setPos({ top, left });
  }, [x, y, isSheet]);

  // Focus al primer ítem
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("[role=menuitem]:not([disabled])")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, []);

  const tots = grups.flat();

  function run(it: ItemMenuContextual) {
    if (it.disabled) return;
    onClose();
    it.onClick();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([disabled])") ?? []);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % items.length;
    else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") {
      e.preventDefault();
      onClose();
      return;
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const it = tots.find((x) => x.drecera && x.drecera.toLowerCase() === e.key.toLowerCase());
      if (it) {
        e.preventDefault();
        run(it);
      }
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      e.stopPropagation();
      items[next].focus();
    }
  }

  const iconSize = isSheet ? 20 : 16;
  const focusCls = "focus:outline-none focus-visible:bg-background focus:bg-background";

  function renderItem(it: ItemMenuContextual) {
    const Icon = it.icon;
    if (it.destacat && isSheet) {
      return (
        <div key={it.key} className="px-16 pt-8 pb-6">
          <button
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => run(it)}
            className="w-full h-[48px] flex items-center justify-center gap-10 rounded-card bg-brand text-white text-[15px] font-semibold active:bg-brand-hover disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2"
          >
            <Icon size={20} aria-hidden />
            {it.label}
          </button>
        </div>
      );
    }
    return (
      <button
        key={it.key}
        type="button"
        role="menuitem"
        disabled={it.disabled}
        aria-keyshortcuts={it.drecera}
        onClick={() => run(it)}
        className={`w-full flex items-center text-left transition-colors motion-reduce:transition-none disabled:opacity-40 ${focusCls} ${
          isSheet ? "gap-16 px-20 min-h-[52px] text-[15px]" : "gap-12 px-12 min-h-[34px] text-[13px]"
        } ${it.destacat ? "text-brand font-semibold hover:bg-brand-light" : "text-text-primary hover:bg-background active:bg-background"}`}
      >
        <Icon size={iconSize} aria-hidden className={`shrink-0 ${it.destacat ? "text-brand" : "text-text-secondary"}`} />
        <span className="flex-1 min-w-0 truncate">{it.label}</span>
        {it.drecera && !isSheet && <kbd className="ml-16 shrink-0 text-[11px] font-sans text-text-tertiary uppercase">{it.drecera}</kbd>}
      </button>
    );
  }

  const cos: React.ReactNode[] = [];
  grups
    .filter((g) => g.length)
    .forEach((g, gi) => {
      if (gi > 0) cos.push(<div key={`sep-${gi}`} role="separator" className={`h-px bg-border ${isSheet ? "my-6" : "my-4"}`} />);
      g.forEach((it) => cos.push(renderItem(it)));
    });

  if (isSheet) {
    return (
      <BodyPortal>
        <div className="fixed inset-0 z-[1000] flex flex-col justify-end" onContextMenu={(e) => e.preventDefault()}>
          <motion.div
            className="absolute inset-0 bg-black/40"
            aria-hidden
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.15 }}
          />
          <motion.div
            ref={ref}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            initial={{ y: reduce ? 0 : "100%" }}
            animate={{ y: 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", damping: 32, stiffness: 380 }}
            className="relative bg-surface rounded-t-[20px] shadow-2xl max-h-[85vh] overflow-y-auto overscroll-contain pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            <div className="flex justify-center pt-10 pb-4" aria-hidden>
              <span className="w-[40px] h-[4px] rounded-full bg-[#D5DDE7]" />
            </div>
            <div className="px-20 pt-6 pb-12 border-b border-border">{capcalera}</div>
            <div className="py-6">{cos}</div>
            <div className="px-16 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-[48px] rounded-card text-[15px] font-medium text-text-secondary hover:bg-background active:bg-background focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                Cancel·la
              </button>
            </div>
          </motion.div>
        </div>
      </BodyPortal>
    );
  }

  return (
    <BodyPortal>
      <motion.div
        ref={ref}
        role="menu"
        aria-label={label}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: "fixed", zIndex: 1000, top: pos.top, left: pos.left, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}
        initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduce ? 0 : 0.1, ease: "easeOut" }}
        className="bg-surface border border-border rounded-card shadow-[0_10px_38px_-10px_rgba(13,27,42,0.25),0_4px_12px_-4px_rgba(13,27,42,0.10)] py-6 w-[300px] max-w-[calc(100vw-16px)] origin-top-left"
      >
        <div className="px-12 pt-4 pb-8 mb-4 border-b border-border">{capcalera}</div>
        {cos}
      </motion.div>
    </BodyPortal>
  );
}
