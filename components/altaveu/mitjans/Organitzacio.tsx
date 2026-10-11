"use client";

/**
 * Altaveu v3 (F7, P6) — ORGANITZACIÓ de la biblioteca de mitjans: carpetes
 * (jeràrquiques), col·leccions (agrupacions lliures) i etiquetes.
 * API: GET|POST /api/altaveu/carpetes, PATCH|DELETE /api/altaveu/carpetes/[id],
 * PATCH /api/altaveu/recursos/[id] { etiquetes, carpetes }.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Folder, FolderPlus, Library, Tag, X } from "lucide-react";
import type { CarpetaResum } from "@/lib/altaveu/api";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import { altaveuFetch } from "./api";

export interface Organitzacio {
  carpetes: CarpetaResum[];
  recursos: Record<string, { etiquetes: string[]; carpetes: string[] }>;
  etiquetes: Array<{ nom: string; n: number }>;
}

const BUIDA: Organitzacio = { carpetes: [], recursos: {}, etiquetes: [] };

export function useOrganitzacio(espaiSlug: string | null) {
  const [org, setOrg] = useState<Organitzacio>(BUIDA);
  const [error, setError] = useState<string | null>(null);
  const recarrega = useCallback(async () => {
    try {
      setOrg(await altaveuFetch<Organitzacio>(`/api/altaveu/carpetes${espaiSlug ? `?espai=${encodeURIComponent(espaiSlug)}` : ""}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'han pogut carregar les carpetes");
    }
  }, [espaiSlug]);
  useEffect(() => {
    void recarrega();
  }, [recarrega]);
  const creaCarpeta = async (nom: string, tipus: "CARPETA" | "COLLECCIO", pareId: string | null) => {
    await altaveuFetch("/api/altaveu/carpetes", { method: "POST", body: JSON.stringify({ nom, tipus, pareId, ...(espaiSlug ? { espai: espaiSlug, visibilitat: "ESPAI" } : {}) }) });
    await recarrega();
  };
  const eliminaCarpeta = async (id: string) => {
    await altaveuFetch(`/api/altaveu/carpetes/${encodeURIComponent(id)}`, { method: "DELETE" });
    await recarrega();
  };
  const afegeixA = async (carpetaId: string, recursos: string[]) => {
    await altaveuFetch(`/api/altaveu/carpetes/${encodeURIComponent(carpetaId)}`, { method: "PATCH", body: JSON.stringify({ afegeix: recursos }) });
    await recarrega();
  };
  const desaRecurs = async (id: string, d: { etiquetes?: string[]; carpetes?: string[] }) => {
    await altaveuFetch(`/api/altaveu/recursos/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(d) });
    await recarrega();
  };
  return { org, error, recarrega, creaCarpeta, eliminaCarpeta, afegeixA, desaRecurs };
}

export interface FiltreOrganitzacio {
  carpeta: string | null;
  etiqueta: string | null;
}

/** Ids de les carpetes descendents (incloent-hi la mateixa) */
export function descendents(carpetes: CarpetaResum[], id: string): Set<string> {
  const out = new Set([id]);
  let canvi = true;
  while (canvi) {
    canvi = false;
    for (const c of carpetes) {
      if (c.pareId && out.has(c.pareId) && !out.has(c.id)) {
        out.add(c.id);
        canvi = true;
      }
    }
  }
  return out;
}

/** El recurs passa el filtre de carpeta/col·lecció i etiqueta */
export function passaFiltre(org: Organitzacio, recursId: string, f: FiltreOrganitzacio): boolean {
  const r = org.recursos[recursId];
  if (f.etiqueta && !r?.etiquetes.some((t) => t.toLocaleLowerCase("ca") === f.etiqueta!.toLocaleLowerCase("ca"))) return false;
  if (f.carpeta) {
    const ids = descendents(org.carpetes, f.carpeta);
    if (!r?.carpetes.some((c) => ids.has(c))) return false;
  }
  return true;
}

const chip = (actiu: boolean) => `h-[28px] px-10 inline-flex items-center gap-6 rounded-full border text-[12px] ${actiu ? "bg-brand text-white border-brand" : "border-border text-text-secondary hover:border-slate-300"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`;

export function BarraOrganitzacio({ org, filtre, onFiltre, onCrea, onElimina, pot }: { org: Organitzacio; filtre: FiltreOrganitzacio; onFiltre: (f: FiltreOrganitzacio) => void; onCrea: (nom: string, tipus: "CARPETA" | "COLLECCIO", pareId: string | null) => Promise<void>; onElimina: (id: string) => Promise<void>; pot: boolean }) {
  const [creant, setCreant] = useState<"CARPETA" | "COLLECCIO" | null>(null);
  const [nom, setNom] = useState("");
  const arrel = org.carpetes.filter((c) => c.tipus === "CARPETA" && (!c.pareId || !org.carpetes.some((x) => x.id === c.pareId)));
  const sub = (id: string) => org.carpetes.filter((c) => c.pareId === id);
  const actual = org.carpetes.find((c) => c.id === filtre.carpeta);
  const camí = useMemo(() => {
    const out: CarpetaResum[] = [];
    let c = actual;
    for (let i = 0; c && i < 20; i++) {
      out.unshift(c);
      c = org.carpetes.find((x) => x.id === c!.pareId);
    }
    return out;
  }, [actual, org.carpetes]);
  const fills = filtre.carpeta ? sub(filtre.carpeta) : arrel;
  const colleccions = org.carpetes.filter((c) => c.tipus === "COLLECCIO");
  return (
    <div className="space-y-8">
      <nav aria-label="Carpetes" className="flex flex-wrap items-center gap-6">
        <button type="button" className={chip(!filtre.carpeta)} onClick={() => onFiltre({ ...filtre, carpeta: null })}>
          Tots
        </button>
        {camí.map((c) => (
          <button key={c.id} type="button" aria-current={c.id === filtre.carpeta ? "page" : undefined} className={chip(c.id === filtre.carpeta)} onClick={() => onFiltre({ ...filtre, carpeta: c.id })}>
            {c.tipus === "COLLECCIO" ? <Library size={12} aria-hidden /> : <Folder size={12} aria-hidden />} {c.nom}
          </button>
        ))}
        {fills.map((c) => (
          <button key={c.id} type="button" className={chip(false)} onClick={() => onFiltre({ ...filtre, carpeta: c.id })} title={`${c.recursos} mitjans`}>
            <Folder size={12} aria-hidden /> {c.nom} <span className="font-mono text-[11px] opacity-70">{c.recursos}</span>
          </button>
        ))}
        {!filtre.carpeta &&
          colleccions.map((c) => (
            <button key={c.id} type="button" className={chip(false)} onClick={() => onFiltre({ ...filtre, carpeta: c.id })} title="Col·lecció">
              <Library size={12} aria-hidden /> {c.nom} <span className="font-mono text-[11px] opacity-70">{c.recursos}</span>
            </button>
          ))}
        {pot && (
          <>
            <button type="button" className={chip(false)} onClick={() => setCreant("CARPETA")}>
              <FolderPlus size={12} aria-hidden /> {filtre.carpeta && actual?.tipus === "CARPETA" ? "Subcarpeta" : "Carpeta"}
            </button>
            {!filtre.carpeta && (
              <button type="button" className={chip(false)} onClick={() => setCreant("COLLECCIO")}>
                <Library size={12} aria-hidden /> Col·lecció
              </button>
            )}
            {actual?.editable && (
              <button type="button" className={chip(false)} onClick={() => onElimina(actual.id).then(() => onFiltre({ ...filtre, carpeta: actual.pareId }))} title="Elimina la carpeta (els mitjans no s'esborren)">
                <X size={12} aria-hidden /> Elimina «{actual.nom}»
              </button>
            )}
          </>
        )}
      </nav>
      {org.etiquetes.length > 0 && (
        <div className="flex flex-wrap items-center gap-6" role="group" aria-label="Etiquetes">
          <Tag size={12} className="text-text-tertiary" aria-hidden />
          {org.etiquetes.slice(0, 24).map((t) => (
            <button key={t.nom} type="button" aria-pressed={filtre.etiqueta === t.nom} className={chip(filtre.etiqueta === t.nom)} onClick={() => onFiltre({ ...filtre, etiqueta: filtre.etiqueta === t.nom ? null : t.nom })}>
              {t.nom} <span className="font-mono text-[11px] opacity-70">{t.n}</span>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!creant} onClose={() => setCreant(null)} title={creant === "COLLECCIO" ? "Col·lecció nova" : "Carpeta nova"} width={400}>
        <form
          className="space-y-12"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!nom.trim() || !creant) return;
            void onCrea(nom.trim(), creant, creant === "CARPETA" && actual?.tipus === "CARPETA" ? actual.id : null).then(() => {
              setNom("");
              setCreant(null);
            });
          }}
        >
          <input autoFocus value={nom} onChange={(ev) => setNom(ev.target.value)} maxLength={80} placeholder={creant === "COLLECCIO" ? "P. ex. «Millors moments del mandat»" : "P. ex. «Plens 2026»"} aria-label="Nom" className="w-full h-[32px] px-8 rounded-small border border-border text-[13px] focus:outline-none focus:border-brand/60" />
          <div className="flex justify-end">
            <ActionButton type="submit" size="bar">
              Crea
            </ActionButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/** Editor d'etiquetes i carpetes d'un o més mitjans */
export function EditorOrganitzacio({ ids, org, onTanca, onDesa, onAfegeixA }: { ids: string[]; org: Organitzacio; onTanca: () => void; onDesa: (id: string, d: { etiquetes?: string[]; carpetes?: string[] }) => Promise<void>; onAfegeixA: (carpetaId: string, ids: string[]) => Promise<void> }) {
  const un = ids.length === 1 ? org.recursos[ids[0]] : null;
  const [etiquetes, setEtiquetes] = useState<string>(un ? un.etiquetes.join(", ") : "");
  const [carpetes, setCarpetes] = useState<Set<string>>(new Set(un?.carpetes ?? []));
  const [desant, setDesant] = useState(false);
  const editables = org.carpetes.filter((c) => c.editable);
  const desa = async () => {
    setDesant(true);
    try {
      const ets = etiquetes.split(",").map((x) => x.trim()).filter(Boolean);
      if (ids.length === 1) await onDesa(ids[0], { etiquetes: ets, carpetes: Array.from(carpetes) });
      else {
        // En bloc: afegeix etiquetes i carpetes (no en treu)
        for (const id of ids) {
          const actuals = org.recursos[id]?.etiquetes ?? [];
          if (ets.length) await onDesa(id, { etiquetes: Array.from(new Set([...actuals, ...ets])) });
        }
        for (const c of Array.from(carpetes)) await onAfegeixA(c, ids);
      }
      onTanca();
    } finally {
      setDesant(false);
    }
  };
  return (
    <Modal open onClose={onTanca} title={ids.length === 1 ? "Etiquetes i carpetes" : `Organitza ${ids.length} mitjans`} width={440}>
      <div className="space-y-12 text-[13px]">
        <label className="block">
          <span className="text-[12px] text-text-secondary">Etiquetes (separades per comes)</span>
          <input value={etiquetes} onChange={(ev) => setEtiquetes(ev.target.value)} list="altaveu-etiquetes" placeholder="pressupost, mobilitat, ple de març" className="mt-4 w-full h-[32px] px-8 rounded-small border border-border focus:outline-none focus:border-brand/60" />
          <datalist id="altaveu-etiquetes">
            {org.etiquetes.map((t) => (
              <option key={t.nom} value={t.nom} />
            ))}
          </datalist>
        </label>
        {editables.length > 0 && (
          <fieldset>
            <legend className="text-[12px] text-text-secondary pb-4">Carpetes i col·leccions</legend>
            <ul className="max-h-[200px] overflow-y-auto space-y-2">
              {editables.map((c) => (
                <li key={c.id}>
                  <label className="flex items-center gap-6">
                    <input type="checkbox" checked={carpetes.has(c.id)} onChange={(ev) => setCarpetes((s) => { const n = new Set(s); if (ev.target.checked) n.add(c.id); else n.delete(c.id); return n; })} />
                    {c.tipus === "COLLECCIO" ? <Library size={12} aria-hidden /> : <Folder size={12} aria-hidden />} {c.nom}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <div className="flex justify-end gap-8">
          <ActionButton variant="ghost" size="bar" onClick={onTanca}>
            Cancel·la
          </ActionButton>
          <ActionButton size="bar" loading={desant} onClick={desa}>
            Desa
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
