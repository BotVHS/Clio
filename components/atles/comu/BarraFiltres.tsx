"use client";

/**
 * Filtres de l'Atles (compartits pel mapa i la taula; desats a la URL).
 * Escriptori: selects en línia. Mòbil: botó «Filtres (n)» que obre un diàleg.
 * Sempre: xips dels filtres actius amb ×, i «Neteja els filtres».
 */

import { useId, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import type { AtlesEstatRef } from "@/lib/atles-contracte";
import { FILTRES_BUITS, nombreFiltresActius, type FiltresAtles } from "./filtres";
import { nomVegueria, TRAMS_POBLACIO, type IndexGeo } from "./geometria";
import { Button, Dialeg } from "./ui";

const OPCIONS_PRIO = [
  { v: "1", n: "Alta" },
  { v: "2", n: "Mitjana" },
  { v: "3", n: "Baixa" },
  { v: "0", n: "Sense prioritat" },
];
const OPCIONS_CAP = [
  { v: "0", n: "Sense cap de llista" },
  { v: "si", n: "Amb cap de llista" },
  { v: "1", n: "Designat, per confirmar" },
  { v: "2", n: "Confirmat" },
];
const OPCIONS_ORGAN = [
  { v: "0", n: "Sense comitè" },
  { v: "si", n: "Amb comitè" },
  { v: "1", n: "Provisional" },
  { v: "2", n: "Amb vacants" },
  { v: "3", n: "Complet" },
  { v: "4", n: "Mandat caducat" },
];

interface Props {
  filtres: FiltresAtles;
  onCanvi: (f: Partial<FiltresAtles>) => void;
  index: IndexGeo | null;
  estats: ReadonlyArray<AtlesEstatRef>;
  /** Text del recompte per al botó del diàleg ("312 municipis") */
  resultats?: string;
  /** Desactiva els filtres que depenen de les dades (API no disponible) */
  senseDades?: boolean;
  /** Controls addicionals a la fila dels xips (p. ex. un interruptor) */
  accessoris?: React.ReactNode;
}

export function BarraFiltres({ filtres, onCanvi, index, estats, resultats, senseDades, accessoris }: Props) {
  const [obert, setObert] = useState(false);
  const n = nombreFiltresActius(filtres);
  const xips = xipsActius(filtres, index, estats);

  return (
    <div className="flex flex-col gap-8">
      <div className="hidden lg:flex flex-wrap items-end gap-8">
        <CampsFiltres filtres={filtres} onCanvi={onCanvi} index={index} estats={estats} senseDades={senseDades} compacte />
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <button
          type="button"
          onClick={() => setObert(true)}
          className="lg:hidden inline-flex items-center gap-6 h-36 px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary hover:bg-background"
          aria-haspopup="dialog"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          Filtres
          {n > 0 && <span className="ml-2 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-pill bg-brand text-white text-[11px] font-bold px-4">{n}</span>}
        </button>
        {xips.map((x) => (
          <span key={x.clau} className="inline-flex items-center gap-4 rounded-pill bg-brand-light text-brand text-[12px] font-medium pl-10 pr-2 h-28">
            {x.text}
            <button type="button" onClick={() => onCanvi(x.treu)} aria-label={`Treu el filtre: ${x.text}`} className="w-24 h-24 rounded-pill flex items-center justify-center hover:bg-brand/10">
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        {accessoris}
        {n > 0 && (
          <button type="button" onClick={() => onCanvi(FILTRES_BUITS)} className="text-[12px] font-semibold text-text-secondary hover:text-text-primary underline underline-offset-2 min-h-[28px] px-4">
            Neteja els filtres
          </button>
        )}
      </div>
      <Dialeg
        obert={obert}
        onTanca={() => setObert(false)}
        titol="Filtres"
        descripcio="S'apliquen al mapa i a la taula, i es desen a l'adreça de la pàgina."
        peu={
          <>
            {n > 0 && (
              <Button variant="ghost" onClick={() => onCanvi(FILTRES_BUITS)}>
                Neteja
              </Button>
            )}
            <Button onClick={() => setObert(false)}>{resultats ? `Mostra ${resultats}` : "Fet"}</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-12">
          <CampsFiltres filtres={filtres} onCanvi={onCanvi} index={index} estats={estats} senseDades={senseDades} />
        </div>
      </Dialeg>
    </div>
  );
}

function CampsFiltres({ filtres: f, onCanvi, index, estats, senseDades, compacte }: Omit<Props, "resultats" | "accessoris"> & { compacte?: boolean }) {
  const comarques = index ? (f.veg ? index.comarquesOrdenades.filter((c) => c.vegueries.includes(f.veg!)) : index.comarquesOrdenades) : [];
  return (
    <>
      <Camp etiqueta="Vegueria" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.veg ?? ""} onChange={(e) => onCanvi({ veg: e.target.value || null, com: null })} className={sel(compacte)}>
            <option value="">Totes</option>
            {index?.vegueriesOrdenades.map((v) => (
              <option key={v.codi} value={v.codi}>
                {nomVegueria(v.nom)}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Comarca" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.com ?? ""} onChange={(e) => onCanvi({ com: e.target.value || null })} className={sel(compacte)}>
            <option value="">Totes</option>
            {comarques.map((c) => (
              <option key={c.codi} value={c.codi}>
                {c.nom}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Població" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.pob ?? ""} onChange={(e) => onCanvi({ pob: e.target.value || null })} className={sel(compacte)}>
            <option value="">Qualsevol</option>
            {TRAMS_POBLACIO.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nom}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Estat" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.estat ?? ""} disabled={senseDades} onChange={(e) => onCanvi({ estat: e.target.value || null })} className={sel(compacte)}>
            <option value="">Tots</option>
            {estats.map((e) => (
              <option key={e.clau} value={e.clau}>
                {e.nom}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Prioritat" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.prio ?? ""} disabled={senseDades} onChange={(e) => onCanvi({ prio: e.target.value || null })} className={sel(compacte)}>
            <option value="">Totes</option>
            {OPCIONS_PRIO.map((o) => (
              <option key={o.v} value={o.v}>
                {o.n}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Cap de llista" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.cap ?? ""} disabled={senseDades} onChange={(e) => onCanvi({ cap: e.target.value || null })} className={sel(compacte)}>
            <option value="">Indiferent</option>
            {OPCIONS_CAP.map((o) => (
              <option key={o.v} value={o.v}>
                {o.n}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <Camp etiqueta="Comitè" compacte={compacte}>
        {(id) => (
          <select id={id} value={f.organ ?? ""} disabled={senseDades} onChange={(e) => onCanvi({ organ: e.target.value || null })} className={sel(compacte)}>
            <option value="">Indiferent</option>
            {OPCIONS_ORGAN.map((o) => (
              <option key={o.v} value={o.v}>
                {o.n}
              </option>
            ))}
          </select>
        )}
      </Camp>
      <label className={`inline-flex items-center gap-8 text-[13px] text-text-primary cursor-pointer ${compacte ? "h-32 self-end" : "min-h-[36px]"} ${senseDades ? "opacity-50" : ""}`}>
        <input type="checkbox" checked={f.alertes} disabled={senseDades} onChange={(e) => onCanvi({ alertes: e.target.checked })} className="w-16 h-16 accent-[#0f4c81]" />
        Amb alertes
      </label>
    </>
  );
}

const sel = (compacte?: boolean) =>
  `${compacte ? "h-32 text-[12px] w-[132px]" : "h-40 text-[14px] w-full"} rounded-small border border-border bg-surface px-8 text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50`;

function Camp({ etiqueta, children, compacte }: { etiqueta: string; children: (id: string) => React.ReactNode; compacte?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={compacte ? "text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary" : "text-[12px] font-semibold text-text-secondary"}>
        {etiqueta}
      </label>
      {children(id)}
    </div>
  );
}

/** Xips dels filtres actius (text llegible + com treure'l). */
export function xipsActius(f: FiltresAtles, index: IndexGeo | null, estats: ReadonlyArray<AtlesEstatRef>): Array<{ clau: string; text: string; treu: Partial<FiltresAtles> }> {
  const out: Array<{ clau: string; text: string; treu: Partial<FiltresAtles> }> = [];
  if (f.veg) out.push({ clau: "veg", text: `Vegueria: ${nomVegueria(index?.vegueria.get(f.veg)?.nom ?? f.veg)}`, treu: { veg: null } });
  if (f.com) out.push({ clau: "com", text: `Comarca: ${index?.comarca.get(f.com)?.nom ?? f.com}`, treu: { com: null } });
  if (f.pob) out.push({ clau: "pob", text: TRAMS_POBLACIO.find((t) => t.id === f.pob)?.nom ?? f.pob, treu: { pob: null } });
  if (f.estat) out.push({ clau: "estat", text: `Estat: ${estats.find((e) => e.clau === f.estat)?.nom ?? f.estat}`, treu: { estat: null } });
  if (f.prio) out.push({ clau: "prio", text: `Prioritat: ${OPCIONS_PRIO.find((o) => o.v === f.prio)?.n.toLowerCase()}`, treu: { prio: null } });
  if (f.cap) out.push({ clau: "cap", text: OPCIONS_CAP.find((o) => o.v === f.cap)?.n ?? "", treu: { cap: null } });
  if (f.organ) out.push({ clau: "organ", text: `Comitè: ${OPCIONS_ORGAN.find((o) => o.v === f.organ)?.n.toLowerCase()}`, treu: { organ: null } });
  if (f.alertes) out.push({ clau: "alertes", text: "Amb alertes", treu: { alertes: false } });
  return out;
}
