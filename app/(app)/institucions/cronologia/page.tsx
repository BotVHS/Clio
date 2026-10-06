"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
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
          <select value={institucio} onChange={(e) => setInstitucio(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface">
            <option value="">Totes les actives</option>
            {(inst?.items ?? []).filter((i) => i.actiu).map((i) => <option key={i.slug} value={i.slug}>{i.nom}</option>)}
          </select>
          <input type="date" value={desDe} onChange={(e) => setDesDe(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface" />
          <input type="date" value={finsA} onChange={(e) => setFinsA(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface" />
          <select value={importMin} onChange={(e) => setImportMin(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface">
            <option value="15000">≥ 15.000 €</option>
            <option value="50000">≥ 50.000 €</option>
            <option value="200000">≥ 200.000 €</option>
            <option value="1000000">≥ 1 M€</option>
          </select>
        </div>
      }
    >
      {isLoading ? <Card>Carregant…</Card> : perMes.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">Res en aquest període.</div>
      ) : (
        perMes.map(([mes, evs]) => (
          <div key={mes}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-8">{data(`${mes}-01`, "mes")} · {evs.length}</p>
            <div className="border-l-2 border-border ml-6 space-y-6">
              {evs.map((e) => (
                <Link key={`${e.tipus}-${e.id}`} href={e.ruta} className="block pl-14 relative hover:bg-slate-50 rounded py-4">
                  <span className="absolute -left-[6px] top-[11px] w-[10px] h-[10px] rounded-full border-2 border-surface" style={{ background: COLOR_TIPUS_DOC[e.tipus] }} />
                  <div className="flex items-center gap-6 flex-wrap text-[11px]">
                    <span className="text-text-tertiary w-[70px]">{data(e.data)}</span>
                    <Badge label={LABEL_TIPUS_DOC[e.tipus] ?? e.tipus} size="sm" color={COLOR_TIPUS_DOC[e.tipus]} />
                    {e.institucio && <span className="text-text-tertiary">{e.institucio.nom}</span>}
                    {e.import ? <span className="ml-auto font-semibold text-[12px] tabular-nums">{euro(e.import, true)}</span> : null}
                  </div>
                  <p className="text-[12px] text-text-primary mt-2 line-clamp-2">{e.titol}</p>
                  {e.detall && <p className="text-[11px] text-text-tertiary line-clamp-1">{e.detall}</p>}
                </Link>
              ))}
            </div>
          </div>
        ))
      )}
    </PaginaInstitucions>
  );
}
