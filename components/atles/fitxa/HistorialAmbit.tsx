"use client";

/** Historial de l'estat d'implantació d'un àmbit (línia de temps amb autor, data i motiu). */

import { ArrowRight, Hand, History, Sparkles } from "lucide-react";
import { ATLES_API, type AtlesFitxaAmbit, type AtlesHistorialResposta } from "@/lib/atles-contracte";
import { useAtlesDades } from "./base/api";
import { Carregant, EstatBadge, EstatBuit, EstatError, Panell } from "./base/ui";
import { dataHora, relatiu } from "./base/format";

export function HistorialAmbit({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesHistorialResposta>(ATLES_API.historial(fitxa.ambit.id));
  if (carregant && !dades) return <Carregant text="Carregant l'historial…" files={5} />;
  if (error && !dades) return <EstatError error={error} onReintenta={recarrega} titol="No s'ha pogut carregar l'historial" />;
  const entrades = dades?.entrades ?? [];
  return (
    <Panell titol="Historial de l'estat d'implantació" icona={History}>
      {entrades.length === 0 ? (
        <EstatBuit compacte icona={History} titol="Encara no hi ha canvis d'estat" text="Cada canvi (calculat o fixat a mà) quedarà registrat aquí amb la data, l'autor i el motiu." />
      ) : (
        <ol className="relative ml-6 border-l border-border space-y-16 py-4">
          {entrades.map((e) => {
            const nou = "color" in e.estatNou ? e.estatNou : null;
            const abans = e.estatAbans && "color" in e.estatAbans ? e.estatAbans : null;
            return (
              <li key={e.id} className="relative pl-18">
                <span className={`absolute -left-[7px] top-4 h-[12px] w-[12px] rounded-full border-2 border-surface ${e.manual ? "bg-amber-500" : "bg-brand"}`} aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-6">
                  {e.estatAbans ? <EstatBadge petit nom={e.estatAbans.nom} color={abans?.color} /> : <span className="text-[12px] text-text-tertiary">Sense estat</span>}
                  <ArrowRight size={12} className="text-text-tertiary" aria-label="passa a" />
                  <EstatBadge petit nom={e.estatNou.nom} color={nou?.color} />
                  <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
                    {e.manual ? <Hand size={11} aria-hidden="true" /> : <Sparkles size={11} aria-hidden="true" />}
                    {e.manual ? "Fixat a mà" : "Calculat"}
                  </span>
                </div>
                <p className="mt-4 text-[12px] text-text-secondary">
                  <time dateTime={e.data} title={dataHora(e.data)}>
                    {relatiu(e.data)}
                  </time>
                  {e.autor && <> · {e.autor}</>}
                </p>
                {e.motiu && <p className="mt-4 text-[12px] text-text-primary border-l-2 border-border pl-8">{e.motiu}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </Panell>
  );
}
