"use client";

/**
 * «Les meves peticions»: sol·licituds d'ajuda i incidències de la persona, amb l'estat en
 * paraules, la darrera resposta de la coordinació i el que encara és a la cua local.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, HandHelping, Inbox, Siren } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type ElementCua, type ElementsCampResposta, type TipusSollicitud } from "@/lib/diad-contracte";
import { tipusIncidencia } from "@/lib/diad-incidencies";
import { estatObert } from "@/lib/diad-core";
import { api, missatgeError } from "../api";
import { useCua } from "../ContextCamp";
import { PassosSollicitud, PillEstatElement, PillSortida, useRellotge } from "../comuns";
import { idServidor } from "../cuaCore";
import { durada, fa } from "../format";
import { EnllacCamp, navega } from "../navegacio";
import { BotoCamp, CapcaleraPantalla, Esquelet, EstatBuit, EstatError } from "../ui";

type Pestanya = "sollicituds" | "incidencies";

export function Peticions({ pestanya: inicial }: { pestanya: Pestanya }) {
  const [pestanya, setPestanya] = useState<Pestanya>(inicial);
  const [filtre, setFiltre] = useState<"obertes" | "tancades">("obertes");
  const { items: cua } = useCua();
  const ara = useRellotge();
  const [dades, setDades] = useState<Record<Pestanya, ElementCua[] | null>>({ sollicituds: null, incidencies: null });
  const [error, setError] = useState<string | null>(null);
  const [carregant, setCarregant] = useState(false);

  const carrega = useCallback(async () => {
    setCarregant(true);
    try {
      const [s, i] = await Promise.all([api<ElementsCampResposta>(DIAD_RUTES.public.sollicituds), api<ElementsCampResposta>(DIAD_RUTES.public.incidencies)]);
      setDades({ sollicituds: s.items, incidencies: i.items });
      setError(null);
    } catch (e) {
      setError(missatgeError(e, "No s'han pogut carregar les peticions."));
    } finally {
      setCarregant(false);
    }
  }, []);

  useEffect(() => {
    void carrega();
    const t = setInterval(() => document.visibilityState === "visible" && void carrega(), 30_000);
    return () => clearInterval(t);
  }, [carrega]);

  const tipusCua = pestanya === "sollicituds" ? "sollicitud" : "incidencia";
  const llista = dades[pestanya];
  const idsServidor = useMemo(() => new Set((llista ?? []).map((x) => x.id)), [llista]);
  // Elements de la cua que el servidor encara no retorna (pendents o just enviats)
  const locals = cua.filter((e) => e.tipus === tipusCua && !idsServidor.has(idServidor(e) ?? "")).sort((a, b) => b.creatAt - a.creatAt);
  const filtrats = (llista ?? []).filter((x) => (filtre === "obertes" ? estatObert(x.estat) : !estatObert(x.estat)));
  const obertes = (llista ?? []).filter((x) => estatObert(x.estat)).length;

  return (
    <>
      <CapcaleraPantalla titol="Les meves peticions" />
      <div role="tablist" aria-label="Tipus" className="mb-12 grid grid-cols-2 gap-4 rounded-small bg-surface p-4 shadow-card">
        {(
          [
            ["sollicituds", "Ajuda", HandHelping],
            ["incidencies", "Incidències", Siren],
          ] as const
        ).map(([k, t, I]) => (
          <button key={k} role="tab" aria-selected={pestanya === k} onClick={() => setPestanya(k)} className={`flex min-h-[48px] items-center justify-center gap-6 rounded-small text-[15px] font-semibold ${pestanya === k ? "bg-brand text-white" : "text-text-secondary"}`}>
            <I size={18} aria-hidden="true" />
            {t}
          </button>
        ))}
      </div>
      <div className="mb-12 flex gap-8">
        {(
          [
            ["obertes", `Obertes${llista ? ` (${obertes})` : ""}`],
            ["tancades", "Tancades"],
          ] as const
        ).map(([k, t]) => (
          <button key={k} aria-pressed={filtre === k} onClick={() => setFiltre(k)} className={`min-h-[44px] rounded-pill border-2 px-14 text-[14px] font-semibold ${filtre === k ? "border-brand bg-brand-light text-brand" : "border-border bg-surface text-text-primary"}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-12" aria-busy={carregant && !llista}>
        {filtre === "obertes" &&
          locals.map((e) => (
            <EnllacCamp key={e.id} a={`/${tipusCua}/${e.id}`} className="block rounded-card border border-indigo-200 bg-surface p-14 shadow-card">
              <div className="flex items-center justify-between gap-8">
                <span className="text-[15px] font-semibold text-text-primary">{e.etiqueta.replace(/^(Incidència|Sol·licitud) · /, "")}</span>
                <PillSortida e={e} />
              </div>
              <p className="mt-4 text-[13px] text-text-secondary">Creada {fa(e.creatAt, ara)}</p>
            </EnllacCamp>
          ))}

        {!llista && !error && [0, 1, 2].map((i) => <Esquelet key={i} className="h-[96px]" />)}
        {error && !llista && <EstatError text={error} onReintenta={() => void carrega()} carregant={carregant} />}
        {error && llista && <p className="text-[13px] text-amber-800">No s&apos;ha pogut actualitzar. Mostrem l&apos;última llista.</p>}

        {llista && filtrats.length === 0 && locals.length === 0 && (
          <EstatBuit
            icona={pestanya === "sollicituds" ? HandHelping : Inbox}
            titol={filtre === "tancades" ? "No n'hi ha cap de tancada" : pestanya === "sollicituds" ? "No has fet cap sol·licitud" : "Encara no hi ha incidències"}
            text={filtre === "obertes" ? (pestanya === "sollicituds" ? "Si necessites res, toca «Demana ajuda»." : "Si en veus una, toca el botó vermell.") : undefined}
          >
            {filtre === "obertes" && (
              <BotoCamp ample variant={pestanya === "sollicituds" ? "primari" : "perill"} onClick={() => navega(pestanya === "sollicituds" ? "/sollicitud/nova" : "/incidencia/nova")}>
                {pestanya === "sollicituds" ? "Demana ajuda" : "Registra una incidència"}
              </BotoCamp>
            )}
          </EstatBuit>
        )}

        {filtrats.map((el) => (
          <TargetaElement key={el.id} el={el} ara={ara} />
        ))}
      </div>
    </>
  );
}

function TargetaElement({ el, ara }: { el: ElementCua; ara: number }) {
  const titol = el.kind === "SOLLICITUD" ? DIAD_ETIQUETES.tipusSollicitud[el.codi as TipusSollicitud] ?? el.titol : tipusIncidencia(el.codi)?.titol ?? el.titol;
  const esperant = estatObert(el.estat) && !el.primeraRespostaAt && el.sla.esperaMinuts > 10;
  return (
    <EnllacCamp a={`/${el.kind === "SOLLICITUD" ? "sollicitud" : "incidencia"}/${el.id}`} className="block rounded-card border border-border bg-surface p-14 shadow-card hover:shadow-card-hover">
      <div className="flex items-start justify-between gap-8">
        <p className="text-[15px] font-semibold leading-snug text-text-primary">{titol}</p>
        <ChevronRight size={18} className="mt-2 shrink-0 text-text-secondary" aria-hidden="true" />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-6">
        <PillEstatElement el={el} />
        {el.prioritat === "URGENT" && <span className="text-[12px] font-bold text-red-700">Urgent</span>}
      </div>
      <p className={`mt-6 text-[13px] ${esperant ? "font-semibold text-amber-800" : "text-text-secondary"}`}>
        {el.kind === "SOLLICITUD" ? "Demanada" : "Registrada"} {fa(el.createdAt, ara)}
        {esperant ? ` · sense resposta fa ${durada(el.sla.esperaMinuts)}` : ""}
      </p>
      {el.darrerMissatge && (
        <div className="mt-8 rounded-small bg-sky-50 p-10 text-[14px] text-sky-950">
          <p className="line-clamp-2">«{el.darrerMissatge.text}»</p>
          <p className="mt-2 text-[12px] text-sky-800">
            {el.darrerMissatge.autor ?? "Coordinació"} · {fa(el.darrerMissatge.at, ara)}
          </p>
        </div>
      )}
      {el.kind === "SOLLICITUD" && (
        <div className="mt-10">
          <PassosSollicitud el={el} />
        </div>
      )}
    </EnllacCamp>
  );
}
