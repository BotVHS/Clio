"use client";

/**
 * Pestanya «Anàlisi»: viabilitat i previsió (AnalisiMocio) i esmenes
 * previstes (EsmenesPrevistesMocio), amb checklist marcable.
 */

import {
  AlertTriangle,
  Ban,
  CheckSquare,
  Coins,
  Compass,
  Handshake,
  Landmark,
  Lightbulb,
  ListChecks,
  Pencil,
  Scale,
  ScanSearch,
  ShieldAlert,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/municipi/tauler/ui";
import { BotoCopia, Seccio } from "@/components/municipi/decrets/detall/comu";
import { Bloc, Vinyetes, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import type { AnalisiMocio, EsmenesPrevistesMocio, MocioDetall } from "@/lib/municipi-mocions-api";
import { NivellXip, Probabilitat } from "../ui";
import { BotoIA, useMocioCtx } from "./context";

const COMPETENCIA: Record<AnalisiMocio["competencia"]["tipus"], { label: string; cls: string; ajuda: string }> = {
  PROPIA: { label: "Competència pròpia", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", ajuda: "L'Ajuntament pot actuar directament." },
  DELEGADA: { label: "Competència delegada", cls: "bg-sky-50 text-sky-700 border-sky-200", ajuda: "Exercida per delegació d'una altra administració." },
  IMPROPIA: { label: "Competència impròpia", cls: "bg-amber-50 text-amber-800 border-amber-200", ajuda: "Requereix informes de sostenibilitat i de no duplicitat." },
  ALIENA: { label: "Competència aliena", cls: "bg-rose-50 text-rose-700 border-rose-200", ajuda: "Cal «instar» l'administració competent." },
};

const SENTIT_PREVIST: Record<AnalisiMocio["previsioVots"][number]["sentit"], { label: string; cls: string; barra: string }> = {
  FAVOR: { label: "A favor", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", barra: "bg-emerald-500" },
  CONTRA: { label: "En contra", cls: "bg-rose-50 text-rose-700 border-rose-200", barra: "bg-rose-500" },
  ABSTENCIO: { label: "Abstenció", cls: "bg-amber-50 text-amber-800 border-amber-200", barra: "bg-amber-400" },
  INCERT: { label: "Incert", cls: "bg-slate-50 text-slate-600 border-slate-200", barra: "bg-slate-300" },
};

const RESPOSTA: Record<EsmenesPrevistesMocio["esmenes"][number]["resposta"], { label: string; cls: string }> = {
  ACCEPTAR: { label: "Acceptar", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  TRANSACCIONAR: { label: "Transaccionar", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  REBUTJAR: { label: "Rebutjar", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const TIPUS_ESMENA_CURT: Record<EsmenesPrevistesMocio["esmenes"][number]["tipus"], string> = {
  TOTALITAT: "Totalitat",
  MODIFICACIO: "Modificació",
  ADDICIO: "Addició",
  SUPRESSIO: "Supressió",
};

export function TabAnalisi() {
  const { m } = useMocioCtx();
  return (
    <div className="space-y-16">
      {m.analisi ? <Analisi a={m.analisi} m={m} /> : <SenseAnalisi />}
      <Esmenes />
    </div>
  );
}

function SenseAnalisi() {
  const { m } = useMocioCtx();
  const senseText = !m.exposicioMotius.trim() && m.acords.length === 0;
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<ScanSearch size={20} />}
        title="Encara no s'ha analitzat"
        text={
          senseText
            ? "Redacta primer la moció (o deixa que la IA ho faci): l'anàlisi revisa el text concret."
            : "La IA revisarà si és competència municipal, l'encaix jurídic, el cost i els informes que caldran, la coherència amb el partit i com votarà previsiblement cada grup."
        }
        action={<BotoIA operacio="ANALITZAR" label="Analitza la moció" variant="primary" />}
      />
    </div>
  );
}

function Analisi({ a, m }: { a: AnalisiMocio; m: MocioDetall }) {
  const { potEditar, desa } = useMocioCtx();
  const comp = COMPETENCIA[a.competencia.tipus];
  const fetes = a.checklist.filter((c) => c.feta).length;
  const perGrup = new Map(m.grups.map((g) => [g.id, g]));
  const perNom = new Map(m.grups.map((g) => [(g.sigles || g.nom).toLowerCase(), g]));
  const vots = a.previsioVots.map((v) => ({ ...v, g: (v.grupId ? perGrup.get(v.grupId) : undefined) ?? perNom.get(v.grup.toLowerCase()) }));
  const compte = vots.reduce<Record<string, number>>((acc, v) => ({ ...acc, [v.sentit]: (acc[v.sentit] ?? 0) + 1 }), {});

  return (
    <div className="space-y-16">
      <section aria-label="Resum de l'anàlisi" className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16">
        <div className="flex flex-col md:flex-row gap-16">
          <div className="md:w-[280px] md:shrink-0">
            {a.probabilitatAprovacio != null ? <Probabilitat valor={a.probabilitatAprovacio} mida="lg" /> : <p className="text-[13px] text-text-secondary">Sense estimació de probabilitat.</p>}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] leading-relaxed text-text-primary">{a.resum}</p>
            <div className="mt-10 flex flex-wrap items-center gap-8">
              <span className="text-[11px] text-text-tertiary">Analitzada {tempsRelatiu(m.analisiAt)}</span>
              <span className="flex-1" />
              <BotoIA operacio="ANALITZAR" label="Torna a analitzar" size="sm" />
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <Seccio id="analisi-competencia" titol="Competència municipal" icon={<Landmark size={14} />}>
          <p className="flex flex-wrap items-center gap-6">
            <span className={`inline-flex px-8 py-[2px] rounded-pill border text-[11px] font-semibold ${comp.cls}`}>{comp.label}</span>
            <span className="text-[11px] text-text-tertiary">{comp.ajuda}</span>
          </p>
          <p className="mt-8 text-[13px] leading-relaxed text-text-primary">{a.competencia.explicacio}</p>
          {a.competencia.normativa.length > 0 && (
            <Bloc titol="Normativa" className="mt-10">
              <Vinyetes items={a.competencia.normativa} />
            </Bloc>
          )}
        </Seccio>

        <Seccio id="analisi-juridica" titol="Viabilitat jurídica" icon={<Scale size={14} />} dreta={<NivellXip nivell={a.viabilitatJuridica.nivell} bo prefix="Viabilitat" />}>
          <p className="text-[13px] leading-relaxed text-text-primary">{a.viabilitatJuridica.explicacio}</p>
          {a.viabilitatJuridica.riscImpugnacio && (
            <p className="mt-8 flex gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-6 text-[12px] text-amber-900">
              <ShieldAlert size={13} className="shrink-0 mt-2" aria-hidden /> {a.viabilitatJuridica.riscImpugnacio}
            </p>
          )}
        </Seccio>

        <Seccio id="analisi-economia" titol="Impacte econòmic i informes" icon={<Coins size={14} />}>
          <p className="flex flex-wrap items-center gap-6">
            <span
              className={`inline-flex px-8 py-[2px] rounded-pill border text-[11px] font-semibold ${
                a.impacteEconomic.teImpacte ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {a.impacteEconomic.teImpacte ? "Té impacte econòmic" : "Sense impacte econòmic directe"}
            </span>
            {a.impacteEconomic.estimacio && <span className="text-[12px] font-semibold text-text-primary">{a.impacteEconomic.estimacio}</span>}
            {a.impacteEconomic.requereixInformeIntervencio && (
              <span className="inline-flex px-8 py-[2px] rounded-pill border text-[11px] font-semibold bg-rose-50 text-rose-700 border-rose-200">Cal informe d&apos;intervenció</span>
            )}
          </p>
          <p className="mt-8 text-[13px] leading-relaxed text-text-primary">{a.impacteEconomic.explicacio}</p>
          {a.informesPreceptius.length > 0 && (
            <Bloc titol="Informes preceptius" className="mt-10">
              <Vinyetes items={a.informesPreceptius} />
            </Bloc>
          )}
        </Seccio>

        <Seccio id="analisi-coherencia" titol="Coherència" icon={<Compass size={14} />}>
          <div className="space-y-10">
            <Bloc titol="Amb el partit">
              <p className="text-[13px] leading-relaxed text-text-primary">{a.coherencia.ambPartit}</p>
            </Bloc>
            {a.coherencia.ambProgramaElectoral && (
              <Bloc titol="Amb el programa electoral">
                <p className="text-[13px] leading-relaxed text-text-primary">{a.coherencia.ambProgramaElectoral}</p>
              </Bloc>
            )}
            {a.coherencia.contradiccions.length > 0 && (
              <div className="rounded-small border border-amber-200 bg-amber-50 px-10 py-8">
                <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-900">
                  <AlertTriangle size={13} aria-hidden /> Possibles contradiccions
                </p>
                <Vinyetes items={a.coherencia.contradiccions} className="mt-4 text-amber-900" />
              </div>
            )}
          </div>
        </Seccio>
      </div>

      <Seccio
        id="analisi-vots"
        titol="Previsió de vot"
        icon={<Users size={14} />}
        n={vots.length}
        dreta={
          <span className="text-[11px] text-text-secondary tabular-nums">
            {compte.FAVOR ?? 0} a favor · {compte.CONTRA ?? 0} en contra · {compte.ABSTENCIO ?? 0} abst.{compte.INCERT ? ` · ${compte.INCERT} incerts` : ""}
          </span>
        }
      >
        {vots.length > 0 && (
          <div className="flex h-[8px] rounded-full overflow-hidden bg-slate-100 gap-[1px] mb-12" aria-hidden>
            {vots.map((v, i) => (
              <span key={i} className={`flex-1 h-full ${SENTIT_PREVIST[v.sentit].barra}`} />
            ))}
          </div>
        )}
        <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
          {vots.map((v, i) => (
            <li key={`${v.grup}-${i}`} className="px-14 sm:px-16 py-10 flex flex-col sm:flex-row sm:items-start gap-6 sm:gap-12">
              <div className="flex items-center gap-8 sm:w-[200px] sm:shrink-0 min-w-0">
                <span className="w-[10px] h-[10px] rounded-[2px] shrink-0 border border-black/5" style={{ backgroundColor: v.g?.color ?? "#94a3b8" }} aria-hidden />
                <span className="text-[13px] font-semibold text-text-primary truncate" title={v.g?.nom ?? v.grup}>
                  {v.g ? v.g.sigles || v.g.nom : v.grup}
                </span>
                {v.g?.govern && <span className="text-[9px] font-bold uppercase tracking-wide text-text-tertiary">govern</span>}
              </div>
              <div className="flex flex-wrap items-center gap-6 sm:w-[190px] sm:shrink-0">
                <span className={`inline-flex px-8 py-[2px] rounded-pill border text-[11px] font-semibold ${SENTIT_PREVIST[v.sentit].cls}`}>{SENTIT_PREVIST[v.sentit].label}</span>
                <NivellXip nivell={v.confianca} bo prefix="confiança" />
              </div>
              <p className="flex-1 text-[12px] leading-relaxed text-text-secondary">{v.motiu}</p>
            </li>
          ))}
        </ul>
        {a.aliats.length > 0 && (
          <p className="mt-12 flex flex-wrap items-center gap-6 text-[12px]">
            <Handshake size={13} className="text-text-tertiary" aria-hidden />
            <span className="text-text-secondary">Aliats possibles:</span>
            {a.aliats.map((x) => (
              <span key={x} className="px-8 py-[1px] rounded-pill border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                {x}
              </span>
            ))}
          </p>
        )}
      </Seccio>

      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <Seccio id="analisi-riscos" titol="Riscos" icon={<ShieldAlert size={14} />} n={a.riscos.length}>
          {a.riscos.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Cap risc rellevant.</p>
          ) : (
            <ul className="space-y-10">
              {a.riscos.map((r, i) => (
                <li key={i}>
                  <p className="flex items-start gap-6 text-[13px] font-medium text-text-primary">
                    <NivellXip nivell={r.nivell} /> <span className="flex-1">{r.risc}</span>
                  </p>
                  <p className="mt-2 pl-4 text-[12px] text-text-secondary leading-relaxed">
                    <span className="font-semibold text-text-primary">Com evitar-ho:</span> {r.mitigacio}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Seccio>
        <Seccio id="analisi-millores" titol="Millores proposades" icon={<Lightbulb size={14} />} n={a.millores.length} dreta={<BotoIA operacio="MILLORAR" label="Aplica-les" size="sm" />}>
          {a.millores.length === 0 ? <p className="text-[12px] text-text-tertiary">Cap millora proposada.</p> : <Vinyetes items={a.millores} />}
        </Seccio>
      </div>

      <Seccio
        id="analisi-checklist"
        titol="Abans de registrar-la"
        icon={<ListChecks size={14} />}
        dreta={
          a.checklist.length > 0 ? (
            <span className="text-[11px] font-semibold tabular-nums text-text-secondary">
              {fetes} de {a.checklist.length}
            </span>
          ) : undefined
        }
      >
        {a.checklist.length > 0 && (
          <div
            role="progressbar"
            aria-label="Checklist completada"
            aria-valuemin={0}
            aria-valuemax={a.checklist.length}
            aria-valuenow={fetes}
            className="h-[4px] rounded-full bg-slate-100 overflow-hidden mb-10"
          >
            <div className="h-full rounded-full bg-emerald-500 transition-all motion-reduce:transition-none" style={{ width: `${(fetes / a.checklist.length) * 100}%` }} />
          </div>
        )}
        <ul className="space-y-2">
          {a.checklist.map((c, i) => (
            <li key={i}>
              <label className={`flex items-start gap-10 min-h-[36px] py-6 px-6 -mx-6 rounded-small ${potEditar ? "cursor-pointer hover:bg-background" : ""}`}>
                <input
                  type="checkbox"
                  checked={c.feta}
                  disabled={!potEditar}
                  onChange={(e) => void desa({ checklist: { index: i, feta: e.target.checked } })}
                  className="mt-[2px] w-[16px] h-[16px] accent-[#0f4c81] shrink-0"
                />
                <span className={`text-[13px] leading-relaxed ${c.feta ? "text-text-tertiary line-through" : "text-text-primary"}`}>{c.tasca}</span>
              </label>
            </li>
          ))}
        </ul>
        {fetes === a.checklist.length && a.checklist.length > 0 && (
          <p className="mt-8 inline-flex items-center gap-6 text-[12px] font-semibold text-emerald-700">
            <CheckSquare size={13} aria-hidden /> Tot a punt per registrar-la
          </p>
        )}
      </Seccio>
    </div>
  );
}

function Esmenes() {
  const { m } = useMocioCtx();
  const e = m.esmenesPrevistes;
  return (
    <Seccio
      id="analisi-esmenes"
      titol="Esmenes previstes"
      icon={<Pencil size={14} />}
      n={e?.esmenes.length}
      subtitol={e ? `Generades ${tempsRelatiu(m.esmenesPrevistesAt)}` : "Quines esmenes presentarà previsiblement cada grup i com respondre-hi."}
      dreta={<BotoIA operacio="ESMENES" label={e ? "Torna a preveure" : "Preveu les esmenes"} size="sm" />}
    >
      {!e ? (
        <p className="text-[12px] text-text-tertiary">Encara no s&apos;han previst. Útil quan el text ja és gairebé definitiu.</p>
      ) : (
        <div className="space-y-12">
          {e.liniesVermelles.length > 0 && (
            <div className="rounded-small border border-rose-200 bg-rose-50 px-12 py-10">
              <p className="flex items-center gap-6 text-[12px] font-semibold text-rose-800">
                <Ban size={13} aria-hidden /> Línies vermelles: no acceptar
              </p>
              <Vinyetes items={e.liniesVermelles} className="mt-4 text-rose-900" />
            </div>
          )}
          <ul className="space-y-10">
            {e.esmenes.map((x, i) => {
              const g = m.grups.find((gr) => (gr.sigles || gr.nom).toLowerCase() === x.grup.toLowerCase() || gr.nom.toLowerCase() === x.grup.toLowerCase());
              return (
                <li key={i} className="rounded-small border border-border p-12 space-y-6">
                  <p className="flex flex-wrap items-center gap-6">
                    <span className="inline-flex items-center gap-5 text-[13px] font-semibold text-text-primary">
                      <span className="w-[9px] h-[9px] rounded-[2px]" style={{ backgroundColor: g?.color ?? "#94a3b8" }} aria-hidden />
                      {x.grup}
                    </span>
                    <span className="text-[11px] text-text-tertiary">
                      {TIPUS_ESMENA_CURT[x.tipus]}
                      {x.punt != null ? ` · acord ${x.punt}` : ""}
                    </span>
                    <NivellXip nivell={x.probabilitat} bo prefix="probabilitat" />
                    <span className="flex-1" />
                    <span className={`inline-flex px-8 py-[2px] rounded-pill border text-[11px] font-semibold ${RESPOSTA[x.resposta].cls}`}>{RESPOSTA[x.resposta].label}</span>
                  </p>
                  <p className="text-[13px] leading-relaxed text-text-primary">{x.textPrevist}</p>
                  <p className="text-[12px] leading-relaxed text-text-secondary">
                    <span className="font-semibold text-text-primary">Per què:</span> {x.motiu}
                  </p>
                  {x.textTransaccional && (
                    <div className="flex items-start gap-6 rounded-small border border-sky-200 bg-sky-50 px-10 py-8">
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-sky-800">Text transaccional</p>
                        <p className="mt-2 text-[13px] leading-relaxed text-text-primary">{x.textTransaccional}</p>
                      </div>
                      <BotoCopia text={x.textTransaccional} label="Copia el text transaccional" />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Seccio>
  );
}
