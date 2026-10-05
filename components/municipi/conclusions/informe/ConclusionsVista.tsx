"use client";

/**
 * Pestanya «Conclusions»: estat buit guiat (1. Adjunta el ple · 2. Genera ·
 * 3. Revisa) o l'informe complet amb marcador, índex fixat i seccions.
 * El contingut passa sempre per `normalitzarConclusions` (tolerant).
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, ClipboardCheck, FileWarning, FolderOpen, PlugZap, Sparkles } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { Desplegable, Xip, dataHora } from "@/components/municipi/preparacio/ui";
import {
  EXEMPLE_CONCLUSIONS,
  FONTS_CONCLUSIONS,
  FONT_CONCLUSIONS_LABEL,
  SECCIONS_CONCLUSIONS,
  comptadorsConclusions,
  normalitzarConclusions,
  type ClauSeccioConclusions,
  type ComptadorsConclusions,
  type InformeConclusions,
} from "@/lib/municipi-conclusions";
import type { ConclusionsDetall } from "@/lib/municipi-conclusions-api";
import { PanellMcp, Passos } from "../Guia";
import { ConclusionsCtxProvider, idSeccio } from "./comu";
import { Marcador, SeccioDadesPle, SeccioMocions, SeccioPrecisio, SeccioPunts, SeccioResum } from "./SeccionsResultat";
import { SeccioActuacio, SeccioAtacs, SeccioPreguntesPrecs } from "./SeccionsActuacio";
import { SeccioAliances, SeccioAltresGrups, SeccioCompromisos, SeccioContradiccions, SeccioRiscos } from "./SeccionsEntorn";
import { SeccioComunicacio, SeccioFonts, SeccioLimitacions, SeccioLlicons, SeccioSeguiment } from "./SeccionsSeguiment";

export function ConclusionsVista({
  d,
  potEditar,
  generant,
  onGenera,
  onMaterial,
  nMaterial,
}: {
  d: ConclusionsDetall;
  potEditar: boolean;
  generant: boolean;
  onGenera: () => void;
  onMaterial: () => void;
  nMaterial: number;
}) {
  const desat = d.conclusions;
  const norm = useMemo(() => (desat ? normalitzarConclusions(desat.contingut) : null), [desat]);

  if (!desat) return <ConclusionsBuides d={d} potEditar={potEditar} generant={generant} onGenera={onGenera} onMaterial={onMaterial} nMaterial={nMaterial} />;

  const inf = norm?.conclusions;
  if (!inf) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-16 space-y-8">
        <p className="flex items-center gap-8 text-[14px] font-semibold text-red-800">
          <FileWarning size={16} aria-hidden /> Aquesta versió de les conclusions no té un format vàlid
        </p>
        <p className="text-[12px] text-red-800">Torna a generar-les o tria una altra versió al selector de la capçalera.</p>
        {norm?.errors.length ? <pre className="text-[11px] text-red-900 whitespace-pre-wrap max-h-[200px] overflow-y-auto">{norm.errors.slice(0, 20).join("\n")}</pre> : null}
      </div>
    );
  }
  return (
    <ConclusionsCtxProvider value={{ pleId: inf.metadades?.pleId ?? d.ple?.id ?? null, versioId: desat.id }}>
      <InformeComplet inf={inf} avisos={[...(desat.avisos ?? []), ...(norm?.errors ?? [])]} origen={desat.origen} model={desat.model} creat={desat.createdAt} />
    </ConclusionsCtxProvider>
  );
}

/** Recompte (o presència) de cada secció per a l'índex */
function presencia(inf: InformeConclusions, c: ComptadorsConclusions): Record<ClauSeccioConclusions, number | true | 0> {
  const p = inf.precisioPrevisions;
  return {
    resumExecutiu: inf.resumExecutiu ? true : 0,
    dadesPle: inf.dadesPle ? true : 0,
    punts: c.punts,
    precisioPrevisions: p || c.precisio.total > 0 ? p?.sorpreses.length || true : 0,
    actuacioRegidors: c.actuacioRegidors,
    preguntesPrecs: c.preguntesPrecs,
    mocions: c.mocions,
    altresGrups: c.altresGrups,
    aliances: c.aliances,
    contradiccionsGovern: c.contradiccionsGovern,
    atacsRebuts: c.atacsRebuts,
    compromisosNous: c.compromisosNous,
    riscosPrevistos: c.riscosPrevistos,
    comunicacio: inf.comunicacio ? c.peces || true : 0,
    seguiment: c.seguiment,
    llicons: c.llicons,
    limitacions: c.limitacions,
    fontsConsultades: c.fontsConsultades,
  };
}

function alerta(clau: ClauSeccioConclusions, c: ComptadorsConclusions): boolean {
  return (
    (clau === "punts" && c.desviacionsVot > 0) ||
    (clau === "atacsRebuts" && c.atacsSenseResposta > 0) ||
    (clau === "riscosPrevistos" && c.riscosMaterialitzats > 0) ||
    (clau === "seguiment" && c.seguimentAlta > 0) ||
    (clau === "preguntesPrecs" && c.respostesInsatisfactories > 0)
  );
}

function InformeComplet({
  inf,
  avisos,
  origen,
  model,
  creat,
}: {
  inf: InformeConclusions;
  avisos: string[];
  origen: "APP" | "MCP";
  model: string | null;
  creat: string;
}) {
  const c = useMemo(() => comptadorsConclusions(inf), [inf]);
  const pres = useMemo(() => presencia(inf, c), [inf, c]);
  const seccions = SECCIONS_CONCLUSIONS.filter((s) => pres[s.clau]);
  const actiu = useSeccioActiva(seccions.map((s) => idSeccio(s.clau)));
  const m = inf.metadades;
  const fontsDisp = m?.fontsDisponibles ? FONTS_CONCLUSIONS.filter((f) => m.fontsDisponibles?.[f] != null) : [];

  const anar = (clau: string) => {
    const el = document.getElementById(idSeccio(clau));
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
        {fontsDisp.length > 0 && (
          <span className="inline-flex flex-wrap items-center gap-4 basis-full sm:basis-auto">
            <span className="text-[11px]">Material:</span>
            {fontsDisp.map((f) => (
              <Xip key={f} color={m?.fontsDisponibles?.[f] ? "emerald" : "slate"} size="xs" title={m?.fontsDisponibles?.[f] ? "Disponible" : "No disponible"}>
                {m?.fontsDisponibles?.[f] ? "" : "Sense "}
                {m?.fontsDisponibles?.[f] ? FONT_CONCLUSIONS_LABEL[f] : FONT_CONCLUSIONS_LABEL[f].toLowerCase()}
              </Xip>
            ))}
          </span>
        )}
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

      <Marcador inf={inf} c={c} />

      {/* Índex a mòbil: fixat a dalt mentre es llegeix */}
      <div className="lg:hidden sticky top-[48px] z-[5] -mx-16 px-16 py-6 bg-background/95 border-b border-border">
        <label className="block">
          <span className="sr-only">Ves a la secció</span>
          <select
            value={actiu ? actiu.replace(/^concl-/, "") : ""}
            onChange={(e) => e.target.value && anar(e.target.value)}
            className="w-full h-[40px] px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
          >
            <option value="" disabled>
              Ves a la secció…
            </option>
            {seccions.map((s) => (
              <option key={s.clau} value={s.clau}>
                {s.titol}
                {typeof pres[s.clau] === "number" ? ` (${pres[s.clau]})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-20 items-start">
        <nav aria-label="Seccions de les conclusions" className="hidden lg:block sticky top-[72px] max-h-[calc(100vh-96px)] overflow-y-auto overscroll-contain pr-2">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary px-8 mb-6">Índex</p>
          <ul className="space-y-1">
            {seccions.map((s) => {
              const on = actiu === idSeccio(s.clau);
              const n = pres[s.clau];
              const al = alerta(s.clau, c);
              return (
                <li key={s.clau}>
                  <a
                    href={`#${idSeccio(s.clau)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      anar(s.clau);
                    }}
                    title={s.descripcio}
                    aria-current={on ? "location" : undefined}
                    className={`flex items-center gap-6 px-8 min-h-[30px] rounded-small text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "bg-brand-light text-brand font-semibold" : "text-text-secondary hover:text-text-primary hover:bg-surface"
                    }`}
                  >
                    <span className="flex-1 min-w-0 truncate">{s.titol}</span>
                    {al && (
                      <span className="w-[6px] h-[6px] rounded-full bg-amber-500 shrink-0" aria-label="Requereix atenció" role="img" />
                    )}
                    {typeof n === "number" && <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{n}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-16 min-w-0">
          {inf.resumExecutiu && <SeccioResum r={inf.resumExecutiu} c={c} />}
          {inf.dadesPle && <SeccioDadesPle d={inf.dadesPle} />}
          {inf.punts.length > 0 && <SeccioPunts punts={inf.punts} c={c} />}
          {pres.precisioPrevisions ? <SeccioPrecisio p={inf.precisioPrevisions} c={c} /> : null}
          {inf.actuacioRegidors.length > 0 && <SeccioActuacio items={inf.actuacioRegidors} />}
          {inf.preguntesPrecs.length > 0 && <SeccioPreguntesPrecs items={inf.preguntesPrecs} />}
          {inf.mocions.length > 0 && <SeccioMocions items={inf.mocions} />}
          {inf.altresGrups.length > 0 && <SeccioAltresGrups items={inf.altresGrups} />}
          {inf.aliances.length > 0 && <SeccioAliances items={inf.aliances} />}
          {inf.contradiccionsGovern.length > 0 && <SeccioContradiccions items={inf.contradiccionsGovern} />}
          {inf.atacsRebuts.length > 0 && <SeccioAtacs items={inf.atacsRebuts} />}
          {inf.compromisosNous.length > 0 && <SeccioCompromisos items={inf.compromisosNous} />}
          {inf.riscosPrevistos.length > 0 && <SeccioRiscos items={inf.riscosPrevistos} />}
          {inf.comunicacio && <SeccioComunicacio c={inf.comunicacio} />}
          {inf.seguiment.length > 0 && <SeccioSeguiment items={inf.seguiment} />}
          {(inf.llicons.length > 0 || inf.recomanacionsProperPle.length > 0) && <SeccioLlicons llicons={inf.llicons} recomanacions={inf.recomanacionsProperPle} />}
          {inf.limitacions.length > 0 && <SeccioLimitacions items={inf.limitacions} />}
          {inf.fontsConsultades.length > 0 && <SeccioFonts fonts={inf.fontsConsultades} />}
          {seccions.length === 0 && <p className="text-[13px] text-text-secondary">Aquesta versió de les conclusions és buida.</p>}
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

// ─── Estat buit ──────────────────────────────────────────────────────────────

export function ConclusionsBuides({
  d,
  potEditar,
  generant,
  onGenera,
  onMaterial,
  nMaterial,
}: {
  d: ConclusionsDetall;
  potEditar: boolean;
  generant: boolean;
  onGenera: () => void;
  onMaterial: () => void;
  nMaterial: number;
}) {
  const [exemple, setExemple] = useState(false);
  const teMaterial = nMaterial > 0;

  if (exemple) {
    return (
      <div className="space-y-12">
        <div className="flex flex-wrap items-center gap-8 rounded-small border border-violet-200 bg-violet-50 px-12 py-8 text-[12px] text-violet-900">
          <span className="flex-1">Conclusions d&apos;exemple (EXEMPLE_CONCLUSIONS): les referències no corresponen a aquest projecte.</span>
          <ActionButton size="sm" variant="secondary" onClick={() => setExemple(false)}>
            Tanca l&apos;exemple
          </ActionButton>
        </div>
        <ConclusionsCtxProvider value={{ pleId: null, versioId: "exemple" }}>
          <InformeComplet inf={EXEMPLE_CONCLUSIONS} avisos={[]} origen="APP" model="exemple" creat={new Date().toISOString()} />
        </ConclusionsCtxProvider>
      </div>
    );
  }

  return (
    <div className="space-y-16">
      <div className="rounded-card border border-border bg-surface shadow-card">
        <div className="flex flex-col items-center text-center gap-10 px-20 pt-32 pb-20">
          <span className="w-[48px] h-[48px] rounded-full bg-brand-light text-brand flex items-center justify-center" aria-hidden>
            <ClipboardCheck size={20} />
          </span>
          <div className="max-w-[500px]" aria-live="polite">
            <p className="text-[15px] font-semibold text-text-primary">{generant ? "S'estan generant les conclusions…" : "Encara no hi ha conclusions d'aquest ple"}</p>
            <p className="text-[12px] text-text-secondary mt-4 leading-relaxed">
              {generant
                ? "Pot trigar uns minuts. Apareixeran aquí quan siguin llestes."
                : "Un cop celebrat el ple, la IA compara el que ha passat amb la preparació: encert de les previsions, com han votat els grups, l'actuació dels nostres regidors, les respostes del govern i què cal fer a partir d'ara."}
            </p>
          </div>
          {!generant && (
            <div className="flex flex-wrap justify-center gap-8">
              {potEditar && teMaterial && d.model && (
                <ActionButton onClick={onGenera}>
                  <Sparkles size={14} aria-hidden /> Genera les conclusions
                </ActionButton>
              )}
              <ActionButton variant={potEditar && teMaterial && d.model ? "secondary" : "primary"} onClick={onMaterial}>
                <FolderOpen size={14} aria-hidden /> {teMaterial ? "Revisa el material del ple" : "Adjunta el material del ple"}
              </ActionButton>
            </div>
          )}
          {process.env.NODE_ENV !== "production" && (
            <ActionButton variant="ghost" size="sm" onClick={() => setExemple(true)}>
              Previsualitza les conclusions d&apos;exemple (només en desenvolupament)
            </ActionButton>
          )}
        </div>
        <div className="border-t border-border px-14 sm:px-20 py-14">
          <Passos d={d} nMaterial={nMaterial} enCurs={generant} />
        </div>
      </div>
      {!generant && !d.model && <PanellMcp d={d} principal />}
    </div>
  );
}
