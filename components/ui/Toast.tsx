"use client";

import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { Check, X, AlertCircle, Info } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message: string, type: ToastType = "info") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, message, type }]);
    // SEC-011: Properly cleanup setTimeout to prevent memory leaks
    const timeoutId = setTimeout(() => dismiss(id), 4000);
    return () => clearTimeout(timeoutId);
  }, [dismiss]);

  const success = useCallback((msg: string) => toast(msg, "success"), [toast]);
  const error = useCallback((msg: string) => toast(msg, "error"), [toast]);

  return (
    <ToastContext.Provider value={{ toast, success, error }}>
      {children}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 flex flex-col gap-8 z-50 lg:bottom-8 lg:left-auto lg:right-20 lg:translate-x-0 pointer-events-none">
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
      className={`pointer-events-auto flex items-center gap-8 px-14 py-10 rounded-card border shadow-sm text-[13px] font-medium transition-all duration-200 ${bg[toast.type]} ${visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
    >
      {icons[toast.type]}
      <span className="text-text-primary">{toast.message}</span>
      <button type="button" onClick={() => onDismiss(toast.id)} className="ml-4 text-text-tertiary hover:text-text-primary">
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
