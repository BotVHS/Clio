"use client";

/**
 * Pestanya «Personalitat IA»: anàlisi del perfil polític i comunicatiu feta pel
 * model propi (RunPod) a partir de totes les dades de la fitxa, les
 * transcripcions i els documents adjunts. És una estimació de la IA sobre el
 * comportament públic, no cap diagnòstic.
 *
 * Veure-la: permís «Perfil de personalitat (IA)» o administrador.
 * Llançar-la: només administradors.
 */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BrainCircuit, Clock, FileText, Info, Loader2, Shield, ShieldAlert, Sparkles, Swords, Target, ThumbsDown, ThumbsUp, Trophy } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, Modal } from "@/components/municipi/tauler/ui";
import {
  AMBIT_ACCIO_LABEL, BIG_FIVE, BIG_FIVE_DESC, BIG_FIVE_LABEL, compararPerfils, DEBAT_COLOR, DEBAT_LABEL, EIXOS, ESTIL_COMUNICATIU, ESTIL_DEBAT, ESTIL_LABEL, IMPACTE_LABEL,
  PRIORITAT_LABEL, TERMINI_LABEL, TIPUS_RELACIO_LABEL,
  type Impacte, type PerfilDto, type PerfilIA, type Prioritat, type PuntPerfil, type RefPerfil,
} from "@/lib/municipi-regidor-perfil";
import { plensFetch } from "../usePlens";
import {
  BarraApilada, Bloc, Buit, CitaMoment, Delta, Donut, EixIdeologic, ErrorCarrega, Llegenda, Mesura, MomentLink, PALETA, Radar, RegidorLink, GrupXip,
  dataCurta, durada, fitxaKey, fmtNum, tempsRelatiu, usePerfils,
} from "./comu";

function Evidencies({ refs }: { refs: RefPerfil[] }) {
  if (!refs.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-4">
      {refs.map((r, i) => (
        <MomentLink key={i} pleId={r.pleId} inici={r.inici} ambPle />
      ))}
    </div>
  );
}

function ConfiancaBadge({ v }: { v: number }) {
  const cls = v >= 70 ? "bg-emerald-50 text-emerald-800 border-emerald-200" : v >= 40 ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-red-50 text-red-700 border-red-200";
  const t = v >= 70 ? "alta" : v >= 40 ? "mitjana" : "baixa";
  return (
    <span className={`inline-flex items-center gap-4 h-[24px] px-8 rounded-pill border text-[11px] font-semibold ${cls}`} title="Confiança global declarada pel model">
      Confiança {t} · {v} %
    </span>
  );
}

function LlistaEvidencies({ items, buit }: { items: Array<{ text: string; evidencies: RefPerfil[] }>; buit: string }) {
  if (!items.length) return <Buit text={buit} />;
  return (
    <ul className="space-y-10">
      {items.map((x, i) => (
        <li key={i} className="text-[13px] text-text-primary leading-relaxed">
          {x.text}
          <Evidencies refs={x.evidencies} />
        </li>
      ))}
    </ul>
  );
}

const CLS_PRIORITAT: Record<Prioritat, string> = {
  ALTA: "bg-red-50 text-red-700 border-red-200",
  MITJANA: "bg-amber-50 text-amber-800 border-amber-200",
  BAIXA: "bg-slate-100 text-slate-700 border-slate-200",
};
const CLS_IMPACTE: Record<Impacte, string> = {
  ALT: "bg-indigo-50 text-indigo-800 border-indigo-200",
  MITJA: "bg-slate-100 text-slate-700 border-slate-200",
  BAIX: "bg-slate-50 text-slate-500 border-slate-200",
};

function Xip({ text, cls }: { text: string; cls: string }) {
  return <span className={`inline-flex items-center h-[20px] px-6 rounded-pill border text-[10px] font-semibold whitespace-nowrap ${cls}`}>{text}</span>;
}

/** Títol d'una secció estratègica amb icona */
function TitolSeccio({ icona, text }: { icona: React.ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-6">
      <span aria-hidden className="text-text-secondary">{icona}</span>
      {text}
    </span>
  );
}

/** Text d'un camp amb etiqueta (p. ex. «Quan fer-la servir») */
function Camp({ etiqueta, text }: { etiqueta: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div className="mt-6">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">{etiqueta}</p>
      <p className="mt-2 text-[12px] text-text-secondary leading-relaxed">{text}</p>
    </div>
  );
}

/** Punts forts o febles detallats (els perfils antics només tenen text) */
function LlistaPunts({ items, buit, to, etiquetaContext }: { items: PuntPerfil[]; buit: string; to: "fort" | "feble"; etiquetaContext: string }) {
  if (!items.length) return <Buit text={buit} />;
  const vora = to === "fort" ? "border-l-emerald-500" : "border-l-red-500";
  return (
    <ol className="grid gap-10 md:grid-cols-2">
      {items.map((x, i) => (
        <li key={i} className={`min-w-0 rounded-small border border-border border-l-[3px] ${vora} bg-background px-10 py-8`}>
          <div className="flex flex-wrap items-start gap-6">
            <p className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary leading-snug">{x.titol || x.text}</p>
            {x.impacte && <Xip text={IMPACTE_LABEL[x.impacte]} cls={CLS_IMPACTE[x.impacte]} />}
          </div>
          {x.titol && <p className="mt-4 text-[12px] text-text-primary leading-relaxed">{x.text}</p>}
          <Camp etiqueta={etiquetaContext} text={x.context} />
          <Evidencies refs={x.evidencies} />
        </li>
      ))}
    </ol>
  );
}

/** Seccions de millora, pla d'excel·lència, atac i defensa (perfils generats amb la versió ampliada) */
function SeccionsEstrategiques({ c }: { c: PerfilIA }) {
  const antic = !c.aMillorar && !c.plaExcellencia && !c.estrategiaAtac && !c.estrategiaDefensa;
  if (antic) {
    return (
      <div className="flex items-start gap-8 rounded-card border border-amber-200 bg-amber-50 px-14 py-10 text-[12px] text-amber-900">
        <Info size={14} className="mt-2 shrink-0" aria-hidden />
        <p>
          Aquesta anàlisi és anterior a les seccions d&apos;àrees de millora, pla per ser el millor regidor del ple i estratègies d&apos;atac i de defensa. Llança&apos;n una de nova per
          obtenir-les.
        </p>
      </div>
    );
  }
  const aMillorar = c.aMillorar ?? [];
  const pla = c.plaExcellencia ?? { visio: null, accions: [] };
  const atac = c.estrategiaAtac ?? { enfoc: null, linies: [], evitar: [] };
  const defensa = c.estrategiaDefensa ?? { enfoc: null, amenaces: [], principis: [] };
  return (
    <>
      <Bloc id="perfil-millorar" titol="Àrees de millora" subtitol="Què li falla avui i com ho podria corregir, per ordre de prioritat.">
        {aMillorar.length ? (
          <ol className="space-y-10">
            {aMillorar.map((x, i) => (
              <li key={i} className="rounded-small border border-border bg-background px-10 py-8">
                <div className="flex flex-wrap items-start gap-6">
                  <p className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary">
                    <span className="tabular-nums text-text-tertiary mr-4">{i + 1}.</span>
                    {x.titol}
                  </p>
                  <Xip text={PRIORITAT_LABEL[x.prioritat]} cls={CLS_PRIORITAT[x.prioritat]} />
                </div>
                <div className="grid gap-x-16 md:grid-cols-2">
                  <Camp etiqueta="Diagnòstic" text={x.diagnostic} />
                  <Camp etiqueta="Com millorar-ho" text={x.comMillorar} />
                </div>
                <Evidencies refs={x.evidencies} />
              </li>
            ))}
          </ol>
        ) : (
          <Buit text="El model no n'ha identificat." />
        )}
      </Bloc>

      <Bloc id="perfil-pla" titol="Pla per ser el millor regidor del ple" subtitol="Full de ruta professional, construït sobre les seves fortaleses i els seus punts febles.">
        {pla.visio && (
          <div className="mb-10 flex items-start gap-8 rounded-small bg-indigo-50/60 border border-indigo-100 px-10 py-8">
            <Trophy size={14} className="mt-2 shrink-0 text-indigo-700" aria-hidden />
            <p className="text-[13px] text-text-primary leading-relaxed">{pla.visio}</p>
          </div>
        )}
        {pla.accions.length ? (
          <ol className="space-y-8">
            {pla.accions.map((x, i) => (
              <li key={i} className="grid gap-8 sm:grid-cols-[28px_1fr] items-start">
                <span className="hidden sm:flex w-[24px] h-[24px] rounded-full bg-slate-100 text-[11px] font-semibold tabular-nums text-text-secondary items-center justify-center" aria-hidden>
                  {i + 1}
                </span>
                <div className="min-w-0 border-b border-border pb-8">
                  <div className="flex flex-wrap items-center gap-6">
                    <p className="flex-1 min-w-[180px] text-[13px] font-semibold text-text-primary">{x.accio}</p>
                    <Xip text={AMBIT_ACCIO_LABEL[x.ambit]} cls="bg-background text-text-secondary border-border" />
                    <Xip text={PRIORITAT_LABEL[x.prioritat]} cls={CLS_PRIORITAT[x.prioritat]} />
                    <Xip text={TERMINI_LABEL[x.termini]} cls="bg-background text-text-secondary border-border" />
                  </div>
                  {x.detall && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{x.detall}</p>}
                  <Camp etiqueta="Indicador d'èxit" text={x.indicador} />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <Buit text="El model no n'ha proposat cap acció." />
        )}
      </Bloc>

      <div className="grid gap-12 xl:grid-cols-2">
        <Bloc
          id="perfil-atac"
          titol="Com atacar-lo al debat"
          subtitol="Confrontació dialèctica sobre la seva actuació pública: contradiccions, compromisos i dades. Mai atacs personals."
        >
          {atac.enfoc && <p className="mb-10 text-[13px] text-text-primary leading-relaxed">{atac.enfoc}</p>}
          {atac.linies.length ? (
            <ol className="space-y-10">
              {atac.linies.map((x, i) => (
                <li key={i} className="rounded-small border border-border border-l-[3px] border-l-red-500 bg-background px-10 py-8">
                  <p className="text-[13px] font-semibold text-text-primary">
                    <TitolSeccio icona={<Swords size={13} />} text={x.titol} />
                  </p>
                  {x.argument && <p className="mt-4 text-[12px] text-text-primary leading-relaxed">{x.argument}</p>}
                  <Camp etiqueta="Quan fer-la servir" text={x.quanUsar} />
                  <Camp etiqueta="Resposta previsible" text={x.respostaPrevista} />
                  <Camp etiqueta="Riscos" text={x.riscos} />
                  <Evidencies refs={x.evidencies} />
                </li>
              ))}
            </ol>
          ) : (
            <Buit text="El model no n'ha proposat cap línia." />
          )}
          {atac.evitar.length > 0 && (
            <div className="mt-12">
              <h4 className="text-[12px] font-semibold text-text-primary mb-4">Què no fer davant seu</h4>
              <ul className="list-disc pl-18 space-y-4 text-[12px] text-text-secondary leading-relaxed">
                {atac.evitar.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </Bloc>

        <Bloc id="perfil-defensa" titol="Com defensar-se'n" subtitol="Els atacs que és previsible que ens faci i com respondre'ls amb serenitat i dades.">
          {defensa.enfoc && <p className="mb-10 text-[13px] text-text-primary leading-relaxed">{defensa.enfoc}</p>}
          {defensa.amenaces.length ? (
            <ol className="space-y-10">
              {defensa.amenaces.map((x, i) => (
                <li key={i} className="rounded-small border border-border border-l-[3px] border-l-sky-600 bg-background px-10 py-8">
                  <p className="text-[13px] font-semibold text-text-primary">
                    <TitolSeccio icona={<Shield size={13} />} text={x.titol} />
                  </p>
                  <Camp etiqueta="Com ataca" text={x.comAtaca} />
                  <Camp etiqueta="Com respondre" text={x.resposta} />
                  <Camp etiqueta="Prevenció" text={x.prevencio} />
                  <Evidencies refs={x.evidencies} />
                </li>
              ))}
            </ol>
          ) : (
            <Buit text="El model no n'ha identificat cap." />
          )}
          {defensa.principis.length > 0 && (
            <div className="mt-12">
              <h4 className="text-[12px] font-semibold text-text-primary mb-4">Principis de defensa</h4>
              <ul className="list-disc pl-18 space-y-4 text-[12px] text-text-secondary leading-relaxed">
                {defensa.principis.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </Bloc>
      </div>
    </>
  );
}

/** Progrés d'una anàlisi a la cua o en curs (sense percentatge real: el model no en dona). */
function EnCurs({ p }: { p: PerfilDto }) {
  const [, tic] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tic((x) => x + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const processant = p.estat === "PROCESSANT";
  return (
    <div className="bg-surface border border-indigo-200 rounded-card shadow-card px-14 py-12" aria-live="polite">
      <div className="flex items-center gap-8">
        <span className="w-[32px] h-[32px] rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0" aria-hidden>
          {processant ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" /> : <Clock size={16} />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-text-primary">{processant ? "Analitzant el perfil…" : "A la cua del model"}</p>
          <p className="text-[11px] text-text-secondary">
            {processant ? "Preparant el context i esperant la resposta del model. Sol trigar entre 2 i 15 minuts." : "Començarà quan acabi la feina anterior."} Iniciada{" "}
            {tempsRelatiu(p.createdAt)}
            {p.autorNom ? ` per ${p.autorNom}` : ""}. Pots tancar la pàgina.
          </p>
        </div>
      </div>
      <div
        className="mt-10 h-[6px] w-full rounded-full bg-slate-200/80 overflow-hidden"
        role="progressbar"
        aria-label="Progrés de l'anàlisi"
        aria-valuetext={processant ? "Analitzant" : "En espera"}
      >
        <div className={`h-full ${processant ? "w-2/3 bg-indigo-500" : "w-1/4 bg-amber-400"} rounded-full opacity-60 animate-pulse motion-reduce:animate-none`} />
      </div>
      <ol className="mt-8 flex flex-wrap gap-x-12 gap-y-4 text-[11px]">
        {["A la cua", "Context (dades, transcripcions i documents)", "Resposta del model", "Validació"].map((fase, i) => {
          const actiu = processant ? i === 1 || i === 2 : i === 0;
          const fet = processant && i === 0;
          return (
            <li key={fase} className={`inline-flex items-center gap-4 ${actiu ? "text-indigo-700 font-semibold" : fet ? "text-emerald-700" : "text-text-tertiary"}`}>
              <span className={`w-[6px] h-[6px] rounded-full ${actiu ? "bg-indigo-500" : fet ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden />
              {fase}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Contingut({ p, anterior }: { p: PerfilDto; anterior: PerfilDto | null }) {
  const c = p.contingut as PerfilIA;
  const dif = useMemo(() => (anterior?.contingut ? compararPerfils(c, anterior.contingut) : null), [c, anterior]);
  const ant = anterior?.contingut ?? null;
  const fonts = p.fonts;
  const debatSeg = ESTIL_DEBAT.map((k) => ({ clau: k, label: DEBAT_LABEL[k], valor: c.estilDebat.valors[k] ?? 0, color: DEBAT_COLOR[k] }));
  const temesSeg = c.temes.map((t, i) => ({ clau: t.tema, label: t.tema, valor: t.pct, color: PALETA[i % PALETA.length] }));

  return (
    <div className="space-y-12">
      {/* Resum */}
      <section aria-label="Resum del perfil" className="bg-surface border border-border rounded-card shadow-card px-14 py-12">
        <div className="flex flex-wrap items-center gap-6 mb-8">
          <ConfiancaBadge v={c.confianca} />
          {dif?.confianca != null && <Delta valor={dif.confianca} />}
          <span className="text-[11px] text-text-tertiary">
            {dataCurta(p.completatAt ?? p.createdAt)} · {p.model ?? "model desconegut"}
            {p.autorNom ? ` · ${p.model?.startsWith("MCP") ? "desada" : "llançada"} per ${p.autorNom}` : ""}
            {fonts?.edicions?.length ? ` · editada ${fonts.edicions.length === 1 ? "1 cop" : `${fonts.edicions.length} cops`} (darrera ${dataCurta(fonts.edicions[fonts.edicions.length - 1].at)})` : ""}
          </span>
        </div>
        <p className="text-[14px] text-text-primary leading-relaxed whitespace-pre-line">{c.resum}</p>
        {fonts && (
          <dl className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-8 text-[11px]">
            {[
              ["Plens", fmtNum(fonts.plens)],
              ["Torns llegits", `${fmtNum(fonts.tornsMostrejats)} de ${fmtNum(fonts.tornsTotals)}`],
              ["Elements IA", fmtNum(fonts.elementsIA + fonts.elementsTransversal)],
              ["Documents", fmtNum(fonts.documents)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-small bg-background border border-border px-8 py-6">
                <dt className="text-text-tertiary">{k}</dt>
                <dd className="font-semibold tabular-nums text-text-primary">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {fonts && (
          <p className="mt-6 text-[10px] text-text-tertiary">
            Context: {fmtNum(Math.round(fonts.caractersTotals / 1000))} mil caràcters ({fmtNum(Math.round(fonts.caractersTranscripcio / 1000))} mil de transcripció, {fmtNum(Math.round(fonts.caractersDocuments / 1000))} mil de documents)
            {fonts.durada ? ` · ${durada(fonts.durada)}` : ""}
            {fonts.avisos?.length ? ` · ${fonts.avisos.join(" · ")}` : ""}
          </p>
        )}
      </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Trets de personalitat (Big Five)" subtitol="Perfil públic observable, 0–100. Línia discontínua: anàlisi anterior.">
          <Radar
            label="Trets Big Five"
            eixos={BIG_FIVE.map((k) => BIG_FIVE_LABEL[k])}
            series={[
              ...(ant ? [{ label: "Anterior", color: "#94a3b8", valors: BIG_FIVE.map((k) => ant.bigFive[k]?.valor ?? null), discontinua: true }] : []),
              { label: "Actual", color: "#0f4c81", valors: BIG_FIVE.map((k) => c.bigFive[k].valor) },
            ]}
          />
          <ul className="mt-8 space-y-10">
            {BIG_FIVE.map((k) => (
              <li key={k}>
                <Mesura label={BIG_FIVE_LABEL[k]} valor={c.bigFive[k].valor} detall={BIG_FIVE_DESC[k]} delta={dif?.bigFive[k]} />
                {c.bigFive[k].justificacio && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{c.bigFive[k].justificacio}</p>}
                <Evidencies refs={c.bigFive[k].evidencies} />
              </li>
            ))}
          </ul>
        </Bloc>

        <div className="space-y-12 min-w-0">
          <Bloc titol="Estil comunicatiu" subtitol="0–100">
            <div className="space-y-8">
              {ESTIL_COMUNICATIU.map((k) => (
                <Mesura key={k} label={ESTIL_LABEL[k]} valor={c.estilComunicatiu.valors[k]} delta={dif?.estil[k]} color={k === "agressivitat" ? "#dc2626" : k === "empatia" ? "#059669" : "#0f4c81"} />
              ))}
            </div>
            {c.estilComunicatiu.nota && <p className="mt-8 text-[12px] text-text-secondary leading-relaxed">{c.estilComunicatiu.nota}</p>}
          </Bloc>
          <Bloc titol="Estil de debat" subtitol="Repartiment estimat del seu temps de debat.">
            <BarraApilada segments={debatSeg} label="Estil de debat" alt={14} />
            <div className="mt-8">
              <Llegenda items={debatSeg.map((s) => ({ label: s.label, color: s.color, valor: c.estilDebat.valors[s.clau as keyof typeof c.estilDebat.valors] == null ? "—" : `${s.valor} %` }))} />
            </div>
            {c.estilDebat.nota && <p className="mt-8 text-[12px] text-text-secondary leading-relaxed">{c.estilDebat.nota}</p>}
          </Bloc>
          <Bloc titol="Coherència">
            <div className="space-y-10">
              <div>
                <Mesura label="Consistència discurs–vot" valor={c.consistenciaDiscursVot.valor} delta={dif?.consistencia} color="#059669" />
                {c.consistenciaDiscursVot.nota && <p className="mt-4 text-[12px] text-text-secondary">{c.consistenciaDiscursVot.nota}</p>}
              </div>
              <div>
                <Mesura label="Predictibilitat" valor={c.predictibilitat.valor} delta={dif?.predictibilitat} />
                {c.predictibilitat.nota && <p className="mt-4 text-[12px] text-text-secondary">{c.predictibilitat.nota}</p>}
              </div>
            </div>
          </Bloc>
        </div>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Eixos ideològics" subtitol="Posició estimada (−100…100); la banda és més ampla com menys confiança. Cercle discontinu: anàlisi anterior.">
          <ul className="space-y-14">
            {EIXOS.map((e) => {
              const v = c.ideologia[e.clau];
              return (
                <li key={e.clau}>
                  <EixIdeologic min={e.min} max={e.max} valor={v?.valor ?? null} confianca={v?.confianca ?? 0} anterior={ant?.ideologia[e.clau]?.valor ?? null} />
                  <p className="mt-4 text-[11px] text-text-secondary leading-relaxed">
                    {v?.valor == null ? "Sense prou dades." : `Confiança ${v.confianca} %.`} {v?.justificacio}
                  </p>
                </li>
              );
            })}
          </ul>
        </Bloc>
        <Bloc titol="Temes dominants">
          {c.temes.length ? (
            <div className="flex flex-col sm:flex-row items-center gap-16">
              <Donut segments={temesSeg} label="Temes dominants" centre={`${c.temes.length}`} />
              <ul className="flex-1 min-w-0 space-y-6 self-stretch">
                {c.temes.map((t, i) => (
                  <li key={t.tema} className="text-[12px]">
                    <div className="flex items-baseline gap-6">
                      <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ backgroundColor: PALETA[i % PALETA.length] }} aria-hidden />
                      <span className="flex-1 min-w-0 font-semibold text-text-primary truncate">{t.tema}</span>
                      <span className="tabular-nums text-text-secondary">{t.pct} %</span>
                    </div>
                    {t.postura && <p className="pl-16 text-[11px] text-text-secondary leading-snug">{t.postura}</p>}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Buit text="El model no n'ha identificat." />
          )}
        </Bloc>
      </div>

      <nav aria-label="Seccions estratègiques" className="flex flex-wrap gap-6">
        {[
          ["perfil-forts", "Punts forts", <ThumbsUp key="i" size={12} />],
          ["perfil-febles", "Punts febles", <ThumbsDown key="i" size={12} />],
          ["perfil-millorar", "A millorar", <Target key="i" size={12} />],
          ["perfil-pla", "Millor regidor del ple", <Trophy key="i" size={12} />],
          ["perfil-atac", "Com atacar-lo", <Swords key="i" size={12} />],
          ["perfil-defensa", "Com defensar-se'n", <Shield key="i" size={12} />],
        ].map(([id, t, ic]) => (
          <a
            key={id as string}
            href={`#${id}`}
            className="inline-flex items-center gap-4 h-[28px] px-10 rounded-pill border border-border bg-surface text-[11px] font-semibold text-text-secondary hover:text-text-primary hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            {ic}
            {t}
          </a>
        ))}
      </nav>

      <Bloc id="perfil-forts" titol="Punts forts" subtitol="Les seves fortaleses al ple, de més a menys impacte.">
        <LlistaPunts items={c.fortaleses} to="fort" etiquetaContext="Com l'aprofita" buit="Cap fortalesa identificada." />
      </Bloc>
      <Bloc id="perfil-febles" titol="Punts febles" subtitol="Les seves debilitats observables al debat, de més a menys impacte.">
        <LlistaPunts items={c.puntsFebles} to="feble" etiquetaContext="On i quan es manifesta" buit="Cap punt feble identificat." />
      </Bloc>

      <SeccionsEstrategiques c={c} />

      <Bloc titol="Patrons de comportament">
        <div className="grid gap-12 md:grid-cols-3">
          {(
            [
              ["Contradiccions recurrents", c.patrons.contradiccions],
              ["Temes que l'incomoden", c.patrons.temesIncomodes],
              ["Reaccions sota pressió", c.patrons.reaccionsPressio],
            ] as const
          ).map(([t, items]) => (
            <div key={t} className="min-w-0">
              <h4 className="text-[12px] font-semibold text-text-primary mb-6">{t}</h4>
              <LlistaEvidencies items={[...items]} buit="—" />
            </div>
          ))}
        </div>
      </Bloc>

      <div className="grid gap-12 lg:grid-cols-2">
        <Bloc titol="Relacions">
          {c.relacions.length ? (
            <ul className="space-y-10">
              {c.relacions.map((r, i) => (
                <li key={i}>
                  <div className="flex flex-wrap items-center gap-6">
                    {r.regidorId ? <RegidorLink id={r.regidorId} size={20} /> : r.grupId ? <GrupXip id={r.grupId} /> : <span className="text-[12px] font-semibold text-text-primary">{r.nom}</span>}
                    <span
                      className={`inline-flex h-[20px] items-center px-6 rounded-pill text-[10px] font-semibold ${
                        r.tipus === "ALIAT" ? "bg-emerald-50 text-emerald-800" : r.tipus === "ADVERSARI" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {TIPUS_RELACIO_LABEL[r.tipus]}
                    </span>
                    <span className="ml-auto text-[11px] tabular-nums text-text-secondary">intensitat {r.intensitat}</span>
                  </div>
                  <div className="mt-4 h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                    <span className={`block h-full ${r.tipus === "ALIAT" ? "bg-emerald-500" : r.tipus === "ADVERSARI" ? "bg-red-500" : "bg-slate-400"}`} style={{ width: `${r.intensitat}%` }} />
                  </div>
                  {r.nota && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{r.nota}</p>}
                  <Evidencies refs={r.evidencies} />
                </li>
              ))}
            </ul>
          ) : (
            <Buit text="Cap relació destacada." />
          )}
        </Bloc>
        <Bloc titol="Recomanacions">
          <div className="space-y-12">
            {(
              [
                ["Per debatre-hi", c.recomanacions.debatre],
                ["Per negociar-hi", c.recomanacions.negociar],
              ] as const
            ).map(([t, items]) => (
              <div key={t}>
                <h4 className="text-[12px] font-semibold text-text-primary mb-4">{t}</h4>
                {items.length ? (
                  <ul className="list-disc pl-18 space-y-4 text-[13px] text-text-primary leading-relaxed">
                    {items.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <Buit text="—" />
                )}
              </div>
            ))}
          </div>
        </Bloc>
      </div>

      <Bloc titol="Frases representatives">
        {c.frases.length ? (
          <ul className="space-y-10">
            {c.frases.map((x, i) => (
              <li key={i} className="space-y-3">
                {x.ref ? <CitaMoment text={x.cita} pleId={x.ref.pleId} inici={x.ref.inici} /> : <blockquote className="border-l-2 border-border pl-8 text-[12px] italic text-text-secondary">«{x.cita}»</blockquote>}
                {x.context && <p className="text-[11px] text-text-tertiary pl-10">{x.context}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <Buit text="Cap frase seleccionada." />
        )}
      </Bloc>

      {c.limitacions.length > 0 && (
        <Bloc titol="Limitacions de l'anàlisi">
          <ul className="list-disc pl-18 space-y-3 text-[12px] text-text-secondary">
            {c.limitacions.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </Bloc>
      )}
    </div>
  );
}

export function SeccioPersonalitat({ regidorId, nom }: { regidorId: string; nom: string }) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const toast = useToast();
  const q = usePerfils(regidorId, true);
  const [confirmar, setConfirmar] = useState(false);
  const [triatId, setTriatId] = useState<string | null>(null);

  const llanca = useMutation({
    mutationFn: () => plensFetch<PerfilDto>(`${apiBase}/plens/regidors/${encodeURIComponent(regidorId)}/perfil`, { method: "POST" }),
    onSuccess: () => {
      setConfirmar(false);
      setTriatId(null);
      toast.success("Anàlisi encuada. T'avisarem aquí mateix quan acabi.");
      qc.invalidateQueries({ queryKey: fitxaKey(slug, regidorId, "perfil") });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No s'ha pogut llançar l'anàlisi"),
  });

  if (q.isLoading) {
    return (
      <div className="space-y-12" aria-busy="true" aria-label="Carregant l'anàlisi">
        {[160, 280, 200].map((h) => (
          <div key={h} className="bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" style={{ height: h }} />
        ))}
      </div>
    );
  }
  if (q.isError || !q.data) return <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} />;

  const { perfils, potAnalitzar, disponible, model } = q.data;
  const enCurs = perfils.find((p) => p.estat === "PENDENT" || p.estat === "PROCESSANT") ?? null;
  const completats = perfils.filter((p) => p.estat === "COMPLETAT" && p.contingut);
  const triat = completats.find((p) => p.id === triatId) ?? completats[0] ?? null;
  const anterior = triat ? completats[completats.indexOf(triat) + 1] ?? null : null;
  const darrerError = perfils[0]?.estat === "ERROR" ? perfils[0] : null;

  const boto = potAnalitzar ? (
    <ActionButton size="bar" onClick={() => setConfirmar(true)} disabled={!!enCurs || !disponible || llanca.isPending} title={!disponible ? "No hi ha cap model d'IA configurat" : enCurs ? "Ja n'hi ha una en curs" : undefined}>
      <Sparkles size={14} aria-hidden /> {completats.length ? "Torna a analitzar" : "Analitza la personalitat"}
    </ActionButton>
  ) : null;

  return (
    <div className="space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-start gap-10">
        <div className="flex-1 min-w-0 flex items-start gap-8 rounded-card border border-amber-200 bg-amber-50 px-12 py-10">
          <ShieldAlert size={16} className="text-amber-700 shrink-0 mt-[1px]" aria-hidden />
          <p className="text-[12px] text-amber-900 leading-relaxed">
            <span className="font-semibold">Estimació feta per IA</span> a partir del comportament polític públic (plens i documents adjunts). No és cap diagnòstic psicològic ni valora la vida privada. Contrasta-la sempre amb les evidències enllaçades.
          </p>
        </div>
        {boto && <div className="shrink-0 sm:pt-4">{boto}</div>}
      </div>

      <div aria-live="polite">
        {enCurs && <EnCurs p={enCurs} />}
        {!enCurs && darrerError && (
          <div className="flex items-start gap-8 rounded-card border border-red-200 bg-red-50 px-12 py-10">
            <AlertTriangle size={16} className="text-red-600 shrink-0 mt-[1px]" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-red-800">La darrera anàlisi ha fallat ({tempsRelatiu(darrerError.createdAt)})</p>
              <p className="text-[12px] text-red-700 break-words">{darrerError.error}</p>
            </div>
            {potAnalitzar && (
              <ActionButton variant="secondary" size="sm" onClick={() => setConfirmar(true)} disabled={!disponible}>
                Torna-ho a provar
              </ActionButton>
            )}
          </div>
        )}
      </div>

      {!triat && !enCurs && (
        <EmptyState
          className="border border-border rounded-card bg-surface"
          icon={<BrainCircuit size={22} />}
          title="Encara no hi ha cap anàlisi de personalitat"
          text={
            potAnalitzar
              ? `La IA llegirà totes les dades de la fitxa de ${nom}, una mostra àmplia de les seves intervencions i els documents adjunts.`
              : "Quan un administrador la generi, la veuràs aquí."
          }
          action={boto}
        />
      )}

      {completats.length > 1 && triat && (
        <div className="flex flex-wrap items-center gap-6">
          <span className="text-[11px] font-semibold text-text-secondary">Historial:</span>
          {completats.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setTriatId(p.id)}
              aria-pressed={p.id === triat.id}
              className={`h-[28px] px-10 rounded-pill border text-[11px] font-semibold tabular-nums ${
                p.id === triat.id ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:text-text-primary"
              }`}
            >
              {dataCurta(p.completatAt ?? p.createdAt)}
              {i === 0 ? " · darrera" : ""}
            </button>
          ))}
          {anterior && <span className="text-[11px] text-text-tertiary">Diferències respecte del {dataCurta(anterior.completatAt ?? anterior.createdAt)}</span>}
        </div>
      )}

      {triat && <Contingut p={triat} anterior={anterior} />}

      <Modal open={confirmar} onClose={() => setConfirmar(false)} title="Anàlisi de personalitat amb IA" subtitle={`Perfil polític i comunicatiu de ${nom}`} width={480}>
        <div className="space-y-12 text-[13px] text-text-primary">
          <p className="leading-relaxed">El model llegirà:</p>
          <ul className="space-y-6 text-[12px] text-text-secondary">
            <li className="flex gap-6"><Info size={13} className="shrink-0 mt-[2px] text-text-tertiary" aria-hidden />Totes les dades calculades de la fitxa i els elements de les anàlisis IA (vots, preguntes, interaccions, compromisos, verificacions…).</li>
            <li className="flex gap-6"><Info size={13} className="shrink-0 mt-[2px] text-text-tertiary" aria-hidden />Una mostra de les seves intervencions repartida entre tots els plens.</li>
            <li className="flex gap-6"><FileText size={13} className="shrink-0 mt-[2px] text-text-tertiary" aria-hidden />El text dels documents adjunts (currículum, notícies, entrevistes…).</li>
          </ul>
          <p className="text-[12px] text-text-secondary">
            Model: <span className="font-semibold text-text-primary">{model ?? "—"}</span>. Es fa en segon pla i sol trigar uns minuts; l&apos;anàlisi anterior es conserva a l&apos;historial.
          </p>
          <div className="flex justify-end gap-8 pt-4">
            <ActionButton variant="secondary" onClick={() => setConfirmar(false)}>
              Cancel·la
            </ActionButton>
            <ActionButton onClick={() => llanca.mutate()} loading={llanca.isPending}>
              {!llanca.isPending && <Sparkles size={14} aria-hidden />} Llança l&apos;anàlisi
            </ActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
