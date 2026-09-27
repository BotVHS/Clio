"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { PremsaDesaDriveButton } from "@/components/xarxes-socials/PremsaDesaDriveButton";
import {
  Newspaper,
  Bell,
  Tag,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  CheckCheck,
  ChevronDown,
  AlertCircle,
  BookOpen,
  Eye,
  EyeOff,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Periodic {
  id: string;
  nom: string;
  zona: string;
  url: string;
  categoria: string;
}

interface Noticia {
  id: string;
  titol: string;
  resum: string | null;
  resumIA: string | null;
  url: string;
  autor: string | null;
  publicatAt: string;
  imatgeUrl: string | null;
  temes: string[];
  processatIA: string;
  periodic: Periodic;
}

interface Terme {
  id: string;
  terme: string;
  actiu: boolean;
  createdAt: string;
  _count: { alertes: number };
}

interface Alerta {
  id: string;
  llegida: boolean;
  createdAt: string;
  terme: { id: string; terme: string };
  noticia: {
    id: string;
    titol: string;
    resum: string | null;
    resumIA: string | null;
    url: string;
    publicatAt: string;
    imatgeUrl: string | null;
    temes: string[];
    periodic: { id: string; nom: string; url: string };
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "ara mateix";
  if (min < 60) return `fa ${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `fa ${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `fa ${d}d`;
  return new Date(date).toLocaleDateString("ca-CA", { day: "numeric", month: "short" });
}

const CATEGORIA_BADGE: Record<string, string> = {
  general:  "bg-brand-light text-brand-text",
  esportiu: "bg-emerald-50 text-emerald-700",
  economic: "bg-amber-50 text-amber-700",
  comarcal: "bg-violet-50 text-violet-700",
  estatal:  "bg-background text-text-secondary border border-border",
};

const CATEGORIA_LABEL: Record<string, string> = {
  general:  "General",
  esportiu: "Esportiu",
  economic: "Econòmic",
  comarcal: "Comarcal",
  estatal:  "Estatal",
};

// ─── Components ───────────────────────────────────────────────────────────────

function NewspaperAvatar({ nom }: { nom: string }) {
  const initial = nom.charAt(0).toUpperCase();
  return (
    <div className="w-[28px] h-[28px] rounded-small bg-brand-light flex items-center justify-center flex-shrink-0">
      <span className="text-[11px] font-bold text-brand-text">{initial}</span>
    </div>
  );
}

function NoticiaCard({ noticia }: { noticia: Noticia }) {
  const [expanded, setExpanded] = useState(false);
  const descrip = noticia.resumIA || noticia.resum;
  const catClass = CATEGORIA_BADGE[noticia.periodic.categoria] ?? CATEGORIA_BADGE.general;
  const catLabel = CATEGORIA_LABEL[noticia.periodic.categoria] ?? noticia.periodic.categoria;

  return (
    <div className="bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-text-tertiary transition-all duration-150">
      {/* Source row */}
      <div className="flex items-center justify-between px-16 pt-12 gap-8">
        <div className="flex items-center gap-8 min-w-0">
          <NewspaperAvatar nom={noticia.periodic.nom} />
          <span className="text-[12px] font-semibold text-text-primary truncate max-w-[120px]">
            {noticia.periodic.nom}
          </span>
          <span className={`text-[10px] font-medium px-6 py-1 rounded-pill ${catClass}`}>
            {catLabel}
          </span>
        </div>
        <span className="text-[11px] text-text-tertiary whitespace-nowrap flex-shrink-0">
          {timeAgo(noticia.publicatAt)}
        </span>
      </div>

      {/* Body */}
      <div className="px-16 pb-12 pt-8">
        <div className="flex gap-12">
          {noticia.imatgeUrl && (
            <img
              src={noticia.imatgeUrl}
              alt=""
              className="w-[68px] h-[68px] object-cover rounded-small flex-shrink-0 mt-1"
              onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
            />
          )}
          <div className="flex-1 min-w-0">
            <a
              href={noticia.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[14px] font-semibold text-text-primary hover:text-brand transition-colors line-clamp-2 leading-snug block"
            >
              {noticia.titol}
            </a>
            {descrip && (
              <p className={`text-[12px] text-text-secondary mt-4 leading-relaxed ${expanded ? "" : "line-clamp-2"}`}>
                {descrip}
              </p>
            )}
            {descrip && descrip.length > 100 && (
              <button
                onClick={() => setExpanded((v) => !v)}
                className="text-[12px] text-brand mt-2 hover:underline font-medium"
              >
                {expanded ? "Menys" : "Més"}
              </button>
            )}
            {noticia.temes.length > 0 && (
              <div className="flex flex-wrap gap-4 mt-8">
                {noticia.temes.slice(0, 4).map((t) => (
                  <span key={t} className="text-[11px] bg-background text-text-tertiary px-6 py-1 rounded-pill border border-border">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-8"><PremsaDesaDriveButton noticiaId={noticia.id} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AlertaCard({ alerta, onLlegir }: { alerta: Alerta; onLlegir: (id: string) => void }) {
  return (
    <div
      className={`border rounded-card transition-all duration-150 ${
        alerta.llegida
          ? "border-border bg-surface"
          : "border-brand/25 bg-brand-light/50 shadow-card"
      }`}
    >
      <div className="flex items-start gap-12 px-16 py-12">
        {!alerta.llegida && (
          <div className="w-[6px] h-[6px] rounded-full bg-brand mt-6 flex-shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-6 mb-6 flex-wrap">
            <span className="text-[11px] font-semibold text-brand-text bg-brand-light px-8 py-2 rounded-pill">
              {alerta.terme.terme}
            </span>
            <span className="text-[11px] text-text-tertiary">{alerta.noticia.periodic.nom}</span>
            <span className="text-[11px] text-text-tertiary">{timeAgo(alerta.createdAt)}</span>
          </div>
          <a
            href={alerta.noticia.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[14px] font-semibold text-text-primary hover:text-brand transition-colors line-clamp-2 block leading-snug"
          >
            {alerta.noticia.titol}
          </a>
          {(alerta.noticia.resumIA || alerta.noticia.resum) && (
            <p className="text-[12px] text-text-secondary mt-4 line-clamp-2 leading-relaxed">
              {alerta.noticia.resumIA || alerta.noticia.resum}
            </p>
          )}
        </div>
        {!alerta.llegida && (
          <button
            onClick={() => onLlegir(alerta.id)}
            title="Marcar com a llegida"
            className="text-text-tertiary hover:text-brand transition-colors flex-shrink-0 mt-2"
          >
            <Eye className="w-[14px] h-[14px]" />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Pàgina principal ─────────────────────────────────────────────────────────

export default function PremsaPage() {
  const { data: session } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<"feed" | "alertes" | "termes">("feed");

  // ── Feed state ──────────────────────────────────────────────────────────────
  const [noticies, setNoticies] = useState<Noticia[]>([]);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const feedCursorRef = useRef<string | null>(null);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedSearch, setFeedSearch] = useState("");
  const [feedCategoria, setFeedCategoria] = useState<string>("");

  // ── Alertes state ───────────────────────────────────────────────────────────
  const [alertes, setAlertes] = useState<Alerta[]>([]);
  const [alertesCursor, setAlertesCursor] = useState<string | null>(null);
  const alertesCursorRef = useRef<string | null>(null);
  const [alertesHasMore, setAlertesHasMore] = useState(false);
  const [alertesLoading, setAlertesLoading] = useState(false);
  const [noLlegidesCount, setNoLlegidesCount] = useState(0);
  const [soloNoLlegides, setSoloNoLlegides] = useState(false);

  // ── Termes state ────────────────────────────────────────────────────────────
  const [termes, setTermes] = useState<Terme[]>([]);
  const [termesLoading, setTermesLoading] = useState(false);
  const [nouTerme, setNouTerme] = useState("");
  const [afegintTerme, setAfegintTerme] = useState(false);

  // ── Feed: carregar notícies ──────────────────────────────────────────────────
  const loadNoticies = useCallback(
    async (reset = false) => {
      setFeedLoading(true);
      try {
        const params = new URLSearchParams({ limit: "30" });
        if (feedSearch) params.set("q", feedSearch);
        if (feedCategoria) params.set("categoria", feedCategoria);
        const cursor = reset ? null : feedCursorRef.current;
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/premsa/noticies?${params}`);
        const data = await res.json();

        setNoticies((prev) => (reset ? data.items : [...prev, ...data.items]));
        feedCursorRef.current = data.nextCursor ?? null;
        setFeedCursor(data.nextCursor ?? null);
        setFeedHasMore(data.hasMore);
      } catch {
        toastError("Error carregant notícies");
      } finally {
        setFeedLoading(false);
      }
    },
    [feedSearch, feedCategoria, toastError]
  );

  useEffect(() => {
    if (activeTab === "feed") {
      feedCursorRef.current = null;
      setFeedCursor(null);
      loadNoticies(true);
    }
  }, [activeTab, feedSearch, feedCategoria, loadNoticies]);

  // ── Alertes: carregar ────────────────────────────────────────────────────────
  const loadAlertes = useCallback(
    async (reset = false) => {
      setAlertesLoading(true);
      try {
        const params = new URLSearchParams({ limit: "20" });
        if (soloNoLlegides) params.set("noLlegides", "1");
        const cursor = reset ? null : alertesCursorRef.current;
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/premsa/alertes?${params}`);
        const data = await res.json();

        setAlertes((prev) => (reset ? data.items : [...prev, ...data.items]));
        alertesCursorRef.current = data.nextCursor ?? null;
        setAlertesCursor(data.nextCursor ?? null);
        setAlertesHasMore(data.hasMore);
        setNoLlegidesCount(data.noLlegideCount ?? 0);
      } catch {
        toastError("Error carregant alertes");
      } finally {
        setAlertesLoading(false);
      }
    },
    [soloNoLlegides, toastError]
  );

  useEffect(() => {
    if (activeTab === "alertes") {
      alertesCursorRef.current = null;
      setAlertesCursor(null);
      loadAlertes(true);
    }
  }, [activeTab, soloNoLlegides, loadAlertes]);

  useEffect(() => {
    fetch("/api/premsa/alertes?limit=1")
      .then((r) => r.json())
      .then((d) => setNoLlegidesCount(d.noLlegideCount ?? 0))
      .catch(() => null);
  }, []);

  async function marcarLlegida(id: string) {
    await fetch(`/api/premsa/alertes/${id}/llegir`, { method: "POST" });
    setAlertes((prev) => prev.map((a) => (a.id === id ? { ...a, llegida: true } : a)));
    setNoLlegidesCount((n) => Math.max(0, n - 1));
  }

  async function marcarTotesLlegides() {
    await fetch("/api/premsa/alertes/totes-llegides", { method: "POST" });
    setAlertes((prev) => prev.map((a) => ({ ...a, llegida: true })));
    setNoLlegidesCount(0);
    toastSuccess("Totes les alertes marcades com a llegides");
  }

  // ── Termes: carregar ─────────────────────────────────────────────────────────
  const loadTermes = useCallback(async () => {
    setTermesLoading(true);
    try {
      const res = await fetch("/api/premsa/termes");
      const data = await res.json();
      setTermes(data);
    } catch {
      toastError("Error carregant termes");
    } finally {
      setTermesLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    if (activeTab === "termes") loadTermes();
  }, [activeTab, loadTermes]);

  async function afegirTerme() {
    if (!nouTerme.trim()) return;
    setAfegintTerme(true);
    try {
      const res = await fetch("/api/premsa/termes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terme: nouTerme.trim() }),
      });
      if (!res.ok) {
        const err = await res.json();
        toastError(err.error || "Error afegint terme");
        return;
      }
      const t = await res.json();
      setTermes((prev) => [{ ...t, _count: { alertes: 0 } }, ...prev]);
      setNouTerme("");
      toastSuccess(`Terme "${t.terme}" afegit`);
    } finally {
      setAfegintTerme(false);
    }
  }

  async function eliminarTerme(id: string, terme: string) {
    if (!confirm(`Eliminar el terme "${terme}"?`)) return;
    await fetch(`/api/premsa/termes/${id}`, { method: "DELETE" });
    setTermes((prev) => prev.filter((t) => t.id !== id));
    toastSuccess("Terme eliminat");
  }

  async function toggleTerme(id: string) {
    const res = await fetch(`/api/premsa/termes/${id}`, { method: "PATCH" });
    const updated = await res.json();
    setTermes((prev) => prev.map((t) => (t.id === id ? { ...t, actiu: updated.actiu } : t)));
  }

  // ─── Tabs config ─────────────────────────────────────────────────────────────
  const tabs = [
    { id: "feed" as const, label: "Notícies", icon: Newspaper },
    {
      id: "alertes" as const,
      label: "Les meves alertes",
      icon: Bell,
      badge: noLlegidesCount > 0 ? noLlegidesCount : undefined,
    },
    { id: "termes" as const, label: "Termes seguits", icon: Tag },
  ];

  // ─── Skeleton ─────────────────────────────────────────────────────────────────
  function FeedSkeleton() {
    return (
      <div className="space-y-8">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="bg-surface border border-border rounded-card shadow-card animate-pulse">
            <div className="px-16 pt-12 pb-0 flex items-center gap-8">
              <div className="w-[28px] h-[28px] rounded-small bg-background" />
              <div className="h-[12px] bg-background rounded w-[100px]" />
              <div className="h-[12px] bg-background rounded w-[50px]" />
            </div>
            <div className="px-16 pb-12 pt-8 space-y-6">
              <div className="h-[14px] bg-background rounded w-3/4" />
              <div className="h-[14px] bg-background rounded w-1/2" />
              <div className="h-[12px] bg-background rounded w-full" />
              <div className="h-[12px] bg-background rounded w-5/6" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-2xl space-y-20">

      {/* Capçalera */}
      <div className="flex items-center gap-12">
        <div className="w-[40px] h-[40px] rounded-card bg-brand-light flex items-center justify-center flex-shrink-0">
          <Newspaper className="w-[20px] h-[20px] text-brand-text" />
        </div>
        <div>
          <h1 className="text-[20px] font-bold text-text-primary">Monitor de Premsa</h1>
          <p className="text-[12px] text-text-tertiary mt-1">
            Notícies de Catalunya · s&apos;actualitzen en segon pla automàticament
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-6 px-16 py-10 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
                activeTab === tab.id
                  ? "border-brand text-brand-text"
                  : "border-transparent text-text-secondary hover:text-text-primary hover:border-text-tertiary"
              }`}
            >
              <Icon className="w-[14px] h-[14px]" />
              {tab.label}
              {tab.badge && (
                <span className="bg-brand text-white text-[10px] font-semibold rounded-pill px-6 py-1 min-w-[18px] text-center">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── TAB: FEED ──────────────────────────────────────────────────────────── */}
      {activeTab === "feed" && (
        <div className="space-y-16">
          {/* Filtres */}
          <div className="flex gap-8">
            <div className="relative flex-1">
              <Search className="absolute left-10 top-1/2 -translate-y-1/2 w-[14px] h-[14px] text-text-tertiary pointer-events-none" />
              <input
                type="text"
                placeholder="Cerca notícies..."
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                className="w-full pl-32 pr-12 py-8 text-[13px] border border-border rounded-card bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-colors text-text-primary placeholder:text-text-tertiary"
              />
            </div>
            <select
              value={feedCategoria}
              onChange={(e) => setFeedCategoria(e.target.value)}
              className="text-[13px] border border-border rounded-card px-12 py-8 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand bg-surface text-text-primary transition-colors"
            >
              <option value="">Totes les categories</option>
              <option value="general">General</option>
              <option value="comarcal">Comarcal</option>
              <option value="esportiu">Esportiu</option>
              <option value="economic">Econòmic</option>
              <option value="estatal">Estatal</option>
            </select>
            <button
              onClick={() => { feedCursorRef.current = null; setFeedCursor(null); loadNoticies(true); }}
              disabled={feedLoading}
              title="Actualitzar"
              className="p-8 border border-border rounded-card bg-surface hover:bg-background disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-[14px] h-[14px] text-text-secondary ${feedLoading ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Llista */}
          {feedLoading && noticies.length === 0 ? (
            <FeedSkeleton />
          ) : noticies.length === 0 ? (
            <div className="text-center py-48 text-text-tertiary">
              <BookOpen className="w-[36px] h-[36px] mx-auto mb-12 opacity-40" />
              <p className="text-[14px] font-medium text-text-secondary">Sense notícies</p>
              <p className="text-[12px] mt-4">
                Assegura&apos;t que hi ha periòdics actius amb RSS configurat
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {noticies.map((n) => (
                <NoticiaCard key={n.id} noticia={n} />
              ))}
              {feedHasMore && (
                <div className="flex justify-center pt-4">
                  <Button
                    variant="secondary"
                    onClick={() => loadNoticies(false)}
                    disabled={feedLoading}
                  >
                    {feedLoading ? (
                      <RefreshCw className="w-[14px] h-[14px] animate-spin" />
                    ) : (
                      <ChevronDown className="w-[14px] h-[14px]" />
                    )}
                    Carregar més
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── TAB: ALERTES ─────────────────────────────────────────────────────────── */}
      {activeTab === "alertes" && (
        <div className="space-y-16">
          {/* Controls */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-12">
              <button
                onClick={() => setSoloNoLlegides((v) => !v)}
                className={`flex items-center gap-6 text-[12px] font-medium px-12 py-6 rounded-small border transition-colors ${
                  soloNoLlegides
                    ? "bg-brand-light border-brand/30 text-brand-text"
                    : "bg-surface border-border text-text-secondary hover:bg-background"
                }`}
              >
                {soloNoLlegides ? <Eye className="w-[13px] h-[13px]" /> : <EyeOff className="w-[13px] h-[13px]" />}
                Només no llegides
              </button>
              {noLlegidesCount > 0 && (
                <span className="text-[12px] text-text-tertiary">
                  {noLlegidesCount} sense llegir
                </span>
              )}
            </div>
            {noLlegidesCount > 0 && (
              <Button variant="secondary" size="sm" onClick={marcarTotesLlegides}>
                <CheckCheck className="w-[13px] h-[13px]" />
                Marcar totes
              </Button>
            )}
          </div>

          {alertesLoading && alertes.length === 0 ? (
            <div className="space-y-8">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-surface border border-border rounded-card p-16 animate-pulse space-y-8">
                  <div className="h-[12px] bg-background rounded w-1/3" />
                  <div className="h-[14px] bg-background rounded w-2/3" />
                  <div className="h-[12px] bg-background rounded w-full" />
                </div>
              ))}
            </div>
          ) : alertes.length === 0 ? (
            <div className="text-center py-48 text-text-tertiary">
              <Bell className="w-[36px] h-[36px] mx-auto mb-12 opacity-40" />
              <p className="text-[14px] font-medium text-text-secondary">Sense alertes</p>
              <p className="text-[12px] mt-4">
                Afegeix termes de monitoratge per rebre notificacions
              </p>
              <button
                onClick={() => setActiveTab("termes")}
                className="mt-12 text-[12px] text-brand hover:underline font-medium"
              >
                Gestionar termes →
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {alertes.map((a) => (
                <AlertaCard key={a.id} alerta={a} onLlegir={marcarLlegida} />
              ))}
              {alertesHasMore && (
                <div className="flex justify-center pt-4">
                  <Button
                    variant="secondary"
                    onClick={() => loadAlertes(false)}
                    disabled={alertesLoading}
                  >
                    <ChevronDown className="w-[14px] h-[14px]" />
                    Carregar més
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── TAB: TERMES ───────────────────────────────────────────────────────────── */}
      {activeTab === "termes" && (
        <div className="space-y-16">
          {/* Afegir terme */}
          <Card className="space-y-12">
            <div>
              <h3 className="text-[13px] font-semibold text-text-primary">
                Afegir terme de monitoratge
              </h3>
              <p className="text-[12px] text-text-secondary mt-4">
                La IA analitzarà totes les notícies noves i t&apos;avisarà quan en trobi
                que siguin rellevants per al teu terme.
              </p>
            </div>
            <div className="flex gap-8">
              <input
                type="text"
                placeholder="p.ex. «Aliança Catalana», «pressupostos», «Ripoll»..."
                value={nouTerme}
                onChange={(e) => setNouTerme(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") afegirTerme(); }}
                className="flex-1 text-[13px] border border-border rounded-card px-12 py-8 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-colors text-text-primary placeholder:text-text-tertiary bg-surface"
                maxLength={200}
              />
              <Button
                onClick={afegirTerme}
                disabled={afegintTerme || !nouTerme.trim()}
              >
                <Plus className="w-[14px] h-[14px]" />
                Afegir
              </Button>
            </div>
          </Card>

          {/* Llista de termes */}
          {termesLoading ? (
            <div className="space-y-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="bg-surface border border-border rounded-card p-16 animate-pulse">
                  <div className="h-[14px] bg-background rounded w-1/3" />
                </div>
              ))}
            </div>
          ) : termes.length === 0 ? (
            <div className="text-center py-32 text-text-tertiary">
              <Tag className="w-[28px] h-[28px] mx-auto mb-8 opacity-40" />
              <p className="text-[13px]">Encara no tens cap terme de monitoratge</p>
            </div>
          ) : (
            <div className="space-y-6">
              {termes.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between border rounded-card px-16 py-12 transition-colors ${
                    t.actiu
                      ? "border-border bg-surface shadow-card"
                      : "border-border bg-background opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-12">
                    {/* Toggle */}
                    <button
                      onClick={() => toggleTerme(t.id)}
                      title={t.actiu ? "Desactivar" : "Activar"}
                      className={`relative w-[36px] h-[20px] rounded-pill transition-colors flex-shrink-0 ${
                        t.actiu ? "bg-brand" : "bg-text-tertiary"
                      }`}
                    >
                      <span
                        className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${
                          t.actiu ? "translate-x-[16px]" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <div>
                      <span className={`text-[13px] font-medium ${t.actiu ? "text-text-primary" : "text-text-tertiary"}`}>
                        {t.terme}
                      </span>
                      <span className="ml-8 text-[11px] text-text-tertiary">
                        {t._count.alertes} alerta{t._count.alertes !== 1 ? "s" : ""}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => eliminarTerme(t.id, t.terme)}
                    className="text-text-tertiary hover:text-red-500 transition-colors"
                    title="Eliminar terme"
                  >
                    <Trash2 className="w-[14px] h-[14px]" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Info */}
          <div className="flex items-start gap-10 p-12 bg-brand-light/60 border border-brand/20 rounded-card">
            <AlertCircle className="w-[14px] h-[14px] text-brand-text mt-1 flex-shrink-0" />
            <p className="text-[12px] text-brand-text leading-relaxed">
              El sistema analitza les notícies en segon pla. Les alertes es generen
              automàticament quan la IA detecta que una notícia és rellevant per al teu terme.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
