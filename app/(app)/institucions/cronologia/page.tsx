"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { EmptyState, FilterSelect, InstitucioLogo, SectionLabel, SkeletonRows, controlCls, tipusResultat } from "@/components/institucions/ui";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useCronologia, useInstitucions } from "@/lib/institucions-hooks";
import { COLOR_TIPUS_DOC, LABEL_TIPUS_DOC, data, euro } from "@/components/institucions/format";

export default function InstitucionsCronologiaPage() {
  const avui = new Date().toISOString().slice(0, 10);
  const [desDe, setDesDe] = useState(new Date(Date.now() - 120 * 86400_000).toISOString().slice(0, 10));
  const [finsA, setFinsA] = useState(avui);
  const [institucio, setInstitucio] = useState("");
  const [importMin, setImportMin] = useState("50000");
  const { data: inst } = useInstitucions();
  const qs = new URLSearchParams({ desDe, finsA, importMin, ...(institucio ? { institucio } : {}) }).toString();
  const { data: d, isLoading } = useCronologia(qs);
  const perMes = useMemo(() => {
    const m = new Map<string, NonNullable<typeof d>["items"]>();
    for (const e of d?.items ?? []) {
      const k = e.data.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return Array.from(m.entries());
  }, [d]);
  return (
    <PaginaInstitucions
      titol="Cronologia"
      descripcio="Línia de temps unificada: actes, grans contractes, subvencions, convenis i alertes rellevants."
      accions={
        <div className="flex items-center gap-6 flex-wrap text-[12px]">
          <FilterSelect label="Institució" value={institucio} onChange={setInstitucio} active={!!institucio}>
            <option value="">Totes les actives</option>
            {(inst?.items ?? []).filter((i) => i.actiu).map((i) => <option key={i.slug} value={i.slug}>{i.nom}</option>)}
          </FilterSelect>
          <input type="date" aria-label="Des de" value={desDe} onChange={(e) => setDesDe(e.target.value)} className={`${controlCls} !h-[32px] !w-auto text-[12px]`} />
          <input type="date" aria-label="Fins a" value={finsA} onChange={(e) => setFinsA(e.target.value)} className={`${controlCls} !h-[32px] !w-auto text-[12px]`} />
          <FilterSelect label="Import mínim" value={importMin} onChange={setImportMin}>
            <option value="15000">≥ 15.000 €</option>
            <option value="50000">≥ 50.000 €</option>
            <option value="200000">≥ 200.000 €</option>
            <option value="1000000">≥ 1 M€</option>
          </FilterSelect>
        </div>
      }
    >
      {isLoading ? (
        <SkeletonRows rows={6} avatar={false} />
      ) : perMes.length === 0 ? (
        <EmptyState icon={<History size={18} />} title="Res en aquest període" text="Amplia les dates o baixa l'import mínim." />
      ) : (
        perMes.map(([mes, evs]) => (
          <section key={mes} aria-label={data(`${mes}-01`, "mes")} className="space-y-8">
            <SectionLabel>
              <span className="capitalize">{data(`${mes}-01`, "mes")}</span>
              <span className="font-medium normal-case tracking-normal text-text-tertiary">· {evs.length}</span>
            </SectionLabel>
            <ol className="relative ml-[7px] border-l-2 border-border space-y-2">
              {evs.map((e) => {
                const t = tipusResultat(e.tipus);
                return (
                  <li key={`${e.tipus}-${e.id}`}>
                    <Link href={e.ruta} className="group block pl-16 pr-10 py-8 relative rounded-r-small hover:bg-surface hover:shadow-card transition-[background-color,box-shadow]">
                      <span className="absolute -left-[7px] top-[14px] w-[12px] h-[12px] rounded-full ring-[3px] ring-background" style={{ background: COLOR_TIPUS_DOC[e.tipus] ?? "#94a3b8" }} aria-hidden />
                      <div className="flex items-center gap-x-8 gap-y-2 flex-wrap text-[11px] text-text-secondary">
                        <span className="tabular-nums w-[78px] shrink-0">{data(e.data)}</span>
                        <span className={`inline-flex items-center h-[18px] px-6 rounded-[5px] text-[10px] font-semibold ${t.cls}`}>{LABEL_TIPUS_DOC[e.tipus] ?? e.tipus}</span>
                        {e.institucio && (
                          <span className="inline-flex items-center gap-4 min-w-0">
                            <InstitucioLogo nom={e.institucio.nom} size={14} />
                            <span className="truncate">{e.institucio.nom}</span>
                          </span>
                        )}
                        {e.import ? <span className="ml-auto font-semibold text-[12.5px] text-text-primary tabular-nums">{euro(e.import, true)}</span> : null}
                      </div>
                      <p className="text-[13px] text-text-primary group-hover:text-brand mt-4 line-clamp-2 leading-snug">{e.titol}</p>
                      {e.detall && <p className="text-[11.5px] text-text-tertiary line-clamp-1 mt-2">{e.detall}</p>}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </PaginaInstitucions>
  );
}
