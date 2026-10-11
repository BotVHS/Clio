"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Megaphone, Mic, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import type { ClipResum } from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, SearchInput, ToolButton } from "@/components/municipi/tauler/ui";
import { formatDataPle } from "@/components/municipi/plens/ui";
import { useToast } from "@/components/ui/Toast";
import { useAltaveuMutacions, useClips } from "./useAltaveu";
import { estatClip, titolClip, type EstatClip } from "./estats";
import { ClipFila } from "./ClipFila";

type FiltreEstat = "tots" | "editar" | "curs" | "exportats" | "error";

const FILTRES: Array<{ id: FiltreEstat; label: string }> = [
  { id: "tots", label: "Tots" },
  { id: "editar", label: "Per editar" },
  { id: "curs", label: "En curs" },
  { id: "exportats", label: "Exportats" },
  { id: "error", label: "Error" },
];

const selectCls =
  "h-[32px] max-w-full rounded-small border border-border bg-surface px-8 text-[12px] font-medium text-text-primary hover:border-slate-300 focus:outline-none focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15";

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

/** Cua de clips d'Altaveu (docs/altaveu/disseny.md §4). */
export function AltaveuCua() {
  const { can } = useMunicipi();
  const potEditar = can("altaveu", "EDIT");
  const [q, setQ] = useState("");
  const qDeb = useDebounced(q.trim(), 300);
  const [nomesMeus, setNomesMeus] = useState(false);
  const [filtre, setFiltre] = useState<FiltreEstat>("tots");
  const [pleId, setPleId] = useState("");
  const [regidorId, setRegidorId] = useState("");
  const [filtresObert, setFiltresObert] = useState(false);
  const { data, isLoading, isError, refetch, isFetching } = useClips({ q: qDeb || undefined, autor: nomesMeus ? "me" : undefined });
  const { accio } = useAltaveuMutacions();
  const { success: toastOk, error: toastError } = useToast();

  const clips = useMemo(() => data?.clips ?? [], [data]);
  const amb = useMemo(() => clips.map((c) => ({ c, e: estatClip(c) })), [clips]);

  // Opcions dels filtres a partir dels clips carregats
  const plens = useMemo(() => {
    const m = new Map<string, ClipResum["ple"]>();
    for (const c of clips) m.set(c.ple.id, c.ple);
    return Array.from(m.values()).sort((a, b) => (b.dataPle ?? "").localeCompare(a.dataPle ?? ""));
  }, [clips]);
  const regidors = useMemo(() => {
    const m = new Map<string, NonNullable<ClipResum["regidor"]>>();
    for (const c of clips) if (c.regidor) m.set(c.regidor.id, c.regidor);
    return Array.from(m.values()).sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
  }, [clips]);

  const compte = useMemo(() => {
    const r: Record<FiltreEstat, number> = { tots: amb.length, editar: 0, curs: 0, exportats: 0, error: 0 };
    for (const { e } of amb) {
      if (e.meta.grup === "editar") r.editar++;
      if (e.meta.grup === "curs") r.curs++;
      if (e.meta.grup === "exportats") r.exportats++;
      if (e.meta.grup === "error") r.error++;
    }
    return r;
  }, [amb]);

  const visibles = useMemo(() => {
    const f = amb.filter(({ c, e }) => {
      if (filtre !== "tots" && e.meta.grup !== filtre) return false;
      if (pleId && c.ple.id !== pleId) return false;
      if (regidorId && c.regidor?.id !== regidorId) return false;
      return true;
    });
    // En curs primer (per posició a la cua), després «per editar», després la resta per data
    const ordre = (e: EstatClip) => (e.actiu ? 0 : e.estat === "LLEST" ? 1 : e.meta.grup === "error" ? 2 : 3);
    return f.sort((a, b) => {
      const d = ordre(a.e) - ordre(b.e);
      if (d) return d;
      if (a.e.actiu && b.e.actiu) return (a.c.posicioCua ?? 0) - (b.c.posicioCua ?? 0);
      return b.c.updatedAt.localeCompare(a.c.updatedAt);
    });
  }, [amb, filtre, pleId, regidorId]);

  // Anuncis de canvis d'estat (regió viva oculta)
  const anteriors = useRef<Map<string, string>>(new Map());
  const [anunci, setAnunci] = useState("");
  useEffect(() => {
    const msgs: string[] = [];
    for (const { c, e } of amb) {
      const prev = anteriors.current.get(c.id);
      if (prev && prev !== e.estat) {
        if (e.estat === "EXPORTAT") msgs.push(`Clip exportat: ${titolClip(c)}`);
        else if (e.estat === "LLEST") msgs.push(`Clip llest per editar: ${titolClip(c)}`);
        else if (e.estat === "ERROR" || e.estat === "ERROR_EXPORT") msgs.push(`Ha fallat el clip ${titolClip(c)}`);
      }
      anteriors.current.set(c.id, e.estat);
    }
    if (msgs.length) setAnunci(msgs.join(". "));
  }, [amb]);

  const ambError = amb.filter(({ e }) => e.estat === "ERROR");
  async function reintentaTots() {
    try {
      await Promise.all(ambError.map(({ c }) => accio.mutateAsync({ id: c.id, accio: "reintentar" })));
      toastOk(`Tornem a provar ${ambError.length} ${ambError.length === 1 ? "clip" : "clips"}`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'han pogut reintentar");
    }
  }

  const filtresActius = (pleId ? 1 : 0) + (regidorId ? 1 : 0) + (nomesMeus ? 1 : 0);
  const netejaFiltres = () => {
    setFiltre("tots");
    setPleId("");
    setRegidorId("");
    setNomesMeus(false);
    setQ("");
  };
  const nomPle = (p: ClipResum["ple"]) => p.titol || (p.dataPle ? `Ple de ${formatDataPle(p.dataPle, { month: "long", year: "numeric" })}` : "Ple");

  const selectors = (
    <>
      <select aria-label="Filtra per ple" value={pleId} onChange={(ev) => setPleId(ev.target.value)} className={`${selectCls} sm:max-w-[220px]`}>
        <option value="">Tots els plens</option>
        {plens.map((p) => (
          <option key={p.id} value={p.id}>
            {nomPle(p)}
          </option>
        ))}
      </select>
      <select aria-label="Filtra per regidor" value={regidorId} onChange={(ev) => setRegidorId(ev.target.value)} className={`${selectCls} sm:max-w-[200px]`}>
        <option value="">Tots els regidors</option>
        {regidors.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nom}
            {r.grup ? ` · ${r.grup.sigles || r.grup.nom}` : ""}
          </option>
        ))}
      </select>
      <ToolButton active={nomesMeus} aria-pressed={nomesMeus} onClick={() => setNomesMeus((v) => !v)}>
        Només els meus
      </ToolButton>
    </>
  );

  return (
    <div className="max-w-[1100px] space-y-12">
      <p className="sr-only" aria-live="polite">
        {anunci}
      </p>

      {!isLoading && !isError && <ResumCua amb={amb} onCurs={() => setFiltre("curs")} />}

      {(clips.length > 0 || qDeb || filtresActius > 0) && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center gap-8">
            <SearchInput
              wrapperClassName="flex-1 min-w-[180px] sm:max-w-[280px]"
              placeholder="Cerca per text o regidor…"
              aria-label="Cerca clips"
              value={q}
              onChange={(ev) => setQ(ev.target.value)}
            />
            <div className="hidden sm:flex flex-wrap items-center gap-8">{selectors}</div>
            <ToolButton className="sm:hidden" active={filtresActius > 0} aria-expanded={filtresObert} onClick={() => setFiltresObert((v) => !v)}>
              <SlidersHorizontal size={13} aria-hidden /> Filtres{filtresActius ? ` (${filtresActius})` : ""}
            </ToolButton>
          </div>
          {filtresObert && <div className="sm:hidden flex flex-col gap-8 p-10 rounded-card border border-border bg-surface">{selectors}</div>}
          <div role="radiogroup" aria-label="Filtra per estat" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
            <div className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
              {FILTRES.filter((f) => f.id !== "error" || compte.error > 0).map((f) => {
                const on = filtre === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setFiltre(f.id)}
                    className={`inline-flex items-center gap-6 h-[30px] px-10 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
                    }`}
                  >
                    {f.label}
                    <span className={`tabular-nums text-[11px] ${f.id === "error" ? "text-red-700" : "text-text-tertiary"}`}>{compte[f.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {(filtresActius > 0 || filtre !== "tots") && (
            <p className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
              Només:
              {filtre !== "tots" && <Xip onClear={() => setFiltre("tots")}>{FILTRES.find((f) => f.id === filtre)?.label}</Xip>}
              {pleId && <Xip onClear={() => setPleId("")}>{nomPle(plens.find((p) => p.id === pleId) ?? { id: "", titol: "Ple", dataPle: null, youtubeId: "" })}</Xip>}
              {regidorId && <Xip onClear={() => setRegidorId("")}>{regidors.find((r) => r.id === regidorId)?.nom ?? "Regidor"}</Xip>}
              {nomesMeus && <Xip onClear={() => setNomesMeus(false)}>Els meus</Xip>}
              <button type="button" onClick={netejaFiltres} className="font-semibold text-brand hover:underline">
                Treu els filtres
              </button>
            </p>
          )}
        </div>
      )}

      {ambError.length > 1 && potEditar && (
        <p className="flex flex-wrap items-center gap-8 bg-amber-50 border border-amber-200 text-amber-800 text-[12px] rounded-card px-12 py-8">
          <AlertTriangle size={13} aria-hidden />
          {ambError.length} clips han fallat.
          <button type="button" onClick={reintentaTots} className="font-semibold underline underline-offset-2">
            Torna&apos;ls a provar tots
          </button>
        </p>
      )}

      {isLoading ? (
        <ul className="space-y-10" aria-busy="true" aria-label="Carregant la cua">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex gap-12 p-12 rounded-card border border-border bg-surface">
              <div className="w-[96px] sm:w-[144px] aspect-video rounded-small bg-slate-200 animate-pulse motion-reduce:animate-none" />
              <div className="flex-1 space-y-8 py-2">
                <div className="h-[14px] w-2/3 rounded-small bg-slate-200 animate-pulse motion-reduce:animate-none" />
                <div className="h-[12px] w-1/2 rounded-small bg-slate-200 animate-pulse motion-reduce:animate-none" />
                <div className="h-[20px] w-[120px] rounded-pill bg-slate-200 animate-pulse motion-reduce:animate-none" />
              </div>
            </li>
          ))}
        </ul>
      ) : isError ? (
        <div className="flex flex-wrap items-center gap-10 rounded-card border border-red-200 bg-red-50 px-16 py-14 text-[13px] text-red-800" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span className="flex-1 min-w-[180px]">No s&apos;ha pogut carregar la cua.</span>
          <ActionButton variant="secondary" size="sm" loading={isFetching} onClick={() => refetch()}>
            <RotateCcw size={12} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      ) : clips.length === 0 && !qDeb && filtresActius === 0 ? (
        <CuaBuida />
      ) : visibles.length === 0 ? (
        <div className="rounded-card border border-border bg-surface">
          <EmptyState
            compact
            title="Cap clip amb aquests filtres"
            action={
              <button type="button" onClick={netejaFiltres} className="h-[32px] px-12 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light">
                Treu els filtres
              </button>
            }
          />
        </div>
      ) : (
        <ul className="space-y-10">
          {visibles.map(({ c }) => (
            <ClipFila key={c.id} clip={c} potEditar={potEditar} />
          ))}
        </ul>
      )}
      {data?.seguent && <p className="text-[12px] text-text-tertiary text-center">Es mostren els clips més recents. Fes servir la cerca o els filtres per trobar-ne d&apos;anteriors.</p>}
    </div>
  );
}

function Xip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-4 h-[24px] pl-8 pr-2 rounded-pill border border-brand/20 bg-brand-light text-brand text-[11px] font-semibold">
      {children}
      <button type="button" onClick={onClear} aria-label="Treu el filtre" className="w-[20px] h-[20px] inline-flex items-center justify-center rounded-full hover:bg-white/70">
        <X size={11} aria-hidden />
      </button>
    </span>
  );
}

/** Resum agregat (barra segmentada per estat). Només amb feina en curs o ≥ 4 clips. */
function ResumCua({ amb, onCurs }: { amb: Array<{ c: ClipResum; e: EstatClip }>; onCurs: () => void }) {
  const total = amb.length;
  const enCurs = amb.filter(({ e }) => e.actiu).length;
  if (!total || (enCurs === 0 && total < 4)) return null;
  const grups = [
    { id: "exportats", label: "Exportats", cls: "bg-emerald-500", n: amb.filter(({ e }) => e.estat === "EXPORTAT").length },
    { id: "render", label: "Renderitzant", cls: "bg-indigo-500", n: amb.filter(({ e }) => e.estat === "RENDERITZANT").length },
    { id: "prep", label: "Preparant", cls: "bg-sky-500", n: amb.filter(({ e }) => ["DESCARREGANT", "PREPARANT", "AMPLIANT"].includes(e.estat)).length },
    { id: "cua", label: "A la cua", cls: "bg-slate-400", n: amb.filter(({ e }) => e.estat === "PENDENT").length },
    { id: "llest", label: "Per editar", cls: "bg-brand", n: amb.filter(({ e }) => e.estat === "LLEST").length },
    { id: "error", label: "Error", cls: "bg-red-500", n: amb.filter(({ e }) => e.meta.grup === "error").length },
  ].filter((g) => g.n > 0);
  const fets = amb.filter(({ e }) => !e.actiu && e.meta.grup !== "error").length;
  const pct = Math.round((amb.reduce((s, { e }) => s + (e.actiu ? e.progres : e.meta.grup === "error" ? 0 : 100), 0) / (total * 100)) * 100);
  return (
    <section aria-label="Resum de la cua" className="rounded-card border border-border bg-surface shadow-card px-14 py-12 space-y-8">
      <button type="button" onClick={onCurs} className="w-full text-left flex flex-wrap items-baseline gap-x-10 gap-y-2 rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
        <span className="text-[20px] font-bold tabular-nums text-text-primary">{pct}%</span>
        <span className="text-[12px] text-text-secondary">
          {fets} de {total} clips llestos{enCurs ? ` · ${enCurs} en curs` : ""}
        </span>
      </button>
      <div
        className="flex h-[8px] w-full rounded-full overflow-hidden bg-slate-200/80"
        role="progressbar"
        aria-label="Progrés de la cua d'Altaveu"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct}%, ${fets} de ${total} clips llestos`}
      >
        {grups.map((g) => (
          <span key={g.id} className={`${g.cls} h-full transition-all duration-500 motion-reduce:transition-none ${g.id === "render" || g.id === "prep" ? "animate-pulse motion-reduce:animate-none" : ""}`} style={{ width: `${(g.n / total) * 100}%` }} />
        ))}
      </div>
      <ul className="hidden sm:flex flex-wrap gap-x-14 gap-y-4 text-[11px] text-text-secondary">
        {grups.map((g) => (
          <li key={g.id} className="inline-flex items-center gap-5">
            <span className={`w-[8px] h-[8px] rounded-[2px] ${g.cls}`} aria-hidden />
            {g.label} <span className="tabular-nums font-semibold text-text-primary">{g.n}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CuaBuida() {
  const { basePath, can } = useMunicipi();
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<Megaphone size={20} aria-hidden />}
        title="Encara no hi ha cap clip"
        text={
          <>
            Obre un ple, fes <strong className="font-semibold text-text-primary">clic dret</strong> (o <strong className="font-semibold text-text-primary">mantén premuda</strong>) una intervenció de la
            transcripció i tria «Genera clip per a xarxes». També pots fer servir el botó «···» de la intervenció.
          </>
        }
        action={
          can("plens") ? (
            <Link
              href={`${basePath}/plens/llista`}
              className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover transition-colors"
            >
              <Mic size={14} aria-hidden /> Ves als plens
            </Link>
          ) : undefined
        }
      />
      <ol className="grid sm:grid-cols-3 gap-8 px-16 pb-16 text-[12px] text-text-secondary">
        {[
          { n: 1, t: "Obre un ple transcrit i busca la intervenció." },
          { n: 2, t: "Clic dret o mantén premut: «Genera clip per a xarxes»." },
          { n: 3, t: "Ajusta el tall, el format i els subtítols, i exporta." },
        ].map((p) => (
          <li key={p.n} className="flex items-start gap-8 rounded-small bg-background border border-border px-10 py-8">
            <span className="w-[20px] h-[20px] rounded-full bg-brand-light text-brand text-[11px] font-bold flex items-center justify-center shrink-0">{p.n}</span>
            <span className="leading-relaxed">{p.t}</span>
          </li>
        ))}
      </ol>
      <p className="sr-only">
        <MousePointerClick aria-hidden />
      </p>
    </div>
  );
}
