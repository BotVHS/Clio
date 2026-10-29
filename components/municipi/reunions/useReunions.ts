"use client";

/**
 * Reunions — consultes i mutacions de l'API (react-query).
 * Contracte: lib/municipi-reunions.ts (ReunioResum, ReunioDetall...) i les rutes
 * app/api/municipi/[slug]/reunions/**.
 *
 * Sondeig: la llista cada 5 s i el detall cada 3 s, només mentre hi ha alguna
 * feina de fons (anàlisi, transcripció o conclusions); res quan no n'hi ha.
 */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import {
  ESTATS_GRAVACIO_ACTIUS,
  type EstatGeneracio,
  type EstatGravacio,
  type FitxaReunioInput,
  type ParticipantInput,
  type ParticipantReunio,
  type RecursReunio,
  type ReunioDetall,
  type ReunioResum,
  type VisibilitatReunio,
} from "@/lib/municipi-reunions";
import type { AnalisiPrevia, ConclusionsReunio } from "@/lib/municipi-reunions-ia";
import type { EstadistiquesReunio } from "@/lib/municipi-reunions";

export class ReunioApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

/** fetch JSON amb el missatge d'error de l'API ({ error, code }). No posa Content-Type amb FormData. */
export async function reunioFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const esJson = init?.body != null && typeof init.body === "string";
  const res = await fetch(url, { ...init, headers: esJson ? { "Content-Type": "application/json", ...init?.headers } : init?.headers });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* sense cos JSON (204...) */
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string };
    const msg =
      d.error ||
      (res.status === 403
        ? "El teu rol no permet fer aquesta acció."
        : res.status === 404
          ? "No s'ha trobat la reunió."
          : res.status === 413
            ? "El fitxer és massa gran."
            : `Error ${res.status}`);
    throw new ReunioApiError(msg, res.status, d.code);
  }
  return data as T;
}

export function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "S'ha produït un error inesperat.";
}

export function reunioKey(slug: string, ...rest: unknown[]) {
  return ["municipi-reunions", slug, ...rest] as const;
}

export const generacioActiva = (e: EstatGeneracio | null | undefined) => e === "PENDENT" || e === "PROCESSANT";
export const gravacioActiva = (e: EstatGravacio | null | undefined) => !!e && ESTATS_GRAVACIO_ACTIUS.includes(e);

/** Hi ha alguna feina de fons en curs en aquesta reunió? */
export function teFeinaActiva(r: Pick<ReunioResum, "analisi" | "conclusions" | "gravacio">): boolean {
  return generacioActiva(r.analisi.estat) || generacioActiva(r.conclusions.estat) || gravacioActiva(r.gravacio?.estat);
}

export function useApiReunio(id: string) {
  const { apiBase } = useMunicipi();
  return `${apiBase}/reunions/${encodeURIComponent(id)}`;
}

// ─── Llista ──────────────────────────────────────────────────────────────────

export function useReunions() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: reunioKey(slug, "llista"),
    queryFn: () => reunioFetch<{ items: ReunioResum[] }>(`${apiBase}/reunions`).then((r) => r.items),
    refetchInterval: (q) => (q.state.data?.some(teFeinaActiva) ? 5_000 : false),
    staleTime: 5_000,
  });
}

export type NovaReunioInput = Partial<FitxaReunioInput> & {
  titol: string;
  visibilitat?: VisibilitatReunio;
  participants?: ParticipantInput[];
};

export function useCrearReunio() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: NovaReunioInput) => reunioFetch<ReunioDetall>(`${apiBase}/reunions`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (r) => {
      qc.setQueryData(reunioKey(slug, "detall", r.id), r);
      void qc.invalidateQueries({ queryKey: reunioKey(slug, "llista") });
    },
  });
}

// ─── Detall ──────────────────────────────────────────────────────────────────

export function useReunio(id: string) {
  const { slug } = useMunicipi();
  const api = useApiReunio(id);
  return useQuery({
    queryKey: reunioKey(slug, "detall", id),
    queryFn: () => reunioFetch<ReunioDetall>(api),
    refetchInterval: (q) => (q.state.data && teFeinaActiva(q.state.data) ? 3_000 : false),
    refetchIntervalInBackground: true,
    staleTime: 5_000,
    retry: (n, e) => !(e instanceof ReunioApiError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

/** Desa un ReunioDetall a la memòria cau i refresca la llista. */
export function useDesaDetall(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (r: ReunioDetall) => {
      qc.setQueryData(reunioKey(slug, "detall", id), r);
      void qc.invalidateQueries({ queryKey: reunioKey(slug, "llista") });
    },
    [qc, slug, id]
  );
}

/** Torna a llegir el detall (després de mutacions que no el retornen). */
export function useRefrescaReunio(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: reunioKey(slug, "detall", id) });
    void qc.invalidateQueries({ queryKey: reunioKey(slug, "llista") });
  }, [qc, slug, id]);
}

/** Modifica el detall de la memòria cau sense anar al servidor. */
export function useActualitzaLocal(id: string) {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return useCallback(
    (fn: (r: ReunioDetall) => ReunioDetall) => qc.setQueryData<ReunioDetall>(reunioKey(slug, "detall", id), (prev) => (prev ? fn(prev) : prev)),
    [qc, slug, id]
  );
}

export function usePatchReunio(id: string) {
  const api = useApiReunio(id);
  const desa = useDesaDetall(id);
  return useMutation({
    mutationFn: (patch: Partial<FitxaReunioInput>) => reunioFetch<ReunioDetall>(api, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: desa,
  });
}

export function useEliminaReunio() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => reunioFetch<{ ok: true }>(`${apiBase}/reunions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.setQueryData<ReunioResum[]>(reunioKey(slug, "llista"), (prev) => prev?.filter((r) => r.id !== id));
      qc.removeQueries({ queryKey: reunioKey(slug, "detall", id) });
    },
  });
}

// ─── Participants ────────────────────────────────────────────────────────────

export function useParticipantsMutacions(id: string) {
  const api = useApiReunio(id);
  const local = useActualitzaLocal(id);
  const refresca = useRefrescaReunio(id);

  const afegeix = useMutation({
    mutationFn: (input: ParticipantInput) => reunioFetch<ParticipantReunio>(`${api}/participants`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (p) => {
      local((r) => ({ ...r, participants: [...r.participants.filter((x) => x.id !== p.id), p] }));
      refresca();
    },
  });

  const actualitza = useMutation({
    mutationFn: ({ pid, ...body }: { pid: string } & Partial<Omit<ParticipantInput, "tipus" | "regidorId" | "userId">> & { grupParlantsId?: string | null; color?: string | null }) =>
      reunioFetch<ParticipantReunio>(`${api}/participants/${encodeURIComponent(pid)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onMutate: ({ pid, ...body }) => local((r) => ({ ...r, participants: r.participants.map((p) => (p.id === pid ? ({ ...p, ...body } as ParticipantReunio) : p)) })),
    onSuccess: (p) => local((r) => ({ ...r, participants: r.participants.map((x) => (x.id === p.id ? p : x)) })),
    onError: refresca,
  });

  const elimina = useMutation({
    mutationFn: (pid: string) => reunioFetch<{ ok: true }>(`${api}/participants/${encodeURIComponent(pid)}`, { method: "DELETE" }),
    onSuccess: (_r, pid) => {
      local((r) => ({ ...r, participants: r.participants.filter((p) => p.id !== pid) }));
      refresca();
    },
  });

  const ordena = useMutation({
    mutationFn: (ids: string[]) => reunioFetch<{ ok: true }>(`${api}/participants`, { method: "PUT", body: JSON.stringify({ ids }) }),
    onMutate: (ids) =>
      local((r) => {
        const pos = new Map(ids.map((x, i) => [x, i]));
        return { ...r, participants: [...r.participants].sort((a, b) => (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999)).map((p, i) => ({ ...p, ordre: i })) };
      }),
    onError: refresca,
  });

  return { afegeix, actualitza, elimina, ordena };
}

// ─── Recursos ────────────────────────────────────────────────────────────────

export type RecursRefInput = {
  tipus: "DECRET" | "JUNTA_ACORD" | "CONEIXEMENT" | "PLE" | "REUNIO";
  refIds: string[];
  rang?: { inici?: number; fi?: number; regidorId?: string };
  fase?: "PREPARACIO" | "RESULTAT";
};
export type RecursTextInput = { tipus: "TEXT" | "ACTA" | "NOTES" | "ENLLAC"; nom: string; text?: string | null; url?: string | null; fase?: "PREPARACIO" | "RESULTAT" };

export function useRecursosMutacions(id: string) {
  const api = useApiReunio(id);
  const local = useActualitzaLocal(id);
  const refresca = useRefrescaReunio(id);
  const afegits = (rs: RecursReunio[]) => {
    local((r) => ({ ...r, recursos: [...r.recursos.filter((x) => !rs.some((n) => n.id === x.id)), ...rs], nRecursos: r.nRecursos + rs.length }));
    refresca();
  };

  const puja = useMutation({
    mutationFn: (d: { fitxer: File; tipus?: "FITXER" | "ACTA" | "NOTES"; fase?: "PREPARACIO" | "RESULTAT" }) => {
      const fd = new FormData();
      fd.append("fitxer", d.fitxer);
      fd.set("tipus", d.tipus ?? "FITXER");
      if (d.fase) fd.set("fase", d.fase);
      return reunioFetch<{ afegits: RecursReunio[]; omesos: string[] }>(`${api}/recursos`, { method: "POST", body: fd });
    },
    onSuccess: (r) => afegits(r.afegits),
  });

  const afegeixText = useMutation({
    mutationFn: (d: RecursTextInput) => reunioFetch<{ afegits: RecursReunio[]; omesos: string[] }>(`${api}/recursos`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (r) => afegits(r.afegits),
  });

  const afegeixRefs = useMutation({
    mutationFn: (d: RecursRefInput) => reunioFetch<{ afegits: RecursReunio[]; omesos: string[] }>(`${api}/recursos`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (r) => afegits(r.afegits),
  });

  const actualitza = useMutation({
    mutationFn: ({ rid, ...body }: { rid: string; nom?: string; incloure?: boolean; fase?: "PREPARACIO" | "RESULTAT"; descripcio?: string | null }) =>
      reunioFetch<RecursReunio>(`${api}/recursos/${encodeURIComponent(rid)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onMutate: ({ rid, ...body }) => local((r) => ({ ...r, recursos: r.recursos.map((x) => (x.id === rid ? { ...x, ...body } : x)) })),
    onSuccess: (rec) => local((r) => ({ ...r, recursos: r.recursos.map((x) => (x.id === rec.id ? { ...x, ...rec } : x)) })),
    onError: refresca,
  });

  const elimina = useMutation({
    mutationFn: (rid: string) => reunioFetch<{ ok: true }>(`${api}/recursos/${encodeURIComponent(rid)}`, { method: "DELETE" }),
    onSuccess: (_r, rid) => {
      local((r) => ({ ...r, recursos: r.recursos.filter((x) => x.id !== rid), nRecursos: Math.max(0, r.nRecursos - 1) }));
      refresca();
    },
  });

  return { puja, afegeixText, afegeixRefs, actualitza, elimina };
}

export function urlRecurs(api: string, rid: string) {
  return `${api}/recursos/${encodeURIComponent(rid)}`;
}

// ─── Accés ───────────────────────────────────────────────────────────────────

export interface AccesReunio {
  visibilitat: VisibilitatReunio;
  autorId: string | null;
  membres: Array<{ membreId: string; userId: string; nom: string; rol: string; nivellRol: "VIEW" | "EDIT" | "NONE" }>;
  llista: Array<{ membreId: string; nivell: "VIEW" | "EDIT" }>;
  potGestionar: boolean;
}

export function useAcces(id: string, enabled: boolean) {
  const { slug } = useMunicipi();
  const api = useApiReunio(id);
  return useQuery({
    queryKey: reunioKey(slug, "acces", id),
    queryFn: () => reunioFetch<AccesReunio>(`${api}/acces`),
    enabled,
    staleTime: 10_000,
  });
}

export function useDesaAcces(id: string) {
  const { slug } = useMunicipi();
  const api = useApiReunio(id);
  const qc = useQueryClient();
  const refresca = useRefrescaReunio(id);
  return useMutation({
    mutationFn: (d: { visibilitat: VisibilitatReunio; membres: Array<{ membreId: string; nivell: "VIEW" | "EDIT" }> }) =>
      reunioFetch<{ ok: true; membres: number }>(`${api}/acces`, { method: "PUT", body: JSON.stringify(d) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: reunioKey(slug, "acces", id) });
      refresca();
    },
  });
}

// ─── Informes (anàlisi prèvia i conclusions) ─────────────────────────────────

export type TipusInformeReunio = "PREVIA" | "CONCLUSIONS";
const RUTA_INFORME: Record<TipusInformeReunio, string> = { PREVIA: "analisi-previa", CONCLUSIONS: "conclusions" };

export interface InformeReunioVersio<C> {
  id: string;
  contingut: C;
  avisos: string[] | null;
  calculat: EstadistiquesReunio | null;
  fonts: unknown;
  verificacions: Record<string, { userId: string; at: string }> | null;
  versioTranscripcio: number | null;
  createdAt: string;
  origen: "APP" | "MCP";
  model: string | null;
}

export interface EstatInformeReunio<C> {
  estat: EstatGeneracio | null;
  error: string | null;
  fase: string | null;
  informe: InformeReunioVersio<C> | null;
  versioTranscripcioActual: number | null;
  proveidor: { model: string; extern: boolean } | null;
  restringida: boolean;
  potConfidencial: boolean;
}

export type EstatPrevia = EstatInformeReunio<AnalisiPrevia>;
export type EstatConclusions = EstatInformeReunio<ConclusionsReunio>;

export function useInformeReunio<C>(id: string, tipus: TipusInformeReunio, versioId: string | null, enabled = true) {
  const { slug } = useMunicipi();
  const api = useApiReunio(id);
  return useQuery({
    queryKey: reunioKey(slug, "informe", id, tipus, versioId),
    queryFn: () => reunioFetch<EstatInformeReunio<C>>(`${api}/${RUTA_INFORME[tipus]}${versioId ? `?versioId=${encodeURIComponent(versioId)}` : ""}`),
    enabled,
    placeholderData: (prev) => prev,
    staleTime: 10_000,
  });
}

export function useGeneraInformeReunio(id: string, tipus: TipusInformeReunio) {
  const api = useApiReunio(id);
  const local = useActualitzaLocal(id);
  const refresca = useRefrescaReunio(id);
  return useMutation({
    mutationFn: (opts: { confirmarProveidorExtern?: boolean } = {}) =>
      reunioFetch<{ estat: EstatGeneracio }>(`${api}/${RUTA_INFORME[tipus]}`, { method: "POST", body: JSON.stringify(opts) }),
    onSuccess: (r) => {
      const clau = tipus === "PREVIA" ? "analisi" : "conclusions";
      local((d) => ({
        ...d,
        [clau]: { ...d[clau], estat: r.estat, fase: "Preparant el dossier" },
        ...(tipus === "PREVIA" ? { analisiError: null } : { conclusionsError: null }),
      }));
      refresca();
    },
  });
}

export function useVerificaContradiccio(id: string) {
  const { slug } = useMunicipi();
  const api = useApiReunio(id);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { informeId: string; index: number; verificat: boolean }) =>
      reunioFetch<{ verificacions: Record<string, { userId: string; at: string }> }>(`${api}/conclusions/verificar`, { method: "POST", body: JSON.stringify(d) }),
    onSuccess: (r, d) => {
      qc.setQueriesData<EstatConclusions>({ queryKey: reunioKey(slug, "informe", id, "CONCLUSIONS") }, (prev) =>
        prev?.informe && prev.informe.id === d.informeId ? { ...prev, informe: { ...prev.informe, verificacions: r.verificacions } } : prev
      );
    },
  });
}

// ─── Àudio i transcripció ────────────────────────────────────────────────────

export interface OpcionsTranscriure {
  idioma: "ca" | "es" | "auto";
  parlantsMin?: number | null;
  parlantsMax?: number | null;
  exacte?: boolean;
  retallInici?: number | null;
  retallFi?: number | null;
}

export function useAudioMutacions(id: string) {
  const api = useApiReunio(id);
  const refresca = useRefrescaReunio(id);
  const local = useActualitzaLocal(id);

  const transcriu = useMutation({
    mutationFn: (o: OpcionsTranscriure) => reunioFetch<{ ok?: boolean }>(`${api}/transcripcio`, { method: "POST", body: JSON.stringify(o) }),
    onSuccess: () => {
      local((r) => (r.gravacio ? { ...r, gravacio: { ...r.gravacio, estat: "PENDENT", progres: 0, fase: "A la cua", error: null } } : r));
      refresca();
    },
  });

  const accio = useMutation({
    mutationFn: (a: "cancellar" | "reintentar") => reunioFetch<{ estat?: string }>(`${api}/transcripcio/accions`, { method: "POST", body: JSON.stringify({ accio: a }) }),
    onSettled: refresca,
  });

  const eliminaFitxer = useMutation({
    mutationFn: (fid: string) => reunioFetch<{ ok?: boolean }>(`${api}/audio/fitxers/${encodeURIComponent(fid)}`, { method: "DELETE" }),
    onMutate: (fid) => local((r) => (r.gravacio ? { ...r, gravacio: { ...r.gravacio, fitxers: r.gravacio.fitxers.filter((f) => f.id !== fid) } } : r)),
    onSettled: refresca,
  });

  const mouFitxer = useMutation({
    mutationFn: ({ fid, ordre }: { fid: string; ordre: number }) =>
      reunioFetch<unknown>(`${api}/audio/fitxers/${encodeURIComponent(fid)}`, { method: "PATCH", body: JSON.stringify({ ordre }) }),
    onSettled: refresca,
  });

  return { transcriu, accio, eliminaFitxer, mouFitxer };
}
