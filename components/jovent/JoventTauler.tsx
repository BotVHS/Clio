"use client";

import { Suspense } from "react";
import { TaulerAppBase } from "@/components/parlament/tauler/TaulerApp";

/**
 * Tauler kanban del Jovent: reutilitza el tauler dels espais parlamentaris
 * contra les rutes /api/jovent/tauler/... (claus de targeta JOV-n).
 */
export function JoventTauler({ canEdit, canSprints }: { canEdit: boolean; canSprints: boolean }) {
  return (
    <Suspense fallback={null}>
      <TaulerAppBase slug="jovent" apiBase="/api/jovent" canEdit={canEdit} canSprints={canSprints} />
    </Suspense>
  );
}
