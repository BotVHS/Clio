"use client";

/**
 * Checklist per fases: Sí / No / No aplica per ítem, amb la base legal i què fer si falla.
 * Marcar «No» en un ítem amb incidència associada en suggereix el registre (2 tocs).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, CloudOff, Flag, Info, Siren } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type Fase, type ValorChecklist } from "@/lib/diad-contracte";
import { SECCIONS_CHECKLIST, type ItemChecklist } from "@/lib/diad-checklists";
import { tipusIncidencia } from "@/lib/diad-incidencies";
import { useCamp, useCua } from "../ContextCamp";
import { useFaseActual, useItemsChecklist } from "../comuns";
import { faseVisible, progresPerFase, ORDRE_FASES_CAMP } from "../fases";
import { hora, nouClientId } from "../format";
import { navega, useVista } from "../navegacio";
import { Avis, BarraProgres, BotoCamp, CapcaleraPantalla, DialegConfirmacio, EstatBuit, Pill, useAvisos } from "../ui";

export function Checklist() {
  const { params } = useVista();
  const { jo, checklist, mesaTreball, ara } = useCamp();
  const { encua } = useCua();
  const { avisa } = useAvisos();
  const items = useItemsChecklist();
  const actual = useFaseActual();
  const respostes = useMemo(() => Object.fromEntries(Object.entries(checklist).map(([k, v]) => [k, v.valor])), [checklist]);
  const progres = useMemo(() => progresPerFase(items, respostes), [items, respostes]);
  const demanada = params.get("fase") as Fase | null;
  const [triada, setTriada] = useState<Fase | null>(null);
  const fase = triada ?? (demanada && progres.some((p) => p.fase === demanada) ? demanada : actual ? faseVisible(progres, actual) : progres[0]?.fase ?? null);
  const [fita, setFita] = useState<"CONSTITUIDA" | "VOTACIO_TANCADA" | null>(null);
  const tiraRef = useRef<HTMLDivElement>(null);
  // La fase triada sempre visible a la tira (a mòbil, la fase actual sol quedar fora de pantalla a la dreta)
  useEffect(() => {
    const el = tiraRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" as ScrollBehavior });
  }, [fase]);

  if (!jo) return null;
  if (!mesaTreball) {
    return (
      <>
        <CapcaleraPantalla titol="Checklist" />
        <EstatBuit icona={Flag} titol="Tria primer la mesa" text="Per desar la checklist cal saber a quina mesa ets. Tria-la a la pantalla d'inici.">
          <BotoCamp ample onClick={() => navega("/")}>
            Torna a l&apos;inici
          </BotoCamp>
        </EstatBuit>
      </>
    );
  }
  if (!fase) {
    return (
      <>
        <CapcaleraPantalla titol="Checklist" />
        <EstatBuit icona={Flag} titol="Aquesta elecció encara no té punts a revisar." text="Avisa el coordinador." />
      </>
    );
  }

  const p = progres.find((x) => x.fase === fase)!;
  const delFase = items.filter((i) => i.fase === fase);
  const seccions = Array.from(new Set(delFase.map((i) => i.seccio)));
  const mesa = jo.meses.flatMap((m) => (m.mesa ? [m.mesa] : [])).find((m) => m.id === mesaTreball.id);

  const marca = (item: ItemChecklist, valor: ValorChecklist) => {
    void encua({
      id: nouClientId("chk"),
      tipus: "checklist",
      etiqueta: "Checklist",
      metode: "PUT",
      url: DIAD_RUTES.public.checklist,
      cos: { mesaId: mesaTreball.id, respostes: [{ itemId: item.id, valor, clientId: nouClientId(item.id), respostaAt: new Date(ara()).toISOString() }] },
      fusio: `checklist:${mesaTreball.id}`,
      ref: { mesaId: mesaTreball.id },
    });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(15);
  };

  const enviaFita = () => {
    if (!fita) return;
    const delAquesta = delFase.filter((i) => respostes[i.id]).map((i) => ({ itemId: i.id, valor: respostes[i.id]!, respostaAt: checklist[i.id].at }));
    if (!delAquesta.length) {
      avisa("Marca almenys un punt de la fase abans de continuar.", { to: "error" });
      setFita(null);
      return;
    }
    void encua({
      id: nouClientId("fita"),
      tipus: "checklist",
      etiqueta: fita === "CONSTITUIDA" ? "Mesa constituïda" : "Votació tancada",
      metode: "PUT",
      url: DIAD_RUTES.public.checklist,
      cos: { mesaId: mesaTreball.id, respostes: delAquesta, fita: { tipus: fita, at: new Date(ara()).toISOString() } },
      fusio: `checklist:${mesaTreball.id}`,
      ref: { mesaId: mesaTreball.id },
    });
    avisa(fita === "CONSTITUIDA" ? `Mesa constituïda a les ${hora(ara())}` : `Votació tancada a les ${hora(ara())}`, { to: "ok" });
    setFita(null);
  };

  const fitaFase: "CONSTITUIDA" | "VOTACIO_TANCADA" | null = fase === "CONSTITUCIO" ? "CONSTITUIDA" : fase === "TANCAMENT" ? "VOTACIO_TANCADA" : null;
  const fitaFeta = fitaFase === "CONSTITUIDA" ? mesa?.constituidaAt : fitaFase === "VOTACIO_TANCADA" ? mesa?.tancadaAt : null;

  return (
    <>
      <CapcaleraPantalla titol="Checklist" subtitol={`Mesa ${mesaTreball.codi}`} />

      {/* Fases */}
      <div ref={tiraRef} role="tablist" aria-label="Fases de la jornada" className="-mx-16 mb-12 flex gap-8 overflow-x-auto px-16 pb-4 hide-scrollbar">
        {progres.map((x) => {
          const sel = x.fase === fase;
          const completa = x.fets === x.total;
          const esActual = x.fase === actual;
          return (
            <button
              key={x.fase}
              role="tab"
              aria-selected={sel}
              onClick={() => setTriada(x.fase)}
              className={`flex min-h-[52px] shrink-0 flex-col items-start justify-center rounded-small border-2 px-12 text-left ${sel ? "border-brand bg-brand-light" : "border-border bg-surface"}`}
            >
              <span className={`flex items-center gap-4 text-[14px] font-semibold ${sel ? "text-brand" : "text-text-primary"}`}>
                {completa ? <CheckCircle2 size={14} className="text-emerald-600" aria-hidden="true" /> : esActual ? <span className="h-[8px] w-[8px] rounded-pill bg-brand" aria-hidden="true" /> : null}
                {DIAD_ETIQUETES.fase[x.fase]}
              </span>
              <span className="text-[12px] tabular-nums text-text-secondary">
                {x.fets}/{x.total}
                {esActual ? " · ara" : ""}
                {completa ? " · completa" : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mb-16 flex items-center gap-10">
        <BarraProgres valor={p.percentatge} etiqueta={`Progrés de la fase ${DIAD_ETIQUETES.fase[fase]}`} className="flex-1" />
        <span className="text-[14px] font-semibold tabular-nums">{p.percentatge} %</span>
      </div>
      {p.criticsPendents > 0 && (
        <p className="mb-12 flex items-center gap-6 text-[14px] font-medium text-amber-800">
          <AlertTriangle size={16} aria-hidden="true" />
          {p.criticsPendents === 1 ? "Queda 1 punt crític per revisar" : `Queden ${p.criticsPendents} punts crítics per revisar`}
        </p>
      )}
      {ORDRE_FASES_CAMP.indexOf(fase) > ORDRE_FASES_CAMP.indexOf(actual ?? "PREPARACIO") && fase !== "POSTERIOR" && (
        <div className="mb-12">
          <Avis to="curs" titol="Aquesta fase encara no ha començat">
            Pots llegir-ne els punts per anar preparat.
          </Avis>
        </div>
      )}

      {seccions.map((s) => (
        <section key={s} className="mb-20" aria-labelledby={`sec-${s}`}>
          <h2 id={`sec-${s}`} className="mb-8 flex items-baseline justify-between gap-8">
            <span className="text-[16px] font-bold text-text-primary">{SECCIONS_CHECKLIST[s].titol}</span>
            <span className="text-[12px] text-text-secondary">{SECCIONS_CHECKLIST[s].horari}</span>
          </h2>
          <ul className="overflow-hidden rounded-card border border-border bg-surface">
            {delFase
              .filter((i) => i.seccio === s)
              .map((i) => (
                <ItemFila key={i.id} item={i} valor={checklist[i.id]?.valor} pendent={!!checklist[i.id]?.pendent} onMarca={(v) => marca(i, v)} />
              ))}
          </ul>
        </section>
      ))}

      {fitaFase && (
        <div className="mt-8">
          {fitaFeta ? (
            <Avis to="ok" titol={fitaFase === "CONSTITUIDA" ? `Mesa constituïda a les ${hora(fitaFeta)}` : `Votació tancada a les ${hora(fitaFeta)}`} />
          ) : (
            <BotoCamp ample variant="secundari" onClick={() => setFita(fitaFase)}>
              {fitaFase === "CONSTITUIDA" ? "La mesa s'ha constituït" : "La votació s'ha tancat"}
            </BotoCamp>
          )}
        </div>
      )}

      <DialegConfirmacio
        obert={!!fita}
        titol={fita === "CONSTITUIDA" ? "Marcar la mesa com a constituïda?" : "Marcar la votació com a tancada?"}
        confirma={`Sí, a les ${hora(ara())}`}
        onCancella={() => setFita(null)}
        onConfirma={enviaFita}
      >
        <p>S&apos;enviarà l&apos;hora a la coordinació i no es podrà desfer.</p>
        {p.criticsPendents > 0 && (
          <p className="mt-8 font-semibold text-amber-800">
            {p.criticsPendents === 1 ? "Hi ha 1 punt crític sense marcar." : `Hi ha ${p.criticsPendents} punts crítics sense marcar.`} Si alguna cosa no està bé, registra-ho com a incidència.
          </p>
        )}
        {p.fets === 0 && <p className="mt-8 font-semibold text-red-700">Marca almenys un punt de la fase abans de continuar.</p>}
      </DialegConfirmacio>
    </>
  );
}

function ItemFila({ item, valor, pendent, onMarca }: { item: ItemChecklist; valor: ValorChecklist | undefined; pendent: boolean; onMarca: (v: ValorChecklist) => void }) {
  const [obert, setObert] = useState(false);
  const inc = item.incidencia ? tipusIncidencia(item.incidencia) : null;
  const opcions: { v: ValorChecklist; text: string; sel: string }[] = [
    { v: "SI", text: "Sí", sel: "border-emerald-600 bg-emerald-50 text-emerald-800" },
    { v: "NO", text: "No", sel: "border-red-600 bg-red-50 text-red-700" },
    { v: "NA", text: "No aplica", sel: "border-text-secondary bg-background text-text-primary" },
  ];
  const idText = `item-${item.id}`;
  return (
    <li className={`border-b border-border px-14 py-12 last:border-b-0 ${valor === "NO" ? "bg-red-50/40" : ""}`}>
      <div className="flex items-start gap-8">
        <div className="min-w-0 flex-1">
          <p id={idText} className="text-[15px] font-medium leading-snug text-text-primary">
            {item.text}
          </p>
          <p className="mt-4 flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
            {item.critic && <Pill to="avis">Crític</Pill>}
            {item.base !== "—" && <span>LOREG {item.base}</span>}
            {pendent && (
              <span className="inline-flex items-center gap-4 font-medium text-indigo-800">
                <CloudOff size={12} aria-hidden="true" />
                Pendent d&apos;enviar
              </span>
            )}
          </p>
        </div>
        {(item.siFalla || item.base !== "—") && (
          <button
            type="button"
            onClick={() => setObert((o) => !o)}
            aria-expanded={obert}
            aria-controls={`${idText}-info`}
            aria-label={`Què fer si no es compleix: ${item.text.slice(0, 40)}`}
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-small text-text-secondary hover:bg-background"
          >
            {obert ? <ChevronDown size={20} aria-hidden="true" /> : <Info size={20} aria-hidden="true" />}
          </button>
        )}
      </div>
      {obert && (
        <div id={`${idText}-info`} className="mt-8 rounded-small bg-background p-10 text-[14px] text-text-primary">
          {item.siFalla ? (
            <p>
              <span className="font-semibold">Si no es compleix:</span> {item.siFalla}
            </p>
          ) : (
            <p>Comprova-ho i marca&apos;l.</p>
          )}
          {item.base !== "—" && <p className="mt-4 text-[13px] text-text-secondary">Base legal: LOREG, art. {item.base}</p>}
        </div>
      )}
      <div role="radiogroup" aria-labelledby={idText} className="mt-10 grid grid-cols-3 gap-8">
        {opcions.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={valor === o.v}
            onClick={() => valor !== o.v && onMarca(o.v)}
            className={`min-h-[48px] rounded-small border-2 text-[15px] font-semibold ${valor === o.v ? o.sel : "border-border bg-surface text-text-primary"}`}
          >
            {o.text}
          </button>
        ))}
      </div>
      {valor === "NO" && (item.siFalla || inc || item.critic) && (
        <div className="mt-10 rounded-small border border-red-200 bg-red-50 p-12" role="status">
          {item.siFalla && <p className="text-[14px] text-red-900">{item.siFalla}</p>}
          {!item.siFalla && !inc && <p className="text-[14px] text-red-900">És un punt crític: si no es compleix, deixa&apos;n constància amb una incidència.</p>}
          {(inc || item.critic) && (
            <BotoCamp
              mida="lg"
              variant="perill"
              icona={Siren}
              ample
              className="mt-10"
              onClick={() => navega(`/incidencia/nova?${inc ? `codi=${encodeURIComponent(inc.codi)}&` : ""}item=${encodeURIComponent(item.id)}`)}
            >
              {inc ? "Registra la incidència" : "Tria i registra la incidència"}
            </BotoCamp>
          )}
          {inc && <p className="mt-6 text-[13px] text-red-800">{inc.titol}</p>}
        </div>
      )}
    </li>
  );
}
