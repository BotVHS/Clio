"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LineChart } from "@/components/jovent/Charts";
import { euro } from "@/components/institucions/format";

interface Partida {
  id: string; anyExercici: number; classificacioCodi: string | null; concepte: string | null; nivell: number | null; import: string; importPrevist: string | null; importPagat: string | null;
}
interface Resposta {
  items: Partida[]; anys: number[]; anySeleccionat: number | null; fase: string; classificacio: string; tipusPartida: string;
  evolucio: Array<{ any: number; fase: string; tipusPartida: string; total: number }>;
}

const boto = (actiu: boolean) => `px-10 py-4 rounded-pill text-[12px] border ${actiu ? "bg-brand text-white border-brand" : "border-border text-text-secondary"}`;

export default function DiputacioPressupostosPage() {
  const { slug } = useParams<{ slug: string }>();
  const [any, setAny] = useState<number | null>(null);
  const [fase, setFase] = useState("APROVAT");
  const [classificacio, setClassificacio] = useState("economica");
  const [tipusPartida, setTipusPartida] = useState("D");
  const [nivell, setNivell] = useState(2);
  const qs = new URLSearchParams({ fase, classificacio, tipusPartida, nivell: String(nivell), ...(any ? { any: String(any) } : {}) }).toString();
  const { data: d, isLoading } = useQuery({
    queryKey: ["diputacio-pressupostos", slug, qs],
    queryFn: async () => {
      const r = await fetch(`/api/institucions/diputacions/${slug}/pressupostos?${qs}`);
      if (!r.ok) throw new Error("Error carregant el pressupost");
      return (await r.json()) as Resposta;
    },
  });
  const items = d?.items ?? [];
  const total = items.filter((i) => i.nivell === 1).reduce((a, i) => a + Number(i.import), 0);
  const evolAprovat = (d?.evolucio ?? []).filter((e) => e.fase === "APROVAT" && e.tipusPartida === "D").map((e) => ({ label: String(e.any), value: e.total }));
  const evolLiq = new Map((d?.evolucio ?? []).filter((e) => e.fase === "LIQUIDAT" && e.tipusPartida === "D").map((e) => [e.any, e.total]));

  return (
    <div className="max-w-4xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8"><Wallet size={18} /> Pressupostos</h1>
        <p className="text-[12px] text-text-tertiary mt-3">Pressupost aprovat i liquidació (obligacions reconegudes) per classificació econòmica o per programes — font: dades obertes de la Generalitat (2010 → avui).</p>
      </div>

      {evolAprovat.length > 1 && (
        <Card>
          <p className="text-[13px] font-bold">Despesa aprovada per any</p>
          <LineChart data={evolAprovat} height={150} />
          <div className="flex gap-10 flex-wrap mt-8 text-[11px] text-text-tertiary">
            {evolAprovat.slice(-6).map((e) => {
              const liq = evolLiq.get(Number(e.label));
              return <span key={e.label}><b className="text-text-primary">{e.label}</b> {euro(e.value, true)}{liq ? ` · liquidat ${euro(liq, true)} (${Math.round((liq / e.value) * 100)}%)` : ""}</span>;
            })}
          </div>
        </Card>
      )}

      <div className="flex items-center gap-6 flex-wrap">
        <button className={boto(fase === "APROVAT")} onClick={() => { setFase("APROVAT"); setAny(null); }}>Aprovat</button>
        <button className={boto(fase === "LIQUIDAT")} onClick={() => { setFase("LIQUIDAT"); setAny(null); }}>Liquidat</button>
        <span className="w-px h-[18px] bg-border mx-4" />
        <button className={boto(tipusPartida === "D")} onClick={() => setTipusPartida("D")}>Despeses</button>
        <button className={boto(tipusPartida === "I")} onClick={() => setTipusPartida("I")}>Ingressos</button>
        <span className="w-px h-[18px] bg-border mx-4" />
        <button className={boto(classificacio === "economica")} onClick={() => setClassificacio("economica")}>Econòmica</button>
        <button className={boto(classificacio === "funcional")} onClick={() => setClassificacio("funcional")} disabled={tipusPartida === "I"}>Per programes</button>
        <select value={nivell} onChange={(e) => setNivell(Number(e.target.value))} className="h-[30px] rounded border border-border px-6 bg-surface text-[12px]">
          <option value={1}>Capítols</option>
          <option value={2}>+ articles</option>
          <option value={3}>+ conceptes</option>
          <option value={4}>+ subconceptes</option>
        </select>
        {!!d?.anys?.length && (
          <select value={any ?? d.anySeleccionat ?? ""} onChange={(e) => setAny(Number(e.target.value))} className="h-[30px] rounded border border-border px-6 bg-surface text-[12px] ml-auto">
            {d.anys.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
      </div>

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no hi ha dades de pressupost. Sincronitza les fonts «Pressupost aprovat» i «Liquidació» a la Configuració.
        </div>
      ) : (
        <Card className="!p-0">
          <div className="flex items-center justify-between p-12 border-b border-border">
            <p className="text-[12px] text-text-tertiary">{d?.anySeleccionat} · {fase === "LIQUIDAT" ? "obligacions/drets reconeguts" : "pressupost inicial"}</p>
            <p className="text-[15px] font-bold tabular-nums">{euro(total)}</p>
          </div>
          <table className="w-full text-[12px]">
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <td className="p-8 font-mono text-text-tertiary w-[80px]" style={{ paddingLeft: 8 + ((p.nivell ?? 1) - 1) * 14 }}>{p.classificacioCodi}</td>
                  <td className={`p-8 ${p.nivell === 1 ? "font-semibold" : ""}`}>{p.concepte}</td>
                  {fase === "LIQUIDAT" && <td className="p-8 text-right text-text-tertiary tabular-nums">{p.importPrevist ? `de ${euro(p.importPrevist, true)}` : ""}</td>}
                  <td className={`p-8 text-right tabular-nums ${p.nivell === 1 ? "font-semibold" : ""}`}>{euro(p.import)}</td>
                  <td className="p-8 text-right text-text-tertiary w-[60px]">{total && p.nivell === 1 ? `${((Number(p.import) / total) * 100).toFixed(1)}%` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
