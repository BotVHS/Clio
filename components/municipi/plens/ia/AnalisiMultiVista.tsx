"use client";

/**
 * Previsualització compacta d'una anàlisi transversal (fase 2) per a la
 * quarantena: accepta la v1 antiga (text) i la v2 (dades) normalitzant-les
 * amb normalitzaMulti. El tauler complet és a Transversal.tsx.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle, CalendarDays, ClipboardCheck, Handshake, Layers, ListTree, MessageSquareWarning, Repeat, ShieldAlert, Sparkles, Target, TrendingUp, Vote,
} from "lucide-react";
import { normalitzaMulti } from "@/lib/municipi-plens-ia";
import { EstatCompromisBadge, LlistaLimitada, PleRef, Seccio, dataCurta, etiquetaCls, useRefs } from "./comu";
import { TileKpi } from "./transversal/grafics";
import {
  AlertaItem, AliancaItem, CanviVotItem, ContradiccioCard, Cronologia, FetCard, ItemContextCard, NovetatItem, OportunitatCard, PrediccioItem,
  PropostaRecuperadaItem, VulnerabilitatCard,
} from "./transversal/targetes";
import { TITOL_CONTEXT, llistesContext } from "./transversal/TabContext";

const OBERTES_INICI = ["mx-novetats", "mx-fets", "mx-alertes", "mx-verif"];

export function AnalisiMultiVista({ analisi }: { analisi: unknown }) {
  const { plens } = useRefs();
  const norm = useMemo(() => normalitzaMulti(analisi), [analisi]);
  const [obertes, setObertes] = useState<Set<string>>(() => new Set(OBERTES_INICI));
  const commuta = (id: string) =>
    setObertes((s) => {
      const n = new Set(Array.from(s));
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const a = norm?.analisi;
  const periode = useMemo(() => {
    const dates = (a?.pleIds ?? [])
      .map((id) => plens?.get(id)?.dataPle)
      .filter((d): d is string => !!d)
      .sort();
    return dates.length ? { de: dates[0], fins: dates[dates.length - 1] } : null;
  }, [a?.pleIds, plens]);

  if (!a) return <p className="text-[13px] text-text-secondary">No es pot mostrar el contingut en format llegible. Consulta&apos;l a «Veure JSON».</p>;

  const sec = (id: string, titol: string, n: number, icon: React.ReactNode, cos: React.ReactNode) =>
    n > 0 ? (
      <Seccio key={id} id={id} titol={titol} n={n} icon={icon} obert={obertes.has(id)} onToggle={() => commuta(id)}>
        {cos}
      </Seccio>
    ) : null;
  const context = llistesContext(a);

  return (
    <div className="space-y-12">
      <section aria-labelledby="mx-resum-t" className="bg-surface border border-border rounded-card shadow-card px-14 py-12">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <h3 id="mx-resum-t" className={etiquetaCls}>
            {norm.v1 ? "Resum (format antic, v1)" : "Resum"}
          </h3>
          <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
            <Layers size={12} className="text-text-tertiary" aria-hidden /> {a.pleIds.length} plens
            {a.base.pleIdsNous.length > 0 && !norm.v1 && <> · {a.base.pleIdsNous.length} de nous</>}
            {periode && (
              <>
                {" "}
                · {dataCurta(periode.de)} – {dataCurta(periode.fins)}
              </>
            )}
          </span>
        </div>
        {a.titular && !norm.v1 && <p className="mt-6 text-[15px] font-semibold text-text-primary break-words">{a.titular}</p>}
        <p className="mt-6 text-[13px] leading-relaxed text-text-primary whitespace-pre-line break-words max-w-[75ch]">{a.resum}</p>
        {a.base.pleIdsNous.length > 0 && !norm.v1 && (
          <ul className="mt-8 flex flex-wrap gap-4" aria-label="Plens nous">
            {a.base.pleIdsNous.slice(0, 10).map((p) => (
              <li key={p}>
                <PleRef id={p} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {a.limitacions.length > 0 && (
        <div role="note" className="rounded-small border border-amber-200 bg-amber-50 px-12 py-10">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-800">
            <AlertTriangle size={13} aria-hidden /> Limitacions indicades per la IA
          </p>
          <ul className="mt-6 space-y-3 list-disc pl-18 text-[12px] text-amber-900 leading-relaxed">
            {a.limitacions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {a.kpis.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-8">
          {a.kpis.map((k) => (
            <TileKpi key={k.clau} titol={k.titol} valor={k.valor} unitat={k.unitat} nota={k.nota} origen="IA" />
          ))}
        </div>
      )}

      {sec("mx-novetats", "Novetats", a.novetats.length, <Sparkles size={14} />, (
        <ul>
          {a.novetats.map((n, i) => (
            <NovetatItem key={i} n={n} />
          ))}
        </ul>
      ))}
      {sec("mx-verif", "Compromisos verificats", a.verificacionsCompromisos.length, <ClipboardCheck size={14} />, (
        <ul className="space-y-6">
          {a.verificacionsCompromisos.map((v, i) => (
            <li key={i} className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
              <EstatCompromisBadge estat={v.estat} />
              <span className="flex-1 min-w-0 break-words">{v.nota}</span>
              {v.pleId && <PleRef id={v.pleId} />}
            </li>
          ))}
        </ul>
      ))}
      {sec("mx-alertes", "Alertes", a.alertes.length, <AlertTriangle size={14} />, (
        <ul className="space-y-6">
          {a.alertes.map((x, i) => (
            <AlertaItem key={i} a={x} />
          ))}
        </ul>
      ))}
      {sec("mx-fets", "Verificació de fets", a.verificacions.length, <MessageSquareWarning size={14} />, (
        <LlistaLimitada items={a.verificacions} max={6} className="space-y-8" render={(v, i) => <li key={i}><FetCard v={v} /></li>} />
      ))}
      {sec("mx-contradiccions", "Contradiccions", a.contradiccionsTransversals.length, <Repeat size={14} />, (
        <LlistaLimitada items={a.contradiccionsTransversals} max={6} className="space-y-8" render={(c, i) => <li key={i}><ContradiccioCard c={c} /></li>} />
      ))}
      {sec("mx-oportunitats", "Oportunitats", a.oportunitats.length, <Target size={14} />, (
        <LlistaLimitada items={a.oportunitats} max={6} className="space-y-8" render={(o, i) => <li key={i}><OportunitatCard o={o} /></li>} />
      ))}
      {sec("mx-vulnerabilitats", "Vulnerabilitats", a.vulnerabilitats.length, <ShieldAlert size={14} />, (
        <LlistaLimitada items={a.vulnerabilitats} max={6} className="space-y-8" render={(v, i) => <li key={i}><VulnerabilitatCard v={v} /></li>} />
      ))}
      {sec("mx-canvisVot", "Canvis de vot", a.canvisVot.length, <Vote size={14} />, (
        <LlistaLimitada items={a.canvisVot} max={6} className="space-y-8" render={(c, i) => <li key={i}><CanviVotItem c={c} /></li>} />
      ))}
      {sec("mx-aliances", "Aliances", a.aliances.length, <Handshake size={14} />, (
        <ul className="space-y-8">
          {a.aliances.map((x, i) => (
            <AliancaItem key={i} a={x} />
          ))}
        </ul>
      ))}
      {sec("mx-recuperades", "Propostes recuperades", a.propostesRecuperades.length, <Repeat size={14} />, (
        <ul className="space-y-8">
          {a.propostesRecuperades.map((p, i) => (
            <li key={i}>
              <PropostaRecuperadaItem p={p} />
            </li>
          ))}
        </ul>
      ))}
      {sec("mx-prediccions", "Prediccions", a.prediccions.length, <TrendingUp size={14} />, (
        <ul>
          {a.prediccions.map((p, i) => (
            <PrediccioItem key={i} p={p} />
          ))}
        </ul>
      ))}
      {sec("mx-cronologia", "Cronologia", a.cronologia.length, <CalendarDays size={14} />, <Cronologia items={a.cronologia} />)}
      {context.map((l) =>
        sec(`mx-${l.clau}`, TITOL_CONTEXT[l.clau] ?? l.clau, l.items.length, <ListTree size={14} />, (
          <LlistaLimitada items={l.items} max={8} className="space-y-8" render={(it, i) => <ItemContextCard key={i} it={it} />} />
        )),
      )}
    </div>
  );
}
