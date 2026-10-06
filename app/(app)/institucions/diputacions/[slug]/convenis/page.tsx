"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Handshake, ChevronDown, Loader2, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { useLlistaInstitucio } from "@/lib/institucions-hooks";
import { data, euro } from "@/components/institucions/format";

interface Conveni {
  id: string; externalId: string; titol: string; objecte: string | null; materia: string | null; seccio: string | null; signants: string | null;
  dataSignatura: string | null; dataVigencia: string | null; vigent: boolean | null; aportacio: string | null; pdfUrl: string | null;
}

export default function InstitucioConvenisPage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [vigent, setVigent] = useState(false);
  const id = sp.get("id");
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = useMemo(() => new URLSearchParams({ ...(qDeb ? { q: qDeb } : {}), ...(vigent ? { vigent: "1" } : {}), ...(id ? { id } : {}) }).toString(), [qDeb, vigent, id]);
  const { data: d, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useLlistaInstitucio<Conveni>(slug, "convenis", qs);
  const items = d?.pages.flatMap((p) => p.items) ?? [];
  const cap = d?.pages[0];
  return (
    <div className="max-w-4xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8"><Handshake size={18} /> Convenis</h1>
        <p className="text-[12px] text-text-tertiary mt-3">Registre de convenis de col·laboració i cooperació de la Generalitat (convenis amb ajuntaments, entitats i altres administracions).</p>
      </div>
      <div className="flex items-center gap-8 flex-wrap">
        <div className="flex-1 min-w-[220px]"><Input placeholder="Cerca per títol, objecte o signant…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className="text-[12px] flex items-center gap-4"><input type="checkbox" checked={vigent} onChange={(e) => setVigent(e.target.checked)} /> Només vigents</label>
      </div>
      {cap && <p className="text-[12px] text-text-tertiary">{cap.total.toLocaleString("ca-ES")} convenis · aportacions previstes {euro(cap.aportacioTotal ?? 0)}</p>}
      {isLoading ? <Card>Carregant…</Card> : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">Cap conveni. Sincronitza la font «Convenis» a la Configuració.</div>
      ) : (
        <div className="space-y-6">
          {items.map((c) => (
            <Card key={c.id} className={id === c.id ? "!border-brand" : ""}>
              <div className="flex items-start gap-10">
                <p className="flex-1 text-[13px] font-semibold text-text-primary leading-snug">{c.titol}</p>
                <p className="text-[14px] font-semibold tabular-nums">{Number(c.aportacio) ? euro(c.aportacio) : ""}</p>
              </div>
              {c.objecte && <p className="text-[12px] text-text-secondary mt-4 line-clamp-3">{c.objecte}</p>}
              <div className="flex items-center gap-6 mt-8 flex-wrap text-[11px] text-text-tertiary">
                {c.materia && <Badge label={c.materia} size="sm" color="#7C3AED" />}
                {c.vigent !== null && <Badge label={c.vigent ? "Vigent" : "No vigent"} size="sm" color={c.vigent ? "#15803D" : "#4B5563"} />}
                <span className="font-mono">{c.externalId}</span>
                {c.signants && <span className="truncate max-w-[360px]">· {c.signants}</span>}
                <span className="ml-auto">{data(c.dataSignatura)}</span>
                {c.pdfUrl && <a href={c.pdfUrl} target="_blank" rel="noopener noreferrer" className="hover:text-text-primary inline-flex items-center gap-2"><FileText size={12} /> PDF</a>}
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
