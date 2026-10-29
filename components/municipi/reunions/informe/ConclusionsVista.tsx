"use client";

/**
 * Informe de CONCLUSIONS d'una reunió: marcador (MarcadorReunio), índex fixat
 * i seccions segons SECCIONS_CONCLUSIONS_REUNIO. Els temps de paraula surten
 * sempre de les estadístiques calculades per Clio; cada moment de la gravació
 * és un xip que salta el reproductor (`onSeek`). Les seccions confidencials
 * (perfils i contradiccions) només es pinten amb `potConfidencial`.
 * Component de presentació pur: no fa cap petició.
 */

import { useMemo, useState } from "react";
import { Check, CircleHelp, ClipboardList, FileSearch, GitCompareArrows, Handshake, ListChecks, ListTodo, Minus, Scale, Sparkles, ThumbsDown, X } from "lucide-react";
import {
  ACTITUD_PREVISTA_LABEL,
  ESTAT_OBJECTIU_LABEL,
  FERMESA_LABEL,
  RESULTAT_GLOBAL_LABEL,
  SECCIONS_CONCLUSIONS_REUNIO,
  TIPUS_COMPROMIS_REUNIO_LABEL,
  comptadorsConclusionsReunio,
  type ConclusionsReunio,
  type ESTAT_OBJECTIU,
  type FERMESA,
  type RESULTAT_GLOBAL,
  type RefFontReunio,
} from "@/lib/municipi-reunions-ia";
import type { EstadistiquesReunio, GrupParlants, ParticipantReunio } from "@/lib/municipi-reunions";
import {
  COLOR_ESTAT_FORMULACIO,
  COLOR_ESTAT_RISC,
  COLOR_VALORACIO_RESPOSTA,
  ESTAT_FORMULACIO_LABEL,
  ESTAT_RISC_LABEL,
  VALORACIO_RESPOSTA_LABEL,
} from "@/lib/municipi-conclusions";
import { CLASSES_COLOR, COLOR_PRIORITAT, COLOR_SEMAFOR, PRIORITAT_LABEL, SEMAFOR_LABEL, type ColorUI } from "@/lib/municipi-preparacio";
import { Bloc, Desplegable, Segmentat, Vinyetes, Xip } from "@/components/municipi/preparacio/ui";
import { ACCENT_GRAVETAT, BotoCopiar, Targeta, TextCopiable } from "@/components/municipi/preparacio/informe/comu";
import { EncertMarca, Linia, NotaAnell, fmtNota } from "@/components/municipi/conclusions/informe/comu";
import {
  AccioSeguimentXip,
  AvisosValidacio,
  BlocXip,
  Caixa,
  CitaReunio,
  ConfidencialBloquejat,
  ETIQUETA,
  FontsLlista,
  InformeReunioProvider,
  Mesura01,
  QuiXip,
  Seccio,
  SeccioNav,
  TempsXip,
  TerminiText,
  esDataISO,
  esVencut,
  fmtDataReunio,
  fmtDurada,
  plural,
  resolQui,
  useCtxInformeReunio,
  type CtxInformeReunio,
  type EntradaIndex,
} from "./comu";
import {
  Barra100Blocs,
  PREFIX_CONCL,
  SeccioContradiccions,
  SeccioGrups,
  SeccioMoments,
  SeccioParaules,
  SeccioPerfils,
  SeccioPosicions,
  SeccioTemps,
  SeccioTo,
  idConcl,
  tePerfil,
} from "./SeccionsAnalisi";

type C = ConclusionsReunio;
type Clau = (typeof SECCIONS_CONCLUSIONS_REUNIO)[number]["clau"];
type Comptadors = ReturnType<typeof comptadorsConclusionsReunio>;

export interface ConclusionsVistaProps {
  conclusions: ConclusionsReunio;
  participants: ParticipantReunio[];
  grups: GrupParlants[];
  /** Estadístiques calculades per Clio (preferents sobre qualsevol xifra de temps de l'informe) */
  estadistiques: EstadistiquesReunio | null;
  /** Permís «reunions.confidencial»: sense, perfils i contradiccions no es pinten */
  potConfidencial: boolean;
  /** Verificacions de l'equip per índex de `conclusions.discrepancies` (clau = String(index)) */
  verificacions: Record<string, { userId: string; at: string }>;
  onVerificar?: (index: number, verificat: boolean) => void;
  /** Salta el reproductor d'àudio de la reunió */
  onSeek: (segons: number) => void;
  /** Enllaç d'una font (moment d'un ple, decret, fitxa del regidor...) */
  hrefFont?: (f: RefFontReunio) => string | null;
  /** Avisos de validació (ids descartats...) */
  avisos?: Array<{ missatge: string }>;
}

export function ConclusionsVista({ conclusions: c, participants, grups, estadistiques, potConfidencial, verificacions, onVerificar, onSeek, hrefFont, avisos }: ConclusionsVistaProps) {
  const k = useMemo(() => comptadorsConclusionsReunio(c), [c]);
  const perfils = useMemo(() => c.participants.filter(tePerfil), [c]);
  const r = c.resumExecutiu;
  const comp = c.comparativaPreparacio;
  const pendentsVerificar = c.discrepancies.filter((_, i) => !verificacions[String(i)]).length;

  const presencia: Record<Clau, number | boolean> = {
    resum: !!(r || c.dadesReunio),
    comparativa: true,
    acords: c.acords.length,
    desacords: c.desacords.length,
    compromisos: c.compromisos.length,
    pendents: c.pendents.length + c.seguentsPassos.length,
    temes: c.temes.length,
    posicions: c.participants.filter((p) => p.posicions.length || p.resum || p.citesDestacades.length).length,
    grups: c.grups.length,
    to: !!c.to && !!(c.to.descripcio || c.to.indicadors || c.to.perGrup.length || c.to.evolucio.length || c.to.general),
    paraules: c.paraulesClau.length + c.expressionsClau.length,
    temps: !!estadistiques || !!c.observacionsTemps,
    perfils: potConfidencial ? perfils.length : false,
    contradiccions: potConfidencial ? c.discrepancies.length : false,
    moments: c.to?.momentsClau.length ?? 0,
    actuacio: !!c.actuacioNostra || c.incoherenciesNostres.length > 0,
    seguents: c.recomanacionsPle.length,
    limitacions: c.limitacions.length > 0 || c.fontsConsultades.length > 0,
  };

  const seccions: EntradaIndex[] = SECCIONS_CONCLUSIONS_REUNIO.filter((s) => presencia[s.clau]).map((s) => ({
    clau: s.clau,
    label: s.label,
    confidencial: s.confidencial,
    n: typeof presencia[s.clau] === "number" ? (presencia[s.clau] as number) : undefined,
    alerta:
      (s.clau === "pendents" && k.pendentsSenseResponsable > 0) ||
      (s.clau === "compromisos" && c.compromisos.some((x) => esVencut(x.quan))) ||
      (s.clau === "contradiccions" && pendentsVerificar > 0),
  }));
  if (!potConfidencial) {
    const idx = seccions.findIndex((s) => s.clau === "moments" || s.clau === "actuacio" || s.clau === "seguents" || s.clau === "limitacions");
    const entrada: EntradaIndex = { clau: "confidencial", label: "Contingut confidencial", confidencial: true };
    if (idx < 0) seccions.push(entrada);
    else seccions.splice(idx, 0, entrada);
  }

  return (
    <InformeReunioProvider participants={participants} grups={grups} onSeek={onSeek} hrefFont={hrefFont}>
      <div className="space-y-14">
        <AvisosValidacio avisos={avisos} />
        <MarcadorReunio conclusions={c} comptadors={k} estadistiques={estadistiques} />
        <SeccioNav seccions={seccions} prefix={PREFIX_CONCL} label="Seccions de les conclusions">
          {presencia.resum && <SeccioResum c={c} estadistiques={estadistiques} />}
          <SeccioComparativa comp={comp} />
          {c.acords.length > 0 && <SeccioAcords c={c} />}
          {c.desacords.length > 0 && <SeccioDesacords c={c} />}
          {c.compromisos.length > 0 && <SeccioCompromisos items={c.compromisos} />}
          {(c.pendents.length > 0 || c.seguentsPassos.length > 0) && <SeccioPendents c={c} />}
          {c.temes.length > 0 && <SeccioTemes c={c} />}
          {presencia.posicions ? <SeccioPosicions c={c} /> : null}
          {c.grups.length > 0 && <SeccioGrups c={c} estadistiques={estadistiques} />}
          {presencia.to && c.to && <SeccioTo to={c.to} durada={estadistiques?.durada ?? null} />}
          {presencia.paraules ? <SeccioParaules c={c} /> : null}
          {presencia.temps && <SeccioTemps estadistiques={estadistiques} observacions={c.observacionsTemps} />}
          {potConfidencial && perfils.length > 0 && <SeccioPerfils items={perfils} />}
          {potConfidencial && c.discrepancies.length > 0 && <SeccioContradiccions c={c} verificacions={verificacions} onVerificar={onVerificar} />}
          {!potConfidencial && <ConfidencialBloquejat id={idConcl("confidencial")} titol="Perfils i contradiccions" />}
          {(c.to?.momentsClau.length ?? 0) > 0 && c.to && <SeccioMoments items={c.to.momentsClau} />}
          {presencia.actuacio && <SeccioActuacio c={c} />}
          {c.recomanacionsPle.length > 0 && <SeccioRecomanacions items={c.recomanacionsPle} />}
          {presencia.limitacions && <SeccioLimitacions c={c} />}
        </SeccioNav>
      </div>
    </InformeReunioProvider>
  );
}

// ─── Colors locals ───────────────────────────────────────────────────────────

const COLOR_RESULTAT: Record<(typeof RESULTAT_GLOBAL)[number], ColorUI> = { EXIT: "emerald", EXIT_PARCIAL: "sky", SENSE_RESULTAT: "slate", NEGATIU: "rose", DESCONEGUT: "slate" };
const COLOR_FERMESA: Record<(typeof FERMESA)[number], ColorUI> = { FERM: "emerald", CONDICIONAT: "sky", VAG: "amber", IMPLICIT: "slate" };
const COLOR_OBJECTIU: Record<(typeof ESTAT_OBJECTIU)[number], ColorUI> = { ASSOLIT: "emerald", PARCIAL: "amber", NO_ASSOLIT: "rose", NO_TRACTAT: "slate", DESCONEGUT: "slate" };

function FermesaXip({ f }: { f: (typeof FERMESA)[number] }) {
  return (
    <Xip color={COLOR_FERMESA[f]} size="xs" title="Fermesa">
      {FERMESA_LABEL[f]}
    </Xip>
  );
}

/** Marca ✓ ≈ ✗ – ? d'un objectiu, amb text accessible */
function ObjectiuMarca({ estat }: { estat: (typeof ESTAT_OBJECTIU)[number] }) {
  const c = CLASSES_COLOR[COLOR_OBJECTIU[estat]];
  const Icon = estat === "ASSOLIT" ? Check : estat === "NO_ASSOLIT" ? X : estat === "NO_TRACTAT" ? Minus : estat === "DESCONEGUT" ? CircleHelp : null;
  return (
    <span role="img" aria-label={ESTAT_OBJECTIU_LABEL[estat]} title={ESTAT_OBJECTIU_LABEL[estat]} className={`inline-flex items-center justify-center w-[20px] h-[20px] rounded-full border shrink-0 ${c.bg} ${c.text} ${c.border}`}>
      {Icon ? <Icon size={12} strokeWidth={2.6} aria-hidden /> : <span className="text-[11px] font-bold leading-none">≈</span>}
    </span>
  );
}

// ─── Marcador ────────────────────────────────────────────────────────────────

function Rajola({ etiqueta, children, clau, className = "" }: { etiqueta: string; children: React.ReactNode; clau?: string; className?: string }) {
  const cos = (
    <>
      <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary truncate mb-6">{etiqueta}</p>
      {children}
    </>
  );
  const cls = `block rounded-card border border-border bg-surface shadow-card px-14 py-12 min-w-0 ${className}`;
  if (!clau) return <div className={cls}>{cos}</div>;
  const id = idConcl(clau);
  return (
    <a
      href={`#${id}`}
      onClick={(e) => {
        const el = document.getElementById(id);
        if (!el) return;
        e.preventDefault();
        const redueix = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "start" });
      }}
      className={`${cls} transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
    >
      {cos}
    </a>
  );
}

/** Anell de fracció (objectius assolits) */
function AnellFraccio({ valor, total, mida = 40 }: { valor: number; total: number; mida?: number }) {
  const r = (mida - 6) / 2;
  const circ = 2 * Math.PI * r;
  const v = total ? valor / total : 0;
  const color = v >= 0.7 ? "#10b981" : v >= 0.4 ? "#f59e0b" : "#f43f5e";
  return (
    <svg width={mida} height={mida} viewBox={`0 0 ${mida} ${mida}`} className="-rotate-90 shrink-0" aria-hidden>
      <circle cx={mida / 2} cy={mida / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={4} />
      <circle
        cx={mida / 2}
        cy={mida / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={circ * (1 - v)}
        className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
      />
    </svg>
  );
}

export function MarcadorReunio({ conclusions: c, comptadors: k, estadistiques }: { conclusions: C; comptadors: Comptadors; estadistiques: EstadistiquesReunio | null }) {
  const nostres = k.compromisosNostres;
  const seus = k.compromisos - nostres;
  const ind = c.to?.indicadors;
  const teTo = !!ind && (ind.tensio != null || ind.formalitat != null || ind.cordialitat != null);
  const teTemps = !!estadistiques && estadistiques.perGrup.length > 0;
  return (
    <section aria-label="Marcador de la reunió" className="space-y-10">
      <div className="grid gap-8 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        <Rajola etiqueta="Objectius" clau="comparativa" className="col-span-2 sm:col-span-1">
          {k.objectius.total ? (
            <div className="flex items-center gap-10">
              <AnellFraccio valor={k.objectius.assolits + k.objectius.parcials * 0.5} total={k.objectius.total} />
              <div className="min-w-0">
                <p className="text-[20px] font-bold leading-tight tabular-nums text-text-primary">
                  {k.objectius.assolits}
                  <span className="text-[13px] text-text-secondary font-semibold"> de {k.objectius.total}</span>
                </p>
                <p className="text-[11px] text-text-secondary">assolits{k.objectius.parcials ? ` · ${k.objectius.parcials} parcials` : ""}</p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[20px] font-bold leading-tight text-text-primary">—</p>
              <p className="text-[11px] text-text-secondary mt-2">Sense objectius per comparar</p>
            </>
          )}
        </Rajola>
        <Rajola etiqueta="Acords" clau={k.acords ? "acords" : undefined}>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-text-primary">{k.acords}</p>
          <p className="text-[11px] text-text-secondary mt-2">{k.acords ? `${c.acords.filter((a) => a.fermesa === "FERM").length} ferms` : "Cap acord"}</p>
        </Rajola>
        <Rajola etiqueta="Desacords" clau={k.desacords ? "desacords" : undefined}>
          <p className={`text-[20px] font-bold leading-tight tabular-nums ${k.desacordsGreus ? "text-rose-700" : "text-text-primary"}`}>{k.desacords}</p>
          <p className="text-[11px] text-text-secondary mt-2">{k.desacordsGreus ? `${k.desacordsGreus} ${k.desacordsGreus === 1 ? "greu" : "greus"}` : k.desacords ? "Cap de greu" : "Cap desacord"}</p>
        </Rajola>
        <Rajola etiqueta="Compromisos" clau={k.compromisos ? "compromisos" : undefined}>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-text-primary">{k.compromisos}</p>
          <p className="text-[11px] text-text-secondary mt-2">{k.compromisos ? `${nostres} ${nostres === 1 ? "nostre" : "nostres"} · ${seus} ${seus === 1 ? "seu" : "seus"}` : "Cap compromís"}</p>
        </Rajola>
        <Rajola etiqueta="Pendents" clau={k.pendents || c.seguentsPassos.length ? "pendents" : undefined}>
          <p className="text-[20px] font-bold leading-tight tabular-nums text-text-primary">{k.pendents}</p>
          <p className={`text-[11px] mt-2 ${k.pendentsSenseResponsable ? "text-amber-800 font-semibold" : "text-text-secondary"}`}>
            {k.pendentsSenseResponsable ? `${k.pendentsSenseResponsable} sense responsable` : k.pendents ? "Tots amb responsable" : "Res pendent"}
          </p>
        </Rajola>
      </div>
      {(teTemps || teTo) && (
        <div className="rounded-card border border-border bg-surface shadow-card px-14 py-12 grid gap-14 lg:grid-cols-2">
          {teTemps && estadistiques && (
            <div className="min-w-0">
              <p className={`${ETIQUETA} mb-6`}>Temps de paraula</p>
              <Barra100Blocs e={estadistiques} />
            </div>
          )}
          {teTo && ind && (
            <div className="min-w-0">
              <p className={`${ETIQUETA} mb-6`}>To global</p>
              <div className="space-y-6">
                <Mesura01 label="Tensió" valor={ind.tensio} invers />
                <Mesura01 label="Cordialitat" valor={ind.cordialitat} />
                <Mesura01 label="Formalitat" valor={ind.formalitat} />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ─── 1. Resum executiu ───────────────────────────────────────────────────────

function ColumnaBalanc({ titol, items, to, signe }: { titol: string; items: string[]; to: "emerald" | "rose" | "slate"; signe: string }) {
  const cc = CLASSES_COLOR[to];
  return (
    <div className={`rounded-small border px-10 py-8 ${cc.border} ${cc.bg} min-w-0`}>
      <p className={`text-[10px] font-bold uppercase tracking-[1.5px] mb-4 ${cc.text}`}>
        {titol} ({items.length})
      </p>
      <ul className="space-y-4">
        {items.map((b, i) => (
          <li key={i} className="text-[12px] leading-snug text-text-primary">
            <span className={`mr-4 font-bold ${cc.text}`} aria-hidden>
              {signe}
            </span>
            {b}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SeccioResum({ c, estadistiques }: { c: C; estadistiques: EstadistiquesReunio | null }) {
  const r = c.resumExecutiu;
  const d = c.dadesReunio;
  const id = idConcl("resum");
  const sem = r?.valoracio?.semafor;
  const semC = sem ? CLASSES_COLOR[COLOR_SEMAFOR[sem]] : null;
  const durada = estadistiques?.durada ? fmtDurada(estadistiques.durada) : d?.duradaMinuts != null ? fmtDurada(d.duradaMinuts * 60) : null;
  const meta = [
    d?.data ? { k: "Data", v: fmtDataReunio(d.data) } : null,
    d?.horaInici || d?.horaFi ? { k: "Horari", v: [d?.horaInici, d?.horaFi].filter(Boolean).join(" – ") } : null,
    durada ? { k: "Durada", v: durada } : null,
  ].filter(Boolean) as { k: string; v: string }[];
  const absents = d?.assistencia.filter((a) => !a.present || a.parcial) ?? [];

  return (
    <section id={id} aria-labelledby={`${id}-titol`} className="scroll-mt-[120px] rounded-card border border-border bg-surface shadow-card-md overflow-hidden">
      <div className="px-16 sm:px-20 pt-16 pb-14">
        <div className="flex flex-wrap items-center gap-8">
          <h3 id={`${id}-titol`} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary mr-auto">
            Resum executiu
          </h3>
          {r && (
            <Xip color={COLOR_RESULTAT[r.resultatGlobal]} size="sm">
              {RESULTAT_GLOBAL_LABEL[r.resultatGlobal]}
            </Xip>
          )}
        </div>
        {r && (
          <div className="mt-8 flex items-start gap-14">
            <div className="flex-1 min-w-0">
              <p className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-snug">{r.titular}</p>
              {r.fraseResum && <p className="mt-6 text-[14px] text-text-primary leading-relaxed">{r.fraseResum}</p>}
              {r.valoracio?.explicacio && <p className="mt-6 text-[13px] text-text-secondary leading-relaxed">{r.valoracio.explicacio}</p>}
            </div>
            {r.valoracio && (r.valoracio.nota != null || sem) && (
              <div className="flex flex-col items-center gap-4 shrink-0">
                {r.valoracio.nota != null && <NotaAnell nota={r.valoracio.nota} mida={56} label="Valoració de la reunió" />}
                {sem && semC && (
                  <span className={`inline-flex items-center gap-4 px-6 py-[1px] rounded-pill border text-[10px] font-bold ${semC.chip}`}>
                    <span className={`w-[7px] h-[7px] rounded-full ${semC.dot}`} aria-hidden />
                    {SEMAFOR_LABEL[sem]}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {r && (r.aconseguit.length > 0 || r.noAconseguit.length > 0 || r.obert.length > 0) && (
        <div className="px-16 sm:px-20 py-14 border-t border-border grid gap-8 md:grid-cols-3">
          {r.aconseguit.length > 0 && <ColumnaBalanc titol="Aconseguit" items={r.aconseguit} to="emerald" signe="+" />}
          {r.noAconseguit.length > 0 && <ColumnaBalanc titol="No aconseguit" items={r.noAconseguit} to="rose" signe="−" />}
          {r.obert.length > 0 && <ColumnaBalanc titol="Obert" items={r.obert} to="slate" signe="?" />}
        </div>
      )}

      {r && r.claus.length > 0 && (
        <div className="px-16 sm:px-20 py-14 border-t border-border">
          <Bloc titol="Claus">
            <Vinyetes items={r.claus} />
          </Bloc>
        </div>
      )}

      {d && (meta.length > 0 || d.assistencia.length > 0 || d.ambient || d.incidencies.length > 0 || d.noPrevistos.length > 0) && (
        <div className="px-16 sm:px-20 py-14 border-t border-border bg-background/50 space-y-10">
          {meta.length > 0 && (
            <dl className="flex flex-wrap gap-x-20 gap-y-6">
              {meta.map((m) => (
                <div key={m.k}>
                  <dt className={ETIQUETA}>{m.k}</dt>
                  <dd className="text-[13px] font-semibold text-text-primary tabular-nums mt-1">{m.v}</dd>
                </div>
              ))}
            </dl>
          )}
          {absents.length > 0 && (
            <p className="text-[12px] text-text-secondary">
              <span className="font-semibold text-text-primary">Absències i assistència parcial:</span>{" "}
              {absents.map((a, i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  <NomQui participantId={a.participantId} nom={a.nom} />
                  {a.parcial ? ` (${a.parcial})` : !a.present ? " (absent)" : ""}
                </span>
              ))}
            </p>
          )}
          {d.noPrevistos.length > 0 && (
            <p className="text-[12px] text-text-secondary">
              <span className="font-semibold text-text-primary">Hi van ser sense estar previstos:</span> {d.noPrevistos.map((n) => (n.rol ? `${n.nom} (${n.rol})` : n.nom)).join(" · ")}
            </p>
          )}
          <Linia etiqueta="Ambient">{d.ambient}</Linia>
          {d.incidencies.length > 0 && (
            <Bloc titol="Incidències">
              <Vinyetes items={d.incidencies} className="!text-[12px]" />
            </Bloc>
          )}
        </div>
      )}
    </section>
  );
}

function NomQui({ participantId, nom }: { participantId?: string; nom?: string }) {
  const ctx = useCtxInformeReunio();
  return <>{resolQui(ctx, { participantId, nom })?.nom ?? nom ?? "—"}</>;
}

// ─── 2. Preparació vs resultat ───────────────────────────────────────────────

function SeccioComparativa({ comp }: { comp: C["comparativaPreparacio"] }) {
  const id = idConcl("comparativa");
  const buida =
    !comp ||
    (!comp.disponible && !comp.objectius.length && !comp.actituds.length && !comp.riscos.length && !comp.estrategiaSeguida && !comp.sorpreses.length && !comp.llicons.length);
  if (buida || !comp) {
    return (
      <Seccio id={id} titol="Preparació vs resultat" icon={<GitCompareArrows size={14} />}>
        <p className="text-[12px] text-text-secondary">No hi havia anàlisi prèvia per comparar.</p>
      </Seccio>
    );
  }
  const assolits = comp.objectius.filter((o) => o.estat === "ASSOLIT").length;
  const pp = comp.preguntesPreparades;
  const materialitzats = comp.riscos.filter((r) => r.estat === "MATERIALITZAT").length;
  return (
    <Seccio
      id={id}
      titol="Preparació vs resultat"
      icon={<GitCompareArrows size={14} />}
      dreta={comp.encertGlobal != null ? <span className="text-[12px] font-semibold text-text-secondary tabular-nums">Encert global {Math.round(comp.encertGlobal)} %</span> : undefined}
    >
      <div className="space-y-12">
        {comp.objectius.length > 0 && (
          <Desplegable obert titol={<span>Objectius · <span className="font-normal">{assolits} de {comp.objectius.length} assolits</span></span>}>
            <ul className="divide-y divide-border">
              {comp.objectius.map((o, i) => (
                <li key={i} className="flex items-start gap-10 py-8">
                  <ObjectiuMarca estat={o.estat} />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-6">
                      <p className="text-[13px] font-semibold text-text-primary leading-snug mr-auto">{o.titol ?? o.objectiuId ?? "Objectiu"}</p>
                      <Xip color={COLOR_OBJECTIU[o.estat]} size="xs">
                        {ESTAT_OBJECTIU_LABEL[o.estat]}
                      </Xip>
                    </div>
                    {(o.resultat || o.inici != null) && (
                      <p className="mt-3 flex flex-wrap items-center gap-6 text-[12px] text-text-secondary leading-relaxed">
                        {o.resultat}
                        <TempsXip segons={o.inici} />
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Desplegable>
        )}

        {pp && (pp.total != null || pp.formulades != null) && (
          <div className="flex flex-wrap items-center gap-x-14 gap-y-4 rounded-small border border-border bg-background/60 px-10 py-8 text-[12px] text-text-secondary">
            <span className={ETIQUETA}>Preguntes preparades</span>
            <span>
              <span className="font-bold text-text-primary tabular-nums">{pp.formulades ?? "—"}</span>
              {pp.total != null && <> de {pp.total}</>} formulades
            </span>
            {pp.evasives != null && pp.evasives > 0 && <span className="font-semibold text-amber-800">{plural(pp.evasives, "resposta evasiva", "respostes evasives")}</span>}
          </div>
        )}

        {comp.actituds.length > 0 && (
          <Desplegable titol={<span>Actituds previstes vs observades · <span className="font-normal">{comp.actituds.filter((a) => a.encert === "ENCERT").length} encerts</span></span>}>
            <ul className="divide-y divide-border">
              {comp.actituds.map((a, i) => (
                <li key={i} className="flex items-start gap-10 py-8">
                  <EncertMarca encert={a.encert} mida={20} />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-6">
                      <span className="mr-auto">
                        <NomQuiXip participantId={a.participantId} />
                      </span>
                      <span className="text-[12px] text-text-secondary">
                        {a.prevista ? ACTITUD_PREVISTA_LABEL[a.prevista] : "—"} → <span className="font-semibold text-text-primary">{a.observada ? ACTITUD_PREVISTA_LABEL[a.observada] : "—"}</span>
                      </span>
                    </div>
                    {a.comentari && <p className="mt-3 text-[12px] text-text-secondary leading-relaxed">{a.comentari}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Desplegable>
        )}

        {comp.riscos.length > 0 && (
          <Desplegable titol={<span>Riscos · <span className="font-normal">{materialitzats} {materialitzats === 1 ? "materialitzat" : "materialitzats"} de {comp.riscos.length}</span></span>}>
            <ul className="divide-y divide-border">
              {comp.riscos.map((r, i) => (
                <li key={i} className="py-8">
                  <div className="flex flex-wrap items-center gap-6">
                    <p className="text-[13px] font-semibold text-text-primary mr-auto">{r.titol}</p>
                    <Xip color={COLOR_ESTAT_RISC[r.estat]} size="xs">
                      {ESTAT_RISC_LABEL[r.estat]}
                    </Xip>
                  </div>
                  {r.comentari && <p className="mt-3 text-[12px] text-text-secondary leading-relaxed">{r.comentari}</p>}
                </li>
              ))}
            </ul>
          </Desplegable>
        )}

        <Linia etiqueta="Estratègia seguida">{comp.estrategiaSeguida}</Linia>
        {(comp.sorpreses.length > 0 || comp.llicons.length > 0) && (
          <div className="grid gap-8 sm:grid-cols-2">
            {comp.sorpreses.length > 0 && (
              <Caixa titol="Sorpreses" to="violet">
                <Vinyetes items={comp.sorpreses} className="!text-[12px]" />
              </Caixa>
            )}
            {comp.llicons.length > 0 && (
              <Caixa titol="Lliçons" to="sky">
                <Vinyetes items={comp.llicons} className="!text-[12px]" />
              </Caixa>
            )}
          </div>
        )}
      </div>
    </Seccio>
  );
}

function NomQuiXip({ participantId }: { participantId?: string }) {
  const ctx = useCtxInformeReunio();
  if (!participantId || !ctx.participants.has(participantId)) return <span className="text-[12px] text-text-secondary">Participant</span>;
  return <QuiXip qui={{ participantId }} size={20} />;
}

// ─── 3. Acords ───────────────────────────────────────────────────────────────

function temaTitol(c: C, temaId: string | undefined): string | null {
  return temaId ? c.temes.find((t) => t.temaId === temaId)?.titol ?? null : null;
}

function SeccioAcords({ c }: { c: C }) {
  return (
    <Seccio id={idConcl("acords")} titol="Acords" icon={<Handshake size={14} />} n={c.acords.length}>
      <ul className="space-y-10">
        {c.acords.map((a, i) => {
          const tema = temaTitol(c, a.temaId);
          return (
            <li key={i}>
              <Targeta accent={a.fermesa === "FERM" ? "#10b981" : a.fermesa === "CONDICIONAT" ? "#0ea5e9" : "#f59e0b"}>
                <div className="flex flex-wrap items-center gap-6 mb-4">
                  <h4 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{a.titol}</h4>
                  {tema && (
                    <Xip color="slate" size="xs">
                      {tema}
                    </Xip>
                  )}
                  <FermesaXip f={a.fermesa} />
                  {!a.explicit && (
                    <Xip color="slate" size="xs" title="No s'ha dit explícitament">
                      Implícit
                    </Xip>
                  )}
                </div>
                {a.descripcio && <p className="text-[13px] text-text-primary leading-relaxed">{a.descripcio}</p>}
                {a.parts.length > 0 && (
                  <div className="mt-6 flex flex-wrap items-center gap-x-10 gap-y-4">
                    <span className="text-[11px] text-text-secondary">Entre</span>
                    {a.parts.map((q, j) => (
                      <QuiXip key={j} qui={q} size={20} />
                    ))}
                  </div>
                )}
                {a.condicions && (
                  <p className="mt-6 rounded-small border border-amber-200 bg-amber-50/60 px-10 py-6 text-[12px] text-amber-900 leading-relaxed">
                    <span className="font-semibold">Condicions:</span> {a.condicions}
                  </p>
                )}
                {a.cites.length > 0 && (
                  <div className="mt-8 space-y-6">
                    {a.cites.map((ci, j) => (
                      <CitaReunio key={j} text={ci.text} qui={ci.qui} inici={ci.inici} />
                    ))}
                  </div>
                )}
                <FontsLlista fonts={a.fonts} className="mt-6" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── 4. Desacords ────────────────────────────────────────────────────────────

const RECUPERABLE = { SI: { l: "Recuperable", c: "emerald" }, POTSER: { l: "Potser recuperable", c: "amber" }, NO: { l: "No recuperable", c: "rose" } } as const;

function SeccioDesacords({ c }: { c: C }) {
  const ctx = useCtxInformeReunio();
  return (
    <Seccio id={idConcl("desacords")} titol="Desacords" icon={<ThumbsDown size={14} />} n={c.desacords.length}>
      <ul className="space-y-10">
        {c.desacords.map((d, i) => {
          const tema = temaTitol(c, d.temaId);
          return (
            <li key={i}>
              <Targeta accent={d.intensitat ? ACCENT_GRAVETAT[d.intensitat] : undefined}>
                <div className="flex flex-wrap items-center gap-6 mb-8">
                  <h4 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{d.titol}</h4>
                  {tema && (
                    <Xip color="slate" size="xs">
                      {tema}
                    </Xip>
                  )}
                  <Xip color={RECUPERABLE[d.recuperable].c} size="xs">
                    {RECUPERABLE[d.recuperable].l}
                  </Xip>
                </div>
                {d.posicions.length > 0 && (
                  <div className="grid gap-8 sm:grid-cols-2">
                    {d.posicions.map((p, j) => {
                      const r = resolQui(ctx, p.qui);
                      return (
                        <div key={j} className="rounded-small border border-border border-l-[3px] bg-background/40 px-10 py-8 min-w-0" style={{ borderLeftColor: r?.grup?.color ?? r?.color ?? "#cbd5e1" }}>
                          <div className="flex flex-wrap items-center gap-6 mb-4">
                            <QuiXip qui={p.qui} size={20} className="mr-auto" />
                            <TempsXip segons={p.inici} />
                          </div>
                          <p className="text-[12px] text-text-primary leading-relaxed">{p.posicio}</p>
                          {p.cita && <p className="mt-4 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary leading-relaxed">«{p.cita}»</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {d.motiu && (
                  <p className="mt-8 text-[12px] text-text-secondary leading-relaxed">
                    <span className="font-semibold text-text-primary">Motiu:</span> {d.motiu}
                  </p>
                )}
                <div className="mt-8 flex flex-wrap items-center gap-x-14 gap-y-4">
                  {d.intensitat && <IntensitatNivell v={d.intensitat} />}
                </div>
                {d.comDesbloquejar && (
                  <p className="mt-6 rounded-small border border-brand/15 bg-brand-light/50 px-10 py-6 text-[12px] text-text-primary leading-relaxed">
                    <span className="font-semibold text-brand">Com desbloquejar-ho:</span> {d.comDesbloquejar}
                  </p>
                )}
                <FontsLlista fonts={d.fonts} className="mt-6" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

function IntensitatNivell({ v }: { v: number }) {
  const paraula = v >= 3 ? "alta" : v === 2 ? "mitjana" : "baixa";
  return (
    <span className="inline-flex items-center gap-5">
      <span className="text-[11px] text-text-secondary">Intensitat</span>
      <span role="img" aria-label={`Intensitat ${paraula} (${v} de 3)`} className="inline-flex gap-2">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`w-[10px] h-[6px] rounded-[2px] ${i <= v ? "bg-rose-500" : "bg-slate-200"}`} aria-hidden />
        ))}
      </span>
    </span>
  );
}

// ─── 5. Compromisos ──────────────────────────────────────────────────────────

type Compromis = C["compromisos"][number];
type Vista = "bloc" | "persona" | "termini";

interface GrupCompromisos {
  clau: string;
  cap: React.ReactNode;
  items: Compromis[];
}

function agrupaCompromisos(ctx: CtxInformeReunio, items: Compromis[], vista: Vista): GrupCompromisos[] {
  if (vista === "termini") {
    const ambData = items.filter((x) => esDataISO(x.quan)).sort((a, b) => (a.quan ?? "").localeCompare(b.quan ?? ""));
    const vencuts = ambData.filter((x) => esVencut(x.quan));
    const futurs = ambData.filter((x) => !esVencut(x.quan));
    const aprox = items.filter((x) => x.quan && !esDataISO(x.quan));
    const sense = items.filter((x) => !x.quan);
    return [
      { clau: "vencuts", cap: <span className="text-[12px] font-semibold text-red-700">Termini vençut</span>, items: vencuts },
      { clau: "data", cap: <span className="text-[12px] font-semibold text-text-primary">Amb data</span>, items: futurs },
      { clau: "aprox", cap: <span className="text-[12px] font-semibold text-text-primary">Termini aproximat</span>, items: aprox },
      { clau: "sense", cap: <span className="text-[12px] font-semibold text-text-primary">Sense termini</span>, items: sense },
    ].filter((g) => g.items.length);
  }
  const m = new Map<string, GrupCompromisos>();
  for (const x of items) {
    const r = resolQui(ctx, x.qui);
    let clau: string;
    let cap: React.ReactNode;
    if (vista === "persona") {
      clau = r?.participant?.id ?? r?.nom ?? "_";
      cap = r ? <QuiXip qui={x.qui} size={22} /> : <span className="text-[12px] font-semibold text-text-secondary">Sense responsable</span>;
    } else {
      const g = r?.grup ?? null;
      clau = g?.id ?? (r?.nosaltres ? "_nosaltres" : "_");
      cap = g ? <BlocXip grup={g} className="!text-[12px] !text-text-primary" /> : <span className="text-[12px] font-semibold text-text-primary">{r?.nosaltres ? "Nosaltres" : "Sense bloc"}</span>;
    }
    const grup = m.get(clau) ?? { clau, cap, items: [] };
    grup.items.push(x);
    m.set(clau, grup);
  }
  const ordreGrups = Array.from(ctx.grups.values()).sort((a, b) => a.ordre - b.ordre).map((g) => g.id);
  return Array.from(m.values()).sort((a, b) => {
    const ia = ordreGrups.indexOf(a.clau);
    const ib = ordreGrups.indexOf(b.clau);
    if (a.clau === "_") return 1;
    if (b.clau === "_") return -1;
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

function textCompromisos(ctx: CtxInformeReunio, items: Compromis[]): string {
  return items
    .map((x) => {
      const qui = resolQui(ctx, x.qui)?.nom ?? "—";
      return `- ${qui}: ${x.text}${x.quan ? ` (termini: ${fmtDataReunio(x.quan)})` : " (sense termini)"}`;
    })
    .join("\n");
}

function SeccioCompromisos({ items }: { items: Compromis[] }) {
  const ctx = useCtxInformeReunio();
  const [vista, setVista] = useState<Vista>(ctx.grups.size > 0 ? "bloc" : "persona");
  const grups = useMemo(() => agrupaCompromisos(ctx, items, vista), [ctx, items, vista]);
  const nostres = items.filter((x) => x.propi).length;
  return (
    <Seccio
      id={idConcl("compromisos")}
      titol="Compromisos"
      icon={<ListChecks size={14} />}
      n={items.length}
      subtitol={`${nostres} ${nostres === 1 ? "nostre" : "nostres"} · ${items.length - nostres} dels altres participants`}
      dreta={<BotoCopiar text={textCompromisos(ctx, items)} label="Copia els compromisos" />}
    >
      <div className="mb-12">
        <Segmentat<Vista>
          label="Agrupa els compromisos"
          valor={vista}
          onChange={setVista}
          opcions={[
            { id: "persona", label: "Per persona" },
            { id: "bloc", label: "Per bloc" },
            { id: "termini", label: "Per termini" },
          ]}
        />
      </div>

      {/* Escriptori: taula */}
      <div className="hidden md:block overflow-x-auto rounded-small border border-border">
        <table className="w-full text-left text-[12px]">
          <caption className="sr-only">Compromisos de la reunió</caption>
          <thead className="bg-background">
            <tr>
              <th scope="col" className={`${ETIQUETA} px-10 py-8 w-[190px]`}>
                Qui
              </th>
              <th scope="col" className={`${ETIQUETA} px-10 py-8`}>
                Compromís
              </th>
              <th scope="col" className={`${ETIQUETA} px-10 py-8 w-[130px]`}>
                Termini
              </th>
              <th scope="col" className={`${ETIQUETA} px-10 py-8 w-[100px]`}>
                Fermesa
              </th>
              <th scope="col" className={`${ETIQUETA} px-10 py-8 w-[80px]`}>
                Moment
              </th>
            </tr>
          </thead>
          {grups.map((g) => (
            <tbody key={g.clau} className="border-t border-border">
              <tr className="bg-background/70">
                <th scope="colgroup" colSpan={5} className="px-10 py-6 text-left font-normal">
                  <span className="flex flex-wrap items-center gap-8">
                    {g.cap}
                    <span className="text-[11px] text-text-secondary">{plural(g.items.length, "compromís", "compromisos")}</span>
                    <span className="ml-auto text-[11px] text-text-secondary">{g.items.filter((x) => x.quan).length} amb termini</span>
                  </span>
                </th>
              </tr>
              {g.items.map((x) => (
                <tr key={x.id} id={idConcl(`comp-${x.id}`)} className={`border-t border-border align-top scroll-mt-[120px] ${x.propi ? "bg-brand-light/30" : ""}`}>
                  <td className="px-10 py-8">
                    <QuiXip qui={x.qui} size={20} ambBloc={vista !== "bloc"} />
                  </td>
                  <td className="px-10 py-8">
                    <CosCompromis x={x} />
                  </td>
                  <td className="px-10 py-8">
                    <TerminiText termini={x.quan} />
                  </td>
                  <td className="px-10 py-8">
                    <FermesaXip f={x.fermesa} />
                  </td>
                  <td className="px-10 py-8">
                    <TempsXip segons={x.inici} />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      {/* Mòbil: targetes agrupades */}
      <div className="md:hidden space-y-14">
        {grups.map((g) => (
          <div key={g.clau}>
            <div className="flex flex-wrap items-center gap-8 mb-6">
              {g.cap}
              <span className="text-[11px] text-text-secondary">{plural(g.items.length, "compromís", "compromisos")}</span>
            </div>
            <ul className="space-y-8">
              {g.items.map((x) => (
                <li key={x.id} id={idConcl(`comp-m-${x.id}`)}>
                  <article className={`rounded-small border px-12 py-10 ${x.propi ? "border-brand/20 bg-brand-light/30" : "border-border bg-surface"}`}>
                    {vista !== "persona" && <QuiXip qui={x.qui} size={20} ambBloc={vista !== "bloc"} className="mb-6" />}
                    <CosCompromis x={x} />
                    <div className="mt-8 flex flex-wrap items-center gap-6">
                      <TerminiText termini={x.quan} />
                      <FermesaXip f={x.fermesa} />
                      <TempsXip segons={x.inici} />
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Seccio>
  );
}

function CosCompromis({ x }: { x: Compromis }) {
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-start gap-6">
        <span className="text-[13px] font-semibold text-text-primary leading-snug">{x.text}</span>
        {x.propi && (
          <Xip color="sky" size="xs">
            Nostre
          </Xip>
        )}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-secondary">
        <span>
          {x.id} · {TIPUS_COMPROMIS_REUNIO_LABEL[x.tipus]}
        </span>
        {x.aQui && (
          <span className="inline-flex items-center gap-4">
            per a <QuiXip qui={x.aQui} size={16} ambBloc={false} />
          </span>
        )}
        {!x.verificable && <span className="text-amber-800 font-semibold">Poc verificable</span>}
        {x.prioritatSeguiment === "ALTA" && <span className="font-semibold text-rose-700">Seguiment prioritari</span>}
      </p>
      {x.que && x.que !== x.text && <p className="mt-3 text-[12px] text-text-secondary leading-snug">{x.que}</p>}
      {x.condicions && <p className="mt-3 text-[12px] text-amber-900 leading-snug">Condicions: {x.condicions}</p>}
      {x.cita && <p className="mt-4 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary leading-relaxed">«{x.cita}»</p>}
    </div>
  );
}

// ─── 6. Pendents i propers passos ────────────────────────────────────────────

function SeccioPendents({ c }: { c: C }) {
  const ctx = useCtxInformeReunio();
  const llista = [
    ...c.pendents.map((p) => `- ${p.titol}${p.responsable ? ` (${resolQui(ctx, p.responsable)?.nom ?? ""})` : ""}${p.termini ? ` · ${fmtDataReunio(p.termini)}` : ""}`),
    ...c.seguentsPassos.map((p) => `- ${p.titol}${p.termini ? ` · ${fmtDataReunio(p.termini)}` : ""}`),
  ].join("\n");
  const passos = [...c.seguentsPassos].sort((a, b) => ordrePrioritat(a.prioritat) - ordrePrioritat(b.prioritat));
  return (
    <Seccio
      id={idConcl("pendents")}
      titol="Pendents i propers passos"
      icon={<ListTodo size={14} />}
      n={c.pendents.length + c.seguentsPassos.length}
      dreta={<BotoCopiar text={llista} label="Copia com a llista" />}
    >
      <div className="space-y-16">
        {c.pendents.length > 0 && (
          <Bloc titol={`Temes pendents (${c.pendents.length})`}>
            <ul className="divide-y divide-border rounded-small border border-border">
              {c.pendents.map((p, i) => (
                <li key={i} className="px-10 py-8">
                  <p className="text-[13px] font-semibold text-text-primary leading-snug">{p.titol}</p>
                  {p.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{p.descripcio}</p>}
                  <div className="mt-4 flex flex-wrap items-center gap-8">
                    {p.responsable ? (
                      <QuiXip qui={p.responsable} size={18} />
                    ) : (
                      <Xip color="amber" size="xs">
                        Sense responsable
                      </Xip>
                    )}
                    {p.termini && <TerminiText termini={p.termini} />}
                  </div>
                  <Linia etiqueta="Per què queda pendent" className="mt-4">
                    {p.motiu}
                  </Linia>
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {passos.length > 0 && (
          <Bloc titol={`Propers passos (${passos.length})`}>
            <ol className="space-y-8">
              {passos.map((p, i) => (
                <li key={i}>
                  <Targeta accent={p.prioritat === "ALTA" ? "#e11d48" : undefined}>
                    <div className="flex flex-wrap items-center gap-6 mb-4">
                      <h4 className="text-[13px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{p.titol}</h4>
                      <AccioSeguimentXip accio={p.tipus} />
                      {p.prioritat !== "MITJANA" && (
                        <Xip color={COLOR_PRIORITAT[p.prioritat]} size="xs">
                          Prioritat {PRIORITAT_LABEL[p.prioritat].toLowerCase()}
                        </Xip>
                      )}
                      {p.properPle && (
                        <Xip color="indigo" size="xs">
                          Proper ple
                        </Xip>
                      )}
                    </div>
                    {p.descripcio && <p className="text-[12px] text-text-primary leading-relaxed">{p.descripcio}</p>}
                    <div className="mt-6 flex flex-wrap items-center gap-8">
                      {p.responsable && <QuiXip qui={p.responsable} size={18} />}
                      {p.termini && <TerminiText termini={p.termini} />}
                      {p.compromisId && (
                        <a
                          href={`#${idConcl(`comp-${p.compromisId}`)}`}
                          className="inline-flex items-center min-h-[22px] px-6 rounded-pill border border-border bg-background text-[11px] font-semibold text-text-secondary hover:text-brand hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                        >
                          Compromís {p.compromisId}
                        </a>
                      )}
                    </div>
                    {p.textProposat && <TextCopiable text={p.textProposat} titol="Text proposat" label="Copia el text" preformatat className="mt-8" />}
                    <FontsLlista fonts={p.fonts} className="mt-6" />
                  </Targeta>
                </li>
              ))}
            </ol>
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

const ordrePrioritat = (p: "ALTA" | "MITJANA" | "BAIXA") => (p === "ALTA" ? 0 : p === "MITJANA" ? 1 : 2);

// ─── 7. Temes tractats ───────────────────────────────────────────────────────

const TRACTAT = { SI: { l: "Tractat", c: "emerald" }, PARCIAL: { l: "Tractat en part", c: "amber" }, NO: { l: "No tractat", c: "slate" } } as const;

function SeccioTemes({ c }: { c: C }) {
  return (
    <Seccio id={idConcl("temes")} titol="Temes tractats" icon={<ClipboardList size={14} />} n={c.temes.length}>
      <ul className="space-y-10">
        {c.temes.map((t, i) => (
          <li key={t.temaId ?? i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-4">
                <h4 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{t.titol}</h4>
                <Xip color={TRACTAT[t.tractat].c} size="xs">
                  {TRACTAT[t.tractat].l}
                </Xip>
              </div>
              {t.resum && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{t.resum}</p>}
              {t.resultat && (
                <p className="mt-6 rounded-small border border-border bg-background/60 px-10 py-6 text-[12px] text-text-primary leading-relaxed">
                  <span className="font-semibold">Resultat:</span> {t.resultat}
                </p>
              )}
              {t.objectius.length > 0 && (
                <ul className="mt-8 space-y-4">
                  {t.objectius.map((o, j) => (
                    <li key={j} className="flex items-start gap-8 text-[12px]">
                      <ObjectiuMarca estat={o.estat} />
                      <span className="min-w-0">
                        <span className="font-semibold text-text-primary">{o.titol ?? o.objectiuId ?? "Objectiu"}</span>
                        {o.comentari && <span className="text-text-secondary"> · {o.comentari}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {t.preguntes.length > 0 && (
                <Bloc titol={`Preguntes (${t.preguntes.length})`} className="mt-10">
                  <ul className="space-y-6">
                    {t.preguntes.map((p, j) => (
                      <li key={j} className="rounded-small border border-border px-10 py-8 min-w-0">
                        <div className="flex flex-wrap items-center gap-6">
                          <p className="text-[12px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{p.pregunta}</p>
                          {p.preparada && (
                            <Xip color="sky" size="xs">
                              Preparada
                            </Xip>
                          )}
                          <Xip color={COLOR_ESTAT_FORMULACIO[p.estat]} size="xs">
                            {ESTAT_FORMULACIO_LABEL[p.estat]}
                          </Xip>
                          {p.valoracio !== "DESCONEGUT" && (
                            <Xip color={COLOR_VALORACIO_RESPOSTA[p.valoracio]} size="xs">
                              {VALORACIO_RESPOSTA_LABEL[p.valoracio]}
                            </Xip>
                          )}
                        </div>
                        {p.resposta && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{p.resposta}</p>}
                        {(p.qui || p.inici != null) && (
                          <div className="mt-4 flex flex-wrap items-center gap-6">
                            <QuiXip qui={p.qui} size={16} ambBloc={false} />
                            <TempsXip segons={p.inici} />
                          </div>
                        )}
                        <FontsLlista fonts={p.fonts} className="mt-4" />
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              {(t.informacioNova.length > 0 || t.dadesNoves.length > 0) && (
                <div className="mt-10 grid gap-10 sm:grid-cols-2">
                  {t.informacioNova.length > 0 && (
                    <Bloc titol="Informació nova">
                      <Vinyetes items={t.informacioNova} className="!text-[12px]" />
                    </Bloc>
                  )}
                  {t.dadesNoves.length > 0 && (
                    <Bloc titol="Dades noves">
                      <ul className="space-y-4">
                        {t.dadesNoves.map((d, j) => (
                          <li key={j} className="flex flex-wrap items-center gap-6 text-[12px]">
                            <span className="text-text-secondary">{d.etiqueta}:</span>
                            <span className="font-bold text-text-primary tabular-nums">{d.valor}</span>
                            <QuiXip qui={d.qui} size={16} ambBloc={false} />
                            <TempsXip segons={d.inici} />
                          </li>
                        ))}
                      </ul>
                    </Bloc>
                  )}
                </div>
              )}
              <FontsLlista fonts={t.fonts} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── 16. La nostra actuació ──────────────────────────────────────────────────

function SeccioActuacio({ c }: { c: C }) {
  const a = c.actuacioNostra;
  return (
    <Seccio id={idConcl("actuacio")} titol="La nostra actuació" icon={<Scale size={14} />}>
      <div className="space-y-14">
        {a && (
          <>
            {(a.valoracio || a.nota != null) && (
              <div className="flex items-start gap-14">
                {a.nota != null && <NotaAnell nota={a.nota} mida={52} label={`Nota de la nostra actuació: ${fmtNota(a.nota)}`} />}
                {a.valoracio && <p className="flex-1 text-[13px] text-text-primary leading-relaxed">{a.valoracio}</p>}
              </div>
            )}
            {(a.puntsForts.length > 0 || a.puntsMillorar.length > 0) && (
              <div className="grid gap-8 sm:grid-cols-2">
                {a.puntsForts.length > 0 && (
                  <Caixa titol="Què ha anat bé" to="emerald">
                    <Vinyetes items={a.puntsForts} className="!text-[12px]" marcador="+" />
                  </Caixa>
                )}
                {a.puntsMillorar.length > 0 && (
                  <Caixa titol="Què cal millorar" to="amber">
                    <Vinyetes items={a.puntsMillorar} className="!text-[12px]" />
                  </Caixa>
                )}
              </div>
            )}
            {(a.oportunitatsPerdudes.length > 0 || a.errors.length > 0) && (
              <div className="grid gap-8 sm:grid-cols-2">
                {a.oportunitatsPerdudes.length > 0 && (
                  <Bloc titol="Oportunitats perdudes">
                    <Vinyetes items={a.oportunitatsPerdudes} className="!text-[12px]" />
                  </Bloc>
                )}
                {a.errors.length > 0 && (
                  <Caixa titol="Errors" to="rose">
                    <Vinyetes items={a.errors} className="!text-[12px]" marcador="−" />
                  </Caixa>
                )}
              </div>
            )}
          </>
        )}
        {c.incoherenciesNostres.length > 0 && (
          <Bloc titol={`Incoherències nostres (${c.incoherenciesNostres.length})`}>
            <ul className="space-y-8">
              {c.incoherenciesNostres.map((x, i) => (
                <li key={i} className="rounded-small border border-amber-200 bg-amber-50/40 px-10 py-8 min-w-0">
                  <div className="flex flex-wrap items-center gap-6 mb-3">
                    <p className="text-[13px] font-semibold text-text-primary mr-auto">{x.titol}</p>
                    <QuiXip qui={x.qui} size={18} ambBloc={false} />
                    <TempsXip segons={x.inici} />
                  </div>
                  {x.descripcio && <p className="text-[12px] text-text-primary leading-relaxed">{x.descripcio}</p>}
                  <Linia etiqueta="Risc" className="mt-3">
                    {x.risc}
                  </Linia>
                  <FontsLlista fonts={x.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── 17. Recomanacions per al ple ────────────────────────────────────────────

function SeccioRecomanacions({ items }: { items: C["recomanacionsPle"] }) {
  return (
    <Seccio id={idConcl("seguents")} titol="Recomanacions per al ple" icon={<Sparkles size={14} />} n={items.length}>
      <ul className="space-y-8">
        {items.map((r, i) => (
          <li key={i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-3">
                <h4 className="text-[13px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{r.titol}</h4>
                <AccioSeguimentXip accio={r.tipus} />
              </div>
              {r.descripcio && <p className="text-[12px] text-text-primary leading-relaxed">{r.descripcio}</p>}
              <FontsLlista fonts={r.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── 18. Limitacions i fonts ─────────────────────────────────────────────────

function SeccioLimitacions({ c }: { c: C }) {
  return (
    <Seccio id={idConcl("limitacions")} titol="Limitacions i fonts" icon={<FileSearch size={14} />}>
      <div className="space-y-14">
        {c.limitacions.length > 0 && (
          <Caixa titol="Limitacions" to="amber">
            <Vinyetes items={c.limitacions} className="!text-[12px] !text-amber-900" />
          </Caixa>
        )}
        {c.fontsConsultades.length > 0 && (
          <Bloc titol={`Fonts consultades (${c.fontsConsultades.length})`}>
            <FontsLlista fonts={c.fontsConsultades} />
          </Bloc>
        )}
        <p className="text-[11px] text-text-secondary">Generada amb IA: comprova-la a l&apos;àudio abans de citar-la.</p>
      </div>
    </Seccio>
  );
}
