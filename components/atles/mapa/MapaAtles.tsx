"use client";

/**
 * Vista principal de l'Atles (/atles): KPI, cercador, capa, nivell, filtres (a la URL),
 * mapa SVG, llegenda, panell de selecció (lateral a escriptori, full inferior a mòbil)
 * i subvista de Barcelona.
 *
 * Estats: la geometria (estàtica) es pinta encara que l'API falli → bàner de dades
 * parcials amb «Torna-ho a provar»; skeleton mentre carrega; error del mapa amb enllaç
 * a la taula; filtre sense resultats amb «Neteja els filtres».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Table2, X } from "lucide-react";
import type { AtlesMapaFila } from "@/lib/atles-contracte";
import { CAPES, contextDeMapa, defCapa, type CapaId } from "../comu/capes";
import { useGeometria, useGeometriaBarcelona, useMapaDades, useTaula } from "../comu/consultes";
import { filtresDeDades, nombreFiltresActius, type NivellMapa } from "../comu/filtres";
import { bboxSeleccio, INE_BARCELONA, intersecta, parseSeleccio } from "../comu/geometria";
import { useEstatUrl } from "../comu/useEstatUrl";
import { BarraFiltres } from "../comu/BarraFiltres";
import { AvisParcial, EstatError } from "../comu/ui";
import { nombre } from "../comu/format";
import { Skeleton } from "@/components/ui/Skeleton";
import { AtlesMapa, type AtlesMapaHandle, type VistaAssentada } from "./AtlesMapa";
import { calculaAgregats, calculaModel } from "./model";
import { Llegenda } from "./Llegenda";
import { Cercador, type ResultatCerca } from "./Cercador";
import { KpiAtles } from "./KpiAtles";
import { CompteEnrere } from "../comu/CompteEnrere";
import { FullInferior, PanellLateral, type AlcadaFull } from "./Panell";
import { infoSeleccio, ResumAmbit, ResumCurt, ResumFiltre, ResumGrup, type PropsPanell } from "./ContingutPanell";

const NIVELLS: Array<{ id: NivellMapa; nom: string }> = [
  { id: "municipi", nom: "Municipis" },
  { id: "comarca", nom: "Comarques" },
  { id: "vegueria", nom: "Vegueries" },
];

export function MapaAtles() {
  const url = useEstatUrl();
  const geoQ = useGeometria();
  const mapaQ = useMapaDades();
  const mapaRef = useRef<AtlesMapaHandle>(null);
  const [vista, setVista] = useState<VistaAssentada | null>(null);
  const [cercaActiva, setCercaActiva] = useState(false);
  const [bcnTancat, setBcnTancat] = useState(false);
  const [alcada, setAlcada] = useState<AlcadaFull>("peek");
  const [anunci, setAnunci] = useState("");

  const index = geoQ.index;
  const sel = parseSeleccio(url.sel);
  const nivell = url.nivell;
  const selBcn = !!sel && (sel.tipus === "barri" || sel.tipus === "districte" || sel.ambitId === `M${INE_BARCELONA}`);
  const bbBcn = index?.municipi.get(INE_BARCELONA)?.bb ?? null;
  const zoomBcn = !!vista && !!bbBcn && vista.kRel >= 8 && intersecta(vista.vp, bbBcn) && !bcnTancat;
  const bcnActiu = nivell === "municipi" && (!!url.bcn || selBcn || zoomBcn);
  const bcnQ = useGeometriaBarcelona(bcnActiu || cercaActiva);
  const vistaBcn = url.bcn ?? (sel?.tipus === "barri" ? "barris" : "districtes");

  const dadesOk = !!mapaQ.data;
  const taulaQ = useTaula({ enabled: cercaActiva && dadesOk });

  const files = useMemo(() => {
    const m = new Map<string, AtlesMapaFila>();
    for (const f of mapaQ.data?.files ?? []) m.set(f[0], f);
    return m;
  }, [mapaQ.data]);
  const ctx = useMemo(() => contextDeMapa(mapaQ.data), [mapaQ.data]);
  const capa = defCapa(url.capa);
  const bloquejada = capa.bloquejada?.(ctx) ?? null;
  const model = useMemo(
    () => (index ? calculaModel({ index, bcn: bcnQ.data ?? null, files, ctx, capa, filtres: url.filtres, iso: url.iso, vegueries: url.vegueries }) : null),
    [index, bcnQ.data, files, ctx, capa, url.filtres, url.iso, url.vegueries]
  );
  const agregats = useMemo(
    () => (index && model ? calculaAgregats({ nivell, index, files, ctx, capa, model, vegueries: url.vegueries }) : { grups: [], classes: [] }),
    [nivell, index, files, ctx, capa, model, url.vegueries]
  );

  // Selecció i vol
  const volaA = useCallback(
    (ambitId: string) => {
      const s = parseSeleccio(ambitId);
      if (!s || !index) return;
      const bb = bboxSeleccio(index, s, bcnQ.data ?? null);
      if (!bb) return;
      const maxRel = s.tipus === "barri" || s.tipus === "districte" ? 120 : s.tipus === "municipi" ? 9 : 7;
      // A mòbil (< lg) el full inferior en mode «peek» (96 px) tapa la part baixa del mapa
      const padBaix = typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches ? 96 : 0;
      mapaRef.current?.volaA(bb, maxRel, padBaix);
    },
    [index, bcnQ.data]
  );

  const onSelecciona = useCallback(
    (ambitId: string | null, opts: { vola?: boolean } = {}) => {
      if (ambitId === url.sel && !opts.vola) return;
      url.actualitza({ sel: ambitId }, { push: true });
      if (ambitId && opts.vola) volaA(ambitId);
      setAlcada(ambitId ? "peek" : "peek");
    },
    [url, volaA]
  );

  // Vol inicial si la URL ja porta una selecció
  const volInicial = useRef(false);
  useEffect(() => {
    if (volInicial.current || !index || !url.sel) return;
    const s = parseSeleccio(url.sel);
    if (s && (s.tipus === "barri" || s.tipus === "districte") && !bcnQ.data) return;
    volInicial.current = true;
    const t = setTimeout(() => volaA(url.sel!), 120);
    return () => clearTimeout(t);
  }, [index, url.sel, bcnQ.data, volaA]);

  // Anuncis per a lectors de pantalla
  useEffect(() => setAnunci(`Capa: ${capa.nom}`), [capa.nom]);
  useEffect(() => {
    if (model) setAnunci(`Mostrant ${model.visibles} de ${model.total} municipis`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model?.visibles]);
  useEffect(() => {
    if (sel && index) setAnunci(`Seleccionat: ${infoSeleccio(sel, index, bcnQ.data ?? null).nom}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url.sel]);

  const onTria = (r: ResultatCerca) => {
    if (r.tipus === "Barri") url.actualitza({ sel: r.id, bcn: "barris", nivell: "municipi" }, { push: true });
    else if (r.tipus === "Districte") url.actualitza({ sel: r.id, bcn: "districtes", nivell: "municipi" }, { push: true });
    else if ((r.tipus === "Municipi" || r.tipus === "Cap de llista") && nivell !== "municipi") url.actualitza({ sel: r.id, nivell: "municipi" }, { push: true });
    else url.actualitza({ sel: r.id }, { push: true });
    setTimeout(() => volaA(r.id), 60);
  };

  const nFiltres = nombreFiltresActius(url.filtres);
  const propsPanell: PropsPanell | null =
    index && model
      ? {
          index,
          bcn: bcnQ.data ?? null,
          files,
          ctx,
          model,
          permisos: mapaQ.data?.permisos ?? null,
          dadesOk,
          carregantDades: mapaQ.isLoading,
          onSelecciona,
          onEstat: (c) => url.actualitza(c, { push: c.sel !== undefined }),
          vistaBcn: bcnActiu ? vistaBcn : null,
        }
      : null;

  const contingutPanell = propsPanell ? (
    sel && (sel.tipus === "comarca" || sel.tipus === "vegueria") ? (
      <ResumGrup key={sel.ambitId} sel={sel} {...propsPanell} />
    ) : sel ? (
      <ResumAmbit key={sel.ambitId} sel={sel} {...propsPanell} />
    ) : (
      <ResumFiltre nFiltres={nFiltres} {...propsPanell} />
    )
  ) : (
    <div className="p-16 flex flex-col gap-10">
      <Skeleton className="h-[18px] w-[60%] motion-reduce:animate-none" />
      <Skeleton className="h-[12px] w-[80%] motion-reduce:animate-none" />
      <Skeleton className="h-[80px] w-full motion-reduce:animate-none" />
    </div>
  );
  const titolPanell = sel && index ? infoSeleccio(sel, index, bcnQ.data ?? null).nom : "Resum del filtre";

  return (
    <div className="flex flex-col gap-12 pb-[112px] lg:pb-0">
      <p className="sr-only" aria-live="polite">
        {anunci}
      </p>
      {/* Capçalera compacta: títol, comptador fins a les municipals i enllaç a la taula */}
      <div className="flex flex-wrap items-center gap-x-16 gap-y-6">
        <h1 className="text-[20px] lg:text-[22px] font-bold text-text-primary">Atles d&apos;implantació</h1>
        <div className="order-last w-full min-w-0 lg:order-none lg:w-auto lg:flex-1 lg:border-l lg:border-border lg:pl-16">
          <CompteEnrere eleccio={mapaQ.data?.kpi?.eleccio} compacte />
        </div>
        <Link href={`/atles/taula${url.cadena ? `?${url.cadena.replace(/(^|&)(sel|bcn)=[^&]*/g, "")}` : ""}`} className="ml-auto lg:ml-0 inline-flex items-center gap-6 text-[13px] font-semibold text-brand hover:underline min-h-[32px]">
          <Table2 size={14} aria-hidden="true" /> <span className="sm:hidden">Taula</span>
          <span className="hidden sm:inline">Veure com a taula</span>
        </Link>
      </div>

      <KpiAtles kpi={mapaQ.data?.kpi ?? null} carregant={mapaQ.isLoading} />

      {mapaQ.isError && (
        <AvisParcial onReintenta={() => mapaQ.refetch()}>
          Mostrem el mapa, però no hem pogut carregar les dades d&apos;implantació. Els filtres de dades i les capes temàtiques no estan disponibles.
        </AvisParcial>
      )}

      {/* Barra d'eines */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-8">
        <Cercador index={index} bcn={bcnQ.data ?? null} taula={taulaQ.data?.files ?? null} carregantTaula={taulaQ.isFetching} onFocus={() => setCercaActiva(true)} onTria={onTria} />
        <div className="flex flex-wrap items-end gap-8">
          <div className="flex flex-col gap-2 flex-1 sm:flex-none min-w-0">
            {/* Les opcions ja s'expliquen soles: l'etiqueta és només per als lectors de pantalla */}
            <label htmlFor="atles-capa" className="sr-only">
              Capa
            </label>
            <select
              id="atles-capa"
              value={url.capa}
              onChange={(e) => url.actualitza({ capa: e.target.value as CapaId })}
              className="h-36 w-full sm:w-auto sm:min-w-[200px] rounded-small border border-border bg-surface px-8 text-[13px] text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {CAPES.map((c) => {
                const b = c.bloquejada?.(ctx);
                return (
                  <option key={c.id} value={c.id} disabled={!!b || (mapaQ.isError && !dadesOk && c.id !== "base")}>
                    {c.nom}
                    {b ? " (cal permís)" : ""}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <span id="atles-nivell" className="sr-only">
              Nivell
            </span>
            <div role="radiogroup" aria-labelledby="atles-nivell" className="inline-flex h-36 rounded-small border border-border bg-surface p-2">
              {NIVELLS.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  role="radio"
                  aria-checked={nivell === n.id}
                  onClick={() => url.actualitza({ nivell: n.id, sel: sel && (sel.tipus === "comarca" || sel.tipus === "vegueria" || n.id === "municipi") ? url.sel : null })}
                  className={`px-10 rounded-[6px] text-[12px] font-medium transition-colors ${nivell === n.id ? "bg-brand text-white" : "text-text-secondary hover:text-text-primary"}`}
                >
                  <span className="sm:hidden">{n.nom.slice(0, 3)}.</span>
                  <span className="sr-only sm:not-sr-only">{n.nom}</span>
                </button>
              ))}
            </div>
          </div>
          <InterruptorVegueries actiu={url.vegueries} base={capa.id === "base"} onCanvi={(v) => url.actualitza({ vegueries: v })} className="hidden lg:inline-flex" />
        </div>
      </div>
      <BarraFiltres
        filtres={url.filtres}
        onCanvi={(f) => url.actualitza({ filtres: f })}
        index={index}
        estats={ctx.estats}
        senseDades={mapaQ.isError && !dadesOk}
        resultats={model ? `${nombre(model.visibles)} municipis` : undefined}
        accessoris={<InterruptorVegueries actiu={url.vegueries} base={capa.id === "base"} onCanvi={(v) => url.actualitza({ vegueries: v })} className="lg:hidden" />}
      />
      {mapaQ.isError && !dadesOk && filtresDeDades(url.filtres) && (
        <AvisParcial>Alguns filtres depenen de dades que no s&apos;han pogut carregar: ara no coincideix cap municipi.</AvisParcial>
      )}

      {/* Mapa + panell */}
      <div className="flex rounded-card border border-border bg-surface shadow-card overflow-hidden h-[64dvh] min-h-[360px] lg:h-[calc(100dvh-416px)] lg:min-h-[460px]">
        <div className="relative flex-1 min-w-0">
          {geoQ.isError ? (
            <div className="absolute inset-0 flex items-center justify-center p-16">
              <EstatError titol="No s'ha pogut carregar el mapa" error={geoQ.error} onReintenta={() => geoQ.refetch()}>
                <Link href="/atles/taula" className="mt-6 inline-flex text-[12px] font-semibold underline">
                  Obre la taula de municipis
                </Link>
              </EstatError>
            </div>
          ) : !geoQ.data || !index || !model ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#FBFCFD]" aria-busy="true" aria-label="Carregant el mapa">
              <Skeleton className="w-[62%] h-[72%] rounded-[40%_55%_45%_50%] motion-reduce:animate-none" />
            </div>
          ) : (
            <AtlesMapa
              ref={mapaRef}
              geo={geoQ.data}
              index={index}
              bcn={bcnQ.data ?? null}
              mostraBcn={bcnActiu}
              vistaBcn={vistaBcn}
              files={files}
              ctx={ctx}
              capa={capa}
              nivell={nivell}
              model={model}
              agregats={agregats.grups}
              vegueries={url.vegueries}
              sel={sel}
              onSelecciona={onSelecciona}
              onAssentat={setVista}
              etiqueta={`Mapa de Catalunya per ${nivell === "municipi" ? "municipis" : nivell === "comarca" ? "comarques" : "vegueries"}. Capa: ${capa.nom}`}
            >
              <Llegenda
                capa={capa}
                nivell={nivell}
                classes={nivell === "municipi" ? model.classes : agregats.classes}
                recompte={nivell === "municipi" && dadesOk ? model.recompte : null}
                senseDades={model.senseDades}
                iso={url.iso}
                onIso={(iso) => url.actualitza({ iso })}
                vegueries={url.vegueries}
                bloquejada={bloquejada}
                carregant={mapaQ.isFetching}
                dadesOk={dadesOk}
              />
              <div data-mapa-control className="absolute left-10 top-10 z-10 flex flex-wrap items-center gap-6 max-w-[calc(100%-70px)]">
                {mapaQ.isFetching && (
                  <span className="inline-flex items-center gap-6 h-28 px-10 rounded-pill bg-surface border border-border shadow-card text-[11px] text-text-secondary" role="status">
                    <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Carregant dades…
                  </span>
                )}
                {nivell === "municipi" &&
                  (bcnActiu ? (
                    <span className="inline-flex items-center h-32 rounded-small bg-surface border border-border shadow-card pl-10 text-[12px]">
                      <span className="font-semibold text-text-primary mr-6">Barcelona</span>
                      <span role="radiogroup" aria-label="Subvista de Barcelona" className="inline-flex">
                        {(["districtes", "barris"] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={vistaBcn === v}
                            onClick={() => url.actualitza({ bcn: v })}
                            className={`px-8 h-28 rounded-[6px] font-medium ${vistaBcn === v ? "bg-brand text-white" : "text-text-secondary hover:text-text-primary"}`}
                          >
                            {v === "districtes" ? "Districtes" : "Barris"}
                          </button>
                        ))}
                      </span>
                      <button
                        type="button"
                        aria-label="Tanca la subvista de Barcelona"
                        onClick={() => {
                          setBcnTancat(true);
                          url.actualitza({ bcn: null, sel: selBcn ? null : url.sel });
                        }}
                        className="w-28 h-28 flex items-center justify-center text-text-tertiary hover:text-text-primary"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBcnTancat(false);
                        url.actualitza({ bcn: "districtes" });
                        if (bbBcn) mapaRef.current?.volaA(bbBcn, 30);
                      }}
                      className="inline-flex items-center h-32 px-10 rounded-small bg-surface border border-border shadow-card text-[12px] font-semibold text-text-primary hover:bg-background"
                    >
                      Barcelona per districtes
                    </button>
                  ))}
              </div>
            </AtlesMapa>
          )}
        </div>
        <PanellLateral titol={titolPanell} onTanca={sel ? () => onSelecciona(null) : undefined}>
          {contingutPanell}
        </PanellLateral>
      </div>

      <FullInferior
        titol={titolPanell}
        alcada={alcada}
        onAlcada={setAlcada}
        onTanca={sel ? () => onSelecciona(null) : undefined}
        resum={propsPanell ? <ResumCurt sel={sel} {...propsPanell} /> : <p className="text-[13px] text-text-secondary">Carregant el mapa…</p>}
      >
        {contingutPanell}
      </FullInferior>
    </div>
  );
}

function InterruptorVegueries({ actiu, base, onCanvi, className = "" }: { actiu: boolean; base: boolean; onCanvi: (v: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={actiu}
      onClick={() => onCanvi(!actiu)}
      className={`inline-flex items-center gap-8 h-36 px-4 text-[13px] text-text-primary ${className}`}
      title={base ? "Acoloreix el mapa per vegueries" : "Ressalta els límits i els noms de les vegueries"}
    >
      <span className={`relative inline-flex w-[34px] h-[20px] rounded-pill transition-colors motion-reduce:transition-none ${actiu ? "bg-brand" : "bg-border"}`} aria-hidden="true">
        <span className={`absolute top-[2px] w-[16px] h-[16px] rounded-full bg-white shadow-card transition-all motion-reduce:transition-none ${actiu ? "left-[16px]" : "left-[2px]"}`} />
      </span>
      Mostra vegueries
    </button>
  );
}
