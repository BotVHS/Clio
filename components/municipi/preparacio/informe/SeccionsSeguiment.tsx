"use client";

/**
 * Seccions finals de l'informe: agenda de preparació (llista de comprovació),
 * seguiment després del ple, dades quantitatives, limitacions i fonts.
 */

import { useEffect, useState } from "react";
import { BarChart3, BookOpen, CalendarCheck, CircleSlash, ListTodo } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { BarresHoritzontals, KpiTile, eurosCurts } from "@/components/municipi/decrets/ui";
import {
  TIPUS_FONT,
  TIPUS_FONT_LABEL,
  fmtEuros,
  ordenarPerPrioritat,
  type DadesQuantitatives,
  type InformePreparacio,
  type RefFont,
  type TascaPreparacio,
} from "@/lib/municipi-preparacio";
import { Bloc, Fonts, Vinyetes, dataCurta } from "../ui";
import { DadesClau, PrioritatXip, PuntRef } from "./comu";

// ─── Agenda ──────────────────────────────────────────────────────────────────

/** Les marques de «fet» es desen en aquest navegador (l'informe no es modifica) */
export function useMarques(clau: string, inicials: boolean[]) {
  const [marques, setMarques] = useState<boolean[]>(inicials);
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(clau);
      if (v) setMarques(JSON.parse(v) as boolean[]);
      else setMarques(inicials);
    } catch {
      /* sense localStorage */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau]);
  const commuta = (i: number) =>
    setMarques((prev) => {
      const n = [...prev];
      n[i] = !n[i];
      try {
        window.localStorage.setItem(clau, JSON.stringify(n));
      } catch {
        /* sense localStorage */
      }
      return n;
    });
  return [marques, commuta] as const;
}

export function SeccioAgenda({ items, informeId }: { items: TascaPreparacio[]; informeId: string }) {
  const ordenades = ordenarPerPrioritat(items);
  const [marques, commuta] = useMarques(`clio-preparacio-agenda-${informeId}`, ordenades.map((t) => t.fet));
  const fetes = ordenades.filter((_, i) => marques[i]).length;
  const pct = ordenades.length ? Math.round((fetes / ordenades.length) * 100) : 0;
  return (
    <Seccio id="informe-agendaPreparacio" titol="Agenda de preparació" icon={<ListTodo size={14} />} n={items.length}>
      <div className="flex items-center gap-10 mb-12">
        <div
          role="progressbar"
          aria-label="Tasques fetes"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${fetes} de ${ordenades.length} tasques fetes`}
          className="flex-1 h-[6px] rounded-full bg-slate-100 overflow-hidden"
        >
          <div className="h-full rounded-full bg-emerald-500 transition-all motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[12px] font-semibold text-text-secondary tabular-nums" aria-live="polite">
          {fetes} de {ordenades.length} fetes
        </span>
      </div>
      <ul className="space-y-4">
        {ordenades.map((t, i) => (
          <li key={i}>
            <label className="flex items-start gap-10 rounded-small px-8 py-8 min-h-[44px] cursor-pointer hover:bg-background">
              <input type="checkbox" checked={!!marques[i]} onChange={() => commuta(i)} className="mt-2 w-[18px] h-[18px] accent-[#059669] shrink-0" />
              <span className="flex-1 min-w-0">
                <span className={`block text-[13px] leading-snug ${marques[i] ? "line-through text-text-tertiary" : "text-text-primary"}`}>{t.tasca}</span>
                <span className="mt-3 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                  <PrioritatXip prioritat={t.prioritat} />
                  {t.responsable && <span>{t.responsable}</span>}
                  {t.abansDe && <span>· Abans de: {dataCurta(t.abansDe)}</span>}
                  <PuntRef numero={t.puntNumero} />
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-[11px] text-text-tertiary">Les marques es desen només en aquest navegador.</p>
    </Seccio>
  );
}

export function SeccioPostPle({ items }: { items: InformePreparacio["seguimentPostPle"] }) {
  return (
    <Seccio id="informe-seguimentPostPle" titol="Seguiment després del ple" icon={<CalendarCheck size={14} />} n={items.length}>
      <ol className="space-y-8">
        {items.map((s, i) => (
          <li key={i} className="flex gap-10">
            <span className="w-[22px] h-[22px] rounded-full bg-background border border-border text-[11px] font-bold text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] text-text-primary leading-relaxed">{s.accio}</p>
              {s.quan && <p className="text-[11px] text-text-secondary">Quan: {dataCurta(s.quan)}</p>}
              <Fonts fonts={s.fonts} className="mt-4" />
            </div>
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

// ─── Dades ───────────────────────────────────────────────────────────────────

export function SeccioDades({ d }: { d: DadesQuantitatives }) {
  const kpis = [
    d.nombreDecrets != null && { label: "Decrets", valor: d.nombreDecrets.toLocaleString("ca-ES"), detall: d.importTotalDecrets != null ? eurosCurts(d.importTotalDecrets) : undefined },
    d.nombreAcordsJunta != null && { label: "Acords de JGL", valor: d.nombreAcordsJunta.toLocaleString("ca-ES"), detall: d.importTotalJunta != null ? eurosCurts(d.importTotalJunta) : undefined },
    d.nombreDecrets == null && d.importTotalDecrets != null && { label: "Import decrets", valor: eurosCurts(d.importTotalDecrets) },
    d.nombreAcordsJunta == null && d.importTotalJunta != null && { label: "Import JGL", valor: eurosCurts(d.importTotalJunta) },
  ].filter(Boolean) as { label: string; valor: string; detall?: string }[];
  const perImport = d.perCategoria.some((c) => c.imports != null);
  return (
    <Seccio id="informe-dadesQuantitatives" titol="Dades" icon={<BarChart3 size={14} />} subtitol="Lectura de la IA: les xifres oficials són les dels decrets i acords de Clio">
      <div className="space-y-14">
        {kpis.length > 0 && (
          <div className="grid gap-8 grid-cols-2 lg:grid-cols-4">
            {kpis.map((k) => (
              <KpiTile key={k.label} label={k.label} valor={k.valor} detall={k.detall} />
            ))}
          </div>
        )}
        {d.perCategoria.length > 0 && (
          <Bloc titol="Per categoria">
            <BarresHoritzontals
              files={d.perCategoria.map((c, i) => ({
                clau: `${c.categoria}-${i}`,
                label: c.categoria,
                valor: perImport ? Math.round(c.imports ?? 0) : c.nombre ?? 0,
                detall: perImport && c.nombre != null ? `${c.nombre}` : !perImport && c.imports != null ? eurosCurts(c.imports) : undefined,
              }))}
              max={20}
              unitat={perImport ? " €" : ""}
            />
          </Bloc>
        )}
        {d.topBeneficiaris.length > 0 && (
          <Bloc titol="Principals beneficiaris">
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[1px] text-text-tertiary">
                    <th className="py-4 pr-8 font-bold">Beneficiari</th>
                    <th className="py-4 pr-8 font-bold text-right">Expedients</th>
                    <th className="py-4 font-bold text-right">Import</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.topBeneficiaris.map((b, i) => (
                    <tr key={i} className="align-top">
                      <td className="py-6 pr-8 text-text-primary">
                        {b.nom}
                        <Fonts fonts={b.fonts} className="mt-3" />
                      </td>
                      <td className="py-6 pr-8 text-right tabular-nums">{b.nombre ?? "—"}</td>
                      <td className="py-6 text-right tabular-nums font-semibold whitespace-nowrap">{fmtEuros(b.imports)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Bloc>
        )}
        <DadesClau items={d.destacades} titol="Altres xifres destacades" />
      </div>
    </Seccio>
  );
}

// ─── Limitacions i fonts ─────────────────────────────────────────────────────

export function SeccioLimitacions({ items }: { items: string[] }) {
  return (
    <Seccio id="informe-limitacions" titol="Limitacions" icon={<CircleSlash size={14} />} n={items.length} subtitol="El que la IA no ha pogut analitzar o falta al dossier">
      <Vinyetes items={items} />
    </Seccio>
  );
}

export function SeccioFontsConsultades({ fonts }: { fonts: RefFont[] }) {
  const grups = TIPUS_FONT.map((t) => ({ t, items: fonts.filter((f) => f.tipus === t) })).filter((g) => g.items.length);
  return (
    <Seccio id="informe-fontsConsultades" titol="Fonts consultades" icon={<BookOpen size={14} />} n={fonts.length}>
      <div className="space-y-10">
        {grups.map(({ t, items }) => (
          <Bloc key={t} titol={`${TIPUS_FONT_LABEL[t]} (${items.length})`}>
            <Fonts fonts={items} />
          </Bloc>
        ))}
      </div>
    </Seccio>
  );
}
