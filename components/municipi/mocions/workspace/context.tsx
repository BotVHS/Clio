"use client";

/**
 * Context del workspace d'una moció: el detall, la configuració del ROM,
 * permisos, desat (PATCH) i llançament d'operacions d'IA.
 */

import { createContext, useContext } from "react";
import { Sparkles } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { OPERACIO_IA_INFO, type ConfigMocions, type MocioDetall, type MocioPatch, type OperacioIA } from "@/lib/municipi-mocions-api";

export interface MocioCtx {
  m: MocioDetall;
  config: ConfigMocions;
  potEditar: boolean;
  /** PATCH amb toast d'error; retorna si s'ha desat */
  desa: (patch: MocioPatch, missatgeOk?: string) => Promise<boolean>;
  desant: boolean;
  /** Obre el diàleg per llançar una operació d'IA */
  obreIA: (op: OperacioIA) => void;
  iaEnCurs: boolean;
  /**
   * Esborrany de la redacció sense desar (es conserva en canviar de pestanya).
   * null: l'editor mostra el text vigent.
   */
  esborrany: EsborranyRedaccio | null;
  setEsborrany: (e: EsborranyRedaccio | null) => void;
}

export interface EsborranyRedaccio {
  exposicioMotius: string;
  acords: string[];
  trasllats: string[];
  nota: string;
  /** Versió vigent quan es va començar a editar (per detectar canvis de la IA) */
  baseVersioId: string | null;
}

const Ctx = createContext<MocioCtx | null>(null);

export function MocioProvider({ value, children }: { value: MocioCtx; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMocioCtx(): MocioCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMocioCtx fora del workspace de la moció");
  return c;
}

/** Motiu pel qual no es pot fer servir la IA (o null si es pot) */
export function motiuSenseIA(c: Pick<MocioCtx, "m" | "potEditar" | "iaEnCurs">): string | null {
  if (!c.potEditar) return "El teu rol només permet consultar la moció.";
  if (!c.m.model) return "Cal configurar un model d'IA a Configuració → Model d'IA.";
  if (c.iaEnCurs) return "Ja hi ha una operació d'IA en curs.";
  return null;
}

/** Botó que obre el diàleg d'una operació d'IA */
export function BotoIA({
  operacio,
  label,
  variant = "secondary",
  size = "md",
  className = "",
}: {
  operacio: OperacioIA;
  label?: string;
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
  className?: string;
}) {
  const c = useMocioCtx();
  const motiu = motiuSenseIA(c);
  if (!c.potEditar) return null;
  const enCursAquesta = c.iaEnCurs && c.m.iaOperacio === operacio;
  return (
    <span title={motiu ?? OPERACIO_IA_INFO[operacio].descripcio} className="inline-flex">
      <ActionButton variant={variant} size={size} onClick={() => c.obreIA(operacio)} disabled={!!motiu} loading={enCursAquesta} className={className}>
        {!enCursAquesta && <Sparkles size={size === "sm" ? 12 : 14} aria-hidden />}
        {label ?? OPERACIO_IA_INFO[operacio].label}
      </ActionButton>
    </span>
  );
}
