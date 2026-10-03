"use client";

/**
 * Alertes de l'anàlisi (ordenades per gravetat) i creuament amb els plens:
 * acords i compromisos que el decret contradiu (vermell), compleix (verd),
 * desenvolupa o amb què es relaciona.
 */

import Link from "next/link";
import { AlertOctagon, AlertTriangle, ArrowUpRight, Ban, CircleCheck, Info, Link2, Network, Scale, ShieldAlert } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { TIPUS_ALERTA_LABEL, TIPUS_RELACIO_PLE_LABEL, type AnalisiDecretIA, type TipusRelacioPle } from "@/lib/municipi-decrets-ia";
import { SECCIONS, Seccio } from "./comu";

const GRAVETAT: Record<number, { label: string; card: string; barra: string; icon: React.ReactNode; text: string }> = {
  3: { label: "Alta", card: "border-red-200 bg-red-50", barra: "bg-red-500", icon: <AlertOctagon size={15} />, text: "text-red-800" },
  2: { label: "Mitjana", card: "border-amber-200 bg-amber-50", barra: "bg-amber-500", icon: <AlertTriangle size={15} />, text: "text-amber-900" },
  1: { label: "Baixa", card: "border-slate-200 bg-slate-50", barra: "bg-slate-400", icon: <Info size={15} />, text: "text-slate-800" },
};

export function AlertesDecret({ a }: { a: AnalisiDecretIA }) {
  const alertes = [...a.alertes].sort((x, y) => y.gravetat - x.gravetat);
  const compte = [3, 2, 1].map((g) => ({ g, n: alertes.filter((x) => x.gravetat === g).length })).filter((x) => x.n);
  return (
    <Seccio
      id={SECCIONS.alertes}
      titol="Alertes"
      icon={<ShieldAlert size={14} />}
      n={alertes.length}
      to={alertes.some((x) => x.gravetat >= 3) ? "red" : "default"}
      subtitol={
        alertes.length
          ? compte.map((c) => `${c.n} ${GRAVETAT[c.g].label.toLowerCase()}${c.n === 1 ? "" : "s"}`).join(" · ")
          : undefined
      }
    >
      {alertes.length === 0 ? (
        <p className="flex items-center gap-8 text-[13px] text-emerald-800">
          <CircleCheck size={15} className="text-emerald-600 shrink-0" aria-hidden />
          L&apos;anàlisi no ha detectat cap indici d&apos;irregularitat en aquest decret.
        </p>
      ) : (
        <ul className="space-y-8">
          {alertes.map((al, i) => {
            const g = GRAVETAT[al.gravetat] ?? GRAVETAT[1];
            return (
              <li key={i} className={`relative rounded-small border pl-16 pr-12 py-10 overflow-hidden ${g.card} ${g.text}`}>
                <span className={`absolute inset-y-0 left-0 w-[4px] ${g.barra}`} aria-hidden />
                <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                  <span aria-hidden className="inline-flex">{g.icon}</span>
                  <span className="text-[13px] font-bold">{TIPUS_ALERTA_LABEL[al.tipus]}</span>
                  <span className="ml-auto text-[10px] font-bold uppercase tracking-[1px]">
                    <span className="sr-only">Gravetat </span>
                    {g.label}
                  </span>
                </div>
                <p className="text-[13px] mt-4 leading-relaxed">{al.descripcio}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Seccio>
  );
}

const RELACIO: Record<TipusRelacioPle, { ordre: number; card: string; chip: string; icon: React.ReactNode }> = {
  CONTRADIU: { ordre: 0, card: "border-red-300 bg-red-50", chip: "bg-red-600 text-white", icon: <Ban size={11} /> },
  COMPLEIX: { ordre: 1, card: "border-emerald-200 bg-emerald-50", chip: "bg-emerald-600 text-white", icon: <CircleCheck size={11} /> },
  DESENVOLUPA: { ordre: 2, card: "border-sky-200 bg-sky-50/70", chip: "bg-sky-100 text-sky-800", icon: <Network size={11} /> },
  RELACIONAT: { ordre: 3, card: "border-border bg-surface", chip: "bg-slate-100 text-slate-700", icon: <Link2 size={11} /> },
};

export function CreuamentPlens({ a }: { a: AnalisiDecretIA }) {
  const { basePath, can } = useMunicipi();
  const veuPlens = can("plens");
  const rels = [...a.relacionsPle].sort((x, y) => RELACIO[x.relacio].ordre - RELACIO[y.relacio].ordre || (y.gravetat ?? 0) - (x.gravetat ?? 0));
  const n = (r: TipusRelacioPle) => rels.filter((x) => x.relacio === r).length;
  const resum = (["CONTRADIU", "COMPLEIX", "DESENVOLUPA", "RELACIONAT"] as const)
    .filter((r) => n(r))
    .map((r) => `${n(r)} ${TIPUS_RELACIO_PLE_LABEL[r].toLowerCase()}`)
    .join(" · ");

  return (
    <Seccio
      id={SECCIONS.plens}
      titol="Creuament amb els plens"
      icon={<Scale size={14} />}
      n={rels.length}
      to={n("CONTRADIU") ? "red" : "default"}
      subtitol={rels.length ? resum : "Acords aprovats i compromisos del municipi relacionats amb aquest decret"}
    >
      {rels.length === 0 ? (
        <p className="text-[13px] text-text-secondary leading-relaxed">
          No s&apos;ha trobat cap acord de ple ni compromís relacionat. Les anàlisis anteriors a aquesta funció no en tenen: si cal, torna a analitzar el decret.
        </p>
      ) : (
        <ul className="space-y-8">
          {rels.map((r, i) => {
            const c = RELACIO[r.relacio];
            return (
              <li key={i} className={`rounded-small border px-12 py-10 ${c.card}`}>
                <div className="flex flex-wrap items-center gap-6">
                  <span className={`inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1px] px-6 py-[2px] rounded-pill ${c.chip}`}>
                    <span aria-hidden className="inline-flex">{c.icon}</span>
                    {TIPUS_RELACIO_PLE_LABEL[r.relacio]}
                  </span>
                  <span className="text-[11px] font-semibold text-text-secondary">{r.tipus === "ACORD" ? "Acord de ple" : "Compromís"}</span>
                  {r.gravetat != null && r.relacio === "CONTRADIU" && (
                    <span className="text-[10px] font-bold uppercase tracking-[1px] text-red-800 ml-auto">Gravetat {r.gravetat === 3 ? "alta" : r.gravetat === 2 ? "mitjana" : "baixa"}</span>
                  )}
                </div>
                <blockquote className="mt-8 border-l-2 border-slate-300 pl-10 text-[13px] text-text-primary leading-relaxed">
                  {r.referencia}
                </blockquote>
                <p className="mt-6 text-[13px] text-text-secondary leading-relaxed">{r.explicacio}</p>
                {veuPlens && (r.pleId || r.compromisId) && (
                  <div className="mt-8 flex flex-wrap gap-x-14 gap-y-4 print:hidden">
                    {r.pleId && (
                      <Link href={`${basePath}/plens/${r.pleId}`} className="inline-flex items-center gap-4 min-h-[28px] text-[12px] font-semibold text-brand hover:underline underline-offset-2">
                        Obre el ple <ArrowUpRight size={12} aria-hidden />
                      </Link>
                    )}
                    {r.compromisId && (
                      <Link
                        href={`${basePath}/plens/ia?s=compromisos&compromis=${encodeURIComponent(r.compromisId)}`}
                        className="inline-flex items-center gap-4 min-h-[28px] text-[12px] font-semibold text-brand hover:underline underline-offset-2"
                      >
                        Veure el compromís <ArrowUpRight size={12} aria-hidden />
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Seccio>
  );
}
