"use client";

import { ToastProvider } from "@/components/ui/Toast";
import { OrganigramaEditor } from "@/components/organigrama/editor/OrganigramaEditor";

/** Visor de només lectura per a l'enllaç públic (fora del marc de l'aplicació). */
export function PublicOrganigrama({ token }: { token: string }) {
  return (
    <ToastProvider>
      <OrganigramaEditor publicToken={token} />
    </ToastProvider>
  );
}
