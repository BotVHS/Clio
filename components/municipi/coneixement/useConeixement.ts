"use client";

/**
 * Base de Coneixement del municipi — consultes i mutacions (react-query).
 * Contracte: lib/municipi-coneixement-api.ts.
 */

import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PreparacioApiError, prepFetch } from "@/components/municipi/preparacio/usePreparacio";
import type {
  ExtraccioMocio,
  FacetesMocions,
  FacetesTextos,
  GrupMunicipi,
  MocioArxiu,
  MocioArxiuDetall,
  MocioArxiuInput,
  ResumConeixement,
  TextConeixement,
  TextConeixementDetall,
  TextConeixementInput,
} from "@/lib/municipi-coneixement-api";

export function conKey(slug: string, ...rest: unknown[]) {
  return ["municipi-coneixement", slug, ...rest] as const;
}

/** Construeix una query string ometent els valors buits */
export function qs(params: Record<string, string | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

const noReintentis = (n: number, e: unknown) => !(e instanceof PreparacioApiError && (e.status === 404 || e.status === 403)) && n < 2;

export const EXTENSIONS_CONEIXEMENT = [".pdf", ".docx", ".txt", ".md"];
export const MAX_BYTES_CONEIXEMENT = 25 * 1024 * 1024;

/** Valida un fitxer abans de pujar-lo: retorna el motiu del rebuig o null */
export function validaFitxer(f: File): string | null {
  const ext = f.name.toLowerCase().slice(f.name.lastIndexOf("."));
  if (!EXTENSIONS_CONEIXEMENT.includes(ext)) return "Format no admès (PDF, DOCX, TXT o MD)";
  if (f.size > MAX_BYTES_CONEIXEMENT) return "Supera 25 MB";
  return null;
}

export function urlFitxerText(apiBase: string, id: string) {
  return `${apiBase}/coneixement/textos/${encodeURIComponent(id)}/fitxer`;
}
export function urlFitxerMocio(apiBase: string, id: string) {
  return `${apiBase}/coneixement/mocions/${encodeURIComponent(id)}/fitxer`;
}

// ─── Resum ───────────────────────────────────────────────────────────────────

export function useResumConeixement(enabled = true) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conKey(slug, "resum"),
    queryFn: () => prepFetch<ResumConeixement>(`${apiBase}/coneixement/resum`),
    staleTime: 30_000,
    enabled,
  });
}

// ─── Textos ──────────────────────────────────────────────────────────────────

export interface FiltresTextos {
  q?: string;
  tipus?: string;
  tema?: string;
  etiqueta?: string;
}

export function useTextos(f: FiltresTextos, enabled = true) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conKey(slug, "textos", f),
    queryFn: () =>
      prepFetch<{ items: TextConeixement[]; facetes: FacetesTextos }>(
        `${apiBase}/coneixement/textos${qs({ q: f.q?.trim(), tipus: f.tipus, tema: f.tema, etiqueta: f.etiqueta })}`
      ),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled,
  });
}

export function useText(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conKey(slug, "text", id),
    queryFn: () => prepFetch<TextConeixementDetall>(`${apiBase}/coneixement/textos/${encodeURIComponent(id)}`),
    retry: noReintentis,
    staleTime: 15_000,
  });
}

function useInvalidaConeixement() {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return (seccio: "textos" | "mocions") => {
    void qc.invalidateQueries({ queryKey: conKey(slug, seccio) });
    void qc.invalidateQueries({ queryKey: conKey(slug, "resum") });
  };
}

/** Adjunta (o substitueix) el fitxer original d'un text existent. */
export function useAdjuntaOriginalText(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (d: { file: File; substituirText: boolean }) => {
      const fd = new FormData();
      fd.append("fitxer", d.file);
      if (d.substituirText) fd.append("substituirText", "1");
      return prepFetch<{ nomFitxer: string; mida: number; substituit: boolean; textSubstituit: boolean }>(urlFitxerText(apiBase, id), { method: "POST", body: fd });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: conKey(slug, "text", id) });
      invalida("textos");
    },
  });
}

export function useCreaText() {
  const { apiBase } = useMunicipi();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (d: { file?: File | null; dades: TextConeixementInput }) => {
      if (d.file) {
        const fd = new FormData();
        fd.set("file", d.file);
        const m = d.dades;
        if (m.titol) fd.set("titol", m.titol);
        if (m.tipus) fd.set("tipus", m.tipus);
        if (m.tema) fd.set("tema", m.tema);
        if (m.etiquetes?.length) fd.set("etiquetes", m.etiquetes.join(","));
        if (m.descripcio) fd.set("descripcio", m.descripcio);
        if (m.font) fd.set("font", m.font);
        if (m.data) fd.set("data", m.data);
        return prepFetch<TextConeixementDetall>(`${apiBase}/coneixement/textos`, { method: "POST", body: fd });
      }
      return prepFetch<TextConeixementDetall>(`${apiBase}/coneixement/textos`, { method: "POST", body: JSON.stringify(d.dades) });
    },
    onSuccess: () => invalida("textos"),
  });
}

export function usePatchText(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (patch: Partial<TextConeixementInput>) =>
      prepFetch<TextConeixementDetall>(`${apiBase}/coneixement/textos/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (t) => {
      qc.setQueryData(conKey(slug, "text", id), t);
      invalida("textos");
    },
  });
}

export function useEsborraText() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (id: string) => prepFetch<{ ok: true }>(`${apiBase}/coneixement/textos/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: conKey(slug, "text", id) });
      invalida("textos");
    },
  });
}

// ─── Mocions (arxiu) ─────────────────────────────────────────────────────────

export interface FiltresMocions {
  q?: string;
  grupId?: string;
  presentant?: string;
  tema?: string;
  tipus?: string;
  resultat?: string;
  origen?: string;
  desde?: string;
  fins?: string;
}

export interface LlistaMocionsArxiu {
  items: MocioArxiu[];
  facetes: FacetesMocions;
  grups: GrupMunicipi[];
}

export function useMocionsArxiu(f: FiltresMocions, enabled = true) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conKey(slug, "mocions", f),
    queryFn: async () => {
      const r = await prepFetch<Partial<LlistaMocionsArxiu> & { items: MocioArxiu[] }>(
        `${apiBase}/coneixement/mocions${qs({ ...f, q: f.q?.trim() })}`
      );
      // Tolerant: si el backend encara no envia `grups` o alguna faceta
      return {
        items: r.items ?? [],
        grups: r.grups ?? [],
        facetes: {
          temes: r.facetes?.temes ?? [],
          presentants: r.facetes?.presentants ?? [],
          etiquetes: r.facetes?.etiquetes ?? [],
          perResultat: r.facetes?.perResultat ?? {},
          perOrigen: r.facetes?.perOrigen ?? {},
          anys: r.facetes?.anys ?? [],
        },
      } satisfies LlistaMocionsArxiu;
    },
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled,
  });
}

export function useMocioArxiu(id: string | null) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: conKey(slug, "mocio", id),
    queryFn: () => prepFetch<MocioArxiuDetall>(`${apiBase}/coneixement/mocions/${encodeURIComponent(id ?? "")}`),
    enabled: !!id,
    retry: noReintentis,
    staleTime: 15_000,
  });
}

/**
 * Alta d'una moció a l'arxiu. Amb fitxer: POST multipart (fitxer + camps
 * escalars; `acords` i `votacio` en JSON) i, tot seguit, un PATCH JSON amb la
 * resta de camps estructurats perquè no depenguin de com el servidor llegeix
 * el multipart.
 */
export function useCreaMocioArxiu() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: async (d: { file?: File | null; dades: MocioArxiuInput }) => {
      if (!d.file) {
        return prepFetch<MocioArxiuDetall>(`${apiBase}/coneixement/mocions`, { method: "POST", body: JSON.stringify(d.dades) });
      }
      const { text, ...resta } = d.dades;
      const fd = new FormData();
      fd.set("file", d.file);
      for (const [k, v] of Object.entries(resta)) {
        if (v == null || v === "") continue;
        if (k === "acords" || k === "votacio") fd.set(k, JSON.stringify(v));
        else if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fd.set(k, String(v));
      }
      if (text?.trim()) fd.set("text", text);
      const creada = await prepFetch<MocioArxiuDetall>(`${apiBase}/coneixement/mocions`, { method: "POST", body: fd });
      const complexos: Partial<MocioArxiuInput> = {
        adherits: resta.adherits,
        etiquetes: resta.etiquetes,
        esmenes: resta.esmenes,
        posicionsGrups: resta.posicionsGrups,
        acords: resta.acords,
        votacio: resta.votacio,
      };
      return prepFetch<MocioArxiuDetall>(`${apiBase}/coneixement/mocions/${encodeURIComponent(creada.id)}`, {
        method: "PATCH",
        body: JSON.stringify(complexos),
      });
    },
    onSuccess: (m) => {
      qc.setQueryData(conKey(slug, "mocio", m.id), m);
      invalida("mocions");
    },
  });
}

export function usePatchMocioArxiu(id: string) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (patch: Partial<MocioArxiuInput>) =>
      prepFetch<MocioArxiuDetall>(`${apiBase}/coneixement/mocions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (m) => {
      qc.setQueryData(conKey(slug, "mocio", id), m);
      invalida("mocions");
    },
  });
}

export function useEsborraMocioArxiu() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const invalida = useInvalidaConeixement();
  return useMutation({
    mutationFn: (id: string) => prepFetch<{ ok: true }>(`${apiBase}/coneixement/mocions/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: conKey(slug, "mocio", id) });
      invalida("mocions");
    },
  });
}

/** Proposta de metadades (IA o heurística) a partir d'un fitxer o d'un text. No desa res. */
export function useExtreuMocio() {
  const { apiBase } = useMunicipi();
  return useMutation({
    mutationFn: (d: { file: File } | { text: string }) => {
      if ("file" in d) {
        const fd = new FormData();
        fd.set("file", d.file);
        return prepFetch<ExtraccioMocio>(`${apiBase}/coneixement/mocions/extreure`, { method: "POST", body: fd });
      }
      return prepFetch<ExtraccioMocio>(`${apiBase}/coneixement/mocions/extreure`, { method: "POST", body: JSON.stringify({ text: d.text }) });
    },
  });
}
