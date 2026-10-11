"use client";

/**
 * Altaveu v2 — dades de Mitjans (paquet D): recursos, fonts (plens, Parlament,
 * Drive), pujades per trossos i estat visual d'un recurs. API: /api/altaveu/recursos/**
 * i /api/altaveu/fonts/** (docs/altaveu/v2-pla.md §12).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { recursActiu } from "@/lib/altaveu/base";
import type {
  CrearRecursInput,
  CrearRecursResponse,
  FontDriveResum,
  FontParlamentResum,
  FontPleResum,
  IniciarPujadaResponse,
  LlistaRecursosResponse,
  PujadaTrosResponse,
  RecursAccio,
  RecursDetall,
  RecursPatchInput,
  RecursResum,
} from "@/lib/altaveu/api";
import { AltaveuApiError, altaveuFetch } from "../useAltaveu";
import { errorHuma, type EstatVisual } from "../exportacions/estats";
import type { IntervencioFont, TornFont } from "./tipus";

export { AltaveuApiError, altaveuFetch };

const POLL_ACTIU = 3_000;

export const clausMitjans = {
  arrel: () => ["altaveu", "mitjans"] as const,
  llista: (f: object) => ["altaveu", "mitjans", "llista", f] as const,
  recurs: (id: string) => ["altaveu", "mitjans", "recurs", id] as const,
  fonts: (tipus: string, f: object) => ["altaveu", "mitjans", "fonts", tipus, f] as const,
};

function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

// ─── Recursos ─────────────────────────────────────────────────────────────────

export interface FiltresRecursos {
  ambit?: string;
  tipus?: "VIDEO" | "AUDIO" | "IMATGE";
  origen?: string;
  estat?: "actius" | "llestos" | "errors" | "arxivats";
  us?: "lliures" | "usats";
  q?: string;
  pleId?: string;
  /** Mitjans d'un projecte (accés pel projecte) */
  projecte?: string;
  limit?: number;
}

/** Llista de recursos amb sondeig mentre n'hi ha cap en preparació. */
export function useRecursos(f: FiltresRecursos, opcions: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: clausMitjans.llista(f),
    queryFn: () => altaveuFetch<LlistaRecursosResponse>(`/api/altaveu/recursos${qs({ ...f })}`),
    refetchInterval: (q) => (q.state.data?.recursos.some((r) => recursActiu(r.estat)) ? POLL_ACTIU : false),
    staleTime: 2_000,
    placeholderData: (prev) => prev,
    enabled: opcions.enabled ?? true,
  });
}

export function useRecurs(id: string | null, projecteId?: string | null) {
  return useQuery({
    queryKey: clausMitjans.recurs(id ?? ""),
    queryFn: () => altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(id!)}${qs({ projecte: projecteId })}`).then((r) => r.recurs),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data && recursActiu(q.state.data.estat) ? POLL_ACTIU : false),
  });
}

/** Espera (sondeig) que un recurs surti de la preparació. */
export async function esperaRecurs(id: string, opcions: { projecteId?: string | null; signal?: AbortSignal; onCanvi?: (r: RecursDetall) => void } = {}): Promise<RecursDetall> {
  for (;;) {
    if (opcions.signal?.aborted) throw new DOMException("Avortat", "AbortError");
    const { recurs } = await altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(id)}${qs({ projecte: opcions.projecteId })}`);
    opcions.onCanvi?.(recurs);
    if (!recursActiu(recurs.estat)) return recurs;
    await new Promise((r) => setTimeout(r, POLL_ACTIU));
  }
}

export function useMutacionsRecursos() {
  const qc = useQueryClient();
  const refresca = () => qc.invalidateQueries({ queryKey: clausMitjans.arrel() });
  const crear = useMutation({
    mutationFn: (input: CrearRecursInput & { nom?: string }) => altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: refresca,
  });
  const accio = useMutation({
    mutationFn: ({ id, ...a }: { id: string } & RecursAccio) => altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(id)}/accions`, { method: "POST", body: JSON.stringify(a) }),
    onSuccess: refresca,
  });
  const desar = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & RecursPatchInput) => altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: refresca,
  });
  const eliminar = useMutation({
    mutationFn: (id: string) => altaveuFetch<void>(`/api/altaveu/recursos/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: refresca,
  });
  return { crear, accio, desar, eliminar, refresca };
}

// ─── Fonts ────────────────────────────────────────────────────────────────────

export function useFontPlens(slug: string | null | undefined, q: string, enabled = true) {
  return useQuery({
    queryKey: clausMitjans.fonts("plens", { slug, q }),
    queryFn: () => altaveuFetch<{ plens: FontPleResum[] }>(`/api/altaveu/fonts/plens${qs({ slug, q })}`),
    enabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useFontPle(slug: string | null, pleId: string | null) {
  return useQuery({
    queryKey: clausMitjans.fonts("ple", { slug, pleId }),
    queryFn: () => altaveuFetch<{ ple: FontPleResum; torns: TornFont[] }>(`/api/altaveu/fonts/plens${qs({ slug, pleId })}`),
    enabled: !!slug && !!pleId,
    staleTime: 60_000,
  });
}

export function useFontParlament(q: string, enabled = true) {
  return useQuery({
    queryKey: clausMitjans.fonts("parlament", { q }),
    queryFn: () => altaveuFetch<{ videos: FontParlamentResum[] }>(`/api/altaveu/fonts/parlament${qs({ q })}`),
    enabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useFontParlamentVideo(slug: string | null, videoId: string | null) {
  return useQuery({
    queryKey: clausMitjans.fonts("parlament-video", { slug, videoId }),
    queryFn: () => altaveuFetch<{ video: FontParlamentResum; intervencions: IntervencioFont[] }>(`/api/altaveu/fonts/parlament${qs({ slug, videoId })}`),
    enabled: !!slug && !!videoId,
    staleTime: 60_000,
  });
}

export function useFontDrive(q: string, tipus?: string, enabled = true) {
  return useQuery({
    queryKey: clausMitjans.fonts("drive", { q, tipus }),
    queryFn: () => altaveuFetch<{ fitxers: FontDriveResum[] }>(`/api/altaveu/fonts/drive${qs({ q, tipus })}`),
    enabled,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
    retry: (n, err) => !(err instanceof AltaveuApiError && err.status === 403) && n < 1,
  });
}

// ─── Pujades per trossos ──────────────────────────────────────────────────────

export interface OpcionsPujada {
  espaiSlug?: string | null;
  rol?: "GRAVACIO";
  /** Nom del fitxer (blobs de MediaRecorder) */
  nom?: string;
  signal?: AbortSignal;
  /** 0-100 */
  onProgres?: (pct: number) => void;
}

/**
 * Puja un fitxer (o el blob d'una gravació) per trossos i el converteix en
 * recurs. Reintenta cada tros 3 vegades; en avortar, esborra la sessió.
 */
export async function pujaFitxer(fitxer: Blob, op: OpcionsPujada = {}): Promise<CrearRecursResponse> {
  const nom = op.nom ?? (fitxer instanceof File ? fitxer.name : `gravacio-${Date.now()}.${/mp4/.test(fitxer.type) ? "m4a" : "webm"}`);
  const { uploadId, midaTros } = await altaveuFetch<IniciarPujadaResponse>("/api/altaveu/recursos/pujades", {
    method: "POST",
    body: JSON.stringify({ nom, mida: fitxer.size, mime: fitxer.type || "", ...(op.rol ? { rol: op.rol } : {}), ...(op.espaiSlug ? { espaiSlug: op.espaiSlug } : {}) }),
  });
  const base = `/api/altaveu/recursos/pujades/${encodeURIComponent(uploadId)}`;
  try {
    let offset = 0;
    op.onProgres?.(0);
    while (offset < fitxer.size) {
      const tros = fitxer.slice(offset, Math.min(fitxer.size, offset + midaTros));
      let intent = 0;
      for (;;) {
        if (op.signal?.aborted) throw new DOMException("Avortat", "AbortError");
        try {
          const r = await altaveuFetch<PujadaTrosResponse>(`${base}?offset=${offset}`, { method: "PUT", body: tros, headers: { "Content-Type": "application/octet-stream" }, signal: op.signal });
          offset = r.rebut;
          break;
        } catch (err) {
          if (err instanceof AltaveuApiError && err.status === 409 && typeof err.body?.rebut === "number") {
            offset = err.body.rebut as number;
            break;
          }
          if (op.signal?.aborted || ++intent >= 3 || (err instanceof AltaveuApiError && err.status < 500 && err.status !== 400)) throw err;
          await new Promise((r) => setTimeout(r, 800 * intent));
        }
      }
      op.onProgres?.(Math.min(99, Math.round((offset / fitxer.size) * 100)));
    }
    const res = await altaveuFetch<CrearRecursResponse>(`${base}/completa`, { method: "POST" });
    op.onProgres?.(100);
    return res;
  } catch (err) {
    void fetch(base, { method: "DELETE" }).catch(() => null);
    throw err;
  }
}

// ─── Presentació ──────────────────────────────────────────────────────────────

const ORIGEN: Record<string, string> = {
  PLE_MUNICIPAL: "Ple",
  PLE_PARLAMENT: "Parlament",
  DRIVE: "Drive",
  PUJADA: "Pujada",
  YOUTUBE: "YouTube",
  GRAVACIO: "Gravació",
  BIBLIOTECA: "Biblioteca",
  DERIVAT: "Derivat",
};
export function etiquetaOrigen(o: string): string {
  return ORIGEN[o] ?? o;
}

const TIPUS: Record<string, string> = { VIDEO: "Vídeo", AUDIO: "Àudio", IMATGE: "Imatge" };
export function etiquetaTipus(t: string): string {
  return TIPUS[t] ?? t;
}

/** Estat visual d'un recurs (tres nivells: en curs, error, neutre). */
export function estatRecurs(r: Pick<RecursResum, "estat" | "progres" | "posicioCua" | "error" | "fase">): EstatVisual {
  const base = { error: null, detall: r.fase, destacat: false };
  switch (r.estat) {
    case "PENDENT":
      return { ...base, nivell: "curs", text: r.posicioCua ? `A la cua · ${r.posicioCua}a` : "A la cua", progres: null };
    case "DESCARREGANT":
      return { ...base, nivell: "curs", text: "Descarregant", progres: r.progres };
    case "PREPARANT":
      return { ...base, nivell: "curs", text: "Preparant", progres: r.progres };
    case "AMPLIANT":
      return { ...base, nivell: "curs", text: "Ampliant", progres: r.progres };
    case "ERROR":
      return { ...base, nivell: "error", text: "Error", progres: null, error: r.error && r.error.length < 80 ? r.error : errorHuma(r.error, "recurs"), detall: r.error };
    case "CANCELLAT":
      return { ...base, nivell: "neutre", text: "Cancel·lat", progres: null };
    case "ARXIVAT":
      return { ...base, nivell: "neutre", text: "Arxivat", progres: null };
    default:
      // LLEST: silenci (si una ampliació ha fallat, l'avís va al title)
      return { ...base, nivell: "neutre", text: r.error ? "Llest ·" : "", progres: null, error: r.error ? "no s'ha pogut ampliar" : null, detall: r.error };
  }
}

/** Missatge d'error per a un toast. */
export function missatgeError(e: unknown, def = "No s'ha pogut completar"): string {
  if (e instanceof AltaveuApiError) {
    if (e.status === 403) return e.message || "No tens permís";
    return e.message || `Error ${e.status}`;
  }
  if (e instanceof DOMException && e.name === "AbortError") return "Cancel·lat";
  return e instanceof Error && e.message ? e.message : def;
}

// ─── Afegir des d'una font (clic «+» o arrossegament) ─────────────────────────

/** On s'afegeix un recurs a l'editor: interval del recurs (temps de l'origen) i rol d'àudio suggerit. */
export interface OnAfegeix {
  /** «capcal» (clic o doble clic) o «final» (Maj+clic) */
  lloc: "capcal" | "final";
  entrada?: number;
  sortida?: number;
  rol?: "veu" | "musica" | "efectes";
}

/**
 * Converteix les dades d'un arrossegament (`application/x-altaveu-recurs`) en un
 * recurs: si porta `recursId`, el llegeix; si porta `crear` (torn de ple, del
 * Parlament o fitxer del Drive), el crea (o reutilitza) dins del projecte.
 * Per a l'editor (C) en deixar anar a la línia de temps.
 */
export async function resolDragRecurs(
  d: import("./tipus").DragRecurs,
  projecte: { id: string; espaiSlug?: string | null },
): Promise<{ recurs: RecursDetall; entrada?: number; sortida?: number }> {
  if (d.recursId) {
    const { recurs } = await altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(d.recursId)}${qs({ projecte: projecte.id })}`);
    return { recurs, entrada: d.entrada, sortida: d.sortida };
  }
  if (!d.crear) throw new Error("Arrossegament sense recurs");
  const r = await altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", {
    method: "POST",
    body: JSON.stringify({ origen: d.crear, projecteId: projecte.id, ...(projecte.espaiSlug && d.crear.tipus !== "PLE_PARLAMENT" ? { espaiSlug: projecte.espaiSlug } : {}) }),
  });
  return { recurs: r.recurs, entrada: d.entrada, sortida: d.sortida };
}

/** Llegeix les dades d'arrossegament d'un DragEvent (null si no és un recurs d'Altaveu). */
export function llegeixDragRecurs(dt: DataTransfer | null): import("./tipus").DragRecurs | null {
  if (!dt) return null;
  try {
    const raw = dt.getData("application/x-altaveu-recurs");
    return raw ? (JSON.parse(raw) as import("./tipus").DragRecurs) : null;
  } catch {
    return null;
  }
}
