"use client";

/**
 * Cerca Global dels plens (porta d'entrada de la pestanya «Plens»). Com la
 * cerca universal de Clio, amb dos modes:
 *  - Cerca ràpida: semàntica + literal, a mesura que s'escriu.
 *  - Cerca IA: pregunta en llengua natural, resposta redactada amb cites.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CornerDownLeft, Gavel, Loader2, Mic, ScrollText, Search, Sparkles, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useGrups, useGrupsIndex } from "../useGrups";
import { FiltresCercaBar } from "./FiltresCerca";
import { CercaRapidaResultats, LONGITUD_MINIMA } from "./CercaRapida";
import { CercaIAResultats } from "./CercaIA";
import { useCercaIA } from "./useCercaIA";
import { FILTRES_BUITS, desaMode, llegeixMode, nFiltresAvancats, type FiltresCerca, type ModeCerca } from "./model";

const EXEMPLES: Record<ModeCerca, string[]> = {
  rapida: ["habitatge", "pressupost municipal", "neteja viària", "festa major", "aparcament", "seguretat ciutadana"],
  ia: [
    "Què s'ha debatut sobre l'habitatge aquest darrer any?",
    "Quina posició ha defensat cada grup sobre els pressupostos?",
    "Quins compromisos ha pres el govern sobre la neteja dels carrers?",
  ],
};

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function CercaGlobal() {
  const { can } = useMunicipi();
  const potDecrets = can("decrets");
  const [mode, setMode] = useState<ModeCerca>("rapida");
  const [query, setQuery] = useState("");
  const [filtres, setFiltres] = useState<FiltresCerca>(FILTRES_BUITS);
  const q = useDebounced(query, 350);
  const inputRef = useRef<HTMLInputElement>(null);
  const ia = useCercaIA();
  const grupsQ = useGrups();
  const grupsIndex = useGrupsIndex(grupsQ.data);
  const grups = grupsQ.data ? grupsIndex : null;

  // El mode es recupera després de muntar (localStorage no existeix al servidor)
  useEffect(() => {
    setMode(llegeixMode());
    if (window.matchMedia?.("(min-width: 640px)").matches) inputRef.current?.focus();
  }, []);

  function canviaMode(m: ModeCerca) {
    setMode(m);
    desaMode(m);
    inputRef.current?.focus();
  }

  function pregunta(text = query) {
    if (!text.trim() || ia.estat === "cercant") return;
    ia.cerca(text, filtres);
  }

  function prova(exemple: string) {
    setQuery(exemple);
    if (mode === "ia") ia.cerca(exemple, filtres);
  }

  function novaCerca() {
    ia.reinicia();
    setQuery("");
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const filtresEfectius = useMemo(() => (potDecrets ? filtres : { ...filtres, tipus: filtres.tipus.filter((t) => t !== "decret") }), [filtres, potDecrets]);
  const hiHaFiltres = nFiltresAvancats(filtresEfectius) > 0 || filtresEfectius.tipus.length > 0;
  const qNet = q.trim();
  const cercantIA = ia.estat === "cercant";
  const iaDesfasada = mode === "ia" && ia.estat !== "inicial" && query.trim() !== ia.consulta;

  // Anunci per a lectors de pantalla dels passos i del final de la cerca IA
  const anunciIA =
    mode !== "ia" ? "" : cercantIA ? ia.pasMsg : ia.estat === "fet" ? `Resposta llesta amb ${ia.hits.length} ${ia.hits.length === 1 ? "font" : "fonts"}.` : ia.estat === "error" ? "La cerca IA ha fallat." : "";

  return (
    <div className="max-w-4xl space-y-14">
      <section aria-labelledby="cerca-global-titol" className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-20 space-y-12">
        <div className="flex flex-wrap items-start gap-x-16 gap-y-10">
          <div className="flex-1 min-w-[200px]">
            <h2 id="cerca-global-titol" className="text-[18px] font-bold text-text-primary leading-tight">
              Cerca als plens
            </h2>
            <p className="text-[13px] text-text-secondary mt-3 leading-relaxed">
              {mode === "ia"
                ? "Fes una pregunta i la IA en redactarà la resposta a partir del que s'ha dit als plens, amb les fonts."
                : "Troba què s'ha dit, qui ho ha dit i en quin moment, a totes les transcripcions."}
            </p>
          </div>
          <div className="inline-flex p-2 rounded-small bg-background border border-border shrink-0" role="radiogroup" aria-label="Mode de cerca">
            {([
              { id: "rapida", label: "Cerca ràpida", icon: Search },
              { id: "ia", label: "Cerca IA", icon: Sparkles },
            ] as const).map((m) => {
              const on = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => canviaMode(m.id)}
                  className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[6px] text-[12px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    on ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <m.icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "ia") pregunta();
          }}
          className="flex flex-col sm:flex-row gap-8"
        >
          <label className="relative flex-1 min-w-0 flex items-center">
            <span className="sr-only">{mode === "ia" ? "Pregunta sobre els plens" : "Cerca als plens"}</span>
            {mode === "ia" ? (
              <Sparkles size={17} className="absolute left-14 text-brand pointer-events-none" aria-hidden />
            ) : (
              <Search size={17} className="absolute left-14 text-text-tertiary pointer-events-none" aria-hidden />
            )}
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  e.preventDefault();
                  setQuery("");
                }
              }}
              enterKeyHint={mode === "ia" ? "send" : "search"}
              autoComplete="off"
              maxLength={500}
              placeholder={mode === "ia" ? "Què ha dit l'oposició sobre l'habitatge?" : "Cerca un tema, una paraula o una frase…"}
              className="w-full h-[48px] pl-40 pr-40 bg-surface border border-border rounded-card text-[15px] text-text-primary placeholder:text-text-tertiary outline-none transition-[border-color,box-shadow] hover:border-slate-300 focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Esborra la cerca"
                title="Esborra la cerca"
                className="absolute right-8 w-[32px] h-[32px] rounded-small flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-background"
              >
                <X size={15} aria-hidden />
              </button>
            )}
          </label>
          {mode === "ia" && (
            <button
              type="submit"
              disabled={!query.trim() || cercantIA}
              className="inline-flex items-center justify-center gap-6 h-[48px] px-18 rounded-card bg-brand text-white text-[14px] font-semibold shadow-sm hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2"
            >
              {cercantIA ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Sparkles size={15} aria-hidden />}
              {cercantIA ? "Cercant…" : "Pregunta"}
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-6">
          <span className="text-[11px] font-medium text-text-tertiary mr-2">Prova:</span>
          {EXEMPLES[mode].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => prova(ex)}
              disabled={cercantIA}
              className="inline-flex items-center min-h-[28px] px-10 py-4 rounded-pill border border-border bg-background text-[12px] text-text-secondary text-left hover:border-brand/30 hover:bg-brand-light hover:text-brand disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {ex}
            </button>
          ))}
        </div>
      </section>

      <FiltresCercaBar value={filtresEfectius} onChange={setFiltres} mode={mode} potDecrets={potDecrets} grups={grups} />

      <p className="sr-only" aria-live="polite" role="status">
        {anunciIA}
      </p>

      {mode === "rapida" ? (
        qNet.length >= LONGITUD_MINIMA ? (
          <CercaRapidaResultats q={qNet} filtres={filtresEfectius} grups={grups} hiHaFiltres={hiHaFiltres} onNetejaFiltres={() => setFiltres(FILTRES_BUITS)} />
        ) : (
          <EstatInicial mode="rapida" potDecrets={potDecrets} onIA={() => canviaMode("ia")} />
        )
      ) : (
        <div className="space-y-12">
          {iaDesfasada && !cercantIA && query.trim() && (
            <button
              type="button"
              onClick={() => pregunta()}
              className="w-full flex items-center gap-8 min-h-[36px] px-12 py-8 rounded-small border border-dashed border-brand/30 bg-brand-light/50 text-left text-[12px] text-brand hover:bg-brand-light transition-colors"
            >
              <CornerDownLeft size={13} className="shrink-0" aria-hidden />
              <span className="flex-1 min-w-0 truncate">
                Has canviat la pregunta. Prem Retorn per cercar «{query.trim()}»
              </span>
              <ArrowRight size={13} className="shrink-0" aria-hidden />
            </button>
          )}
          {ia.estat === "inicial" ? (
            <EstatInicial mode="ia" potDecrets={potDecrets} onIA={() => undefined} />
          ) : (
            <CercaIAResultats ia={ia} grups={grups} onReintenta={() => ia.cerca(ia.consulta, filtres)} onNova={novaCerca} />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Estat inicial ───────────────────────────────────────────────────────────

function EstatInicial({ mode, potDecrets, onIA }: { mode: ModeCerca; potDecrets: boolean; onIA: () => void }) {
  const items = [
    { icon: Mic, titol: "Transcripcions", text: "Què ha dit cada regidor/a i en quin moment. Obre el vídeo al segon exacte." },
    { icon: Gavel, titol: "Plens", text: "Títols, descripcions i ordres del dia de totes les sessions." },
    ...(potDecrets ? [{ icon: ScrollText, titol: "Decrets", text: "Resolucions d'alcaldia relacionades amb el tema." }] : []),
  ];
  return (
    <section aria-labelledby="cerca-inicial-titol" className="rounded-card border border-dashed border-border bg-surface/60 px-16 py-20 sm:px-24">
      <h3 id="cerca-inicial-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
        {mode === "ia" ? "Com funciona la Cerca IA" : "Què pots trobar"}
      </h3>
      {mode === "ia" ? (
        <ol className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-12">
          {[
            ["Entén la pregunta", "Identifica el tema, els grups o les persones que t'interessen."],
            ["Cerca als plens", "Recupera els fragments de transcripció més rellevants."],
            ["Redacta la resposta", "Resumeix què s'ha dit, amb cites numerades a cada font."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-10">
              <span className="w-[24px] h-[24px] rounded-full bg-brand-light text-brand text-[12px] font-bold flex items-center justify-center shrink-0 tabular-nums">{i + 1}</span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-text-primary">{t}</span>
                <span className="block text-[12px] text-text-secondary mt-2 leading-relaxed">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <ul className={`mt-12 grid grid-cols-1 gap-12 ${items.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            {items.map((it) => (
              <li key={it.titol} className="flex gap-10">
                <span className="w-[28px] h-[28px] rounded-small bg-background border border-border text-text-tertiary flex items-center justify-center shrink-0">
                  <it.icon size={14} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-text-primary">{it.titol}</span>
                  <span className="block text-[12px] text-text-secondary mt-2 leading-relaxed">{it.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-16 pt-12 border-t border-border text-[12px] text-text-secondary leading-relaxed">
            Troba també resultats per significat, encara que no continguin les paraules exactes. Si vols una resposta redactada,{" "}
            <button type="button" onClick={onIA} className="font-semibold text-brand hover:underline underline-offset-2 rounded-[4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand/40">
              prova la Cerca IA
            </button>
            .
          </p>
        </>
      )}
    </section>
  );
}
