"use client";

/**
 * Seguiment dels compromisos detectats als plens (COMPROMÍS #047): taula a
 * escriptori i targetes a mòbil, filtres per estat, grup, tema i vençuts, i
 * calaix de detall amb l'evidència al vídeo i l'historial de verificacions.
 * Els revisors (plens.ia EDIT) en poden canviar l'estat amb una nota.
 */

import { useMemo, useState } from "react";
import { AlertTriangle, Bot, CalendarClock, Check, ClipboardList, FileText, Play, Search, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, type Compromis, type EstatCompromis } from "@/lib/municipi-plens-ia";
import { grupEnData, type GrupMunicipal } from "@/lib/municipi-grups";
import { PlensApiError } from "../usePlens";
import { comparaText } from "../useGrups";
import { grupPerClau } from "../regidors-ui";
import { tempsRelatiu } from "../ui";
import {
  AnalisiRefsProvider, ESTAT_COMPROMIS_CLS, ESTAT_COMPROMIS_DOT, ErrorCarrega, EstatCompromisBadge, GrupRef, RegidorRef, SkeletonTargetes,
  TIPUS_COMPROMIS_LABEL, TipusBadge, dataCurta, diesFins, etiquetaCls, numCompromis, tempsLlarg, useCompromisos, useEditaCompromis, useRefs,
  type AnalisiRefs,
} from "./comu";
import { Calaix } from "./Calaix";
import { McpGuia } from "./McpGuia";

const ESTATS_OBERTS: EstatCompromis[] = ["PENDENT_VERIFICACIO", "EN_CURS", "PARCIAL"];

function dataDe(iso: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Grup del compromís: l'indicat o el de l'autor el dia del ple. */
function grupDelCompromis(c: Compromis, refs: Pick<AnalisiRefs, "index">): GrupMunicipal | null {
  if (c.grupId) return grupPerClau(c.grupId, refs.index);
  const r = c.autorRegidorId ? refs.index.regidorPerId.get(c.autorRegidorId) : undefined;
  return r ? grupPerClau(grupEnData(r, dataDe(c.dataCompromis)), refs.index) : null;
}

/** Origen de la darrera actualització: IA via transversal, IA via seguiment, IA via decret o manual. */
function OrigenBadge({ c }: { c: Compromis }) {
  const d = c.seguiment[c.seguiment.length - 1];
  if (!d) return null;
  const ia = d.origen === "IA";
  const decret = ia && d.fase === "DECRET";
  const text = !ia ? "Manual" : decret ? "IA · decret" : d.fase === "MULTI" ? "IA · transversal" : "IA · seguiment";
  return (
    <span
      className={`inline-flex items-center gap-3 text-[10px] font-semibold px-6 py-[1px] rounded-pill border whitespace-nowrap ${
        decret
          ? "bg-amber-50 text-amber-800 border-amber-200"
          : ia ? (d.fase === "MULTI" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-sky-50 text-sky-800 border-sky-200") : "bg-slate-100 text-slate-700 border-slate-200"
      }`}
      title={`Darrera actualització: ${text} (${dataCurta(d.data)})`}
    >
      {ia ? <Bot size={10} aria-hidden /> : <UserRound size={10} aria-hidden />}
      {text}
    </span>
  );
}

function vencut(c: Compromis, ara = Date.now()): number | null {
  if (!ESTATS_OBERTS.includes(c.estat)) return null;
  const d = diesFins(c.dataPrevista, ara);
  return d !== null && d < 0 ? -d : null;
}

export function Compromisos({
  refsBase,
  compromisId,
  onObre,
}: {
  refsBase: Omit<AnalisiRefs, "dataRef" | "pleId">;
  compromisId: string | null;
  onObre: (id: string | null) => void;
}) {
  const { can, clioAdmin } = useMunicipiPermis();
  const potRevisar = can || clioAdmin;
  const q = useCompromisos();
  const [estat, setEstat] = useState<EstatCompromis | "">("");
  const [grup, setGrup] = useState("");
  const [tema, setTema] = useState("");
  const [nomesVencuts, setNomesVencuts] = useState(false);
  const [cerca, setCerca] = useState("");
  const refs: AnalisiRefs = useMemo(() => ({ ...refsBase, dataRef: null, pleId: null }), [refsBase]);

  const items = useMemo(() => q.data?.items ?? [], [q.data]);

  const { recompte, nVencuts, grups, temes } = useMemo(() => {
    const recompte = Object.fromEntries(ESTAT_COMPROMIS.map((e) => [e, 0])) as Record<EstatCompromis, number>;
    let nVencuts = 0;
    const grups = new Map<string, GrupMunicipal>();
    const temes = new Set<string>();
    for (const c of items) {
      recompte[c.estat] = (recompte[c.estat] ?? 0) + 1;
      if (vencut(c) !== null) nVencuts++;
      const g = grupDelCompromis(c, refs);
      if (g) grups.set(g.id, g);
      if (c.tema) temes.add(c.tema);
    }
    return {
      recompte,
      nVencuts,
      grups: Array.from(grups.values()).sort((a, b) => a.ordre - b.ordre),
      temes: Array.from(temes).sort(comparaText),
    };
  }, [items, refs]);

  const filtrats = useMemo(() => {
    const t = cerca.trim().toLowerCase();
    return items
      .filter((c) => {
        if (estat && c.estat !== estat) return false;
        if (grup && grupDelCompromis(c, refs)?.id !== grup) return false;
        if (tema && c.tema !== tema) return false;
        if (nomesVencuts && vencut(c) === null) return false;
        if (t && !`${numCompromis(c.numero)} ${c.text} ${c.tema ?? ""} ${c.pleTitol ?? ""}`.toLowerCase().includes(t)) return false;
        return true;
      })
      .sort((a, b) => b.numero - a.numero);
  }, [items, estat, grup, tema, nomesVencuts, cerca, refs]);

  const seleccionat = compromisId ? items.find((c) => c.id === compromisId) ?? null : null;
  const hiHaFiltres = !!(estat || grup || tema || nomesVencuts || cerca.trim());
  const netejaFiltres = () => {
    setEstat("");
    setGrup("");
    setTema("");
    setNomesVencuts(false);
    setCerca("");
  };

  if (q.isLoading) return <SkeletonTargetes n={4} alt={84} />;
  if (q.isError) return <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} titol="No s'han pogut carregar els compromisos" />;

  if (items.length === 0) {
    return (
      <div className="bg-surface border border-dashed border-border rounded-card px-16 py-24 sm:py-32">
        <div className="flex flex-col items-center text-center gap-8 mb-16">
          <span className="w-[48px] h-[48px] rounded-full bg-background border border-border flex items-center justify-center text-text-tertiary">
            <ClipboardList size={20} aria-hidden />
          </span>
          <p className="text-[14px] font-semibold text-text-primary">Encara no hi ha cap compromís registrat</p>
          <p className="text-[12px] text-text-secondary max-w-[440px]">
            Els compromisos i anuncis que la IA detecta en un ple es registren aquí quan se n&apos;accepta l&apos;anàlisi. Després es poden verificar amb una anàlisi de seguiment o manualment.
          </p>
        </div>
        <McpGuia fase="PLE" />
      </div>
    );
  }

  return (
    <AnalisiRefsProvider value={refs}>
      <div className="space-y-12">
        {/* Resum per estat (també filtra) */}
        <div className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
          <ul className="flex gap-6 w-max" aria-label="Compromisos per estat">
            {ESTAT_COMPROMIS.filter((e) => recompte[e] > 0).map((e) => (
              <li key={e}>
                <button
                  type="button"
                  aria-pressed={estat === e}
                  onClick={() => setEstat((v) => (v === e ? "" : e))}
                  className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] font-medium whitespace-nowrap transition-colors ${
                    estat === e ? `${ESTAT_COMPROMIS_CLS[e]} font-semibold` : "bg-surface border-border text-text-secondary hover:text-text-primary hover:border-slate-300"
                  }`}
                >
                  <span className={`w-[7px] h-[7px] rounded-full ${ESTAT_COMPROMIS_DOT[e]}`} aria-hidden />
                  {ESTAT_COMPROMIS_LABEL[e]}
                  <span className="tabular-nums font-semibold">{recompte[e]}</span>
                </button>
              </li>
            ))}
            {nVencuts > 0 && (
              <li>
                <button
                  type="button"
                  aria-pressed={nomesVencuts}
                  onClick={() => setNomesVencuts((v) => !v)}
                  className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] font-semibold whitespace-nowrap transition-colors ${
                    nomesVencuts ? "bg-red-600 border-red-600 text-white" : "bg-red-50 border-red-200 text-red-700 hover:border-red-300"
                  }`}
                >
                  <AlertTriangle size={12} aria-hidden /> Vençuts <span className="tabular-nums">{nVencuts}</span>
                </button>
              </li>
            )}
          </ul>
        </div>

        {/* Filtres */}
        <div className="flex flex-wrap items-center gap-8">
          <label className="relative flex items-center flex-1 min-w-[200px] sm:max-w-[280px]">
            <span className="sr-only">Cerca compromisos</span>
            <Search size={14} className="absolute left-10 text-text-tertiary pointer-events-none" aria-hidden />
            <input
              type="search"
              value={cerca}
              onChange={(e) => setCerca(e.target.value)}
              placeholder="Cerca per text, número o ple…"
              className={`${controlCls} !h-[34px] pl-32`}
            />
          </label>
          {grups.length > 0 && (
            <select value={grup} onChange={(e) => setGrup(e.target.value)} aria-label="Filtra per grup" className={`${controlCls} !h-[34px] !w-auto pr-28`}>
              <option value="">Tots els grups</option>
              {grups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.sigles || g.nom}
                </option>
              ))}
            </select>
          )}
          {temes.length > 0 && (
            <select value={tema} onChange={(e) => setTema(e.target.value)} aria-label="Filtra per tema" className={`${controlCls} !h-[34px] !w-auto max-w-[200px] pr-28`}>
              <option value="">Tots els temes</option>
              {temes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          {hiHaFiltres && (
            <button type="button" onClick={netejaFiltres} className="h-[34px] px-8 rounded-small text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary">
              Treu els filtres
            </button>
          )}
          <span className="ml-auto text-[12px] tabular-nums text-text-tertiary" aria-live="polite">
            {filtrats.length} de {items.length}
          </span>
        </div>

        {filtrats.length === 0 ? (
          <EmptyState
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<ClipboardList size={20} />}
            title="Cap compromís amb aquests filtres"
            action={
              <ActionButton variant="secondary" size="sm" onClick={netejaFiltres}>
                Treu els filtres
              </ActionButton>
            }
          />
        ) : (
          <>
            {/* Escriptori: taula */}
            <div className="hidden md:block bg-surface border border-border rounded-card shadow-card overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border bg-background/60">
                    {["Núm.", "Compromís", "Autor", "Tema", "Data prevista", "Evidència", "Estat"].map((h) => (
                      <th key={h} scope="col" className="px-12 py-8 text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtrats.map((c) => (
                    <FilaCompromis key={c.id} c={c} onObre={() => onObre(c.id)} />
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mòbil: targetes */}
            <ul className="md:hidden space-y-8">
              {filtrats.map((c) => (
                <li key={c.id}>
                  <TargetaCompromis c={c} onObre={() => onObre(c.id)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Calaix
        open={!!compromisId}
        onClose={() => onObre(null)}
        titol={seleccionat ? `Compromís ${numCompromis(seleccionat.numero)}` : "Compromís"}
        capcalera={seleccionat ? <EstatCompromisBadge estat={seleccionat.estat} /> : undefined}
        amplada={680}
      >
        {seleccionat ? (
          <CompromisDetall key={seleccionat.id} c={seleccionat} potRevisar={potRevisar} />
        ) : (
          <EmptyState icon={<ClipboardList size={20} />} title="No s'ha trobat aquest compromís" />
        )}
      </Calaix>
    </AnalisiRefsProvider>
  );
}

/** Permís de revisió: plens.ia EDIT (els admins de Clio també). */
function useMunicipiPermis() {
  const { can, clioAdmin } = useMunicipi();
  return { can: can("plens.ia", "EDIT"), clioAdmin };
}

// ─── Peces de la llista ──────────────────────────────────────────────────────

function DataPrevista({ c, compacte = false }: { c: Compromis; compacte?: boolean }) {
  if (!c.dataPrevista) return <span className="text-[12px] text-text-tertiary">—</span>;
  const dies = vencut(c);
  const falten = ESTATS_OBERTS.includes(c.estat) ? diesFins(c.dataPrevista) : null;
  return (
    <span className="inline-flex flex-col">
      <span className={`inline-flex items-center gap-4 text-[12px] whitespace-nowrap ${dies !== null ? "font-semibold text-red-700" : "text-text-primary"}`}>
        {dies !== null ? <AlertTriangle size={12} aria-hidden /> : !compacte && <CalendarClock size={12} className="text-text-tertiary" aria-hidden />}
        {dataCurta(c.dataPrevista)}
      </span>
      {dies !== null ? (
        <span className="text-[11px] text-red-700">Vençut fa {dies === 1 ? "1 dia" : `${dies} dies`}</span>
      ) : falten !== null && falten <= 30 ? (
        <span className="text-[11px] text-amber-800">{falten === 0 ? "Venç avui" : `Falten ${falten === 1 ? "1 dia" : `${falten} dies`}`}</span>
      ) : null}
    </span>
  );
}

function Evidencia({ c, stopPropagation = false }: { c: Compromis; stopPropagation?: boolean }) {
  const { basePath } = useMunicipi();
  if (c.inici == null) return <span className="text-[12px] text-text-tertiary">—</span>;
  return (
    <Link
      href={`${basePath}/plens/${encodeURIComponent(c.pleId)}?t=${Math.floor(c.inici)}`}
      onClick={(e) => stopPropagation && e.stopPropagation()}
      className="relative z-[1] inline-flex items-center gap-4 h-[28px] px-8 rounded-[6px] text-[11px] font-semibold tabular-nums whitespace-nowrap text-brand bg-brand-light/70 hover:bg-brand-light"
      aria-label={`Obre el vídeo del ple al moment ${tempsLlarg(c.inici)}`}
    >
      <Play size={10} className="fill-current" aria-hidden /> Vídeo {tempsLlarg(c.inici)}
    </Link>
  );
}

function AutorCompromis({ c }: { c: Compromis }) {
  const data = dataDe(c.dataCompromis);
  if (c.autorRegidorId) return <RegidorRef id={c.autorRegidorId} size={22} data={data} />;
  if (c.grupId) return <GrupRef id={c.grupId} />;
  return <span className="text-[12px] text-text-tertiary">—</span>;
}

function FilaCompromis({ c, onObre }: { c: Compromis; onObre: () => void }) {
  return (
    <tr className="relative align-top hover:bg-background/70 transition-colors cursor-pointer" onClick={onObre}>
      <td className="px-12 py-10 text-[12px] font-bold tabular-nums text-text-secondary whitespace-nowrap">{numCompromis(c.numero)}</td>
      <td className="px-12 py-10 min-w-[240px]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onObre();
          }}
          className="text-left text-[13px] font-medium text-text-primary leading-snug line-clamp-2 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
        >
          {c.text}
        </button>
        <p className="mt-2 text-[11px] text-text-tertiary truncate max-w-[360px]">
          {[c.pleTitol, c.dataCompromis ? dataCurta(c.dataCompromis) : null].filter(Boolean).join(" · ")}
        </p>
      </td>
      <td className="px-12 py-10 max-w-[200px]">
        <AutorCompromis c={c} />
      </td>
      <td className="px-12 py-10">
        <div className="flex flex-col items-start gap-3">
          {c.tema && <span className="text-[12px] text-text-primary">{c.tema}</span>}
          <span className="text-[11px] text-text-tertiary">{TIPUS_COMPROMIS_LABEL[c.tipus] ?? c.tipus}</span>
        </div>
      </td>
      <td className="px-12 py-10">
        <DataPrevista c={c} />
      </td>
      <td className="px-12 py-10" onClick={(e) => e.stopPropagation()}>
        <Evidencia c={c} />
      </td>
      <td className="px-12 py-10">
        <div className="flex flex-col items-start gap-3">
          <EstatCompromisBadge estat={c.estat} />
          <OrigenBadge c={c} />
        </div>
      </td>
    </tr>
  );
}

function TargetaCompromis({ c, onObre }: { c: Compromis; onObre: () => void }) {
  return (
    <article className="relative bg-surface border border-border rounded-card shadow-card p-12 space-y-8 focus-within:ring-2 focus-within:ring-brand/30">
      <div className="flex items-center gap-6">
        <span className="text-[11px] font-bold tabular-nums text-text-secondary tracking-[0.5px]">{numCompromis(c.numero)}</span>
        <span className="ml-auto inline-flex items-center gap-4">
          <OrigenBadge c={c} />
          <EstatCompromisBadge estat={c.estat} />
        </span>
      </div>
      <h3 className="text-[13px] font-medium text-text-primary leading-snug">
        <button type="button" onClick={onObre} className="text-left line-clamp-3 after:absolute after:inset-0 after:rounded-card focus-visible:outline-none">
          {c.text}
        </button>
      </h3>
      <AutorCompromis c={c} />
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
        {c.tema && <TipusBadge text={c.tema} />}
        <DataPrevista c={c} compacte />
        <span className="ml-auto">
          <Evidencia c={c} stopPropagation />
        </span>
      </div>
    </article>
  );
}

// ─── Detall ──────────────────────────────────────────────────────────────────

function CompromisDetall({ c, potRevisar }: { c: Compromis; potRevisar: boolean }) {
  const { basePath } = useMunicipi();
  const data = dataDe(c.dataCompromis);
  const historial = useMemo(() => [...c.seguiment].sort((a, b) => a.data.localeCompare(b.data)), [c.seguiment]);

  return (
    <div className="space-y-16 pb-8">
      <p className="text-[15px] font-medium text-text-primary leading-relaxed whitespace-pre-line break-words">{c.text}</p>
      {c.cita && (
        <blockquote className="border-l-2 border-border pl-10 text-[13px] italic text-text-secondary leading-relaxed break-words">«{c.cita}»</blockquote>
      )}

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-12">
        <Dada label="Autor">
          <AutorCompromis c={c} />
        </Dada>
        <Dada label="Grup (aquell dia)">
          {c.grupId ? <GrupRef id={c.grupId} /> : c.autorRegidorId ? <GrupAutor c={c} data={data} /> : <span className="text-text-tertiary">—</span>}
        </Dada>
        <Dada label="Ple">
          <Link href={`${basePath}/plens/${encodeURIComponent(c.pleId)}`} className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline">
            <FileText size={12} aria-hidden /> {c.pleTitol || "Obre el ple"}
          </Link>
          {c.dataCompromis && <span className="block text-[11px] text-text-tertiary mt-2">{dataCurta(c.dataCompromis, { day: "numeric", month: "long", year: "numeric" })}</span>}
        </Dada>
        <Dada label="Evidència">
          <Evidencia c={c} />
        </Dada>
        <Dada label="Tema">{c.tema || <span className="text-text-tertiary">—</span>}</Dada>
        <Dada label="Tipus">{TIPUS_COMPROMIS_LABEL[c.tipus] ?? c.tipus}</Dada>
        <Dada label="Data prevista">
          <DataPrevista c={c} />
        </Dada>
        <Dada label="Estat">
          <span className="inline-flex flex-wrap items-center gap-4">
            <EstatCompromisBadge estat={c.estat} />
            <OrigenBadge c={c} />
          </span>
        </Dada>
      </dl>

      <section aria-labelledby="cp-hist-t">
        <h3 id="cp-hist-t" className={etiquetaCls}>
          Seguiment
        </h3>
        <ol className="mt-10 relative space-y-14 pl-20 before:absolute before:left-[6px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border">
          <li className="relative">
            <span className="absolute -left-20 top-[3px] w-[14px] h-[14px] rounded-full bg-surface border-2 border-brand" aria-hidden />
            <p className="text-[12px] font-semibold text-text-primary">Detectat al ple</p>
            <p className="text-[11px] text-text-tertiary">{c.dataCompromis ? dataCurta(c.dataCompromis) : dataCurta(c.createdAt)}</p>
          </li>
          {historial.map((h, i) => (
            <li key={i} className="relative">
              <span className={`absolute -left-20 top-[3px] w-[14px] h-[14px] rounded-full border-2 border-surface ${ESTAT_COMPROMIS_DOT[h.estat]}`} aria-hidden />
              <div className="flex flex-wrap items-center gap-6">
                <EstatCompromisBadge estat={h.estat} />
                <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary">
                  {h.origen === "IA" ? <Bot size={11} aria-hidden /> : <UserRound size={11} aria-hidden />}
                  {h.origen === "IA"
                    ? h.fase === "DECRET"
                      ? "Suggeriment IA (decret d'alcaldia)"
                      : h.fase === "MULTI" ? "Verificació IA (anàlisi transversal)" : "Verificació IA (seguiment)"
                    : "Manual"}
                  {h.autor ? ` · ${h.autor}` : ""} · {dataCurta(h.data)}
                </span>
              </div>
              {h.nota && <p className="mt-4 text-[12px] text-text-primary leading-relaxed whitespace-pre-line break-words">{h.nota}</p>}
              {h.cita && <blockquote className="mt-4 border-l-2 border-border pl-8 text-[12px] italic text-text-secondary break-words">«{h.cita}»</blockquote>}
              {h.decretId && (
                <Link
                  href={`${basePath}/decrets/${encodeURIComponent(h.decretId)}`}
                  className="mt-4 mr-6 inline-flex items-center gap-4 h-[28px] px-8 rounded-[6px] text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100"
                >
                  <FileText size={11} aria-hidden /> Decret
                </Link>
              )}
              {h.pleId && (
                <Link
                  href={`${basePath}/plens/${encodeURIComponent(h.pleId)}${h.inici != null ? `?t=${Math.floor(h.inici)}` : ""}`}
                  className="mt-4 inline-flex items-center gap-4 h-[28px] px-8 rounded-[6px] text-[11px] font-semibold text-brand bg-brand-light/70 hover:bg-brand-light"
                >
                  {h.inici != null ? (
                    <>
                      <Play size={10} className="fill-current" aria-hidden /> Evidència {tempsLlarg(h.inici)}
                    </>
                  ) : (
                    <>
                      <FileText size={11} aria-hidden /> Ple de l&apos;evidència
                    </>
                  )}
                </Link>
              )}
            </li>
          ))}
        </ol>
        {historial.length === 0 && <p className="mt-8 text-[12px] text-text-secondary">Encara no s&apos;ha verificat. Una anàlisi de seguiment de la IA o un revisor en poden actualitzar l&apos;estat.</p>}
      </section>

      {potRevisar && <CanviEstat c={c} />}
    </div>
  );
}

function GrupAutor({ c, data }: { c: Compromis; data: Date | null }) {
  const { index } = useRefs();
  const r = c.autorRegidorId ? index.regidorPerId.get(c.autorRegidorId) : undefined;
  if (!r) return <span className="text-text-tertiary">—</span>;
  return <GrupRef id={grupEnData(r, data)} />;
}

function Dada({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={etiquetaCls}>{label}</dt>
      <dd className="mt-4 text-[13px] text-text-primary">{children}</dd>
    </div>
  );
}

function CanviEstat({ c }: { c: Compromis }) {
  const { success, error: toastError } = useToast();
  const edita = useEditaCompromis();
  const [estat, setEstat] = useState<EstatCompromis>(c.estat);
  const [nota, setNota] = useState("");
  const [dataPrevista, setDataPrevista] = useState(c.dataPrevista?.slice(0, 10) ?? "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canviaEstat = estat !== c.estat;
  const canviaData = dataPrevista !== (c.dataPrevista?.slice(0, 10) ?? "");
  const potDesar = (canviaEstat && nota.trim().length >= 3) || (!canviaEstat && (canviaData || nota.trim().length >= 3));

  async function desa() {
    setErrorMsg(null);
    try {
      await edita.mutateAsync({
        id: c.id,
        ...(canviaEstat ? { estat } : {}),
        ...(nota.trim() ? { nota: nota.trim() } : {}),
        ...(canviaData ? { dataPrevista: dataPrevista || null } : {}),
      });
      setNota("");
      success(canviaEstat ? `Estat actualitzat: ${ESTAT_COMPROMIS_LABEL[estat]}` : "Compromís actualitzat");
    } catch (e) {
      const msg = e instanceof PlensApiError && e.status === 403 ? "No tens permís per actualitzar compromisos" : e instanceof Error ? e.message : "No s'ha pogut desar";
      setErrorMsg(msg);
      toastError(msg);
    }
  }

  return (
    <form
      aria-labelledby="cp-canvi-t"
      className="rounded-card border border-border bg-surface p-12 sm:p-14 space-y-12"
      onSubmit={(e) => {
        e.preventDefault();
        if (potDesar) desa();
      }}
    >
      <h3 id="cp-canvi-t" className="text-[13px] font-semibold text-text-primary">
        Actualitza el seguiment
      </h3>
      <fieldset>
        <legend className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Estat</legend>
        <div className="flex flex-wrap gap-6">
          {ESTAT_COMPROMIS.map((e) => (
            <label
              key={e}
              className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                estat === e ? `${ESTAT_COMPROMIS_CLS[e]} font-semibold` : "bg-surface border-border text-text-secondary hover:text-text-primary"
              }`}
            >
              <input type="radio" name="estat-compromis" value={e} checked={estat === e} onChange={() => setEstat(e)} className="sr-only" />
              <span className={`w-[7px] h-[7px] rounded-full ${ESTAT_COMPROMIS_DOT[e]}`} aria-hidden />
              {ESTAT_COMPROMIS_LABEL[e]}
              {estat === e && <Check size={12} aria-hidden />}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">
          Nota {canviaEstat && <span className="text-red-600" aria-hidden>*</span>}
        </span>
        <textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          rows={3}
          maxLength={2000}
          required={canviaEstat}
          placeholder={canviaEstat ? "Per què canvia l'estat? (p. ex. «Aprovat al ple de març, punt 5»)" : "Observació per a l'historial"}
          className={`${textareaCls} min-h-[80px] resize-y`}
          aria-describedby="cp-nota-hint"
        />
        <span id="cp-nota-hint" className="block mt-4 text-[11px] text-text-tertiary">
          {canviaEstat ? "Obligatòria quan canvies l'estat: queda a l'historial." : "S'afegeix a l'historial del compromís."}
        </span>
      </label>
      <label className="block max-w-[220px]">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">Data prevista</span>
        <input type="date" value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} className={controlCls} />
      </label>
      {errorMsg && (
        <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-8">
          {errorMsg}
        </p>
      )}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-8">
        {(canviaEstat || canviaData || nota) && (
          <ActionButton
            variant="ghost"
            onClick={() => {
              setEstat(c.estat);
              setNota("");
              setDataPrevista(c.dataPrevista?.slice(0, 10) ?? "");
            }}
          >
            <X size={13} aria-hidden /> Descarta
          </ActionButton>
        )}
        <ActionButton type="submit" loading={edita.isPending} disabled={!potDesar}>
          {!edita.isPending && <Check size={14} aria-hidden />} Desa
        </ActionButton>
      </div>
      <p className="text-[11px] text-text-tertiary">Darrera actualització {tempsRelatiu(c.seguiment[c.seguiment.length - 1]?.data ?? c.createdAt)}.</p>
    </form>
  );
}
