"use client";

/**
 * Pestanya «Plens»: afegir vídeos de YouTube de plens municipals (un o en
 * bloc), seguir-ne el processament (descàrrega → GPU → transcripció) i obrir
 * les transcripcions acabades.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, Ban, CheckCircle2, ChevronRight, Clock, Copy, Cpu, Gavel, Link2, ListPlus,
  Loader2, Plus, RotateCcw, Trash2, Users, X, Youtube,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";
import {
  ActionButton, EmptyState, HeroCard, IconButton, SearchInput, ToolButton, textareaCls, controlCls,
} from "@/components/municipi/tauler/ui";
import {
  PLENS_MAX_LOT,
  esEstatActiu,
  formatTemps,
  parseYoutubeUrls,
  youtubeCanonicalUrl,
  youtubeIdFromUrl,
  type PleResum,
  type PlensCrearResponse,
  type PlensLlistaResponse,
} from "@/lib/municipi-plens";
import { usePlensLlista, usePlensMutacions } from "./usePlens";
import { BarraProgres, ConfigAvis, EstatBadge, Miniatura, copiaText, estatBarCls, formatData, miniaturaUrl, tempsRelatiu } from "./ui";

type Filtre = "tots" | "curs" | "completats" | "errors";

const FILTRES: { id: Filtre; label: string; match: (p: PleResum) => boolean }[] = [
  { id: "tots", label: "Tots", match: () => true },
  { id: "curs", label: "En curs", match: (p) => esEstatActiu(p.estat) },
  { id: "completats", label: "Completats", match: (p) => p.estat === "COMPLETAT" },
  { id: "errors", label: "Errors", match: (p) => p.estat === "ERROR" || p.estat === "CANCELLAT" },
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function PlensApp() {
  const { nom, can } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const [cerca, setCerca] = useState("");
  const q = useDebounced(cerca, 300);
  const [filtre, setFiltre] = useState<Filtre>("tots");
  const [loteRecent, setLoteRecent] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = usePlensLlista(q);

  const items = useMemo(() => data?.items ?? [], [data]);
  const visibles = useMemo(() => items.filter(FILTRES.find((f) => f.id === filtre)!.match), [items, filtre]);
  const anuncis = useAnuncisEstat(items);

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        icon={<Gavel size={20} />}
        titleAs="h2"
        title="Plens municipals"
        subtitle={<>{nom} · Transcripció automàtica dels vídeos dels plens, amb identificació de qui parla</>}
        right={
          data ? (
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-[26px] font-bold text-white leading-none tabular-nums">{data.resum.total}</span>
              <span className="text-[10px] text-white/70 uppercase tracking-wider mt-4">{data.resum.total === 1 ? "Ple" : "Plens"}</span>
            </div>
          ) : null
        }
      />

      {potEditar && data && <ConfigAvis config={data.config} />}

      {potEditar && <AfegirPanel maxLot={data?.config.maxLot ?? PLENS_MAX_LOT} onCreat={(r) => r.loteId && setLoteRecent(r.loteId)} />}

      {data && <ResumProgres data={data} loteRecent={loteRecent} />}

      {/* Anuncis per a lectors de pantalla quan un ple canvia d'estat final */}
      <p className="sr-only" aria-live="polite" role="status">{anuncis}</p>

      <section aria-labelledby="plens-llista-titol" className="space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-center gap-8">
          <h3 id="plens-llista-titol" className="sr-only">Llista de plens</h3>
          <div className="flex gap-6 overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0" role="group" aria-label="Filtra per estat">
            {FILTRES.map((f) => {
              const n = items.filter(f.match).length;
              return (
                <ToolButton key={f.id} active={filtre === f.id} aria-pressed={filtre === f.id} onClick={() => setFiltre(f.id)}>
                  {f.label}
                  <span className={`tabular-nums text-[11px] ${filtre === f.id ? "text-brand/80" : "text-text-tertiary"}`}>{n}</span>
                </ToolButton>
              );
            })}
          </div>
          <SearchInput
            wrapperClassName="sm:ml-auto sm:w-[260px]"
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca per títol o canal..."
            aria-label="Cerca plens per títol o canal"
          />
        </div>

        {isLoading ? (
          <div className="space-y-10" aria-busy="true" aria-label="Carregant plens">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : isError && !data ? (
          <EmptyState
            className="border border-red-200 rounded-card bg-red-50/40"
            icon={<AlertTriangle size={20} className="text-red-500" />}
            title="No s'han pogut carregar els plens"
            text={error instanceof Error ? error.message : undefined}
            action={
              <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
                <RotateCcw size={13} /> Torna-ho a provar
              </ActionButton>
            }
          />
        ) : visibles.length > 0 ? (
          <ul className="space-y-8">
            {visibles.map((p) => (
              <PleFila key={p.id} ple={p} posicioCua={q ? null : posicioACua(items, p)} />
            ))}
          </ul>
        ) : items.length > 0 || q ? (
          <EmptyState
            compact
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<Gavel size={18} />}
            title={q ? `Cap ple coincideix amb «${q}»` : "Cap ple en aquest filtre"}
            action={
              <ActionButton variant="ghost" size="sm" onClick={() => { setCerca(""); setFiltre("tots"); }}>
                Neteja els filtres
              </ActionButton>
            }
          />
        ) : (
          <EmptyState
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<Youtube size={20} />}
            title="Encara no hi ha cap ple"
            text={
              potEditar
                ? "Enganxa a dalt l'enllaç de YouTube d'un ple (o molts alhora) i Clio en farà la transcripció amb els torns de paraula."
                : "Quan algú de l'equip afegeixi vídeos de plens, n'apareixeran aquí les transcripcions."
            }
          />
        )}
      </section>
    </div>
  );
}

/** Posició a la cua (1 = el següent a començar) dels plens PENDENT, per ordre d'arribada. */
function posicioACua(items: PleResum[], p: PleResum): number | null {
  if (p.estat !== "PENDENT") return null;
  const cua = items.filter((i) => i.estat === "PENDENT").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const idx = cua.findIndex((i) => i.id === p.id);
  return idx >= 0 ? idx + 1 : null;
}

/** Text per a aria-live quan algun ple acaba (completat o error). */
function useAnuncisEstat(items: PleResum[]): string {
  const prev = useRef<Map<string, string> | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    const ara = new Map(items.map((i) => [i.id, i.estat]));
    if (prev.current) {
      const msgs: string[] = [];
      for (const i of items) {
        const abans = prev.current.get(i.id);
        if (!abans || abans === i.estat || !esEstatActiu(abans)) continue;
        const nom = i.titol || i.youtubeId;
        if (i.estat === "COMPLETAT") msgs.push(`Transcripció completada: ${nom}.`);
        else if (i.estat === "ERROR") msgs.push(`Error en processar ${nom}.`);
      }
      if (msgs.length) setText(msgs.join(" "));
    }
    prev.current = ara;
  }, [items]);
  return text;
}

// ─── Afegir vídeos ───────────────────────────────────────────────────────────

function AfegirPanel({ maxLot, onCreat }: { maxLot: number; onCreat: (r: PlensCrearResponse) => void }) {
  const { success: toastOk, error: toastError } = useToast();
  const { crear } = usePlensMutacions();
  const [mode, setMode] = useState<"un" | "bloc">("un");
  const [un, setUn] = useState("");
  const [bloc, setBloc] = useState("");
  const [resultat, setResultat] = useState<PlensCrearResponse | null>(null);
  const [errorEnviament, setErrorEnviament] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const parsed = useMemo(() => {
    if (mode === "un") {
      const t = un.trim();
      if (!t) return { ids: [] as string[], invalids: [] as string[] };
      const id = youtubeIdFromUrl(t);
      return id ? { ids: [id], invalids: [] } : { ids: [], invalids: [t] };
    }
    return parseYoutubeUrls(bloc);
  }, [mode, un, bloc]);

  const massa = parsed.ids.length > maxLot;
  const potEnviar = parsed.ids.length > 0 && !massa && !crear.isPending;

  async function enviar() {
    if (!potEnviar) return;
    setErrorEnviament(null);
    try {
      const r = await crear.mutateAsync(parsed.ids.map(youtubeCanonicalUrl));
      setResultat(r);
      onCreat(r);
      if (r.creats.length > 0) {
        toastOk(r.creats.length === 1 ? "Ple afegit a la cua" : `${r.creats.length} plens afegits a la cua`);
        setUn("");
        setBloc("");
      } else if (r.duplicats.length > 0) {
        toastError(r.duplicats.length === 1 ? "Aquest vídeo ja s'havia afegit" : "Tots els vídeos ja s'havien afegit");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No s'han pogut afegir els vídeos";
      setErrorEnviament(msg);
      toastError(msg);
    }
  }

  function onPasteUn(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    // Si s'enganxen diversos enllaços al camp simple, passem al mode en bloc
    if (parseYoutubeUrls(text).ids.length > 1) {
      e.preventDefault();
      setMode("bloc");
      setBloc(text);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  return (
    <section aria-labelledby="plens-afegir-titol" className="bg-surface border border-border rounded-card shadow-card">
      <div className="flex flex-wrap items-center gap-10 px-16 pt-14 pb-10">
        <div className="flex items-center gap-8 min-w-0 flex-1">
          <span className="w-[28px] h-[28px] rounded-small bg-brand-light text-brand flex items-center justify-center shrink-0">
            <Plus size={15} aria-hidden />
          </span>
          <h3 id="plens-afegir-titol" className="text-[15px] font-semibold text-text-primary">Afegeix plens</h3>
        </div>
        <div className="inline-flex p-2 rounded-small bg-background border border-border" role="tablist" aria-label="Mode d'entrada">
          {([
            { id: "un", label: "Un enllaç", icon: Link2 },
            { id: "bloc", label: "En bloc", icon: ListPlus },
          ] as const).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`inline-flex items-center gap-5 h-[28px] px-10 rounded-[6px] text-[12px] font-medium transition-colors ${
                mode === m.id ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <m.icon size={13} aria-hidden />
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <form
        className="px-16 pb-16 space-y-10"
        onSubmit={(e) => {
          e.preventDefault();
          enviar();
        }}
      >
        {mode === "un" ? (
          <div className="flex flex-col sm:flex-row gap-8">
            <label className="flex-1 min-w-0">
              <span className="sr-only">Enllaç de YouTube del ple</span>
              <input
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={un}
                onChange={(e) => setUn(e.target.value)}
                onPaste={onPasteUn}
                placeholder="https://www.youtube.com/watch?v=..."
                aria-invalid={parsed.invalids.length > 0 || undefined}
                aria-describedby="plens-validacio"
                className={`${controlCls} ${parsed.invalids.length > 0 ? "border-red-300 focus:border-red-400 focus:ring-red-100" : ""}`}
              />
            </label>
            <ActionButton type="submit" disabled={!potEnviar} loading={crear.isPending} className="sm:w-auto w-full h-[38px]">
              {!crear.isPending && <Plus size={14} aria-hidden />} Transcriu
            </ActionButton>
          </div>
        ) : (
          <>
            <label className="block">
              <span className="sr-only">Enllaços de YouTube, un per línia</span>
              <textarea
                ref={textareaRef}
                rows={6}
                spellCheck={false}
                value={bloc}
                onChange={(e) => setBloc(e.target.value)}
                placeholder={"Enganxa un enllaç per línia:\nhttps://www.youtube.com/watch?v=...\nhttps://youtu.be/...\nhttps://www.youtube.com/live/..."}
                aria-invalid={massa || undefined}
                aria-describedby="plens-validacio"
                className={`${textareaCls} font-mono text-[12px] min-h-[132px] resize-y`}
              />
            </label>
          </>
        )}

        <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
          <p id="plens-validacio" className="text-[12px] tabular-nums flex flex-wrap items-center gap-x-6" aria-live="polite">
            <span className={parsed.ids.length > 0 ? "text-emerald-700 font-semibold" : "text-text-secondary"}>
              {parsed.ids.length} {parsed.ids.length === 1 ? "vàlid" : "vàlids"}
            </span>
            <span className="text-text-tertiary" aria-hidden>·</span>
            <span className={parsed.invalids.length > 0 ? "text-red-600 font-semibold" : "text-text-secondary"}>
              {parsed.invalids.length} {parsed.invalids.length === 1 ? "invàlid" : "invàlids"}
            </span>
            <span className="text-text-tertiary" aria-hidden>·</span>
            <span className={massa ? "text-red-600 font-semibold" : "text-text-tertiary"}>màx {maxLot}</span>
          </p>
          {mode === "bloc" && (
            <ActionButton type="submit" disabled={!potEnviar} loading={crear.isPending} className="ml-auto w-full sm:w-auto">
              {!crear.isPending && <Plus size={14} aria-hidden />}
              {parsed.ids.length > 1 ? `Transcriu ${parsed.ids.length} vídeos` : "Transcriu"}
            </ActionButton>
          )}
        </div>

        {massa && (
          <p className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-6">
            Pots enviar com a màxim {maxLot} vídeos alhora. Treu-ne {parsed.ids.length - maxLot} o envia&apos;ls en diversos lots.
          </p>
        )}
        {mode === "bloc" && parsed.invalids.length > 0 && (
          <p className="text-[12px] text-red-700 leading-relaxed">
            <span className="font-semibold">No són enllaços de YouTube:</span>{" "}
            <span className="font-mono text-[11px] break-all">{parsed.invalids.slice(0, 5).join(" · ")}</span>
            {parsed.invalids.length > 5 && ` i ${parsed.invalids.length - 5} més`}. Es descartaran.
          </p>
        )}

        {parsed.ids.length > 0 && <PrevisualitzacioChips ids={parsed.ids} max={maxLot} />}

        {errorEnviament && (
          <p role="alert" className="flex items-start gap-6 text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-8">
            <AlertTriangle size={13} className="mt-[1px] shrink-0" aria-hidden /> {errorEnviament}
          </p>
        )}
        {resultat && <ResultatEnviament r={resultat} onClose={() => setResultat(null)} />}
      </form>
    </section>
  );
}

function PrevisualitzacioChips({ ids, max }: { ids: string[]; max: number }) {
  const MOSTRA = 12;
  const [totes, setTotes] = useState(false);
  const llista = totes ? ids : ids.slice(0, MOSTRA);
  return (
    <div>
      <ul className="flex flex-wrap gap-6" aria-label="Vídeos detectats">
        {llista.map((id, i) => (
          <li
            key={id}
            className={`flex items-center gap-6 pl-2 pr-8 py-2 rounded-small border text-[11px] font-mono ${
              i >= max ? "border-red-200 bg-red-50 text-red-700 opacity-70" : "border-border bg-background text-text-secondary"
            }`}
            title={i >= max ? "Supera el màxim per lot" : youtubeCanonicalUrl(id)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={miniaturaUrl(id)} alt="" loading="lazy" className="w-[48px] h-[27px] rounded-[4px] object-cover bg-slate-200" />
            {id}
          </li>
        ))}
        {!totes && ids.length > MOSTRA && (
          <li>
            <button
              type="button"
              onClick={() => setTotes(true)}
              className="h-full min-h-[32px] px-10 rounded-small border border-dashed border-border text-[11px] font-medium text-text-secondary hover:text-text-primary hover:border-slate-300"
            >
              +{ids.length - MOSTRA} més
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function ResultatEnviament({ r, onClose }: { r: PlensCrearResponse; onClose: () => void }) {
  const { success: toastOk } = useToast();
  return (
    <div role="status" className="relative rounded-small border border-border bg-background px-12 py-10 pr-40 text-[12px] space-y-4">
      <IconButton label="Amaga el resultat" onClick={onClose} size={28} className="absolute top-4 right-4">
        <X size={14} />
      </IconButton>
      {r.creats.length > 0 && (
        <p className="flex items-center gap-6 text-emerald-700 font-semibold">
          <CheckCircle2 size={13} aria-hidden />
          {r.creats.length === 1 ? "1 vídeo afegit a la cua" : `${r.creats.length} vídeos afegits a la cua`}
        </p>
      )}
      {r.duplicats.length > 0 && (
        <div className="text-amber-800">
          <p className="flex items-center gap-6 font-semibold">
            <Copy size={13} aria-hidden />
            {r.duplicats.length === 1 ? "1 ja existia i no es tornarà a processar" : `${r.duplicats.length} ja existien i no es tornaran a processar`}
          </p>
          <p className="font-mono text-[11px] mt-2 break-all text-amber-900/80">{r.duplicats.slice(0, 6).join(" · ")}{r.duplicats.length > 6 && " …"}</p>
        </div>
      )}
      {r.invalids.length > 0 && (
        <div className="text-red-700">
          <p className="flex items-center gap-6 font-semibold">
            <AlertTriangle size={13} aria-hidden />
            {r.invalids.length === 1 ? "1 enllaç no vàlid descartat" : `${r.invalids.length} enllaços no vàlids descartats`}
          </p>
          <p className="font-mono text-[11px] mt-2 break-all text-red-800/80">{r.invalids.slice(0, 6).join(" · ")}{r.invalids.length > 6 && " …"}</p>
          <button
            type="button"
            className="mt-4 text-[11px] font-medium underline underline-offset-2 hover:text-red-900"
            onClick={async () => { if (await copiaText(r.invalids.join("\n"))) toastOk("Enllaços copiats"); }}
          >
            Copia&apos;ls per revisar-los
          </button>
        </div>
      )}
      {r.creats.length === 0 && r.duplicats.length === 0 && r.invalids.length === 0 && (
        <p className="text-text-secondary">No s&apos;ha afegit cap vídeo.</p>
      )}
    </div>
  );
}

// ─── Resum agregat ───────────────────────────────────────────────────────────

function ResumProgres({ data, loteRecent }: { data: PlensLlistaResponse; loteRecent: string | null }) {
  const { resum, config, items } = data;

  // Lot de referència: el que s'acaba d'enviar o, si no, el lot més recent amb feines en curs
  const lot = useMemo(() => {
    const ambActius = items.filter((i) => esEstatActiu(i.estat) && i.loteId);
    const recent = ambActius.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.loteId ?? null;
    const id = loteRecent && items.some((i) => i.loteId === loteRecent && esEstatActiu(i.estat)) ? loteRecent : recent;
    return id ? items.filter((i) => i.loteId === id) : [];
  }, [items, loteRecent]);

  const conjunt = lot.length > 1 ? lot : items.filter((i) => esEstatActiu(i.estat));
  const acabats = conjunt.filter((i) => !esEstatActiu(i.estat)).length;
  const pct = conjunt.length ? conjunt.reduce((s, i) => s + (esEstatActiu(i.estat) ? i.progres : 100), 0) / conjunt.length : 0;

  const comptadors = [
    { label: "A la cua", n: resum.enCua, icon: Clock, cls: "text-amber-700", dot: "bg-amber-400" },
    { label: "Processant", n: resum.processant, icon: Cpu, cls: "text-indigo-700", dot: "bg-indigo-500" },
    { label: "Completats", n: resum.completats, icon: CheckCircle2, cls: "text-emerald-700", dot: "bg-emerald-500" },
    { label: "Errors", n: resum.errors, icon: AlertTriangle, cls: "text-red-700", dot: "bg-red-500" },
  ];

  if (resum.total === 0) return null;

  if (resum.actius === 0) {
    return (
      <div className="flex flex-wrap items-center gap-x-16 gap-y-6 px-4 text-[12px] text-text-secondary">
        {comptadors.filter((c) => c.n > 0 || c.label === "Completats").map((c) => (
          <span key={c.label} className="inline-flex items-center gap-6">
            <span className={`w-[7px] h-[7px] rounded-full ${c.dot}`} aria-hidden />
            <span className="tabular-nums font-semibold text-text-primary">{c.n}</span> {c.label.toLowerCase()}
          </span>
        ))}
      </div>
    );
  }

  return (
    <section aria-labelledby="plens-progres-titol" className="bg-surface border border-border rounded-card shadow-card p-16 space-y-12">
      <div className="flex flex-wrap items-baseline gap-x-10 gap-y-4">
        <h3 id="plens-progres-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex items-center gap-6">
          <Loader2 size={12} className="animate-spin motion-reduce:animate-none text-indigo-500" aria-hidden />
          {lot.length > 1 ? "Lot en curs" : "Processament en curs"}
        </h3>
        <span className="text-[12px] text-text-tertiary">
          Processant {config.concurrencia} alhora · la resta espera torn
        </span>
        <span className="ml-auto text-[13px] font-semibold text-text-primary tabular-nums">
          {acabats} de {conjunt.length} {conjunt.length === 1 ? "acabat" : "acabats"} · {Math.round(pct)}%
        </span>
      </div>
      <BarraProgres value={pct} label="Progrés global dels plens en curs" barCls="bg-indigo-500" height={8} />
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-8">
        {comptadors.map((c) => (
          <div key={c.label} className="rounded-small bg-background border border-border px-10 py-8">
            <dt className={`flex items-center gap-5 text-[11px] font-medium ${c.cls}`}>
              <c.icon size={12} aria-hidden /> {c.label}
            </dt>
            <dd className="text-[18px] font-bold text-text-primary tabular-nums leading-tight mt-2">{c.n}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ─── Fila d'un ple ───────────────────────────────────────────────────────────

function PleFila({ ple, posicioCua }: { ple: PleResum; posicioCua: number | null }) {
  const { basePath, can } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const { accio, eliminar } = usePlensMutacions();
  const potEditar = can("plens", "EDIT");
  const potEliminar = can("plens.eliminar", "EDIT");
  const actiu = esEstatActiu(ple.estat);
  const titol = ple.titol || `Vídeo ${ple.youtubeId}`;
  const href = `${basePath}/plens/${ple.id}`;
  const [ocupat, setOcupat] = useState<null | "reintentar" | "cancellar" | "eliminar">(null);

  async function fes(tipus: "reintentar" | "cancellar") {
    if (tipus === "cancellar" && !window.confirm(`Cancel·lar el processament de «${titol}»?`)) return;
    setOcupat(tipus);
    try {
      await accio.mutateAsync({ id: ple.id, accio: tipus });
      toastOk(tipus === "reintentar" ? "Tornat a posar a la cua" : "Processament cancel·lat");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut completar l'acció");
    } finally {
      setOcupat(null);
    }
  }

  async function esborra() {
    if (!window.confirm(`Eliminar «${titol}» i la seva transcripció? No es pot desfer.`)) return;
    setOcupat("eliminar");
    try {
      await eliminar.mutateAsync(ple.id);
      toastOk("Ple eliminat");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut eliminar");
      setOcupat(null);
    }
  }

  const meta = [
    ple.canal,
    ple.duradaSegons ? formatTemps(ple.duradaSegons) : null,
    formatData(ple.dataPle) || formatData(ple.createdAt),
  ].filter(Boolean) as string[];

  return (
    <li
      className={`group relative flex gap-12 p-12 sm:p-14 rounded-card border bg-surface shadow-card transition-all ${
        ple.estat === "ERROR" ? "border-red-200" : "border-border hover:border-slate-300 hover:shadow-card-hover"
      } ${ocupat === "eliminar" ? "opacity-50" : ""}`}
    >
      <Link href={href} tabIndex={-1} aria-hidden className="shrink-0 w-[104px] sm:w-[144px] self-start">
        <Miniatura youtubeId={ple.youtubeId} src={ple.miniatura} className="rounded-small">
          {ple.duradaSegons ? (
            <span className="absolute bottom-4 right-4 px-4 py-[1px] rounded-[4px] bg-slate-900/80 text-white text-[10px] font-semibold tabular-nums">
              {formatTemps(ple.duradaSegons)}
            </span>
          ) : null}
          {actiu && <span className="absolute inset-0 bg-slate-900/25" />}
        </Miniatura>
      </Link>

      <div className="flex-1 min-w-0 flex flex-col gap-6">
        <div className="flex items-start gap-8">
          <div className="flex-1 min-w-0">
            <Link
              href={href}
              className="block text-[14px] font-semibold leading-snug text-text-primary hover:text-brand line-clamp-2 rounded-[4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand/40"
            >
              {titol}
            </Link>
            {meta.length > 0 && <p className="text-[12px] text-text-secondary mt-2 truncate">{meta.join(" · ")}</p>}
          </div>
          <EstatBadge estat={ple.estat} className="hidden sm:inline-flex shrink-0" />
        </div>

        <EstatBadge estat={ple.estat} className="sm:hidden self-start" />

        {actiu && (
          <div className="space-y-4">
            <div className="flex items-center gap-8 text-[12px]">
              <span className="flex-1 min-w-0 truncate text-text-secondary">
                {ple.fase || (ple.estat === "PENDENT" ? "Esperant torn" : "Processant...")}
                {ple.estat === "PENDENT" && posicioCua ? ` · posició ${posicioCua}` : ""}
                {ple.iniciatAt && ple.estat !== "PENDENT" ? <span className="text-text-tertiary"> · iniciat {tempsRelatiu(ple.iniciatAt)}</span> : null}
              </span>
              {ple.estat !== "PENDENT" && <span className="tabular-nums font-semibold text-text-primary">{Math.round(ple.progres)}%</span>}
            </div>
            <BarraProgres
              value={ple.progres}
              label={`Progrés de ${titol}`}
              barCls={estatBarCls(ple.estat)}
              indeterminate={ple.estat === "PENDENT"}
            />
          </div>
        )}

        {ple.estat === "COMPLETAT" && (
          <p className="flex flex-wrap items-center gap-x-10 gap-y-2 text-[12px] text-text-secondary">
            {ple.numParlants != null && (
              <span className="inline-flex items-center gap-4"><Users size={12} className="text-text-tertiary" aria-hidden />{ple.numParlants} {ple.numParlants === 1 ? "parlant" : "parlants"}</span>
            )}
            {ple.numSegments != null && <span className="tabular-nums">{ple.numSegments} fragments</span>}
            {ple.completatAt && <span className="text-text-tertiary">Transcrit {tempsRelatiu(ple.completatAt)}</span>}
          </p>
        )}

        {ple.estat === "ERROR" && ple.error && (
          <p className="text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-small px-8 py-5 leading-relaxed line-clamp-3">
            {ple.error}
          </p>
        )}
        {ple.estat === "CANCELLAT" && <p className="text-[12px] text-text-tertiary">El processament es va cancel·lar.</p>}

        <div className="flex flex-wrap items-center gap-6 mt-auto pt-2">
          {ple.estat === "COMPLETAT" && (
            <Link
              href={href}
              className="inline-flex items-center gap-4 h-[30px] px-10 rounded-small text-[12px] font-semibold bg-brand-light text-brand hover:bg-brand hover:text-white transition-colors"
            >
              Obre la transcripció <ChevronRight size={13} aria-hidden />
            </Link>
          )}
          {potEditar && (ple.estat === "ERROR" || ple.estat === "CANCELLAT") && (
            <ActionButton size="sm" variant="secondary" onClick={() => fes("reintentar")} loading={ocupat === "reintentar"} disabled={!!ocupat}>
              {ocupat !== "reintentar" && <RotateCcw size={12} aria-hidden />} Torna-ho a provar
            </ActionButton>
          )}
          {potEditar && actiu && (
            <ActionButton size="sm" variant="ghost" onClick={() => fes("cancellar")} loading={ocupat === "cancellar"} disabled={!!ocupat}>
              {ocupat !== "cancellar" && <Ban size={12} aria-hidden />} Cancel·la
            </ActionButton>
          )}
          <a
            href={ple.youtubeUrl || youtubeCanonicalUrl(ple.youtubeId)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-4 h-[30px] px-8 rounded-small text-[12px] text-text-tertiary hover:text-text-primary hover:bg-background"
          >
            <Youtube size={13} aria-hidden /> <span className="hidden sm:inline">YouTube</span><span className="sr-only sm:hidden">Obre a YouTube</span>
          </a>
          {potEliminar && (
            <IconButton label={`Elimina «${titol}»`} tone="danger" onClick={esborra} disabled={!!ocupat} className="ml-auto" size={32}>
              {ocupat === "eliminar" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </IconButton>
          )}
        </div>
      </div>
    </li>
  );
}
