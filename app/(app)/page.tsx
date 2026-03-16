"use client";

import { useSession } from "next-auth/react";
import { useIntervencions, useSessions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MiniCalendar } from "@/components/ui/MiniCalendar";
import { Calendar, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const tipusLabels: Record<string, string> = {
  PREGUNTA_PRESIDENT: "Pregunta al President",
  PREGUNTA_GOVERN: "Pregunta al Govern",
  DEFENSA_PROPOSICIO: "Defensa",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA: "Sessió inf.",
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

const tipusPleLabels: Record<string, string> = {
  ORDINARI: "Ple Ordinari", EXTRAORDINARI: "Ple Extraordinari",
  CONTROL: "Ple de Control", PRESSUPOSTOS: "Ple de Pressupostos",
  MONOGRAFIC: "Ple Monogràfic", INVESTIDURA: "Ple d'Investidura",
};
function sessioLabel(s: { comissio: { nom: string } | null; tipusPle: string | null; tipusSessio: string }) {
  if (s.comissio) return s.comissio.nom;
  if (s.tipusPle && tipusPleLabels[s.tipusPle]) return tipusPleLabels[s.tipusPle];
  return s.tipusSessio === "PLE" ? "Ple" : "Sessió";
}
function sessioColor(s: { comissio: { color: string } | null }) {
  return s.comissio?.color ?? "#374151";
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const now = new Date();
  const { data: sessionsData } = useSessions(now.getFullYear(), now.getMonth() + 1);
  const {
    data: intervencionsData,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useIntervencions();

  const today = formatDate(new Date().toISOString());
  const firstName = session?.user?.name?.split(" ")[0] || "Hola";
  const nextSession = sessionsData?.find((s) => new Date(s.data) >= now);
  const allIntervencions = intervencionsData?.pages?.flatMap((p) => p.items) || [];

  return (
    <div className="lg:grid lg:grid-cols-[1fr_260px] lg:gap-40 lg:items-start lg:max-w-4xl">
      {/* Main column */}
      <div className="space-y-32">
        <div>
          <h1 className="text-page-title">Hola, {firstName}</h1>
          <p className="text-text-secondary text-[14px] mt-4 capitalize">{today}</p>
        </div>

        {/* Propera sessió — only on mobile (desktop sees it in calendar) */}
        <section className="lg:hidden">
          <p className="text-section-label uppercase text-text-tertiary mb-12">PROPERA SESSIÓ</p>
          {nextSession ? (
            <Card hover onClick={() => router.push("/agenda")}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-8 mb-4">
                    <Badge label={sessioLabel(nextSession)} color={sessioColor(nextSession)} size="sm" />
                    {nextSession.hora && <span className="text-[12px] text-text-tertiary">{nextSession.hora}</span>}
                  </div>
                  <p className="text-[14px] text-text-secondary mt-4">
                    {formatShortDate(String(nextSession.data))}
                  </p>
                  {nextSession.descripcio && (
                    <p className="text-[13px] text-text-secondary mt-4">{nextSession.descripcio}</p>
                  )}
                </div>
                <Calendar size={18} className="text-text-tertiary mt-4" />
              </div>
            </Card>
          ) : (
            <p className="text-[14px] text-text-tertiary">Cap sessió propera</p>
          )}
        </section>

        {/* Últimes intervencions */}
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">ÚLTIMES INTERVENCIONS</p>
          <div className="space-y-8">
            {isLoading ? (
              <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
            ) : allIntervencions.length > 0 ? (
              <>
                {allIntervencions.map((item) => (
                  <Link key={item.id} href={`/intervencio/${item.id}`}>
                    <Card hover className="mb-8">
                      <div className="flex items-center gap-8 mb-4">
                        {item.comissio && <Badge label={item.comissio.nom} color={item.comissio.color} size="sm" />}
                        <span className="text-[12px] text-text-tertiary">{formatShortDate(String(item.data))}</span>
                        {item.tipusIntervencio && (
                          <span className="text-[11px] text-text-tertiary">
                            {tipusLabels[item.tipusIntervencio] || ""}
                          </span>
                        )}
                      </div>
                      <p className="text-[14px] font-medium leading-snug">{item.politic}</p>
                      {item.grup && <p className="text-[12px] text-text-tertiary mt-2">{item.grup}</p>}
                      {item.temesPrincipals?.length > 0 && (
                        <div className="flex gap-4 mt-8 flex-wrap">
                          {item.temesPrincipals.slice(0, 3).map((t: string) => (
                            <Badge key={t} label={t} size="sm" />
                          ))}
                        </div>
                      )}
                    </Card>
                  </Link>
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
        {nextSession && (
          <div>
            <p className="text-section-label uppercase text-text-tertiary mb-8">PROPERA SESSIÓ</p>
            <Card hover onClick={() => router.push(`/agenda?sessio=${nextSession.id}`)}>
              <div className="flex items-center gap-8 mb-4">
                <Badge label={sessioLabel(nextSession)} color={sessioColor(nextSession)} size="sm" />
                {nextSession.hora && <span className="text-[12px] text-text-tertiary">{nextSession.hora}</span>}
              </div>
              <p className="text-[14px] text-text-secondary">{formatShortDate(String(nextSession.data))}</p>
              {nextSession.descripcio && (
                <p className="text-[13px] text-text-tertiary mt-4">{nextSession.descripcio}</p>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
