"use client";

/**
 * Elements del Drive per a la paleta Ctrl+K (components/ui/CommandPalette.tsx):
 *  - consulta buida: fitxers recents (/api/drive/recent?limit=8) + accions ràpides
 *  - prefix ">": accions ràpides filtrades pel text
 * Si l'usuari no té accés al Drive (403), no es mostra res.
 */
import { useEffect, useMemo, useState } from "react";
import { FileText, FolderPlus, Upload, Link2, Copy, Users, type LucideIcon } from "lucide-react";
import { triggerDriveAction, type DriveUrlAction } from "@/components/drive/useDriveUrlActions";

export interface PaletteItem {
  key: string;
  group: string;
  label: string;
  sub?: string;
  hint?: string;
  icon: LucideIcon;
  run: () => void;
}

interface RecentFile { id: string; nom: string; updatedAt?: string; parent?: { nom: string } | null }

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function relative(iso?: string): string | undefined {
  if (!iso) return undefined;
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

export function useDrivePaletteItems(open: boolean, query: string, push: (url: string) => void): PaletteItem[] {
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [driveOk, setDriveOk] = useState(true);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    fetch("/api/drive/recent?limit=8", { signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) { setDriveOk(false); return; }
        if (!res.ok) return;
        setDriveOk(true);
        const d = await res.json();
        setRecent(Array.isArray(d) ? d : []);
      })
      .catch(() => { /* abortada o xarxa */ });
    return () => ctrl.abort();
  }, [open]);

  return useMemo(() => {
    if (!driveOk) return [];
    const drive = (a: DriveUrlAction) => () => triggerDriveAction(a, push);
    const actions: PaletteItem[] = [
      { key: "a-carpeta", group: "Accions ràpides", label: "Nova carpeta", sub: "Arxius", icon: FolderPlus, run: drive({ accio: "nova-carpeta" }) },
      { key: "a-pujar", group: "Accions ràpides", label: "Pujar fitxers", sub: "Arxius", icon: Upload, run: drive({ accio: "pujar" }) },
      { key: "a-enllacos", group: "Accions ràpides", label: "Anar a Enllaços compartits", icon: Link2, run: () => push("/arxius/enllacos") },
      { key: "a-duplicats", group: "Accions ràpides", label: "Duplicats", sub: "Fitxers amb el mateix contingut", icon: Copy, run: () => push("/arxius/duplicats") },
      { key: "a-per-a-mi", group: "Accions ràpides", label: "Per a mi", sub: "Compartit amb mi", icon: Users, run: drive({ accio: "vista", vista: "compartits" }) },
    ];
    const q = query.trimStart();
    if (q.startsWith(">")) {
      const term = normalize(q.slice(1).trim());
      if (!term) return actions;
      return actions.filter((a) => normalize(`${a.label} ${a.sub ?? ""}`).includes(term));
    }
    if (q.trim()) return [];
    const files: PaletteItem[] = recent.map((f) => ({
      key: `r-${f.id}`,
      group: "Arxius recents",
      label: f.nom,
      sub: f.parent?.nom,
      hint: relative(f.updatedAt),
      icon: FileText,
      run: drive({ accio: "obrir", id: f.id }),
    }));
    return [...files, ...actions];
  }, [driveOk, recent, query, push]);
}
