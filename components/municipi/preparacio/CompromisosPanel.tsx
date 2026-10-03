"use client";

/**
 * Compromisos del municipi que la IA té en compte (només lectura), agrupats per
 * estat, i targeta de l'anàlisi transversal vigent.
 */

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, Handshake, Layers, PlayCircle } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { ESTAT_COMPROMIS, type EstatCompromis } from "@/lib/municipi-plens-ia";
import { AVIS_COMPROMISOS_INCOMPLERTS, CLASSES_COLOR, COLOR_ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL } from "@/lib/municipi-preparacio";
import type { CompromisDossier, PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { GrupMarca, dataCurta } from "./ui";

/** Avís destacat: cal verificar l'incompliment abans d'usar-lo */
export function AvisIncomplerts({ className = "" }: { className?: string }) {
  return (
    <div role="note" className={`flex gap-10 rounded-small border border-amber-300 bg-amber-50 px-12 py-10 ${className}`}>
      <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-1" aria-hidden />
      <div className="min-w-0">
        <p className="text-[12px] font-bold text-amber-900">Revisa bé primer si realment està incomplert</p>
        <p className="text-[12px] text-amber-900 leading-relaxed mt-2">{AVIS_COMPROMISOS_INCOMPLERTS}</p>
      </div>
    </div>
  );
}

const ORDRE_ESTATS: EstatCompromis[] = ["INCOMPLERT", "PARCIAL", "EN_CURS", "PENDENT_VERIFICACIO", "COMPLERT", "DESCARTAT"];
const OBERTS_PER_DEFECTE = new Set<EstatCompromis>(["INCOMPLERT", "PARCIAL"]);

function esEstat(e: string): e is EstatCompromis {
  return (ESTAT_COMPROMIS as readonly string[]).includes(e);
}

export function CompromisosPanel({ p }: { p: PreparacioDetall }) {
  const grups = new Map<string, CompromisDossier[]>();
  for (const c of p.compromisos) {
    const e = esEstat(c.estat) ? c.estat : "PENDENT_VERIFICACIO";
    grups.set(e, [...(grups.get(e) ?? []), c]);
  }
  const ambIncomplerts = (grups.get("INCOMPLERT")?.length ?? 0) + (grups.get("PARCIAL")?.length ?? 0) > 0;

  return (
    <Seccio
      id="materials-compromisos"
      titol="Compromisos registrats"
      icon={<Handshake size={14} />}
      n={p.compromisos.length}
      subtitol="Promeses fetes als plens anteriors. La IA els creua amb l'ordre del dia, els decrets i els acords. Es gestionen a Plens → Anàlisi IA."
    >
      {p.compromisos.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">No hi ha compromisos registrats en aquest municipi.</p>
      ) : (
        <div className="space-y-10">
          <ul className="flex flex-wrap gap-6" aria-label="Compromisos per estat">
            {ORDRE_ESTATS.filter((e) => grups.has(e)).map((e) => (
              <li key={e} className={`inline-flex items-center gap-5 px-8 py-[3px] rounded-pill border text-[11px] font-semibold ${CLASSES_COLOR[COLOR_ESTAT_COMPROMIS[e]].chip}`}>
                {ESTAT_COMPROMIS_LABEL[e]} <span className="tabular-nums">{grups.get(e)!.length}</span>
              </li>
            ))}
          </ul>
          {ambIncomplerts && <AvisIncomplerts />}
          {ORDRE_ESTATS.filter((e) => grups.has(e)).map((e) => (
            <GrupEstat key={e} estat={e} items={grups.get(e)!} p={p} />
          ))}
        </div>
      )}
    </Seccio>
  );
}

function GrupEstat({ estat, items, p }: { estat: EstatCompromis; items: CompromisDossier[]; p: PreparacioDetall }) {
  const [obert, setObert] = useState(OBERTS_PER_DEFECTE.has(estat));
  const [tots, setTots] = useState(false);
  const c = CLASSES_COLOR[COLOR_ESTAT_COMPROMIS[estat]];
  const visibles = tots ? items : items.slice(0, 6);
  const id = `compromisos-${estat}`;
  return (
    <div className="rounded-small border border-border">
      <button
        type="button"
        aria-expanded={obert}
        aria-controls={id}
        onClick={() => setObert((o) => !o)}
        className="w-full min-h-[40px] flex items-center gap-8 px-10 text-left rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <span className={`w-[8px] h-[8px] rounded-full ${c.dot}`} aria-hidden />
        <span className="flex-1 text-[13px] font-semibold text-text-primary">{ESTAT_COMPROMIS_LABEL[estat]}</span>
        <span className="text-[11px] font-bold tabular-nums text-text-secondary">{items.length}</span>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id={id}>
          <ul className="divide-y divide-border border-t border-border">
            {visibles.map((x) => (
              <FilaCompromis key={x.id} c={x} p={p} />
            ))}
          </ul>
          {items.length > 6 && (
            <button
              type="button"
              onClick={() => setTots((t) => !t)}
              className="w-full min-h-[36px] text-[12px] font-semibold text-brand border-t border-border hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {tots ? "Mostra'n menys" : `Mostra'ls tots (${items.length})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function FilaCompromis({ c, p }: { c: CompromisDossier; p: PreparacioDetall }) {
  const { basePath, can } = useMunicipi();
  const grup = p.grups.find((g) => g.id === c.grupId) ?? null;
  const autor = p.regidors.find((r) => r.id === c.autorRegidorId) ?? null;
  return (
    <li className="px-10 py-8">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary">
        <span className="font-bold text-text-secondary tabular-nums">#{c.numero}</span>
        {grup && <GrupMarca grup={grup} className="!text-[11px]" />}
        {autor && <span>{autor.nom}</span>}
        {c.dataPle && <span>Ple del {dataCurta(c.dataPle)}</span>}
        {c.dataPrevista && <span className="text-text-secondary">Previst: {dataCurta(c.dataPrevista)}</span>}
        {c.tema && <span className="px-6 rounded-pill bg-background border border-border">{c.tema}</span>}
      </div>
      <p className="text-[13px] text-text-primary leading-snug mt-3">{c.text}</p>
      {c.cita && <p className="mt-4 border-l-2 border-slate-200 pl-8 text-[12px] italic text-text-secondary line-clamp-3">«{c.cita}»</p>}
      {c.darreraVerificacio && (
        <p className="mt-4 text-[11px] text-text-secondary">
          <span className="font-semibold">Darrera verificació:</span> {c.darreraVerificacio}
        </p>
      )}
      {can("plens") && (
        <Link
          href={`${basePath}/plens/${encodeURIComponent(c.pleId)}${c.inici != null ? `?t=${Math.floor(c.inici)}` : ""}`}
          className="mt-4 inline-flex items-center gap-4 min-h-[24px] text-[11px] font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
        >
          <PlayCircle size={12} aria-hidden /> Veure-ho al ple
        </Link>
      )}
    </li>
  );
}

export function TransversalTargeta({ t }: { t: NonNullable<PreparacioDetall["transversal"]> }) {
  const { basePath, can } = useMunicipi();
  return (
    <section aria-labelledby="materials-transversal-titol" className="rounded-card border border-indigo-200 bg-indigo-50/60 p-14 sm:p-16">
      <div className="flex items-start gap-10">
        <span className="w-[28px] h-[28px] rounded-small bg-surface border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0" aria-hidden>
          <Layers size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="materials-transversal-titol" className="text-[15px] font-semibold text-text-primary">
            Anàlisi transversal vigent
          </h3>
          <p className="text-[11px] text-indigo-800 mt-1">
            {t.acceptadaAt ? `Acceptada el ${dataCurta(t.acceptadaAt)}` : "Acceptada"} · {t.nPlens} {t.nPlens === 1 ? "ple analitzat" : "plens analitzats"}
          </p>
          {t.titular && <p className="text-[13px] text-text-primary leading-relaxed mt-8">{t.titular}</p>}
          <p className="text-[12px] text-text-secondary leading-relaxed mt-8">
            La IA la creuarà amb l&apos;ordre del dia i les mocions, i marcarà els elements que calgui revalidar perquè fets posteriors (decrets, acords,
            plens) els poden haver superat.
          </p>
          {can("plens") && (
            <Link
              href={`${basePath}/plens/ia`}
              className="mt-8 inline-flex items-center min-h-[28px] text-[12px] font-semibold text-indigo-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
            >
              Obre l&apos;anàlisi transversal
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
