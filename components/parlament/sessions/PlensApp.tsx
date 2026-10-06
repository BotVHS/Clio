"use client";

/**
 * Plens: properes sessions plenàries convocades i historial de sessions del
 * Ple (celebrades, convocades i suspeses) amb paginació i filtre d'estat.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Landmark } from "lucide-react";
import { useParlament } from "../ParlamentContext";
import { ErrorState, FilterBar, FilterSelect, IconButton, PageHeader, ResultCount, SectionCard, SkeletonRows } from "../ui";
import { SessioCard, SessionsHistory } from "../ui/viz";
import { sessioAEvent, sessioAHistorial, useSessions } from "./dades";

export function PlensApp() {
  const { apiBase, basePath } = useParlament();
  const router = useRouter();
  const sp = useSearchParams();
  const pagina = Math.max(1, parseInt(sp.get("pagina") ?? "1", 10) || 1);
  const estat = sp.get("estat") ?? "";
  const q = useSessions(apiBase, { ambit: "ple", estat: estat || null, pagina });

  const setParam = (canvis: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(canvis)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    if (!("pagina" in canvis)) p.delete("pagina");
    router.replace(`${basePath}/plens${p.toString() ? `?${p}` : ""}`, { scroll: false });
  };

  const d = q.data;
  const pagines = d ? Math.max(1, Math.ceil(d.total / d.perPagina)) : 1;

  return (
    <div className="max-w-[1100px] space-y-16">
      <PageHeader
        title="Plens"
        icon={<Landmark size={20} />}
        subtitle="Sessions plenàries: ordre del dia, acords i resultats, Diari de Sessions, transcripcions i vídeo amb les intervencions."
      />
      {q.isError ? (
        <ErrorState title="No s'han pogut carregar els plens" message={(q.error as Error)?.message} onRetry={() => q.refetch()} />
      ) : (
        <>
          {d && d.properes.length > 0 && pagina === 1 && !estat && (
            <section aria-labelledby="properes-plens" className="space-y-8">
              <h2 id="properes-plens" className="text-[15px] font-semibold text-text-primary">Properes sessions</h2>
              <div className="grid gap-8 sm:grid-cols-2">
                {d.properes.map((s) => (
                  <SessioCard key={s.id} e={{ ...sessioAEvent(s, basePath), titol: `${s.organNom} · ${new Date(s.data).toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Madrid" })}` }} grupPropi={d.grupPropi} onOpen={(e) => e.href && router.push(e.href)} />
                ))}
              </div>
            </section>
          )}
          <SectionCard
            title="Sessions del Ple"
            padded
            actions={
              <FilterBar>
                <FilterSelect label="Estat" value={estat} onChange={(v) => setParam({ estat: v })} active={!!estat}>
                  <option value="">Tots els estats</option>
                  <option value="CELEBRADA">Celebrades</option>
                  <option value="CONVOCADA">Convocades</option>
                  <option value="SUSPESA">Suspeses</option>
                </FilterSelect>
                {d && <ResultCount shown={d.sessions.length} total={d.total} noun="sessions" />}
              </FilterBar>
            }
            footer={
              pagines > 1 ? (
                <div className="flex items-center gap-8">
                  <IconButton label="Pàgina anterior" onClick={() => setParam({ pagina: String(pagina - 1) })} disabled={pagina <= 1}>
                    <ChevronLeft size={15} />
                  </IconButton>
                  <span className="text-[12px] text-text-secondary tabular-nums">
                    Pàgina {pagina} de {pagines}
                  </span>
                  <IconButton label="Pàgina següent" onClick={() => setParam({ pagina: String(pagina + 1) })} disabled={pagina >= pagines}>
                    <ChevronRight size={15} />
                  </IconButton>
                </div>
              ) : undefined
            }
          >
            {q.isLoading || !d ? (
              <SkeletonRows rows={6} avatar={false} />
            ) : (
              <SessionsHistory sessions={d.sessions.map((s) => sessioAHistorial(s, basePath))} grupPropi={d.grupPropi} />
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
