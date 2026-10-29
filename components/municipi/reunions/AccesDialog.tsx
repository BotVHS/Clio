"use client";

/**
 * Diàleg «Accés i visibilitat» d'una reunió: tot l'equip o restringida, i la
 * llista de persones de l'espai amb accés explícit (consultar o editar).
 * Només l'autor o qui supervisa les reunions ho pot canviar.
 */

import { useEffect, useMemo, useState } from "react";
import { Lock, RotateCcw, Users } from "lucide-react";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { VisibilitatReunio } from "@/lib/municipi-reunions";
import { errorText, useAcces, useDesaAcces } from "./useReunions";

type Nivell = "VIEW" | "EDIT";

export function AccesDialog({ reunioId, open, onClose }: { reunioId: string; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const q = useAcces(reunioId, open);
  const desa = useDesaAcces(reunioId);
  const [visibilitat, setVisibilitat] = useState<VisibilitatReunio>("EQUIP");
  const [llista, setLlista] = useState<Map<string, Nivell>>(new Map());
  const [cerca, setCerca] = useState("");

  useEffect(() => {
    if (!q.data || !open) return;
    setVisibilitat(q.data.visibilitat);
    setLlista(new Map(q.data.llista.map((a) => [a.membreId, a.nivell])));
  }, [q.data, open]);

  const pot = !!q.data?.potGestionar;
  const membres = useMemo(() => {
    const qq = cerca.trim().toLowerCase();
    return (q.data?.membres ?? []).filter((m) => !qq || `${m.nom} ${m.rol}`.toLowerCase().includes(qq));
  }, [q.data, cerca]);

  const commuta = (id: string, on: boolean) =>
    setLlista((l) => {
      const n = new Map(l);
      if (on) n.set(id, "VIEW");
      else n.delete(id);
      return n;
    });

  const envia = () =>
    desa.mutate(
      { visibilitat, membres: Array.from(llista.entries()).map(([membreId, nivell]) => ({ membreId, nivell })) },
      {
        onSuccess: () => {
          toast.success("Accés desat");
          onClose();
        },
        onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`),
      }
    );

  return (
    <Modal open={open} onClose={onClose} title="Accés i visibilitat" subtitle="Les reunions poden contenir informació sensible: decideix qui les pot veure." width={560}>
      {q.isLoading ? (
        <div className="space-y-10" aria-busy="true" aria-label="Carregant l'accés">
          <Skeleton className="h-[64px] w-full" />
          <Skeleton className="h-[160px] w-full" />
        </div>
      ) : q.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-10 rounded-small border border-red-200 bg-red-50 p-12">
          <p className="flex-1 text-[13px] text-red-800">No s&apos;ha pogut carregar l&apos;accés: {errorText(q.error)}</p>
          <ActionButton variant="secondary" size="sm" onClick={() => q.refetch()}>
            <RotateCcw size={12} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      ) : (
        <div className="space-y-16">
          {!pot && (
            <p className="text-[12px] text-text-secondary bg-background border border-border rounded-small px-10 py-8">
              Només l&apos;autor de la reunió o qui supervisa les reunions pot canviar l&apos;accés.
            </p>
          )}
          <fieldset disabled={!pot}>
            <legend className="text-[12px] font-semibold text-text-primary mb-6">Visibilitat</legend>
            <div role="radiogroup" className="grid gap-6 sm:grid-cols-2">
              {(
                [
                  { id: "EQUIP", icon: Users, titol: "Tot l'equip", text: "Qui té permís per consultar les reunions de l'espai." },
                  { id: "RESTRINGIDA", icon: Lock, titol: "Restringida", text: "Només l'autor, qui supervisa i les persones de la llista." },
                ] as const
              ).map(({ id, icon: Icon, titol, text }) => {
                const on = visibilitat === id;
                return (
                  <label
                    key={id}
                    className={`flex gap-10 rounded-small border px-12 py-10 cursor-pointer transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 has-[:disabled]:cursor-default ${
                      on ? "border-brand bg-brand-light" : "border-border hover:bg-background"
                    }`}
                  >
                    <input type="radio" name="visibilitat-acces" value={id} checked={on} onChange={() => setVisibilitat(id)} className="sr-only" />
                    <Icon size={15} className={`shrink-0 mt-2 ${on ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-text-primary">{titol}</span>
                      <span className="block text-[11px] text-text-secondary leading-snug">{text}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {visibilitat === "RESTRINGIDA" && (
            <fieldset disabled={!pot} className="space-y-8">
              <legend className="text-[12px] font-semibold text-text-primary mb-6">Persones amb accés ({llista.size})</legend>
              {(q.data?.membres.length ?? 0) > 6 && (
                <SearchInput value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca per nom o rol…" aria-label="Cerca persones de l'espai" />
              )}
              <ul className="max-h-[300px] overflow-y-auto divide-y divide-border rounded-small border border-border">
                {membres.map((m) => {
                  const nivell = llista.get(m.membreId);
                  const on = !!nivell;
                  return (
                    <li key={m.membreId} className="flex flex-wrap items-center gap-8 px-10 py-6 min-h-[44px]">
                      <label className="flex items-center gap-8 flex-1 min-w-[160px] cursor-pointer">
                        <input type="checkbox" checked={on} onChange={(e) => commuta(m.membreId, e.target.checked)} className="w-[16px] h-[16px] accent-[#0f4c81]" />
                        <span className="min-w-0">
                          <span className="block text-[13px] text-text-primary truncate">{m.nom}</span>
                          <span className="block text-[11px] text-text-secondary truncate">{m.rol}</span>
                        </span>
                      </label>
                      {on && (
                        <select
                          aria-label={`Nivell d'accés de ${m.nom}`}
                          value={nivell}
                          onChange={(e) => setLlista((l) => new Map(l).set(m.membreId, e.target.value as Nivell))}
                          className="h-[32px] px-8 rounded-small border border-border bg-surface text-[12px]"
                        >
                          <option value="VIEW">Pot consultar</option>
                          {m.nivellRol === "EDIT" && <option value="EDIT">Pot editar</option>}
                        </select>
                      )}
                    </li>
                  );
                })}
                {membres.length === 0 && <li className="px-10 py-12 text-center text-[12px] text-text-secondary">Cap persona amb permís de reunions coincideix</li>}
              </ul>
            </fieldset>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
            <ActionButton variant="secondary" onClick={onClose}>
              {pot ? "Cancel·la" : "Tanca"}
            </ActionButton>
            {pot && (
              <ActionButton onClick={envia} loading={desa.isPending}>
                Desa l&apos;accés
              </ActionButton>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
