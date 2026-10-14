"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, FileCheck2, Image as ImageIcon } from "lucide-react";
import { DIAD_RUTES, type ActesResposta, type EstatActa } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { ambParams, diadFetch } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_ACTA } from "../etiquetes";
import { fmtNum, fmtPct, pct, plural, tempsRelatiu } from "../format";
import { SelectorMunicipi } from "../selectors";
import { BarraSegmentada, CapcaleraPagina, EsqueletLlista, EstatBuit, EstatError, Segmentat, SensePermis, StatusPill, useAra } from "../ui";

type Grup = "revisio" | "lectura" | "validades" | "rebutjades" | "totes";
const ESTATS: Record<Grup, EstatActa[]> = {
  revisio: ["AMB_DISCREPANCIES", "PENDENT_REVISIO"],
  lectura: ["PENDENT_IA", "PROCESSANT_IA"],
  validades: ["VALIDADA"],
  rebutjades: ["REBUTJADA"],
  totes: [],
};

export function CuaActes() {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const ara = useAra(30_000);
  const [grup, setGrup] = useState<Grup>("revisio");
  const [municipi, setMunicipi] = useState<string | null>(null);
  const params = { estat: ESTATS[grup].join(","), municipiIne: municipi };
  const q = useInfiniteQuery({
    queryKey: claus(eleccioId).actes(params),
    queryFn: ({ pageParam }) => diadFetch<ActesResposta>(ambParams(DIAD_RUTES.actes(eleccioId), { ...params, limit: 100, cursor: pageParam })),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.seguent,
    refetchInterval: 10_000,
    enabled: can("diad.actes"),
  });
  if (!can("diad.actes")) return <SensePermis text="Cal el permís «Actes i recomptes»." />;
  const resum = q.data?.pages[0]?.resum;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;
  const enRevisio = resum ? resum.PENDENT_REVISIO + resum.AMB_DISCREPANCIES : null;
  const enLectura = resum ? resum.PENDENT_IA + resum.PROCESSANT_IA : null;
  const fase = !resum
    ? ""
    : resum.mesesAmbActa === 0
      ? "Encara no ha arribat cap acta."
      : pct(resum.mesesAmbActa, resum.meses) < 50
        ? `L'escrutini està començant: el ${fmtPct(pct(resum.mesesAmbActa, resum.meses), 0)} de les meses ja han enviat l'acta.`
        : pct(resum.mesesAmbActa, resum.meses) < 95
          ? `Escrutini avançat: falten ${fmtNum(resum.meses - resum.mesesAmbActa)} meses per enviar l'acta.`
          : "Gairebé totes les meses han enviat l'acta.";

  return (
    <div className="space-y-16">
      <CapcaleraPagina titol="Actes d'escrutini" icona={FileCheck2} descripcio="Les actes es llegeixen automàticament, però mai es validen soles: una persona les revisa. Les que tenen discrepàncies necessiten una segona validació independent." />

      {resum && (
        <div className="bg-surface border border-border rounded-card shadow-card p-14 space-y-8" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-8">
            <p className="text-[14px] text-text-primary">
              <strong className="tabular-nums">{fmtNum(resum.mesesAmbActa)}</strong> de <strong className="tabular-nums">{fmtNum(resum.meses)}</strong> meses amb acta
            </p>
            <p className="text-[20px] font-bold tabular-nums">{fmtPct(pct(resum.mesesAmbActa, resum.meses), 0)}</p>
          </div>
          <BarraSegmentada
            etiqueta="Estat de les actes"
            total={Math.max(1, resum.meses)}
            alcada="h-[10px]"
            textValor={`${resum.mesesAmbActa} actes rebudes de ${resum.meses}; ${resum.VALIDADA} validades`}
            segments={[
              { valor: resum.VALIDADA, to: "ok", nom: "Validades" },
              { valor: resum.AMB_DISCREPANCIES, to: "error", nom: "Amb discrepàncies" },
              { valor: resum.PENDENT_REVISIO, to: "avis", nom: "Pendents de revisió" },
              { valor: enLectura ?? 0, to: "curs", nom: "En lectura" },
            ]}
          />
          <p className="text-[12px] text-text-secondary">{fase}</p>
        </div>
      )}

      <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
        <div className="overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0">
          <Segmentat<Grup>
            etiqueta="Estat"
            valor={grup}
            onChange={setGrup}
            opcions={[
              { valor: "revisio", text: "Cua de revisió", comptador: enRevisio },
              { valor: "lectura", text: "Llegint", comptador: enLectura },
              { valor: "validades", text: "Validades", comptador: resum?.VALIDADA ?? null },
              { valor: "rebutjades", text: "Rebutjades", comptador: resum?.REBUTJADA ?? null },
              { valor: "totes", text: "Totes" },
            ]}
          />
        </div>
        <div className="w-full lg:w-[320px]">
          <p id="f-act-mun" className="text-[12px] font-semibold text-text-primary mb-4">
            Municipi
          </p>
          <SelectorMunicipi valor={municipi} onChange={setMunicipi} describedBy="f-act-mun" etiqueta="Filtra per municipi" />
        </div>
      </div>

      {q.isLoading ? (
        <EsqueletLlista files={6} etiqueta="Carregant actes…" />
      ) : q.isError && !q.data ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EstatBuit icona={FileCheck2} titol={grup === "revisio" ? "No hi ha cap acta pendent de revisió" : "Cap acta en aquest estat"} text={grup === "revisio" ? "Quan arribin actes amb dades per revisar, apareixeran aquí." : undefined} />
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          <p className="px-14 py-8 text-[12px] text-text-secondary border-b border-border">{items.length < total ? `Mostrant ${fmtNum(items.length)} de ${fmtNum(total)}` : plural(total, "acta", "actes")}</p>
          <ul className="divide-y divide-border">
            {items.map((a) => (
              <li key={a.id}>
                <Link href={`/dia-d/${eleccioId}/actes/${a.id}`} className="flex items-center gap-12 px-14 py-10 hover:bg-background min-h-[56px]">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-text-primary tabular-nums whitespace-nowrap">Mesa {a.mesaCodi}</p>
                    <p className="text-[12px] text-text-secondary">
                      {nomMunicipi(a.municipiIne)}
                      {a.colegiNom ? ` · ${a.colegiNom}` : ""} · rebuda {tempsRelatiu(a.createdAt, ara)}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-8 text-[12px] text-text-secondary">
                      <span className="inline-flex items-center gap-4">
                        <ImageIcon size={12} aria-hidden="true" /> {plural(a.fitxers, "foto", "fotos")}
                      </span>
                      {a.problemes > 0 && (
                        <span className="inline-flex items-center gap-4 text-red-700 font-semibold">
                          <AlertTriangle size={12} aria-hidden="true" /> {plural(a.problemes, "problema", "problemes")}
                        </span>
                      )}
                      {a.validacions > 0 && a.estat !== "VALIDADA" && <span>{a.validacions} de 2 validacions</span>}
                      {a.iaError && <span className="text-amber-800">Lectura automàtica fallida</span>}
                    </div>
                  </div>
                  <StatusPill to={TO_ACTA[a.estat]}>{E.estatActa[a.estat]}</StatusPill>
                  <ChevronRight size={16} className="text-text-tertiary shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {q.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
            Carrega&apos;n més
          </Button>
        </div>
      )}
    </div>
  );
}
