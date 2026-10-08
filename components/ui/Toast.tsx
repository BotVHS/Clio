"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { Check, X, AlertCircle, Info } from "lucide-react";

type ToastType = "success" | "error" | "info";

/** Acció opcional d'un toast (p.ex. "Desfer") */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  /** Durada en ms (per defecte 4 s, o 6 s si hi ha acció) */
  duration?: number;
}

interface Toast {
  id: string;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType, options?: ToastOptions) => void;
  success: (message: string, options?: ToastOptions) => void;
  error: (message: string, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message: string, type: ToastType = "info", options?: ToastOptions) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, message, type, action: options?.action }]);
    // SEC-011: Properly cleanup setTimeout to prevent memory leaks
    const duration = options?.duration ?? (options?.action ? 6000 : 4000);
    const timeoutId = setTimeout(() => dismiss(id), duration);
    return () => clearTimeout(timeoutId);
  }, [dismiss]);

  const success = useCallback((msg: string, options?: ToastOptions) => toast(msg, "success", options), [toast]);
  const error = useCallback((msg: string, options?: ToastOptions) => toast(msg, "error", options), [toast]);

  return (
    <ToastContext.Provider value={{ toast, success, error }}>
      {children}
      {/* Per sobre dels modals (z-[300]); regió viva única: els errors, a més, com a alerta */}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 left-1/2 -translate-x-1/2 flex flex-col gap-8 z-[350] lg:bottom-8 lg:left-auto lg:right-20 lg:translate-x-0 pointer-events-none print:hidden"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const [visible, setVisible] = useState(false);

  // SEC-011: Properly cleanup setTimeout - useEffect already returns cleanup function
  useEffect(() => {
    const timeoutId = setTimeout(() => setVisible(true), 10);
    return () => clearTimeout(timeoutId);
  }, []);

  const icons = {
    success: <Check size={14} className="text-green-600 shrink-0" />,
    error: <AlertCircle size={14} className="text-red-500 shrink-0" />,
    info: <Info size={14} className="text-blue-500 shrink-0" />,
  };

  const bg = {
    success: "bg-white border-green-200",
    error: "bg-white border-red-200",
    info: "bg-white border-border",
  };

  return (
    <div
      role={toast.type === "error" ? "alert" : undefined}
      className={`pointer-events-auto flex items-center gap-8 px-14 py-10 rounded-card border shadow-sm text-[13px] font-medium transition-all duration-200 ${bg[toast.type]} ${visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
    >
      {icons[toast.type]}
      <span className="text-text-primary">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => { toast.action?.onClick(); onDismiss(toast.id); }}
          className="ml-4 px-8 py-2 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light transition-colors"
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" onClick={() => onDismiss(toast.id)} aria-label="Tancar" className="ml-4 text-text-tertiary hover:text-text-primary">
        <X size={12} />
      </button>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
