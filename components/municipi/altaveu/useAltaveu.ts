"use client";

/**
 * Dades d'Altaveu (clips dels plens per a xarxes): cua amb sondeig adaptatiu,
 * detall d'un clip i mutacions. Contracte a lib/altaveu.ts; API a
 * app/api/municipi/[slug]/altaveu/**.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { plensFetch, PlensApiError } from "@/components/municipi/plens/usePlens";
import {
  clipActiu,
  exportActiu,
  type AltaveuEstatResponse,
  type ClipAccio,
  type ClipDetall,
  type ClipResum,
  type ClipsLlistaResponse,
  type CrearClipInput,
  type CrearClipsLotInput,
  type DesarEdicioInput,
  type DesarEdicioResponse,
  type ExportResum,
  type ExportarInput,
} from "@/lib/altaveu";

export { PlensApiError as AltaveuApiError };
export const altaveuFetch = plensFetch;

const POLL_ACTIU = 3_000;
const POLL_REPOS = 30_000;

export function clipsKey(slug: string) {
  return ["municipi-altaveu", slug] as const;
}
export function clipKey(slug: string, id: string) {
  return ["municipi-altaveu-clip", slug, id] as const;
}

export interface FiltresClips {
  estat?: string;
  pleId?: string;
  regidorId?: string;
  autor?: "me";
  q?: string;
  /** Només clips amb alguna exportació completada (Biblioteca) */
  exportats?: boolean;
}

function qs(f: FiltresClips): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Cua de clips (sondeig ràpid mentre hi ha feines actives). */
export function useClips(filtres: FiltresClips = {}) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: [...clipsKey(slug), filtres],
    queryFn: () => altaveuFetch<ClipsLlistaResponse>(`${apiBase}/altaveu/clips${qs(filtres)}`),
    refetchInterval: (qr) => ((qr.state.data?.actius ?? 0) > 0 ? POLL_ACTIU : POLL_REPOS),
    refetchOnWindowFocus: true,
    staleTime: 2_000,
    placeholderData: (prev) => prev,
  });
}

/** Resum lleuger (insígnia de la pestanya). */
export function useAltaveuEstat(enabled = true) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: [...clipsKey(slug), "estat"],
    queryFn: () => altaveuFetch<AltaveuEstatResponse>(`${apiBase}/altaveu/estat`),
    refetchInterval: (qr) => ((qr.state.data?.actius ?? 0) > 0 ? POLL_ACTIU : POLL_REPOS),
    enabled,
    staleTime: 2_000,
  });
}

export function teFeinesActives(c: Pick<ClipResum, "estat" | "exportacions">): boolean {
  return clipActiu(c.estat) || c.exportacions.some((e) => exportActiu(e.estat));
}

/** Detall d'un clip (sondeig mentre es prepara o renderitza). */
export function useClip(id: string | null) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: clipKey(slug, id ?? ""),
    queryFn: () => altaveuFetch<ClipDetall>(`${apiBase}/altaveu/clips/${encodeURIComponent(id!)}`),
    enabled: !!id,
    refetchInterval: (qr) => (qr.state.data && teFeinesActives(qr.state.data) ? POLL_ACTIU : false),
    refetchOnWindowFocus: false,
    staleTime: 2_000,
    retry: (n, err) => !(err instanceof PlensApiError && (err.status === 404 || err.status === 403)) && n < 1,
  });
}

export function useAltaveuMutacions() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const base = `${apiBase}/altaveu/clips`;
  const refresca = () => qc.invalidateQueries({ queryKey: clipsKey(slug) });

  const crear = useMutation({
    mutationFn: (input: CrearClipInput) => altaveuFetch<{ clip: ClipDetall }>(base, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: ({ clip }) => {
      qc.setQueryData(clipKey(slug, clip.id), clip);
      refresca();
    },
  });

  const crearLot = useMutation({
    mutationFn: (input: CrearClipsLotInput) => altaveuFetch<{ clips: ClipResum[] }>(`${base}/lot`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: refresca,
  });

  /** Desat de l'edició (concurrència optimista amb `revisio`; 409 si algú altre l'ha desat). */
  const desar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & DesarEdicioInput) =>
      altaveuFetch<DesarEdicioResponse>(`${base}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (r, { id, edicio, titol }) => {
      qc.setQueryData<ClipDetall>(clipKey(slug, id), (prev) =>
        prev
          ? {
              ...prev,
              revisio: r.revisio,
              tallInici: r.tallInici,
              tallFi: r.tallFi,
              duradaSegons: r.duradaSegons,
              ...(edicio ? { edicio } : {}),
              ...(titol !== undefined ? { titol } : {}),
              exportacions: prev.exportacions.map((e) => (r.exportsDesactualitzats.includes(e.format) ? { ...e, desactualitzada: true } : e)),
            }
          : prev,
      );
    },
  });

  const accio = useMutation({
    mutationFn: ({ id, ...a }: { id: string } & ClipAccio) =>
      altaveuFetch<{ clip: ClipResum }>(`${base}/${encodeURIComponent(id)}/accions`, { method: "POST", body: JSON.stringify(a) }),
    onSuccess: (_r, { id }) => {
      qc.invalidateQueries({ queryKey: clipKey(slug, id) });
      refresca();
    },
  });

  const exportar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & ExportarInput) =>
      altaveuFetch<{ exportacions: ExportResum[] }>(`${base}/${encodeURIComponent(id)}/exportacions`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (_r, { id }) => {
      qc.invalidateQueries({ queryKey: clipKey(slug, id) });
      refresca();
    },
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => altaveuFetch<{ ok: true }>(`${base}/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: clipKey(slug, id) });
      refresca();
    },
  });

  const eliminarExport = useMutation({
    mutationFn: ({ id, expId }: { id: string; expId: string }) =>
      altaveuFetch<{ ok: true }>(`${base}/${encodeURIComponent(id)}/exportacions/${encodeURIComponent(expId)}`, { method: "DELETE" }),
    onSuccess: (_r, { id }) => {
      qc.invalidateQueries({ queryKey: clipKey(slug, id) });
      refresca();
    },
  });

  return { crear, crearLot, desar, accio, exportar, eliminar, eliminarExport };
}
