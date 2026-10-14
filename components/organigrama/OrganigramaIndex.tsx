"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MoreVertical,
  Network,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { TEMPLATES } from "@/lib/organigrama/templates";
import type { SearchHit } from "@/app/api/organigrama/search/route";
import { AMBIT_BADGE, AMBIT_LABELS, type Ambit } from "@/lib/organigrama/types";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Menu, MenuItem, MenuSeparator, Modal, Segmented } from "./editor/controls";
import { AtlesNouDialeg } from "./AtlesNouDialeg";

interface Item {
  id: string;
  nom: string;
  descripcio: string | null;
  ambit: Ambit;
  territori: string | null;
  miniatura: string | null;
  arxivat: boolean;
  shareExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  creatPer: { id: string; name: string } | null;
  editatPer: { id: string; name: string } | null;
  /** Vinculat a l'Atles (ORGAN | AMBIT | ARBRE) */
  atlesAbast?: string | null;
}

function relTime(d: string): string {
  const diff = Date.now() - new Date(d).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "ara mateix";
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  const dd = Math.round(h / 24);
  if (dd < 30) return `fa ${dd} ${dd === 1 ? "dia" : "dies"}`;
  return new Date(d).toLocaleDateString("ca-ES");
}

function AmbitBadge({ ambit, className = "" }: { ambit: Ambit; className?: string }) {
  const b = AMBIT_BADGE[ambit];
  return (
    <span className={`inline-flex items-center h-[20px] px-8 rounded-pill text-[10px] font-semibold uppercase tracking-[0.4px] ${className}`} style={{ background: b.bg, color: b.fg }}>
      {AMBIT_LABELS[ambit]}
    </span>
  );
}

export function OrganigramaIndex({ canEdit, canDelete }: { canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [arxivats, setArxivats] = useState(false);
  const [ambit, setAmbit] = useState<"TOTS" | Ambit>("TOTS");
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalHits, setGlobalHits] = useState<SearchHit[] | null>(null);

  useEffect(() => {
    const needle = q.trim();
    if (needle.length < 2) {
      setGlobalHits(null);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/organigrama/search?q=${encodeURIComponent(needle)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then(setGlobalHits)
        .catch(() => setGlobalHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const [sort, setSort] = useState<"updated" | "nom">("updated");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [creating, setCreating] = useState(false);
  // Des de l'Atles (?atles=1&ambit=…&abast=…&organ=…): diàleg de creació vinculada
  const [creantAtles, setCreantAtles] = useState<null | { abast?: "ORGAN" | "AMBIT" | "ARBRE"; ambit?: { id: string; nom: string }; organId?: string }>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("atles") !== "1" || !canEdit) return;
    const abast = sp.get("abast");
    const ambit = sp.get("ambit");
    setCreantAtles({
      abast: abast === "ORGAN" || abast === "AMBIT" || abast === "ARBRE" ? abast : undefined,
      ambit: ambit ? { id: ambit, nom: sp.get("nom") || ambit } : undefined,
      organId: sp.get("organ") ?? undefined,
    });
  }, [canEdit]);
  const [menu, setMenu] = useState<{ item: Item; x: number; y: number } | null>(null);

  useEffect(() => {
    try {
      const v = localStorage.getItem("clio:organigrama:view");
      if (v === "list" || v === "grid") setView(v);
    } catch {
      /* ignora */
    }
  }, []);
  const changeView = (v: "grid" | "list") => {
    setView(v);
    try {
      localStorage.setItem("clio:organigrama:view", v);
    } catch {
      /* ignora */
    }
  };

  const load = useCallback(async () => {
    setItems(null);
    const res = await fetch(`/api/organigrama${arxivats ? "?arxivats=1" : ""}`, { cache: "no-store" });
    setItems(res.ok ? await res.json() : []);
  }, [arxivats]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!items) return null;
    const norm = (s: string) => s.toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");
    const needle = norm(q.trim());
    return items
      .filter((i) => ambit === "TOTS" || i.ambit === ambit)
      .filter((i) => !needle || norm(`${i.nom} ${i.territori ?? ""} ${i.descripcio ?? ""}`).includes(needle))
      .sort((a, b) => (sort === "nom" ? a.nom.localeCompare(b.nom, "ca") : b.updatedAt.localeCompare(a.updatedAt)));
  }, [items, ambit, q, sort]);

  const patch = async (id: string, body: Record<string, unknown>) => {
    const res = await fetch(`/api/organigrama/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Error");
  };

  const setArchived = async (item: Item, arxivat: boolean) => {
    try {
      await patch(item.id, { arxivat });
      setItems((list) => list?.filter((i) => i.id !== item.id) ?? null);
      toast.toast(arxivat ? "Organigrama arxivat" : "Organigrama recuperat", "info", {
        action: {
          label: "Desfer",
          onClick: async () => {
            await patch(item.id, { arxivat: !arxivat }).catch(() => null);
            load();
          },
        },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const duplicate = async (item: Item) => {
    try {
      const res = await fetch("/api/organigrama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: `Còpia de ${item.nom}`.slice(0, 160), ambit: item.ambit, territori: item.territori, descripcio: item.descripcio, duplicarDe: item.id }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Error");
      toast.success("Organigrama duplicat", { action: { label: "Obrir", onClick: () => router.push(`/organigrama/${body.id}`) } });
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const remove = async (item: Item) => {
    if (!window.confirm(`Eliminar definitivament «${item.nom}» i tot el seu historial? Aquesta acció no es pot desfer.`)) return;
    const res = await fetch(`/api/organigrama/${item.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error((await res.json().catch(() => ({}))).error || "No s'ha pogut eliminar");
      return;
    }
    toast.success("Organigrama eliminat");
    setItems((list) => list?.filter((i) => i.id !== item.id) ?? null);
  };

  const openMenu = (e: React.MouseEvent, item: Item) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ item, x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - 220) });
  };

  return (
    <div className="max-w-[1400px] mx-auto">
      <div className="flex flex-wrap items-end gap-12 mb-20">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-page-title text-text-primary">Organigrames</h1>
          <p className="text-[13px] text-text-secondary mt-4">Estructura del partit: òrgans, secretaries, comitès i responsables</p>
        </div>
        {canEdit && (
          <button type="button" onClick={() => setCreating(true)} className="hidden lg:inline-flex items-center gap-6 h-[40px] px-16 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover">
            <Plus size={16} /> Nou organigrama
          </button>
        )}
        {canEdit && (
          <button type="button" onClick={() => setCreantAtles({})} className="hidden lg:inline-flex items-center gap-6 h-[40px] px-16 rounded-small border border-border bg-surface text-text-primary text-[13px] font-medium hover:bg-background" title="Genera un organigrama a partir dels òrgans de l'Atles">
            <Network size={16} /> Des de l&apos;Atles
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-8 mb-16">
        <div className="w-full sm:w-auto">
          <Segmented
            value={ambit}
            onChange={setAmbit}
            size="sm"
            options={[
              { value: "TOTS", label: "Tots" },
              { value: "NACIONAL", label: "Nacional" },
              { value: "VEGUERIA", label: "Vegueria" },
              { value: "COMARCAL", label: "Comarcal" },
              { value: "LOCAL", label: "Local" },
              { value: "SECTORIAL", label: "Sectorial" },
            ]}
          />
        </div>
        <div className="relative h-[34px] w-full sm:w-[280px]">
          <div className="h-[34px] rounded-small bg-surface border border-border focus-within:border-brand/40 px-10 flex items-center gap-6">
            <Search size={14} className="text-text-tertiary" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
              placeholder="Cerca organigrames o persones…"
              className="flex-1 bg-transparent outline-none text-[13px]"
              aria-label="Cerca organigrames i persones"
            />
          </div>
          {searchOpen && q.trim().length >= 2 && globalHits && globalHits.length > 0 && (
            <div className="absolute z-20 mt-4 w-full max-h-[280px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-hover">
              <p className="px-10 pt-8 pb-4 text-section-label uppercase text-text-tertiary">Persones i entitats</p>
              {globalHits.map((h) => (
                <button
                  key={`${h.organigramaId}-${h.nodeId}`}
                  type="button"
                  onMouseDown={() => router.push(`/organigrama/${h.organigramaId}?focus=${h.nodeId}`)}
                  className="w-full text-left px-10 py-6 hover:bg-background"
                >
                  <p className="text-[12px] font-medium text-text-primary truncate">{h.nom}</p>
                  <p className="text-[11px] text-text-tertiary truncate">
                    {h.carrec ? `${h.carrec} · ` : ""}
                    {h.organigramaNom}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as "updated" | "nom")} className="h-[34px] rounded-small border border-border bg-surface px-8 text-[13px]" aria-label="Ordenar">
          <option value="updated">Modificat recentment</option>
          <option value="nom">Nom A–Z</option>
        </select>
        <button
          type="button"
          onClick={() => setArxivats((a) => !a)}
          className={`inline-flex items-center gap-6 h-[34px] px-10 rounded-small border text-[13px] ${arxivats ? "border-brand bg-brand-light text-brand" : "border-border bg-surface text-text-secondary hover:text-text-primary"}`}
        >
          <Archive size={14} /> Arxivats
        </button>
        <div className="ml-auto hidden sm:flex gap-2 p-2 rounded-small bg-surface border border-border">
          <button type="button" onClick={() => changeView("grid")} className={`w-[30px] h-[28px] rounded-[6px] flex items-center justify-center ${view === "grid" ? "bg-brand-light text-brand" : "text-text-secondary"}`} aria-label="Vista de graella">
            <LayoutGrid size={14} />
          </button>
          <button type="button" onClick={() => changeView("list")} className={`w-[30px] h-[28px] rounded-[6px] flex items-center justify-center ${view === "list" ? "bg-brand-light text-brand" : "text-text-secondary"}`} aria-label="Vista de llista">
            <List size={14} />
          </button>
        </div>
      </div>

      {filtered === null && (
        <div className="grid gap-16 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[240px] rounded-card" />
          ))}
        </div>
      )}

      {filtered && filtered.length === 0 && (
        <div className="flex flex-col items-center text-center py-64 gap-12">
          <svg width="120" height="72" viewBox="0 0 120 72" aria-hidden>
            <rect x="42" y="4" width="36" height="18" rx="4" fill="#e8f0f9" stroke="#0f4c81" />
            <rect x="6" y="50" width="32" height="18" rx="4" fill="#e8f0f9" stroke="#0f4c81" />
            <rect x="44" y="50" width="32" height="18" rx="4" fill="#e8f0f9" stroke="#0f4c81" />
            <rect x="82" y="50" width="32" height="18" rx="4" fill="#e8f0f9" stroke="#0f4c81" />
            <path d="M60 22v14M22 50V36h76v14M60 36v14" fill="none" stroke="#9AAABB" />
          </svg>
          <p className="text-[15px] font-semibold text-text-primary">
            {items && items.length > 0 ? "Cap organigrama coincideix amb els filtres" : arxivats ? "No hi ha organigrames arxivats" : "Encara no hi ha cap organigrama"}
          </p>
          {items && items.length > 0 ? (
            <button type="button" className={BTN_SECONDARY} onClick={() => { setQ(""); setAmbit("TOTS"); }}>
              Esborrar filtres
            </button>
          ) : (
            canEdit && !arxivats && (
              <button type="button" className={BTN_PRIMARY} onClick={() => setCreating(true)}>
                <Plus size={14} /> Crea el primer organigrama
              </button>
            )
          )}
        </div>
      )}

      {filtered && filtered.length > 0 && view === "grid" && (
        <div className="grid gap-16 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              role="link"
              tabIndex={0}
              onClick={() => router.push(`/organigrama/${item.id}`)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/organigrama/${item.id}`)}
              onContextMenu={(e) => openMenu(e, item)}
              className="group relative rounded-card bg-surface border border-border shadow-card hover:shadow-card-hover hover:-translate-y-[1px] transition-all overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <div
                className="aspect-[16/10] bg-background border-b border-border relative flex items-center justify-center"
                style={item.miniatura ? undefined : { backgroundImage: "radial-gradient(#C9D3DE 1px, transparent 1px)", backgroundSize: "14px 14px" }}
              >
                {item.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.miniatura} alt="" className="w-full h-full object-contain" />
                ) : (
                  <Network size={28} className="text-text-tertiary" />
                )}
                <AmbitBadge ambit={item.ambit} className="absolute top-10 left-10" />
                {item.atlesAbast && (
                  <span className="absolute bottom-10 left-10 inline-flex items-center gap-4 h-[20px] px-8 rounded-pill bg-surface/90 border border-border text-[10px] font-semibold text-brand" title="Vinculat a l'Atles: es pot sincronitzar">
                    <Network size={10} /> Atles
                  </span>
                )}
                {item.shareExpiresAt && new Date(item.shareExpiresAt) > new Date() && (
                  <span
                    className="absolute top-10 right-10 inline-flex items-center gap-4 h-[20px] px-8 rounded-pill bg-surface/90 border border-border text-[10px] font-medium text-text-secondary"
                    title={`Enllaç públic actiu fins al ${new Date(item.shareExpiresAt).toLocaleDateString("ca-ES")}`}
                  >
                    <Link2 size={10} /> Compartit
                  </span>
                )}
              </div>
              <div className="p-14">
                <p className="text-[14px] font-semibold text-text-primary truncate pr-24">{item.nom}</p>
                <p className="text-[12px] text-text-secondary mt-2 truncate" title={new Date(item.updatedAt).toLocaleString("ca-ES")}>
                  {item.territori ? `${item.territori} · ` : ""}Actualitzat {relTime(item.updatedAt)}
                  {item.editatPer ? ` per ${item.editatPer.name}` : ""}
                </p>
              </div>
              {(canEdit || canDelete) && (
                <button
                  type="button"
                  onClick={(e) => openMenu(e, item)}
                  className="absolute right-8 bottom-12 w-[28px] h-[28px] rounded-small flex items-center justify-center text-text-secondary hover:bg-background opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100"
                  aria-label="Més accions"
                >
                  <MoreVertical size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {filtered && filtered.length > 0 && view === "list" && (
        <div className="rounded-card bg-surface border border-border overflow-hidden">
          {filtered.map((item, i) => (
            <div
              key={item.id}
              role="link"
              tabIndex={0}
              onClick={() => router.push(`/organigrama/${item.id}`)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/organigrama/${item.id}`)}
              onContextMenu={(e) => openMenu(e, item)}
              className={`h-[60px] px-12 flex items-center gap-12 hover:bg-background cursor-pointer ${i ? "border-t border-border" : ""}`}
            >
              <div className="w-[64px] h-[40px] rounded-[6px] bg-background border border-border overflow-hidden flex items-center justify-center shrink-0">
                {item.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.miniatura} alt="" className="w-full h-full object-contain" />
                ) : (
                  <Network size={16} className="text-text-tertiary" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-text-primary truncate">{item.nom}</p>
                <p className="text-[11px] text-text-tertiary truncate">{item.territori ?? item.descripcio ?? ""}</p>
              </div>
              <AmbitBadge ambit={item.ambit} className="hidden sm:inline-flex" />
              <span className="hidden md:block w-[160px] text-[12px] text-text-secondary text-right truncate">{relTime(item.updatedAt)}</span>
              {(canEdit || canDelete) && (
                <button type="button" onClick={(e) => openMenu(e, item)} className="w-[28px] h-[28px] rounded-small flex items-center justify-center text-text-secondary hover:bg-surface" aria-label="Més accions">
                  <MoreVertical size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {menu && (
        <Menu onClose={() => setMenu(null)} className="fixed" style={{ left: menu.x, top: menu.y }}>
          <MenuItem label="Obrir" onClick={() => router.push(`/organigrama/${menu.item.id}`)} />
          {canEdit && (
            <>
              <MenuItem icon={<Copy size={14} />} label="Duplicar" onClick={() => { duplicate(menu.item); setMenu(null); }} />
              <MenuSeparator />
              {menu.item.arxivat ? (
                <MenuItem icon={<ArchiveRestore size={14} />} label="Recuperar" onClick={() => { setArchived(menu.item, false); setMenu(null); }} />
              ) : (
                <MenuItem icon={<Archive size={14} />} label="Arxivar" onClick={() => { setArchived(menu.item, true); setMenu(null); }} />
              )}
            </>
          )}
          {canDelete && (
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar definitivament" danger onClick={() => { remove(menu.item); setMenu(null); }} />
          )}
        </Menu>
      )}

      {creantAtles && <AtlesNouDialeg inicial={creantAtles} onClose={() => setCreantAtles(null)} onCreated={(id) => router.push(`/organigrama/${id}`)} />}
      {creating && <NewDiagramDialog onClose={() => setCreating(false)} onCreated={(id) => router.push(`/organigrama/${id}`)} />}
    </div>
  );
}

// ─── Nou organigrama ─────────────────────────────────────────────────────────

function TemplatePreview({ id }: { id: string }) {
  const box = (x: number, y: number, w = 22, fill = "#e8f0f9") => <rect x={x} y={y} width={w} height={10} rx={2} fill={fill} stroke="#0f4c81" strokeWidth="0.8" />;
  const line = (d: string) => <path d={d} fill="none" stroke="#9AAABB" strokeWidth="0.8" />;
  return (
    <svg viewBox="0 0 100 60" className="w-full h-full">
      {id === "buit" && <rect x="30" y="20" width="40" height="20" rx="3" fill="none" stroke="#C9D3DE" strokeDasharray="3 2" />}
      {id === "cen" && (
        <>
          {box(39, 4, 22, "#0f4c81")}
          {line("M50 14v6M11 20h78M11 20v6M30 20v6M50 20v6M70 20v6M89 20v6")}
          {[0, 1, 2, 3, 4].map((i) => <g key={i}>{box(2 + i * 19.5, 26, 17)}</g>)}
          {line("M11 36v6M50 36v6M89 36v6")}
          {[0, 1, 2].map((i) => <g key={i}>{box(2 + i * 39, 42, 18)}</g>)}
        </>
      )}
      {id === "territorial" && (
        <>
          {box(4, 25, 20, "#D97706")}
          {line("M24 30h8M32 8v44M32 8h6M32 22h6M32 38h6M32 52h6")}
          {[3, 17, 33, 47].map((y) => <g key={y}>{box(38, y, 20, "#FEF3E2")}</g>)}
          {line("M58 8h8M58 22h8M58 38h8")}
          {[3, 17, 33].map((y) => <g key={y}>{box(66, y, 28, "#DDF5F2")}</g>)}
        </>
      )}
      {id === "comarcal" && (
        <>
          {box(36, 4, 28, "#0D9488")}
          {line("M50 14v6M14 20h72M14 20v6M38 20v6M62 20v6M86 20v6")}
          {[0, 1, 2, 3].map((i) => <g key={i}>{box(4 + i * 24, 26, 20)}</g>)}
          {line("M50 36v6M26 42h48")}
          {[0, 1, 2].map((i) => <g key={i}>{box(16 + i * 24, 44, 20, "#FEF3E2")}</g>)}
        </>
      )}
      {id === "local" && (
        <>
          {box(36, 6, 28, "#D97706")}
          {line("M50 16v8M20 24h60M20 24v8M40 24v8M60 24v8M80 24v8")}
          {[0, 1, 2, 3].map((i) => <g key={i}>{box(9 + i * 20, 32, 18)}</g>)}
          {box(70, 46, 26, "#F1EAFE")}
        </>
      )}
      {id === "secretaria" && (
        <>
          {box(38, 3, 24, "#16A34A")}
          {line("M50 13v5")}
          {box(38, 18, 24)}
          {line("M50 28v5M18 33h64M18 33v5M50 33v5M82 33v5")}
          {[0, 1, 2].map((i) => <g key={i}>{box(7 + i * 32, 38, 22)}</g>)}
          {line("M18 48v4M50 48v4M82 48v4")}
        </>
      )}
    </svg>
  );
}

function NewDiagramDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const toast = useToast();
  const [template, setTemplate] = useState("cen");
  const [nom, setNom] = useState("");
  const [ambit, setAmbit] = useState<Ambit>("NACIONAL");
  const [territori, setTerritori] = useState("");
  const [busy, setBusy] = useState(false);
  const tpl = TEMPLATES.find((t) => t.id === template)!;
  const territoriLabel = template === "secretaria" ? "Secretaria" : template === "local" ? "Municipi" : template === "comarcal" ? "Comarca" : "Territori";

  const pick = (id: string) => {
    setTemplate(id);
    const t = TEMPLATES.find((x) => x.id === id)!;
    setAmbit(t.ambit);
    if (!nom.trim() || TEMPLATES.some((x) => x.nom === nom)) setNom(id === "buit" ? "" : t.nom);
  };

  const create = async () => {
    if (!nom.trim()) return;
    setBusy(true);
    try {
      const dades = tpl.build({ territori: territori.trim() || undefined });
      const res = await fetch("/api/organigrama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: nom.trim(), ambit, territori: template === "secretaria" ? null : territori.trim() || null, dades }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "No s'ha pogut crear");
      onCreated(body.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setBusy(false);
    }
  };

  // Nom inicial segons la plantilla seleccionada per defecte
  useEffect(() => {
    setNom(tpl.nom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal
      title="Nou organigrama"
      onClose={onClose}
      width={720}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Cancel·la
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={create} disabled={!nom.trim() || busy}>
            {busy && <Loader2 size={14} className="animate-spin" />} Crear
          </button>
        </>
      }
    >
      <div className="space-y-16">
        <Field label="Nom">
          <input
            autoFocus
            className={`${INPUT} h-[40px] text-[14px]`}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
            maxLength={160}
            placeholder="Organigrama sense títol"
          />
        </Field>
        <div className="grid sm:grid-cols-2 gap-12">
          <Field label="Àmbit">
            <select className={INPUT} value={ambit} onChange={(e) => setAmbit(e.target.value as Ambit)}>
              {(Object.keys(AMBIT_LABELS) as Ambit[]).map((a) => (
                <option key={a} value={a}>{AMBIT_LABELS[a]}</option>
              ))}
            </select>
          </Field>
          {(ambit !== "NACIONAL" || template === "secretaria") && (
            <Field label={territoriLabel}>
              <input className={INPUT} value={territori} onChange={(e) => setTerritori(e.target.value)} placeholder={template === "secretaria" ? "Comunicació" : template === "local" ? "Vic" : "Osona"} maxLength={120} />
            </Field>
          )}
        </div>
        <div>
          <p className="text-section-label uppercase text-text-tertiary mb-8">Plantilla</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-10">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pick(t.id)}
                className={`relative rounded-small border p-8 text-left transition-all ${template === t.id ? "border-brand ring-2 ring-brand/15 bg-brand-light/40" : "border-border hover:border-brand/40"}`}
                aria-pressed={template === t.id}
              >
                {template === t.id && (
                  <span className="absolute top-6 right-6 w-[18px] h-[18px] rounded-full bg-brand text-white flex items-center justify-center">
                    <Check size={11} />
                  </span>
                )}
                <div className="aspect-[4/3] rounded-[6px] bg-background mb-6 p-6">
                  <TemplatePreview id={t.id} />
                </div>
                <p className="text-[12px] font-semibold text-text-primary">{t.nom}</p>
                <p className="text-[11px] text-text-secondary line-clamp-2">{t.descripcio}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
