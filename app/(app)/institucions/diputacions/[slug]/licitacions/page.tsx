"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Gavel, Search, ChevronDown, Loader2, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { useLlistaInstitucio } from "@/lib/institucions-hooks";
import { data, euro } from "@/components/institucions/format";

interface Licitacio {
  id: string; expedient: string | null; objecte: string; adjudicatari: string | null; nifAdjudicatari: string | null; importAdjudicacio: string | null; importSenseIva: string | null;
  pressupostLicitacio: string | null; dataPublicacio: string | null; dataAdjudicacio: string | null; estat: string | null; url: string | null; font: string; organ: string | null;
  procediment: string | null; tipusContracte: string | null; ofertesRebudes: number | null; codiCpv: string | null; lot: string | null; durada: string | null;
}

const sel = "h-[36px] rounded-card border border-border bg-surface px-10 text-[12px] max-w-[220px]";

export default function DiputacioLicitacionsPage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [qDeb, setQDeb] = useState(q);
  const [font, setFont] = useState("");
  const [procediment, setProcediment] = useState("");
  const [tipusContracte, setTipusContracte] = useState("");
  const [any, setAny] = useState("");
  const [ordre, setOrdre] = useState("data");
  const [unaOferta, setUnaOferta] = useState(false);
  const [adjudicatari, setAdjudicatari] = useState(sp.get("adjudicatari") ?? "");
  const id = sp.get("id");
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = useMemo(
    () =>
      new URLSearchParams({
        ...(qDeb ? { q: qDeb } : {}), ...(font ? { font } : {}), ...(procediment ? { procediment } : {}), ...(tipusContracte ? { tipusContracte } : {}),
        ...(any ? { any } : {}), ...(unaOferta ? { unaOferta: "1" } : {}), ...(adjudicatari ? { adjudicatari } : {}), ...(id ? { id } : {}), ordre,
      }).toString(),
    [qDeb, font, procediment, tipusContracte, any, unaOferta, adjudicatari, id, ordre]
  );
  const { data: d, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useLlistaInstitucio<Licitacio>(slug, "licitacions", qs);
  const items = d?.pages.flatMap((p) => p.items) ?? [];
  const cap = d?.pages[0];
  const anyActual = new Date().getFullYear();

  return (
    <div className="max-w-4xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8"><Gavel size={18} /> Contractes i licitacions</h1>
        <p className="text-[12px] text-text-tertiary mt-3">
          Plataforma de serveis de contractació pública (licitacions, adjudicacions, formalitzacions) i Registre públic de contractes (contractes menors, modificacions i pròrrogues). Inclou organismes dependents.
        </p>
      </div>
      <Input placeholder="Cerca per objecte, empresa, NIF o expedient…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex items-center gap-6 flex-wrap">
        <select className={sel} value={font} onChange={(e) => setFont(e.target.value)}>
          <option value="">Totes les fonts</option>
          <option value="PSCP">Plataforma de contractació</option>
          <option value="RPC">Menors / modificacions (RPC)</option>
        </select>
        <select className={sel} value={procediment} onChange={(e) => setProcediment(e.target.value)}>
          <option value="">Tots els procediments</option>
          {(cap?.opcions?.procediments ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className={sel} value={tipusContracte} onChange={(e) => setTipusContracte(e.target.value)}>
          <option value="">Tots els tipus</option>
          {(cap?.opcions?.tipus ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className={sel} value={any} onChange={(e) => setAny(e.target.value)}>
          <option value="">Tots els anys</option>
          {Array.from({ length: 12 }, (_, i) => anyActual - i).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className={sel} value={ordre} onChange={(e) => setOrdre(e.target.value)}>
          <option value="data">Més recents</option>
          <option value="import">Import més alt</option>
        </select>
        <label className="text-[12px] flex items-center gap-4"><input type="checkbox" checked={unaOferta} onChange={(e) => setUnaOferta(e.target.checked)} /> Una sola oferta</label>
        {adjudicatari && <button onClick={() => setAdjudicatari("")}><Badge label={`${adjudicatari} ✕`} size="sm" /></button>}
      </div>
      {cap && <p className="text-[12px] text-text-tertiary">{cap.total.toLocaleString("ca-ES")} registres · {euro(cap.importTotal ?? 0)}</p>}

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          <Search size={20} className="mx-auto mb-8 text-text-tertiary" />
          Cap contracte amb aquests filtres.
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((l) => (
            <Card key={l.id} className={id === l.id ? "!border-brand" : ""}>
              <div className="flex items-start justify-between gap-10">
                <p className="text-[13px] font-medium text-text-primary leading-snug flex-1 line-clamp-3">{l.objecte}</p>
                <div className="text-right flex-shrink-0">
                  <p className="text-[14px] font-semibold tabular-nums">{euro(l.importAdjudicacio)}</p>
                  {l.pressupostLicitacio && <p className="text-[10px] text-text-tertiary">licitat {euro(l.pressupostLicitacio)} s/IVA</p>}
                </div>
              </div>
              <div className="flex items-center gap-6 mt-8 flex-wrap">
                {l.adjudicatari && <button onClick={() => setAdjudicatari(l.adjudicatari!)}><Badge label={l.adjudicatari} size="sm" /></button>}
                {l.estat && <Badge label={l.estat} size="sm" color={l.font === "RPC" ? "#B45309" : "#0F4C81"} />}
                {l.procediment && <span className="text-[11px] text-text-tertiary">{l.procediment}</span>}
                {l.ofertesRebudes !== null && <span className={`text-[11px] ${l.ofertesRebudes === 1 ? "text-red-700 font-semibold" : "text-text-tertiary"}`}>{l.ofertesRebudes} ofertes</span>}
                {l.expedient && <span className="text-[11px] text-text-tertiary font-mono">{l.expedient}{l.lot ? ` · lot ${l.lot}` : ""}</span>}
                <span className="text-[11px] text-text-tertiary ml-auto">{data(l.dataAdjudicacio ?? l.dataPublicacio)}</span>
                {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary"><ExternalLink size={12} /></a>}
              </div>
              {(l.organ || l.nifAdjudicatari || l.tipusContracte || l.durada) && (
                <p className="text-[11px] text-text-tertiary mt-4">{[l.tipusContracte, l.organ, l.nifAdjudicatari, l.durada, l.codiCpv && `CPV ${l.codiCpv}`].filter(Boolean).join(" · ")}</p>
              )}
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
