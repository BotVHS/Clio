"use client";

/**
 * Context de l'espai de treball d'un punt del programa.
 * Centralitza: dades del punt, tots els elements del punt (una sola query amb
 * relacionats:true, filtrada per tipus al client), permisos efectius,
 * desat del punt amb bloqueig optimista (versio) i obertura de l'assistent IA.
 */

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ApiError, qk, useActualitzarPunt, useElementMutacions,
  type FiltresElementsQuery,
} from "@/lib/hooks-programa";
import type { ElementDTO, Paginat, PuntDetall } from "@/lib/programa/types";
import { TIPUS_CATALEG, type TipusElementT } from "@/lib/programa/tipus";
import type { OperacioPunt } from "@/lib/programa/ia-contracte";

export const PUNT_TABS = ["fitxa", "idees", "mesures", "escolta", "entorn", "argumentari", "text-definitiu", "seguiment"] as const;
export type PuntTab = (typeof PUNT_TABS)[number];

export function esPuntTab(v: string | null | undefined): v is PuntTab {
  return !!v && (PUNT_TABS as readonly string[]).includes(v);
}

export interface PeticioIA {
  operacio: OperacioPunt;
  params?: Record<string, unknown>;
  titol?: string;
  descripcio?: string;
  /** Si no s'indica, s'aplica el comportament per defecte de l'espai de treball */
  onResultat?: (r: Record<string, unknown>) => void;
}

export interface EsborranyIA {
  text: string;
  avisos: string[];
}

export interface PuntCtxValue {
  punt: PuntDetall;
  programaId: string;
  puntId: string;
  userId: string | null;
  /** Tots els elements del punt + els de programa relacionats (actes, entitats) */
  elements: ElementDTO[];
  elementsLoading: boolean;
  elementsError: boolean;
  refetchElements: () => void;
  filtre: FiltresElementsQuery;
  elementsDe: (tipus: TipusElementT) => ElementDTO[];
  assignables: { id: string; name: string; rol: string }[];
  potEditar: boolean;
  potContribuir: boolean;
  potIA: boolean;
  /** Tipus de compromís bloquejat perquè el punt està aprovat */
  esBloquejat: (tipus: TipusElementT) => boolean;
  /** Pot editar/eliminar aquest element (rol, autoria i bloqueig) */
  potModificar: (el: ElementDTO) => boolean;
  /** Pot crear elements d'aquest tipus */
  potCrear: (tipus: TipusElementT) => boolean;
  mut: ReturnType<typeof useElementMutacions>;
  /** Actualitza la cache d'elements i retorna la funció de rollback */
  patchElements: (fn: (els: ElementDTO[]) => ElementDTO[]) => () => void;
  /** Desa camps del punt amb versio (cua serialitzada). Retorna true si s'ha desat. */
  desarPunt: (body: Record<string, unknown>, opts?: { optimista?: Partial<PuntDetall>; silenciós?: boolean }) => Promise<boolean>;
  obrirIA: (p: PeticioIA) => void;
  anarA: (tab: PuntTab, extra?: Record<string, string | null>) => void;
  esborranyDefinitiu: EsborranyIA | null;
  setEsborranyDefinitiu: (e: EsborranyIA | null) => void;
}

const Ctx = createContext<PuntCtxValue | null>(null);

export function usePuntCtx(): PuntCtxValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePuntCtx fora de PuntProvider");
  return c;
}

export function missatgeError(e: unknown, def = "S'ha produït un error"): string {
  return e instanceof Error && e.message ? e.message : def;
}

export function PuntProvider({
  punt, programaId, puntId, userId, elements, elementsLoading, elementsError, refetchElements, filtre, assignables,
  obrirIA, anarA, esborranyDefinitiu, setEsborranyDefinitiu, onConflicte, onError, children,
}: {
  punt: PuntDetall;
  programaId: string;
  puntId: string;
  userId: string | null;
  elements: ElementDTO[];
  elementsLoading: boolean;
  elementsError: boolean;
  refetchElements: () => void;
  filtre: FiltresElementsQuery;
  assignables: { id: string; name: string; rol: string }[];
  obrirIA: (p: PeticioIA) => void;
  anarA: (tab: PuntTab, extra?: Record<string, string | null>) => void;
  esborranyDefinitiu: EsborranyIA | null;
  setEsborranyDefinitiu: (e: EsborranyIA | null) => void;
  onConflicte: () => void;
  onError: (msg: string) => void;
  children: ReactNode;
}) {
  const qc = useQueryClient();
  const mut = useElementMutacions(programaId, puntId);
  const actualitzar = useActualitzarPunt(puntId, programaId);
  const cua = useRef<Promise<unknown>>(Promise.resolve());

  const caps = punt.capacitats;
  const potEditar = caps.editar;
  const potContribuir = caps.contribuir || caps.editar;
  const potIA = caps.ia;

  const perTipus = useMemo(() => {
    const m: Partial<Record<TipusElementT, ElementDTO[]>> = {};
    for (const e of elements) (m[e.tipus] = m[e.tipus] ?? []).push(e);
    return m;
  }, [elements]);

  const elementsDe = useCallback((t: TipusElementT) => perTipus[t] ?? [], [perTipus]);

  const esBloquejat = useCallback((t: TipusElementT) => punt.bloquejat && TIPUS_CATALEG[t].esCompromis, [punt.bloquejat]);

  const potCrear = useCallback(
    (t: TipusElementT) => !esBloquejat(t) && (potEditar || (caps.contribuir && (t === "IDEA" || t === "NOTA"))),
    [esBloquejat, potEditar, caps.contribuir]
  );

  const potModificar = useCallback(
    (el: ElementDTO) => {
      if (esBloquejat(el.tipus)) return false;
      if (potEditar) return true;
      return caps.contribuir && (el.tipus === "IDEA" || el.tipus === "NOTA") && !!userId && el.autor?.id === userId;
    },
    [esBloquejat, potEditar, caps.contribuir, userId]
  );

  const patchElements = useCallback(
    (fn: (els: ElementDTO[]) => ElementDTO[]) => {
      const key = qk.elements(programaId, filtre);
      qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Paginat<ElementDTO>>(key);
      if (prev) qc.setQueryData<Paginat<ElementDTO>>(key, { ...prev, items: fn(prev.items) });
      return () => { if (prev) qc.setQueryData(key, prev); };
    },
    [qc, programaId, filtre]
  );

  const desarPunt = useCallback(
    (body: Record<string, unknown>, opts: { optimista?: Partial<PuntDetall>; silenciós?: boolean } = {}) => {
      const key = qk.punt(puntId);
      const prev = qc.getQueryData<PuntDetall>(key);
      if (opts.optimista && prev) qc.setQueryData<PuntDetall>(key, { ...prev, ...opts.optimista });
      const run = async (): Promise<boolean> => {
        const actual = qc.getQueryData<PuntDetall>(key);
        try {
          await actualitzar.mutateAsync({ ...body, versio: actual?.versio });
          return true;
        } catch (e) {
          if (opts.optimista && prev) {
            const ara = qc.getQueryData<PuntDetall>(key);
            if (ara) {
              const revert: Record<string, unknown> = {};
              for (const k of Object.keys(opts.optimista)) revert[k] = (prev as unknown as Record<string, unknown>)[k];
              qc.setQueryData<PuntDetall>(key, { ...ara, ...(revert as Partial<PuntDetall>) });
            }
          }
          if (e instanceof ApiError && e.code === "CONFLICTE") onConflicte();
          else if (!opts.silenciós) onError(missatgeError(e, "No s'ha pogut desar"));
          return false;
        }
      };
      const p = cua.current.then(run, run);
      cua.current = p;
      return p;
    },
    [qc, puntId, actualitzar, onConflicte, onError]
  );

  const value: PuntCtxValue = {
    punt, programaId, puntId, userId, elements, elementsLoading, elementsError, refetchElements, filtre, elementsDe, assignables,
    potEditar, potContribuir, potIA, esBloquejat, potModificar, potCrear, mut, patchElements, desarPunt, obrirIA, anarA,
    esborranyDefinitiu, setEsborranyDefinitiu,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
