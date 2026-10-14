"use client";

/**
 * Safata del coordinador al mòbil: incidències i sol·licituds del seu àmbit, ordenades per
 * prioritat i temps d'espera respecte del SLA, amb temps fins a l'escalada automàtica.
 * Sondeig cada 7,5 s; els elements nous es ressalten i, si són crítics o urgents, s'anuncien.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Inbox, LayoutGrid, RefreshCw } from "lucide-react";
import { DIAD_RUTES, DIAD_SONDEIG, type CuaResposta, type ElementCua } from "@/lib/diad-contracte";
import { api, ErrorApi, missatgeError } from "../../api";
import { useCamp } from "../../ContextCamp";
import { useRellotge } from "../../comuns";
import { durada, fa } from "../../format";
import { desaDada, llegeixDada } from "../../magatzem";
import { navega } from "../../navegacio";
import { Avis, BotoCamp, Esquelet, EstatBuit, EstatError, Pill } from "../../ui";
import { FullAccions, useAccioCoord } from "./accions";
import { TargetaCoord, titolElement } from "./comuns";

type Vista = "totes" | "meves" | "sense-assignar" | "vencudes" | "escalades" | "escalats-a-mi" | "resoltes";
type Kind = "" | "INCIDENCIA" | "SOLLICITUD";

const VISTES: { v: Vista; t: string; comptador?: keyof CuaResposta["resum"] }[] = [
  { v: "totes", t: "Obertes", comptador: "obertes" },
  { v: "meves", t: "Meves", comptador: "meves" },
  { v: "sense-assignar", t: "Sense assignar", comptador: "senseAssignar" },
  { v: "vencudes", t: "Vençudes", comptador: "vencudes" },
  { v: "escalades", t: "Escalades", comptador: "escalades" },
  { v: "escalats-a-mi", t: "Escalades a mi" },
  { v: "resoltes", t: "Resoltes" },
];

export function CuaCoord() {
  const { jo } = useCamp();
  const ara = useRellotge(30_000);
  const [vista, setVista] = useState<Vista>("totes");
  const [kind, setKind] = useState<Kind>("");
  const [dades, setDades] = useState<CuaResposta | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [carregant, setCarregant] = useState(true);
  const [nous, setNous] = useState<Set<string>>(new Set());
  const [anunci, setAnunci] = useState("");
  const [accions, setAccions] = useState<ElementCua | null>(null);
  const [prenent, setPrenent] = useState<string | null>(null);
  const vistos = useRef<Set<string> | null>(null);
  const clauCopia = `coord-cua:${vista}:${kind}`;

  const carrega = useCallback(async () => {
    const qs = new URLSearchParams({ vista, ...(kind ? { kind } : {}) });
    try {
      const r = await api<CuaResposta>(`${DIAD_RUTES.public.coordCua}?${qs}`);
      // Nous des de l'última càrrega: ressalt + anunci dels crítics/urgents
      if (vistos.current) {
        const nousIds = r.items.filter((i) => !vistos.current!.has(i.id)).map((i) => i.id);
        if (nousIds.length) {
          setNous(new Set(nousIds));
          setTimeout(() => setNous(new Set()), 2500);
          const greus = r.items.filter((i) => nousIds.includes(i.id) && (i.gravetat === "CRITICA" || i.prioritat === "URGENT"));
          if (greus.length) {
            setAnunci(greus.map((g) => `${g.kind === "INCIDENCIA" ? "Nova incidència" : "Nova sol·licitud"} ${g.gravetat === "CRITICA" ? "crítica" : "urgent"}: ${titolElement(g)}${g.colegiNom ? `, ${g.colegiNom}` : ""}`).join(". "));
            if ("vibrate" in navigator) navigator.vibrate?.([60, 40, 60]);
          }
        }
      }
      vistos.current = new Set(r.items.map((i) => i.id));
      setDades(r);
      setError(null);
      void desaDada(clauCopia, r);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi("Error", 0, "XARXA"));
    } finally {
      setCarregant(false);
    }
  }, [vista, kind, clauCopia]);

  useEffect(() => {
    vistos.current = null;
    setCarregant(true);
    void llegeixDada<CuaResposta>(clauCopia).then((c) => c && setDades((d) => d ?? c));
    void carrega();
    const t = setInterval(() => document.visibilityState === "visible" && void carrega(), DIAD_SONDEIG.cuaCoordinador);
    return () => clearInterval(t);
  }, [carrega, clauCopia]);

  const actualitzaElement = useCallback((el: ElementCua) => {
    setDades((d) => (d ? { ...d, items: d.items.map((x) => (x.id === el.id ? el : x)) } : d));
    setAccions((a) => (a && a.id === el.id ? el : a));
  }, []);
  const { executa } = useAccioCoord(actualitzaElement);

  const resum = dades?.resum;
  const ambits = dades?.ambits ?? jo?.ambits ?? [];
  const items = useMemo(() => dades?.items ?? [], [dades]);

  if (error?.status === 403) {
    return <EstatBuit icona={Inbox} titol="No tens cap àmbit de coordinació" text="Contacta amb la coordinació nacional perquè t'assigni un àmbit." />;
  }

  return (
    <>
      <div className="mb-12 flex items-start justify-between gap-8">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold text-text-primary">Safata de coordinació</h1>
          <div className="mt-4 flex flex-wrap gap-6">
            {ambits.map((a) => (
              <Pill key={`${a.nivell}-${a.etiqueta}`} to="marca">
                Àmbit: {a.etiqueta}
              </Pill>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => void carrega()} aria-label="Actualitza la safata" className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-small border-2 border-border text-text-primary">
          <RefreshCw size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" aria-live="assertive">
        {anunci}
      </p>

      {/* Resum agregat */}
      {resum ? (
        <div className="mb-12 grid grid-cols-3 gap-8" role="status" aria-live="off">
          {(
            [
              ["Obertes", resum.obertes, false],
              ["Vençudes", resum.vencudes, resum.vencudes > 0],
              ["Sense assignar", resum.senseAssignar, resum.senseAssignar > 0],
            ] as const
          ).map(([t, v, alerta]) => (
            <div key={t} className={`rounded-small border p-10 ${alerta ? "border-red-200 bg-red-50" : "border-border bg-surface"}`}>
              <p className={`text-[22px] font-bold tabular-nums ${alerta ? "text-red-700" : "text-text-primary"}`}>{v}</p>
              <p className="text-[12px] text-text-secondary">{t}</p>
            </div>
          ))}
          <p className="col-span-3 text-[12px] text-text-secondary">
            {resum.meves === 1 ? "1 meva" : `${resum.meves} meves`} · {resum.escalades === 1 ? "1 escalada" : `${resum.escalades} escalades`} · {resum.resoltesAvui === 1 ? "1 resolta avui" : `${resum.resoltesAvui} resoltes avui`}
            {resum.tempsMitjaPrimeraRespostaMin != null ? ` · 1a resposta en ${durada(resum.tempsMitjaPrimeraRespostaMin)} de mitjana` : ""}
          </p>
        </div>
      ) : (
        <div className="mb-12 grid grid-cols-3 gap-8">
          {[0, 1, 2].map((i) => (
            <Esquelet key={i} className="h-[64px]" />
          ))}
        </div>
      )}

      {error && dades && (
        <div className="mb-12">
          <Avis to="avis" titol={`Dades de ${fa(dades.generatAt, ara)}`} accio={<BotoCamp mida="md" variant="secundari" onClick={() => void carrega()}>Torna-ho a provar</BotoCamp>}>
            {error.status === 0 ? "Sense connexió: no veuràs elements nous. Les accions es posaran a la cua." : missatgeError(error)}
          </Avis>
        </div>
      )}

      {/* Vistes i tipus */}
      <div role="tablist" aria-label="Vistes de la safata" className="-mx-16 mb-8 flex gap-8 overflow-x-auto px-16 pb-2 hide-scrollbar">
        {VISTES.map((x) => (
          <button key={x.v} role="tab" aria-selected={vista === x.v} onClick={() => setVista(x.v)} className={`min-h-[44px] shrink-0 rounded-pill border-2 px-14 text-[14px] font-semibold ${vista === x.v ? "border-brand bg-brand text-white" : "border-border bg-surface text-text-primary"}`}>
            {x.t}
            {x.comptador && resum ? ` ${resum[x.comptador]}` : ""}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Tipus d'element" className="mb-12 grid grid-cols-3 gap-4 rounded-small bg-surface p-4 shadow-card">
        {(
          [
            ["", "Tot"],
            ["INCIDENCIA", "Incidències"],
            ["SOLLICITUD", "Sol·licituds"],
          ] as const
        ).map(([k, t]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-[40px] rounded-small text-[13px] font-semibold ${kind === k ? "bg-brand-light text-brand" : "text-text-secondary"}`}>
            {t}
          </button>
        ))}
      </div>

      <section aria-label="Elements de la safata" role="feed" aria-busy={carregant} className="flex flex-col gap-12">
        {!dades && carregant && [0, 1, 2, 3].map((i) => <Esquelet key={i} className="h-[150px]" />)}
        {!dades && error && <EstatError text={missatgeError(error)} onReintenta={() => void carrega()} />}
        {dades && items.length === 0 && (
          <EstatBuit icona={Inbox} titol={vista === "totes" && !kind ? "Cap incidència ni sol·licitud oberta al teu àmbit" : "Cap element en aquesta vista"} text={vista === "totes" && !kind ? "Tot sota control." : undefined}>
            {(vista !== "totes" || kind) && (
              <BotoCamp mida="lg" variant="secundari" onClick={() => (setVista("totes"), setKind(""))}>
                Mostra-les totes
              </BotoCamp>
            )}
          </EstatBuit>
        )}
        {items.map((el, i) => (
          <div key={el.id} aria-posinset={i + 1} aria-setsize={items.length}>
            <TargetaCoord
              el={el}
              ara={ara}
              nou={nous.has(el.id)}
              ocupat={prenent === el.id}
              onMes={() => setAccions(el)}
              onPrendre={() => {
                setPrenent(el.id);
                void executa(el, { accio: "prendre" }, "Te l'has assignat").finally(() => setPrenent(null));
              }}
            />
          </div>
        ))}
      </section>

      <BotoCamp ample mida="lg" variant="secundari" icona={LayoutGrid} className="mt-16" onClick={() => navega("/coord/cobertura")}>
        Cobertura de les meses
      </BotoCamp>

      {accions && <FullAccions el={accions} obert onTanca={() => setAccions(null)} onActualitzat={actualitzaElement} />}
    </>
  );
}
