"use client";

/**
 * Menú contextual d'una intervenció de la transcripció (docs/altaveu/disseny.md §14,
 * revisio-ui.md §3.5): plens municipals i del Parlament.
 * Dues presentacions amb el mateix contingut:
 *  - "popover": menú flotant a la posició del cursor (escriptori), sense sortir de la pantalla.
 *  - "sheet": full inferior (mòbil, mantenir premut) amb el parlant i un extracte a dalt.
 * Teclat: ↑/↓/Inici/Fi, Intro, Esc i Tab tanquen; lletra de drecera (p. ex. C).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { BodyPortal } from "@/components/municipi/tauler/ui";

export interface ItemMenuContextual {
  key: string;
  label: string;
  icon: React.ElementType;
  onClick: () => void;
  /** Primer ítem: al full inferior va en pes mitjà (mai en color de marca) */
  destacat?: boolean;
  /** Submenú (p. ex. «Copia l'enllaç ▸»): es desplega dins del menú */
  fills?: Array<Omit<ItemMenuContextual, "fills">>;
  /** Lletra de drecera (es mostra a la dreta i s'activa amb la tecla) */
  drecera?: string;
  disabled?: boolean;
}

/**
 * Posició (top/left) d'un menú de mida w×h obert al punt (x, y) perquè no surti
 * de la finestra vw×vh (marge m): s'obre cap a l'esquerra/amunt si no hi cap.
 */
export function posicioMenu(x: number, y: number, width: number, height: number, vw: number, vh: number, m = 8): { top: number; left: number } {
  let left = x;
  let top = y;
  if (left + width > vw - m) left = Math.max(m, x - width);
  if (top + height > vh - m) top = Math.max(m, Math.min(y - height, vh - height - m));
  left = Math.max(m, Math.min(left, vw - width - m));
  top = Math.max(m, top);
  return { top, left };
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
  const ref = useRef<HTMLDivElement | null>(null);
  // BodyPortal munta el contingut en un efecte posterior: cal saber QUAN existeix el node
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const refNode = useCallback((n: HTMLDivElement | null) => {
    ref.current = n;
    setNode(n);
  }, []);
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
  // (es recalcula quan el node existeix i cada cop que canvia de mida, p. ex. en obrir un
  // submenú; offsetWidth/Height no inclouen l'escala de l'animació d'entrada)
  useLayoutEffect(() => {
    const el = node;
    if (!el || isSheet) return;
    const calc = () => {
      const p = posicioMenu(x, y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight);
      setPos((a) => (a.top === p.top && a.left === p.left ? a : p));
    };
    calc();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [node, x, y, isSheet]);

  // Focus al primer ítem
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("[role=menuitem]:not([disabled])")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, []);

  const tots = grups.flat().flatMap((x) => [x, ...(x.fills ?? [])]);

  function run(it: Omit<ItemMenuContextual, "fills">) {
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

  const iconSize = isSheet ? 20 : 14;
  const focusCls = "focus:outline-none focus-visible:bg-background focus:bg-background";
  const [obert, setObert] = useState<string | null>(null);

  function renderItem(it: ItemMenuContextual, nivell = 0): React.ReactNode {
    const Icon = it.icon;
    const teFills = !!it.fills?.length;
    const expandit = teFills && obert === it.key;
    const fila = (
      <button
        key={it.key}
        type="button"
        role="menuitem"
        disabled={it.disabled}
        aria-keyshortcuts={it.drecera}
        aria-haspopup={teFills ? "menu" : undefined}
        aria-expanded={teFills ? expandit : undefined}
        onClick={() => (teFills ? setObert(expandit ? null : it.key) : run(it))}
        onKeyDown={(e) => {
          if (!teFills || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
          e.preventDefault();
          setObert(e.key === "ArrowRight" ? it.key : null);
        }}
        className={`w-full flex items-center text-left text-text-primary transition-colors motion-reduce:transition-none disabled:opacity-40 hover:bg-background active:bg-background ${focusCls} ${
          isSheet ? "gap-16 px-20 h-[48px] text-[15px]" : "gap-10 px-10 h-[28px] text-[13px]"
        } ${it.destacat && isSheet ? "font-medium" : ""} ${nivell ? (isSheet ? "pl-[56px]" : "pl-[34px]") : ""}`}
      >
        {!nivell && <Icon size={iconSize} strokeWidth={1.75} aria-hidden className="shrink-0 text-text-tertiary" />}
        <span className="flex-1 min-w-0 truncate">{it.label}</span>
        {teFills && <ChevronRight size={isSheet ? 16 : 12} aria-hidden className={`shrink-0 text-text-tertiary transition-transform ${expandit ? "rotate-90" : ""}`} />}
        {it.drecera && !isSheet && <kbd className="ml-12 shrink-0 font-mono text-[11px] text-text-tertiary uppercase">{it.drecera}</kbd>}
      </button>
    );
    if (!teFills) return fila;
    return (
      <div key={it.key} role="none">
        {fila}
        {expandit && <div role="menu" aria-label={it.label}>{it.fills!.map((f) => renderItem(f as ItemMenuContextual, 1))}</div>}
      </div>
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
            ref={refNode}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            initial={{ y: reduce ? 0 : "100%" }}
            animate={{ y: 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", damping: 32, stiffness: 380 }}
            className="relative bg-surface rounded-t-[16px] shadow-card-md max-h-[85vh] overflow-y-auto overscroll-contain pb-[max(12px,env(safe-area-inset-bottom))]"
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
                className="w-full h-[48px] rounded-small text-[15px] text-text-secondary hover:bg-background active:bg-background focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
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
        ref={refNode}
        role="menu"
        aria-label={label}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: "fixed", zIndex: 1000, top: pos.top, left: pos.left, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}
        initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduce ? 0 : 0.1, ease: "easeOut" }}
        className="bg-surface border border-border rounded-small shadow-card-md py-4 w-[260px] max-w-[calc(100vw-16px)] origin-top-left"
      >
        <div className="px-10 pt-2 pb-6 mb-4 border-b border-border">{capcalera}</div>
        {cos}
      </motion.div>
    </BodyPortal>
  );
}
