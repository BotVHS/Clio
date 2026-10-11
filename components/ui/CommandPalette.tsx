"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Search, Mic, FileText, Landmark, BookOpen, FolderOpen, Loader2, Share2, Flag } from "lucide-react";
import type { UniversalHit, UniversalHitType } from "@/lib/cerca-universal";
import { useDrivePaletteItems, type PaletteItem } from "./useDrivePaletteItems";

const TYPE_META: Record<UniversalHitType, { label: string; icon: typeof Search }> = {
  intervencio: { label: "Intervenció", icon: Mic },
  proposta_resolucio: { label: "Proposta de Resolució", icon: FileText },
  municipi_decret: { label: "Municipi", icon: Landmark },
  programa_punt: { label: "Programa", icon: Flag },
  coneixement: { label: "Base de Coneixement", icon: BookOpen },
  drive: { label: "Arxius", icon: FolderOpen },
  post_social: { label: "Xarxes Socials", icon: Share2 },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<UniversalHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Consulta buida: arxius recents del Drive; prefix ">": accions ràpides
  const isCommand = query.trimStart().startsWith(">");
  const driveItems = useDrivePaletteItems(open, query, router.push);
  const showDrive = isCommand || !query.trim();

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setHits([]);
    setActiveIndex(0);
  }, []);

  // Drecera global Ctrl/Cmd+K — ignora quan el focus és dins d'un camp editable
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const isShortcut = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isShortcut) {
        // Pantalles amb paleta pròpia (editor d'Altaveu): s'obrien totes dues superposades
        if (document.querySelector("[data-paleta-propia]")) return;
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === "Escape" && open) close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  // Permet obrir-la des d'un botó (DesktopHeader/TopBar) sense passar-hi estat.
  useEffect(() => {
    function onOpenEvent() { setOpen(true); }
    window.addEventListener("clio:open-search", onOpenEvent);
    return () => window.removeEventListener("clio:open-search", onOpenEvent);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim() || query.trimStart().startsWith(">")) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(`/api/cerca-universal?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        setHits(data.hits ?? []);
        setActiveIndex(0);
      } catch {
        // abortada o error de xarxa — ignorem
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  function goTo(hit: UniversalHit) {
    close();
    router.push(hit.url);
  }

  function runItem(item: PaletteItem) {
    close();
    item.run();
  }

  // Reinicia la selecció en canviar de mode (recents/accions)
  useEffect(() => { if (showDrive) setActiveIndex(0); }, [showDrive, query]);

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (showDrive) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, driveItems.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
      else if (e.key === "Enter" && driveItems[activeIndex]) { e.preventDefault(); runItem(driveItems[activeIndex]); }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && hits[activeIndex]) {
      e.preventDefault();
      goTo(hits[activeIndex]);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[250] flex items-start justify-center pt-[10vh] px-16 bg-black/40 backdrop-blur-sm" onClick={close}>
      <div
        className="w-full max-w-[560px] bg-surface rounded-card border border-border shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-10 px-16 py-14 border-b border-border">
          {loading ? <Loader2 size={16} className="text-text-tertiary animate-spin shrink-0" /> : <Search size={16} className="text-text-tertiary shrink-0" />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Cerca a tot Clio… (escriu > per a accions)"
            className="flex-1 bg-transparent outline-none text-[15px] text-text-primary placeholder:text-text-tertiary"
          />
          <kbd className="hidden sm:inline text-[10px] text-text-tertiary border border-border rounded-small px-4 py-1">Esc</kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {showDrive && driveItems.map((item, i) => {
            const Icon = item.icon;
            const header = i === 0 || driveItems[i - 1].group !== item.group;
            return (
              <div key={item.key}>
                {header && (
                  <p className="px-16 pt-10 pb-4 text-[10px] uppercase tracking-wide text-text-tertiary">{item.group}</p>
                )}
                <button
                  type="button"
                  onClick={() => runItem(item)}
                  onMouseEnter={() => setActiveIndex(i)}
                  className={`w-full flex items-center gap-12 px-16 py-8 text-left transition-colors ${i === activeIndex ? "bg-background" : ""}`}
                >
                  <Icon size={15} className="text-text-tertiary shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-text-primary truncate">{item.label}</p>
                    {item.sub && <p className="text-[12px] text-text-tertiary truncate mt-1">{item.sub}</p>}
                  </div>
                  {item.hint && <span className="shrink-0 text-[11px] text-text-tertiary">{item.hint}</span>}
                </button>
              </div>
            );
          })}
          {isCommand && driveItems.length === 0 && (
            <p className="px-16 py-24 text-center text-[13px] text-text-tertiary">Cap acció coincideix</p>
          )}
          {!isCommand && hits.length === 0 && query.trim() && !loading && (
            <p className="px-16 py-24 text-center text-[13px] text-text-tertiary">Cap resultat per &quot;{query}&quot;</p>
          )}
          {hits.map((hit, i) => {
            const meta = TYPE_META[hit.type];
            const Icon = meta.icon;
            return (
              <button
                key={`${hit.type}-${hit.id}`}
                type="button"
                onClick={() => goTo(hit)}
                onMouseEnter={() => setActiveIndex(i)}
                className={`w-full flex items-start gap-12 px-16 py-10 text-left transition-colors ${
                  i === activeIndex ? "bg-background" : ""
                }`}
              >
                <Icon size={15} className="text-text-tertiary mt-2 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-text-primary truncate">{hit.title}</p>
                  {hit.snippet && <p className="text-[12px] text-text-tertiary truncate mt-1">{hit.snippet}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10px] uppercase tracking-wide text-text-tertiary">{meta.label}</p>
                  <p className="text-[11px] text-text-tertiary mt-2">{formatDate(hit.date)}</p>
                </div>
              </button>
            );
          })}
        </div>

        {!query.trim() && (
          <div className="px-16 py-12 border-t border-border flex items-center justify-between">
            <p className="text-[11px] text-text-tertiary">Cerca intervencions, propostes, municipi, coneixement i arxius</p>
            <a href="/cerca-universal" className="text-[11px] text-brand hover:underline" onClick={close}>
              Cerca avançada →
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
