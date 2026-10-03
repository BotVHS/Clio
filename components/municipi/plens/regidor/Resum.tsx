"use client";

/**
 * Pestanya «Resum»: els indicadors principals, l'evolució del temps de
 * paraula, els temes, el que cal revisar (trencaments, contradiccions,
 * afirmacions falses, compromisos vençuts) i l'activitat recent.
 */

import { ArrowRight, BrainCircuit, Info } from "lucide-react";
import type { FitxaRegidor } from "@/lib/municipi-regidor-fitxa";
import { Cronologia, GraficTempsPerPle, TemesBarres } from "./Activitat";
import { Bloc, CitaMoment, Kpi, Origen, dataCurta, durada, fmtNum, fmtPct, usePerfils } from "./comu";

export type PestanyaFitxa = "resum" | "activitat" | "vots" | "debat" | "fets" | "personalitat" | "documents";

function Destacat({ n, text, onClick, tone }: { n: number; text: string; onClick: () => void; tone: "red" | "amber" | "slate" }) {
  const cls = { red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-800", slate: "bg-slate-100 text-slate-700" }[tone];
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-10 min-h-[44px] px-10 py-6 rounded-small text-left hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <span className={`inline-flex items-center justify-center min-w-[32px] h-[28px] px-6 rounded-small text-[13px] font-bold tabular-nums ${n ? cls : "bg-background text-text-tertiary"}`}>{n}</span>
        <span className={`flex-1 text-[13px] ${n ? "text-text-primary" : "text-text-tertiary"}`}>{text}</span>
        <ArrowRight size={14} className="text-text-tertiary shrink-0" aria-hidden />
      </button>
    </li>
  );
}

function PerfilPreview({ regidorId, onVes }: { regidorId: string; onVes: () => void }) {
  const q = usePerfils(regidorId, true);
  const darrer = q.data?.perfils.find((p) => p.estat === "COMPLETAT" && p.contingut);
  const enCurs = q.data?.perfils.some((p) => p.estat === "PENDENT" || p.estat === "PROCESSANT");
  return (
    <Bloc titol="Perfil de personalitat (IA)" accions={<BrainCircuit size={14} className="text-text-tertiary" aria-hidden />}>
      {q.isLoading ? (
        <div className="h-[60px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" />
      ) : darrer?.contingut ? (
        <>
          <p className="text-[13px] text-text-primary leading-relaxed line-clamp-5">{darrer.contingut.resum}</p>
          <p className="mt-6 text-[11px] text-text-tertiary">
            Estimació de la IA · confiança {darrer.contingut.confianca} % · {dataCurta(darrer.completatAt ?? darrer.createdAt)}
          </p>
        </>
      ) : (
        <p className="text-[12px] text-text-tertiary">{enCurs ? "Hi ha una anàlisi en curs." : "Encara no s'ha analitzat."}</p>
      )}
      <button type="button" onClick={onVes} className="mt-8 inline-flex items-center gap-4 min-h-[32px] text-[12px] font-semibold text-brand hover:text-brand-hover">
        Veure l&apos;anàlisi <ArrowRight size={13} aria-hidden />
      </button>
    </Bloc>
  );
}

export function SeccioResum({ f, onVes, potVeurePerfil }: { f: FitxaRegidor; onVes: (p: PestanyaFitxa) => void; potVeurePerfil: boolean }) {
  const a = f.activitat;
  const falsos = f.verificacions.perVeredicte.FALS + f.verificacions.perVeredicte.ENGANYOS;
  const vencuts = f.compromisos.items.filter((c) => c.vencut).length;
  const cites = f.citesClau.slice(0, 3);
  const avisos: string[] = [];
  if (!a.plensMandat) avisos.push("Cap ple transcrit dins del seu mandat.");
  else if (f.qualitat.plensMandatAmbAnalisi < a.plensMandat)
    avisos.push(`${a.plensMandat - f.qualitat.plensMandatAmbAnalisi} dels ${a.plensMandat} plens del seu mandat no tenen l'anàlisi IA acceptada: vots, preguntes, to i posicions són parcials.`);
  if (!f.qualitat.transversal.disponible) avisos.push("Sense anàlisi transversal acceptada: no hi ha verificació de fets ni cites clau.");

  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        <Kpi label="Plens amb intervenció" valor={`${fmtNum(a.plensAmbParaula)} / ${fmtNum(a.plensMandat)}`} detall={`Assistència activa ${fmtPct(a.assistenciaActiva)}`} />
        <Kpi label="Temps de paraula" valor={durada(a.segons)} detall={`${durada(a.segonsPerPle)} per ple`} />
        <Kpi label="Posició al consistori" valor={a.rangPerPle ? `${a.rangPerPle.posicio}a / ${a.rangPerPle.de}` : "—"} detall="Per temps per ple del mandat" />
        <Kpi label="Quota del temps del grup" valor={fmtPct(a.pctTempsGrup)} detall={`${fmtPct(a.pctTempsConsistori, 1)} del consistori`} />
        <Kpi label="Coincidència de vot amb el grup" valor={fmtPct(f.vots.coincidenciaGrup)} detall={`${fmtNum(f.vots.votacions)} votacions`} />
        <Kpi label="Preguntes fetes" valor={fmtNum(f.preguntes.fetes.length)} detall={f.preguntes.pctSatisfFetes != null ? `${fmtPct(f.preguntes.pctSatisfFetes)} ben respostes` : `${fmtNum(f.preguntes.rebudes.length)} rebudes`} />
        <Kpi label="Compromisos" valor={fmtNum(f.compromisos.items.length)} detall={f.compromisos.pctCompliment != null ? `Compliment ${fmtPct(f.compromisos.pctCompliment)}` : "Sense avaluar"} />
        <Kpi label="Interaccions" valor={fmtNum(f.interaccions.fetes + f.interaccions.rebudes)} detall={`${fmtNum(f.interaccions.fetes)} iniciades · ${fmtNum(f.interaccions.rebudes)} rebudes`} />
      </div>

      {avisos.length > 0 && (
        <div className="flex items-start gap-8 rounded-card border border-border bg-surface px-12 py-10">
          <Info size={14} className="text-text-tertiary shrink-0 mt-[2px]" aria-hidden />
          <ul className="text-[12px] text-text-secondary space-y-2">
            {avisos.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-12 lg:grid-cols-3">
        <Bloc titol="Temps de paraula per ple" className="lg:col-span-2" accions={<Origen tipus="CLIO" />}>
          <GraficTempsPerPle f={f} alt={150} />
          <button type="button" onClick={() => onVes("activitat")} className="mt-8 inline-flex items-center gap-4 min-h-[32px] text-[12px] font-semibold text-brand hover:text-brand-hover">
            Tota l&apos;activitat <ArrowRight size={13} aria-hidden />
          </button>
        </Bloc>
        <Bloc titol="Per revisar">
          <ul className="-mx-6 space-y-2">
            <Destacat n={f.vots.trencaments.length} text="Vots diferents del seu grup" tone="amber" onClick={() => onVes("vots")} />
            <Destacat n={f.contradiccions.length} text="Contradiccions" tone="red" onClick={() => onVes("fets")} />
            <Destacat n={falsos} text="Afirmacions falses o enganyoses" tone="red" onClick={() => onVes("fets")} />
            <Destacat n={vencuts} text="Compromisos vençuts i oberts" tone="amber" onClick={() => onVes("fets")} />
            <Destacat n={f.alertes.length} text="Alertes de la transversal" tone="slate" onClick={() => onVes("fets")} />
          </ul>
        </Bloc>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Temes on més parla" accions={<Origen tipus="CLIO" />}>
          <TemesBarres f={f} max={6} />
        </Bloc>
        {potVeurePerfil ? (
          <PerfilPreview regidorId={f.regidorId} onVes={() => onVes("personalitat")} />
        ) : (
          <Bloc titol="Cites clau" accions={<Origen tipus="TRANSVERSAL" />}>
            {cites.length ? (
              <ul className="space-y-10">
                {cites.map((c, i) => (
                  <li key={i}>
                    <CitaMoment text={c.cita} pleId={c.ref.pleId} inici={c.ref.inici} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-text-tertiary">Cap cita destacada a la transversal.</p>
            )}
          </Bloc>
        )}
      </div>

      {potVeurePerfil && cites.length > 0 && (
        <Bloc titol="Cites clau" accions={<Origen tipus="TRANSVERSAL" />}>
          <ul className="space-y-10">
            {cites.map((c, i) => (
              <li key={i}>
                <CitaMoment text={c.cita} pleId={c.ref.pleId} inici={c.ref.inici} />
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      <Bloc titol="Activitat recent">
        <Cronologia items={f.cronologia} max={5} />
      </Bloc>
    </div>
  );
}
