"use client";

/**
 * Modal per afegir reunions del grup als documents del projecte de preparació:
 * se'n copia un resum (fitxa i conclusions, o l'anàlisi prèvia si encara no en
 * té) i la IA el rep al dossier com qualsevol altre document. Les
 * contradiccions i els perfils (confidencials) només s'hi inclouen si es marca
 * i es té el permís.
 */

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Lock } from "lucide-react";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type { PreparacioDetall } from "@/lib/municipi-preparacio-api";
import type { ReunioResum } from "@/lib/municipi-reunions";
import { errorText, prepFetch, useAfegeixReunions } from "./usePreparacio";
import { dataCurta } from "./ui";

const nomDocument = (r: ReunioResum) => `Reunió ${r.dataInici ? r.dataInici.slice(0, 10) : "sense data"} · ${r.titol}`.replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200);

export function SelectorReunions({ open, onClose, p }: { open: boolean; onClose: () => void; p: PreparacioDetall }) {
  const { slug, apiBase, can } = useMunicipi();
  const toast = useToast();
  const afegeix = useAfegeixReunions(p.id);
  const potConfidencial = can("reunions.confidencial");
  const [q, setQ] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [confidencial, setConfidencial] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setIds([]);
      setQ("");
      setConfidencial(false);
      setError(null);
    }
  }, [open]);

  const llista = useQuery({
    queryKey: ["municipi", slug, "preparacio", "selector-reunions"],
    queryFn: () => prepFetch<{ items: ReunioResum[] }>(`${apiBase}/reunions`).then((r) => r.items),
    enabled: open,
    staleTime: 30_000,
  });
  const jaHiSon = useMemo(() => new Set(p.documents.map((d) => d.nom)), [p.documents]);
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    const totes = (llista.data ?? []).filter((r) => r.estat !== "CANCELLADA");
    const filtrades = t ? totes.filter((r) => r.titol.toLowerCase().includes(t) || r.participants.some((x) => x.nom.toLowerCase().includes(t))) : totes;
    // Primer les vinculades a aquest projecte; després per data (més recents)
    return [...filtrades].sort((a, b) => Number(b.preparacioId === p.id) - Number(a.preparacioId === p.id) || (b.dataInici ?? "").localeCompare(a.dataInici ?? ""));
  }, [llista.data, q, p.id]);

  const desa = () => {
    setError(null);
    afegeix.mutate(
      { reunioIds: ids, confidencial: potConfidencial && confidencial },
      {
        onSuccess: (r) => {
          const n = r.documents.length;
          if (n) toast.success(n === 1 ? "Reunió afegida als documents" : `${n} reunions afegides als documents`);
          if (r.omesos.length) toast.error(`${r.omesos.length} no s'han afegit: ${Array.from(new Set(r.omesos.map((o) => o.motiu.toLowerCase()))).join("; ")}`);
          onClose();
        },
        onError: (e) => setError(errorText(e)),
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={() => !afegeix.isPending && onClose()}
      title="Afegeix reunions"
      subtitle="Se'n copiarà un resum (acords, desacords, compromisos, posicions, pendents...) als documents del projecte perquè la IA el tingui en compte."
      width={680}
    >
      <div className="space-y-10">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per títol o participant…" aria-label="Cerca reunions" autoFocus />
        <div className="min-h-[200px] max-h-[50vh] overflow-y-auto rounded-small border border-border" aria-busy={llista.isFetching}>
          {llista.isLoading ? (
            <p className="flex items-center gap-6 p-12 text-[12px] text-text-tertiary">
              <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> Carregant les reunions…
            </p>
          ) : llista.isError ? (
            <p className="p-12 text-[12px] text-red-700">{errorText(llista.error)}</p>
          ) : items.length === 0 ? (
            <p className="p-12 text-[12px] text-text-tertiary">{q ? "Cap reunió coincideix." : "Encara no hi ha reunions."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((r) => {
                const ja = jaHiSon.has(nomDocument(r));
                const font = r.conclusions.at ? "Amb conclusions" : r.analisi.at ? "Només anàlisi prèvia" : "Només la fitxa";
                return (
                  <li key={r.id}>
                    <label className={`flex items-start gap-10 px-10 py-8 ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                      <input
                        type="checkbox"
                        disabled={ja}
                        checked={ja || ids.includes(r.id)}
                        onChange={() => setIds((v) => (v.includes(r.id) ? v.filter((x) => x !== r.id) : [...v, r.id]))}
                        className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-6">
                          <span className="text-[13px] font-medium text-text-primary">{r.titol}</span>
                          {r.preparacioId === p.id && <span className="rounded-[4px] bg-brand/10 px-4 py-px text-[10px] font-semibold text-brand">Vinculada a aquest projecte</span>}
                          {r.visibilitat === "RESTRINGIDA" && <Lock size={11} className="text-text-tertiary" aria-label="Restringida" />}
                        </span>
                        <span className="block text-[11px] text-text-tertiary">
                          {ja ? "Ja és als documents · " : ""}
                          {r.dataInici ? dataCurta(r.dataInici) : "Sense data"}
                          {r.participants.length ? ` · ${r.participants.slice(0, 3).map((x) => x.nom).join(", ")}${r.participants.length > 3 ? ` i ${r.participants.length - 3} més` : ""}` : ""} · {font}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {potConfidencial && (
          <label className="flex items-start gap-8 rounded-small border border-orange-200 bg-orange-50/60 px-10 py-8 text-[13px] text-text-primary">
            <input type="checkbox" className="mt-[3px]" checked={confidencial} onChange={(e) => setConfidencial(e.target.checked)} />
            <span>
              Inclou les contradiccions i els perfils (confidencial)
              <span className="block text-[12px] text-text-secondary">Les veurà tothom qui pugui veure aquesta preparació, encara que no tingui accés a les reunions.</span>
            </span>
          </label>
        )}
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-8">
          <p className="sm:flex-1 text-[12px] text-text-secondary">
            {ids.length} {ids.length === 1 ? "reunió seleccionada" : "reunions seleccionades"}
          </p>
          <ActionButton variant="secondary" onClick={onClose} disabled={afegeix.isPending}>
            Cancel·la
          </ActionButton>
          <ActionButton disabled={ids.length === 0} loading={afegeix.isPending} onClick={desa}>
            {ids.length > 1 ? `Afegeix-ne ${ids.length}` : "Afegeix"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
