"use client";

import { useEffect, useState, useCallback } from "react";
import { Laptop, Smartphone, Monitor, LogOut } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface SessionItem {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

function parseDevice(ua: string | null): { label: string; icon: typeof Laptop } {
  if (!ua) return { label: "Dispositiu desconegut", icon: Monitor };
  const isMobile = /Mobile|Android|iPhone/i.test(ua);
  let browser = "Navegador";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua)) browser = "Safari";
  let os = "";
  if (/Windows/.test(ua)) os = "Windows";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad/.test(ua)) os = "iOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return { label: [browser, os].filter(Boolean).join(" · "), icon: isMobile ? Smartphone : Laptop };
}

function formatRelative(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "ara mateix";
  if (mins < 60) return `fa ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `fa ${hours} h`;
  const days = Math.floor(hours / 24);
  return `fa ${days} d`;
}

export default function SessionsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [sessions, setSessions] = useState<SessionItem[] | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/me/sessions");
    if (res.ok) setSessions(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  async function revoke(id: string) {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/me/sessions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toastSuccess("Sessió tancada");
      await load();
    } catch {
      toastError("Error tancant la sessió");
    } finally {
      setRevokingId(null);
    }
  }

  async function revokeOthers() {
    setRevokingOthers(true);
    try {
      const res = await fetch("/api/me/sessions/revoke-others", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error();
      toastSuccess(`${data.revokedCount} sessió${data.revokedCount === 1 ? "" : "s"} tancada${data.revokedCount === 1 ? "" : "es"}`);
      await load();
    } catch {
      toastError("Error tancant les altres sessions");
    } finally {
      setRevokingOthers(false);
    }
  }

  if (!sessions) return null;
  const others = sessions.filter((s) => !s.current);

  return (
    <div className="max-w-2xl space-y-24">
      <div className="flex items-start justify-between gap-16">
        <div>
          <h1 className="text-page-title">Sessions actives</h1>
          <p className="text-[13px] text-text-secondary mt-6">
            Dispositius amb la teva sessió oberta actualment.
          </p>
        </div>
        {others.length > 0 && (
          <Button variant="secondary" size="sm" onClick={revokeOthers} loading={revokingOthers}>
            Tancar les altres
          </Button>
        )}
      </div>

      <div className="space-y-8">
        {sessions.map((s) => {
          const { label, icon: Icon } = parseDevice(s.userAgent);
          return (
            <Card key={s.id} className="flex items-center justify-between gap-16">
              <div className="flex items-center gap-12 min-w-0">
                <div className="w-[36px] h-[36px] rounded-full bg-background flex items-center justify-center shrink-0">
                  <Icon size={16} className="text-text-secondary" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-8">
                    <p className="text-[13px] font-medium text-text-primary truncate">{label}</p>
                    {s.current && (
                      <span className="text-[10px] font-semibold px-6 py-1 rounded-pill bg-brand-light text-brand shrink-0">
                        Aquesta sessió
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-tertiary mt-2">
                    {s.ipAddress ?? "IP desconeguda"} · vist {formatRelative(s.lastSeenAt)}
                  </p>
                </div>
              </div>
              {!s.current && (
                <button
                  type="button"
                  onClick={() => revoke(s.id)}
                  disabled={revokingId === s.id}
                  className="p-8 text-text-tertiary hover:text-red-500 transition-colors shrink-0"
                  aria-label="Tancar sessió"
                  title="Tancar sessió"
                >
                  <LogOut size={15} />
                </button>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
