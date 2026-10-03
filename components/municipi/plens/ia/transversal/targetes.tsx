"use client";

/**
 * Targetes dels elements de la transversal v2 (verificació de fets,
 * contradiccions, oportunitats, alertes...). Les fan servir el tauler de la
 * pestanya «Anàlisi transversal» i la previsualització de la quarantena.
 */

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, Copy, ExternalLink, FileText, Quote, ShieldAlert, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type { AnalisiMultiV2, ItemContext, Prioritat, Veredicte } from "@/lib/municipi-plens-ia";
import { copiaText } from "../../ui";
import { GrupRef, PleRef, QuiRef, RegidorRef, SENTIT_LABEL, TempsLink, TipusBadge, VotChip, dataCurta, etiquetaCls, titolPle, useRefs } from "../comu";
import { RefVideo, Refs, Sparkline } from "./grafics";
import {
  ORIGEN_VULNERABILITAT_LABEL, PRIORITAT_CLS, PRIORITAT_LABEL, TIPUS_AFIRMACIO_LABEL, TIPUS_ALERTA_LABEL, TIPUS_ALIANCA_CLS, TIPUS_ALIANCA_LABEL,
  TIPUS_CONTRADICCIO_LABEL, TIPUS_FONT_LABEL, TIPUS_NOVETAT_LABEL, TIPUS_OPORTUNITAT_LABEL, US_CITA_LABEL, VEREDICTE_CLS, VEREDICTE_LABEL, num,
} from "./etiquetes";

type A = AnalisiMultiV2;
const badge = "inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border whitespace-nowrap";
const targeta = "bg-surface border border-border rounded-card p-12 space-y-8 min-w-0";

export function VeredicteBadge({ v }: { v: Veredicte }) {
  return <span className={`${badge} ${VEREDICTE_CLS[v] ?? VEREDICTE_CLS.INVERIFICABLE}`}>{VEREDICTE_LABEL[v] ?? v}</span>;
}

export function PrioritatBadge({ p }: { p: Prioritat }) {
  return <span className={`${badge} ${PRIORITAT_CLS[p]}`}>Prioritat {PRIORITAT_LABEL[p].toLowerCase()}</span>;
}

/** Percentatge 0…1 amb barra fina */
function Mini01({ label, v }: { label: string; v: number }) {
  return (
    <span className="inline-flex items-center gap-5 text-[11px] text-text-secondary">
      {label}
      <span className="w-[48px] h-[5px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
        <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%` }} />
      </span>
      <span className="font-semibold tabular-nums text-text-primary">{Math.round(v * 100)} %</span>
    </span>
  );
}

// ─── Verificació de fets ─────────────────────────────────────────────────────

export function FetCard({ v }: { v: A["verificacions"][number] }) {
  const { basePath } = useMunicipi();
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <VeredicteBadge v={v.veredicte} />
        <TipusBadge text={TIPUS_AFIRMACIO_LABEL[v.tipus] ?? v.tipus} />
        {v.tema && <span className="text-[11px] text-text-tertiary">{v.tema}</span>}
        <span className="ml-auto">
          <Mini01 label="Confiança" v={v.confianca} />
        </span>
      </div>
      <blockquote className="text-[13px] font-medium text-text-primary leading-relaxed break-words">«{v.afirmacio}»</blockquote>
      <div className="flex flex-wrap items-center gap-8">
        <QuiRef regidorId={v.autorRegidorId} grupId={v.grupId} size={20} />
        <PleRef id={v.ref.pleId} />
        <TempsLink s={v.ref.inici} pleId={v.ref.pleId} />
      </div>
      <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line break-words">{v.evidencia}</p>
      {v.dadaCorrecta && (
        <p className="text-[12px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-small px-8 py-6 break-words">
          <span className="font-semibold">Dada correcta: </span>
          {v.dadaCorrecta}
        </p>
      )}
      {v.fonts.length > 0 && (
        <div>
          <p className={etiquetaCls}>Fonts</p>
          <ul className="mt-4 space-y-4">
            {v.fonts.map((f, i) => (
              <li key={i} className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
                <TipusBadge text={TIPUS_FONT_LABEL[f.tipus] ?? f.tipus} />
                {f.pleId && <PleRef id={f.pleId} />}
                {f.pleId && f.inici != null && <TempsLink s={f.inici} pleId={f.pleId} />}
                {f.decretId && (
                  <Link href={`${basePath}/decrets/${encodeURIComponent(f.decretId)}`} className="inline-flex items-center gap-4 text-[11px] font-medium text-brand hover:underline">
                    <FileText size={11} aria-hidden /> Obre el decret
                  </Link>
                )}
                {f.url && (
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[11px] font-medium text-brand hover:underline break-all">
                    <ExternalLink size={11} aria-hidden /> {domini(f.url)}
                  </a>
                )}
                {f.extracte && <span className="basis-full italic break-words">«{f.extracte}»</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function domini(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// ─── Novetats i alertes ──────────────────────────────────────────────────────

export function NovetatItem({ n }: { n: A["novetats"][number] }) {
  return (
    <li className="flex items-start gap-8 py-8 border-b border-border last:border-0">
      <Sparkles size={13} className="mt-[3px] shrink-0 text-violet-600" aria-hidden />
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-center gap-6">
          <TipusBadge text={TIPUS_NOVETAT_LABEL[n.tipus] ?? n.tipus} />
          <p className="text-[13px] font-semibold text-text-primary break-words">{n.titol}</p>
        </div>
        {n.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed break-words">{n.descripcio}</p>}
        {((n.grupIds?.length ?? 0) > 0 || (n.regidorIds?.length ?? 0) > 0) && (
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
            {n.grupIds?.map((g) => <GrupRef key={g} id={g} />)}
            {n.regidorIds?.map((r) => <RegidorRef key={r} id={r} size={18} />)}
          </div>
        )}
        <Refs refs={n.refs} max={2} />
      </div>
    </li>
  );
}

const NIVELL_CLS: Record<Prioritat, string> = {
  ALT: "border-l-red-500 bg-red-50/40",
  MITJA: "border-l-amber-500 bg-amber-50/40",
  BAIX: "border-l-slate-300",
};

export function AlertaItem({ a }: { a: A["alertes"][number] }) {
  return (
    <li className={`rounded-small border border-border border-l-[3px] px-10 py-8 space-y-4 ${NIVELL_CLS[a.nivell]}`}>
      <div className="flex flex-wrap items-center gap-6">
        <AlertTriangle size={13} className={a.nivell === "ALT" ? "text-red-600" : a.nivell === "MITJA" ? "text-amber-600" : "text-slate-500"} aria-hidden />
        <span className="text-[12px] font-semibold text-text-primary">{TIPUS_ALERTA_LABEL[a.tipus] ?? a.tipus}</span>
        <span className="text-[11px] text-text-tertiary">Nivell {PRIORITAT_LABEL[a.nivell].toLowerCase()}</span>
        {a.metrica && (
          <span className="ml-auto inline-flex items-center gap-4 text-[11px] tabular-nums text-text-secondary">
            {a.metrica.nom}: {num(a.metrica.abans)} <ArrowRight size={10} aria-label="passa a" /> <span className="font-semibold text-text-primary">{num(a.metrica.ara)}</span>
          </span>
        )}
      </div>
      <p className="text-[12px] text-text-primary leading-relaxed break-words">{a.text}</p>
      {((a.grupIds?.length ?? 0) > 0 || (a.regidorIds?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          {a.grupIds?.map((g) => <GrupRef key={g} id={g} />)}
          {a.regidorIds?.map((r) => <RegidorRef key={r} id={r} size={18} />)}
        </div>
      )}
      <Refs refs={a.refs} max={2} />
    </li>
  );
}

// ─── Contradiccions ──────────────────────────────────────────────────────────

export function ContradiccioCard({ c }: { c: A["contradiccionsTransversals"][number] }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <TipusBadge text={TIPUS_CONTRADICCIO_LABEL[c.tipus] ?? c.tipus} />
        {c.explotable && <span className={`${badge} bg-violet-50 text-violet-700 border-violet-200`}>Explotable</span>}
        <span className="text-[11px] text-text-tertiary">{c.tema}</span>
        <span className="ml-auto">
          <Mini01 label="Gravetat" v={c.gravetat} />
        </span>
      </div>
      <QuiRef regidorId={c.regidorId} grupId={c.grupId} size={20} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
        {([
          ["Abans", c.abans],
          ["Després", c.despres],
        ] as const).map(([t, r]) => (
          <div key={t} className="rounded-small bg-background px-10 py-8 space-y-4 min-w-0">
            <p className={etiquetaCls}>{t}</p>
            <p className="text-[12px] text-text-primary leading-relaxed break-words">{r.text}</p>
            <RefVideo r={r} />
          </div>
        ))}
      </div>
      {c.nota && <p className="text-[12px] text-text-secondary leading-relaxed break-words">{c.nota}</p>}
    </article>
  );
}

// ─── Estratègia ──────────────────────────────────────────────────────────────

export function OportunitatCard({ o, n }: { o: A["oportunitats"][number]; n?: number }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        {n != null && <span className="w-[20px] h-[20px] inline-flex items-center justify-center rounded-full bg-brand text-white text-[10px] font-bold tabular-nums">{n}</span>}
        <TipusBadge text={TIPUS_OPORTUNITAT_LABEL[o.tipus] ?? o.tipus} />
        <PrioritatBadge p={o.prioritat} />
        <span className="text-[11px] text-text-tertiary">{o.tema}</span>
      </div>
      <p className="text-[14px] font-semibold text-text-primary leading-snug break-words">{o.titol}</p>
      {(o.contraGrupId || o.contraRegidorId) && (
        <p className="flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
          Davant de <QuiRef regidorId={o.contraRegidorId} grupId={o.contraGrupId} size={18} />
        </p>
      )}
      <p className="text-[12px] text-text-primary leading-relaxed break-words">{o.accioSuggerida}</p>
      {o.missatgeClau && <MissatgeCopiable text={o.missatgeClau} />}
      <div className="flex flex-wrap gap-x-14 gap-y-4">
        <Mini01 label="Impacte" v={o.impacte} />
        <Mini01 label="Urgència" v={o.urgencia} />
      </div>
      <Refs refs={o.refs} max={2} />
    </article>
  );
}

export function VulnerabilitatCard({ v }: { v: A["vulnerabilitats"][number] }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <ShieldAlert size={14} className="text-red-600" aria-hidden />
        <TipusBadge text={ORIGEN_VULNERABILITAT_LABEL[v.origen] ?? v.origen} />
        <span className="text-[11px] text-text-tertiary">{v.tema}</span>
        <span className="ml-auto">
          <Mini01 label="Prob. d'atac" v={v.probabilitatAtac} />
        </span>
      </div>
      <p className="text-[14px] font-semibold text-text-primary leading-snug break-words">{v.titol}</p>
      <p className="text-[12px] text-text-secondary leading-relaxed break-words">{v.risc}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
        <div className="rounded-small bg-red-50/60 border border-red-100 px-10 py-8 min-w-0">
          <p className={etiquetaCls}>Què ens poden dir</p>
          <p className="mt-3 text-[12px] text-text-primary leading-relaxed break-words">{v.argumentContrari}</p>
        </div>
        <div className="rounded-small bg-emerald-50/60 border border-emerald-100 px-10 py-8 min-w-0">
          <p className={etiquetaCls}>Resposta</p>
          <p className="mt-3 text-[12px] text-text-primary leading-relaxed break-words">{v.resposta}</p>
        </div>
      </div>
      <Refs refs={v.refs} max={2} />
    </article>
  );
}

function MissatgeCopiable({ text }: { text: string }) {
  const { success, error } = useToast();
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-start gap-8 rounded-small bg-violet-50/70 border border-violet-200 px-10 py-8">
      <Quote size={13} className="mt-[2px] shrink-0 text-violet-600" aria-hidden />
      <p className="flex-1 min-w-0 text-[12px] font-medium text-violet-950 leading-relaxed break-words">{text}</p>
      <button
        type="button"
        onClick={async () => {
          if (await copiaText(text)) {
            setOk(true);
            success("Text copiat");
            window.setTimeout(() => setOk(false), 2000);
          } else error("No s'ha pogut copiar");
        }}
        className="shrink-0 inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-violet-700 hover:bg-violet-100"
        aria-label="Copia el text"
        title="Copia"
      >
        {ok ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
      </button>
    </div>
  );
}

export function CitaClauCard({ c }: { c: A["citesClau"][number] }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <TipusBadge text={US_CITA_LABEL[c.us] ?? c.us} />
        <span className="text-[11px] text-text-tertiary">{c.tema}</span>
        <span className="ml-auto">
          <Mini01 label="Impacte" v={c.impacte} />
        </span>
      </div>
      <RegidorRef id={c.regidorId} size={22} />
      <MissatgeCopiable text={`«${c.cita}»`} />
      <div className="flex flex-wrap items-center gap-6">
        <PleRef id={c.ref.pleId} />
        <TempsLink s={c.ref.inici} pleId={c.ref.pleId} />
      </div>
    </article>
  );
}

export function ArgumentariBloc({ a }: { a: A["argumentari"][number] }) {
  return (
    <article className={targeta}>
      <p className="text-[14px] font-semibold text-text-primary break-words">{a.tema}</p>
      {a.dadesClau.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {a.dadesClau.map((d, i) => (
            <div key={i} className="rounded-small bg-background px-10 py-6 min-w-0">
              <dt className="text-[11px] text-text-secondary break-words">{d.dada}</dt>
              <dd className="flex flex-wrap items-center gap-6 mt-2">
                <span className="text-[15px] font-bold tabular-nums text-text-primary">{d.valor}</span>
                {d.ref && <TempsLink s={d.ref.inici} pleId={d.ref.pleId} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {a.missatges.length > 0 && (
        <div className="space-y-6">
          <p className={etiquetaCls}>Missatges</p>
          {a.missatges.map((m, i) => (
            <MissatgeCopiable key={i} text={m} />
          ))}
        </div>
      )}
      {a.contraarguments.length > 0 && (
        <div>
          <p className={etiquetaCls}>Si ens diuen… responem</p>
          <ul className="mt-4 space-y-6">
            {a.contraarguments.map((c, i) => (
              <li key={i} className="text-[12px] leading-relaxed break-words">
                <p className="text-red-800">«{c.argument}»</p>
                <p className="mt-2 pl-10 border-l-2 border-emerald-300 text-text-primary">{c.resposta}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export function PrediccioItem({ p }: { p: A["prediccions"][number] }) {
  return (
    <li className="flex flex-wrap items-center gap-x-10 gap-y-4 py-8 border-b border-border last:border-0">
      <span className="text-[13px] font-medium text-text-primary min-w-0 flex-1 break-words">{p.tema}</span>
      <VotChip grupId={p.grupId} sentit={p.sentitPrevist} />
      <span className="text-[12px] font-semibold tabular-nums text-text-primary w-[44px] text-right">{Math.round(p.probabilitat * 100)} %</span>
      <span className="basis-full text-[11px] text-text-secondary break-words">{p.basatEn}</span>
    </li>
  );
}

// ─── Votacions ───────────────────────────────────────────────────────────────

export function CanviVotItem({ c }: { c: A["canvisVot"][number] }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <GrupRef id={c.grupId} />
        <span className="text-[12px] font-medium text-text-primary">{c.tema}</span>
        <span className={`${badge} ml-auto ${c.coherent ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
          {c.coherent ? "Canvi justificat" : "Canvi incoherent"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <VotChip grupId={c.grupId} sentit={c.abans.sentit} />
        <TempsLink s={c.abans.inici} pleId={c.abans.pleId} />
        <ArrowRight size={13} className="text-text-tertiary" aria-label="després" />
        <VotChip grupId={c.grupId} sentit={c.despres.sentit} />
        <TempsLink s={c.despres.inici} pleId={c.despres.pleId} />
      </div>
      <p className="text-[11px] text-text-tertiary">
        {SENTIT_LABEL[c.abans.sentit]} a {useTitolPle(c.abans.pleId)} · {SENTIT_LABEL[c.despres.sentit]} a {useTitolPle(c.despres.pleId)}
      </p>
      {c.motiuDeclarat && <p className="text-[12px] text-text-secondary leading-relaxed break-words">Motiu declarat: {c.motiuDeclarat}</p>}
    </article>
  );
}

function useTitolPle(id: string): string {
  const { plens } = useRefs();
  return titolPle(plens?.get(id));
}

export function PropostaRecuperadaItem({ p }: { p: A["propostesRecuperades"][number] }) {
  return (
    <article className={targeta}>
      <div className="flex flex-wrap items-center gap-6">
        <p className="text-[13px] font-semibold text-text-primary break-words flex-1 min-w-0">{p.titol}</p>
        {p.apropiacio && <span className={`${badge} bg-violet-50 text-violet-700 border-violet-200`}>Apropiació</span>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
        {([
          ["Rebutjada", p.rebutjada, "text-red-700"],
          ["Aprovada", p.aprovada, "text-emerald-800"],
        ] as const).map(([t, r, cls]) => (
          <div key={t} className="rounded-small bg-background px-10 py-8 space-y-4 min-w-0">
            <p className={`text-[11px] font-semibold ${cls}`}>{t}</p>
            {r.proposantGrupId && <GrupRef id={r.proposantGrupId} />}
            <RefVideo r={r} />
          </div>
        ))}
      </div>
      {p.nota && <p className="text-[12px] text-text-secondary break-words">{p.nota}</p>}
    </article>
  );
}

export function AliancaItem({ a }: { a: A["aliances"][number] }) {
  return (
    <li className="rounded-small border border-border px-10 py-8 space-y-6">
      <div className="flex flex-wrap items-center gap-6">
        {a.grupIds.map((g, i) => (
          <span key={g} className="inline-flex items-center gap-6">
            {i > 0 && <span className="text-text-tertiary">+</span>}
            <GrupRef id={g} />
          </span>
        ))}
        <span className={`${badge} ml-auto ${TIPUS_ALIANCA_CLS[a.tipus]}`}>{TIPUS_ALIANCA_LABEL[a.tipus] ?? a.tipus}</span>
      </div>
      <div className="flex items-center gap-8">
        <span className="text-[11px] text-text-secondary w-[44px]">Força</span>
        <span className="flex-1 h-[6px] rounded-full bg-slate-100 overflow-hidden" role="meter" aria-label="Força de l'aliança" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(a.forca)}>
          <span className={`block h-full rounded-full ${a.tipus === "TRENCADA" ? "bg-red-400" : "bg-brand"}`} style={{ width: `${Math.max(2, a.forca)}%` }} />
        </span>
        <span className="text-[12px] font-semibold tabular-nums w-[36px] text-right">{Math.round(a.forca)}</span>
      </div>
      {a.temes.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {a.temes.map((t) => (
            <TipusBadge key={t} text={t} />
          ))}
        </div>
      )}
      {a.nota && <p className="text-[12px] text-text-secondary break-words">{a.nota}</p>}
      <Refs refs={a.refs} max={2} />
    </li>
  );
}

// ─── Cronologia i context ────────────────────────────────────────────────────

export function Cronologia({ items }: { items: A["cronologia"] }) {
  const [tots, setTots] = useState(false);
  const ordenats = [...items].sort((a, b) => a.data.localeCompare(b.data));
  const visibles = tots ? ordenats : ordenats.slice(-12);
  return (
    <>
      {ordenats.length > 12 && !tots && (
        <button type="button" onClick={() => setTots(true)} className="mb-8 min-h-[28px] text-[12px] font-semibold text-text-secondary hover:text-text-primary">
          Mostra les {ordenats.length - 12} fites anteriors
        </button>
      )}
      <ol className="relative space-y-12 pl-18 before:absolute before:left-[5px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border">
        {visibles.map((c, i) => (
          <li key={i} className="relative">
            <span className="absolute -left-18 top-[5px] w-[12px] h-[12px] rounded-full bg-surface border-2 border-violet-500" aria-hidden />
            <p className="text-[11px] font-semibold tabular-nums text-text-secondary">{dataCurta(c.data) || c.data}</p>
            <p className="mt-2 text-[13px] font-semibold text-text-primary break-words">{c.titol}</p>
            {c.descripcio && <p className="mt-2 text-[12px] text-text-secondary leading-relaxed break-words">{c.descripcio}</p>}
            {c.pleId && (
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <PleRef id={c.pleId} />
                <TempsLink s={c.inici} pleId={c.pleId} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

export function ItemContextCard({ it }: { it: ItemContext }) {
  const refs = useRefs();
  const valors = (it.serie ?? []).filter((s) => typeof s.valor === "number");
  return (
    <li className="rounded-small border border-border p-10 space-y-6">
      {(it.titol || it.tema) && (
        <div className="flex flex-wrap items-center gap-6">
          {it.titol && <p className="text-[13px] font-semibold text-text-primary break-words">{it.titol}</p>}
          {it.tema && <TipusBadge text={it.tema} />}
        </div>
      )}
      <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-line break-words">{it.descripcio}</p>
      {((it.grupIds?.length ?? 0) > 0 || (it.regidorIds?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          {it.grupIds?.map((g) => <GrupRef key={g} id={g} />)}
          {it.regidorIds?.map((r) => <RegidorRef key={r} id={r} size={18} />)}
        </div>
      )}
      {valors.length >= 2 && (
        <div className="max-w-[320px]">
          <Sparkline valors={valors.map((s) => s.valor as number)} etiquetes={valors.map((s) => titolPle(refs.plens?.get(s.pleId)))} label={it.titol ?? "Evolució"} />
        </div>
      )}
      {(it.pleIds?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-4">
          {it.pleIds!.slice(0, 6).map((p) => (
            <PleRef key={p} id={p} />
          ))}
          {it.pleIds!.length > 6 && <span className="text-[11px] text-text-tertiary self-center">+{it.pleIds!.length - 6}</span>}
        </div>
      )}
      <Refs refs={it.evidencies} max={2} />
    </li>
  );
}
