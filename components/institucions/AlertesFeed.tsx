"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, ExternalLink, Loader2, Sparkles, Star, Check, X, RotateCcw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAlerta, useAlertes, useActualitzaAlerta, useRedactaAlerta, type Alerta } from "@/lib/institucions-hooks";
import { COLOR_SEVERITAT, LABEL_REGLA, data, euro } from "./format";

const ESTATS = [
  { id: "", label: "Pendents" },
  { id: "DESTACADA", label: "Destacades" },
  { id: "REVISADA", label: "Revisades" },
  { id: "DESCARTADA", label: "Descartades" },
];

function DetallAlerta({ alerta, potEditar }: { alerta: Alerta; potEditar: boolean }) {
  const { data: d, isLoading } = useAlerta(alerta.id);
  const redacta = useRedactaAlerta();
  const toast = useToast();
  if (isLoading || !d) return <p className="text-[12px] text-text-tertiary mt-10">Carregant detall…</p>;
  const r = d.registres;
  const slug = d.diputacio.slug;
  return (
    <div className="mt-12 space-y-12 border-t border-border pt-12">
      {d.redaccioIa ? (
        <div className="rounded-card bg-slate-50 border border-slate-200 p-12">
          <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary flex items-center gap-4"><Sparkles size={11} /> Anàlisi IA</p>
          <p className="text-[12px] text-text-secondary mt-6 leading-relaxed whitespace-pre-line">{d.redaccioIa}</p>
        </div>
      ) : null}
      {potEditar && (
        <Button
          size="sm"
          variant="secondary"
          loading={redacta.isPending}
          onClick={() => redacta.mutate(alerta.id, { onError: (e) => toast.error(e instanceof Error ? e.message : "Error") })}
        >
          <Sparkles size={12} /> {d.redaccioIa ? "Torna a redactar amb IA" : "Explica-ho amb IA"}
        </Button>
      )}
      {r.licitacions.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary mb-6">Contractes implicats ({r.licitacions.length})</p>
          <div className="space-y-4">
            {r.licitacions.map((l) => (
              <div key={l.id} className="flex items-start gap-8 text-[12px]">
                <Link href={`/institucions/diputacions/${slug}/licitacions?id=${l.id}`} className="flex-1 text-text-primary hover:underline">{l.objecte}</Link>
                <span className="text-text-tertiary whitespace-nowrap">{data(l.dataAdjudicacio)}</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{euro(l.importAdjudicacio)}</span>
                {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary"><ExternalLink size={12} /></a>}
              </div>
            ))}
          </div>
        </div>
      )}
      {r.subvencions.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary mb-6">Subvencions implicades ({r.subvencions.length})</p>
          {r.subvencions.map((s) => (
            <div key={s.id} className="flex items-start gap-8 text-[12px]">
              <Link href={`/institucions/diputacions/${slug}/subvencions?id=${s.id}`} className="flex-1 hover:underline">{s.beneficiari ?? "—"} · {s.convocatoria}</Link>
              <span className="text-text-tertiary whitespace-nowrap">{data(s.dataConcessio)}</span>
              <span className="font-semibold tabular-nums">{euro(s.import)}</span>
            </div>
          ))}
        </div>
      )}
      {r.convenis.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary mb-6">Convenis</p>
          {r.convenis.map((c) => (
            <div key={c.id} className="flex items-start gap-8 text-[12px]">
              <Link href={`/institucions/diputacions/${slug}/convenis?id=${c.id}`} className="flex-1 hover:underline">{c.titol}</Link>
              <span className="font-semibold tabular-nums">{euro(c.aportacio)}</span>
            </div>
          ))}
        </div>
      )}
      {r.retribucions.length > 0 && (
        <div className="text-[12px] space-y-2">
          {r.retribucions.map((x) => (
            <p key={x.id}>{x.any}: {x.nom} ({x.carrec ?? "—"}) — <b>{euro(x.importAnualBrut)}</b></p>
          ))}
        </div>
      )}
      {r.actes.length > 0 && (
        <div className="text-[12px]">
          {r.actes.map((a) => (
            <Link key={a.id} href={`/institucions/diputacions/${slug}/actes/${a.id}`} className="hover:underline block">{a.titol ?? a.organ} · {data(a.data)}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function AlertaItem({ alerta, potEditar, obert, onToggle, mostraInstitucio }: { alerta: Alerta; potEditar: boolean; obert: boolean; onToggle: () => void; mostraInstitucio: boolean }) {
  const actualitza = useActualitzaAlerta();
  const canvia = (estat: string) => actualitza.mutate({ id: alerta.id, estat });
  return (
    <Card className="border-l-[3px]" style={{ borderLeftColor: COLOR_SEVERITAT[alerta.severitat] }}>
      <div className="flex items-start gap-10">
        <button onClick={onToggle} className="flex-1 text-left min-w-0">
          <div className="flex items-center gap-6 flex-wrap">
            <Badge label={alerta.severitat} size="sm" color={COLOR_SEVERITAT[alerta.severitat]} />
            <Badge label={LABEL_REGLA[alerta.regla] ?? alerta.regla} size="sm" />
            {mostraInstitucio && <Badge label={alerta.diputacio.nom} size="sm" color={alerta.diputacio.colorPrimari ?? "#4B5563"} />}
            {alerta.estat !== "NOVA" && <Badge label={alerta.estat.toLowerCase()} size="sm" color="#0F4C81" />}
            <span className="text-[11px] text-text-tertiary ml-auto">{data(alerta.data)}</span>
          </div>
          <p className="text-[13px] font-semibold text-text-primary mt-6">{alerta.titol}</p>
          <p className="text-[12px] text-text-secondary mt-4 leading-relaxed">{alerta.descripcio}</p>
        </button>
        <div className="flex flex-col items-end gap-6 flex-shrink-0">
          {alerta.import && <span className="text-[14px] font-bold tabular-nums">{euro(alerta.import, true)}</span>}
          <button onClick={onToggle} className="text-text-tertiary hover:text-text-primary" aria-label="Detall">
            {obert ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>
      {potEditar && (
        <div className="flex items-center gap-6 mt-10 flex-wrap">
          {alerta.estat !== "DESTACADA" && <Button size="sm" variant="ghost" onClick={() => canvia("DESTACADA")}><Star size={12} /> Destaca</Button>}
          {alerta.estat !== "REVISADA" && <Button size="sm" variant="ghost" onClick={() => canvia("REVISADA")}><Check size={12} /> Revisada</Button>}
          {alerta.estat !== "DESCARTADA" && <Button size="sm" variant="ghost" onClick={() => canvia("DESCARTADA")}><X size={12} /> Descarta</Button>}
          {alerta.estat !== "NOVA" && <Button size="sm" variant="ghost" onClick={() => canvia("NOVA")}><RotateCcw size={12} /> Torna a pendent</Button>}
        </div>
      )}
      {obert && <DetallAlerta alerta={alerta} potEditar={potEditar} />}
    </Card>
  );
}

/** Feed d'alertes amb filtres (per a totes les institucions o només una). */
export function AlertesFeed({ institucio, potEditar, idInicial }: { institucio?: string; potEditar: boolean; idInicial?: string | null }) {
  const [severitat, setSeveritat] = useState("");
  const [regla, setRegla] = useState("");
  const [estat, setEstat] = useState("");
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [ordre, setOrdre] = useState("data");
  const [obert, setObert] = useState<string | null>(idInicial ?? null);
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (institucio) p.set("institucio", institucio);
    if (severitat) p.set("severitat", severitat);
    if (regla) p.set("regla", regla);
    if (estat) p.set("estat", estat);
    if (qDeb) p.set("q", qDeb);
    p.set("ordre", ordre);
    return p.toString();
  }, [institucio, severitat, regla, estat, qDeb, ordre]);
  const { data: d, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useAlertes(qs);
  const items = d?.pages.flatMap((p) => p.items) ?? [];
  const facetes = d?.pages[0]?.facetes;
  const total = d?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-12">
      <div className="flex items-center gap-6 flex-wrap">
        {ESTATS.map((e) => (
          <button key={e.id} onClick={() => setEstat(e.id)} className={`px-10 py-4 rounded-pill text-[12px] border ${estat === e.id ? "bg-brand text-white border-brand" : "border-border text-text-secondary hover:border-text-tertiary"}`}>
            {e.label}
          </button>
        ))}
        <span className="mx-4 h-[18px] w-px bg-border" />
        {["ALTA", "MITJANA", "BAIXA"].map((s) => (
          <button key={s} onClick={() => setSeveritat(severitat === s ? "" : s)} className={`px-10 py-4 rounded-pill text-[12px] border ${severitat === s ? "text-white" : "text-text-secondary"}`} style={severitat === s ? { background: COLOR_SEVERITAT[s], borderColor: COLOR_SEVERITAT[s] } : { borderColor: "var(--border, #E8EDF3)" }}>
            {s} {facetes?.severitat?.[s] !== undefined ? `(${facetes.severitat[s]})` : ""}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-8 flex-wrap">
        <div className="flex-1 min-w-[200px]"><Input placeholder="Cerca a les alertes (empresa, títol…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select value={regla} onChange={(e) => setRegla(e.target.value)} className="h-[36px] rounded-card border border-border bg-surface px-10 text-[12px]">
          <option value="">Totes les regles</option>
          {Object.entries(LABEL_REGLA).map(([k, v]) => (
            <option key={k} value={k}>{v}{facetes?.regla?.[k] !== undefined ? ` (${facetes.regla[k]})` : ""}</option>
          ))}
        </select>
        <select value={ordre} onChange={(e) => setOrdre(e.target.value)} className="h-[36px] rounded-card border border-border bg-surface px-10 text-[12px]">
          <option value="data">Més recents</option>
          <option value="import">Més import</option>
          <option value="creacio">Detectades darrer</option>
        </select>
      </div>
      <p className="text-[12px] text-text-tertiary">{total.toLocaleString("ca-ES")} alertes · indicis automàtics per revisar, no conclusions.</p>
      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Cap alerta amb aquests filtres. Les alertes es generen en sincronitzar (Configuració → «Sincronitza ara» o «Recalcula alertes»).
        </div>
      ) : (
        <div className="space-y-8">
          {items.map((a) => (
            <AlertaItem key={a.id} alerta={a} potEditar={potEditar} obert={obert === a.id} onToggle={() => setObert(obert === a.id ? null : a.id)} mostraInstitucio={!institucio} />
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
