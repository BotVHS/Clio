"use client";

import { useEffect, useState } from "react";
import { Plus, Upload, FolderUp, Camera, FolderPlus } from "lucide-react";

interface DriveFabMenuProps {
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onCamera: () => void;
  onNewFolder: () => void;
}

/** Botó flotant (mòbil) amb menú desplegable d'accions de creació */
export function DriveFabMenu({ onUploadFiles, onUploadFolder, onCamera, onNewFolder }: DriveFabMenuProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) { if (e.key === "Escape") setOpen(false); }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  const actions = [
    { label: "Carpeta nova", icon: FolderPlus, onClick: onNewFolder },
    { label: "Fer una foto", icon: Camera, onClick: onCamera },
    { label: "Pujar carpeta", icon: FolderUp, onClick: onUploadFolder },
    { label: "Pujar fitxers", icon: Upload, onClick: onUploadFiles },
  ];

  return (
    <div className="lg:hidden">
      {open && <div className="fixed inset-0 z-[49] bg-black/30" onClick={() => setOpen(false)} aria-hidden />}
      <div className="fixed bottom-80 right-16 z-50 flex flex-col items-end gap-10">
        {open && (
          <ul id="drive-fab-menu" role="menu" className="flex flex-col items-end gap-10 mb-4">
            {actions.map(({ label, icon: Icon, onClick }) => (
              <li key={label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setOpen(false); onClick(); }}
                  className="flex items-center gap-10 active:scale-95 transition-transform"
                >
                  <span className="px-10 py-4 rounded-small bg-gray-900 text-white text-[12px] font-medium shadow-lg">{label}</span>
                  <span className="w-44 h-44 rounded-full bg-surface border border-border text-brand shadow-lg flex items-center justify-center">
                    <Icon size={18} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="drive-fab-menu"
          aria-label={open ? "Tancar el menú de creació" : "Crear o pujar"}
          className="w-56 h-56 rounded-full bg-brand text-white shadow-xl flex items-center justify-center active:scale-95 transition-transform"
        >
          <Plus size={24} className={`transition-transform duration-200 ${open ? "rotate-45" : ""}`} />
        </button>
      </div>
    </div>
  );
}
