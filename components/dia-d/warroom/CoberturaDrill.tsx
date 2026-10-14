"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LayoutGrid, List, Map as MapIcon, Star } from "lucide-react";
import { DIAD_RUTES, type CoberturaCoordResposta, type EstatCobertura, type WarRoomResposta } from "@/lib/diad-contracte";
import { ambEleccio, diadFetch } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { BARRA_TO, E, TO_ACTA, TO_COBERTURA, toPercentatge } from "../etiquetes";
import { fmtHora, fmtNum, fmtPct } from "../format";
import { BarraSegmentada, EsqueletLlista, EstatBuit, EstatError, Panell, Segmentat, StatusPill } from "../ui";
import { ordenaPitjorPrimer, reagrupa, totalCobertura, type FilaCobertura } from "./drill";

interface Cami {
  vegueria?: string;
  comarca?: string;
  municipi?: string;
  colegi?: string;
}

export function CoberturaDrill({ wr }: { wr: WarRoomResposta }) {
  const { eleccioId, municipi: infoMunicipi, nomVegueria, nomComarca, nomMunicipi } = useDiaD();
  const [cami, setCami] = useState<Cami>({});
  const [vista, setVista] = useState<"llista" | "graella">("llista");

  const files: FilaCobertura[] = useMemo(() => {
    const mun = wr.coberturaPerMunicipi;
    if (!cami.vegueria) return ordenaPitjorPrimer(wr.coberturaPerVegueria.map((v) => ({ ...v, etiqueta: v.etiqueta || nomVegueria(v.ref) })));
    if (!cami.comarca)
      return reagrupa(
        mun,
        (ine) => {
          const m = infoMunicipi(ine);
          return m && m.vegueriaCodi === cami.vegueria ? m.comarcaCodi : null;
        },
        "COMARCA",
        nomComarca
      );
    if (!cami.municipi)
      return ordenaPitjorPrimer(
        mun
          .filter((f) => {
            const m = infoMunicipi(f.ref);
            return m && m.comarcaCodi === cami.comarca && m.vegueriaCodi === cami.vegueria;
          })
          .map((f) => ({ ...f, etiqueta: f.etiqueta || nomMunicipi(f.ref) }))
      );
    return [];
  }, [wr, cami, infoMunicipi, nomVegueria, nomComarca, nomMunicipi]);

  const qCol = useQuery({
    queryKey: claus(eleccioId).coberturaCoord,
    queryFn: () => diadFetch<CoberturaCoordResposta>(ambEleccio(DIAD_RUTES.public.coordCobertura, eleccioId)),
    enabled: !!cami.municipi,
    refetchInterval: 15_000,
  });
  const colegis = useMemo(() => (qCol.data?.colegis ?? []).filter((c) => c.municipiIne === cami.municipi), [qCol.data, cami.municipi]);
  const colegi = colegis.find((c) => c.id === cami.colegi);

  const molles: { text: string; cami: Cami }[] = [{ text: "Catalunya", cami: {} }];
  if (cami.vegueria) molles.push({ text: nomVegueria(cami.vegueria), cami: { vegueria: cami.vegueria } });
  if (cami.comarca) molles.push({ text: nomComarca(cami.comarca), cami: { vegueria: cami.vegueria, comarca: cami.comarca } });
  if (cami.municipi) molles.push({ text: nomMunicipi(cami.municipi), cami: { ...cami, colegi: undefined } });
  if (colegi) molles.push({ text: colegi.nom, cami });

  const baixa = (f: FilaCobertura) => {
    if (!cami.vegueria) setCami({ vegueria: f.ref });
    else if (!cami.comarca) setCami({ vegueria: cami.vegueria, comarca: f.ref });
    else setCami({ ...cami, municipi: f.ref });
  };
  const total = totalCobertura(files);

  return (
    <Panell
      titol="Cobertura per territori"
      icona={MapIcon}
      accions={
        cami.municipi && !cami.colegi ? (
          <Segmentat<"llista" | "graella">
            etiqueta="Vista"
            mida="sm"
            valor={vista}
            onChange={setVista}
            opcions={[
              { valor: "llista", text: <List size={13} aria-label="Llista" /> },
              { valor: "graella", text: <LayoutGrid size={13} aria-label="Graella de meses" /> },
            ]}
          />
        ) : undefined
      }
      padding="p-0"
    >
      <nav aria-label="Nivell territorial" className="px-16 py-8 border-b border-border bg-background">
        <ol className="flex flex-wrap items-center gap-4 text-[12px]">
          {molles.map((m, i) => (
            <li key={i} className="inline-flex items-center gap-4">
              {i > 0 && <ChevronRight size={12} className="text-text-tertiary" aria-hidden="true" />}
              {i === molles.length - 1 ? (
                <span aria-current="page" className="font-semibold text-text-primary">
                  {m.text}
                </span>
              ) : (
                <button type="button" onClick={() => setCami(m.cami)} className="text-brand hover:underline font-medium">
                  {m.text}
                </button>
              )}
            </li>
          ))}
        </ol>
      </nav>

      {!cami.municipi ? (
        files.length === 0 ? (
          <EstatBuit compacte icona={MapIcon} titol="Encara no hi ha meses en aquest àmbit" text="Importa col·legis i meses a la preparació." />
        ) : (
          <TaulaAgregats files={files} total={total} onBaixa={baixa} nivellFills={!cami.vegueria ? "Vegueria" : !cami.comarca ? "Comarca" : "Municipi"} />
        )
      ) : qCol.isLoading ? (
        <div className="p-16">
          <EsqueletLlista files={4} alcada="h-[44px]" etiqueta="Carregant col·legis…" />
        </div>
      ) : qCol.isError ? (
        <div className="p-16">
          <EstatError error={qCol.error} onRetry={() => qCol.refetch()} compacte />
        </div>
      ) : colegi ? (
        <MesesColegi colegi={colegi} />
      ) : colegis.length === 0 ? (
        <EstatBuit compacte titol="Aquest municipi no té col·legis carregats" />
      ) : vista === "graella" ? (
        <Graella colegis={colegis} onColegi={(id) => setCami({ ...cami, colegi: id })} />
      ) : (
        <ul className="divide-y divide-border">
          {colegis.map((c) => {
            const r = recompte(c.meses.map((m) => m.estat));
            const amb = c.meses.length - r.SENSE_INTERVENTOR;
            const p = c.meses.length ? (amb / c.meses.length) * 100 : 0;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setCami({ ...cami, colegi: c.id })} className="w-full flex items-center gap-12 px-16 py-10 text-left hover:bg-background min-h-[48px]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-text-primary">{c.nom}</span>
                    <span className="block text-[12px] text-text-secondary tabular-nums">
                      {fmtNum(amb)}/{fmtNum(c.meses.length)} amb interventor · {r.COBERTA === 1 ? "1 present" : `${fmtNum(r.COBERTA)} presents`}
                      {c.meses.some((m) => m.incidenciesObertes) ? ` · ${c.meses.reduce((s, m) => s + m.incidenciesObertes, 0)} incidències obertes` : ""}
                    </span>
                  </span>
                  <span className="w-[120px] hidden sm:block">
                    <SegmentsEstats r={r} total={c.meses.length} etiqueta={`Cobertura de ${c.nom}`} />
                  </span>
                  <span className={`text-[13px] font-bold tabular-nums w-[56px] text-right ${p < 60 ? "text-red-700" : p < 90 ? "text-amber-800" : "text-emerald-800"}`}>{fmtPct(p, 0)}</span>
                  <ChevronRight size={14} className="text-text-tertiary" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panell>
  );
}

function recompte(estats: EstatCobertura[]) {
  const r: Record<EstatCobertura, number> = { COBERTA: 0, ASSIGNADA: 0, ABSENT: 0, SENSE_INTERVENTOR: 0 };
  for (const e of estats) r[e]++;
  return r;
}

function SegmentsEstats({ r, total, etiqueta }: { r: Record<EstatCobertura, number>; total: number; etiqueta: string }) {
  return (
    <BarraSegmentada
      etiqueta={etiqueta}
      total={Math.max(1, total)}
      textValor={`${r.COBERTA} presents, ${r.ASSIGNADA} assignades sense check-in, ${r.ABSENT} absents, ${r.SENSE_INTERVENTOR} sense interventor`}
      alcada="h-[8px]"
      segments={[
        { valor: r.COBERTA, to: "ok", nom: "Presents" },
        { valor: r.ASSIGNADA, to: "curs", nom: "Assignades" },
        { valor: r.ABSENT, to: "error", nom: "Absents" },
        { valor: r.SENSE_INTERVENTOR, to: "avis", nom: "Sense interventor" },
      ]}
    />
  );
}

function TaulaAgregats({ files, total, onBaixa, nivellFills }: { files: FilaCobertura[]; total: ReturnType<typeof totalCobertura>; onBaixa: (f: FilaCobertura) => void; nivellFills: string }) {
  const segments = (f: { cobertes: number; assignades: number; senseInterventor: number; meses: number }) => [
    { valor: f.cobertes, to: "ok" as const, nom: "Presents" },
    { valor: f.assignades - f.cobertes, to: "curs" as const, nom: "Assignades sense check-in" },
    { valor: f.senseInterventor, to: "avis" as const, nom: "Sense interventor" },
  ];
  return (
    <>
      <table className="hidden md:table w-full text-[13px]">
        <caption className="sr-only">Cobertura per {nivellFills.toLowerCase()}, pitjor primer</caption>
        <thead>
          <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary">
            <th scope="col" className="px-16 py-8 font-semibold">{nivellFills}</th>
            <th scope="col" className="px-8 py-8 font-semibold text-right">Meses</th>
            <th scope="col" className="px-8 py-8 font-semibold w-[30%]">Cobertura</th>
            <th scope="col" className="px-8 py-8 font-semibold text-right">Sense interv.</th>
            <th scope="col" className="px-16 py-8 font-semibold text-right">Presents</th>
          </tr>
        </thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.ref} className="border-t border-border h-[44px] hover:bg-background cursor-pointer" onClick={() => onBaixa(f)}>
              <th scope="row" className="px-16 text-left font-medium">
                <button type="button" onClick={(e) => (e.stopPropagation(), onBaixa(f))} className="text-text-primary hover:text-brand hover:underline text-left">
                  {f.etiqueta}
                </button>
              </th>
              <td className="px-8 text-right tabular-nums">{fmtNum(f.meses)}</td>
              <td className="px-8">
                <span className="flex items-center gap-8">
                  <BarraSegmentada etiqueta={`Cobertura de ${f.etiqueta}`} total={Math.max(1, f.meses)} textValor={`${fmtPct(f.percentatge)} amb interventor`} segments={segments(f)} />
                  <span className={`w-[52px] text-right font-semibold tabular-nums ${toPercentatge(f.percentatge) === "ok" ? "text-emerald-800" : toPercentatge(f.percentatge) === "avis" ? "text-amber-800" : "text-red-700"}`}>
                    {fmtPct(f.percentatge, 0)}
                  </span>
                </span>
              </td>
              <td className="px-8 text-right tabular-nums">
                {f.senseInterventor > 0 ? <span className="font-semibold text-amber-800">{fmtNum(f.senseInterventor)}</span> : "0"}
                {f.prioritariesSenseInterventor > 0 && <span className="ml-4 text-[11px] text-red-700">({f.prioritariesSenseInterventor} prior.)</span>}
              </td>
              <td className="px-16 text-right tabular-nums text-text-secondary">{fmtNum(f.cobertes)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border bg-background">
            <th scope="row" className="px-16 py-8 text-left font-semibold">Total</th>
            <td className="px-8 text-right tabular-nums font-semibold">{fmtNum(total.meses)}</td>
            <td className="px-8 font-semibold tabular-nums">{fmtPct(total.percentatge)}</td>
            <td className="px-8 text-right tabular-nums font-semibold">{fmtNum(total.senseInterventor)}</td>
            <td className="px-16 text-right tabular-nums font-semibold">{fmtNum(total.cobertes)}</td>
          </tr>
        </tfoot>
      </table>
      <ul className="md:hidden divide-y divide-border">
        {files.map((f) => (
          <li key={f.ref}>
            <button type="button" onClick={() => onBaixa(f)} className="w-full px-14 py-10 text-left hover:bg-background min-h-[56px]">
              <span className="flex items-center justify-between gap-8">
                <span className="text-[13px] font-semibold text-text-primary">{f.etiqueta}</span>
                <span className="text-[13px] font-bold tabular-nums">{fmtPct(f.percentatge, 0)}</span>
              </span>
              <span className="block mt-4">
                <BarraSegmentada etiqueta={`Cobertura de ${f.etiqueta}`} total={Math.max(1, f.meses)} textValor={`${fmtPct(f.percentatge)} amb interventor`} segments={segments(f)} />
              </span>
              <span className="block mt-4 text-[12px] text-text-secondary tabular-nums">
                {fmtNum(f.meses)} meses · {fmtNum(f.senseInterventor)} sense interventor
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Graella({ colegis, onColegi }: { colegis: CoberturaCoordResposta["colegis"]; onColegi: (id: string) => void }) {
  return (
    <div className="p-16 space-y-12">
      <ul className="flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary" aria-label="Llegenda">
        {(["COBERTA", "ASSIGNADA", "ABSENT", "SENSE_INTERVENTOR"] as EstatCobertura[]).map((s) => (
          <li key={s} className="inline-flex items-center gap-4">
            <span className={`w-[10px] h-[10px] rounded-[3px] ${BARRA_TO[TO_COBERTURA[s]]}`} aria-hidden="true" />
            {E.estatCobertura[s]}
          </li>
        ))}
      </ul>
      {colegis.map((c) => (
        <div key={c.id}>
          <button type="button" onClick={() => onColegi(c.id)} className="text-[12px] font-semibold text-text-primary hover:text-brand hover:underline">
            {c.nom}
          </button>
          <ul className="mt-4 flex flex-wrap gap-4">
            {c.meses.map((m) => (
              <li key={m.id}>
                <span
                  role="img"
                  aria-label={`Mesa ${m.codi}: ${E.estatCobertura[m.estat].toLowerCase()}${m.incidenciesObertes ? `, ${m.incidenciesObertes} incidències obertes` : ""}`}
                  title={`Mesa ${m.codi} · ${E.estatCobertura[m.estat]}`}
                  className={`relative block w-[28px] h-[28px] rounded-small ${BARRA_TO[TO_COBERTURA[m.estat]]} ${m.prioritaria ? "ring-2 ring-text-primary ring-offset-1" : ""}`}
                >
                  {m.incidenciesObertes > 0 && <span className="absolute -top-[3px] -right-[3px] w-[10px] h-[10px] rounded-pill bg-red-600 border-2 border-surface" />}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function MesesColegi({ colegi }: { colegi: CoberturaCoordResposta["colegis"][number] }) {
  return (
    <ul className="divide-y divide-border">
      {colegi.meses.map((m) => (
        <li key={m.id} className="px-16 py-10 flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-text-primary tabular-nums">
              Mesa {m.codi}
              {m.prioritaria && <Star size={12} className="inline ml-6 text-amber-600 fill-amber-400" aria-label="Prioritària" />}
            </p>
            <p className="text-[12px] text-text-secondary">
              {m.interventors.length === 0
                ? "Ningú assignat"
                : m.interventors.map((i) => `${i.nom}${i.checkinAt ? ` (check-in ${fmtHora(i.checkinAt)})` : " (sense check-in)"}`).join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <StatusPill to={TO_COBERTURA[m.estat]} petita>
              {E.estatCobertura[m.estat]}
            </StatusPill>
            {m.incidenciesObertes > 0 && (
              <StatusPill to="error" petita>
                {m.incidenciesObertes} incidències
              </StatusPill>
            )}
            {m.actaEstat && (
              <StatusPill to={TO_ACTA[m.actaEstat]} petita>
                Acta: {E.estatActa[m.actaEstat].toLowerCase()}
              </StatusPill>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
