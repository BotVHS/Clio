"use client";

/**
 * G3 · Enllaços de revisió d'UNA exportació: crear (caducitat en dies,
 * comentaris sí/no), copiar l'enllaç (només es mostra en crear-lo) i revocar.
 * L'enllaç només dona accés a aquest vídeo (vegeu app/share/altaveu/[token]).
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EnllacRevisioResum } from "@/lib/altaveu/api-v3";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { altaveuFetch } from "../useAltaveu";

const enc = encodeURIComponent;

export function DialegEnllacosRevisio({ exportId, titol, onTanca }: { exportId: string; titol: string; onTanca: () => void }) {
  const qc = useQueryClient();
  const { success, error: toastError } = useToast();
  const clau = ["altaveu", "p7", "enllacos", exportId];
  const q = useQuery({ queryKey: clau, queryFn: () => altaveuFetch<{ enllacos: EnllacRevisioResum[] }>(`/api/altaveu/exportacions/${enc(exportId)}/enllacos`).then((d) => d.enllacos) });
  const [dies, setDies] = useState(7);
  const [comentaris, setComentaris] = useState(true);
  const [nom, setNom] = useState("");
  const [nou, setNou] = useState<string | null>(null);
  const crea = useMutation({
    mutationFn: () => altaveuFetch<{ enllac: EnllacRevisioResum }>(`/api/altaveu/exportacions/${enc(exportId)}/enllacos`, { method: "POST", body: JSON.stringify({ dies, permetComentaris: comentaris, nom: nom.trim() || undefined }) }),
    onSuccess: (d) => {
      setNou(d.enllac.url ? `${window.location.origin}${d.enllac.url}` : null);
      setNom("");
      void qc.invalidateQueries({ queryKey: clau });
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut crear l'enllaç"),
  });
  const revoca = useMutation({
    mutationFn: (id: string) => altaveuFetch(`/api/altaveu/exportacions/${enc(exportId)}/enllacos/${enc(id)}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: clau }),
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut revocar"),
  });
  const copia = async (u: string) => {
    try {
      await navigator.clipboard.writeText(u);
      success("Enllaç copiat");
    } catch {
      toastError("No s'ha pogut copiar");
    }
  };
  const ara = Date.now();
  const cls = "h-[32px] rounded-small border border-border bg-surface px-8 text-[12px]";
  return (
    <Modal open onClose={onTanca} title="Enllaços de revisió" subtitle={titol} width={520}>
      <div className="space-y-16">
        <div className="space-y-8">
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-8">
            <label className="space-y-4">
              <span className="block text-[12px] text-text-secondary">Per a qui (opcional)</span>
              <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} className={`${cls} w-full`} />
            </label>
            <label className="space-y-4">
              <span className="block text-[12px] text-text-secondary">Caduca (dies)</span>
              <input type="number" min={1} max={90} value={dies} onChange={(e) => setDies(Math.max(1, Math.min(90, Number(e.target.value) || 7)))} className={`${cls} w-full font-mono`} />
            </label>
          </div>
          <label className="flex items-center gap-8 text-[12px] text-text-secondary">
            <input type="checkbox" checked={comentaris} onChange={(e) => setComentaris(e.target.checked)} />
            Permet comentaris amb temps
          </label>
          <ActionButton size="bar" loading={crea.isPending} onClick={() => crea.mutate()}>
            Crea l&apos;enllaç
          </ActionButton>
          {nou && (
            <div className="flex items-center gap-8">
              <input readOnly value={nou} onFocus={(e) => e.currentTarget.select()} className={`${cls} flex-1 font-mono text-[11px]`} aria-label="Enllaç nou" />
              <ActionButton size="bar" variant="secondary" onClick={() => void copia(nou)}>
                Copia
              </ActionButton>
            </div>
          )}
          {nou && <p className="text-[12px] text-text-tertiary">Copia&apos;l ara: no es tornarà a mostrar.</p>}
        </div>
        <div className="border border-border rounded-card overflow-hidden">
          {q.isLoading ? (
            <p className="h-[44px] px-12 flex items-center text-[12px] text-text-secondary">Carregant…</p>
          ) : !(q.data ?? []).length ? (
            <p className="h-[44px] px-12 flex items-center text-[12px] text-text-secondary">Cap enllaç.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(q.data ?? []).map((e) => {
                const viu = !e.revocatAt && new Date(e.caducaAt).getTime() > ara;
                return (
                  <li key={e.id} className="min-h-[44px] px-12 py-6 flex items-center gap-12 text-[12px]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-text-primary truncate">{e.nom || "Enllaç"}</span>
                      <span className="block text-text-tertiary">
                        {e.revocatAt ? "Revocat" : viu ? `Fins al ${new Date(e.caducaAt).toLocaleDateString("ca")}` : "Caducat"} · <span className="font-mono tabular-nums">{e.accessos}</span> visites{e.permetComentaris ? "" : " · sense comentaris"}
                      </span>
                    </span>
                    {viu && (
                      <button type="button" onClick={() => revoca.mutate(e.id)} disabled={revoca.isPending} className="text-[12px] text-red-700 hover:underline">
                        Revoca
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
