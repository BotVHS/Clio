"use client";

/**
 * Cercador global de la pestanya de decrets (a dalt de tot): cerca semàntica
 * amb els embeddings dels decrets (model d'embeddings de Clio) + coincidències
 * literals. El botó «Pregunta a la IA» passa la mateixa consulta a la Cerca IA.
 */

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Info, Loader2, Search, Sparkles, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import type { RespostaCercaSemantica, ResultatSemantic } from "@/lib/municipi-decrets-semantica";
import { CategoriaBadge, formatDia } from "./ui";

export function CercadorDecrets({ onPreguntaIA }: { onPreguntaIA: (consulta: string) => void }) {
  const { slug, apiBase } = useMunicipi();
  const [text, setText] = useState("");
  const [consulta, setConsulta] = useState("");

  const { data, isFetching, error } = useQuery({
    queryKey: ["municipi-decrets-semantica", slug, consulta],
    queryFn: async () => {
      const res = await fetch(`${apiBase}/decrets/cerca-semantica?${new URLSearchParams({ q: consulta, limit: "15" })}`);
      const d = (await res.json().catch(() => ({}))) as RespostaCercaSemantica & { error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      return d;
    },
    enabled: consulta.length >= 2,
    staleTime: 60_000,
  });

  const valida = text.trim().length >= 2;
  const neteja = () => {
    setText("");
    setConsulta("");
  };

  return (
    <section aria-label="Cercador de decrets" className="rounded-card border border-border bg-surface shadow-card p-12 space-y-10">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (valida) setConsulta(text.trim());
        }}
        className="flex flex-col sm:flex-row gap-8"
      >
        <label className="relative flex-1 min-w-0">
          <span className="sr-only">Cerca als decrets per significat</span>
          <Search size={15} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value) setConsulta("");
            }}
            maxLength={300}
            placeholder="Cerca als decrets: «subvencions a entitats esportives», «Decret 123/2026»…"
            className="w-full h-[40px] rounded-small border border-border bg-background pl-36 pr-10 text-[13px] text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          />
        </label>
        <div className="flex gap-8">
          <ActionButton type="submit" disabled={!valida} loading={isFetching} className="flex-1 sm:flex-none h-[40px]">
            {!isFetching && <Search size={14} aria-hidden />} Cerca
          </ActionButton>
          <ActionButton
            variant="secondary"
            disabled={!valida}
            onClick={() => onPreguntaIA(text.trim())}
            className="flex-1 sm:flex-none h-[40px]"
            title="Respon la pregunta amb el model d'IA: recomptes, imports, tendències i resposta redactada"
          >
            <Sparkles size={14} className="text-brand" aria-hidden /> Pregunta a la IA
          </ActionButton>
        </div>
      </form>

      {consulta && (
        <div className="space-y-8" aria-live="polite">
          <div className="flex items-center gap-8 text-[12px] text-text-secondary">
            <span className="flex-1 min-w-0 truncate">
              {isFetching && !data ? (
                <span className="inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" aria-hidden /> Cercant…</span>
              ) : data ? (
                <>
                  {data.items.length} {data.items.length === 1 ? "resultat" : "resultats"} per a «{consulta}»
                  {data.mode === "text" && " · només per text (el model d'embeddings no respon)"}
                </>
              ) : null}
            </span>
            <button type="button" onClick={neteja} className="inline-flex items-center gap-4 font-medium text-text-secondary hover:text-text-primary">
              <X size={12} aria-hidden /> Tanca
            </button>
          </div>

          {error && <p role="alert" className="text-[12px] text-red-700">{error instanceof Error ? error.message : "No s'ha pogut cercar"}</p>}

          {data && data.items.length > 0 && (
            <ul className="divide-y divide-border rounded-small border border-border max-h-[420px] overflow-y-auto">
              {data.items.map((d) => <Resultat key={d.id} d={d} />)}
            </ul>
          )}

          {data && data.items.length === 0 && (
            <p className="text-[12px] text-text-secondary">
              Cap decret s&apos;hi assembla prou. Prova d&apos;escriure-ho d&apos;una altra manera o{" "}
              <button type="button" onClick={() => onPreguntaIA(consulta)} className="font-medium text-brand hover:underline">pregunta-ho a la IA</button>.
            </p>
          )}

          {data && data.senseEmbedding > 0 && (
            <p className="flex items-start gap-6 text-[11px] text-text-tertiary">
              <Info size={12} className="shrink-0 mt-[1px]" aria-hidden />
              {data.senseEmbedding.toLocaleString("ca-ES")} de {data.total.toLocaleString("ca-ES")} decrets encara no tenen embedding i només surten si el text coincideix
              (es generen sols en importar; per als antics, «Importa i IA» → Embeddings pendents).
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Resultat({ d }: { d: ResultatSemantic }) {
  const { basePath } = useMunicipi();
  const pct = d.sim != null ? Math.round(Math.max(0, Math.min(1, d.sim)) * 100) : null;
  return (
    <li>
      <Link href={`${basePath}/decrets/${d.id}`} className="group flex items-center gap-10 px-10 py-8 hover:bg-background transition-colors">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 flex-wrap">
            <CategoriaBadge categoria={d.categoria} size="sm" />
            {d.numero && <span className="text-[11px] font-semibold text-text-secondary tabular-nums">{d.numero}</span>}
            <time className="text-[11px] text-text-tertiary tabular-nums" dateTime={String(d.data)}>{formatDia(d.data)}</time>
          </div>
          <p className="text-[13px] font-medium text-text-primary group-hover:text-brand truncate mt-2">{d.titol}</p>
          {d.resum && <p className="text-[12px] text-text-secondary line-clamp-1">{d.resum}</p>}
        </div>
        <span className="shrink-0 flex flex-col items-end gap-2 text-[10px] text-text-tertiary tabular-nums">
          {pct != null && <span title="Similitud semàntica amb la consulta">{pct}%</span>}
          {d.literal && <span className="px-4 rounded-[4px] border border-border">text</span>}
        </span>
        <ChevronRight size={14} className="text-text-tertiary group-hover:text-brand shrink-0" aria-hidden />
      </Link>
    </li>
  );
}
