"use client";

/**
 * Resol una incidència o sol·licitud de l'app de camp tant si encara és a la cua local (id =
 * clientId) com si ja és al servidor (id del servidor), i en carrega el detall.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { DIAD_RUTES, type ElementDetallResposta, type KindElement } from "@/lib/diad-contracte";
import { api, ErrorApi } from "./api";
import { useCua } from "./ContextCamp";
import { idServidor, type ElementSortida } from "./cuaCore";

export function useElement(kind: KindElement, id: string, intervalMs = 20_000) {
  const { items } = useCua();
  const tipus = kind === "INCIDENCIA" ? "incidencia" : "sollicitud";
  const local: ElementSortida | undefined = useMemo(() => items.find((e) => e.tipus === tipus && e.id === id), [items, tipus, id]);
  // Si l'element és local, l'id del servidor arriba quan s'envia; si no, l'id ja és del servidor
  const serverId = local ? idServidor(local) : id;
  const [dades, setDades] = useState<ElementDetallResposta | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [carregant, setCarregant] = useState(!!serverId);

  const recarrega = useCallback(async () => {
    if (!serverId) return;
    try {
      const r = await api<ElementDetallResposta>(kind === "INCIDENCIA" ? DIAD_RUTES.public.incidencia(serverId) : DIAD_RUTES.public.sollicitud(serverId));
      setDades(r);
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi("Error", 0, "XARXA"));
    } finally {
      setCarregant(false);
    }
  }, [kind, serverId]);

  useEffect(() => {
    void recarrega();
    if (!serverId) return;
    const t = setInterval(() => document.visibilityState === "visible" && void recarrega(), intervalMs);
    return () => clearInterval(t);
  }, [recarrega, serverId, intervalMs]);

  return { local, serverId, element: dades?.element ?? null, escalades: dades?.escalades ?? [], error, carregant, recarrega, setDades };
}
