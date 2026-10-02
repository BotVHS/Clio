"use client";

/**
 * Panell lateral (calaix) per als detalls de l'Anàlisi IA: a pantalla
 * completa a mòbil, a la dreta a escriptori. Mateix patró que TascaDrawer.
 */

import { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { BodyPortal } from "@/components/municipi/tauler/ui";

export function Calaix({
  open,
  onClose,
  titol,
  capcalera,
  peu,
  children,
  bloquejaEscape = false,
  amplada = 820,
}: {
  open: boolean;
  onClose: () => void;
  /** Títol accessible (i visible) del calaix */
  titol: React.ReactNode;
  /** Contingut addicional de la capçalera (badges, meta) */
  capcalera?: React.ReactNode;
  /** Barra d'accions fixada a baix */
  peu?: React.ReactNode;
  children: React.ReactNode;
  /** Mentre hi ha un diàleg de confirmació obert, Escape el tanca a ell i no al calaix */
  bloquejaEscape?: boolean;
  amplada?: number;
}) {
  const titolId = useId();
  const tancaRef = useRef<HTMLButtonElement>(null);
  const reduir = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const anterior = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => tancaRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !bloquejaEscape) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      anterior?.focus?.();
    };
  }, [open, onClose, bloquejaEscape]);

  return (
    <BodyPortal>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-[120] bg-slate-900/30"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              aria-hidden
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-labelledby={titolId}
              className="fixed top-0 right-0 bottom-0 z-[130] w-full bg-background shadow-2xl flex flex-col"
              style={{ maxWidth: amplada }}
              initial={reduir ? { opacity: 0 } : { x: "100%" }}
              animate={reduir ? { opacity: 1 } : { x: 0 }}
              exit={reduir ? { opacity: 0 } : { x: "100%" }}
              transition={reduir ? { duration: 0.12 } : { type: "spring", damping: 32, stiffness: 320 }}
            >
              <header className="shrink-0 bg-surface border-b border-border px-16 sm:px-20 pt-14 pb-12">
                <div className="flex items-start gap-10">
                  <h2 id={titolId} className="flex-1 min-w-0 text-[16px] sm:text-[17px] font-bold text-text-primary leading-snug break-words">
                    {titol}
                  </h2>
                  <button
                    ref={tancaRef}
                    type="button"
                    aria-label="Tanca"
                    title="Tanca"
                    onClick={onClose}
                    className="-mr-6 -mt-2 w-[32px] h-[32px] shrink-0 inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
                {capcalera && <div className="mt-8">{capcalera}</div>}
              </header>
              <div className="flex-1 overflow-y-auto overscroll-contain px-16 sm:px-20 py-16">{children}</div>
              {peu && <footer className="shrink-0 bg-surface border-t border-border px-16 sm:px-20 py-10 pb-[max(10px,env(safe-area-inset-bottom))]">{peu}</footer>}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </BodyPortal>
  );
}
