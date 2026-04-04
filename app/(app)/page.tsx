"use client";

import { useSession } from "next-auth/react";
import { useIntervencions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MiniCalendar } from "@/components/ui/MiniCalendar";
import { Plus } from "lucide-react";
import Link from "next/link";
import { PreviewableLink } from "@/components/ui/PreviewableLink";

const tipusLabels: Record<string, string> = {
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA: "Sessió inf.",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  DEBAT_GENERAL: "Debat",
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("ca-ES", {
    weekday: "long", day: "numeric", month: "long",
  });
}

function formatShortDate(date: string) {
  return new Date(date).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const {
    data: intervencionsData,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useIntervencions();

  const today = formatDate(new Date().toISOString());
  const firstName = session?.user?.name?.split(" ")[0] || "Hola";
  const allIntervencions = intervencionsData?.pages?.flatMap((p) => p.items) || [];

  return (
    <div className="lg:grid lg:grid-cols-[1fr_260px] lg:gap-40 lg:items-start lg:max-w-4xl">
      {/* Main column */}
      <div className="space-y-32">
        {/* Hero greeting */}
        <div className="relative overflow-hidden rounded-card bg-brand px-24 py-20 shadow-card-md">
          {/* Decorative circles */}
          <div className="absolute -top-12 -right-12 w-[120px] h-[120px] rounded-full bg-white/5 pointer-events-none" />
          <div className="absolute -bottom-16 right-24 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
          <p className="text-[11px] font-bold tracking-[2px] uppercase text-white/50 mb-6">Aliança Catalana · Clio</p>
          <h1 className="text-[26px] font-bold tracking-tight text-white leading-none">Hola, {firstName}</h1>
          <p className="text-[13px] text-white/60 mt-8 capitalize">{today}</p>
        </div>

        {/* Últimes intervencions */}
        <section>
          <div className="flex items-center gap-8 mb-12">
            <span className="w-[3px] h-[14px] rounded-full bg-brand" />
            <p className="text-section-label uppercase text-text-tertiary">ÚLTIMES INTERVENCIONS</p>
          </div>
          <div className="space-y-8">
            {isLoading ? (
              <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
            ) : allIntervencions.length > 0 ? (
              <>
                {allIntervencions.map((item) => (
                  <PreviewableLink key={item.id} id={item.id} href={`/intervencio/${item.id}`}>
                    <Card hover className="mb-8">
                      <div className="flex items-center gap-6 mb-6 flex-wrap">
                        {item.comissio && <Badge label={item.comissio.nom} color={item.comissio.color} size="sm" />}
                        {item.tipusIntervencio && (
                          <span className="text-[10px] font-semibold px-8 py-[3px] rounded-pill border border-border text-text-tertiary bg-background">
                            {tipusLabels[item.tipusIntervencio] || ""}
                          </span>
                        )}
                        <span className="text-[12px] text-text-tertiary ml-auto">{formatShortDate(String(item.data))}</span>
                      </div>
                      <p className="text-[14px] font-semibold leading-snug text-text-primary">{item.politic}</p>
                      {item.resum && (
                        <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{item.resum}</p>
                      )}
                      {item.temesPrincipals?.length > 0 && (
                        <div className="flex gap-4 mt-8 flex-wrap">
                          {item.temesPrincipals.slice(0, 3).map((t: string) => (
                            <Badge key={t} label={t} size="sm" />
                          ))}
                        </div>
                      )}
                    </Card>
                  </PreviewableLink>
                ))}
                {hasNextPage && (
                  <Button
                    variant="ghost"
                    className="w-full"
                    loading={isFetchingNextPage}
                    onClick={() => fetchNextPage()}
                  >
                    Carregar més
                  </Button>
                )}
              </>
            ) : (
              <p className="text-[14px] text-text-tertiary">Cap intervenció encara</p>
            )}
          </div>
        </section>

        <Link href="/nova">
          <Button variant="dashed" className="w-full mt-8">
            <Plus size={16} /> Nova intervenció
          </Button>
        </Link>
      </div>

      {/* Right column — calendar (desktop only) */}
      <div className="hidden lg:block sticky top-28 space-y-20">
        <MiniCalendar />
        {allIntervencions.length > 0 && (
          <div>
            <p className="text-section-label uppercase text-text-tertiary mb-8">INTERVENCIONS</p>
            {allIntervencions.slice(0, 3).map((item) => (
              <Link key={item.id} href={`/intervencio/${item.id}`}>
                <Card hover className="mb-8">
                  <div className="flex items-center gap-8 mb-4">
                    <span className="text-[12px] text-text-tertiary">{formatShortDate(String(item.data))}</span>
                    {item.tipusIntervencio && <span className="text-[11px] text-text-tertiary">{tipusLabels[item.tipusIntervencio] || ""}</span>}
                  </div>
                  <p className="text-[13px] font-medium leading-snug">{item.politic}</p>
                  {item.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2">{item.resum}</p>}
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
