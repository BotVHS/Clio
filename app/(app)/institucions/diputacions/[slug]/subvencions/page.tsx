"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { HandCoins, ChevronDown, Loader2, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { useLlistaInstitucio } from "@/lib/institucions-hooks";
import { data, euro } from "@/components/institucions/format";

interface Subvencio {
  id: string; convocatoria: string | null; objecte: string | null; beneficiari: string | null; nifBeneficiari: string | null; tipusBeneficiari: string | null;
  import: string | null; dataConcessio: string | null; any: number | null; finalitat: string | null; instrument: string | null; organ: string | null; codiBdns: string | null; basesUrl: string | null;
}

export default function InstitucioSubvencionsPage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [qDeb, setQDeb] = useState(q);
  const [any, setAny] = useState("");
  const [ordre, setOrdre] = useState("data");
  const [beneficiari, setBeneficiari] = useState(sp.get("beneficiari") ?? "");
  const id = sp.get("id");
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = useMemo(() => new URLSearchParams({ ...(qDeb ? { q: qDeb } : {}), ...(any ? { any } : {}), ...(beneficiari ? { beneficiari } : {}), ...(id ? { id } : {}), ordre }).toString(), [qDeb, any, beneficiari, id, ordre]);
  const { data: d, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useLlistaInstitucio<Subvencio>(slug, "subvencions", qs);
  const items = d?.pages.flatMap((p) => p.items) ?? [];
  const cap = d?.pages[0];

  return (
    <div className="max-w-4xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8"><HandCoins size={18} /> Subvencions</h1>
        <p className="text-[12px] text-text-tertiary mt-3">Concessions registrades al RAISC (Registre de subvencions i ajuts de Catalunya), inclosos els organismes dependents.</p>
      </div>
      {!!cap?.anys?.length && (
        <div className="flex gap-6 flex-wrap">
          {cap.anys.slice(0, 10).map((a) => (
            <button key={a.any} onClick={() => setAny(any === String(a.any) ? "" : String(a.any))} className={`px-10 py-6 rounded-card border text-left ${any === String(a.any) ? "border-brand bg-brand-light" : "border-border bg-surface"}`}>
              <p className="text-[11px] text-text-tertiary">{a.any}</p>
              <p className="text-[13px] font-bold tabular-nums">{euro(a.import, true)}</p>
              <p className="text-[10px] text-text-tertiary">{a.n.toLocaleString("ca-ES")} concessions</p>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-8 flex-wrap">
        <div className="flex-1 min-w-[220px]"><Input placeholder="Cerca per convocatòria, beneficiari, NIF, finalitat…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select value={ordre} onChange={(e) => setOrdre(e.target.value)} className="h-[36px] rounded-card border border-border bg-surface px-10 text-[12px]">
          <option value="data">Més recents</option>
          <option value="import">Import més alt</option>
        </select>
        {beneficiari && <button onClick={() => setBeneficiari("")}><Badge label={`${beneficiari} ✕`} size="sm" /></button>}
      </div>
      {cap && <p className="text-[12px] text-text-tertiary">{cap.total.toLocaleString("ca-ES")} concessions · {euro(cap.importTotal ?? 0)}</p>}
      {isLoading ? <Card>Carregant…</Card> : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">Cap subvenció. Sincronitza la font «Subvencions» a la Configuració.</div>
      ) : (
        <div className="space-y-6">
          {items.map((s) => (
            <Card key={s.id} className={id === s.id ? "!border-brand" : ""}>
              <div className="flex items-start gap-10">
                <div className="flex-1 min-w-0">
                  <button onClick={() => s.beneficiari && setBeneficiari(s.beneficiari)} className="text-[13px] font-semibold text-text-primary hover:underline text-left">{s.beneficiari ?? "Beneficiari no publicable"}</button>
                  <p className="text-[12px] text-text-secondary mt-2">{s.convocatoria}</p>
                </div>
                <p className="text-[14px] font-semibold tabular-nums">{euro(s.import)}</p>
              </div>
              <div className="flex items-center gap-6 mt-8 flex-wrap text-[11px] text-text-tertiary">
                {s.finalitat && <Badge label={s.finalitat} size="sm" color="#15803D" />}
                {s.instrument && <span>{s.instrument}</span>}
                {s.organ && <span>· {s.organ}</span>}
                {s.nifBeneficiari && <span className="font-mono">· {s.nifBeneficiari}</span>}
                <span className="ml-auto">{data(s.dataConcessio)}</span>
                {s.basesUrl && <a href={s.basesUrl} target="_blank" rel="noopener noreferrer" className="hover:text-text-primary"><ExternalLink size={12} /></a>}
              </div>
            </Card>
          ))}
          {hasNextPage && (
            <button onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className="w-full py-12 text-[13px] text-text-secondary border border-border rounded-card bg-surface hover:bg-slate-50 flex items-center justify-center gap-6">
              {isFetchingNextPage ? <Loader2 size={12} className="animate-spin" /> : <ChevronDown size={12} />} Carregar més
            </button>
          )}
        </div>
      )}
    </div>
  );
}
