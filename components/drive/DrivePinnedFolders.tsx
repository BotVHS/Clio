"use client";

/**
 * "Carpetes fixades" de la barra lateral del Drive: les carpetes que l'usuari
 * ha marcat amb estrella (DriveStar). Clic → obre la carpeta (via
 * triggerDriveAction: esdeveniment a /arxius, ?obrir=<id> des d'una altra pàgina).
 * Es refresca en canviar d'estrella (esdeveniment DRIVE_PINS_CHANGED_EVENT) i
 * en tornar a la pestanya.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pin } from "lucide-react";
import { DriveIcon } from "./DriveIcon";
import { triggerDriveAction } from "./useDriveUrlActions";

export const DRIVE_PINS_CHANGED_EVENT = "clio:drive-pins-changed";
const MAX_VISIBLE = 8;

interface PinnedFolder { id: string; nom: string; color?: string | null; tipus: string }

export function DrivePinnedFolders({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();
  const [folders, setFolders] = useState<PinnedFolder[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/drive/nodes?estelat=true");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setFolders(
          (data as PinnedFolder[])
            .filter((n) => n.tipus === "CARPETA")
            .sort((a, b) => a.nom.localeCompare(b.nom, "ca"))
        );
      }
    } catch { /* xarxa: es manté l'estat anterior */ }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener(DRIVE_PINS_CHANGED_EVENT, load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(DRIVE_PINS_CHANGED_EVENT, load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  if (!folders || folders.length === 0) return null;
  const visible = showAll ? folders : folders.slice(0, MAX_VISIBLE);

  return (
    <div role="group" aria-labelledby="drive-nav-fixades">
      <p id="drive-nav-fixades" className="flex items-center gap-6 px-12 pt-16 pb-6 text-section-label uppercase text-text-tertiary">
        <Pin size={11} aria-hidden /> Carpetes fixades
      </p>
      <ul className="space-y-2">
        {visible.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => { onNavigate?.(); triggerDriveAction({ accio: "obrir", id: f.id }, router.push); }}
              title={f.nom}
              className="relative w-full flex items-center gap-10 pl-12 pr-10 min-h-[44px] lg:min-h-[32px] rounded-small text-[14px] lg:text-[13px] font-medium text-text-secondary hover:bg-background hover:text-text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <DriveIcon tipus="CARPETA" size={16} className="shrink-0" style={f.color ? { color: f.color } : undefined} />
              <span className="flex-1 text-left truncate">{f.nom}</span>
            </button>
          </li>
        ))}
      </ul>
      {folders.length > MAX_VISIBLE && (
        <button type="button" onClick={() => setShowAll((v) => !v)}
          className="px-12 pt-4 text-[12px] text-brand hover:underline">
          {showAll ? "Mostra'n menys" : `Mostra'n ${folders.length - MAX_VISIBLE} més`}
        </button>
      )}
    </div>
  );
}
