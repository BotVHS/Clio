"use client";

/**
 * Cercador de l'espai parlamentari: una sola caixa sobre tot el contingut
 * indexat (iniciatives i tràmits, BOPC/DSPC, sessions i ordre del dia, acords,
 * transcripcions, intervencions en vídeo i del Govern, composició i òrgans).
 *
 * - Mode híbrid (text + semàntica), només semàntic o només text.
 * - Facetes: tipus de contingut, legislatura, grup, diputat, òrgan, tipologia,
 *   dates i «només pròpies / seguides».
 * - Resultats amb extracte ressaltat i enllaç profund (fitxa de la iniciativa,
 *   visor de la sessió a ?t=segons, document a #page=N, perfil del diputat).
 * - Cerques desades, URL compartible i dreceres: «/» enfoca, Esc neteja,
 *   ↑/↓ recorren els resultats i Retorn obre el seleccionat.
 * El servidor només retorna el que el membre pot veure (permisos i àmbits).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark, BookmarkPlus, Building2, CalendarDays, Clapperboard, ExternalLink, FileText, FileType, Gavel, Keyboard, ListOrdered, MessageSquareQuote,
  Route, Search, SlidersHorizontal, Sparkles, Trash2, User, Users, UsersRound, Video, X, type LucideIcon,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  TIPUS_CHUNK, TIPUS_CHUNK_INFO, segmentsRessaltat,
  type FacetaValor, type ModeCerca, type RespostaCerca, type ResultatCerca, type TipusChunk,
} from "@/lib/parlament-cerca-core";
import { nomTipologia } from "@/lib/parlament-iniciatives-core";
import { useParlament } from "../ParlamentContext";
import {
  ActionButton, Drawer, EmptyState, ErrorState, FilterChip, FilterSelect, IconButton, PageHeader, SearchInput, SegmentedControl, Skeleton, StatusBadge, controlCls,
} from "../ui";

const ICONES: Record<TipusChunk, LucideIcon> = {
  INICIATIVA: FileText, TRAMIT: Route, DOCUMENT: FileType, SESSIO: CalendarDays, PUNT: ListOrdered, ACORD: Gavel, TORN: MessageSquareQuote,
  INTERVENCIO_VIDEO: Video, INTERVENCIO_GOVERN: Building2, VIDEO: Clapperboard, DIPUTAT: User, GRUP: Users, ORGAN: UsersRound, ANALISI: Sparkles,
};

interface Estat {
  q: string;
  mode: ModeCerca;
  tipus: TipusChunk[];
  legislatura: string;
  grup: string;
  diputat: string;
  organ: string;
  tipologia: string;
  desde: string;
  fins: string;
  nomes: "" | "propies" | "seguides";
  /** "1": inclou la transcripció oficial del Parlament (per defecte, només la pròpia) */
  oficial: "" | "1";
}

const BUIT: Estat = { q: "", mode: "hibrid", tipus: [], legislatura: "", grup: "", diputat: "", organ: "", tipologia: "", desde: "", fins: "", nomes: "", oficial: "" };

function deParams(sp: URLSearchParams): Estat {
  const mode = sp.get("mode");
  const nomes = sp.get("nomes");
  return {
    q: sp.get("q") ?? "",
    mode: mode === "semantic" || mode === "text" ? mode : "hibrid",
    tipus: (sp.get("tipus") ?? "").split(",").filter((t): t is TipusChunk => (TIPUS_CHUNK as readonly string[]).includes(t)),
    legislatura: sp.get("legislatura") ?? "",
    grup: sp.get("grup") ?? "",
    diputat: sp.get("diputat") ?? "",
    organ: sp.get("organ") ?? "",
    tipologia: sp.get("tipologia") ?? "",
    desde: sp.get("desde") ?? "",
    fins: sp.get("fins") ?? "",
    nomes: nomes === "propies" || nomes === "seguides" ? nomes : "",
    oficial: sp.get("oficial") === "1" ? "1" : "",
  };
}

function aParams(e: Estat): URLSearchParams {
  const p = new URLSearchParams();
  if (e.q) p.set("q", e.q);
  if (e.mode !== "hibrid") p.set("mode", e.mode);
  if (e.tipus.length) p.set("tipus", e.tipus.join(","));
  for (const k of ["legislatura", "grup", "diputat", "organ", "tipologia", "desde", "fins", "nomes", "oficial"] as const) if (e[k]) p.set(k, e[k]);
  return p;
}

const filtresActius = (e: Estat) =>
  e.tipus.length + (e.legislatura ? 1 : 0) + (e.grup ? 1 : 0) + (e.diputat ? 1 : 0) + (e.organ ? 1 : 0) + (e.tipologia ? 1 : 0) + (e.desde ? 1 : 0) + (e.fins ? 1 : 0) + (e.nomes ? 1 : 0) + (e.oficial ? 1 : 0);

function Ressaltat({ text }: { text: string }) {
  return (
    <>
      {segmentsRessaltat(text).map((s, i) =>
        s.marcat ? (
          <mark key={i} className="bg-amber-100 text-text-primary rounded-[3px] px-[1px]">{s.text}</mark>
        ) : (
          <span key={i}>{s.text}</span>
        )
      )}
    </>
  );
}

function mmss(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(ss).padStart(2, "0")}`;
}

const COINCIDENCIA: Record<ResultatCerca["coincidencia"], { label: string; tone: "brand" | "info" | "neutral" }> = {
  ambdues: { label: "Text + semàntica", tone: "brand" },
  semantica: { label: "Semàntica", tone: "info" },
  text: { label: "Text", tone: "neutral" },
};

interface Desada {
  id: string;
  nom: string;
  q: string;
  mode: string;
  filtres: Record<string, string | string[] | null> | null;
}

export function CercaApp() {
  const { apiBase, basePath, legislatura } = useParlament();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const llistaRef = useRef<HTMLOListElement>(null);

  const [estat, setEstat] = useState<Estat>(() => deParams(new URLSearchParams(sp.toString())));
  const [text, setText] = useState(estat.q);
  const [filtresObert, setFiltresObert] = useState(false);
  const [seleccionat, setSeleccionat] = useState(-1);
  const [desant, setDesant] = useState(false);
  const [nomDesada, setNomDesada] = useState("");
  const [ajuda, setAjuda] = useState(false);

  // URL compartible
  useEffect(() => {
    const p = aParams(estat).toString();
    if (p !== sp.toString()) router.replace(p ? `?${p}` : "?", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estat]);

  const actualitza = useCallback((canvis: Partial<Estat>) => {
    setEstat((e) => ({ ...e, ...canvis }));
    setSeleccionat(-1);
  }, []);

  const teConsulta = !!estat.q.trim() || filtresActius(estat) > 0;
  const params = useMemo(() => {
    const p = aParams(estat);
    p.delete("mode");
    p.set("mode", estat.mode);
    return p;
  }, [estat]);

  const cerca = useInfiniteQuery({
    queryKey: ["parlament-cerca", apiBase, params.toString()],
    enabled: teConsulta,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const p = new URLSearchParams(params);
      p.set("limit", "25");
      p.set("offset", String(pageParam));
      const r = await fetch(`${apiBase}/cerca?${p}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut fer la cerca");
      return d as RespostaCerca;
    },
    getNextPageParam: (last, pages) => {
      const n = pages.reduce((s, p) => s + p.resultats.length, 0);
      return last.resultats.length >= 25 && n < Math.min(last.total, 500) ? n : undefined;
    },
  });
  const primera = cerca.data?.pages[0];
  const resultats = useMemo(() => cerca.data?.pages.flatMap((p) => p.resultats) ?? [], [cerca.data]);

  const desades = useQuery({
    queryKey: ["parlament-cerca-desades", apiBase],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/cerca/desades`, { cache: "no-store" });
      if (!r.ok) return [] as Desada[];
      return ((await r.json()) as { desades: Desada[] }).desades;
    },
  });

  const hrefDe = useCallback(
    (r: ResultatCerca): { href: string; extern: boolean } | null => {
      if (r.ruta) return { href: `${basePath}${r.ruta}`, extern: false };
      if (r.url && /^https:\/\//.test(r.url)) return { href: r.url, extern: true };
      return null;
    },
    [basePath]
  );

  // Dreceres de teclat
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      const enCamp = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (ev.key === "/" && !enCamp) {
        ev.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (ev.key === "?" && !enCamp) {
        setAjuda((a) => !a);
      } else if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && (!enCamp || t === inputRef.current) && resultats.length) {
        ev.preventDefault();
        setSeleccionat((i) => {
          const n = ev.key === "ArrowDown" ? Math.min(i + 1, resultats.length - 1) : Math.max(i - 1, 0);
          llistaRef.current?.querySelectorAll<HTMLElement>("[data-resultat]")[n]?.scrollIntoView({ block: "nearest" });
          return n;
        });
      } else if (ev.key === "Enter" && seleccionat >= 0 && (!enCamp || t === inputRef.current) && resultats[seleccionat]) {
        const h = hrefDe(resultats[seleccionat]);
        if (h) {
          ev.preventDefault();
          if (h.extern) window.open(h.href, "_blank", "noopener,noreferrer");
          else router.push(h.href);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resultats, seleccionat, hrefDe, router]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function desa() {
    const nom = nomDesada.trim() || estat.q.trim() || "Cerca sense títol";
    try {
      const { q, mode, ...filtres } = estat;
      const r = await fetch(`${apiBase}/cerca/desades`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom, q, mode, filtres: { ...filtres, tipus: filtres.tipus } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'ha pogut desar la cerca");
      toastOk("Cerca desada");
      setDesant(false);
      setNomDesada("");
      await qc.invalidateQueries({ queryKey: ["parlament-cerca-desades", apiBase] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar la cerca");
    }
  }

  async function esborraDesada(id: string) {
    const r = await fetch(`${apiBase}/cerca/desades/${id}`, { method: "DELETE" });
    if (r.ok) await qc.invalidateQueries({ queryKey: ["parlament-cerca-desades", apiBase] });
    else toastError("No s'ha pogut eliminar la cerca desada");
  }

  function aplicaDesada(d: Desada) {
    const f = d.filtres ?? {};
    const s = (k: string) => (typeof f[k] === "string" ? (f[k] as string) : "");
    const nou: Estat = {
      ...BUIT,
      q: d.q,
      mode: d.mode === "semantic" || d.mode === "text" ? d.mode : "hibrid",
      tipus: (Array.isArray(f.tipus) ? f.tipus : []).filter((t): t is TipusChunk => (TIPUS_CHUNK as readonly string[]).includes(t)),
      legislatura: s("legislatura"), grup: s("grup"), diputat: s("diputat"), organ: s("organ"), tipologia: s("tipologia"), desde: s("desde"), fins: s("fins"),
      nomes: s("nomes") === "propies" || s("nomes") === "seguides" ? (s("nomes") as "propies" | "seguides") : "",
      oficial: s("oficial") === "1" ? "1" : "",
    };
    setText(nou.q);
    setEstat(nou);
    setSeleccionat(-1);
  }

  const facetes = primera?.facetes ?? {};
  const etiq = primera?.etiquetes ?? {};
  const opcions = (k: string, label: (v: string) => string, actual: string) => {
    const vs: FacetaValor[] = [...(facetes[k] ?? [])];
    if (actual && !vs.some((v) => v.valor === actual)) vs.unshift({ valor: actual, n: 0 });
    return vs.map((v) => (
      <option key={v.valor} value={v.valor}>
        {label(v.valor)}{v.n ? ` (${v.n})` : ""}
      </option>
    ));
  };

  const panellFiltres = (
    <div className="space-y-16">
      <div className="space-y-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-tertiary">Tipus de contingut</p>
        <div className="flex flex-wrap gap-6">
          {TIPUS_CHUNK.map((t) => {
            const n = facetes.tipus?.find((f) => f.valor === t)?.n;
            const on = estat.tipus.includes(t);
            if (!on && !n && primera) return null;
            const Icona = ICONES[t];
            return (
              <FilterChip key={t} active={on} onClick={() => actualitza({ tipus: on ? estat.tipus.filter((x) => x !== t) : [...estat.tipus, t] })}>
                <Icona size={12} aria-hidden /> {TIPUS_CHUNK_INFO[t].plural}
                {n !== undefined && <span className="tabular-nums opacity-70">{n}</span>}
              </FilterChip>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-8">
        <FilterSelect label="Iniciatives" value={estat.nomes} onChange={(v) => actualitza({ nomes: v as Estat["nomes"] })} active={!!estat.nomes}>
          <option value="">Tot el contingut</option>
          <option value="propies">Només iniciatives pròpies</option>
          <option value="seguides">Només iniciatives seguides</option>
        </FilterSelect>
        <FilterSelect label="Transcripció" value={estat.oficial} onChange={(v) => actualitza({ oficial: v === "1" ? "1" : "" })} active={!!estat.oficial}>
          <option value="">Només la transcripció pròpia (IA)</option>
          <option value="1">Inclou també l&apos;oficial del Parlament</option>
        </FilterSelect>
        <FilterSelect label="Legislatura" value={estat.legislatura} onChange={(v) => actualitza({ legislatura: v })} active={!!estat.legislatura}>
          <option value="">Totes les legislatures</option>
          {opcions("legislatura", (v) => `Legislatura ${v}${v === legislatura ? " (actual)" : ""}`, estat.legislatura)}
        </FilterSelect>
        <FilterSelect label="Grup" value={estat.grup} onChange={(v) => actualitza({ grup: v })} active={!!estat.grup}>
          <option value="">Tots els grups</option>
          {opcions("grupCodi", (v) => etiq.grupCodi?.[v] ?? v, estat.grup)}
        </FilterSelect>
        <FilterSelect label="Diputat/da" value={estat.diputat} onChange={(v) => actualitza({ diputat: v })} active={!!estat.diputat}>
          <option value="">Tots els diputats</option>
          {opcions("diputatCodi", (v) => etiq.diputatCodi?.[v] ?? v, estat.diputat)}
        </FilterSelect>
        <FilterSelect label="Òrgan o comissió" value={estat.organ} onChange={(v) => actualitza({ organ: v })} active={!!estat.organ}>
          <option value="">Tots els òrgans</option>
          {opcions("organ", (v) => etiq.organ?.[v] ?? v, estat.organ)}
        </FilterSelect>
        <FilterSelect label="Tipologia d'iniciativa" value={estat.tipologia} onChange={(v) => actualitza({ tipologia: v })} active={!!estat.tipologia}>
          <option value="">Totes les tipologies</option>
          {opcions("tipologia", (v) => `${v} · ${nomTipologia(v)}`, estat.tipologia)}
        </FilterSelect>
      </div>
      <div className="grid grid-cols-2 gap-8">
        <label className="space-y-4">
          <span className="block text-[11px] font-semibold text-text-secondary">Des de</span>
          <input type="date" value={estat.desde} onChange={(e) => actualitza({ desde: e.target.value })} className={`${controlCls} h-[32px] text-[12px]`} />
        </label>
        <label className="space-y-4">
          <span className="block text-[11px] font-semibold text-text-secondary">Fins a</span>
          <input type="date" value={estat.fins} onChange={(e) => actualitza({ fins: e.target.value })} className={`${controlCls} h-[32px] text-[12px]`} />
        </label>
      </div>
      {filtresActius(estat) > 0 && (
        <button type="button" onClick={() => actualitza({ ...BUIT, q: estat.q, mode: estat.mode })} className="text-[12px] font-medium text-brand hover:underline">
          Treure tots els filtres
        </button>
      )}

      <div className="space-y-8 pt-8 border-t border-border">
        <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-tertiary flex items-center gap-6"><Bookmark size={12} aria-hidden /> Cerques desades</p>
        {!desades.data?.length ? (
          <p className="text-[12px] text-text-tertiary">Encara no n&apos;has desat cap.</p>
        ) : (
          <ul className="space-y-2">
            {desades.data.map((d) => (
              <li key={d.id} className="flex items-center gap-4 group">
                <button type="button" onClick={() => { aplicaDesada(d); setFiltresObert(false); }} className="flex-1 min-w-0 text-left text-[12px] text-text-primary hover:text-brand truncate py-4">
                  {d.nom}
                </button>
                <IconButton label={`Eliminar «${d.nom}»`} tone="danger" size={24} onClick={() => esborraDesada(d.id)}>
                  <Trash2 size={12} aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-16">
      <PageHeader
        title="Cerca"
        subtitle="Iniciatives, documents, sessions, transcripcions, vídeos i composició: tot en un sol lloc."
        icon={<Search size={18} />}
        actions={
          <IconButton label="Dreceres de teclat" onClick={() => setAjuda((a) => !a)}>
            <Keyboard size={15} aria-hidden />
          </IconButton>
        }
      />

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          actualitza({ q: text.trim() });
        }}
        className="space-y-10"
      >
        <div className="flex gap-8">
          <SearchInput
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setText("");
                actualitza({ q: "" });
              }
            }}
            placeholder="Què vols trobar? Ex.: «habitatge de protecció oficial», 250-00700/15, Orriols…"
            aria-label="Consulta"
            wrapperClassName="flex-1"
            className="!h-[44px] !text-[15px]"
          />
          <ActionButton type="submit" className="!h-[44px]">
            <Search size={15} aria-hidden /> <span className="hidden sm:inline">Cerca</span>
          </ActionButton>
        </div>
        <div className="flex flex-wrap items-center gap-8">
          <SegmentedControl<ModeCerca>
            label="Mode de cerca"
            size="sm"
            value={estat.mode}
            onChange={(m) => actualitza({ mode: m })}
            options={[
              { value: "hibrid", label: "Híbrida", icon: <Sparkles size={12} aria-hidden /> },
              { value: "semantic", label: "Semàntica" },
              { value: "text", label: "Text exacte" },
            ]}
          />
          <ActionButton variant="secondary" size="sm" className="lg:hidden" onClick={() => setFiltresObert(true)}>
            <SlidersHorizontal size={13} aria-hidden /> Filtres{filtresActius(estat) ? ` (${filtresActius(estat)})` : ""}
          </ActionButton>
          {teConsulta && (
            desant ? (
              <span className="inline-flex items-center gap-6">
                <input
                  autoFocus
                  value={nomDesada}
                  onChange={(e) => setNomDesada(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void desa();
                    } else if (e.key === "Escape") setDesant(false);
                  }}
                  placeholder={estat.q || "Nom de la cerca"}
                  aria-label="Nom de la cerca desada"
                  className={`${controlCls} h-[28px] text-[12px] w-[180px]`}
                />
                <ActionButton size="sm" onClick={desa}>Desa</ActionButton>
                <IconButton label="Cancel·lar" size={26} onClick={() => setDesant(false)}><X size={13} aria-hidden /></IconButton>
              </span>
            ) : (
              <ActionButton variant="ghost" size="sm" onClick={() => setDesant(true)}>
                <BookmarkPlus size={13} aria-hidden /> Desa la cerca
              </ActionButton>
            )
          )}
          {primera && (
            <span className="ml-auto text-[12px] text-text-tertiary tabular-nums" aria-live="polite">
              {primera.total >= 1000 ? "Més de 1.000" : primera.total.toLocaleString("ca-ES")} resultats · {primera.durada} ms
              {primera.modeEfectiu !== estat.mode ? " · només text" : ""}
            </span>
          )}
        </div>
      </form>

      {ajuda && (
        <div className="rounded-card border border-border bg-surface p-14 text-[12px] text-text-secondary grid grid-cols-1 sm:grid-cols-2 gap-6">
          <span><kbd className="font-mono px-4 rounded border border-border">/</kbd> enfoca la cerca</span>
          <span><kbd className="font-mono px-4 rounded border border-border">Esc</kbd> neteja la consulta</span>
          <span><kbd className="font-mono px-4 rounded border border-border">↑</kbd> <kbd className="font-mono px-4 rounded border border-border">↓</kbd> recorre els resultats</span>
          <span><kbd className="font-mono px-4 rounded border border-border">Retorn</kbd> obre el resultat seleccionat</span>
          <span><kbd className="font-mono px-4 rounded border border-border">?</kbd> mostra o amaga aquesta ajuda</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-20">
        <aside className="hidden lg:block" aria-label="Filtres">
          <div className="sticky top-16">{panellFiltres}</div>
        </aside>

        <section aria-label="Resultats" className="min-w-0 space-y-10">
          {primera?.avisos.map((a) => (
            <p key={a} className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-10 py-6">{a}</p>
          ))}
          {!teConsulta ? (
            <EmptyState
              icon={<Search size={20} />}
              title="Cerca a tot l'espai"
              text="Escriu una paraula, una frase o un número de tramitació. La cerca híbrida troba també contingut amb sentit semblant encara que no contingui les mateixes paraules."
            />
          ) : cerca.isError ? (
            <ErrorState title="No s'ha pogut fer la cerca" message={(cerca.error as Error).message} onRetry={() => cerca.refetch()} />
          ) : cerca.isLoading ? (
            <div className="space-y-10" aria-busy="true" aria-label="Cercant">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="rounded-card border border-border bg-surface p-14 space-y-8">
                  <Skeleton className="h-[12px] w-[30%]" />
                  <Skeleton className="h-[16px] w-[80%]" />
                  <Skeleton className="h-[36px] w-full" />
                </div>
              ))}
            </div>
          ) : !resultats.length ? (
            <EmptyState
              icon={<Search size={20} />}
              title="Cap resultat"
              text="Prova amb altres paraules, el mode semàntic o menys filtres. Si l'espai és nou, cal generar l'índex a Configuració."
              action={filtresActius(estat) ? <ActionButton variant="secondary" size="sm" onClick={() => actualitza({ ...BUIT, q: estat.q, mode: estat.mode })}>Treure filtres</ActionButton> : undefined}
            />
          ) : (
            <ol ref={llistaRef} className="space-y-10">
              {resultats.map((r, i) => {
                const Icona = ICONES[r.tipus] ?? FileText;
                const h = hrefDe(r);
                const meta = [
                  r.data && new Date(r.data).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" }),
                  r.numTram,
                  r.organNom ?? (r.organ ? etiq.organ?.[r.organ] ?? r.organ : null),
                  r.orador,
                  r.grupNom ?? (r.grupCodi ? etiq.grupCodi?.[r.grupCodi] : null),
                  r.pagina ? `pàg. ${r.pagina}` : null,
                  r.segons !== null ? mmss(r.segons) : null,
                ].filter(Boolean) as string[];
                const contingut = (
                  <>
                    <div className="flex items-center gap-8 text-[11px] text-text-tertiary">
                      <span className="inline-flex items-center gap-5 font-semibold text-text-secondary">
                        <Icona size={12} aria-hidden /> {TIPUS_CHUNK_INFO[r.tipus]?.label ?? r.tipus}
                      </span>
                      <StatusBadge tone={COINCIDENCIA[r.coincidencia].tone}>{COINCIDENCIA[r.coincidencia].label}</StatusBadge>
                      {h?.extern && <ExternalLink size={12} className="ml-auto" aria-label="Enllaç extern" />}
                    </div>
                    <h3 className="mt-4 text-[14px] font-semibold text-text-primary leading-snug line-clamp-2">{r.titol}</h3>
                    {meta.length > 0 && <p className="mt-2 text-[11px] text-text-tertiary truncate">{meta.join(" · ")}</p>}
                    <p className="mt-6 text-[13px] text-text-secondary leading-relaxed line-clamp-4">
                      <Ressaltat text={r.extracte} />
                    </p>
                  </>
                );
                const cls = `block rounded-card border bg-surface p-14 transition-colors ${i === seleccionat ? "border-brand ring-[3px] ring-brand/15" : "border-border hover:border-slate-300"}`;
                return (
                  <li key={r.id} data-resultat>
                    {h ? (
                      h.extern ? (
                        <a href={h.href} target="_blank" rel="noopener noreferrer" className={cls} onFocus={() => setSeleccionat(i)}>{contingut}</a>
                      ) : (
                        <Link href={h.href} className={cls} onFocus={() => setSeleccionat(i)}>{contingut}</Link>
                      )
                    ) : (
                      <div className={cls}>{contingut}</div>
                    )}
                    {h && !h.extern && r.url && /^https:\/\//.test(r.url) && (
                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 mt-4 ml-14 text-[11px] text-text-tertiary hover:text-brand">
                        <ExternalLink size={11} aria-hidden /> Font original{r.pagina ? ` (pàg. ${r.pagina})` : ""}
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {cerca.hasNextPage && (
            <div className="flex justify-center pt-4">
              <ActionButton variant="secondary" size="sm" loading={cerca.isFetchingNextPage} onClick={() => cerca.fetchNextPage()}>
                Carrega&apos;n més
              </ActionButton>
            </div>
          )}
        </section>
      </div>

      <Drawer open={filtresObert} onClose={() => setFiltresObert(false)} label="Filtres de la cerca" header={<span className="text-[14px] font-semibold">Filtres</span>} width={380}>
        <div className="p-16">{panellFiltres}</div>
      </Drawer>
    </div>
  );
}
