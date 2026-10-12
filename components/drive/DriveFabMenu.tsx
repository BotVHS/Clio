"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Plus, Upload, FolderUp, Camera, FolderPlus, ScanLine, FileText, FileSpreadsheet, Presentation } from "lucide-react";

interface DriveFabMenuProps {
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onCamera: () => void;
  onNewFolder: () => void;
  /** Escàner de documents (components/drive/DriveScanner) */
  onScan?: () => void;
  /** Document ofimàtic en blanc */
  onNewDocument?: (format: "docx" | "xlsx" | "pptx") => void;
}

/** Botó flotant (mòbil) que obre un full inferior amb les accions de creació */
export function DriveFabMenu({ onUploadFiles, onUploadFolder, onCamera, onNewFolder, onScan, onNewDocument }: DriveFabMenuProps) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const sheetRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false); fabRef.current?.focus(); }
    }
    window.addEventListener("keydown", handleKey, true);
    requestAnimationFrame(() => sheetRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true }));
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [open]);

  const actions = [
    { label: "Carpeta", icon: FolderPlus, onClick: onNewFolder, tint: "bg-amber-50 text-amber-600" },
    { label: "Pujar fitxers", icon: Upload, onClick: onUploadFiles, tint: "bg-brand-light text-brand" },
    { label: "Pujar carpeta", icon: FolderUp, onClick: onUploadFolder, tint: "bg-green-50 text-green-600" },
    { label: "Fer una foto", icon: Camera, onClick: onCamera, tint: "bg-purple-50 text-purple-600" },
    ...(onScan ? [{ label: "Escanejar document", icon: ScanLine, onClick: onScan, tint: "bg-sky-50 text-sky-600" }] : []),
    ...(onNewDocument ? [
      { label: "Document", icon: FileText, onClick: () => onNewDocument("docx"), tint: "bg-blue-50 text-[#2b579a]" },
      { label: "Full de càlcul", icon: FileSpreadsheet, onClick: () => onNewDocument("xlsx"), tint: "bg-green-50 text-[#217346]" },
      { label: "Presentació", icon: Presentation, onClick: () => onNewDocument("pptx"), tint: "bg-orange-50 text-[#b7472a]" },
    ] : []),
  ];

  return (
    <div className="lg:hidden">
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[60] flex flex-col justify-end">
            <motion.div
              className="absolute inset-0 bg-black/40"
              aria-hidden
              onClick={() => setOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            />
            <motion.div
              ref={sheetRef}
              id="drive-fab-menu"
              role="menu"
              aria-label="Crear o pujar"
              initial={reduce ? { opacity: 0 } : { y: "100%" }}
              animate={reduce ? { opacity: 1 } : { y: 0 }}
              exit={reduce ? { opacity: 0 } : { y: "100%" }}
              transition={{ type: "spring", damping: 32, stiffness: 380 }}
              className="relative bg-surface rounded-t-[20px] shadow-2xl pb-[max(16px,env(safe-area-inset-bottom))]"
            >
              <div className="flex justify-center pt-10 pb-4" aria-hidden>
                <span className="w-[40px] h-[4px] rounded-full bg-[#D5DDE7]" />
              </div>
              <p className="px-20 pt-4 pb-12 text-[15px] font-semibold text-text-primary">Crear nou</p>
              <div className="grid grid-cols-4 gap-8 px-12 pb-8">
                {actions.map(({ label, icon: Icon, onClick, tint }) => (
                  <button
                    key={label}
                    type="button"
                    role="menuitem"
                    onClick={() => { setOpen(false); onClick(); }}
                    className="flex flex-col items-center gap-8 py-8 rounded-card active:bg-background transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                  >
                    <span className={`w-[56px] h-[56px] rounded-full flex items-center justify-center ${tint}`}>
                      <Icon size={22} aria-hidden />
                    </span>
                    <span className="text-[12px] font-medium text-text-secondary text-center leading-tight">{label}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <motion.button
        ref={fabRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="drive-fab-menu"
        aria-label={open ? "Tancar el menú de creació" : "Crear o pujar"}
        whileTap={{ scale: 0.94 }}
        className="fixed bottom-80 right-16 z-50 w-56 h-56 rounded-[18px] bg-brand text-white shadow-[0_8px_24px_-6px_rgba(15,76,129,0.55)] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        <Plus size={26} strokeWidth={2.4} aria-hidden className={`transition-transform duration-200 ${open ? "rotate-45" : ""}`} />
      </motion.button>
    </div>
  );
}
