"use client";

/**
 * Diàleg per canviar l'estat d'implantació (fixar-lo a mà amb motiu, o tornar al
 * calculat) i la prioritat d'un àmbit. Llegeix la fitxa per tenir la `revisio` vigent;
 * si algú altre l'ha canviat mentrestant (409), ho explica i permet recarregar.
 */

import { useEffect, useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { AtlesEstatRef, AtlesPrioritat } from "@/lib/atles-contracte";
import { AtlesApiError, missatgeError } from "./api";
import { useActualitzaImplantacio, useFitxaAmbit } from "./consultes";
import { EstatImplantacioBadge } from "./insignies";
import { Button, Dialeg } from "./ui";
import { useToast } from "@/components/ui/Toast";

export function CanviEstatDialeg({
  obert,
  onTanca,
  ambitId,
  nom,
  estats,
}: {
  obert: boolean;
  onTanca: () => void;
  ambitId: string;
  nom: string;
  estats: ReadonlyArray<AtlesEstatRef>;
}) {
  const fitxa = useFitxaAmbit(obert ? ambitId : null);
  const mut = useActualitzaImplantacio();
  const { success } = useToast();
  const imp = fitxa.data?.implantacio ?? null;
  const [mode, setMode] = useState<"manual" | "calculat">("manual");
  const [estat, setEstat] = useState<string>("");
  const [motiu, setMotiu] = useState("");
  const [prioritat, setPrioritat] = useState<AtlesPrioritat | "">("");
  const [error, setError] = useState<unknown>(null);
  const id = useId();
  const llistaEstats = estats;

  // En obrir: formulari net
  useEffect(() => {
    if (!obert) return;
    setError(null);
    setMotiu("");
    setMode("manual");
  }, [obert]);
  // Quan arriba (o es recarrega) la fitxa: valors vigents
  useEffect(() => {
    if (!imp) return;
    setEstat(imp.estat?.clau ?? "");
    setPrioritat(imp.prioritat ?? "");
  }, [imp]);

  const canviaEstat = imp ? estat !== (imp.estat?.clau ?? "") || (mode === "calculat" && imp.manual) : false;
  const canviaPrio = imp ? (prioritat || null) !== (imp.prioritat ?? null) : false;
  const calMotiu = mode === "manual" && canviaEstat;
  const valid = !!imp && (canviaEstat || canviaPrio) && (!calMotiu || motiu.trim().length >= 3);
  const conflicte = error instanceof AtlesApiError && error.esConflicte;

  const desa = async () => {
    if (!imp) return;
    setError(null);
    try {
      await mut.mutateAsync({
        ambitId,
        patch: {
          revisio: imp.revisio,
          ...(canviaEstat ? (mode === "calculat" ? { estatManual: null, motiu: motiu.trim() || undefined } : { estatManual: estat, motiu: motiu.trim() }) : {}),
          ...(canviaPrio ? { prioritat: prioritat || null } : {}),
        },
      });
      success(`Desat · ${nom}`);
      onTanca();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={`Canvia l'estat · ${nom}`}
      descripcio="L'estat es calcula a partir de les dades. Si el fixes a mà, cal explicar-ne el motiu (queda a l'historial)."
      peu={
        <>
          <Button variant="ghost" onClick={onTanca}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={mut.isPending} disabled={!valid || conflicte}>
            Desa
          </Button>
        </>
      }
    >
      {fitxa.isLoading && <p className="text-[13px] text-text-secondary">Carregant l&apos;estat actual…</p>}
      {fitxa.isError && (
        <div role="alert" className="text-[13px] text-red-800 bg-red-50 border border-red-200 rounded-small px-12 py-8">
          {missatgeError(fitxa.error)}{" "}
          <button type="button" className="font-semibold underline" onClick={() => fitxa.refetch()}>
            Torna-ho a provar
          </button>
        </div>
      )}
      {imp && (
        <div className="flex flex-col gap-14">
          <div className="flex flex-wrap items-center gap-8 text-[13px] text-text-secondary">
            Ara: <EstatImplantacioBadge estat={imp.estat} manual={imp.manual} />
            {imp.manual && imp.estatCalculat && (
              <span className="text-[12px]">
                (calculat: <strong className="font-semibold text-text-primary">{imp.estatCalculat.nom}</strong>)
              </span>
            )}
          </div>
          {imp.suggeriment && <p className="text-[12px] rounded-small bg-sky-50 border border-sky-200 text-sky-800 px-10 py-6">{imp.suggeriment}</p>}

          <fieldset className="flex flex-col gap-8">
            <legend className="text-[12px] font-semibold text-text-secondary mb-4">Estat d&apos;implantació</legend>
            <label className="flex items-center gap-8 text-[13px] min-h-[32px]">
              <input type="radio" name={`${id}-m`} checked={mode === "manual"} onChange={() => setMode("manual")} className="accent-[#0f4c81]" />
              Fixa&apos;l a mà
            </label>
            {mode === "manual" && (
              <select
                aria-label="Estat nou"
                value={estat}
                onChange={(e) => setEstat(e.target.value)}
                className="h-40 rounded-small border border-border bg-surface px-8 text-[14px] ml-24"
              >
                <option value="" disabled>
                  Tria un estat…
                </option>
                {llistaEstats.map((e) => (
                  <option key={e.clau} value={e.clau}>
                    {e.nom}
                  </option>
                ))}
              </select>
            )}
            <label className={`flex items-center gap-8 text-[13px] min-h-[32px] ${imp.manual ? "" : "opacity-50"}`}>
              <input type="radio" name={`${id}-m`} checked={mode === "calculat"} disabled={!imp.manual} onChange={() => setMode("calculat")} className="accent-[#0f4c81]" />
              Torna a l&apos;estat calculat{imp.estatCalculat ? ` (${imp.estatCalculat.nom})` : ""}
            </label>
          </fieldset>

          <div className="flex flex-col gap-4">
            <label htmlFor={`${id}-motiu`} className="text-[12px] font-semibold text-text-secondary">
              Motiu {calMotiu ? <span className="text-red-700">(obligatori)</span> : "(opcional)"}
            </label>
            <textarea
              id={`${id}-motiu`}
              value={motiu}
              onChange={(e) => setMotiu(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="P. ex.: assemblea constitutiva feta el 12/10, pendent de l'acta."
              className="rounded-small border border-border bg-surface px-10 py-8 text-[13px] resize-y focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            />
          </div>

          <div className="flex flex-col gap-4">
            <label htmlFor={`${id}-prio`} className="text-[12px] font-semibold text-text-secondary">
              Prioritat
            </label>
            <select id={`${id}-prio`} value={prioritat} onChange={(e) => setPrioritat(e.target.value as AtlesPrioritat | "")} className="h-40 rounded-small border border-border bg-surface px-8 text-[14px]">
              <option value="">Sense prioritat</option>
              <option value="ALTA">Alta</option>
              <option value="MITJANA">Mitjana</option>
              <option value="BAIXA">Baixa</option>
            </select>
          </div>

          {error !== null && (
            <div role="alert" className={`rounded-small border px-12 py-8 text-[13px] ${conflicte ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-800"}`}>
              {missatgeError(error)}
              {conflicte && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    fitxa.refetch();
                  }}
                  className="ml-8 inline-flex items-center gap-4 font-semibold underline"
                >
                  <RefreshCw size={12} aria-hidden="true" /> Torna-ho a carregar
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Dialeg>
  );
}
