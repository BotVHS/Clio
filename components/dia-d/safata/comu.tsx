"use client";

/**
 * Safata unificada «Incidències i sol·licituds»: dades (cua amb sondeig), accions de triatge
 * amb concurrència optimista i peces visuals compartides (fila, cronòmetre de SLA).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, ArrowUpCircle, CheckCircle2, HandHelping, Siren, Timer, UserPlus } from "lucide-react";
import { DIAD_RUTES, DIAD_SONDEIG, type AccioCuaResposta, type CuaResposta, type ElementCua, type KindElement } from "@/lib/diad-contracte";
import { useToast } from "@/components/ui/Toast";
import { DiaDApiError, ambEleccio, ambParams, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_TRIATGE, VORA_TO, etiquetaElement, toElement } from "../etiquetes";
import { fmtMinuts, inicials, tempsRelatiu } from "../format";
import { BotoIcona, StatusPill } from "../ui";

export type VistaCua = "totes" | "meves" | "resoltes";

export function useCua(vista: VistaCua, opts: { interval?: number; enabled?: boolean } = {}) {
  const { eleccioId } = useDiaD();
  return useQuery({
    queryKey: claus(eleccioId).cua({ vista }),
    queryFn: () => diadFetch<CuaResposta>(ambParams(ambEleccio(DIAD_RUTES.public.coordCua, eleccioId), { vista })),
    refetchInterval: opts.interval ?? DIAD_SONDEIG.cuaCoordinador,
    refetchIntervalInBackground: false,
    enabled: opts.enabled ?? true,
    staleTime: 2_000,
  });
}

export const entitatDe = (k: KindElement) => (k === "INCIDENCIA" ? "incidencia" : "sollicitud") as "incidencia" | "sollicitud";

export type CosAccio =
  | { accio: "prendre" }
  | { accio: "assignar"; personaId: string }
  | { accio: "estat"; estat: ElementCua["estat"]; nota?: string }
  | { accio: "prioritat"; prioritat: ElementCua["prioritat"] }
  | { accio: "gravetat"; gravetat: NonNullable<ElementCua["gravetat"]> }
  | { accio: "escalar"; motiu: "DECISIO_SUPERIOR" | "JURIDIC" | "FORA_AMBIT" | "ALTRES"; nota?: string }
  | { accio: "retornar"; nota?: string }
  | { accio: "marques"; protestaFormulada?: boolean; consignadaActa?: boolean; reclamacioJE?: boolean }
  | { accio: "convertir"; codi: string };

/** Acció de triatge amb `versio` (409 CONFLICTE → avís i recàrrega). */
export function useAccioElement() {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  return useMutation({
    mutationFn: (v: { el: ElementCua; cos: CosAccio; missatgeOk?: string }) =>
      diadFetch<AccioCuaResposta>(ambEleccio(DIAD_RUTES.public.coordElement(entitatDe(v.el.kind), v.el.id), eleccioId), { method: "PATCH", json: { ...v.cos, versio: v.el.versio } }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId, "cua"] });
      qc.invalidateQueries({ queryKey: claus(eleccioId).element(r.element.kind, r.element.id) });
      qc.invalidateQueries({ queryKey: claus(eleccioId).fil(r.element.kind, r.element.id) });
      success(v.missatgeOk ?? "Fet");
    },
    onError: (err) => {
      if (err instanceof DiaDApiError && err.code === "CONFLICTE") {
        error("Aquest element ha canviat mentre el miraves. S'ha actualitzat: revisa'l i torna-ho a provar.");
        qc.invalidateQueries({ queryKey: ["diad", eleccioId, "cua"] });
        qc.invalidateQueries({ queryKey: ["diad", eleccioId, "element"] });
      } else error(missatgeError(err));
    },
  });
}

/** Cronòmetre del SLA (s'actualitza amb `ara`; mai només color). */
export function SlaTimer({ el, ara, generatAt }: { el: ElementCua; ara: number; generatAt?: string }) {
  const obert = el.estat === "OBERTA" || el.estat === "PRESA" || el.estat === "EN_CURS";
  const congelat = !obert || !!el.primeraRespostaAt || !!el.presaAt;
  const deriva = !congelat && generatAt ? Math.max(0, (ara - Date.parse(generatAt)) / 60000) : 0;
  const espera = el.sla.esperaMinuts + deriva;
  const fraccio = espera / Math.max(1, el.sla.slaMinuts);
  const vencut = !congelat && fraccio >= 1;
  const color = !obert ? "text-text-secondary" : vencut ? "text-red-700" : fraccio >= 0.5 && !congelat ? "text-amber-800" : "text-emerald-800";
  const Icona = vencut ? AlertOctagon : Timer;
  const text = !obert
    ? `Tancada ${tempsRelatiu(el.resoltaAt ?? el.updatedAt, ara)}`
    : vencut
      ? `Vençuda fa ${fmtMinuts(espera - el.sla.slaMinuts)}`
      : congelat
        ? `Atesa en ${fmtMinuts(espera)}`
        : espera < 0.5 ? `Acaba d'arribar · termini ${fmtMinuts(el.sla.slaMinuts)}` : `Espera ${fmtMinuts(espera)} de ${fmtMinuts(el.sla.slaMinuts)}`;
  return (
    <span className={`inline-flex items-center gap-4 text-[12px] font-semibold tabular-nums whitespace-nowrap ${color}`}>
      <Icona size={12} aria-hidden="true" />
      {text}
    </span>
  );
}

export function IconaKind({ kind, size = 14 }: { kind: KindElement; size?: number }) {
  return kind === "INCIDENCIA" ? <Siren size={size} aria-label="Incidència" /> : <HandHelping size={size} aria-label="Sol·licitud" />;
}

export function llocElement(el: ElementCua, nomMunicipi: (ine: string) => string): string {
  return [el.mesaCodi ? `Mesa ${el.mesaCodi}` : null, el.colegiNom, nomMunicipi(el.municipiIne)].filter(Boolean).join(" · ");
}

export function etiquetaAria(el: ElementCua, nomMunicipi: (ine: string) => string): string {
  return `${etiquetaElement(el)}, ${el.kind === "INCIDENCIA" ? "incidència" : "sol·licitud"}: ${el.titol}. ${llocElement(el, nomMunicipi)}. ${el.assignadaA ? `Assignada a ${el.assignadaA.nom}` : "Sense assignar"}${el.sla.vencut ? ", vençuda" : ""}.`;
}

/** Fila de la safata amb accions ràpides. */
export function FilaElement({
  el,
  ara,
  generatAt,
  seleccionat,
  nou,
  onObre,
  onResol,
  onEscala,
  compacta,
  pantallaGran,
}: {
  el: ElementCua;
  ara: number;
  generatAt?: string;
  seleccionat?: boolean;
  nou?: boolean;
  onObre: () => void;
  onResol?: () => void;
  onEscala?: () => void;
  compacta?: boolean;
  /** Mode TV: sense dades personals (inicials) */
  pantallaGran?: boolean;
}) {
  const { nomMunicipi } = useDiaD();
  const accio = useAccioElement();
  const to = toElement(el);
  const obert = el.estat === "OBERTA" || el.estat === "PRESA" || el.estat === "EN_CURS";
  const autor = el.creadaPer ? (pantallaGran ? inicials(el.creadaPer.nom) : el.creadaPer.nom) : null;
  return (
    <div
      className={`group relative flex items-start gap-10 border-l-4 ${VORA_TO[to]} ${compacta ? "px-10 py-8" : "px-12 py-10"} min-h-[64px] transition-colors duration-500 motion-reduce:transition-none ${
        seleccionat ? "bg-brand-light" : nou ? "bg-sky-50" : "bg-surface hover:bg-background"
      }`}
    >
      <button type="button" onClick={onObre} aria-label={etiquetaAria(el, nomMunicipi)} className="absolute inset-0 w-full h-full rounded-none focus-visible:outline-offset-[-2px]" />
      <span className={`mt-2 shrink-0 ${el.kind === "INCIDENCIA" ? "text-red-700" : "text-brand"}`}>
        <IconaKind kind={el.kind} />
      </span>
      <div className="min-w-0 flex-1 pointer-events-none">
        <div className="flex flex-wrap items-center gap-6">
          <StatusPill to={to} petita>
            {etiquetaElement(el)}
          </StatusPill>
          <p className={`${compacta ? "text-[13px]" : "text-[14px]"} font-semibold text-text-primary leading-snug`}>{el.titol}</p>
        </div>
        <p className="mt-2 text-[12px] text-text-secondary truncate">
          {llocElement(el, nomMunicipi)}
          {autor ? ` · ${autor}` : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-10 gap-y-4">
          <SlaTimer el={el} ara={ara} generatAt={generatAt} />
          {!compacta && (
            <StatusPill to={TO_TRIATGE[el.estat]} petita senseIcona>
              {E.estatTriatge[el.estat]}
            </StatusPill>
          )}
          <span className="text-[12px] text-text-secondary">{el.assignadaA ? `→ ${pantallaGran ? inicials(el.assignadaA.nom) : el.assignadaA.nom}` : "Sense assignar"}</span>
          {el.escalats > 0 && (
            <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-amber-800">
              <ArrowUpCircle size={12} aria-hidden="true" /> {E.nivell[el.nivellActual]}
            </span>
          )}
          {(el.missatgesNoLlegits ?? 0) > 0 && <span className="text-[11px] font-bold text-white bg-red-600 rounded-pill px-6">{el.missatgesNoLlegits} nous</span>}
        </div>
      </div>
      {obert && el.permisos.actuar && !pantallaGran && (
        <div className="relative z-[1] flex flex-col sm:flex-row items-center gap-4 shrink-0">
          {!el.assignadaA && (
            <BotoIcona etiqueta="Assigna'm" onClick={() => accio.mutate({ el, cos: { accio: "prendre" }, missatgeOk: "T'has assignat l'element" })} disabled={accio.isPending}>
              <UserPlus size={15} aria-hidden="true" />
            </BotoIcona>
          )}
          {onEscala && (
            <BotoIcona etiqueta="Escala" onClick={onEscala}>
              <ArrowUpCircle size={15} aria-hidden="true" />
            </BotoIcona>
          )}
          {onResol && (
            <BotoIcona etiqueta="Resol" onClick={onResol}>
              <CheckCircle2 size={15} aria-hidden="true" />
            </BotoIcona>
          )}
        </div>
      )}
    </div>
  );
}
