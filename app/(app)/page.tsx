"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { useIntervencions } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MiniCalendar } from "@/components/ui/MiniCalendar";
import {
  Plus, FileText, Search, Calendar, Newspaper, File, Bell,
  ArrowRight, TrendingUp, Clock,
} from "lucide-react";
import Link from "next/link";
import { PreviewableLink } from "@/components/ui/PreviewableLink";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface DashboardData {
  statsTotal: number;
  statsThisMonth: number;
  unreadAlerts: number;
  recentFiles: { id: string; nom: string; mimetype: string | null; updatedAt: string }[];
  recentAlerts: {
    id: string;
    createdAt: string;
    terme: { terme: string };
    noticia: { id: string; titol: string; url: string; publicatAt: string; periodic: { nom: string } };
  }[];
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

const TIPUS_LABELS: Record<string, string> = {
  PREGUNTA_GOVERN:          "Pregunta al Govern",
  RESPOSTA_GOVERN:          "Resposta del Govern",
  DEFENSA_PROPOSICIO:       "Defensa",
  POSICIONAMENT:            "Posicionament",
  COMPAREIXENCA_EXPOSICIO:  "Compareixença",
  SESSIO_INFORMATIVA:       "Sessió inf.",
  PROPOSTA_RESOLUCIO:       "Proposta de resolució",
  DEBAT_GENERAL:            "Debat",
};

function formatShortDate(date: string) {
  return new Date(date).toLocaleDateString("ca-ES", { day: "numeric", month: "short" });
}

function formatFullDate(date: string) {
  return new Date(date).toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long" });
}

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime();
  const min  = Math.floor(diff / 60_000);
  if (min < 60) return `fa ${Math.max(1, min)}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `fa ${h}h`;
  return `fa ${Math.floor(h / 24)}d`;
}

function fileIcon(mimetype: string | null) {
  if (!mimetype) return <File size={14} className="text-text-tertiary" />;
  if (mimetype.startsWith("image/")) return <File size={14} className="text-blue-400" />;
  if (mimetype === "application/pdf") return <File size={14} className="text-red-400" />;
  if (mimetype.includes("word") || mimetype.includes("document")) return <File size={14} className="text-blue-500" />;
  if (mimetype.includes("sheet") || mimetype.includes("excel")) return <File size={14} className="text-green-500" />;
  return <File size={14} className="text-text-tertiary" />;
}

// ─── Dashboard ─────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { data: session } = useSession();
  const { data: intervencionsData, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useIntervencions();
  const allIntervencions = intervencionsData?.pages?.flatMap((p) => p.items) || [];
  const [dashData, setDashData]     = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(true);

  const today     = formatFullDate(new Date().toISOString());
  const firstName = session?.user?.name?.split(" ")[0] || "Hola";

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { setDashData(d); setDashLoading(false); })
      .catch(() => setDashLoading(false));
  }, []);

  return (
    <div className="lg:grid lg:grid-cols-[1fr_260px] lg:gap-40 lg:items-start lg:max-w-4xl">

      {/* ── Main column ─────────────────────────────────────────────────────── */}
      <div className="space-y-28">

        {/* Hero greeting */}
        <div className="relative overflow-hidden rounded-card bg-brand px-24 py-20 shadow-card-md">
          <div className="absolute -top-12 -right-12 w-[120px] h-[120px] rounded-full bg-white/5 pointer-events-none" />
          <div className="absolute -bottom-16 right-24 w-[80px] h-[80px] rounded-full bg-white/5 pointer-events-none" />
          <p className="text-[10px] font-bold tracking-[2px] uppercase text-white/50 mb-6">Aliança Catalana · Clio</p>
          <h1 className="text-[26px] font-bold tracking-tight text-white leading-none">Hola, {firstName}</h1>
          <p className="text-[13px] text-white/60 mt-8 capitalize">{today}</p>

          {/* Inline stats */}
          {!dashLoading && dashData && (
            <div className="flex items-center gap-20 mt-16 pt-16 border-t border-white/10">
              <div>
                <p className="text-[20px] font-bold text-white leading-none">{dashData.statsThisMonth}</p>
                <p className="text-[10px] text-white/50 mt-2">intervencions aquest mes</p>
              </div>
              <div className="w-px h-[32px] bg-white/15" />
              <div>
                <p className="text-[20px] font-bold text-white leading-none">{dashData.statsTotal}</p>
                <p className="text-[10px] text-white/50 mt-2">total intervencions</p>
              </div>
              {dashData.unreadAlerts > 0 && (
                <>
                  <div className="w-px h-[32px] bg-white/15" />
                  <div>
                    <p className="text-[20px] font-bold text-white leading-none">{dashData.unreadAlerts}</p>
                    <p className="text-[10px] text-white/50 mt-2">alertes no llegides</p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="grid grid-cols-3 gap-8">
          <Link href="/nova">
            <div className="flex flex-col items-center gap-6 p-12 bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-brand/30 transition-all group cursor-pointer">
              <div className="w-[32px] h-[32px] rounded-small bg-brand-light flex items-center justify-center group-hover:bg-brand transition-colors">
                <Plus size={15} className="text-brand group-hover:text-white transition-colors" />
              </div>
              <span className="text-[11px] font-medium text-text-secondary group-hover:text-text-primary transition-colors text-center">Nova intervenció</span>
            </div>
          </Link>
          <Link href="/intervencions?view=cerca">
            <div className="flex flex-col items-center gap-6 p-12 bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-brand/30 transition-all group cursor-pointer">
              <div className="w-[32px] h-[32px] rounded-small bg-background flex items-center justify-center group-hover:bg-brand/10 transition-colors">
                <Search size={15} className="text-text-tertiary group-hover:text-brand transition-colors" />
              </div>
              <span className="text-[11px] font-medium text-text-secondary group-hover:text-text-primary transition-colors text-center">Cerca</span>
            </div>
          </Link>
          <Link href="/intervencions?view=calendari">
            <div className="flex flex-col items-center gap-6 p-12 bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-brand/30 transition-all group cursor-pointer">
              <div className="w-[32px] h-[32px] rounded-small bg-background flex items-center justify-center group-hover:bg-brand/10 transition-colors">
                <Calendar size={15} className="text-text-tertiary group-hover:text-brand transition-colors" />
              </div>
              <span className="text-[11px] font-medium text-text-secondary group-hover:text-text-primary transition-colors text-center">Calendari</span>
            </div>
          </Link>
        </div>

        {/* Últimes intervencions */}
        <section>
          <div className="flex items-center justify-between mb-12">
            <div className="flex items-center gap-8">
              <span className="w-[3px] h-[14px] rounded-full bg-brand" />
              <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary">ÚLTIMES INTERVENCIONS</p>
            </div>
            <Link href="/intervencions" className="flex items-center gap-4 text-[12px] text-text-tertiary hover:text-brand transition-colors">
              Totes <ArrowRight size={12} />
            </Link>
          </div>
          <div className="space-y-8">
            {isLoading ? (
              <><CardSkeleton /><CardSkeleton /><CardSkeleton /></>
            ) : allIntervencions.length > 0 ? (
              <>
                {allIntervencions.slice(0, 5).map((item) => (
                  <PreviewableLink key={item.id} id={item.id} href={`/intervencio/${item.id}`}>
                    <Card hover className="mb-8">
                      <div className="flex items-center gap-6 mb-6 flex-wrap">
                        {item.comissio && <Badge label={item.comissio.nom} color={item.comissio.color} size="sm" />}
                        {item.tipusIntervencio && (
                          <span className="text-[10px] font-semibold px-8 py-[3px] rounded-pill border border-border text-text-tertiary bg-background">
                            {TIPUS_LABELS[item.tipusIntervencio] || ""}
                          </span>
                        )}
                        <span className="text-[12px] text-text-tertiary ml-auto">{formatShortDate(String(item.data))}</span>
                      </div>
                      <p className="text-[14px] font-semibold leading-snug text-text-primary">{item.politic}</p>
                      {item.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{item.resum}</p>}
                      {item.temesPrincipals?.length > 0 && (
                        <div className="flex gap-4 mt-8 flex-wrap">
                          {item.temesPrincipals.slice(0, 3).map((t: string) => <Badge key={t} label={t} size="sm" />)}
                        </div>
                      )}
                    </Card>
                  </PreviewableLink>
                ))}
                {allIntervencions.length > 5 && (
                  <Link href="/intervencions">
                    <Button variant="ghost" className="w-full">Veure totes les intervencions</Button>
                  </Link>
                )}
              </>
            ) : (
              <div className="text-center py-32 space-y-12">
                <FileText size={28} className="mx-auto text-text-tertiary opacity-30" />
                <p className="text-[14px] text-text-tertiary">Cap intervenció encara</p>
                <Link href="/nova"><Button variant="dashed"><Plus size={14} /> Nova intervenció</Button></Link>
              </div>
            )}
          </div>
        </section>

        {/* Arxius recents */}
        <section>
          <div className="flex items-center justify-between mb-12">
            <div className="flex items-center gap-8">
              <span className="w-[3px] h-[14px] rounded-full bg-brand/50" />
              <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary">ARXIUS RECENTS</p>
            </div>
            <Link href="/arxius" className="flex items-center gap-4 text-[12px] text-text-tertiary hover:text-brand transition-colors">
              Tots <ArrowRight size={12} />
            </Link>
          </div>

          {dashLoading ? (
            <div className="space-y-[2px]">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-10 px-12 py-10 rounded-card animate-pulse">
                  <div className="w-[28px] h-[28px] rounded-small bg-surface border border-border flex-shrink-0" />
                  <div className="flex-1 h-[13px] bg-surface rounded" />
                  <div className="w-[32px] h-[11px] bg-surface rounded" />
                </div>
              ))}
            </div>
          ) : dashData?.recentFiles && dashData.recentFiles.length > 0 ? (
            <div className="space-y-[2px]">
              {dashData.recentFiles.map((file) => (
                <Link key={file.id} href="/arxius">
                  <div className="flex items-center gap-10 px-12 py-10 rounded-card hover:bg-surface transition-colors group">
                    <div className="w-[28px] h-[28px] rounded-small bg-surface border border-border flex items-center justify-center flex-shrink-0 group-hover:border-brand/20 transition-colors">
                      {fileIcon(file.mimetype)}
                    </div>
                    <span className="flex-1 text-[13px] text-text-primary truncate group-hover:text-brand transition-colors">{file.nom}</span>
                    <span className="text-[11px] text-text-tertiary flex-shrink-0 flex items-center gap-4">
                      <Clock size={10} />{timeAgo(file.updatedAt)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <Link href="/arxius">
              <div className="flex items-center gap-10 px-14 py-12 rounded-card border border-dashed border-border hover:border-brand/40 hover:bg-surface transition-all group">
                <div className="w-[28px] h-[28px] rounded-small bg-background border border-border flex items-center justify-center flex-shrink-0">
                  <File size={13} className="text-text-tertiary" />
                </div>
                <span className="text-[13px] text-text-tertiary group-hover:text-text-secondary transition-colors">Obre l&apos;espai d&apos;arxius</span>
                <ArrowRight size={12} className="text-text-tertiary ml-auto group-hover:text-brand transition-colors" />
              </div>
            </Link>
          )}
        </section>
      </div>

      {/* ── Right column (desktop) ──────────────────────────────────────────── */}
      <div className="hidden lg:block sticky top-28 space-y-20">
        <MiniCalendar />

        {/* Press alerts widget */}
        {!dashLoading && dashData && dashData.recentAlerts.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-10">
              <div className="flex items-center gap-6">
                <Newspaper size={13} className="text-text-tertiary" />
                <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary">ALERTES PREMSA</p>
              </div>
              {dashData.unreadAlerts > 0 && (
                <span className="bg-brand text-white text-[10px] font-bold rounded-pill px-6 py-1 min-w-[18px] text-center">
                  {dashData.unreadAlerts}
                </span>
              )}
            </div>
            <div className="space-y-6">
              {dashData.recentAlerts.map((alert) => (
                <a key={alert.id} href={alert.noticia.url} target="_blank" rel="noopener noreferrer">
                  <Card hover className="mb-6">
                    <div className="flex items-center gap-6 mb-4">
                      <span className="text-[10px] font-semibold text-brand bg-brand-light px-6 py-1 rounded-pill">
                        {alert.terme.terme}
                      </span>
                      <span className="text-[10px] text-text-tertiary">{alert.noticia.periodic.nom}</span>
                    </div>
                    <p className="text-[12px] font-medium text-text-primary line-clamp-2 leading-snug">{alert.noticia.titol}</p>
                    <p className="text-[11px] text-text-tertiary mt-4">{timeAgo(alert.createdAt)}</p>
                  </Card>
                </a>
              ))}
              <Link href="/xarxes-socials/premsa" className="flex items-center justify-center gap-6 py-8 text-[12px] text-text-tertiary hover:text-brand transition-colors">
                Veure totes <ArrowRight size={11} />
              </Link>
            </div>
          </section>
        )}

        {/* Recent interventions mini-list (fallback sidebar widget) */}
        {allIntervencions.length > 0 && (!dashData || dashData.recentAlerts.length === 0) && (
          <section>
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary mb-8 flex items-center gap-6">
              <TrendingUp size={12} />INTERVENCIONS
            </p>
            {allIntervencions.slice(0, 3).map((item) => (
              <Link key={item.id} href={`/intervencio/${item.id}`}>
                <Card hover className="mb-8">
                  <div className="flex items-center gap-8 mb-4">
                    <span className="text-[12px] text-text-tertiary">{formatShortDate(String(item.data))}</span>
                    {item.tipusIntervencio && <span className="text-[11px] text-text-tertiary">{TIPUS_LABELS[item.tipusIntervencio] || ""}</span>}
                  </div>
                  <p className="text-[13px] font-medium leading-snug">{item.politic}</p>
                  {item.resum && <p className="text-[12px] text-text-secondary mt-4 line-clamp-2">{item.resum}</p>}
                </Card>
              </Link>
            ))}
          </section>
        )}

        {/* Unread alerts count badge (if no alerts to show but there are some) */}
        {!dashLoading && dashData && dashData.unreadAlerts > 0 && dashData.recentAlerts.length === 0 && (
          <Link href="/xarxes-socials/premsa">
            <div className="flex items-center gap-10 px-14 py-12 bg-brand-light border border-brand/20 rounded-card hover:bg-brand/15 transition-colors">
              <Bell size={14} className="text-brand flex-shrink-0" />
              <div className="flex-1">
                <p className="text-[13px] font-semibold text-brand-text">{dashData.unreadAlerts} alertes de premsa</p>
                <p className="text-[11px] text-brand-text/70">Sense llegir</p>
              </div>
              <ArrowRight size={12} className="text-brand/50" />
            </div>
          </Link>
        )}
      </div>
    </div>
  );
}
