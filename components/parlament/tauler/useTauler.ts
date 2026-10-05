"use client";

/**
 * Dades i mutacions del tauler d'un espai municipal (React Query).
 * Els moviments i les edicions de targeta s'apliquen de manera optimista a la
 * memòria cau i es reverteixen si el servidor els rebutja.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import type { AvisDTO, ColumnaDTO, TascaDetallDTO, TascaDTO, TaulerDTO } from "@/lib/parlament-espai-tauler";

async function req<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Error ${res.status}`);
  return data as T;
}

export const taulerKey = (apiBase: string) => ["parlament-tauler", apiBase];
export const tascaKey = (apiBase: string, id: string) => ["parlament-tasca", apiBase, id];

export function useTaulerData(apiBase: string) {
  return useQuery({
    queryKey: taulerKey(apiBase),
    queryFn: () => req<TaulerDTO>(`${apiBase}/tauler`),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useTascaDetall(apiBase: string, id: string | null) {
  return useQuery({
    queryKey: tascaKey(apiBase, id ?? ""),
    queryFn: () => req<TascaDetallDTO>(`${apiBase}/tauler/tasques/${id}`),
    enabled: !!id,
  });
}

/** Avisos d'assignació del tauler (es refresquen cada minut). */
export function useAvisos(apiBase: string) {
  return useQuery({
    queryKey: ["parlament-avisos", apiBase],
    queryFn: () => req<{ avisos: AvisDTO[]; noLlegits: number }>(`${apiBase}/tauler/avisos`),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/** Targetes arxivades (només quan es demanen). */
export function useArxivades(apiBase: string, q: string, enabled: boolean) {
  return useQuery({
    queryKey: ["parlament-arxivades", apiBase, q],
    queryFn: () => req<TascaDTO[]>(`${apiBase}/tauler/arxivades${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    enabled,
  });
}

export type AccioLot =
  | { accio: "sprint"; sprintId: string | null }
  | { accio: "estat"; columnaId: string }
  | { accio: "assignar"; userId: string }
  | { accio: "prioritat"; prioritat: string }
  | { accio: "arxivar" }
  | { accio: "desarxivar" }
  | { accio: "eliminar" };

export type TascaPatch = Partial<{
  titol: string;
  descripcio: string | null;
  tipus: string;
  prioritat: string;
  punts: number | null;
  etiquetes: string[];
  dataLimit: string | null;
  assignats: string[];
  columnaId: string;
  sprintId: string | null;
  ordre: number;
  decretId: string | null;
}>;

export function useTaulerMutations(apiBase: string) {
  const qc = useQueryClient();
  const { error: toastError, success: toastOk } = useToast();
  const key = taulerKey(apiBase);

  const refresh = () => qc.invalidateQueries({ queryKey: key });

  /** Aplica un canvi local a una targeta (optimista). */
  function patchLocal(id: string, patch: TascaPatch, columnes?: ColumnaDTO[]) {
    qc.setQueryData<TaulerDTO>(key, (prev) => {
      if (!prev) return prev;
      const cols = columnes ?? prev.columnes;
      return {
        ...prev,
        tasques: prev.tasques
          .map((t) => {
            if (t.id !== id) return t;
            const next: TascaDTO = { ...t };
            if (patch.titol !== undefined) next.titol = patch.titol;
            if (patch.tipus !== undefined) next.tipus = patch.tipus as TascaDTO["tipus"];
            if (patch.prioritat !== undefined) next.prioritat = patch.prioritat as TascaDTO["prioritat"];
            if (patch.punts !== undefined) next.punts = patch.punts;
            if (patch.etiquetes !== undefined) next.etiquetes = patch.etiquetes;
            if (patch.dataLimit !== undefined) next.dataLimit = patch.dataLimit;
            if (patch.sprintId !== undefined) next.sprintId = patch.sprintId;
            if (patch.ordre !== undefined) next.ordre = patch.ordre;
            if (patch.assignats !== undefined) {
              next.assignats = prev.membres.filter((m) => patch.assignats!.includes(m.id));
            }
            if (patch.columnaId !== undefined && patch.columnaId !== t.columnaId) {
              next.columnaId = patch.columnaId;
              const final = cols.find((c) => c.id === patch.columnaId)?.finalitza;
              next.completadaAt = final ? new Date().toISOString() : null;
            }
            return next;
          })
          .sort((a, b) => a.ordre - b.ordre),
      };
    });
  }

  const actualitza = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TascaPatch }) =>
      req<TascaDTO>(`${apiBase}/tauler/tasques/${id}`, "PATCH", patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TaulerDTO>(key);
      patchLocal(id, patch);
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar la targeta");
    },
    onSuccess: (tasca) => {
      qc.setQueryData<TaulerDTO>(key, (prev) =>
        prev ? { ...prev, tasques: prev.tasques.map((t) => (t.id === tasca.id ? tasca : t)).sort((a, b) => a.ordre - b.ordre) } : prev
      );
      qc.invalidateQueries({ queryKey: tascaKey(apiBase, tasca.id) });
    },
  });

  const crea = useMutation({
    mutationFn: (body: TascaPatch & { titol: string }) => req<TascaDTO>(`${apiBase}/tauler/tasques`, "POST", body),
    onSuccess: (tasca) => {
      qc.setQueryData<TaulerDTO>(key, (prev) => (prev ? { ...prev, tasques: [...prev.tasques, tasca].sort((a, b) => a.ordre - b.ordre) } : prev));
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut crear la targeta"),
  });

  const elimina = useMutation({
    mutationFn: (id: string) => req(`${apiBase}/tauler/tasques/${id}`, "DELETE"),
    onSuccess: (_d, id) => {
      qc.setQueryData<TaulerDTO>(key, (prev) => (prev ? { ...prev, tasques: prev.tasques.filter((t) => t.id !== id) } : prev));
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut eliminar la targeta"),
  });

  /** Mutacions sobre el detall (subtasques, comentaris): el servidor retorna el detall sencer. */
  const detall = useMutation({
    mutationFn: ({ url, method, body }: { url: string; method: string; body?: unknown }) =>
      req<TascaDetallDTO>(`${apiBase}/tauler/tasques/${url}`, method, body),
    onSuccess: (d) => {
      qc.setQueryData(tascaKey(apiBase, d.id), d);
      qc.setQueryData<TaulerDTO>(key, (prev) =>
        prev
          ? {
              ...prev,
              tasques: prev.tasques.map((t) =>
                t.id === d.id ? { ...t, subtasques: d.subtasques, comentaris: d.comentaris } : t
              ),
            }
          : prev
      );
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut desar"),
  });

  const sprint = useMutation({
    mutationFn: ({ id, method, body }: { id?: string; method: string; body?: unknown }) =>
      req(`${apiBase}/tauler/sprints${id ? `/${id}` : ""}`, method, body),
    onSuccess: refresh,
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut desar el sprint"),
  });

  const columnes = useMutation({
    mutationFn: (cols: Array<Partial<ColumnaDTO> & { nom: string; color: string; finalitza: boolean }>) =>
      req(`${apiBase}/tauler/columnes`, "PUT", { columnes: cols }),
    onSuccess: refresh,
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'han pogut desar les columnes"),
  });

  /** Accions en bloc: el servidor diu quantes targetes ha canviat; es recarrega el tauler. */
  const lot = useMutation({
    mutationFn: ({ ids, accio }: { ids: string[]; accio: AccioLot }) =>
      req<{ afectades: number; ignorades: number }>(`${apiBase}/tauler/tasques/lot`, "POST", { ids, ...accio }),
    onSuccess: (r, v) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["parlament-arxivades", apiBase] });
      for (const id of v.ids) qc.invalidateQueries({ queryKey: tascaKey(apiBase, id) });
      const verb: Record<AccioLot["accio"], string> = {
        sprint: "mogudes", estat: "mogudes", assignar: "assignades", prioritat: "actualitzades",
        arxivar: "arxivades", desarxivar: "recuperades", eliminar: "eliminades",
      };
      toastOk(`${r.afectades} ${r.afectades === 1 ? "targeta" : "targetes"} ${verb[v.accio.accio]}${r.ignorades > 0 ? ` (${r.ignorades} sense canvis)` : ""}`);
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut aplicar l'acció"),
  });

  const duplica = useMutation({
    mutationFn: (id: string) => req<TascaDTO>(`${apiBase}/tauler/tasques/${id}/duplicar`, "POST"),
    onSuccess: (tasca) => {
      qc.setQueryData<TaulerDTO>(key, (prev) => (prev ? { ...prev, tasques: [...prev.tasques, tasca].sort((a, b) => a.ordre - b.ordre) } : prev));
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut duplicar la targeta"),
  });

  /** Converteix una subtasca en targeta: actualitza el detall de la mare i afegeix la nova al tauler. */
  const convertir = useMutation({
    mutationFn: ({ tascaId, subId }: { tascaId: string; subId: string }) =>
      req<{ tasca: TascaDTO; detall: TascaDetallDTO }>(`${apiBase}/tauler/tasques/${tascaId}/subtasques/${subId}/convertir`, "POST"),
    onSuccess: ({ tasca, detall: d }) => {
      qc.setQueryData(tascaKey(apiBase, d.id), d);
      qc.setQueryData<TaulerDTO>(key, (prev) =>
        prev
          ? {
              ...prev,
              tasques: [...prev.tasques.map((t) => (t.id === d.id ? { ...t, subtasques: d.subtasques } : t)), tasca].sort((a, b) => a.ordre - b.ordre),
            }
          : prev
      );
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut convertir la subtasca"),
  });

  return { actualitza, crea, elimina, detall, sprint, columnes, lot, duplica, convertir, refresh };
}
