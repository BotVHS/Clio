"use client";

/**
 * Pestanya «Informe»: renderitza tot l'InformePreparacio amb un índex de
 * seccions fixat (amb recomptes), avisos de validació i estat buit amb crida
 * a l'acció (generar a l'app o enviar-lo des d'una IA externa via MCP).
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, FileWarning, PlugZap, Sparkles } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";
import {
  EXEMPLE_INFORME,
  SECCIONS_INFORME,
  TIPUS_PLE_LABEL,
  comptadorsInforme,
  normalitzarInforme,
  type ClauSeccio,
  type ComptadorsInforme,
  type InformePreparacio,
} from "@/lib/municipi-preparacio";
import { esComissio, type PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { Desplegable, Xip, dataHora } from "../ui";
import { SeccioContext, SeccioMocions, SeccioPunts, SeccioResum, SeccioTextLliure } from "./SeccionsPrincipals";
import {
  SeccioContradiccions,
  SeccioFiscalitzacio,
  SeccioMocionsPropostes,
  SeccioPrecs,
  SeccioPreguntes,
  SeccioSollicituds,
} from "./SeccionsAccio";
import {
  SeccioAliances,
  SeccioArgumentari,
  SeccioComunicacio,
  SeccioCompromisosRelacionats,
  SeccioPromeses,
  SeccioRiscos,
  SeccioTransversal,
} from "./SeccionsEstrategia";
import { SeccioComissio } from "./SeccioComissio";
import { SeccioAgenda, SeccioDades, SeccioFontsConsultades, SeccioLimitacions, SeccioPostPle } from "./SeccionsSeguiment";

/** Recompte (o presència) de cada secció per a l'índex */
function presencia(inf: InformePreparacio, c: ComptadorsInforme): Record<ClauSeccio, number | true | 0> {
  return {
    resumExecutiu: inf.resumExecutiu ? true : 0,
    textLliure: inf.textLliure ? true : 0,
    context: inf.context ? true : 0,
    comissio: inf.comissio ? c.dictamens || true : 0,
    punts: c.punts,
    mocions: c.mocions,
    fiscalitzacio: c.fiscalitzacio,
    preguntes: c.preguntes,
    precs: c.precs,
    sollicitudsInformacio: c.sollicitudsInformacio,
    mocionsPropostes: c.mocionsPropostes,
    argumentari: c.argumentari,
    contradiccionsGovern: c.contradiccionsGovern,
    compromisosRelacionats: c.compromisosRelacionats,
    promesesIncomplertes: c.promesesIncomplertes,
    aliancesVot: c.aliancesVot,
    aprofitamentTransversal: c.aprofitamentTransversal,
    comunicacio: inf.comunicacio ? c.publicacions || true : 0,
    riscos: c.riscos,
    agendaPreparacio: c.agendaPreparacio,
    seguimentPostPle: c.seguimentPostPle,
    dadesQuantitatives: inf.dadesQuantitatives ? true : 0,
    limitacions: c.limitacions,
    fontsConsultades: c.fontsConsultades,
  };
}

export function InformeVista({
  p,
  potEditar,
  generant,
  onGenera,
}: {
  p: PreparacioDetall;
  potEditar: boolean;
  generant: boolean;
  onGenera: () => void;
}) {
  const desat = p.informe;
  const norm = useMemo(() => (desat ? normalitzarInforme(desat.contingut) : null), [desat]);

  if (!desat) return <InformeBuit p={p} potEditar={potEditar} generant={generant} onGenera={onGenera} />;

  const informe = norm?.informe;
  if (!informe) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-16 space-y-8">
        <p className="flex items-center gap-8 text-[14px] font-semibold text-red-800">
          <FileWarning size={16} aria-hidden /> Aquesta versió de l&apos;informe no té un format vàlid
        </p>
        <p className="text-[12px] text-red-800">Torna a generar l&apos;informe o tria una altra versió.</p>
        {norm?.errors.length ? <pre className="text-[11px] text-red-900 whitespace-pre-wrap max-h-[200px] overflow-y-auto">{norm.errors.slice(0, 20).join("\n")}</pre> : null}
      </div>
    );
  }
  const avisos = [...desat.avisos, ...(norm?.errors ?? [])];
  return <InformeComplet informe={informe} informeId={desat.id} avisos={avisos} origen={desat.origen} model={desat.model} creat={desat.createdAt} />;
}

function InformeComplet({
  informe,
  informeId,
  avisos,
  origen,
  model,
  creat,
}: {
  informe: InformePreparacio;
  informeId: string;
  avisos: string[];
  origen: "APP" | "MCP";
  model: string | null;
  creat: string;
}) {
  const c = useMemo(() => comptadorsInforme(informe), [informe]);
  const pres = useMemo(() => presencia(informe, c), [informe, c]);
  const seccions = SECCIONS_INFORME.filter((s) => pres[s.clau]);
  const actiu = useSeccioActiva(seccions.map((s) => `informe-${s.clau}`));
  const m = informe.metadades;

  const anar = (clau: string) => {
    const el = document.getElementById(`informe-${clau}`);
    if (!el) return;
    const redueix = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="space-y-14">
      {/* Meta de la versió */}
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6 text-[12px] text-text-secondary">
        <Xip color={origen === "MCP" ? "violet" : "sky"} icon={origen === "MCP" ? <PlugZap size={11} aria-hidden /> : <Bot size={11} aria-hidden />}>
          {origen === "MCP" ? "IA externa (MCP)" : "Generat a Clio"}
        </Xip>
        <span>{dataHora(creat)}</span>
        {(model || m?.generatPer) && <span className="truncate max-w-[260px]">· {(model ?? m?.generatPer ?? "").split("/").pop()}</span>}
        {m?.tipusPle && m.tipusPle !== "DESCONEGUT" && <span>· Ple {TIPUS_PLE_LABEL[m.tipusPle].toLowerCase()}</span>}
        {m?.periodeAnalitzat && <span>· Període: {m.periodeAnalitzat}</span>}
      </div>

      {avisos.length > 0 && (
        <Desplegable
          to="amber"
          icon={<AlertTriangle size={14} className="text-amber-700 shrink-0" aria-hidden />}
          titol={
            <span className="text-amber-900">
              {avisos.length} {avisos.length === 1 ? "avís de validació" : "avisos de validació"}{" "}
              <span className="font-normal">(referències o camps que Clio ha corregit o descartat)</span>
            </span>
          }
        >
          <ul className="space-y-3 text-[12px] text-amber-900 max-h-[240px] overflow-y-auto">
            {avisos.map((a, i) => (
              <li key={i} className="break-words">
                · {a}
              </li>
            ))}
          </ul>
        </Desplegable>
      )}

      {/* Índex a mòbil */}
      <div className="lg:hidden">
        <label className="block">
          <span className="sr-only">Ves a la secció</span>
          <select
            value=""
            onChange={(e) => e.target.value && anar(e.target.value)}
            className="w-full h-[40px] px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
          >
            <option value="">Ves a la secció…</option>
            {seccions.map((s) => (
              <option key={s.clau} value={s.clau}>
                {s.label}
                {typeof pres[s.clau] === "number" ? ` (${pres[s.clau]})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-20 items-start">
        <nav aria-label="Seccions de l'informe" className="hidden lg:block sticky top-[72px] max-h-[calc(100vh-96px)] overflow-y-auto overscroll-contain pr-2">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary px-8 mb-6">Índex</p>
          <ul className="space-y-1">
            {seccions.map((s) => {
              const on = actiu === `informe-${s.clau}`;
              const n = pres[s.clau];
              const alerta =
                (s.clau === "fiscalitzacio" && c.fiscalitzacioGreu > 0) ||
                (s.clau === "riscos" && c.riscosAlts > 0) ||
                (s.clau === "aprofitamentTransversal" && c.transversalARevalidar > 0) ||
                (s.clau === "comissio" && c.informesQueFalten > 0) ||
                s.clau === "promesesIncomplertes";
              return (
                <li key={s.clau}>
                  <a
                    href={`#informe-${s.clau}`}
                    onClick={(e) => {
                      e.preventDefault();
                      anar(s.clau);
                    }}
                    aria-current={on ? "location" : undefined}
                    className={`flex items-center gap-6 px-8 min-h-[30px] rounded-small text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "bg-brand-light text-brand font-semibold" : "text-text-secondary hover:text-text-primary hover:bg-surface"
                    }`}
                  >
                    <span className="flex-1 min-w-0 truncate">{s.label}</span>
                    {alerta && <span className="w-[6px] h-[6px] rounded-full bg-amber-500 shrink-0" aria-hidden />}
                    {typeof n === "number" && <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{n}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-16 min-w-0">
          {informe.resumExecutiu && <SeccioResum r={informe.resumExecutiu} comptadors={c} />}
          {informe.textLliure && <SeccioTextLliure text={informe.textLliure} />}
          {informe.context && <SeccioContext c={informe.context} />}
          {informe.comissio && <SeccioComissio c={informe.comissio} informeId={informeId} />}
          {informe.punts.length > 0 && <SeccioPunts punts={informe.punts} mocions={informe.mocions} />}
          {informe.mocions.length > 0 && <SeccioMocions mocions={informe.mocions} />}
          {informe.fiscalitzacio.length > 0 && <SeccioFiscalitzacio items={informe.fiscalitzacio} />}
          {informe.preguntes.length > 0 && <SeccioPreguntes items={informe.preguntes} />}
          {informe.precs.length > 0 && <SeccioPrecs items={informe.precs} />}
          {informe.sollicitudsInformacio.length > 0 && <SeccioSollicituds items={informe.sollicitudsInformacio} />}
          {informe.mocionsPropostes.length > 0 && <SeccioMocionsPropostes items={informe.mocionsPropostes} />}
          {informe.argumentari.length > 0 && <SeccioArgumentari items={informe.argumentari} />}
          {informe.contradiccionsGovern.length > 0 && <SeccioContradiccions items={informe.contradiccionsGovern} />}
          {informe.compromisosRelacionats.length > 0 && <SeccioCompromisosRelacionats items={informe.compromisosRelacionats} />}
          {informe.promesesIncomplertes.length > 0 && <SeccioPromeses items={informe.promesesIncomplertes} />}
          {informe.aliancesVot.length > 0 && <SeccioAliances items={informe.aliancesVot} />}
          {informe.aprofitamentTransversal.length > 0 && <SeccioTransversal items={informe.aprofitamentTransversal} />}
          {informe.comunicacio && <SeccioComunicacio c={informe.comunicacio} />}
          {informe.riscos.length > 0 && <SeccioRiscos items={informe.riscos} />}
          {informe.agendaPreparacio.length > 0 && <SeccioAgenda items={informe.agendaPreparacio} informeId={informeId} />}
          {informe.seguimentPostPle.length > 0 && <SeccioPostPle items={informe.seguimentPostPle} />}
          {informe.dadesQuantitatives && <SeccioDades d={informe.dadesQuantitatives} />}
          {informe.limitacions.length > 0 && <SeccioLimitacions items={informe.limitacions} />}
          {informe.fontsConsultades.length > 0 && <SeccioFontsConsultades fonts={informe.fontsConsultades} />}
          {seccions.length === 0 && <p className="text-[13px] text-text-secondary">Aquesta versió de l&apos;informe és buida.</p>}
        </div>
      </div>
    </div>
  );
}

/** Secció visible (la primera que travessa la franja superior de la pantalla) */
function useSeccioActiva(ids: string[]): string | null {
  const [actiu, setActiu] = useState<string | null>(ids[0] ?? null);
  const clau = ids.join("|");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visibles = new Map<string, boolean>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visibles.set(e.target.id, e.isIntersecting);
        const primer = ids.find((id) => visibles.get(id));
        if (primer) setActiu(primer);
      },
      { rootMargin: "-80px 0px -60% 0px" }
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau]);
  return actiu;
}

function InformeBuit({ p, potEditar, generant, onGenera }: { p: PreparacioDetall; potEditar: boolean; generant: boolean; onGenera: () => void }) {
  const [exemple, setExemple] = useState(false);
  if (exemple) {
    return (
      <div className="space-y-12">
        <div className="flex flex-wrap items-center gap-8 rounded-small border border-violet-200 bg-violet-50 px-12 py-8 text-[12px] text-violet-900">
          <span className="flex-1">Informe d&apos;exemple (EXEMPLE_INFORME): les referències no corresponen a aquest dossier.</span>
          <ActionButton size="sm" variant="secondary" onClick={() => setExemple(false)}>
            Tanca l&apos;exemple
          </ActionButton>
        </div>
        <InformeComplet informe={EXEMPLE_INFORME} informeId="exemple" avisos={[]} origen="APP" model="exemple" creat={new Date().toISOString()} />
      </div>
    );
  }
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <div className="flex flex-col items-center text-center gap-10 px-20 py-32">
        <span className="w-[48px] h-[48px] rounded-full bg-brand-light text-brand flex items-center justify-center" aria-hidden>
          <Sparkles size={20} />
        </span>
        <div className="max-w-[460px]">
          <p className="text-[15px] font-semibold text-text-primary">{generant ? "S'està generant l'informe…" : "Encara no hi ha cap informe"}</p>
          <p className="text-[12px] text-text-secondary mt-4 leading-relaxed">
            {generant
              ? "Pot trigar uns minuts. Pots seguir afegint material o consultar-lo; l'informe apareixerà aquí quan estigui llest."
              : esComissio(p)
                ? "La IA llegirà tot el material del dossier i proposarà el vot a cada dictamen i el previst al Ple, què revisar de cada expedient, quins informes falten, preguntes per als tècnics i el govern, esmenes, què reservar per al Ple i una llista de comprovació per al regidor."
                : "La IA llegirà tot el material del dossier i proposarà què votar a cada punt, què fiscalitzar, preguntes, precs, argumentari, comunicació i riscos."}
          </p>
        </div>
        {potEditar && !generant && (
          <ActionButton onClick={onGenera} disabled={!p.model} title={!p.model ? "Cal configurar un model d'IA" : undefined}>
            <Sparkles size={14} aria-hidden /> Genera l&apos;informe
          </ActionButton>
        )}
        {process.env.NODE_ENV !== "production" && (
          <ActionButton variant="ghost" size="sm" onClick={() => setExemple(true)}>
            Previsualitza l&apos;informe d&apos;exemple (només en desenvolupament)
          </ActionButton>
        )}
        {!p.model && potEditar && (
          <p className="text-[12px] text-amber-800 max-w-[420px]">
            No hi ha cap model d&apos;IA configurat. Un administrador l&apos;ha de triar a Configuració → Model d&apos;IA → Preparació del ple.
          </p>
        )}
      </div>
      <div className="border-t border-border px-16 sm:px-20 py-14 flex gap-10">
        <PlugZap size={16} className="text-violet-600 shrink-0 mt-2" aria-hidden />
        <div className="text-[12px] text-text-secondary leading-relaxed">
          <p className="font-semibold text-text-primary">També el pot omplir una IA externa</p>
          <p className="mt-2">
            Des d&apos;un assistent connectat a Clio per MCP, demana-li que prepari {esComissio(p) ? "aquesta comissió" : "aquest ple"}: farà servir l&apos;eina{" "}
            <code className="px-4 rounded-[4px] bg-background border border-border text-[11px]">obtenir_preparacio</code> per llegir el dossier i{" "}
            <code className="px-4 rounded-[4px] bg-background border border-border text-[11px]">enviar_preparacio</code> per desar l&apos;informe, que apareixerà aquí
            com una versió nova.
          </p>
          <p className="mt-4 text-[11px] text-text-tertiary">
            Identificador del projecte: <code className="select-all">{p.id}</code>
          </p>
        </div>
      </div>
    </div>
  );
}
