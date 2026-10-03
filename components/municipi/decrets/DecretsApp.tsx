"use client";

/**
 * Pestanya «Decrets d'Alcaldia»: cercador semàntic global a dalt (amb el botó
 * per passar la consulta a la Cerca IA) i, a sota, Tauler (agregacions de l'anàlisi IA),
 * Decrets (llista filtrable), Cerca IA (preguntes en llenguatge natural) i
 * Importació + processament IA (model propi a RunPod).
 * La subpestanya activa es desa a l'URL (?vista=).
 */

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BarChart3, FileUp, ListFilter, ScrollText, Sparkles } from "lucide-react";
import { HeroCard } from "@/components/municipi/tauler/ui";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useDecretsIaProgres } from "@/lib/hooks";
import type { FiltresDecretsLlista } from "@/lib/types";
import { TaulerDecrets } from "./TaulerDecrets";
import { LlistaDecrets } from "./LlistaDecrets";
import { CercaIADecrets } from "./CercaIADecrets";
import { ImportIA } from "./ImportIA";
import { CercadorDecrets } from "./CercadorDecrets";

type Vista = "tauler" | "llista" | "cerca" | "importa";

const VISTES: { id: Vista; label: string; icon: typeof BarChart3; edit?: boolean }[] = [
  { id: "tauler", label: "Tauler", icon: BarChart3 },
  { id: "llista", label: "Decrets", icon: ListFilter },
  { id: "cerca", label: "Cerca IA", icon: Sparkles },
  { id: "importa", label: "Importa i IA", icon: FileUp, edit: true },
];

export function DecretsApp() {
  const { slug, nom, can } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const potEditar = can("decrets", "EDIT");
  const vistes = VISTES.filter((v) => !v.edit || potEditar);
  const demanada = params.get("vista") as Vista | null;
  const vista: Vista = demanada && vistes.some((v) => v.id === demanada) ? demanada : "tauler";
  const [filtres, setFiltres] = useState<FiltresDecretsLlista>({});
  const { data: progres } = useDecretsIaProgres(slug);
  const [preguntaIA, setPreguntaIA] = useState<{ text: string; n: number } | null>(null);

  const canvia = useCallback(
    (v: Vista) => {
      const p = new URLSearchParams(params.toString());
      if (v === "tauler") p.delete("vista");
      else p.set("vista", v);
      const qs = p.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [params, pathname, router]
  );

  /** Des del tauler: obre la llista amb un filtre (categoria, alertes...) */
  const filtra = useCallback(
    (f: FiltresDecretsLlista) => {
      setFiltres(f);
      canvia("llista");
    },
    [canvia]
  );

  /** Des del cercador global: obre la Cerca IA amb la consulta */
  const preguntaALaIA = useCallback(
    (text: string) => {
      setPreguntaIA((p) => ({ text, n: (p?.n ?? 0) + 1 }));
      canvia("cerca");
    },
    [canvia]
  );

  // En sortir de la Cerca IA, la pregunta ja s'ha fet: no es repeteix en tornar-hi
  useEffect(() => {
    if (vista !== "cerca") setPreguntaIA(null);
  }, [vista]);

  const enCua = progres ? progres.perEstat.PENDENT + progres.perEstat.PROCESSANT : 0;

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        icon={<ScrollText size={20} />}
        titleAs="h2"
        title="Decrets d'Alcaldia"
        subtitle={
          <>
            {nom} · Fiscalització amb IA{progres?.model ? <> · model {progres.model.split("/").pop()}</> : null}
          </>
        }
        right={
          progres ? (
            <div className="hidden sm:flex items-center gap-20">
              <div className="flex flex-col items-end">
                <span className="text-[26px] font-bold text-white leading-none tabular-nums">{progres.total.toLocaleString("ca-ES")}</span>
                <span className="text-[10px] text-white/70 uppercase tracking-wider mt-4">Decrets</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[26px] font-bold text-white leading-none tabular-nums">{progres.perEstat.COMPLETAT.toLocaleString("ca-ES")}</span>
                <span className="text-[10px] text-white/70 uppercase tracking-wider mt-4">Analitzats</span>
              </div>
            </div>
          ) : undefined
        }
      />

      <CercadorDecrets onPreguntaIA={preguntaALaIA} />

      <nav aria-label="Seccions dels decrets" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
        <div role="tablist" className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
          {vistes.map(({ id, label, icon: Icon }) => {
            const on = vista === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => canvia(id)}
                className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
                }`}
              >
                <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                {label}
                {id === "importa" && enCua > 0 && (
                  <span className="ml-2 text-[10px] font-bold tabular-nums px-6 rounded-pill bg-brand text-white">{enCua}</span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <div role="tabpanel">
        {vista === "tauler" && <TaulerDecrets onFiltra={filtra} onImporta={potEditar ? () => canvia("importa") : undefined} />}
        {vista === "llista" && <LlistaDecrets filtres={filtres} onFiltres={setFiltres} />}
        {vista === "cerca" && <CercaIADecrets consultaInicial={preguntaIA} />}
        {vista === "importa" && potEditar && <ImportIA />}
      </div>
    </div>
  );
}
