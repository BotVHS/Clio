"use client";

/**
 * Hooks de React Query del mòdul Institucions (cerca universal, alertes,
 * rànquings, comparativa, cronologia, configuració i tasques de fons).
 * Els hooks per diputació antics continuen a lib/hooks.ts.
 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new Error(error.error || "Error desconegut");
  }
  return res.json();
}

async function envia<T>(url: string, method: string, data?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: data !== undefined ? JSON.stringify(data) : undefined });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Error de xarxa" }));
    throw new Error(error.error || "Error desconegut");
  }
  return res.json();
}

// ─── Tipus de resposta ───────────────────────────────────────────────────────

export interface InstitucioLlista {
  id: string;
  slug: string;
  nom: string;
  tipus: string;
  actiu: boolean;
  provincia: string | null;
  comarca: string | null;
  poblacio: number | null;
  colorPrimari: string | null;
  _count: { licitacions: number; subvencions: number; convenis: number; actes: number; retribucions: number; agenda: number };
  alertes: Record<string, number>;
  ultimaSync: string | null;
  fontsAmbError: number;
}

export interface ResultatCerca {
  id: string;
  tipus: string;
  refId: string;
  institucio: string;
  institucioNom: string;
  tipusInstitucio: string;
  titol: string;
  text: string;
  data: number | null;
  any: number | null;
  import: number | null;
  entitat: string | null;
  nif: string | null;
  persona: string | null;
  organ: string | null;
  procediment: string | null;
  categoria: string | null;
  ruta: string;
  urlFont: string | null;
  fragment: number | null;
  ressaltat: { titol: string | null; text: string | null };
  puntuacio: number | null;
}

export interface RespostaCerca {
  resultats: ResultatCerca[];
  total: number;
  facetes: Record<string, Record<string, number>>;
  motor: "meilisearch" | "postgres";
  hibrida: boolean;
  avis: string | null;
  ms: number;
}

export interface Alerta {
  id: string;
  diputacioId: string;
  regla: string;
  severitat: "ALTA" | "MITJANA" | "BAIXA";
  titol: string;
  descripcio: string;
  import: string | null;
  data: string | null;
  entitat: string | null;
  refs: Array<{ tipus: string; id: string }> | null;
  dades: Record<string, unknown> | null;
  estat: string;
  redaccioIa: string | null;
  createdAt: string;
  diputacio: { slug: string; nom: string; colorPrimari: string | null; tipus?: string };
}

export interface AlertaDetall extends Alerta {
  registres: {
    licitacions: Array<{ id: string; objecte: string; adjudicatari: string | null; importAdjudicacio: string | null; importSenseIva: string | null; dataAdjudicacio: string | null; procediment: string | null; estat: string | null; url: string | null; expedient: string | null; font: string; ofertesRebudes: number | null }>;
    subvencions: Array<{ id: string; convocatoria: string | null; beneficiari: string | null; import: string | null; dataConcessio: string | null; basesUrl: string | null }>;
    convenis: Array<{ id: string; titol: string; aportacio: string | null; dataSignatura: string | null; pdfUrl: string | null }>;
    retribucions: Array<{ id: string; nom: string; any: number; carrec: string | null; importAnualBrut: string | null }>;
    actes: Array<{ id: string; titol: string | null; data: string; organ: string; pdfUrl: string | null }>;
  };
}

export interface Tasca {
  id: string;
  tipus: string;
  estat: "EN_CURS" | "OK" | "ERROR" | "CANCELLADA";
  fase: string | null;
  total: number;
  fet: number;
  errors: number;
  missatge: string | null;
  log: string[] | null;
  resultat: Record<string, unknown> | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface FontEstat {
  id: string;
  diputacioId: string;
  dataset: string;
  cursor: string | null;
  ultimIntent: string | null;
  ultimOk: string | null;
  ultimError: string | null;
  errorsConsecutius: number;
  registres: number;
  backfillComplet: boolean;
}

export interface OpcioIA {
  id: string;
  label: string;
  model: string;
  descripcio: string;
  disponible: boolean;
  motiu: string | null;
}

export interface ConfiguracioResposta {
  config: {
    iaProveidor: string;
    limitIaDiari: number;
    limitEmbeddingsDiari: number;
    autoAnalisi: boolean;
    llindarMenor: number;
    llindarMenorObres: number;
    categoriesTematiques: Array<{ id: string; label: string; paraules: string[] }>;
    updatedAt: string;
  };
  institucions: Array<{
    id: string; slug: string; nom: string; tipus: string; actiu: boolean; provincia: string | null; codiEns: string | null;
    _count: Record<string, number>;
    fontsHtml: { actes?: unknown[]; retribucions?: string[]; agendaDiba?: boolean };
    fonts: FontEstat[];
  }>;
  datasets: Array<{ id: string; label: string; font: string; url?: string }>;
  tasques: Tasca[];
  enCurs: Tasca | null;
  tipusTasca: Record<string, { label: string; descripcio: string }>;
  us: { ia: number; embeddings: number };
  pendents: { actesPerAnalitzar: number; actesSenseText: number; alertesSenseRedaccio: number };
  ia: { opcions: OpcioIA[]; efectiu: { id: string; model: string; substitut: boolean } | null; embeddings: { provider: string; model: string } };
  index: { disponible: boolean; documents: number | null; vectors: boolean; embeddingsDesats: number };
  ultimsErrors: Array<{ id: string; dataset: string; error: string | null; startedAt: string; diputacio: { nom: string; slug: string } | null }>;
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export function useInstitucions() {
  return useQuery({ queryKey: ["institucions"], queryFn: () => fetcher<{ items: InstitucioLlista[] }>("/api/institucions") });
}

export function useCercaInstitucions(qs: string, enabled = true) {
  return useQuery({
    queryKey: ["institucions-cerca", qs],
    queryFn: () => fetcher<RespostaCerca>(`/api/institucions/cerca?${qs}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useCerquesGuardades() {
  return useQuery({
    queryKey: ["institucions-cerques-guardades"],
    queryFn: () => fetcher<{ items: Array<{ id: string; nom: string; q: string; filtres: { qs?: string } | null; createdAt: string }> }>("/api/institucions/cerca/guardades"),
  });
}

export function useDesaCerca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { nom: string; q: string; filtres: string }) => envia("/api/institucions/cerca/guardades", "POST", d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["institucions-cerques-guardades"] }),
  });
}

export function useEsborraCerca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => envia(`/api/institucions/cerca/guardades/${id}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["institucions-cerques-guardades"] }),
  });
}

export function useAlertes(qs: string) {
  return useInfiniteQuery({
    queryKey: ["institucions-alertes", qs],
    queryFn: ({ pageParam }) =>
      fetcher<{ items: Alerta[]; nextCursor: string | null; total: number; facetes: { regla: Record<string, number>; severitat: Record<string, number> } }>(
        `/api/institucions/alertes?${qs}${pageParam ? `&cursor=${pageParam}` : ""}`
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useAlerta(id: string | null) {
  return useQuery({ queryKey: ["institucions-alerta", id], queryFn: () => fetcher<AlertaDetall>(`/api/institucions/alertes/${id}`), enabled: !!id });
}

export function useActualitzaAlerta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, estat }: { id: string; estat: string }) => envia(`/api/institucions/alertes/${id}`, "PATCH", { estat }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["institucions-alertes"] });
      qc.invalidateQueries({ queryKey: ["institucions-alerta", v.id] });
    },
  });
}

export function useRedactaAlerta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => envia<{ redaccioIa: string }>(`/api/institucions/alertes/${id}`, "POST"),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["institucions-alerta", id] });
      qc.invalidateQueries({ queryKey: ["institucions-alertes"] });
    },
  });
}

export interface RankingFila {
  nom: string | null;
  import: number;
  n: number;
  institucions?: string[];
}

export function useRankings(qs: string) {
  return useQuery({
    queryKey: ["institucions-rankings", qs],
    queryFn: () =>
      fetcher<{
        desDe: string;
        adjudicataris: RankingFila[];
        menors: RankingFila[];
        unaOferta: RankingFila[];
        beneficiaris: RankingFila[];
        retribucions: Array<{ id: string; nom: string; any: number; carrec: string | null; grupPolitic: string | null; importAnualBrut: number; institucio?: { slug: string; nom: string } }>;
        increments: Array<{ id: string; titol: string; entitat: string | null; import: number; dades: { pct?: number } | null; institucio?: { slug: string; nom: string } }>;
      }>(`/api/institucions/rankings?${qs}`),
  });
}

export interface FilaComparativa {
  id: string;
  slug: string;
  nom: string;
  tipus: string;
  poblacio: number | null;
  colorPrimari: string | null;
  pressupost: { any: number; total: number; perHabitant: number | null } | null;
  execucio: { any: number; liquidat: number; pct: number | null } | null;
  contractes: { n: number; import: number; pctMenors: number; unaOferta: number; concentracioTop3: number; topProveidor: { nom: string; import: number } | null };
  subvencions: { n: number; import: number; darrerAny: { any: number; import: number; n: number } | null };
  convenis: { n: number; aportacio: number };
  retribucions: { any: number | null; mitjana: number; mediana: number; nCarrecs: number; maxim: { nom: string; import: number } | null; total: number };
  deute: { any: number; deuteViu: number } | null;
  alertes: { total: number; alta: number; mitjana: number; noves: number };
  actes: { n: number; ambText: number; analitzades: number };
}

export function useComparativa(qs: string) {
  return useQuery({ queryKey: ["institucions-comparativa", qs], queryFn: () => fetcher<{ items: FilaComparativa[] }>(`/api/institucions/comparativa?${qs}`) });
}

export interface EsdevenimentCronologia {
  tipus: string;
  id: string;
  data: string;
  titol: string;
  detall: string | null;
  import: number | null;
  institucio?: { slug: string; nom: string; colorPrimari: string | null };
  ruta: string;
}

export function useCronologia(qs: string) {
  return useQuery({ queryKey: ["institucions-cronologia", qs], queryFn: () => fetcher<{ desDe: string; finsA: string; items: EsdevenimentCronologia[] }>(`/api/institucions/cronologia?${qs}`) });
}

export function useConfiguracioInstitucions() {
  return useQuery({ queryKey: ["institucions-configuracio"], queryFn: () => fetcher<ConfiguracioResposta>("/api/institucions/configuracio") });
}

export function useDesaConfiguracio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { config?: Record<string, unknown>; actives?: Record<string, boolean> }) => envia("/api/institucions/configuracio", "PUT", d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["institucions-configuracio"] });
      qc.invalidateQueries({ queryKey: ["institucions"] });
    },
  });
}

/** Tasques: es refresca cada 2 s mentre n'hi ha una en curs. */
export function useTasques() {
  return useQuery({
    queryKey: ["institucions-tasques"],
    queryFn: () => fetcher<{ enCurs: Tasca | null; recents: Tasca[] }>("/api/institucions/tasques"),
    refetchInterval: (q) => (q.state.data?.enCurs ? 2000 : 15000),
  });
}

export function useLlancaTasca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: { tipus: string; params?: Record<string, unknown> }) => envia<{ id: string }>("/api/institucions/tasques", "POST", d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["institucions-tasques"] }),
  });
}

export function useCancellaTasca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => envia(`/api/institucions/tasques/${id}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["institucions-tasques"] }),
  });
}

// ─── Per institució (pestanyes noves) ────────────────────────────────────────

export function useLlistaInstitucio<T>(slug: string, recurs: "subvencions" | "convenis" | "licitacions", qs: string) {
  return useInfiniteQuery({
    queryKey: ["institucio-llista", slug, recurs, qs],
    queryFn: ({ pageParam }) =>
      fetcher<{ items: T[]; nextCursor: string | null; total: number; importTotal?: number; aportacioTotal?: number; anys?: Array<{ any: number; import: number; n: number }>; opcions?: { procediments: string[]; tipus: string[] } }>(
        `/api/institucions/diputacions/${slug}/${recurs}?${qs}${pageParam ? `&cursor=${pageParam}` : ""}`
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useAnalitzaActa(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => envia(`/api/institucions/diputacions/${slug}/actes/${id}`, "POST"),
    onSuccess: (_d, id) => qc.invalidateQueries({ queryKey: ["diputacio-acta", slug, id] }),
  });
}
