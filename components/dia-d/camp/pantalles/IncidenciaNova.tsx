"use client";

/**
 * Incidència en 2 tocs: (1) botó vermell de la barra, (2) tipus → s'envia al moment amb la
 * mesa, l'hora i la gravetat del catàleg. Els detalls (fotos, nota, protesta) són opcionals
 * i es poden afegir després. També hi ha el catàleg sencer amb cerca.
 */

import { useMemo, useState } from "react";
import { AlertOctagon, Ban, ChevronDown, FileWarning, HelpCircle, Megaphone, MoreHorizontal, Search, UserX, Users, Vote } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type Fase } from "@/lib/diad-contracte";
import { CATALEG_INCIDENCIES, INCIDENCIES_RAPIDES, tipusIncidencia, type TipusIncidencia } from "@/lib/diad-incidencies";
import { itemChecklist } from "@/lib/diad-checklists";
import { normalitzaText } from "@/lib/diad-core";
import { useCamp, useCua } from "../ContextCamp";
import { useFaseActual } from "../comuns";
import { ORDRE_FASES_CAMP } from "../fases";
import { nouClientId } from "../format";
import { navega, useVista } from "../navegacio";
import { Avis, BotoCamp, BotoTargeta, CapcaleraPantalla, useAvisos } from "../ui";
import { PillGravetat } from "../comuns";

const ICONES: Record<string, typeof Ban> = { EXPULSIO: UserX, PAPERETES: FileWarning, VOT_DUBTOS: Vote, PROPAGANDA: Megaphone, CENS: Users, COPIA_ACTA: Ban, MESA: AlertOctagon, ALTRES: MoreHorizontal };

export function IncidenciaNova() {
  const { params } = useVista();
  const { mesaTreball, assignacio, ara } = useCamp();
  const { encua } = useCua();
  const { avisa } = useAvisos();
  const fase = useFaseActual();
  const [q, setQ] = useState("");
  const [triat, setTriat] = useState<TipusIncidencia | null>(() => tipusIncidencia(params.get("codi") ?? "") ?? null);
  const [enviant, setEnviant] = useState(false);
  const item = itemChecklist(params.get("item") ?? "");

  const resultats = useMemo(() => {
    const t = normalitzaText(q);
    if (!t) return null;
    return CATALEG_INCIDENCIES.filter((i) => normalitzaText(`${i.titol} ${i.codi} ${i.base}`).includes(t)).slice(0, 30);
  }, [q]);

  if (!assignacio) return null;

  const envia = async (t: TipusIncidencia, etiqueta?: string) => {
    if (enviant) return;
    setEnviant(true);
    const id = nouClientId("inc");
    await encua({
      id,
      tipus: "incidencia",
      etiqueta: `Incidència · ${etiqueta ?? t.titol}`,
      metode: "POST",
      url: DIAD_RUTES.public.incidencies,
      cos: {
        clientId: id,
        codi: t.codi,
        ...(mesaTreball ? { mesaId: mesaTreball.id } : assignacio.colegi ? { colegiId: assignacio.colegi.id } : {}),
        ...(fase && fase !== "PREPARACIO" ? { fase: fase as Fase } : {}),
        ...(item ? { descripcio: `Checklist ${item.id}: ${item.text}` } : {}),
        ocorregudaAt: new Date(ara()).toISOString(),
      },
      ref: { codi: t.codi, mesaId: mesaTreball?.id ?? "" },
    });
    if ("vibrate" in navigator) navigator.vibrate?.(40);
    avisa(navigator.onLine ? "Incidència registrada" : "Incidència desada. S'enviarà quan hi hagi connexió.", { to: navigator.onLine ? "ok" : "local" });
    navega(`/incidencia/${id}?nova=1`, { substitueix: true });
  };

  // Tipus ja triat (des de la checklist, la guia o el catàleg): confirmació d'un toc
  if (triat) {
    return (
      <>
        <CapcaleraPantalla titol="Registra la incidència" enrere="/" />
        <div className="flex flex-col gap-16">
          <div className="rounded-card border-2 border-red-300 bg-red-50 p-16">
            <div className="flex flex-wrap items-center gap-6">
              <PillGravetat g={triat.gravetat} />
              <span className="text-[12px] font-medium text-red-900">{DIAD_ETIQUETES.fase[triat.fase]}</span>
            </div>
            <p className="mt-8 text-[18px] font-bold leading-snug text-red-950">{triat.titol}</p>
            {triat.base !== "—" && <p className="mt-4 text-[13px] text-red-900">LOREG, art. {triat.base}</p>}
            {item && <p className="mt-8 text-[14px] text-red-900">Des de la checklist: {item.text}</p>}
          </div>
          <BotoCamp ample variant="perill" carregant={enviant} onClick={() => void envia(triat)}>
            Envia la incidència
          </BotoCamp>
          <BotoCamp ample mida="lg" variant="secundari" onClick={() => setTriat(null)}>
            Tria un altre tipus
          </BotoCamp>
          {!mesaTreball && <Avis>No tens cap mesa triada: s&apos;associarà al col·legi.</Avis>}
        </div>
      </>
    );
  }

  const perFase = ORDRE_FASES_CAMP.map((f) => ({ f, llista: CATALEG_INCIDENCIES.filter((i) => i.fase === f) })).filter((x) => x.llista.length);

  return (
    <>
      <CapcaleraPantalla titol="Quina incidència?" subtitol="Toca el tipus i s'envia de seguida. Els detalls, després." enrere="/" />
      {item && (
        <p className="mb-12 rounded-small border border-red-200 bg-red-50 p-10 text-[14px] text-red-900">
          <span className="font-semibold">Des de la checklist:</span> {item.text}
        </p>
      )}
      <div className="grid grid-cols-2 gap-12">
        {INCIDENCIES_RAPIDES.map((r) => {
          const t = tipusIncidencia(r.codi);
          if (!t) return null;
          return (
            <BotoTargeta key={r.clau} icona={ICONES[r.clau] ?? HelpCircle} to={r.clau === "ALTRES" ? "normal" : "perill"} disabled={enviant} onClick={() => void envia(t, r.etiqueta)}>
              {r.etiqueta}
            </BotoTargeta>
          );
        })}
      </div>

      <section className="mt-24" aria-labelledby="cataleg">
        <h2 id="cataleg" className="text-[16px] font-bold text-text-primary">
          Totes les incidències
        </h2>
        <div className="relative mt-8">
          <Search size={18} className="pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
          <label htmlFor="cerca-inc" className="sr-only">
            Cerca al catàleg
          </label>
          <input
            id="cerca-inc"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cerca: «urna», «acta», «cens»…"
            className="h-[48px] w-full rounded-small border-2 border-text-secondary/40 bg-surface pl-40 pr-12 text-[16px] focus:border-brand focus:outline-none"
          />
        </div>
        <div className="mt-12 flex flex-col gap-8">
          {resultats ? (
            resultats.length ? (
              <LlistaTipus llista={resultats} onTria={setTriat} />
            ) : (
              <p className="text-[14px] text-text-secondary">Cap resultat. Fes servir «Altres» i explica-ho a la nota.</p>
            )
          ) : (
            perFase.map(({ f, llista }) => (
              <details key={f} className="group rounded-card border border-border bg-surface" open={f === fase}>
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-8 px-14 text-[15px] font-semibold text-text-primary">
                  <span className="flex-1">{DIAD_ETIQUETES.fase[f]}</span>
                  <span className="text-[13px] font-normal text-text-secondary">{llista.length}</span>
                  <ChevronDown size={18} className="text-text-secondary transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <div className="border-t border-border p-8">
                  <LlistaTipus llista={llista} onTria={setTriat} />
                </div>
              </details>
            ))
          )}
        </div>
      </section>
    </>
  );
}

function LlistaTipus({ llista, onTria }: { llista: TipusIncidencia[]; onTria: (t: TipusIncidencia) => void }) {
  return (
    <ul className="flex flex-col">
      {llista.map((t) => (
        <li key={t.codi}>
          <button type="button" onClick={() => onTria(t)} className="flex min-h-[56px] w-full items-start gap-10 rounded-small px-8 py-8 text-left hover:bg-background">
            <span className="w-[76px] shrink-0 pt-2">
              <PillGravetat g={t.gravetat} />
            </span>
            <span className="flex-1 text-[15px] text-text-primary">{t.titol}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
