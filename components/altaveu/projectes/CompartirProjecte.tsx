"use client";

/**
 * Compartir un projecte (només el propietari): visibilitat i membres explícits.
 * Amb àmbit municipal, els candidats són els membres de l'espai amb Altaveu
 * (el servidor ho valida: docs/altaveu/v2-pla.md §3.5, regla 4).
 */

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { RolMembre, VisibilitatAltaveu } from "@/lib/altaveu/base";
import type { MembreProjecte } from "@/lib/altaveu/api";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useCandidats, useMembres, useProjecte, useProjecteMutacions } from "../useAltaveu";

const selectCls = "h-[28px] rounded-[4px] border border-border bg-surface px-6 text-[12px] text-text-primary focus:outline-none focus:border-brand/60";

export function CompartirProjecte({ id, onClose }: { id: string; onClose: () => void }) {
  const projecte = useProjecte(id);
  const membresQ = useMembres(id);
  const { membres: desaMembres, desar } = useProjecteMutacions();
  const { success, error: toastError } = useToast();
  const [llista, setLlista] = useState<MembreProjecte[] | null>(null);
  const [q, setQ] = useState("");
  const candidats = useCandidats(id, q.trim());

  useEffect(() => {
    if (membresQ.data && llista === null) setLlista(membresQ.data.membres);
  }, [membresQ.data, llista]);

  const p = projecte.data;
  const actual = llista ?? [];
  const opcionsVis: Array<{ v: VisibilitatAltaveu; label: string }> = p?.ambit
    ? [
        { v: "ESPAI", label: `Tot ${p.ambit.nom}` },
        { v: "PRIVAT", label: "Només les persones afegides" },
      ]
    : [
        { v: "PRIVAT", label: "Només les persones afegides" },
        { v: "ORGANITZACIO", label: "Tota l'organització (lectura)" },
      ];

  async function canviaVisibilitat(v: VisibilitatAltaveu) {
    if (!p) return;
    try {
      await desar.mutateAsync({ id, revisio: p.revisio, visibilitat: v });
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut canviar");
    }
  }

  async function desa() {
    try {
      await desaMembres.mutateAsync({ id, membres: actual.map((m) => ({ userId: m.userId, rol: m.rol })) });
      success("Desat");
      onClose();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut desar");
    }
  }

  const disponibles = (candidats.data?.candidats ?? []).filter((c) => !actual.some((m) => m.userId === c.userId));

  return (
    <Modal open onClose={onClose} title="Comparteix" subtitle={p?.titol} width={480}>
      <div className="space-y-16">
        <div className="grid grid-cols-[88px_1fr] items-center gap-12">
          <label htmlFor="comp-vis" className="text-[12px] text-text-secondary">
            Visibilitat
          </label>
          <select id="comp-vis" className={`${selectCls} h-[32px]`} value={p?.visibilitat ?? ""} disabled={!p || desar.isPending} onChange={(ev) => canviaVisibilitat(ev.target.value as VisibilitatAltaveu)}>
            {opcionsVis.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-8">
          <SearchInput placeholder="Afegeix una persona" aria-label="Cerca persones" value={q} onChange={(ev) => setQ(ev.target.value)} />
          {q.trim() && (
            <ul className="border border-border rounded-small divide-y divide-border max-h-[160px] overflow-y-auto">
              {disponibles.length === 0 ? (
                <li className="h-[32px] px-10 flex items-center text-[12px] text-text-tertiary">Cap resultat</li>
              ) : (
                disponibles.map((c) => (
                  <li key={c.userId}>
                    <button
                      type="button"
                      onClick={() => {
                        setLlista([...actual, { userId: c.userId, name: c.name, rol: "EDITOR" }]);
                        setQ("");
                      }}
                      className="w-full h-[32px] px-10 flex items-center gap-8 text-left text-[13px] hover:bg-background"
                    >
                      <span className="truncate">{c.name}</span>
                      {c.email && <span className="truncate text-[12px] text-text-tertiary">{c.email}</span>}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}

          <ul className="border border-border rounded-small divide-y divide-border">
            <li className="h-[36px] px-10 flex items-center gap-8 text-[13px]">
              <span className="flex-1 truncate">{p?.propietari?.name ?? "—"}</span>
              <span className="text-[12px] text-text-tertiary">Propietari</span>
            </li>
            {actual.map((m) => (
              <li key={m.userId} className="h-[36px] px-10 flex items-center gap-8 text-[13px]">
                <span className="flex-1 truncate">{m.name}</span>
                <select
                  aria-label={`Rol de ${m.name}`}
                  className={selectCls}
                  value={m.rol}
                  onChange={(ev) => setLlista(actual.map((x) => (x.userId === m.userId ? { ...x, rol: ev.target.value as RolMembre } : x)))}
                >
                  <option value="EDITOR">Pot editar</option>
                  <option value="LECTOR">Només lectura</option>
                </select>
                <button
                  type="button"
                  aria-label={`Treu ${m.name}`}
                  title="Treu"
                  onClick={() => setLlista(actual.filter((x) => x.userId !== m.userId))}
                  className="w-[24px] h-[24px] inline-flex items-center justify-center rounded-[4px] text-text-tertiary hover:text-text-primary hover:bg-background"
                >
                  <X size={13} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex justify-end gap-8">
          <ActionButton variant="secondary" size="bar" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton size="bar" loading={desaMembres.isPending} disabled={llista === null} onClick={desa}>
            Desa
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
