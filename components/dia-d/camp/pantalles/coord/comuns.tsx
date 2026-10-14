"use client";

/** Peces de la vista de coordinació: temps fins a l'escalada / SLA i targeta d'element. */

import { AlertOctagon, HandHelping, MoreHorizontal, Siren, Timer } from "lucide-react";
import { DIAD_ETIQUETES, type ElementCua, type TipusSollicitud } from "@/lib/diad-contracte";
import { estatObert } from "@/lib/diad-core";
import { tipusIncidencia } from "@/lib/diad-incidencies";
import { PillEstatElement, PillGravetat } from "../../comuns";
import { durada, fa } from "../../format";
import { EnllacCamp } from "../../navegacio";
import { BotoCamp } from "../../ui";

export function titolElement(el: ElementCua): string {
  return el.kind === "SOLLICITUD" ? DIAD_ETIQUETES.tipusSollicitud[el.codi as TipusSollicitud] ?? el.titol : tipusIncidencia(el.codi)?.titol ?? el.titol;
}

/** Codi de mesa curt (districte-secció-lletra). */
export function mesaCurta(codi: string | null): string | null {
  return codi ? codi.split("-").slice(2).join("-") : null;
}

/** Temps d'espera respecte del SLA i compte enrere fins a l'escalada automàtica. Text + icona: mai només color. */
export function TempsSla({ el, ara }: { el: ElementCua; ara: number }) {
  if (!estatObert(el.estat)) return null;
  const s = el.sla;
  const color = s.vencut || s.color === "VERMELL" ? "text-red-700" : s.color === "AMBRE" ? "text-amber-800" : "text-emerald-800";
  const Icona = s.vencut ? AlertOctagon : Timer;
  const escalaEn = el.escalaAt ? Math.round((Date.parse(el.escalaAt) - ara) / 60_000) : null;
  let text: string;
  if (el.primeraRespostaAt || el.presaAt) text = `Atesa · espera ${durada(s.esperaMinuts)}`;
  else if (s.vencut) text = `Vençuda fa ${durada(s.esperaMinuts - s.slaMinuts)}`;
  else text = `${durada(s.esperaMinuts)} de ${durada(s.slaMinuts)}`;
  return (
    <span className={`inline-flex flex-wrap items-center gap-4 text-[12px] font-semibold tabular-nums ${color}`}>
      <Icona size={13} aria-hidden="true" />
      {text}
      {escalaEn != null && <span className="font-medium text-text-secondary">· {escalaEn <= 0 ? "s'escala ara" : `s'escala en ${durada(escalaEn)}`}</span>}
    </span>
  );
}

function vora(el: ElementCua): string {
  if (el.gravetat === "CRITICA" || el.prioritat === "URGENT") return "border-l-red-600";
  if (el.gravetat === "ALTA" || el.prioritat === "ALTA") return "border-l-red-400";
  if (el.gravetat === "MITJANA" || el.prioritat === "NORMAL") return "border-l-amber-500";
  return "border-l-sky-500";
}

export function TargetaCoord({ el, ara, nou, onPrendre, onMes, ocupat }: { el: ElementCua; ara: number; nou?: boolean; onPrendre: () => void; onMes: () => void; ocupat?: boolean }) {
  const Icona = el.kind === "INCIDENCIA" ? Siren : HandHelping;
  const titol = titolElement(el);
  const lloc = [el.colegiNom, mesaCurta(el.mesaCodi) ? `Mesa ${mesaCurta(el.mesaCodi)}` : null].filter(Boolean).join(" · ") || el.municipiIne;
  const ruta = `/coord/${el.kind === "INCIDENCIA" ? "incidencia" : "sollicitud"}/${el.id}`;
  const etiquetaAria = [el.gravetat ? DIAD_ETIQUETES.gravetat[el.gravetat] : DIAD_ETIQUETES.prioritat[el.prioritat], el.kind === "INCIDENCIA" ? "incidència" : "sol·licitud", titol, lloc, el.assignadaA ? `assignada a ${el.assignadaA.nom}` : "sense assignar", el.sla.vencut ? "vençuda" : ""].filter(Boolean).join(", ");
  return (
    <article aria-label={etiquetaAria} className={`rounded-card border border-l-4 border-border bg-surface p-12 shadow-card transition-colors duration-700 motion-reduce:transition-none ${vora(el)} ${nou ? "bg-sky-50" : ""}`}>
      <EnllacCamp a={ruta} className="block">
        <div className="flex items-start gap-8">
          <Icona size={18} className={`mt-2 shrink-0 ${el.kind === "INCIDENCIA" ? "text-red-700" : "text-brand"}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-snug text-text-primary">{titol}</p>
            <p className="mt-2 truncate text-[13px] text-text-secondary">{lloc}</p>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-6">
          {el.kind === "INCIDENCIA" ? <PillGravetat g={el.gravetat} /> : el.prioritat === "URGENT" ? <span className="rounded-pill bg-red-600 px-8 py-3 text-[12px] font-semibold text-white">Urgent</span> : null}
          <PillEstatElement el={el} />
          {el.escalats > 0 && <span className="text-[12px] font-semibold text-text-secondary">Escalada ×{el.escalats}</span>}
        </div>
        <p className="mt-6 text-[13px] text-text-secondary">
          {el.creadaPer?.nom ?? "Coordinació"} · {fa(el.createdAt, ara)}
          {el.assignadaA ? ` · Porta-ho ${el.assignadaA.nom}` : ""}
        </p>
        <div className="mt-4">
          <TempsSla el={el} ara={ara} />
        </div>
        {el.darrerMissatge && <p className="mt-6 line-clamp-2 rounded-small bg-background px-8 py-6 text-[13px] text-text-primary">«{el.darrerMissatge.text}» — {el.darrerMissatge.autor ?? "?"}</p>}
      </EnllacCamp>
      <div className="mt-10 flex gap-8">
        {!el.assignadaA && el.permisos.actuar && estatObert(el.estat) ? (
          <BotoCamp mida="md" className="flex-1" onClick={onPrendre} carregant={ocupat}>
            Assigna&apos;m
          </BotoCamp>
        ) : (
          <EnllacCamp a={ruta} className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-small bg-brand px-14 text-[14px] font-semibold text-white">
            Respon
          </EnllacCamp>
        )}
        <button type="button" onClick={onMes} aria-label={`Més accions: ${titol}`} className="flex h-[44px] w-[52px] items-center justify-center rounded-small border-2 border-border text-text-primary">
          <MoreHorizontal size={20} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
