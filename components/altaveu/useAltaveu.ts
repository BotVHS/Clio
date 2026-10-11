"use client";

/**
 * Altaveu v2 — dades de l'API `/api/altaveu/**` amb TanStack Query.
 * Contracte: lib/altaveu/api.ts. L'àmbit (secció global o muntatge acotat d'un
 * espai) es llegeix del context d'AltaveuApp: les llistes s'hi filtren i la
 * creació hi força `espaiSlug`.
 *
 * Per a C (editor) i D (mitjans):
 *   - `useProjecte(id)`, `useProjecteMutacions().desar` (PATCH amb `revisio`;
 *     l'error 409/422 arriba com a AltaveuApiError amb `body`)
 *   - `useCataleg()`, `useMarques()`, `usePlantilles()`
 *   - `altaveuFetch`, `AltaveuApiError`, `claus` (invalidar la llista de
 *     projectes després de crear-ne: `qc.invalidateQueries({ queryKey: claus.projectes() })`)
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { exportActiu } from "@/lib/altaveu/base";
import type {
  AltaveuEstatResponse,
  AmbitResum,
  CandidatsMembresResponse,
  CatalegResponse,
  CrearExportacionsInput,
  CrearExportacionsResponse,
  CrearProjecteInput,
  CrearProjecteResponse,
  DesarProjecteInput,
  DesarProjecteResponse,
  ExportResum,
  LlistaProjectesResponse,
  MarcaInput,
  MarcaResum,
  MarquesResponse,
  MembresInput,
  MembresResponse,
  PlantillaDetall,
  PlantillaInput,
  PlantillaResum,
  PlantillesResponse,
  ProjecteAccio,
  ProjecteDetall,
  ProjecteResum,
} from "@/lib/altaveu/api";
import type { ExportEstat, OrigenProjecteTipus, ProjecteEstat } from "@/lib/altaveu/base";
import { useAmbitAltaveu } from "./AltaveuApp";

// ─── Fetch ────────────────────────────────────────────────────────────────────

export class AltaveuApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    /** Cos complet de la resposta d'error (p. ex. `{ cal: "ampliar", … }` o `{ codi: "CONFLICTE", revisio }`) */
    public body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function altaveuFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body ? { "Content-Type": "application/json", ...init?.headers } : init?.headers });
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* sense cos JSON */
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string };
    throw new AltaveuApiError(d.error || `Error ${res.status}`, res.status, d.code, (data as Record<string, unknown>) ?? undefined);
  }
  return data as T;
}

const POLL_ACTIU = 3_000;
const POLL_REPOS = 30_000;

export const claus = {
  arrel: () => ["altaveu"] as const,
  projectes: () => ["altaveu", "projectes"] as const,
  projecte: (id: string) => ["altaveu", "projecte", id] as const,
  exportacions: () => ["altaveu", "exportacions"] as const,
  estat: () => ["altaveu", "estat"] as const,
  marques: () => ["altaveu", "marques"] as const,
  plantilles: () => ["altaveu", "plantilles"] as const,
  cataleg: () => ["altaveu", "cataleg"] as const,
  membres: (id: string) => ["altaveu", "membres", id] as const,
};

function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Paràmetre `ambit` forçat pel muntatge acotat. */
function useAmbitParam(): string | undefined {
  const ambit = useAmbitAltaveu();
  return ambit.espai ? `mun:${ambit.espai.slug}` : undefined;
}

// ─── Projectes ────────────────────────────────────────────────────────────────

export interface FiltresProjectes {
  /** meus · compartits · organitzacio · mun:<slug> (al muntatge acotat sempre és l'espai) */
  ambit?: string;
  /** Només els propis (dins d'un espai) */
  meus?: boolean;
  estat?: ProjecteEstat;
  origen?: OrigenProjecteTipus;
  q?: string;
}

export function useProjectes(f: FiltresProjectes = {}) {
  const forcat = useAmbitParam();
  const ambit = forcat ?? f.ambit;
  const meus = forcat ? f.meus || f.ambit === "meus" : f.meus;
  const params = { ambit, meus: meus ? 1 : undefined, estat: f.estat, origen: f.origen, q: f.q, limit: 100 };
  return useQuery({
    queryKey: [...claus.projectes(), params],
    queryFn: () => altaveuFetch<LlistaProjectesResponse>(`/api/altaveu/projectes${qs(params)}`),
    refetchInterval: (q) => ((q.state.data?.actius ?? 0) > 0 ? POLL_ACTIU : POLL_REPOS),
    refetchOnWindowFocus: true,
    staleTime: 2_000,
    placeholderData: (prev) => prev,
  });
}

export function projecteActiu(p: Pick<ProjecteResum, "preparacio" | "darreraExportacio">): boolean {
  return p.preparacio.actius > 0 || (!!p.darreraExportacio && exportActiu(p.darreraExportacio.estat));
}

/** Detall d'un projecte (sondeig mentre es preparen recursos o s'exporta). */
export function useProjecte(id: string | null) {
  return useQuery({
    queryKey: claus.projecte(id ?? ""),
    queryFn: () => altaveuFetch<ProjecteDetall>(`/api/altaveu/projectes/${encodeURIComponent(id!)}`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data && projecteActiu(q.state.data) ? POLL_ACTIU : false),
    refetchOnWindowFocus: false,
    staleTime: 2_000,
    retry: (n, err) => !(err instanceof AltaveuApiError && (err.status === 404 || err.status === 403)) && n < 1,
  });
}

export function useProjecteMutacions() {
  const qc = useQueryClient();
  const ambit = useAmbitAltaveu();
  const refresca = () => {
    qc.invalidateQueries({ queryKey: claus.projectes() });
    qc.invalidateQueries({ queryKey: claus.estat() });
  };

  /** Al muntatge acotat, sempre amb l'espai (el servidor ho torna a validar). */
  const crear = useMutation({
    mutationFn: (input: CrearProjecteInput) =>
      altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", { method: "POST", body: JSON.stringify(ambit.espai && !input.espaiSlug ? { ...input, espaiSlug: ambit.espai.slug } : input) }),
    onSuccess: ({ projecte }) => {
      qc.setQueryData(claus.projecte(projecte.id), projecte);
      refresca();
    },
  });

  /** Desat (automàtic) amb concurrència optimista: 409 → AltaveuApiError amb body `{ codi: "CONFLICTE", revisio }`. */
  const desar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & DesarProjecteInput) =>
      altaveuFetch<DesarProjecteResponse>(`/api/altaveu/projectes/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (r, { id, edicio, titol, descripcio, visibilitat, marcaId }) => {
      qc.setQueryData<ProjecteDetall>(claus.projecte(id), (prev) =>
        prev
          ? {
              ...prev,
              revisio: r.revisio,
              duradaSegons: r.duradaSegons,
              ...(edicio ? { edicio } : {}),
              ...(titol !== undefined ? { titol } : {}),
              ...(descripcio !== undefined ? { descripcio } : {}),
              ...(r.visibilitat ? { visibilitat: r.visibilitat } : visibilitat ? { visibilitat } : {}),
              ...(r.ambit !== undefined ? { ambit: r.ambit } : {}),
              ...(marcaId === null ? { marca: null } : {}),
              darreraExportacio:
                prev.darreraExportacio && r.exportsDesactualitzats.includes(prev.darreraExportacio.format) ? { ...prev.darreraExportacio, desactualitzada: true } : prev.darreraExportacio,
            }
          : prev,
      );
      if (titol !== undefined || visibilitat !== undefined || marcaId !== undefined) refresca();
    },
  });

  const accio = useMutation({
    mutationFn: ({ id, ...a }: { id: string } & ProjecteAccio) =>
      altaveuFetch<{ ok?: true; projecte?: ProjecteResum; plantilla?: PlantillaResum; revisio?: number }>(`/api/altaveu/projectes/${encodeURIComponent(id)}/accions`, {
        method: "POST",
        body: JSON.stringify(a),
      }),
    onSuccess: (r, { id, accio }) => {
      qc.invalidateQueries({ queryKey: claus.projecte(id) });
      if (accio === "desar-plantilla") qc.invalidateQueries({ queryKey: claus.plantilles() });
      refresca();
    },
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => altaveuFetch<void>(`/api/altaveu/projectes/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: claus.projecte(id) });
      refresca();
    },
  });

  const membres = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & MembresInput) =>
      altaveuFetch<MembresResponse>(`/api/altaveu/projectes/${encodeURIComponent(id)}/membres`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (r, { id }) => {
      qc.setQueryData(claus.membres(id), r);
      qc.invalidateQueries({ queryKey: claus.projecte(id) });
      refresca();
    },
  });

  /** MCP: accepta (passa a esborrany) o descarta (s'arxiva) una proposta de vídeo */
  const proposta = useMutation({
    mutationFn: ({ id, ...body }: { id: string; accio: "accepta" | "descarta"; motiu?: string }) =>
      altaveuFetch<{ id: string; estat: ProjecteEstat; proposta: ProjecteResum["proposta"] }>(`/api/altaveu/projectes/${encodeURIComponent(id)}/proposta`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (_r, { id }) => {
      qc.invalidateQueries({ queryKey: claus.projecte(id) });
      refresca();
    },
  });

  return { crear, desar, accio, eliminar, membres, proposta };
}

export function useMembres(id: string | null) {
  return useQuery({
    queryKey: claus.membres(id ?? ""),
    queryFn: () => altaveuFetch<MembresResponse>(`/api/altaveu/projectes/${encodeURIComponent(id!)}/membres`),
    enabled: !!id,
  });
}

export function useCandidats(id: string | null, q: string) {
  return useQuery({
    queryKey: [...claus.membres(id ?? ""), "candidats", q],
    queryFn: () => altaveuFetch<CandidatsMembresResponse>(`/api/altaveu/projectes/${encodeURIComponent(id!)}/membres/candidats${qs({ q })}`),
    enabled: !!id,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

// ─── Estat (insígnia) ─────────────────────────────────────────────────────────

/** Resum lleuger (insígnia). `espaiSlug` el fixa fora d'AltaveuApp (pestanya del municipi). */
export function useAltaveuEstat(opcions: { enabled?: boolean; espaiSlug?: string } = {}) {
  const forcat = useAmbitParam();
  const ambit = opcions.espaiSlug ? `mun:${opcions.espaiSlug}` : forcat;
  return useQuery({
    queryKey: [...claus.estat(), ambit ?? ""],
    queryFn: () => altaveuFetch<AltaveuEstatResponse>(`/api/altaveu/estat${qs({ ambit })}`),
    refetchInterval: (q) => ((q.state.data?.actius ?? 0) > 0 ? POLL_ACTIU : POLL_REPOS),
    enabled: opcions.enabled ?? true,
    staleTime: 2_000,
    retry: false,
  });
}

// ─── Exportacions (API de B: /api/altaveu/exportacions) ───────────────────────

/**
 * Exportació a la cua global. B pot afegir-hi (opcional) les dades mínimes del
 * projecte perquè la cua en mostri el títol i l'àmbit sense una consulta més.
 */
export type ExportCua = ExportResum & { projecte?: { id: string; titol: string; ambit: AmbitResum | null; posterUrl?: string | null } | null };

export function useExportacions(f: { estat?: ExportEstat } = {}) {
  const ambit = useAmbitParam();
  const params = { estat: f.estat, ambit };
  return useQuery({
    queryKey: [...claus.exportacions(), params],
    queryFn: () => altaveuFetch<{ exportacions: ExportCua[] }>(`/api/altaveu/exportacions${qs(params)}`),
    refetchInterval: (q) => (q.state.data?.exportacions.some((e) => exportActiu(e.estat)) ? POLL_ACTIU : POLL_REPOS),
    refetchOnWindowFocus: true,
    staleTime: 2_000,
    placeholderData: (prev) => prev,
  });
}

export function useExportacioMutacions() {
  const qc = useQueryClient();
  const refresca = (projecteId?: string) => {
    qc.invalidateQueries({ queryKey: claus.exportacions() });
    qc.invalidateQueries({ queryKey: claus.estat() });
    qc.invalidateQueries({ queryKey: claus.projectes() });
    if (projecteId) qc.invalidateQueries({ queryKey: claus.projecte(projecteId) });
  };
  const exportar = useMutation({
    mutationFn: ({ projecteId, ...body }: { projecteId: string } & CrearExportacionsInput) =>
      altaveuFetch<CrearExportacionsResponse>(`/api/altaveu/projectes/${encodeURIComponent(projecteId)}/exportacions`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (_r, { projecteId }) => refresca(projecteId),
  });
  const eliminar = useMutation({
    mutationFn: ({ id }: { id: string; projecteId?: string }) => altaveuFetch<void>(`/api/altaveu/exportacions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, { projecteId }) => refresca(projecteId),
  });
  return { exportar, eliminar };
}

// ─── Catàleg, marques i plantilles ────────────────────────────────────────────

export function useCataleg() {
  return useQuery({ queryKey: claus.cataleg(), queryFn: () => altaveuFetch<CatalegResponse>("/api/altaveu/cataleg"), staleTime: 10 * 60_000 });
}

export function useMarques() {
  const ambit = useAmbitParam();
  return useQuery({ queryKey: [...claus.marques(), ambit ?? ""], queryFn: () => altaveuFetch<MarquesResponse>(`/api/altaveu/marques${qs({ ambit })}`), staleTime: 30_000 });
}

export function useMarcaMutacions() {
  const qc = useQueryClient();
  const ambit = useAmbitAltaveu();
  const refresca = () => qc.invalidateQueries({ queryKey: claus.marques() });
  const crear = useMutation({
    mutationFn: (input: MarcaInput) =>
      altaveuFetch<{ marca: MarcaResum }>("/api/altaveu/marques", { method: "POST", body: JSON.stringify(ambit.espai && input.espaiSlug === undefined ? { ...input, espaiSlug: ambit.espai.slug } : input) }),
    onSuccess: refresca,
  });
  const desar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<Pick<MarcaInput, "nom" | "dades">>) =>
      altaveuFetch<{ marca: MarcaResum }>(`/api/altaveu/marques/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: refresca,
  });
  const eliminar = useMutation({
    mutationFn: (id: string) => altaveuFetch<void>(`/api/altaveu/marques/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: refresca,
  });
  return { crear, desar, eliminar };
}

export function usePlantilles(format?: string) {
  const ambit = useAmbitParam();
  return useQuery({
    queryKey: [...claus.plantilles(), ambit ?? "", format ?? ""],
    queryFn: () => altaveuFetch<PlantillesResponse>(`/api/altaveu/plantilles${qs({ ambit, format })}`),
    staleTime: 30_000,
  });
}

export function usePlantilla(id: string | null, format?: string) {
  return useQuery({
    queryKey: [...claus.plantilles(), "detall", id ?? "", format ?? ""],
    queryFn: () => altaveuFetch<{ plantilla: PlantillaDetall }>(`/api/altaveu/plantilles/${encodeURIComponent(id!)}${qs({ format })}`),
    enabled: !!id,
  });
}

export function usePlantillaMutacions() {
  const qc = useQueryClient();
  const ambit = useAmbitAltaveu();
  const refresca = () => qc.invalidateQueries({ queryKey: claus.plantilles() });
  const crear = useMutation({
    mutationFn: (input: PlantillaInput) =>
      altaveuFetch<{ plantilla: PlantillaResum }>("/api/altaveu/plantilles", { method: "POST", body: JSON.stringify(ambit.espai && input.espaiSlug === undefined ? { ...input, espaiSlug: ambit.espai.slug } : input) }),
    onSuccess: refresca,
  });
  const desar = useMutation({
    mutationFn: ({ id, ...body }: { id: string; nom?: string; descripcio?: string | null }) =>
      altaveuFetch<{ plantilla: PlantillaResum }>(`/api/altaveu/plantilles/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: refresca,
  });
  const eliminar = useMutation({
    mutationFn: (id: string) => altaveuFetch<void>(`/api/altaveu/plantilles/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: refresca,
  });
  return { crear, desar, eliminar };
}
