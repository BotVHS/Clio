"use client";

/**
 * Modal per afegir als documents del projecte textos i mocions de l'arxiu de la
 * Base de Coneixement del municipi. Se'n copia el text: la IA el rep al dossier
 * com qualsevol altre document.
 */

import { useEffect, useMemo, useState } from "react";
import { FileText, Gavel, Loader2 } from "lucide-react";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useMocionsArxiu, useTextos } from "@/components/municipi/coneixement/useConeixement";
import { ResultatXip } from "@/components/municipi/coneixement/ui";
import { TIPUS_TEXT_CONEIXEMENT_LABEL } from "@/lib/municipi-coneixement-api";
import type { PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { errorText, useAfegeixConeixement } from "./usePreparacio";
import { Segmentat, dataCurta } from "./ui";

export function SelectorConeixement({ open, onClose, p }: { open: boolean; onClose: () => void; p: PreparacioDetall }) {
  const toast = useToast();
  const afegeix = useAfegeixConeixement(p.id);
  const [seccio, setSeccio] = useState<"textos" | "mocions">("textos");
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [textIds, setTextIds] = useState<string[]>([]);
  const [mocioIds, setMocioIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTextIds([]);
      setMocioIds([]);
      setQ("");
      setQd("");
      setError(null);
    }
  }, [open]);
  useEffect(() => {
    const t = window.setTimeout(() => setQd(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const textos = useTextos({ q: qd || undefined }, open && seccio === "textos");
  const mocions = useMocionsArxiu({ q: qd || undefined }, open && seccio === "mocions");
  const consulta = seccio === "textos" ? textos : mocions;
  // Els documents es copien amb el títol com a nom: així sabem què ja hi és
  const jaHiSon = useMemo(() => new Set(p.documents.map((d) => d.nom)), [p.documents]);
  const toggle = (llista: string[], set: (v: string[]) => void, id: string) => set(llista.includes(id) ? llista.filter((x) => x !== id) : [...llista, id]);
  const total = textIds.length + mocioIds.length;

  const desa = () => {
    setError(null);
    afegeix.mutate(
      { textIds, mocioArxiuIds: mocioIds },
      {
        onSuccess: (r) => {
          const n = r.documents.length;
          if (n) toast.success(n === 1 ? "Document afegit" : `${n} documents afegits`);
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
      title="Afegeix des de la Base de Coneixement"
      subtitle="Tria textos de referència i mocions de l'arxiu: se n'afegirà el text als documents del projecte."
      width={680}
    >
      <div className="space-y-10">
        <div className="flex flex-wrap items-center gap-8">
          <Segmentat<"textos" | "mocions">
            label="Tipus de material"
            valor={seccio}
            onChange={setSeccio}
            opcions={[
              { id: "textos", label: "Textos", icon: FileText, n: textIds.length || undefined },
              { id: "mocions", label: "Mocions", icon: Gavel, n: mocioIds.length || undefined },
            ]}
          />
          <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca…" aria-label="Cerca a la Base de Coneixement" wrapperClassName="flex-1 min-w-[180px]" autoFocus />
        </div>
        <div className="min-h-[200px] max-h-[50vh] overflow-y-auto rounded-small border border-border" aria-busy={consulta.isFetching}>
          {consulta.isLoading ? (
            <p className="flex items-center gap-6 p-12 text-[12px] text-text-tertiary">
              <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> Cercant…
            </p>
          ) : consulta.isError ? (
            <p className="p-12 text-[12px] text-red-700">{errorText(consulta.error)}</p>
          ) : seccio === "textos" ? (
            (textos.data?.items.length ?? 0) === 0 ? (
              <p className="p-12 text-[12px] text-text-tertiary">{qd ? "Cap text coincideix." : "No hi ha textos a la Base de Coneixement."}</p>
            ) : (
              <ul className="divide-y divide-border">
                {textos.data!.items.map((t) => {
                  const ja = jaHiSon.has(t.titol);
                  return (
                    <li key={t.id}>
                      <label className={`flex items-start gap-10 px-10 py-8 ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                        <input
                          type="checkbox"
                          disabled={ja}
                          checked={ja || textIds.includes(t.id)}
                          onChange={() => toggle(textIds, setTextIds, t.id)}
                          className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]"
                        />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium text-text-primary">{t.titol}</span>
                          <span className="block text-[11px] text-text-tertiary">
                            {ja ? "Ja és als documents · " : ""}
                            {TIPUS_TEXT_CONEIXEMENT_LABEL[t.tipus]}
                            {t.tema ? ` · ${t.tema}` : ""} · {t.caracters.toLocaleString("ca-ES")} caràcters
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (mocions.data?.items.length ?? 0) === 0 ? (
            <p className="p-12 text-[12px] text-text-tertiary">{qd ? "Cap moció coincideix." : "L'arxiu de mocions és buit."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {mocions.data!.items.map((x) => {
                const ja = jaHiSon.has(x.titol);
                return (
                  <li key={x.id}>
                    <label className={`flex items-start gap-10 px-10 py-8 ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                      <input
                        type="checkbox"
                        disabled={ja}
                        checked={ja || mocioIds.includes(x.id)}
                        onChange={() => toggle(mocioIds, setMocioIds, x.id)}
                        className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-medium text-text-primary">{x.titol}</span>
                        <span className="block text-[11px] text-text-tertiary">
                          {ja ? "Ja és als documents · " : ""}
                          {x.presentant}
                          {x.municipiOrigen ? ` · ${x.municipiOrigen}` : ""}
                          {x.dataPle ? ` · ${dataCurta(x.dataPle)}` : ""}
                        </span>
                      </span>
                      <ResultatXip resultat={x.resultat} size="xs" />
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-8">
          <p className="sm:flex-1 text-[12px] text-text-secondary">
            {textIds.length} {textIds.length === 1 ? "text" : "textos"} i {mocioIds.length} {mocioIds.length === 1 ? "moció" : "mocions"} seleccionats
          </p>
          <ActionButton variant="secondary" onClick={onClose} disabled={afegeix.isPending}>
            Cancel·la
          </ActionButton>
          <ActionButton disabled={total === 0} loading={afegeix.isPending} onClick={desa}>
            {total > 1 ? `Afegeix-ne ${total}` : "Afegeix"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
