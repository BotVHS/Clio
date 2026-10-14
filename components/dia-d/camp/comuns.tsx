"use client";

/**
 * App de camp — peces compartides entre pantalles: contacte amb la coordinació, estats
 * d'incidències/sol·licituds en paraules, estat d'enviament local i rellotge.
 */

import { useEffect, useMemo, useState } from "react";
import { AlertOctagon, CheckCircle2, Circle, CloudOff, Loader2, MessageCircle, MessageSquareText, Navigation, Phone, UserCheck, XCircle, type LucideIcon } from "lucide-react";
import { DIAD_ETIQUETES, type CoordinadorContacte, type ElementCua, type EstatTriatge, type Gravetat } from "@/lib/diad-contracte";
import { checklistPerEleccio, type ItemChecklist } from "@/lib/diad-checklists";
import type { ElementSortida } from "./cuaCore";
import { useCamp } from "./ContextCamp";
import { faseHoraria } from "./fases";
import { enllacosTelefon, hora } from "./format";
import { Pill, classeBoto, type ToPill } from "./ui";

/** Re-render periòdic (per als «fa 4 min»). Cada 30 s: estalvia bateria. */
export function useRellotge(ms = 30_000): number {
  const { ara } = useCamp();
  const [t, setT] = useState(() => ara());
  useEffect(() => {
    const i = setInterval(() => setT(ara()), ms);
    return () => clearInterval(i);
  }, [ara, ms]);
  return t;
}

/** Checklist aplicable a l'elecció de la persona. */
export function useItemsChecklist(): ItemChecklist[] {
  const { jo } = useCamp();
  const tipus = jo?.eleccio.tipus;
  return useMemo(() => (tipus ? checklistPerEleccio(tipus) : []), [tipus]);
}

export function useFaseActual() {
  const { jo } = useCamp();
  const t = useRellotge(60_000);
  if (!jo) return null;
  return faseHoraria(jo.eleccio, hora(t));
}

// ── Contacte amb la coordinació ─────────────────────────────────────────

export function ContacteCoordinadors({ coordinadors, missatge, compacte }: { coordinadors: CoordinadorContacte[]; missatge?: string; compacte?: boolean }) {
  if (!coordinadors.length) {
    return (
      <div className="rounded-small border border-amber-200 bg-amber-50 p-12 text-[14px] text-amber-900">
        <p className="font-semibold">Coordinador no assignat</p>
        <p className="mt-2">Encara no hi ha cap coordinador de guàrdia per a la teva mesa. Fes servir «Demana ajuda»: la sol·licitud arribarà a la coordinació.</p>
      </div>
    );
  }
  const llista = compacte ? coordinadors.slice(0, 1) : coordinadors;
  return (
    <ul className="flex flex-col gap-12">
      {llista.map((c, i) => {
        const t = enllacosTelefon(c.telefon);
        return (
          <li key={`${c.nom}-${i}`} className="flex flex-col gap-8">
            <div>
              <p className="text-[16px] font-semibold text-text-primary">{c.nom}</p>
              <p className="text-[13px] text-text-secondary">
                {DIAD_ETIQUETES.nivell[c.nivell]} · {c.etiqueta}
              </p>
            </div>
            {t ? (
              <div className="grid grid-cols-3 gap-8">
                <a href={t.tel} className={classeBoto("primari", "lg")} aria-label={`Truca a ${c.nom}`}>
                  <Phone size={18} aria-hidden="true" />
                  Truca
                </a>
                <a href={t.whatsapp(missatge)} target="_blank" rel="noopener noreferrer" className={classeBoto("secundari", "lg")} aria-label={`Escriu per WhatsApp a ${c.nom}`}>
                  <MessageCircle size={18} aria-hidden="true" />
                  WhatsApp
                </a>
                <a href={t.sms(missatge)} className={classeBoto("secundari", "lg")} aria-label={`Envia un SMS a ${c.nom}`}>
                  <MessageSquareText size={18} aria-hidden="true" />
                  SMS
                </a>
              </div>
            ) : (
              <p className="text-[13px] text-text-secondary">Sense telèfon registrat.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ── Estats en paraules ──────────────────────────────────────────────────

export function estatElement(el: Pick<ElementCua, "estat" | "assignadaA" | "kind">): { text: string; to: ToPill; icona: LucideIcon } {
  const e: EstatTriatge = el.estat;
  switch (e) {
    case "OBERTA":
      return { text: "Rebuda · Pendent d'assignar", to: "curs", icona: Circle };
    case "PRESA":
      return { text: el.assignadaA ? `Assignada a ${el.assignadaA.nom.split(" ")[0]}` : "Assignada", to: "curs", icona: UserCheck };
    case "EN_CURS":
      return { text: "En gestió", to: "curs", icona: Navigation };
    case "RESOLTA":
      return { text: "Resolta", to: "ok", icona: CheckCircle2 };
    case "CANCELLADA":
      return { text: "Cancel·lada", to: "neutre", icona: XCircle };
    case "DESCARTADA":
      return { text: el.kind === "SOLLICITUD" ? "No es pot atendre" : "Descartada", to: "avis", icona: AlertOctagon };
  }
}

export function PillEstatElement({ el }: { el: Pick<ElementCua, "estat" | "assignadaA" | "kind"> }) {
  const e = estatElement(el);
  return (
    <Pill to={e.to} icona={e.icona}>
      {e.text}
    </Pill>
  );
}

export function PillGravetat({ g }: { g: Gravetat | null }) {
  if (!g) return null;
  const to: ToPill = g === "CRITICA" ? "critic" : g === "ALTA" ? "error" : g === "MITJANA" ? "avis" : "curs";
  return <Pill to={to}>{DIAD_ETIQUETES.gravetat[g]}</Pill>;
}

/** Estat d'un element de la cua local. */
export function PillSortida({ e }: { e: Pick<ElementSortida, "estat" | "progres" | "error"> }) {
  switch (e.estat) {
    case "PENDENT":
      return (
        <Pill to="local" icona={CloudOff}>
          Pendent d&apos;enviar
        </Pill>
      );
    case "ENVIANT":
      return (
        <Pill to="curs" icona={Loader2}>
          Enviant…{e.progres != null ? ` ${Math.round(e.progres * 100)} %` : ""}
        </Pill>
      );
    case "ERROR":
      return (
        <Pill to="error" icona={AlertOctagon}>
          Error d&apos;enviament
        </Pill>
      );
    case "CONFLICTE":
      return (
        <Pill to="avis" icona={AlertOctagon}>
          Cal decidir
        </Pill>
      );
    default:
      return (
        <Pill to="ok" icona={CheckCircle2}>
          Enviat
        </Pill>
      );
  }
}

/** Passos visibles d'una sol·licitud per a l'interventor. */
export function PassosSollicitud({ el }: { el: Pick<ElementCua, "estat" | "assignadaA"> }) {
  const passos = ["Enviada", "Assignada", "En gestió", "Resolta"];
  const actual = el.estat === "OBERTA" ? 0 : el.estat === "PRESA" ? 1 : el.estat === "EN_CURS" ? 2 : 3;
  const tancadaSenseResoldre = el.estat === "CANCELLADA" || el.estat === "DESCARTADA";
  return (
    <ol className="flex items-center gap-4" aria-label={`Progrés: ${passos[actual]}${tancadaSenseResoldre ? " (tancada)" : ""}`}>
      {passos.map((p, i) => {
        const fet = i <= actual && !tancadaSenseResoldre;
        return (
          <li key={p} className="flex flex-1 flex-col gap-4" aria-current={i === actual ? "step" : undefined}>
            <span className={`h-[4px] rounded-pill ${fet ? "bg-brand" : "bg-border"}`} aria-hidden="true" />
            <span className={`text-[11px] ${fet ? "font-semibold text-text-primary" : "text-text-secondary"}`}>{p}</span>
          </li>
        );
      })}
    </ol>
  );
}
