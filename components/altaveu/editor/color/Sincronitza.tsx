"use client";

/**
 * Sincronitza amb el Compositor (components/altaveu/motor/registre/mascares/p2.ts)
 * les dades dels clips que CapaVisual no porta: fotogrames clau dels punts de
 * les màscares Bézier i l'extensió `p2.mascares` (expansió). Capa de visor
 * invisible, sempre muntada.
 */

import { useEffect } from "react";
import { clipsDeTotesLesSequencies } from "@/lib/altaveu/edicio";
import { clipsPreviewP2 } from "@/components/altaveu/motor/registre/mascares/p2";
import { useEditor } from "../EditorContext";

export function SincronitzaColor() {
  const { edicioCompleta } = useEditor();
  useEffect(() => {
    const vius = new Set<string>();
    for (const c of clipsDeTotesLesSequencies(edicioCompleta)) {
      if (!("mascares" in c) || !c.mascares?.some((m) => m.forma === "bezier")) continue;
      vius.add(c.id);
      clipsPreviewP2.set(c.id, { inici: c.inici, keyframes: c.keyframes, ext: c.ext });
    }
    for (const id of Array.from(clipsPreviewP2.keys())) if (!vius.has(id)) clipsPreviewP2.delete(id);
  }, [edicioCompleta]);
  return null;
}
