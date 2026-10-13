"use client";

/**
 * Barra d'accions en bloc de la taula (fixa a baix): canviar la prioritat o fixar
 * l'estat (amb motiu) de les files marcades. Cada canvi llegeix la revisió vigent i fa
 * el PATCH; el progrés es mostra en temps real (barra + percentatge + fase) i, en
 * acabar, el resum (desats, conflictes i errors) amb el detall.
 */

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, X } from "lucide-react";
import type { AtlesEstatRef, AtlesImplantacioPatch } from "@/lib/atles-contracte";
import { AtlesApiError, missatgeError } from "@/components/atles/comu/api";
import { invalidaDadesAtles, patchAmbRevisio } from "@/components/atles/comu/consultes";
import { BarraProgres, Button, Dialeg } from "@/components/atles/comu/ui";
import { plural } from "@/components/atles/comu/format";

interface Resultat {
  ok: number;
  conflictes: string[];
  errors: Array<{ nom: string; missatge: string }>;
}

export function AccionsBloc({ ids, noms, estats, potEditar, onBuida }: { ids: string[]; noms: Map<string, string>; estats: ReadonlyArray<AtlesEstatRef>; potEditar: boolean; onBuida: () => void }) {
  const qc = useQueryClient();
  const [dialeg, setDialeg] = useState<"prioritat" | "estat" | null>(null);
  const [prioritat, setPrioritat] = useState("");
  const [estat, setEstat] = useState("");
  const [motiu, setMotiu] = useState("");
  const [progres, setProgres] = useState<{ fet: number; total: number; inici: number } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);

  const aplica = async (patch: Omit<AtlesImplantacioPatch, "revisio">) => {
    setDialeg(null);
    setResultat(null);
    const r: Resultat = { ok: 0, conflictes: [], errors: [] };
    setProgres({ fet: 0, total: ids.length, inici: Date.now() });
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        await patchAmbRevisio(id, patch);
        r.ok++;
      } catch (e) {
        if (e instanceof AtlesApiError && e.esConflicte) r.conflictes.push(noms.get(id) ?? id);
        else r.errors.push({ nom: noms.get(id) ?? id, missatge: missatgeError(e) });
      }
      setProgres({ fet: i + 1, total: ids.length, inici: Date.now() });
    }
    invalidaDadesAtles(qc);
    setProgres(null);
    setResultat(r);
    if (!r.conflictes.length && !r.errors.length) onBuida();
  };

  const pct = progres ? Math.round((progres.fet / progres.total) * 100) : 0;

  return (
    <>
      <div role="region" aria-label="Accions en bloc" className="fixed z-40 left-0 right-0 bottom-[56px] lg:bottom-0 lg:left-[220px] border-t border-border bg-surface shadow-[0_-4px_16px_rgba(13,27,42,0.10)]">
        <div className="max-w-[1680px] mx-auto px-16 lg:px-32 py-10 flex flex-wrap items-center gap-8">
          <p className="text-[13px] font-semibold text-text-primary mr-auto" aria-live="polite">
            {plural(ids.length, "fila marcada", "files marcades")}
          </p>
          {progres ? (
            <div className="w-full sm:w-[340px]" aria-live="polite">
              <p className="text-[12px] text-text-secondary mb-4">
                Desant {progres.fet} de {progres.total}… {pct} %
              </p>
              <BarraProgres valor={progres.fet} max={progres.total} etiqueta="Progrés de l'acció en bloc" textValor={`${progres.fet} de ${progres.total}`} color="bg-sky-600 motion-safe:animate-pulse" />
            </div>
          ) : (
            <>
              {potEditar && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setDialeg("prioritat")} className="h-32">
                    Canvia la prioritat
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setDialeg("estat")} className="h-32">
                    Fixa l&apos;estat
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={onBuida} className="h-32">
                <X size={14} aria-hidden="true" /> Treu la selecció
              </Button>
            </>
          )}
        </div>
        {resultat && (
          <div className="max-w-[1680px] mx-auto px-16 lg:px-32 pb-10" role="status">
            <div className={`rounded-small border px-12 py-8 text-[12px] ${resultat.conflictes.length || resultat.errors.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
              <p className="flex items-center gap-6 font-semibold">
                <CheckCircle2 size={14} aria-hidden="true" /> {plural(resultat.ok, "canvi desat", "canvis desats")}
                {resultat.conflictes.length > 0 && ` · ${resultat.conflictes.length} amb conflicte`}
                {resultat.errors.length > 0 && ` · ${resultat.errors.length} amb error`}
              </p>
              {resultat.conflictes.length > 0 && <p className="mt-2">Algú altre ho ha canviat mentrestant: {resultat.conflictes.join(", ")}. Torna-ho a carregar i repeteix l&apos;acció.</p>}
              {resultat.errors.map((e) => (
                <p key={e.nom} className="mt-2">
                  {e.nom}: {e.missatge}
                </p>
              ))}
              <button type="button" onClick={() => setResultat(null)} className="mt-4 font-semibold underline min-h-[24px]">
                Tanca
              </button>
            </div>
          </div>
        )}
      </div>

      <Dialeg
        obert={dialeg === "prioritat"}
        onTanca={() => setDialeg(null)}
        titol={`Canvia la prioritat (${ids.length})`}
        peu={
          <>
            <Button variant="ghost" onClick={() => setDialeg(null)}>
              Cancel·la
            </Button>
            <Button onClick={() => aplica({ prioritat: (prioritat || null) as AtlesImplantacioPatch["prioritat"] })}>Aplica a {plural(ids.length, "fila", "files")}</Button>
          </>
        }
      >
        <label className="flex flex-col gap-4 text-[12px] font-semibold text-text-secondary">
          Prioritat nova
          <select value={prioritat} onChange={(e) => setPrioritat(e.target.value)} className="h-40 rounded-small border border-border bg-surface px-8 text-[14px] font-normal text-text-primary">
            <option value="">Sense prioritat</option>
            <option value="ALTA">Alta</option>
            <option value="MITJANA">Mitjana</option>
            <option value="BAIXA">Baixa</option>
          </select>
        </label>
      </Dialeg>

      <Dialeg
        obert={dialeg === "estat"}
        onTanca={() => setDialeg(null)}
        titol={`Fixa l'estat (${ids.length})`}
        descripcio="L'estat quedarà fixat a mà en tots els àmbits marcats. El motiu queda a l'historial de cadascun."
        peu={
          <>
            <Button variant="ghost" onClick={() => setDialeg(null)}>
              Cancel·la
            </Button>
            <Button disabled={!estat || motiu.trim().length < 3} onClick={() => aplica({ estatManual: estat, motiu: motiu.trim() })}>
              Aplica a {plural(ids.length, "fila", "files")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-12">
          <label className="flex flex-col gap-4 text-[12px] font-semibold text-text-secondary">
            Estat
            <select value={estat} onChange={(e) => setEstat(e.target.value)} className="h-40 rounded-small border border-border bg-surface px-8 text-[14px] font-normal text-text-primary">
              <option value="" disabled>
                Tria un estat…
              </option>
              {estats.map((e) => (
                <option key={e.clau} value={e.clau}>
                  {e.nom}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-4 text-[12px] font-semibold text-text-secondary">
            Motiu (obligatori)
            <textarea value={motiu} onChange={(e) => setMotiu(e.target.value)} rows={3} maxLength={500} className="rounded-small border border-border bg-surface px-10 py-8 text-[13px] font-normal text-text-primary" />
          </label>
        </div>
      </Dialeg>
    </>
  );
}
