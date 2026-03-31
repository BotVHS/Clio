"use client";

import { useEffect, useState, useCallback } from "react";
import { X, AlertTriangle, CheckCircle2, XCircle, Info } from "lucide-react";

// ─── Tipus ────────────────────────────────────────────────────────────────────

type AlertColor = "YELLOW" | "GREEN" | "RED" | "BLUE";
type AlertType  = "BANNER" | "MODAL" | "TOAST";

interface AlertItem {
  id: string;
  title: string;
  message: string;
  color: AlertColor;
  type: AlertType;
  frequency: "ONCE" | "ALWAYS" | "SCHEDULED";
}

// ─── Estils per color ─────────────────────────────────────────────────────────

const BANNER_STYLES: Record<AlertColor, string> = {
  YELLOW: "bg-yellow-50  border-yellow-300 text-yellow-900",
  GREEN:  "bg-green-50   border-green-300  text-green-900",
  RED:    "bg-red-50     border-red-300    text-red-900",
  BLUE:   "bg-blue-50    border-blue-300   text-blue-900",
};

const ICON_COLOR: Record<AlertColor, string> = {
  YELLOW: "text-yellow-500",
  GREEN:  "text-green-500",
  RED:    "text-red-500",
  BLUE:   "text-blue-500",
};

const MODAL_HEADER: Record<AlertColor, string> = {
  YELLOW: "bg-yellow-100 border-yellow-200",
  GREEN:  "bg-green-100  border-green-200",
  RED:    "bg-red-100    border-red-200",
  BLUE:   "bg-blue-100   border-blue-200",
};

const TOAST_STYLES: Record<AlertColor, string> = {
  YELLOW: "bg-yellow-50  border-yellow-300 text-yellow-900",
  GREEN:  "bg-green-50   border-green-300  text-green-900",
  RED:    "bg-red-50     border-red-300    text-red-900",
  BLUE:   "bg-blue-50    border-blue-300   text-blue-900",
};

function AlertIcon({ color, size = 16 }: { color: AlertColor; size?: number }) {
  const cls = ICON_COLOR[color];
  if (color === "GREEN")  return <CheckCircle2  size={size} className={cls} />;
  if (color === "RED")    return <XCircle        size={size} className={cls} />;
  if (color === "BLUE")   return <Info           size={size} className={cls} />;
  return <AlertTriangle size={size} className={cls} />;
}

// ─── Banner ───────────────────────────────────────────────────────────────────

function Banner({ alert, onDismiss }: { alert: AlertItem; onDismiss: () => void }) {
  return (
    <div className={`flex items-start gap-12 px-16 py-12 border-b ${BANNER_STYLES[alert.color]}`}>
      <AlertIcon color={alert.color} size={16} />
      <div className="flex-1 min-w-0">
        <span className="text-[13px] font-semibold">{alert.title}</span>
        {alert.message && (
          <p className="text-[12px] mt-1 opacity-80">{alert.message}</p>
        )}
      </div>
      <button onClick={onDismiss} className="shrink-0 p-2 hover:opacity-60 transition-opacity" aria-label="Tancar">
        <X size={14} />
      </button>
    </div>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────

function AlertModal({ alert, onDismiss }: { alert: AlertItem; onDismiss: () => void }) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-16 bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-[420px] bg-surface rounded-card border border-border shadow-xl overflow-hidden">
        <div className={`flex items-center gap-12 px-20 py-16 border-b ${MODAL_HEADER[alert.color]}`}>
          <AlertIcon color={alert.color} size={20} />
          <h2 className="text-[15px] font-semibold text-text-primary flex-1">{alert.title}</h2>
          <button onClick={onDismiss} className="p-4 text-text-tertiary hover:text-text-primary transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="px-20 py-16">
          <p className="text-[14px] text-text-secondary leading-relaxed">{alert.message}</p>
        </div>
        <div className="px-20 pb-16">
          <button
            onClick={onDismiss}
            className="w-full py-10 bg-brand text-white text-[14px] font-medium rounded-small hover:bg-brand-hover transition-colors"
          >
            Entès
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function AlertToast({ alert, onDismiss }: { alert: AlertItem; onDismiss: () => void }) {
  // Auto-dismiss after 8s for ONCE alerts
  useEffect(() => {
    if (alert.frequency !== "ALWAYS") {
      const t = setTimeout(onDismiss, 8000);
      return () => clearTimeout(t);
    }
  }, [alert.id, alert.frequency, onDismiss]);

  return (
    <div className={`flex items-start gap-10 px-14 py-12 rounded-card border shadow-lg max-w-[340px] animate-slide-up ${TOAST_STYLES[alert.color]}`}>
      <AlertIcon color={alert.color} size={16} />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold">{alert.title}</p>
        {alert.message && <p className="text-[12px] mt-2 opacity-80">{alert.message}</p>}
      </div>
      <button onClick={onDismiss} className="shrink-0 p-1 hover:opacity-60 transition-opacity">
        <X size={13} />
      </button>
    </div>
  );
}

// ─── Renderer principal ───────────────────────────────────────────────────────

export function AlertRenderer() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/alerts")
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setAlerts(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const dismiss = useCallback(async (id: string, frequency: string) => {
    setDismissed((prev) => { const s = new Set(Array.from(prev)); s.add(id); return s; });
    if (frequency === "ONCE") {
      await fetch(`/api/alerts/${id}/dismiss`, { method: "POST" }).catch(() => {});
    }
  }, []);

  const visible = alerts.filter((a) => !dismissed.has(a.id));
  const banners = visible.filter((a) => a.type === "BANNER");
  const modals  = visible.filter((a) => a.type === "MODAL");
  const toasts  = visible.filter((a) => a.type === "TOAST");

  // Show only first modal at a time
  const currentModal = modals[0] ?? null;

  return (
    <>
      {/* Banners — sota el TopBar (fixed top) */}
      {banners.length > 0 && (
        <div className="fixed top-[48px] left-0 right-0 z-[100] lg:left-[200px]">
          {banners.map((a) => (
            <Banner key={a.id} alert={a} onDismiss={() => dismiss(a.id, a.frequency)} />
          ))}
        </div>
      )}

      {/* Modal */}
      {currentModal && (
        <AlertModal alert={currentModal} onDismiss={() => dismiss(currentModal.id, currentModal.frequency)} />
      )}

      {/* Toasts — cantonada inferior dreta */}
      {toasts.length > 0 && (
        <div className="fixed bottom-[80px] right-16 z-[100] space-y-8 lg:bottom-16">
          {toasts.map((a) => (
            <AlertToast key={a.id} alert={a} onDismiss={() => dismiss(a.id, a.frequency)} />
          ))}
        </div>
      )}
    </>
  );
}
