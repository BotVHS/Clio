"use client";

/**
 * Campana de notificacions de la capçalera (escriptori i mòbil).
 * Comptador de no llegides amb polling cada 60 s (només amb la pestanya
 * visible) i en recuperar el focus. El desplegable llista les notificacions,
 * les marca com a llegides i navega a la seva URL.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AtSign, Bell, CheckCheck, Clapperboard, FolderUp, Loader2, MessageSquare, Share2, Info, Eye } from "lucide-react";
import { formatFullDate, formatRelativeTime } from "@/components/drive/preview/ui";

type Tipus = "DRIVE_MENCIO" | "DRIVE_COMPARTIT" | "DRIVE_COMENTARI" | "DRIVE_PUJADA" | "SISTEMA" | "DRIVE_VIGILANCIA" | "ALTAVEU";

interface Notificacio {
  id: string;
  tipus: Tipus;
  titol: string;
  cos: string | null;
  url: string | null;
  llegida: boolean;
  createdAt: string;
  actor: { id: string; name: string | null } | null;
}

interface Pagina {
  items: Notificacio[];
  noLlegides: number;
  nextCursor: string | null;
}

const POLL_MS = 60_000;

const TIPUS_META: Record<Tipus, { icon: ReactNode; cls: string }> = {
  DRIVE_MENCIO: { icon: <AtSign size={13} />, cls: "bg-brand-light text-brand" },
  DRIVE_COMPARTIT: { icon: <Share2 size={13} />, cls: "bg-emerald-50 text-emerald-700" },
  DRIVE_COMENTARI: { icon: <MessageSquare size={13} />, cls: "bg-amber-50 text-amber-700" },
  DRIVE_PUJADA: { icon: <FolderUp size={13} />, cls: "bg-purple-50 text-purple-700" },
  SISTEMA: { icon: <Info size={13} />, cls: "bg-background text-text-secondary" },
  DRIVE_VIGILANCIA: { icon: <Eye size={13} />, cls: "bg-teal-50 text-teal-700" },
  // Altaveu: exportació acabada o fallida, comentaris, aprovacions, propostes MCP
  ALTAVEU: { icon: <Clapperboard size={13} />, cls: "bg-rose-50 text-rose-700" },
};

interface NotificationBellProps {
  /** "desktop": capçalera blanca; "mobile": barra superior de color de marca */
  variant?: "desktop" | "mobile";
}

export function NotificationBell({ variant = "desktop" }: NotificationBellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [noLlegides, setNoLlegides] = useState(0);
  const [items, setItems] = useState<Notificacio[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  /** Primera pàgina: actualitza el comptador (i la llista, si és oberta). */
  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notificacions", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data: Pagina = await res.json();
      setNoLlegides(data.noLlegides);
      setItems(data.items);
      setNextCursor(data.nextCursor);
      setError(null);
    } catch {
      setError("No s'han pogut carregar les notificacions");
    }
  }, []);

  // Polling cada 60 s amb la pestanya visible + en recuperar el focus
  useEffect(() => {
    refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    let last = Date.now();
    const onFocus = () => {
      // Evita ràfegues (focus + visibilitychange arriben junts)
      if (Date.now() - last < 5_000) return;
      last = Date.now();
      refresh();
    };
    const onVisible = () => { if (document.visibilityState === "visible") onFocus(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Tancar amb clic fora o Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Canvi de pàgina: tanca el desplegable
  useEffect(() => { setOpen(false); }, [pathname]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await refresh();
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/notificacions?cursor=${encodeURIComponent(nextCursor)}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data: Pagina = await res.json();
      setItems((prev) => [...prev, ...data.items.filter((n) => !prev.some((p) => p.id === n.id))]);
      setNextCursor(data.nextCursor);
      setNoLlegides(data.noLlegides);
    } catch {
      setError("No s'han pogut carregar més notificacions");
    } finally {
      setLoadingMore(false);
    }
  }

  async function markRead(body: { ids: string[] } | { totes: true }) {
    // Optimista: la campana respon a l'instant
    const ids = "ids" in body ? new Set(body.ids) : null;
    setItems((prev) => prev.map((n) => (!ids || ids.has(n.id) ? { ...n, llegida: true } : n)));
    setNoLlegides((c) => (ids ? Math.max(0, c - items.filter((n) => ids.has(n.id) && !n.llegida).length) : 0));
    try {
      const res = await fetch("/api/notificacions/llegir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.noLlegides === "number") setNoLlegides(data.noLlegides);
      }
    } catch { /* es corregirà al següent polling */ }
  }

  function openItem(n: Notificacio) {
    if (!n.llegida) markRead({ ids: [n.id] });
    setOpen(false);
    if (!n.url) return;
    // La pàgina d'arxius llegeix ?obrir= només en muntar-se: si ja hi som, recàrrega completa
    const target = new URL(n.url, window.location.origin);
    if (target.pathname === window.location.pathname) window.location.assign(n.url);
    else router.push(n.url);
  }

  const mobile = variant === "mobile";
  const badge = noLlegides > 99 ? "99+" : noLlegides > 9 ? "9+" : String(noLlegides);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={noLlegides > 0 ? `Notificacions (${noLlegides} sense llegir)` : "Notificacions"}
        title="Notificacions"
        className={
          mobile
            ? "relative p-6 text-white/60 hover:text-white transition-colors"
            : `relative p-4 -m-4 rounded-small transition-colors hover:bg-background ${noLlegides > 0 ? "text-brand" : "text-text-tertiary hover:text-text-primary"}`
        }
      >
        <Bell size={mobile ? 18 : 17} />
        {noLlegides > 0 && (
          <span
            className={`absolute -top-[2px] -right-[4px] min-w-[16px] h-[16px] px-3 rounded-pill text-[9px] font-bold flex items-center justify-center ${
              mobile ? "bg-white text-brand" : "bg-brand text-white ring-2 ring-surface"
            }`}
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notificacions"
          className={
            mobile
              ? "fixed left-0 right-0 top-[48px] z-50 mx-8 mt-4 bg-surface rounded-card border border-border shadow-card-hover flex flex-col max-h-[calc(100dvh-120px)]"
              : "absolute right-0 top-full mt-12 z-50 w-[380px] bg-surface rounded-card border border-border shadow-card-hover flex flex-col max-h-[min(560px,calc(100vh-80px))]"
          }
        >
          <div className="flex items-center justify-between gap-8 px-16 py-12 border-b border-border shrink-0">
            <p className="text-[13px] font-semibold text-text-primary">
              Notificacions
              {noLlegides > 0 && <span className="ml-6 text-[11px] font-medium text-text-tertiary">{noLlegides} sense llegir</span>}
            </p>
            <button
              type="button"
              onClick={() => markRead({ totes: true })}
              disabled={noLlegides === 0}
              className="inline-flex items-center gap-4 text-[11px] font-medium text-brand hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-default"
            >
              <CheckCheck size={13} /> Marcar-les totes
            </button>
          </div>

          <div className="overflow-y-auto overscroll-contain flex-1 min-h-0">
            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center py-32 text-text-tertiary">
                <Loader2 size={18} className="animate-spin" />
              </div>
            ) : error && items.length === 0 ? (
              <p role="alert" className="px-16 py-24 text-center text-[12px] text-red-700">{error}</p>
            ) : items.length === 0 ? (
              <div className="px-16 py-32 text-center">
                <Bell size={20} className="mx-auto text-text-tertiary" />
                <p className="mt-8 text-[13px] font-medium text-text-primary">Cap notificació</p>
                <p className="mt-2 text-[12px] text-text-tertiary">Aquí veuràs mencions, comparticions i activitat dels teus arxius.</p>
              </div>
            ) : (
              <ul className="py-4">
                {items.map((n) => {
                  const meta = TIPUS_META[n.tipus] ?? TIPUS_META.SISTEMA;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => openItem(n)}
                        className={`w-full text-left flex items-start gap-10 px-16 py-10 transition-colors hover:bg-background focus-visible:bg-background outline-none ${n.llegida ? "" : "bg-brand-light/40"}`}
                      >
                        <span className={`w-[28px] h-[28px] rounded-full flex items-center justify-center shrink-0 ${meta.cls}`}>{meta.icon}</span>
                        <span className="flex-1 min-w-0">
                          <span className={`block text-[12px] leading-snug text-text-primary ${n.llegida ? "" : "font-semibold"}`}>{n.titol}</span>
                          {n.cos && <span className="block text-[11px] text-text-secondary mt-2 line-clamp-2 break-words">{n.cos}</span>}
                          <time dateTime={n.createdAt} title={formatFullDate(n.createdAt)} className="block text-[10px] text-text-tertiary mt-4">
                            {formatRelativeTime(n.createdAt)}
                          </time>
                        </span>
                        {!n.llegida && <span aria-label="No llegida" className="w-[8px] h-[8px] rounded-full bg-brand shrink-0 mt-6" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {nextCursor && (
            <div className="border-t border-border px-16 py-8 shrink-0">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="w-full inline-flex items-center justify-center gap-6 text-[12px] font-medium text-brand hover:underline disabled:opacity-50"
              >
                {loadingMore && <Loader2 size={12} className="animate-spin" />}
                Carregar-ne més
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
