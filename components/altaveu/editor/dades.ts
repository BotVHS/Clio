/**
 * Accés a dades de l'editor darrere d'una interfície del contracte
 * (lib/altaveu/api.ts). Implementació real contra `/api/altaveu/**` (paquets
 * A, B i D) i, en desenvolupament amb `?mock=1`, un adaptador fals que llegeix
 * les fixtures (dades-mock.ts).
 */

import type {
  CrearExportacionsInput,
  CrearExportacionsResponse,
  CrearRecursInput,
  CrearRecursResponse,
  DesarProjecteInput,
  DesarProjecteResponse,
  ExportacionsResponse,
  FotogramaInput,
  IniciarPujadaInput,
  IniciarPujadaResponse,
  MediaTipus,
  PrevisualitzacioInput,
  PrevisualitzacioResponse,
  ProjecteDetall,
  RecursDetall,
} from "@/lib/altaveu/api";
import type { SpriteMeta } from "@/lib/altaveu/base";
import { AltaveuApiError, altaveuFetch } from "../useAltaveu";

export { AltaveuApiError };

/** Ona d'un recurs (temps del fitxer: pics[i] cobreix [i/hz, (i+1)/hz)) */
export interface Ona {
  hz: number;
  pics: number[];
}

export interface FontDades {
  readonly mode: "api" | "mock";
  carrega(id: string): Promise<ProjecteDetall>;
  desa(id: string, input: DesarProjecteInput): Promise<DesarProjecteResponse>;
  exporta(id: string, input: CrearExportacionsInput): Promise<CrearExportacionsResponse>;
  exportacions(id: string): Promise<ExportacionsResponse>;
  previsualitzacio(id: string, input: PrevisualitzacioInput): Promise<PrevisualitzacioResponse>;
  /** PNG del fotograma renderitzat pel servidor (fotograma de comprovació) */
  fotograma(id: string, input: FotogramaInput): Promise<Blob>;
  recurs(id: string, projecteId: string): Promise<RecursDetall>;
  creaRecurs(input: CrearRecursInput): Promise<CrearRecursResponse>;
  /** Puja un blob (gravació de veu) per trossos i el converteix en recurs */
  pujaGravacio(blob: Blob, opcions: { nom: string; espaiSlug?: string | null; projecteId: string }, onProgres?: (f: number) => void): Promise<RecursDetall>;
  /** URL d'un mitjà d'un recurs (o null si no n'hi ha) */
  urlMedia(r: RecursDetall, tipus: MediaTipus): string | null;
  ona(r: RecursDetall): Promise<Ona | null>;
  sprite(r: RecursDetall): { url: string; meta: SpriteMeta } | null;
}

const enc = encodeURIComponent;

/** Adaptador real (API d'Altaveu) */
export function dadesApi(): FontDades {
  const ones = new Map<string, Promise<Ona | null>>();
  return {
    mode: "api",
    carrega: (id) => altaveuFetch<ProjecteDetall>(`/api/altaveu/projectes/${enc(id)}`),
    desa: (id, input) => altaveuFetch<DesarProjecteResponse>(`/api/altaveu/projectes/${enc(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
    exporta: (id, input) => altaveuFetch<CrearExportacionsResponse>(`/api/altaveu/projectes/${enc(id)}/exportacions`, { method: "POST", body: JSON.stringify(input) }),
    exportacions: (id) => altaveuFetch<ExportacionsResponse>(`/api/altaveu/projectes/${enc(id)}/exportacions`),
    previsualitzacio: (id, input) => altaveuFetch<PrevisualitzacioResponse>(`/api/altaveu/projectes/${enc(id)}/previsualitzacio`, { method: "POST", body: JSON.stringify(input) }),
    fotograma: async (id, input) => {
      const r = await fetch(`/api/altaveu/projectes/${enc(id)}/fotograma`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      if (!r.ok) throw new AltaveuApiError(r.status === 429 ? "El servidor està ocupat. Torna-ho a provar d'aquí a uns segons." : `Error ${r.status}`, r.status);
      return r.blob();
    },
    recurs: async (id, projecteId) => (await altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${enc(id)}?projecte=${enc(projecteId)}`)).recurs,
    creaRecurs: (input) => altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", { method: "POST", body: JSON.stringify(input) }),
    pujaGravacio: async (blob, op, onProgres) => {
      const inici: IniciarPujadaInput = { nom: op.nom, mida: blob.size, mime: blob.type || "audio/webm", rol: "GRAVACIO", ...(op.espaiSlug ? { espaiSlug: op.espaiSlug } : {}) };
      const { uploadId, midaTros } = await altaveuFetch<IniciarPujadaResponse>("/api/altaveu/recursos/pujades", { method: "POST", body: JSON.stringify(inici) });
      const tros = Math.max(256 * 1024, midaTros || 4 * 1024 * 1024);
      for (let offset = 0; offset < blob.size; offset += tros) {
        const part = blob.slice(offset, offset + tros);
        const r = await fetch(`/api/altaveu/recursos/pujades/${enc(uploadId)}?offset=${offset}`, { method: "PUT", body: part, headers: { "Content-Type": "application/octet-stream" } });
        if (!r.ok) throw new AltaveuApiError(`Error ${r.status}`, r.status);
        onProgres?.(Math.min(1, (offset + part.size) / blob.size));
      }
      const { recurs } = await altaveuFetch<CrearRecursResponse>(`/api/altaveu/recursos/pujades/${enc(uploadId)}/completa`, { method: "POST", body: JSON.stringify({ projecteId: op.projecteId }) });
      return recurs;
    },
    urlMedia: (r, tipus) => r.urls[tipus] ?? null,
    ona: (r) => {
      const url = r.urls.ona;
      if (!url) return Promise.resolve(null);
      const clau = `${url}#${r.fitxerRevisio}`;
      let p = ones.get(clau);
      if (!p) {
        p = fetch(url, { credentials: "same-origin" })
          .then((x) => (x.ok ? x.json() : null))
          .then((d: Ona | null) => (d && Array.isArray(d.pics) ? d : null))
          .catch(() => null);
        ones.set(clau, p);
      }
      return p;
    },
    sprite: (r) => (r.urls.sprite && r.spriteMeta ? { url: r.urls.sprite, meta: r.spriteMeta } : null),
  };
}

/** Adaptador segons l'entorn: `?mock=1` només en desenvolupament */
export async function triaDades(mock: boolean): Promise<FontDades> {
  if (mock && process.env.NODE_ENV !== "production") {
    const m = await import("./dades-mock");
    return m.dadesMock();
  }
  return dadesApi();
}
