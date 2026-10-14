"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertOctagon, Inbox, Maximize2, Minimize2, Pause, Play, RefreshCw, WifiOff } from "lucide-react";
import { DIAD_RUTES, DIAD_SONDEIG, type FeedElement, type WarRoomResposta } from "@/lib/diad-contracte";
import { DiaDApiError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_TRIATGE } from "../etiquetes";
import { fmtDelta, fmtHora, fmtNum, fmtPct, pct, plural, tempsRelatiu } from "../format";
import { Avis, BarraProgres, EsqueletLlista, EstatBuit, EstatError, Panell, SensePermis, StatusPill, useAra } from "../ui";
import { FilaElement, IconaKind, useCua } from "../safata/comu";
import { DialegEscala, DialegResol } from "../safata/dialegs";
import type { ElementCua } from "@/lib/diad-contracte";
import { CoberturaDrill } from "./CoberturaDrill";
import { PanellActes, PanellAlertes, PanellAvisos, PanellMissatgeCurt, PanellMostra, PanellRecompte } from "./Panells";

/**
 * Sondeig del war room cada 5 s amb deltes (`?des=`) i ETag: si no hi ha canvis el servidor
 * respon 304 i es manté la instantània; el feed s'acumula per element.
 */
function useWarRoom(pausat: boolean) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const estat = useRef<{ etag: string | null; generat: string | null }>({ etag: null, generat: null });
  return useQuery({
    queryKey: claus(eleccioId).warroom,
    queryFn: async (): Promise<WarRoomResposta> => {
      const previ = qc.getQueryData<WarRoomResposta>(claus(eleccioId).warroom);
      const des = previ ? estat.current.generat : null;
      const url = `${DIAD_RUTES.warroom(eleccioId)}${des ? `?des=${encodeURIComponent(des)}` : ""}`;
      let res: Response;
      try {
        res = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: previ && estat.current.etag ? { "If-None-Match": estat.current.etag } : {} });
      } catch {
        throw new DiaDApiError("Connexió interrompuda amb el servidor.", 0, "XARXA", null);
      }
      if (res.status === 304 && previ) return previ;
      if (!res.ok) {
        let cos: { error?: string; code?: string } | null = null;
        try {
          cos = await res.json();
        } catch {
          cos = null;
        }
        throw new DiaDApiError(cos?.error ?? "No s'ha pogut actualitzar el war room.", res.status, cos?.code ?? `HTTP_${res.status}`, cos);
      }
      const nou = (await res.json()) as WarRoomResposta;
      estat.current = { etag: res.headers.get("etag"), generat: nou.generatAt };
      if (previ && des) {
        const mapa = new Map<string, FeedElement>();
        for (const f of [...nou.feed, ...previ.feed]) {
          const k = `${f.kind}:${f.id}`;
          if (!mapa.has(k)) mapa.set(k, f);
        }
        nou.feed = Array.from(mapa.values())
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 100);
      }
      return nou;
    },
    refetchInterval: pausat ? false : DIAD_SONDEIG.warroom,
    refetchIntervalInBackground: false,
    retry: 1,
    staleTime: 0,
  });
}

/** Diferència respecte del valor anterior, visible 60 s, amb ressalt breu. */
function useDelta(valor: number | undefined) {
  const previ = useRef<number | undefined>(valor);
  const [delta, setDelta] = useState<{ d: number; at: number } | null>(null);
  useEffect(() => {
    if (valor === undefined) return;
    if (previ.current !== undefined && previ.current !== valor) setDelta({ d: valor - previ.current, at: Date.now() });
    previ.current = valor;
  }, [valor]);
  return delta;
}

function Kpi({
  etiqueta,
  valor,
  detall,
  barra,
  to,
  dolent,
  gran,
  href,
}: {
  etiqueta: string;
  valor: number;
  detall?: React.ReactNode;
  barra?: { valor: number; max: number; etiqueta: string };
  to?: "ok" | "avis" | "error";
  /** Si un augment és dolent (incidències), el delta es pinta en vermell */
  dolent?: boolean;
  gran?: boolean;
  href?: string;
}) {
  const ara = useAra(5_000);
  const delta = useDelta(valor);
  const visible = delta && ara - delta.at < 60_000;
  const ressalt = delta && ara - delta.at < 2_000;
  const colorDelta = !delta ? "" : (delta.d > 0) === !!dolent ? "text-red-700 bg-red-50" : "text-emerald-800 bg-emerald-50";
  const contingut = (
    <>
      <p className={`${gran ? "text-[12px]" : "text-[10px]"} font-bold uppercase tracking-[1.5px] text-text-secondary`}>{etiqueta}</p>
      <div className="mt-4 flex items-baseline gap-8">
        <p className={`${gran ? "text-[40px]" : "text-[28px]"} font-bold tabular-nums leading-none ${to === "error" ? "text-red-700" : to === "avis" ? "text-amber-800" : "text-text-primary"}`}>{fmtNum(valor)}</p>
        {visible && (
          <span className={`rounded-pill px-6 text-[11px] font-bold tabular-nums ${colorDelta}`} aria-label={`Canvi recent: ${fmtDelta(delta!.d)}`}>
            {fmtDelta(delta!.d)}
          </span>
        )}
      </div>
      {barra && <BarraProgres valor={barra.valor} max={Math.max(1, barra.max)} etiqueta={barra.etiqueta} alcada="h-[6px]" className="mt-8" to={to ?? "marca"} textValor={`${barra.valor} de ${barra.max}`} />}
      {detall && <p className={`mt-6 ${gran ? "text-[14px]" : "text-[12px]"} text-text-secondary`}>{detall}</p>}
    </>
  );
  const classe = `block bg-surface border border-border rounded-card shadow-card p-14 transition-colors duration-700 motion-reduce:transition-none ${ressalt ? "bg-sky-50" : ""}`;
  return href ? (
    <Link href={href} className={`${classe} hover:border-text-tertiary`}>
      {contingut}
    </Link>
  ) : (
    <div className={classe}>{contingut}</div>
  );
}

export function WarRoom() {
  const { eleccioId, can } = useDiaD();
  const [pausat, setPausat] = useState(false);
  const [gran, setGran] = useState(false);
  const q = useWarRoom(pausat);
  const ara = useAra(1_000);
  const contenidor = useRef<HTMLDivElement>(null);
  const edita = can("diad.warroom", "EDIT");

  // Pantalla completa del navegador quan és possible; Esc en surt
  useEffect(() => {
    const f = () => {
      if (!document.fullscreenElement) setGran(false);
    };
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const commutaGran = async () => {
    if (!gran) {
      setGran(true);
      try {
        await contenidor.current?.requestFullscreen?.();
      } catch {
        /* sense API de pantalla completa: es manté la capa a tota la finestra */
      }
    } else {
      setGran(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => null);
    }
  };
  useEffect(() => {
    if (!gran) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setGran(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [gran]);

  if (!can("diad.warroom")) return <SensePermis text="Cal el permís «War room» per seguir la jornada." />;
  if (q.isLoading)
    return (
      <div className="space-y-16" aria-busy="true">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-12">
          {Array.from({ length: 6 }).map((_, i) => (
            <EsqueletLlista key={i} files={1} alcada="h-[96px]" />
          ))}
        </div>
        <EsqueletLlista files={4} alcada="h-[64px]" etiqueta="Carregant el war room…" />
      </div>
    );
  if (!q.data) return <EstatError error={q.error} onRetry={() => q.refetch()} titol="No s'ha pogut carregar el war room" />;

  const wr = q.data;
  const k = wr.kpis;
  const desconnectat = q.isError;
  const segons = Math.max(0, Math.round((ara - q.dataUpdatedAt) / 1000));
  const critiques = wr.alertesCritiquesSenseAck;
  const base = `/dia-d/${eleccioId}`;

  return (
    <div ref={contenidor} className={gran ? "fixed inset-0 z-[250] overflow-y-auto bg-background p-16 lg:p-24 space-y-16" : "space-y-16"}>
      {/* Barra d'estat */}
      <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-8">
          {gran && <h2 className="text-[20px] font-bold text-text-primary mr-8">{wr.eleccio.nom}</h2>}
          {wr.enDirecte ? (
            <span className="inline-flex items-center gap-6 rounded-pill border border-emerald-200 bg-emerald-50 px-10 py-[3px] text-[12px] font-bold text-emerald-800 uppercase tracking-[1px]">
              <span className="w-[8px] h-[8px] rounded-pill bg-emerald-500 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
              En directe · {fmtHora(wr.generatAt)}
            </span>
          ) : (
            <StatusPill to="neutre">{E.estatEleccio[wr.eleccio.estat]} · no és en directe</StatusPill>
          )}
          <span className="text-[12px] text-text-secondary tabular-nums" aria-live="off">
            {pausat ? "Actualització en pausa" : `Actualitzat fa ${segons} s`}
          </span>
          {q.isFetching && !pausat && <RefreshCw size={12} className="text-text-tertiary animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        </div>
        <div className="flex flex-wrap items-center gap-8">
          <button type="button" onClick={() => setPausat(!pausat)} aria-pressed={pausat} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background">
            {pausat ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
            {pausat ? "Reprèn" : "Pausa"}
          </button>
          <button type="button" onClick={commutaGran} aria-pressed={gran} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background">
            {gran ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
            {gran ? "Surt de pantalla gran" : "Pantalla gran"}
          </button>
        </div>
      </div>

      {desconnectat && (
        <Avis
          to="avis"
          icona={WifiOff}
          role="status"
          accio={
            <button type="button" onClick={() => q.refetch()} className="inline-flex items-center gap-6 h-[28px] px-10 rounded-small border border-amber-200 bg-surface text-[12px] font-semibold">
              <RefreshCw size={12} aria-hidden="true" /> Torna-ho a provar
            </button>
          }
        >
          Connexió interrompuda. Es mostren les dades de fa {tempsRelatiu(new Date(q.dataUpdatedAt).toISOString(), ara).replace("fa ", "")}; es reintenta automàticament.
        </Avis>
      )}

      {critiques > 0 && (
        <div role="alert" className="sticky top-[56px] z-30 flex flex-wrap items-center justify-between gap-8 rounded-card bg-red-600 text-white px-14 py-10 shadow-card-md">
          <p className="flex items-center gap-8 text-[14px] font-semibold">
            <AlertOctagon size={16} aria-hidden="true" />
            {critiques === 1 ? "1 alerta crítica sense revisar" : `${critiques} alertes crítiques sense revisar`}
          </p>
          <a href="#alertes" className="inline-flex items-center h-[32px] px-12 rounded-small bg-white text-red-700 text-[12px] font-bold focus-visible:outline-white">
            Veure-les
          </a>
        </div>
      )}

      {!wr.enDirecte && wr.eleccio.estat === "PREPARACIO" && (
        <Avis to="neutre" icona={Activity} accio={<Link href={base} className="text-[12px] font-semibold text-brand underline">Revisa la preparació</Link>}>
          El Dia D encara no ha començat. El panell mostra l&apos;estat de la preparació i s&apos;activarà quan l&apos;elecció passi a «En directe».
        </Avis>
      )}

      {/* Indicadors */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-12">
        <Kpi
          gran={gran}
          etiqueta="Meses amb interventor"
          valor={k.ambInterventor}
          to={pct(k.ambInterventor, k.meses) >= 90 ? "ok" : pct(k.ambInterventor, k.meses) >= 60 ? "avis" : "error"}
          barra={{ valor: k.ambInterventor, max: k.meses, etiqueta: "Meses amb interventor" }}
          detall={`de ${fmtNum(k.meses)} · ${fmtPct(pct(k.ambInterventor, k.meses), 0)} · ${k.cobertes === 1 ? "1 present" : `${fmtNum(k.cobertes)} presents`}`}
        />
        <Kpi
          gran={gran}
          etiqueta="Sense interventor"
          valor={k.senseInterventor}
          dolent
          to={k.prioritariesSenseInterventor > 0 ? "error" : k.senseInterventor > 0 ? "avis" : undefined}
          detall={k.prioritariesSenseInterventor ? plural(k.prioritariesSenseInterventor, "prioritària", "prioritàries") : "cap prioritària"}
        />
        <Kpi
          gran={gran}
          etiqueta="Incidències obertes"
          valor={k.incidenciesObertes}
          dolent
          to={k.incidenciesCritiques ? "error" : undefined}
          detall={k.incidenciesCritiques ? plural(k.incidenciesCritiques, "crítica", "crítiques") : "cap crítica"}
          href={gran ? undefined : `${base}/incidencies`}
        />
        <Kpi
          gran={gran}
          etiqueta="Sol·licituds obertes"
          valor={k.sollicitudsObertes}
          dolent
          to={k.vencudes ? "error" : k.senseAssignar ? "avis" : undefined}
          detall={`${fmtNum(k.senseAssignar)} sense assignar · ${plural(k.vencudes, "vençuda", "vençudes")}`}
          href={gran ? undefined : `${base}/incidencies`}
        />
        <Kpi
          gran={gran}
          etiqueta="Actes rebudes"
          valor={k.actesRebudes}
          barra={{ valor: k.actesValidades, max: k.meses, etiqueta: "Actes validades" }}
          to={k.actesDiscrepants ? "avis" : undefined}
          detall={`${plural(k.actesValidades, "validada", "validades")} · ${fmtNum(k.actesDiscrepants)} amb discrepàncies`}
          href={gran ? undefined : `${base}/actes`}
        />
        <div className="bg-surface border border-border rounded-card shadow-card p-14">
          <p className={`${gran ? "text-[12px]" : "text-[10px]"} font-bold uppercase tracking-[1.5px] text-text-secondary`}>Participació</p>
          <p className={`mt-4 ${gran ? "text-[40px]" : "text-[28px]"} font-bold tabular-nums leading-none text-text-primary`}>{k.participacio ? fmtPct(k.participacio.percentatge) : "—"}</p>
          <p className={`mt-6 ${gran ? "text-[14px]" : "text-[12px]"} text-text-secondary`}>
            {k.participacio ? `a les ${k.participacio.hora} · ${fmtNum(k.participacio.votants)} votants` : "encara sense dades d'avanç"}
          </p>
        </div>
      </div>

      {k.actesEnCuaIa > 0 && (
        <div role="status" className="rounded-card border border-sky-200 bg-sky-50 px-14 py-10 text-sky-800">
          <p className="text-[13px] font-semibold">Lectura automàtica de les actes: {fmtNum(k.actesEnCuaIa)} en cua</p>
          <BarraProgres valor={k.actesRebudes - k.actesEnCuaIa} max={Math.max(1, k.actesRebudes)} etiqueta="Actes llegides per la IA" to="curs" className="mt-6" textValor={`${k.actesRebudes - k.actesEnCuaIa} de ${k.actesRebudes} llegides`} />
        </div>
      )}

      {/* Columna dreta: la safata (i les actes fora de pantalla gran). Columna esquerra: cobertura,
          alertes i recompte, perquè no quedin espais buits sota la cobertura. */}
      <div className="grid gap-16 xl:grid-cols-3 xl:items-start">
        <div className="xl:col-span-2 min-w-0 space-y-16">
          <CoberturaDrill wr={wr} />
          <div className={`grid gap-16 lg:grid-cols-2 ${gran ? "xl:grid-cols-3" : ""}`}>
            <PanellAlertes alertes={wr.alertes} edita={edita} pantallaGran={gran} feed={wr.feed} />
            {gran && <PanellActes kpis={k} />}
            <PanellRecompte />
          </div>
        </div>
        {/* A mòbil i tauleta, la safata va primer: és el que demana acció. */}
        <div className="min-w-0 space-y-16 order-first xl:order-none">
          <SafataCompacta gran={gran} feed={wr.feed} />
          {!gran && <PanellActes kpis={k} />}
        </div>
      </div>

      {!gran && (
        <div className="grid gap-16 lg:grid-cols-2 xl:grid-cols-3">
          <PanellAvisos edita={edita} />
          {can("diad.actes", "EDIT") && <PanellMissatgeCurt />}
          {can("diad", "EDIT") && <PanellMostra />}
        </div>
      )}
    </div>
  );
}

function SafataCompacta({ gran, feed }: { gran: boolean; feed: FeedElement[] }) {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const router = useRouter();
  const permis = can("diad.incidencies") || can("diad.warroom");
  const q = useCua("totes", { interval: DIAD_SONDEIG.warroom, enabled: permis });
  const ara = useAra(30_000);
  const [dialeg, setDialeg] = useState<{ tipus: "resol" | "escala"; el: ElementCua } | null>(null);
  const items = [...(q.data?.items ?? [])].sort((a, b) => b.puntuacio - a.puntuacio).slice(0, 8);
  const base = `/dia-d/${eleccioId}/incidencies`;
  // Anunci per a lectors de pantalla quan entra un element nou al feed (no en la primera càrrega)
  const vistos = useRef<Set<string> | null>(null);
  const [anunci, setAnunci] = useState("");
  useEffect(() => {
    const claus = feed.map((f) => `${f.kind}:${f.id}`);
    if (vistos.current === null) {
      vistos.current = new Set(claus);
      return;
    }
    const nous = feed.filter((f) => !vistos.current!.has(`${f.kind}:${f.id}`));
    claus.forEach((c) => vistos.current!.add(c));
    if (!nous.length) return;
    const f = nous[0];
    const tipus = f.kind === "INCIDENCIA" ? "Nova incidència" : "Nova sol·licitud";
    setAnunci(nous.length === 1 ? `${tipus}: ${f.titol}${f.mesaCodi ? `, mesa ${f.mesaCodi}` : ""}` : `${nous.length} elements nous a la safata`);
  }, [feed]);
  return (
    <Panell
      titol="Incidències i sol·licituds"
      icona={Inbox}
      sub={q.data ? `${fmtNum(q.data.resum.obertes)} obertes · ${fmtNum(q.data.resum.vencudes)} vençudes · ${fmtNum(q.data.resum.senseAssignar)} sense assignar` : undefined}
      accions={
        !gran ? (
          <Link href={base} className="text-[12px] font-medium text-brand hover:underline">
            Obre la safata
          </Link>
        ) : undefined
      }
      padding="p-0"
    >
      {q.isLoading ? (
        <div className="p-12">
          <EsqueletLlista files={4} alcada="h-[64px]" />
        </div>
      ) : q.isError && !q.data ? (
        <div className="p-12">
          <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
        </div>
      ) : items.length === 0 ? (
        <EstatBuit compacte icona={Inbox} titol="Cap element obert" text="Tot sota control." />
      ) : (
        <ul className={`divide-y divide-border ${gran ? "" : "xl:max-h-[560px] xl:overflow-y-auto overscroll-contain"}`}>
          {items.map((el) => (
            <li key={`${el.kind}:${el.id}`}>
              <FilaElement
                el={el}
                ara={ara}
                generatAt={q.data?.generatAt}
                compacta
                pantallaGran={gran}
                onObre={() => router.push(`${base}?el=${el.kind}:${el.id}`)}
                onResol={() => setDialeg({ tipus: "resol", el })}
                onEscala={() => setDialeg({ tipus: "escala", el })}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">
        {anunci}
      </p>
      {feed.length > 0 && (
        <div className="border-t border-border px-14 py-10">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6">Darrers moviments</p>
          <ul className="space-y-4">
            {feed.slice(0, 6).map((f) => (
              <li key={`${f.kind}:${f.id}`} className="flex items-center gap-6 text-[12px]">
                <span className={f.kind === "INCIDENCIA" ? "text-red-700" : "text-brand"}>
                  <IconaKind kind={f.kind} size={12} />
                </span>
                <span className="min-w-0 flex-1 truncate text-text-primary">
                  {f.titol}
                  <span className="text-text-secondary"> · {f.mesaCodi ? `mesa ${f.mesaCodi}, ` : ""}{nomMunicipi(f.municipiIne)}</span>
                </span>
                <StatusPill to={TO_TRIATGE[f.estat]} petita senseIcona>
                  {E.estatTriatge[f.estat]}
                </StatusPill>
                <span className="text-text-secondary tabular-nums shrink-0">{fmtHora(f.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {dialeg?.tipus === "resol" && <DialegResol el={dialeg.el} onTanca={() => setDialeg(null)} />}
      {dialeg?.tipus === "escala" && <DialegEscala el={dialeg.el} onTanca={() => setDialeg(null)} />}
    </Panell>
  );
}
