"use client";

import { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";

interface DriveShortcutsHelpProps {
  onClose: () => void;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = IS_MAC ? "⌘" : "Ctrl";

const GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: "Navegació",
    items: [
      { keys: ["←", "↑", "→", "↓"], label: "Moure la selecció" },
      { keys: ["Enter"], label: "Obrir" },
      { keys: ["/"], label: "Cercar" },
      { keys: ["Esc"], label: "Deseleccionar / tancar" },
    ],
  },
  {
    title: "Selecció",
    items: [
      { keys: ["Maj", "↑↓←→"], label: "Ampliar la selecció" },
      { keys: ["Maj", "clic"], label: "Seleccionar un rang" },
      { keys: [MOD, "clic"], label: "Afegir o treure de la selecció" },
      { keys: [MOD, "A"], label: "Seleccionar-ho tot" },
    ],
  },
  {
    title: "Accions",
    items: [
      { keys: ["N"], label: "Carpeta nova" },
      { keys: ["U"], label: "Pujar fitxers" },
      { keys: ["S"], label: "Destacar / treure estrella" },
      { keys: ["F2"], label: "Reanomenar" },
      { keys: ["Supr"], label: "Moure a la paperera" },
      { keys: ["?"], label: "Mostrar aquesta ajuda" },
    ],
  },
];

/** Superposició amb la llista de dreceres de teclat del Drive (tecla "?") */
export function DriveShortcutsHelp({ onClose }: DriveShortcutsHelpProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    // Fase de captura: té prioritat sobre les dreceres de la pàgina
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-16 bg-black/40 backdrop-blur-[2px] animate-slide-up" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-shortcuts-title"
        className="w-full sm:max-w-[560px] max-h-[85vh] overflow-y-auto bg-surface border border-border rounded-t-[20px] sm:rounded-card shadow-2xl pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-surface flex items-center gap-10 px-20 py-14 border-b border-border">
          <span className="flex items-center justify-center w-[32px] h-[32px] rounded-small bg-brand-light text-brand" aria-hidden>
            <Keyboard size={16} />
          </span>
          <h2 id="drive-shortcuts-title" className="flex-1 text-[15px] font-semibold text-text-primary">Dreceres de teclat</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Tancar"
            className="inline-flex items-center justify-center w-[36px] h-[36px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-32 gap-y-20 px-20 py-20">
          {GROUPS.map((g) => (
            <section key={g.title} className={g.title === "Accions" ? "sm:col-span-2" : undefined}>
              <h3 className="text-section-label uppercase text-text-tertiary mb-8">{g.title}</h3>
              <ul className="space-y-8">
                {g.items.map((it) => (
                  <li key={it.label} className="flex items-center justify-between gap-12 text-[13px] text-text-secondary">
                    <span>{it.label}</span>
                    <span className="flex items-center gap-4 shrink-0">
                      {it.keys.map((k) => (
                        <kbd key={k} className="inline-flex items-center justify-center min-w-[24px] h-[24px] px-6 bg-surface border border-border border-b-2 rounded-[6px] text-[11px] font-medium text-text-primary font-sans">{k}</kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
