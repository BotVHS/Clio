"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { BadgeEuro } from "lucide-react";
import { useDiputacioRetribucions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";

function formatEuro(v: string | null): string {
  if (v === null) return "—";
  return Number(v).toLocaleString("ca-ES", { style: "currency", currency: "EUR" });
}

export default function DiputacioRetribucionsPage() {
  const { slug } = useParams<{ slug: string }>();
  const [any, setAny] = useState<number | undefined>(undefined);
  const { data, isLoading } = useDiputacioRetribucions(slug, any);

  useEffect(() => {
    if (!any && data?.anySeleccionat) setAny(data.anySeleccionat);
  }, [any, data?.anySeleccionat]);

  const items = data?.items ?? [];
  const totalElectes = items.filter((r) => (r.tipus ?? "ELECTE") === "ELECTE").reduce((a, r) => a + Number(r.importAnualBrut ?? 0), 0);

  return (
    <div className="max-w-3xl space-y-16">
      <div className="flex items-center justify-between flex-wrap gap-10">
        <div>
          <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
            <BadgeEuro size={18} /> Retribucions
          </h1>
          <p className="text-[12px] text-text-tertiary mt-3">
            Retribucions dels càrrecs electes (i del personal eventual quan es publica) — font: portal de transparència, sincronitzat automàticament. Es desa un històric per any per detectar increments.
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

      {items.length > 0 && (
        <p className="text-[12px] text-text-tertiary">
          {items.length} persones · cost anual d&apos;electes amb retribució: <b className="text-text-primary">{formatEuro(String(totalElectes))}</b>
        </p>
      )}

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no hi ha dades de retribucions sincronitzades per aquesta diputació.
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((r) => (
            <Card key={r.id}>
              <div className="flex items-start justify-between gap-10">
                <div>
                  <p className="text-[13px] font-semibold text-text-primary">{r.nom}</p>
                  {r.carrec && <p className="text-[12px] text-text-tertiary mt-2">{r.carrec}</p>}
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[14px] font-bold text-text-primary tabular-nums">{formatEuro(r.importAnualBrut)}</p>
                  {r.importAnyAnterior && r.importAnualBrut && Number(r.importAnualBrut) !== r.importAnyAnterior && (
                    <p className={`text-[11px] tabular-nums ${Number(r.importAnualBrut) > r.importAnyAnterior ? "text-red-700" : "text-green-700"}`}>
                      {Number(r.importAnualBrut) > r.importAnyAnterior ? "+" : ""}
                      {(((Number(r.importAnualBrut) - r.importAnyAnterior) / r.importAnyAnterior) * 100).toFixed(1)}% vs any anterior
                    </p>
                  )}
                </div>
              </div>
              <div className="flex gap-6 mt-8 flex-wrap">
                {r.grupPolitic && <Badge label={r.grupPolitic} size="sm" />}
                {r.regimDedicacio && <Badge label={r.regimDedicacio} size="sm" color="#0F4C81" />}
                {r.tipus === "EVENTUAL" && <Badge label="Personal eventual" size="sm" color="#B45309" />}
                {r.notes && <span className="text-[11px] text-text-tertiary">{r.notes}</span>}
                {r.dietaPerSessio && (
                  <span className="text-[11px] text-text-tertiary">
                    + {formatEuro(r.dietaPerSessio)} per assistència
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
