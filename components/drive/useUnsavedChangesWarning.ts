"use client";

import { useEffect } from "react";

/**
 * Avisa abans de tancar/recarregar la pestanya si hi ha canvis sense desar als editors del Drive.
 */
export function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

/**
 * Desa contingut via PUT /api/drive/nodes/[id]/content i llança un Error amb el
 * missatge del servidor si falla (abans els editors mostraven "Desat" encara que fallés).
 */
export async function saveDriveContent(nodeId: string, body: unknown): Promise<void> {
  const res = await fetch(`/api/drive/nodes/${nodeId}/content`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string; message?: string } | null;
    throw new Error(data?.error ?? data?.message ?? `Error ${res.status} desant el fitxer`);
  }
}
