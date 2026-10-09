"use client";

/** Paràmetres del ROM per a les mocions (GET/PUT /mocions/config). */

import { useEffect, useState } from "react";
import { ActionButton, Field, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { CONFIG_MOCIONS_DEFECTE, type ConfigMocions } from "@/lib/municipi-mocions-api";
import { XipsInput } from "@/components/municipi/coneixement/editors";
import { useConfigMocions, useDesaConfigMocions } from "./useMocions";

export function ConfigMocionsModal({ open, onClose, potEditar }: { open: boolean; onClose: () => void; potEditar: boolean }) {
  const toast = useToast();
  const q = useConfigMocions();
  const desa = useDesaConfigMocions();
  const [c, setC] = useState<ConfigMocions>(CONFIG_MOCIONS_DEFECTE);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open && q.data) {
      setC(q.data);
      setError(null);
    }
  }, [open, q.data]);
  const canvia = (x: Partial<ConfigMocions>) => setC((p) => ({ ...p, ...x }));
  const num = (v: string, min: number, max: number, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== "" ? Math.max(min, Math.min(max, Math.round(n))) : def;
  };

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    desa.mutate(
      {
        ...c,
        nomOficial: c.nomOficial?.trim() || null,
        formulaPresentacio: c.formulaPresentacio?.trim() || null,
        notesRom: c.notesRom?.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success("Configuració desada");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={open} onClose={() => !desa.isPending && onClose()} title="Configuració de les mocions" subtitle="Terminis i fórmules del Reglament orgànic municipal. La IA els respecta en redactar i analitzar." width={640}>
      {q.isLoading ? (
        <div className="space-y-10" aria-busy="true">
          <Skeleton className="h-[38px]" />
          <Skeleton className="h-[38px]" />
          <Skeleton className="h-[90px]" />
        </div>
      ) : (
        <form onSubmit={envia} className="space-y-12" noValidate>
          <fieldset disabled={!potEditar} className="space-y-12">
            <Field label="Nom oficial de l'ajuntament" hint="Surt a la capçalera i al peu del document">
              <input value={c.nomOficial ?? ""} onChange={(e) => canvia({ nomOficial: e.target.value })} maxLength={200} className={controlCls} placeholder="Ajuntament de …" />
            </Field>
            <div className="grid gap-10 grid-cols-2">
              <Field label="Dies per registrar-la" hint="Dies naturals abans del ple">
                <input type="number" min={0} max={60} inputMode="numeric" value={c.diesPresentacio} onChange={(e) => canvia({ diesPresentacio: num(e.target.value, 0, 60, 0) })} className={controlCls} />
              </Field>
              <Field label="Hores per a esmenes" hint="Abans del ple">
                <input type="number" min={0} max={240} inputMode="numeric" value={c.horesEsmenes} onChange={(e) => canvia({ horesEsmenes: num(e.target.value, 0, 240, 0) })} className={controlCls} />
              </Field>
              <Field label="Mocions per grup i ple" hint="Buit: sense límit">
                <input
                  type="number"
                  min={1}
                  max={20}
                  inputMode="numeric"
                  value={c.limitPerGrup ?? ""}
                  onChange={(e) => canvia({ limitPerGrup: e.target.value === "" ? null : num(e.target.value, 1, 20, 1) })}
                  className={controlCls}
                />
              </Field>
              <Field label="Minuts per intervenció">
                <input type="number" min={1} max={30} inputMode="numeric" value={c.minutsIntervencio} onChange={(e) => canvia({ minutsIntervencio: num(e.target.value, 1, 30, 5) })} className={controlCls} />
              </Field>
            </div>
            <Field label="Fórmula de presentació" hint="Paràgraf inicial habitual. Si el deixes buit, se'n fa servir un d'estàndard.">
              <textarea value={c.formulaPresentacio ?? ""} onChange={(e) => canvia({ formulaPresentacio: e.target.value })} rows={3} maxLength={2000} className={`${textareaCls} resize-y`} />
            </Field>
            <XipsInput
              label="Destinataris habituals dels trasllats"
              valor={c.trasllatsHabituals}
              onChange={(trasllatsHabituals) => canvia({ trasllatsHabituals })}
              placeholder="P. ex. el Govern de la Generalitat"
              hint="Es proposaran com a suggeriments en redactar els acords."
              disabled={!potEditar}
            />
            <Field label="Notes del ROM" hint="Articles, pràctiques del ple, límits d'extensió… La IA els tindrà en compte.">
              <textarea value={c.notesRom ?? ""} onChange={(e) => canvia({ notesRom: e.target.value })} rows={4} maxLength={5000} className={`${textareaCls} resize-y`} />
            </Field>
          </fieldset>
          {error && (
            <p role="alert" className="text-[12px] text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
            <ActionButton variant="secondary" onClick={onClose} disabled={desa.isPending}>
              {potEditar ? "Cancel·la" : "Tanca"}
            </ActionButton>
            {potEditar && (
              <ActionButton type="submit" loading={desa.isPending}>
                Desa la configuració
              </ActionButton>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
