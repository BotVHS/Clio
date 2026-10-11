"use client";

/**
 * «Afegeix al projecte…» (docs/altaveu/v2-pla.md §11.4): afegeix un o més torns
 * d'un ple com a clips al final de la pista principal d'un projecte existent
 * del mateix espai. Crea (o reutilitza) el tros de ple dins del projecte i desa
 * l'edició amb la revisió actual.
 */

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import type { CrearRecursResponse, DesarProjecteResponse, LlistaProjectesResponse, ProjecteDetall } from "@/lib/altaveu/api";
import { nouClipVideo, pistaPrincipal } from "@/lib/altaveu/edicio";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { AltaveuApiError, altaveuFetch } from "@/components/altaveu/useAltaveu";
import { durClip } from "./utils";

export interface TallAfegir {
  inici: number;
  fi: number;
}

export function AfegeixAProjecte({
  slug,
  pleId,
  talls,
  onFet,
  onClose,
}: {
  slug: string;
  pleId: string;
  talls: TallAfegir[];
  /** Projecte on s'ha afegit (per oferir «Obre») */
  onFet: (projecte: { id: string; titol: string }) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQd(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const [afegint, setAfegint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const llista = useQuery({
    queryKey: ["altaveu", "projectes", "afegeix", slug, qd],
    queryFn: () => altaveuFetch<LlistaProjectesResponse>(`/api/altaveu/projectes?ambit=${encodeURIComponent(`mun:${slug}`)}&limit=30${qd ? `&q=${encodeURIComponent(qd)}` : ""}`),
    placeholderData: (prev) => prev,
  });

  async function afegeix(projecteId: string, titol: string) {
    setAfegint(projecteId);
    setError(null);
    try {
      const recursos: Array<{ id: string; t: TallAfegir }> = [];
      for (const t of talls) {
        const r = await altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", {
          method: "POST",
          body: JSON.stringify({ origen: { tipus: "PLE_MUNICIPAL", slug, pleId, inici: t.inici, fi: t.fi }, projecteId }),
        });
        recursos.push({ id: r.recurs.id, t });
      }
      // Desa amb la revisió actual (un reintent si algú altre ha desat alhora)
      for (let intent = 0; intent < 2; intent++) {
        const p = await altaveuFetch<ProjecteDetall>(`/api/altaveu/projectes/${encodeURIComponent(projecteId)}`);
        const edicio = JSON.parse(JSON.stringify(p.edicio)) as ProjecteDetall["edicio"];
        const principal = pistaPrincipal(edicio);
        if (!principal) throw new Error("El projecte no té pista principal");
        let inici = duradaProjecte(edicio);
        for (const r of recursos) {
          principal.clips.push(nouClipVideo(r.id, r.t.inici, r.t.fi, { inici }));
          inici += r.t.fi - r.t.inici;
        }
        try {
          await altaveuFetch<DesarProjecteResponse>(`/api/altaveu/projectes/${encodeURIComponent(projecteId)}`, { method: "PATCH", body: JSON.stringify({ revisio: p.revisio, edicio }) });
          break;
        } catch (e) {
          if (!(e instanceof AltaveuApiError && e.status === 409) || intent) throw e;
        }
      }
      onFet({ id: projecteId, titol });
      onClose();
    } catch (e) {
      setError(e instanceof AltaveuApiError && e.body?.codi === "AMBIT_INCOMPATIBLE" ? "Aquest projecte és d'un altre municipi" : e instanceof Error ? e.message : "No s'ha pogut afegir");
    } finally {
      setAfegint(null);
    }
  }

  const projectes = (llista.data?.projectes ?? []).filter((p) => p.rol !== "LECTOR");
  return (
    <Modal open onClose={onClose} title={talls.length === 1 ? "Afegeix al projecte" : `Afegeix ${talls.length} torns al projecte`} width={460}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca projectes" className="w-full" />
      {error && (
        <p role="alert" className="mt-8 text-[12px] text-red-700">
          {error}
        </p>
      )}
      <div className="mt-8 max-h-[50vh] overflow-y-auto border border-border rounded-small">
        {llista.isLoading ? (
          <p className="px-12 py-12 text-[12px] text-text-secondary">Carregant…</p>
        ) : !projectes.length ? (
          <p className="px-12 py-12 text-[12px] text-text-secondary">{qd ? "Cap projecte amb aquest text." : "Encara no hi ha projectes en aquest espai."}</p>
        ) : (
          <ul className="divide-y divide-border">
            {projectes.map((p) => (
              <li key={p.id} className="flex items-center gap-10 px-12 min-h-[44px]">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[13px] text-text-primary">{p.titol}</span>
                  <span className="block font-mono tabular-nums text-[11px] text-text-tertiary">{durClip(p.duradaSegons)}</span>
                </span>
                <ActionButton variant="secondary" size="sm" loading={afegint === p.id} disabled={!!afegint} onClick={() => afegeix(p.id, p.titol)}>
                  Afegeix
                </ActionButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
