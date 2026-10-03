"use client";

/**
 * Pestanya «Cerca»: cercador universal del municipi. Una sola consulta sobre
 * plens (transcripcions i ordres del dia), decrets, acords de la Junta de
 * Govern i compromisos, segons els permisos de l'usuari. La consulta i els
 * filtres es desen a l'URL (?q=&fonts=&desde=&fins=).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, Gavel, Handshake, Loader2, Mic, Play, ScrollText, Search, Sparkles, X, Landmark } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { HeroCard } from "@/components/municipi/tauler/ui";
import { Ressaltat } from "@/components/municipi/plens/cerca/HitCard";
import { formatTemps } from "@/lib/municipi-plens";
import { categoriaAcordInfo, fmtEur } from "@/lib/municipi-juntes";
import { categoriaInfo } from "@/lib/municipi-decrets-ia";
import { FONT_CERCA_INFO, FONTS_CERCA, type CercaUniversalResponse, type FontCerca, type HitUniversal } from "@/lib/municipi-cerca-universal";

const ICONA: Record<FontCerca, typeof Mic> = { TRANSCRIPCIO: Mic, PLE: Landmark, DECRET: ScrollText, JUNTA: Gavel, COMPROMIS: Handshake };
const CHIP: Record<FontCerca, string> = {
  TRANSCRIPCIO: "bg-indigo-50 text-indigo-800 border-indigo-200",
  PLE: "bg-sky-50 text-sky-800 border-sky-200",
  DECRET: "bg-amber-50 text-amber-800 border-amber-200",
  JUNTA: "bg-emerald-50 text-emerald-800 border-emerald-200",
  COMPROMIS: "bg-violet-50 text-violet-800 border-violet-200",
};
const ESTAT_COMPROMIS: Record<string, string> = {
  PENDENT_VERIFICACIO: "Pendent de verificar", EN_CURS: "En curs", COMPLERT: "Complert", PARCIAL: "Parcial", INCOMPLERT: "Incomplert", DESCARTAT: "Descartat",
};
const EXEMPLES = ["contracte de neteja", "subvencions a entitats culturals", "seguretat ciutadana", "habitatge i ocupacions", "pròrroga de contractes"];

function fmtData(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function CercaUniversal() {
  const { apiBase, basePath, can } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const fontsUrl = (sp.get("fonts") ?? "").split(",").filter((f): f is FontCerca => (FONTS_CERCA as readonly string[]).includes(f));
  const desde = sp.get("desde") ?? "";
  const fins = sp.get("fins") ?? "";

  const [text, setText] = useState(q);
  const [res, setRes] = useState<CercaUniversalResponse | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtreFont, setFiltreFont] = useState<FontCerca | null>(null);
  const [mostraDates, setMostraDates] = useState(!!(desde || fins));
  const input = useRef<HTMLInputElement>(null);

  const disponibles = useMemo(
    () => FONTS_CERCA.filter((f) => can(FONT_CERCA_INFO[f].permis)),
    [can]
  );

  const actualitzaUrl = useCallback(
    (canvis: Record<string, string | null>) => {
      const p = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(canvis)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      const qs = p.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [pathname, router, sp]
  );

  useEffect(() => setText(q), [q]);

  useEffect(() => {
    if (!q.trim()) {
      setRes(null);
      return;
    }
    const ctl = new AbortController();
    setCarregant(true);
    setError(null);
    const p = new URLSearchParams({ q, limit: "80" });
    if (fontsUrl.length) p.set("fonts", fontsUrl.join(","));
    if (desde) p.set("desde", desde);
    if (fins) p.set("fins", fins);
    fetch(`${apiBase}/cerca?${p}`, { signal: ctl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
        return r.json() as Promise<CercaUniversalResponse>;
      })
      .then((d) => {
        setRes(d);
        setFiltreFont(null);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "No s'ha pogut cercar");
      })
      .finally(() => {
        if (!ctl.signal.aborted) setCarregant(false);
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase, q, sp.get("fonts"), desde, fins]);

  const cerca = (e?: React.FormEvent) => {
    e?.preventDefault();
    actualitzaUrl({ q: text.trim() || null });
  };

  const toggleFont = (f: FontCerca) => {
    const actuals = fontsUrl.length ? fontsUrl : disponibles;
    const nou = actuals.includes(f) ? actuals.filter((x) => x !== f) : [...actuals, f];
    actualitzaUrl({ fonts: nou.length === disponibles.length || !nou.length ? null : nou.join(",") });
  };

  const hits = (res?.hits ?? []).filter((h) => !filtreFont || h.font === filtreFont);
  const termes = q.split(/\s+/).filter((t) => t.length >= 3);
  const actives = new Set(fontsUrl.length ? fontsUrl : disponibles);

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        titleAs="h2"
        icon={<Search size={20} />}
        eyebrow="Cercador universal"
        title="Cerca a tot el municipi"
        subtitle="Plens, decrets d'alcaldia, Junta de Govern i compromisos en una sola consulta. Entén el significat, no només les paraules exactes."
      />

      <form onSubmit={cerca} className="rounded-[16px] border border-border bg-surface shadow-card p-12 sm:p-16 space-y-12" role="search">
        <div className="flex items-center gap-8">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Què vols trobar? P. ex. «pròrrogues de contractes de manteniment»"
              aria-label="Consulta"
              className="w-full h-[44px] pl-36 pr-36 rounded-small border border-border bg-white text-[14px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
              autoFocus
            />
            {text && (
              <button type="button" onClick={() => { setText(""); actualitzaUrl({ q: null }); input.current?.focus(); }} className="absolute right-10 top-1/2 -translate-y-1/2 p-4 text-text-tertiary hover:text-text-primary" aria-label="Esborra la consulta">
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="h-[44px] px-16 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover shadow-sm inline-flex items-center gap-6 disabled:opacity-60" disabled={!text.trim()}>
            {carregant ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} <span className="hidden sm:inline">Cerca</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          {disponibles.map((f) => {
            const Icon = ICONA[f];
            const on = actives.has(f);
            return (
              <button
                key={f}
                type="button"
                onClick={() => toggleFont(f)}
                aria-pressed={on}
                className={`inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${on ? CHIP[f] : "bg-white text-text-tertiary border-border hover:text-text-primary"}`}
              >
                <Icon size={12} aria-hidden /> {FONT_CERCA_INFO[f].plural}
              </button>
            );
          })}
          <button type="button" onClick={() => setMostraDates((v) => !v)} aria-expanded={mostraDates} className="ml-auto inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border border-border bg-white text-[12px] text-text-secondary hover:text-text-primary">
            <CalendarRange size={12} aria-hidden /> Dates{desde || fins ? " ·" : ""}
          </button>
        </div>
        {mostraDates && (
          <div className="flex flex-wrap items-end gap-10">
            <label className="text-[11px] font-semibold text-text-secondary space-y-3">
              <span className="block">Des de</span>
              <input type="date" value={desde} onChange={(e) => actualitzaUrl({ desde: e.target.value || null })} className="h-[32px] px-8 rounded-small border border-border text-[12px]" />
            </label>
            <label className="text-[11px] font-semibold text-text-secondary space-y-3">
              <span className="block">Fins a</span>
              <input type="date" value={fins} onChange={(e) => actualitzaUrl({ fins: e.target.value || null })} className="h-[32px] px-8 rounded-small border border-border text-[12px]" />
            </label>
            {(desde || fins) && (
              <button type="button" onClick={() => actualitzaUrl({ desde: null, fins: null })} className="h-[32px] text-[12px] text-brand font-semibold">
                Treu les dates
              </button>
            )}
          </div>
        )}
      </form>

      {error && (
        <p role="alert" className="rounded-card border border-red-200 bg-red-50 p-12 text-[13px] text-red-800">{error}</p>
      )}

      {!q && (
        <div className="rounded-[16px] border border-dashed border-border bg-surface/60 p-20 text-center space-y-10">
          <Sparkles size={20} className="mx-auto text-text-tertiary" aria-hidden />
          <p className="text-[13px] text-text-secondary">Prova alguna d&apos;aquestes cerques:</p>
          <div className="flex flex-wrap justify-center gap-6">
            {EXEMPLES.map((e) => (
              <button key={e} type="button" onClick={() => actualitzaUrl({ q: e })} className="h-[28px] px-10 rounded-pill border border-border bg-white text-[12px] text-text-primary hover:border-brand hover:text-brand">
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      {q && carregant && !res && (
        <div className="space-y-8" aria-busy="true" aria-label="Cercant">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[92px] rounded-card bg-slate-200/70 animate-pulse" />)}
        </div>
      )}

      {q && res && (
        <section aria-label="Resultats" className="space-y-10">
          <div className="flex flex-wrap items-center gap-6">
            <p className="text-[12px] text-text-secondary mr-6" aria-live="polite">
              <strong className="text-text-primary">{res.hits.length}</strong> resultats · {res.tookMs} ms{res.mode === "literal" ? " · només coincidències literals" : ""}
            </p>
            <button type="button" onClick={() => setFiltreFont(null)} aria-pressed={!filtreFont} className={`h-[24px] px-8 rounded-pill text-[11px] font-semibold border ${!filtreFont ? "bg-slate-800 text-white border-slate-800" : "bg-white text-text-secondary border-border"}`}>
              Tots
            </button>
            {FONTS_CERCA.filter((f) => res.perFont[f]).map((f) => (
              <button key={f} type="button" onClick={() => setFiltreFont(filtreFont === f ? null : f)} aria-pressed={filtreFont === f} className={`h-[24px] px-8 rounded-pill text-[11px] font-semibold border ${filtreFont === f ? CHIP[f] : "bg-white text-text-secondary border-border"}`}>
                {FONT_CERCA_INFO[f].plural} · {res.perFont[f]}
              </button>
            ))}
          </div>
          {hits.length === 0 ? (
            <p className="rounded-card border border-border bg-surface p-16 text-[13px] text-text-secondary">Cap resultat. Prova una altra formulació o amplia les fonts i les dates.</p>
          ) : (
            <ul className="space-y-8">
              {hits.map((h) => (
                <li key={`${h.font}:${h.id}`}>
                  <Resultat hit={h} basePath={basePath} termes={termes} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Resultat({ hit: h, basePath, termes }: { hit: HitUniversal; basePath: string; termes: string[] }) {
  const Icon = ICONA[h.font];
  const cat = h.font === "JUNTA" ? categoriaAcordInfo(h.categoria) : h.font === "DECRET" && h.categoria ? categoriaInfo(h.categoria) : null;
  return (
    <Link
      href={`${basePath}${h.ruta}`}
      className="group block rounded-card border border-border bg-surface p-12 sm:p-14 shadow-card hover:border-brand/40 hover:shadow-card-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <div className="flex flex-wrap items-center gap-6 mb-6">
        <span className={`inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill border ${CHIP[h.font]}`}>
          <Icon size={10} aria-hidden /> {FONT_CERCA_INFO[h.font].label}
        </span>
        {h.data && <span className="text-[11px] text-text-tertiary">{fmtData(h.data)}</span>}
        {h.referencia && <span className="text-[11px] text-text-tertiary">· {h.referencia}</span>}
        {cat && <span className="text-[10px] px-6 py-[1px] rounded-pill bg-slate-100 text-slate-700">{cat.label}</span>}
        {h.importTotal != null && h.importTotal > 0 && <span className="text-[11px] font-semibold text-text-primary">{fmtEur(h.importTotal)}</span>}
        {h.estat && (
          <span className={`text-[10px] font-semibold px-6 py-[1px] rounded-pill ${h.estat === "INCOMPLERT" ? "bg-rose-50 text-rose-700" : h.estat === "COMPLERT" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-700"}`}>
            {ESTAT_COMPROMIS[h.estat] ?? h.estat}
          </span>
        )}
        <span className="ml-auto text-[10px] text-text-tertiary" title={`Coincidència ${h.coincidencia}`}>{Math.round(h.score * 100)}%</span>
      </div>
      <p className="text-[13px] font-semibold text-text-primary leading-snug group-hover:text-brand line-clamp-2">{h.titol}</p>
      {(h.regidor || h.parlant || h.inici != null) && (
        <p className="mt-3 flex items-center gap-6 text-[11px] text-text-secondary">
          {h.regidor ? (
            <>
              <span className="w-[8px] h-[8px] rounded-full" style={{ background: h.regidor.color ?? "#94a3b8" }} aria-hidden />
              <span className="font-medium text-text-primary">{h.regidor.nom}</span>
              {h.regidor.grupNom && <span>· {h.regidor.grupNom}</span>}
            </>
          ) : h.parlant ? (
            <span>{h.parlant}</span>
          ) : null}
          {h.inici != null && (
            <span className="inline-flex items-center gap-3 text-brand font-medium">
              <Play size={10} aria-hidden /> {formatTemps(h.inici)}
            </span>
          )}
        </p>
      )}
      <p className="mt-6 text-[12px] text-text-secondary leading-relaxed line-clamp-3">
        <Ressaltat text={h.text} termes={termes} />
      </p>
    </Link>
  );
}
