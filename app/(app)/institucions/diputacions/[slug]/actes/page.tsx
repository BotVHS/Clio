"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ScrollText, ChevronDown, Loader2 } from "lucide-react";
import { useDiputacioActes } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

function formatDate(v: string): string {
  return new Date(v).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export default function DiputacioActesPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useDiputacioActes(slug);
  const items = data?.pages?.flatMap((p) => p.items) ?? [];

  return (
    <div className="max-w-3xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
          <ScrollText size={18} /> Actes
        </h1>
        <p className="text-[12px] text-text-tertiary mt-3">
          Actes i ordres del dia de Ple i Junta de Govern amb el text extret dels PDFs oficials (cercables a la cerca universal) i, si s&apos;han analitzat, resum i acords per IA.
        </p>
      </div>

      {isLoading ? (
        <Card>Carregant…</Card>
      ) : items.length === 0 ? (
        <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no hi ha actes sincronitzades per aquesta diputació.
        </div>
      ) : (
        <>
          <div className="space-y-6">
            {items.map((a) => (
              <Link key={a.id} href={`/institucions/diputacions/${slug}/actes/${a.id}`}>
                <Card hover>
                  <div className="flex items-center gap-8 flex-wrap">
                    <Badge label={a.organ} size="sm" color={a.organ === "Ple" ? "#0F4C81" : "#B45309"} />
                    {a.tipusDocument === "ORDRE_DIA" && <Badge label="Ordre del dia" size="sm" />}
                    {a.iaAt && <Badge label="Analitzada amb IA" size="sm" color="#7C3AED" />}
                    {a.textError && <span className="text-[11px] text-amber-700">{a.textError}</span>}
                    <span className="text-[12px] text-text-tertiary ml-auto">{formatDate(a.data)}</span>
                  </div>
                  <p className="text-[13px] font-medium text-text-primary mt-8">{a.titol || "Acta"}</p>
                  {a.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2">{a.resum}</p>}
                </Card>
              </Link>
            ))}
          </div>
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-slate-700 border border-border hover:border-slate-300 rounded-card bg-surface hover:bg-slate-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
            >
              {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
            </button>
          )}
        </>
      )}
    </div>
  );
}
