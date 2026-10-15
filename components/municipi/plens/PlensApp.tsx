"use client";

/**
 * Pestanya «Plens»: afegir vídeos de plens municipals — de YouTube o enllaços
 * directes a un fitxer de vídeo (mp4, webm, HLS...) — (un o en
 * bloc), seguir-ne el processament (descàrrega → GPU → transcripció) i obrir
 * les transcripcions acabades.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, Ban, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, Copy, Cpu, Gavel, Info, Link2,
  HardDrive, ListOrdered, ListPlus, Loader2, Plus, RotateCcw, ScrollText, Trash2, Users, Video, X, Youtube,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";
import {
  ActionButton, EmptyState, Field, HeroCard, IconButton, Popover, SearchInput, ToolButton, textareaCls, controlCls,
} from "@/components/municipi/tauler/ui";
import {
  PLENS_MAX_LOT,
  clauPeriode,
  esEstatActiu,
  formatPeriode,
  formatTemps,
  periodeDiferentDeData,
  periodeEfectiu,
  enllacVideoPle,
  esPleYoutube,
  nomOrigenVideo,
  parseVideosPle,
  videoPleDeUrl,
  type Periode,
  type VideoPleUrl,
  type PleResum,
  type PlensCrearResponse,
  type PlensLlistaResponse,
} from "@/lib/municipi-plens";
import { usePlensLlista, usePlensMutacions, type PleMetadadesInput } from "./usePlens";
import {
  BarraProgres, ConfigAvis, EstatBadge, Miniatura, SelectorPeriode, copiaText, dataInput, estatBarCls, formatData,
  formatDataPle, mateixPeriode, miniaturaUrl, periodeDeData, tempsRelatiu, titolPeriode,
} from "./ui";

type Filtre = "tots" | "curs" | "completats" | "errors";

const FILTRES: { id: Filtre; label: string; match: (p: PleResum) => boolean }[] = [
  { id: "tots", label: "Tots", match: () => true },
  { id: "curs", label: "En curs", match: (p) => esEstatActiu(p.estat) },
  { id: "completats", label: "Completats", match: (p) => p.estat === "COMPLETAT" },
  { id: "errors", label: "Errors", match: (p) => p.estat === "ERROR" || p.estat === "CANCELLAT" },
];

type FiltreAny = number | "sense" | null;

/** Clau ordenable d'un ple: període (desc), data de celebració i alta. */
function ordenaPlens(a: PleResum, b: PleResum): number {
  const pa = periodeEfectiu(a);
  const pb = periodeEfectiu(b);
  if (!pa !== !pb) return pa ? 1 : -1; // els que no tenen data, primer (cal datar-los)
  if (pa && pb) {
    const c = clauPeriode(pb).localeCompare(clauPeriode(pa));
    if (c) return c;
  }
  return (b.dataPle ?? "").localeCompare(a.dataPle ?? "") || b.createdAt.localeCompare(a.createdAt);
}

interface GrupAny {
  key: string;
  any: number | null;
  plens: PleResum[];
}

function agrupaPerAny(items: PleResum[]): GrupAny[] {
  const out: GrupAny[] = [];
  for (const p of [...items].sort(ordenaPlens)) {
    const any = periodeEfectiu(p)?.any ?? null;
    const last = out[out.length - 1];
    if (last && last.any === any) last.plens.push(p);
    else out.push({ key: String(any ?? "sense"), any, plens: [p] });
  }
  return out;
}

function coincideixAny(p: PleResum, f: FiltreAny): boolean {
  if (f === null) return true;
  const per = periodeEfectiu(p);
  return f === "sense" ? !per : per?.any === f;
}

/** Treu línies buides i espais sobrers de l'ordre del dia (un punt per línia). */
function netejaOrdreDia(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

function nPuntsOrdre(text: string | null | undefined): number {
  return text ? netejaOrdreDia(text).split("\n").filter(Boolean).length : 0;
}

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
  const [filtreAny, setFiltreAny] = useState<FiltreAny>(null);
  const [loteRecent, setLoteRecent] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = usePlensLlista(q);

  const items = useMemo(() => data?.items ?? [], [data]);
  const matchEstat = FILTRES.find((f) => f.id === filtre)!.match;
  const delAny = useMemo(() => items.filter((p) => coincideixAny(p, filtreAny)), [items, filtreAny]);
  const visibles = useMemo(() => delAny.filter(matchEstat), [delAny, matchEstat]);
  const grups = useMemo(() => agrupaPerAny(visibles), [visibles]);
  const anuncis = useAnuncisEstat(items);

  // Anys disponibles (dels períodes), amb recompte segons el filtre d'estat
  const anys = useMemo(() => {
    const m = new Map<number | "sense", number>();
    for (const p of items) {
      if (!matchEstat(p)) continue;
      const k = periodeEfectiu(p)?.any ?? "sense";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    // També l'any triat encara que ara no tingui resultats (perquè es pugui desmarcar)
    if (filtreAny !== null && !m.has(filtreAny)) m.set(filtreAny, 0);
    return Array.from(m.entries()).sort(([a], [b]) => (a === "sense" ? -1 : b === "sense" ? 1 : b - a));
  }, [items, matchEstat, filtreAny]);
  const mostraAnys = anys.length > 1 || filtreAny !== null;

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
          <div className="flex items-center gap-6 overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0 min-w-0">
            <div className="flex gap-6" role="group" aria-label="Filtra per estat">
              {FILTRES.map((f) => {
                const n = delAny.filter(f.match).length;
                return (
                  <ToolButton key={f.id} active={filtre === f.id} aria-pressed={filtre === f.id} onClick={() => setFiltre(f.id)}>
                    {f.label}
                    <span className={`tabular-nums text-[11px] ${filtre === f.id ? "text-brand/80" : "text-text-tertiary"}`}>{n}</span>
                  </ToolButton>
                );
              })}
            </div>
            {mostraAnys && (
              <>
                <span className="w-[1px] h-[20px] bg-border shrink-0 mx-2" aria-hidden />
                <div className="flex gap-6" role="group" aria-label="Filtra per any">
                  {anys.map(([a, n]) => {
                    const on = filtreAny === a;
                    return (
                      <ToolButton key={String(a)} active={on} aria-pressed={on} onClick={() => setFiltreAny(on ? null : a)}>
                        {a === "sense" ? "Sense data" : a}
                        <span className={`tabular-nums text-[11px] ${on ? "text-brand/80" : "text-text-tertiary"}`}>{n}</span>
                      </ToolButton>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <SearchInput
            wrapperClassName="sm:ml-auto sm:w-[240px] shrink-0"
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca per títol o descripció..."
            aria-label="Cerca plens per títol, canal o descripció"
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
          <div className="space-y-20">
            {grups.map((g) => (
              <section key={g.key} aria-labelledby={`plens-any-${g.key}`} className="space-y-8">
                <h4
                  id={`plens-any-${g.key}`}
                  className="flex items-baseline gap-8 px-2 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary"
                >
                  {g.any ?? "Sense data"}
                  <span className="text-[11px] font-medium normal-case tracking-normal text-text-tertiary tabular-nums">
                    {g.plens.length} {g.plens.length === 1 ? "ple" : "plens"}
                    {g.any === null && " · indica'n la data per ordenar-los"}
                  </span>
                </h4>
                <ul className="space-y-8">
                  {g.plens.map((p) => (
                    <PleFila key={p.id} ple={p} posicioCua={q ? null : posicioACua(items, p)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : items.length > 0 || q ? (
          <EmptyState
            compact
            className="border border-dashed border-border rounded-card bg-surface"
            icon={<Gavel size={18} />}
            title={q ? `Cap ple coincideix amb «${q}»` : "Cap ple en aquest filtre"}
            action={
              <ActionButton variant="ghost" size="sm" onClick={() => { setCerca(""); setFiltre("tots"); setFiltreAny(null); }}>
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
                ? "Enganxa a dalt l'enllaç d'un ple (de YouTube o directe al vídeo, com un .mp4), o molts alhora, i Clio en farà la transcripció amb els torns de paraula."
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
  // Dades opcionals del ple (només en mode «Un enllaç»)
  const [dadesObertes, setDadesObertes] = useState(false);
  const [dataPle, setDataPle] = useState("");
  const [periode, setPeriode] = useState<Periode | null>(null);
  const [titol, setTitol] = useState("");
  const [descripcio, setDescripcio] = useState("");
  const [ordreDia, setOrdreDia] = useState("");
  const periodeBase = periodeDeData(dataPle);
  const periodeFinal = periode ?? periodeBase;
  const ambDades = !!(dataPle || periode || titol.trim() || descripcio.trim() || ordreDia.trim());

  function metadades(): PleMetadadesInput | undefined {
    if (mode !== "un" || !ambDades) return undefined;
    const m: PleMetadadesInput = {};
    if (titol.trim()) m.titol = titol.trim();
    if (dataPle) m.dataPle = dataPle;
    // Només s'envia el període si no és el mateix mes que la data de celebració
    if (periode && !mateixPeriode(periode, periodeBase)) m.periode = periode;
    if (descripcio.trim()) m.descripcio = descripcio.trim();
    const punts = netejaOrdreDia(ordreDia);
    if (punts) m.ordreDia = punts;
    return m;
  }

  function buidaDades() {
    setDataPle("");
    setPeriode(null);
    setTitol("");
    setDescripcio("");
    setOrdreDia("");
  }

  const parsed = useMemo(() => {
    let r: { videos: VideoPleUrl[]; invalids: string[] };
    if (mode === "un") {
      const t = un.trim();
      const v = t ? videoPleDeUrl(t) : null;
      r = !t ? { videos: [], invalids: [] } : v ? { videos: [v], invalids: [] } : { videos: [], invalids: [t] };
    } else r = parseVideosPle(bloc);
    return { ...r, ids: r.videos.map((v) => v.id) };
  }, [mode, un, bloc]);

  const massa = parsed.ids.length > maxLot;
  const potEnviar = parsed.ids.length > 0 && !massa && !crear.isPending;

  async function enviar() {
    if (!potEnviar) return;
    setErrorEnviament(null);
    try {
      const r = await crear.mutateAsync({ urls: parsed.videos.map((v) => v.url), metadades: metadades() });
      setResultat(r);
      onCreat(r);
      if (r.creats.length > 0) {
        toastOk(r.creats.length === 1 ? "Ple afegit a la cua" : `${r.creats.length} plens afegits a la cua`);
        setUn("");
        setBloc("");
        if (mode === "un") {
          buidaDades();
          setDadesObertes(false);
        }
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
    if (parseVideosPle(text).videos.length > 1) {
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
              <span className="sr-only">Enllaç del vídeo del ple (YouTube o directe al fitxer)</span>
              <input
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={un}
                onChange={(e) => setUn(e.target.value)}
                onPaste={onPasteUn}
                placeholder="Enllaç de YouTube o directe al vídeo (.mp4)"
                aria-invalid={parsed.invalids.length > 0 || undefined}
                aria-describedby="plens-validacio"
                className={`${controlCls} ${parsed.invalids.length > 0 ? "border-red-300 focus:border-red-400 focus:ring-red-100" : ""}`}
              />
            </label>
            <ActionButton type="submit" disabled={!potEnviar} loading={crear.isPending} className="sm:w-auto w-full h-[38px]">
              {!crear.isPending && <Plus size={14} aria-hidden />} Transcriu
            </ActionButton>
          </div>
        ) : null}

        {mode === "un" && (
          <div className="rounded-small border border-border bg-background/60">
            <button
              type="button"
              onClick={() => setDadesObertes((o) => !o)}
              aria-expanded={dadesObertes}
              aria-controls="plens-afegir-dades"
              className="w-full flex items-center gap-8 min-h-[36px] px-10 py-6 text-left rounded-small focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand/40"
            >
              <CalendarDays size={14} className="text-text-tertiary shrink-0" aria-hidden />
              <span className="flex-1 min-w-0 text-[12px]">
                <span className="font-semibold text-text-primary">Dades del ple</span>{" "}
                <span className="text-text-tertiary">
                  {ambDades && !dadesObertes
                    ? `· ${[periodeFinal ? formatPeriode(periodeFinal) : null, titol.trim() || null].filter(Boolean).join(" · ") || (ordreDia.trim() ? "amb ordre del dia" : "amb descripció")}`
                    : "(opcional)"}
                </span>
              </span>
              <ChevronDown size={14} className={`text-text-tertiary shrink-0 transition-transform motion-reduce:transition-none ${dadesObertes ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {dadesObertes && (
              <div id="plens-afegir-dades" className="px-10 pb-12 pt-2 space-y-10">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
                  <Field label="Data de celebració">
                    <input type="date" value={dataPle} onChange={(e) => setDataPle(e.target.value)} className={controlCls} />
                  </Field>
                  <SelectorPeriode
                    value={periode}
                    onChange={setPeriode}
                    base={periodeBase}
                    hint={
                      <>
                        P. ex. el ple d&apos;agost celebrat al juliol.
                        {periodeFinal && <> Es desarà com a <strong className="font-semibold text-text-secondary">{titolPeriode(periodeFinal).toLowerCase()}</strong>.</>}
                      </>
                    }
                  />
                </div>
                <Field label="Títol">
                  <input
                    value={titol}
                    onChange={(e) => setTitol(e.target.value)}
                    maxLength={300}
                    placeholder="Si el deixes buit, es farà servir el títol del vídeo"
                    className={controlCls}
                  />
                </Field>
                <Field label="Descripció">
                  <textarea
                    value={descripcio}
                    onChange={(e) => setDescripcio(e.target.value)}
                    rows={3}
                    maxLength={10000}
                    placeholder="Observacions, si és extraordinari o urgent..."
                    className={`${textareaCls} min-h-[76px] resize-y`}
                  />
                </Field>
                <Field
                  label="Ordre del dia"
                  hint={
                    nPuntsOrdre(ordreDia) > 0
                      ? `${nPuntsOrdre(ordreDia)} ${nPuntsOrdre(ordreDia) === 1 ? "punt" : "punts"} · un per línia. Ajuda la cerca i l'anàlisi a situar cada debat.`
                      : "Un punt per línia. Ajuda la cerca i l'anàlisi a situar cada debat."
                  }
                >
                  <textarea
                    value={ordreDia}
                    onChange={(e) => setOrdreDia(e.target.value)}
                    rows={5}
                    maxLength={20000}
                    spellCheck
                    placeholder={"1. Aprovació de l'acta de la sessió anterior\n2. Modificació de l'ordenança fiscal núm. 5\n3. Mocions dels grups municipals\n4. Precs i preguntes"}
                    className={`${textareaCls} min-h-[112px] resize-y`}
                  />
                </Field>
                {ambDades && (
                  <button type="button" onClick={buidaDades} className="text-[11px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary">
                    Esborra aquestes dades
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {mode === "bloc" ? (
          <>
            <label className="block">
              <span className="sr-only">Enllaços dels vídeos (YouTube o directes), un per línia</span>
              <textarea
                ref={textareaRef}
                rows={6}
                spellCheck={false}
                value={bloc}
                onChange={(e) => setBloc(e.target.value)}
                placeholder={"Enganxa un enllaç per línia:\nhttps://www.youtube.com/watch?v=...\nhttps://youtu.be/...\nhttps://videoacta.exemple.cat/.../ple.mp4"}
                aria-invalid={massa || undefined}
                aria-describedby="plens-validacio"
                className={`${textareaCls} font-mono text-[12px] min-h-[132px] resize-y`}
              />
            </label>
            <p className="flex items-start gap-6 text-[11px] text-text-tertiary leading-relaxed">
              <Info size={12} className="mt-[2px] shrink-0" aria-hidden />
              En bloc no es poden indicar les dades de cada ple. Un cop afegits, pots posar-los la data, el mes al qual corresponen i
              la descripció des de la llista (icona del calendari) o des del detall de cada ple.
            </p>
          </>
        ) : null}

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
            <span className="font-semibold">No són enllaços de YouTube ni a un fitxer de vídeo:</span>{" "}
            <span className="font-mono text-[11px] break-all">{parsed.invalids.slice(0, 5).join(" · ")}</span>
            {parsed.invalids.length > 5 && ` i ${parsed.invalids.length - 5} més`}. Es descartaran.
          </p>
        )}

        {parsed.videos.length > 0 && <PrevisualitzacioChips videos={parsed.videos} max={maxLot} />}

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

/** «ple.mp4» o el host, per a les etiquetes dels enllaços directes */
function nomFitxerUrl(url: string): string {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? u.hostname);
  } catch {
    return url;
  }
}

function PrevisualitzacioChips({ videos, max }: { videos: VideoPleUrl[]; max: number }) {
  const MOSTRA = 12;
  const [totes, setTotes] = useState(false);
  const llista = totes ? videos : videos.slice(0, MOSTRA);
  return (
    <div>
      <ul className="flex flex-wrap gap-6" aria-label="Vídeos detectats">
        {llista.map((v, i) => (
          <li
            key={v.id}
            className={`flex items-center gap-6 pl-2 pr-8 py-2 rounded-small border text-[11px] font-mono ${
              i >= max ? "border-red-200 bg-red-50 text-red-700 opacity-70" : "border-border bg-background text-text-secondary"
            }`}
            title={i >= max ? "Supera el màxim per lot" : v.url}
          >
            {v.font === "YOUTUBE" ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={miniaturaUrl(v.id)} alt="" loading="lazy" className="w-[48px] h-[27px] rounded-[4px] object-cover bg-slate-200" />
                {v.id}
              </>
            ) : (
              <>
                <span className="w-[48px] h-[27px] rounded-[4px] bg-slate-200 text-slate-500 flex items-center justify-center" aria-hidden>
                  <Video size={13} />
                </span>
                <span className="max-w-[220px] truncate">{nomFitxerUrl(v.url)}</span>
              </>
            )}
          </li>
        ))}
        {!totes && videos.length > MOSTRA && (
          <li>
            <button
              type="button"
              onClick={() => setTotes(true)}
              className="h-full min-h-[32px] px-10 rounded-small border border-dashed border-border text-[11px] font-medium text-text-secondary hover:text-text-primary hover:border-slate-300"
            >
              +{videos.length - MOSTRA} més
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

  const periode = periodeEfectiu(ple);
  const diferent = periodeDiferentDeData(ple);
  const dataCelebracio = formatDataPle(ple.dataPle);
  const meta = [
    !diferent && dataCelebracio ? `Celebrat el ${dataCelebracio}` : null,
    ple.canal,
    !ple.dataPle ? `Afegit ${formatData(ple.createdAt)}` : null,
  ].filter(Boolean) as string[];

  return (
    <li
      className={`group relative flex gap-12 p-12 sm:p-14 rounded-card border bg-surface shadow-card transition-all ${
        ple.estat === "ERROR" ? "border-red-200" : "border-border hover:border-slate-300 hover:shadow-card-hover"
      } ${ocupat === "eliminar" ? "opacity-50" : ""}`}
    >
      <Link href={href} tabIndex={-1} aria-hidden className="shrink-0 w-[96px] sm:w-[144px] self-start">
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
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
              <Link
                href={href}
                aria-label={periode ? `${titolPeriode(periode)}: ${titol}` : undefined}
                className="text-[15px] font-semibold leading-snug text-text-primary hover:text-brand rounded-[4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand/40"
              >
                {periode ? titolPeriode(periode) : titol}
              </Link>
              {diferent && dataCelebracio && (
                <span
                  className="inline-flex items-center gap-4 text-[11px] font-medium px-6 py-[1px] rounded-pill border border-sky-200 bg-sky-50 text-sky-800 whitespace-nowrap"
                  title={`Correspon a ${formatPeriode(periode)}, però es va celebrar el ${dataCelebracio}`}
                >
                  <CalendarDays size={11} aria-hidden />
                  celebrat el {formatDataPle(ple.dataPle, { day: "numeric", month: "long" })}
                </span>
              )}
              {!periode && (
                <span className="text-[11px] font-medium px-6 py-[1px] rounded-pill border border-border bg-background text-text-secondary whitespace-nowrap">
                  Sense data
                </span>
              )}
            </div>
            {periode && <p className="text-[13px] text-text-secondary mt-2 line-clamp-1 break-words">{titol}</p>}
            {meta.length > 0 && <p className="text-[12px] text-text-tertiary mt-2 truncate">{meta.join(" · ")}</p>}
          </div>
          <EstatBadge estat={ple.estat} className="hidden sm:inline-flex shrink-0" />
        </div>

        {((ple.ordreDia && nPuntsOrdre(ple.ordreDia) > 0) || ple.teActa) && (
          <div className="flex flex-wrap items-center gap-x-12 gap-y-4">
            {ple.ordreDia && nPuntsOrdre(ple.ordreDia) > 0 && (
              <p className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary" title={ple.ordreDia}>
                <ListOrdered size={12} className="text-text-tertiary" aria-hidden />
                Ordre del dia · {nPuntsOrdre(ple.ordreDia)} {nPuntsOrdre(ple.ordreDia) === 1 ? "punt" : "punts"}
              </p>
            )}
            {ple.teActa && (
              <p className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary">
                <ScrollText size={12} className="text-brand" aria-hidden /> Acta adjunta
              </p>
            )}
          </div>
        )}

        {ple.descripcio && (
          <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-2 whitespace-pre-line break-words">{ple.descripcio}</p>
        )}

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
          {ple.video?.estat === "COMPLETAT" && (
            <span className="inline-flex items-center gap-4 h-[30px] px-6 text-[12px] text-emerald-700" title="Vídeo desat al Drive (carpeta privada del municipi)">
              <HardDrive size={12} aria-hidden /> <span className="hidden sm:inline">Al Drive</span><span className="sr-only sm:hidden">Vídeo desat al Drive</span>
            </span>
          )}
          {(ple.video?.estat === "PENDENT" || ple.video?.estat === "DESCARREGANT") && (
            <span className="inline-flex items-center gap-4 h-[30px] px-6 text-[12px] text-text-tertiary" title="S'està desant una còpia del vídeo al Drive">
              <HardDrive size={12} aria-hidden /> <span className="hidden sm:inline">Desant al Drive{ple.video.progres != null ? ` · ${ple.video.progres}%` : ""}</span>
            </span>
          )}
          <a
            href={enllacVideoPle(ple)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-4 h-[30px] px-8 rounded-small text-[12px] text-text-tertiary hover:text-text-primary hover:bg-background"
          >
            {esPleYoutube(ple) ? <Youtube size={13} aria-hidden /> : <Video size={13} aria-hidden />}{" "}
            <span className="hidden sm:inline">{nomOrigenVideo(ple)}</span><span className="sr-only sm:hidden">Obre a {nomOrigenVideo(ple)}</span>
          </a>
          <span className="flex-1" aria-hidden />
          {potEditar && <EditaDataPopover ple={ple} />}
          {potEliminar && (
            <IconButton label={`Elimina «${titol}»`} tone="danger" onClick={esborra} disabled={!!ocupat} size={32}>
              {ocupat === "eliminar" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </IconButton>
          )}
        </div>
      </div>
    </li>
  );
}

// ─── Edició ràpida de la data i el període ───────────────────────────────────

function EditaDataPopover({ ple }: { ple: PleResum }) {
  const { success: toastOk, error: toastError } = useToast();
  const { editar } = usePlensMutacions();
  const [dataPle, setDataPle] = useState("");
  const [periode, setPeriode] = useState<Periode | null>(null);
  const nom = ple.titol || `Vídeo ${ple.youtubeId}`;

  function obre() {
    setDataPle(dataInput(ple.dataPle));
    setPeriode(ple.periodeAny && ple.periodeMes ? { any: ple.periodeAny, mes: ple.periodeMes } : null);
  }

  const base = periodeDeData(dataPle);
  const efectiu = periode ?? base;

  async function desa(close: () => void) {
    try {
      await editar.mutateAsync({
        id: ple.id,
        dataPle: dataPle || null,
        // Si coincideix amb el mes de la data, es desa com a «igual que la data»
        periode: periode && !mateixPeriode(periode, base) ? periode : null,
      });
      close();
      toastOk(efectiu ? `Desat: ${titolPeriode(efectiu).toLowerCase()}` : "Desat");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'han pogut desar els canvis");
    }
  }

  return (
    <Popover
      align="right"
      width={320}
      trigger={(open, toggle) => (
        <IconButton
          label={`Data i període de «${nom}»`}
          onClick={() => {
            if (!open) obre();
            toggle();
          }}
          aria-expanded={open}
          aria-haspopup="dialog"
          size={32}
          className={open ? "bg-background text-text-primary" : ""}
        >
          <CalendarDays size={14} />
        </IconButton>
      )}
    >
      {(close) => (
        <form
          role="dialog"
          aria-label="Data i període del ple"
          className="p-6 space-y-10"
          onSubmit={(e) => {
            e.preventDefault();
            desa(close);
          }}
        >
          <Field label="Data de celebració">
            <input type="date" autoFocus value={dataPle} onChange={(e) => setDataPle(e.target.value)} className={controlCls} />
          </Field>
          <SelectorPeriode value={periode} onChange={setPeriode} base={base} hint="P. ex. el ple d'agost celebrat al juliol." />
          <div className="flex items-center gap-6 pt-2">
            <span className="flex-1 min-w-0 text-[11px] text-text-tertiary truncate">{efectiu ? titolPeriode(efectiu) : "Sense data"}</span>
            <ActionButton variant="ghost" size="sm" onClick={close}>
              Cancel·la
            </ActionButton>
            <ActionButton type="submit" size="sm" loading={editar.isPending}>
              {!editar.isPending && <Check size={13} aria-hidden />} Desa
            </ActionButton>
          </div>
        </form>
      )}
    </Popover>
  );
}
