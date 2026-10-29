"use client";

/**
 * Tria de permisos a la pantalla de consentiment OAuth (/oauth/consent): el
 * resultat s'envia al formulari com a camp ocult `permisos` (JSON).
 */

import { useEffect, useState } from "react";
import { SelectorPermisosMcp, ajustarAlCataleg, validarSeleccio } from "./SelectorPermisosMcp";
import { useCatalegMcp } from "./useCatalegMcp";
import type { PermisosMcp } from "@/lib/mcp-permisos";

export function ConsentPermisos({ inicial }: { inicial: PermisosMcp | null }) {
  const { cataleg, error } = useCatalegMcp();
  const [permisos, setPermisos] = useState<PermisosMcp | null>(null);

  useEffect(() => {
    if (cataleg && !permisos) {
      // Sense permisos demanats pel client: només lectura (el més segur)
      setPermisos(ajustarAlCataleg(inicial ?? cataleg.plantilles.find((p) => p.id === "lectura")!.permisos, cataleg));
    }
  }, [cataleg, permisos, inicial]);

  const errorSeleccio = permisos ? validarSeleccio(permisos) : null;

  useEffect(() => {
    const boto = document.querySelector<HTMLButtonElement>('button[name="decision"][value="allow"]');
    if (boto) boto.disabled = !permisos || !!errorSeleccio;
  }, [permisos, errorSeleccio]);

  if (error) return <p className="text-[13px] text-red-600">{error}</p>;
  if (!cataleg || !permisos) {
    return (
      <div className="space-y-6" aria-busy="true">
        {[1, 2, 3].map((i) => <div key={i} className="h-[44px] bg-background border border-border rounded-card animate-pulse" />)}
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <input type="hidden" name="permisos" value={JSON.stringify(permisos)} />
      <SelectorPermisosMcp cataleg={cataleg} value={permisos} onChange={setPermisos} compacte />
      {errorSeleccio && <p className="text-[12px] text-amber-800" role="alert">{errorSeleccio}</p>}
    </div>
  );
}
