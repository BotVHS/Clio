"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Wallet } from "lucide-react";
import { useDiputacioPressupostos } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";

function formatEuro(v: string | number): string {
  const n = typeof v === "string" ? Number(v) : v;
  return n.toLocaleString("ca-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

export default function DiputacioPressupostosPage() {
  const { slug } = useParams<{ slug: string }>();
  const [any, setAny] = useState<number | undefined>(undefined);
  const { data, isLoading } = useDiputacioPressupostos(slug, any);

  // Un cop arriba la resposta amb l'any per defecte (el més recent), el fixem
  // a l'estat perquè el selector el mostri seleccionat.
  useEffect(() => {
    if (!any && data?.anySeleccionat) setAny(data.anySeleccionat);
  }, [any, data?.anySeleccionat]);

  const items = data?.items ?? [];
  const total = items.reduce((a, i) => a + Number(i.import), 0);

  return (
    <div className="max-w-3xl space-y-16">
      <div className="flex items-center justify-between flex-wrap gap-10">
        <div>
          <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
            <Wallet size={18} /> Pressupostos
          </h1>
          <p className="text-[12px] text-text-tertiary mt-3">
            Despesa per classificació econòmica — font: dataset obert de l&apos;AOC (sincronitzat automàticament).
          </p>
        </div>
        {!!data?.anys?.length && (
          <Select
            value={String(any ?? "")}
            onChange={(e) => setAny(Number(e.target.value))}
            options={data.anys.map((a) => ({ value: String(a), label: String(a) }))}
          />
        )}
      </div>

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no hi ha dades de pressupostos sincronitzades per aquesta diputació.
        </div>
      ) : (
        <>
          <Card className="flex items-center justify-between">
            <p className="text-[12px] text-text-tertiary uppercase tracking-wide font-bold">
              Pressupost total {any}
            </p>
            <p className="text-[20px] font-bold text-text-primary tabular-nums">{formatEuro(total)}</p>
          </Card>
          <div className="space-y-6">
            {items.map((p) => (
              <Card key={p.id} className="flex items-center justify-between gap-12">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-text-primary truncate">{p.concepte || p.classificacioCodi || "—"}</p>
                  {p.classificacioCodi && <p className="text-[11px] text-text-tertiary font-mono">{p.classificacioCodi}</p>}
                </div>
                <p className="text-[14px] font-semibold text-text-primary tabular-nums flex-shrink-0">{formatEuro(p.import)}</p>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
