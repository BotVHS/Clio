"use client";

import { createContext, useContext } from "react";
import type { PermLevel } from "@/lib/municipi-permissions";
import { municipiLevelAtLeast } from "@/lib/municipi-permissions";

export interface MunicipiContextValue {
  slug: string;
  nom: string;
  /**
   * Prefix de les rutes de pàgina de l'espai: "" al subdomini del municipi
   * ({slug}.domini/decrets) i "/municipi/{slug}" a l'host principal.
   */
  basePath: string;
  /** Prefix de l'API de l'espai */
  apiBase: string;
  permisos: Record<string, PermLevel>;
  /** Nom del rol de l'usuari (null si és un admin de Clio que no n'és membre) */
  rolNom: string | null;
  /** L'usuari té accés a Clio (no és un compte exclusiu de municipi) */
  clioUser: boolean;
  clioAdmin: boolean;
}

const MunicipiContext = createContext<MunicipiContextValue | null>(null);

export function MunicipiProvider({ value, children }: { value: MunicipiContextValue; children: React.ReactNode }) {
  return <MunicipiContext.Provider value={value}>{children}</MunicipiContext.Provider>;
}

export function useMunicipi(): MunicipiContextValue & { can: (key: string, min?: PermLevel) => boolean } {
  const ctx = useContext(MunicipiContext);
  if (!ctx) throw new Error("useMunicipi fora d'un espai municipal");
  return { ...ctx, can: (key, min = "VIEW") => municipiLevelAtLeast(ctx.permisos[key], min) };
}
