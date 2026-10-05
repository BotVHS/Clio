"use client";

import { createContext, useContext } from "react";
import type { PermLevel } from "@/lib/parlament-espai-permissions";
import { parlamentLevelAtLeast } from "@/lib/parlament-espai-permissions";

export interface ParlamentContextValue {
  slug: string;
  nom: string;
  legislatura: string | null;
  grupPropi: string | null;
  /** Prefix de les rutes de pàgina de l'espai: "/parlament/{slug}" */
  basePath: string;
  /** Prefix de l'API de l'espai */
  apiBase: string;
  permisos: Record<string, PermLevel>;
  /** Nom del rol de l'usuari (null si és un admin de Clio que no n'és membre) */
  rolNom: string | null;
  /** Càrrec dins del grup (null si no n'és membre) */
  carrec: string | null;
  clioAdmin: boolean;
}

const ParlamentContext = createContext<ParlamentContextValue | null>(null);

export function ParlamentProvider({ value, children }: { value: ParlamentContextValue; children: React.ReactNode }) {
  return <ParlamentContext.Provider value={value}>{children}</ParlamentContext.Provider>;
}

export function useParlament(): ParlamentContextValue & { can: (key: string, min?: PermLevel) => boolean } {
  const ctx = useContext(ParlamentContext);
  if (!ctx) throw new Error("useParlament fora d'un espai parlamentari");
  return { ...ctx, can: (key, min = "VIEW") => parlamentLevelAtLeast(ctx.permisos[key], min) };
}
