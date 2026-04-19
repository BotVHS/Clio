"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowDown, X, Plus, Download } from "lucide-react";
import { ACTIVITAT_LABELS, ACTIVITAT_COLORS, ESTAT_LABELS, ESTAT_COLORS, POTENCIAL_LABELS } from "@/lib/jovent-data";

interface Militant {
  id: string;
  nom: string;
  municipi: string;
  comarca: string;
  territori: string;
  edat: number;
  dataNaix: string;
  dataAlta: string;
  estat: string;
  activitat: string;
  potencial: string;
  etiquetes: string[];
  _count?: { notes: number };
}

interface Props {
  initialMilitants: Militant[];
  initialTotal: number;
  densidade?: "compact" | "comfortable";
}

const TERRITORI_LABELS: Record<string, string> = {
  BCN: "Barcelona",
  CENTRAL: "Central",
  GIRONA: "Girona",
  TARRAGONA: "Tarragona",
  EBRE: "Ebre",
  PONENT: "Ponent",
  PIRINEU: "Pirineu",
};

export function MilitantsList({ initialMilitants, initialTotal, densidade = "comfortable" }: Props) {
  const router = useRouter();
  const [militants, setMilitants] = useState<Militant[]>(initialMilitants);
  const [total, setTotal]         = useState(initialTotal);
  const [page, setPage]           = useState(1);
  const [hasMore, setHasMore]     = useState(initialTotal > initialMilitants.length);
  const [search, setSearch]       = useState("");
  const [filterActivitat, setFilterActivitat] = useState("");
  const [filterEstat, setFilterEstat]         = useState("");
  const [filterPotencial, setFilterPotencial] = useState("");
  const [filterComarca, setFilterComarca]     = useState("");
  const [filterTerritori, setFilterTerritori] = useState("");
  const [sortBy, setSortBy]                   = useState("dataAlta");
  const [loading, setLoading]                 = useState(false);
  const [loadingMore, setLoadingMore]         = useState(false);

  const comarques = Array.from(new Set(initialMilitants.map((m) => m.comarca))).sort();
  const LIMIT = 50;

  const fetchFiltered = useCallback(async (params: Record<string, string>, append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const qs = new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
      const res = await fetch(`/api/jovent/militants?${qs}`);
      if (res.ok) {
        const data = await res.json();
        if (append) {
          setMilitants((prev) => [...prev, ...data.items]);
        } else {
          setMilitants(data.items);
        }
        setTotal(data.total);
        setHasMore(data.items.length === LIMIT);
      }
    } finally {
      if (append) setLoadingMore(false); else setLoading(false);
    }
  }, []);

  const applyFilters = (overrides: Record<string, string> = {}) => {
    setPage(1);
    fetchFiltered({
      search, activitat: filterActivitat, estat: filterEstat,
      potencial: filterPotencial, comarca: filterComarca,
      territori: filterTerritori,
      sortBy, page: "1", limit: String(LIMIT), ...overrides,
    });
  };

  const handleSearch = (v: string) => { setSearch(v); applyFilters({ search: v }); };
  const handleSort = (field: string) => {
    const next = field === sortBy ? sortBy : field;
    setSortBy(next);
    applyFilters({ sortBy: next });
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchFiltered({
      search, activitat: filterActivitat, estat: filterEstat,
      potencial: filterPotencial, comarca: filterComarca,
      territori: filterTerritori,
      sortBy, page: String(nextPage), limit: String(LIMIT),
    }, true);
  };

  const clearFilters = () => {
    setSearch(""); setFilterActivitat(""); setFilterEstat("");
    setFilterPotencial(""); setFilterComarca(""); setFilterTerritori("");
    setPage(1);
    fetchFiltered({ sortBy, page: "1", limit: String(LIMIT) });
  };

  const hasFilters = search || filterActivitat || filterEstat || filterPotencial || filterComarca || filterTerritori;

  const exportarCSV = () => {
    const headers = ["Nom", "Municipi", "Comarca", "Edat", "Activitat", "Potencial", "Estat", "Data alta"];
    const rows = militants.map((m) => [
      m.nom,
      m.municipi,
      m.comarca,
      m.edat,
      m.activitat,
      m.potencial,
      m.estat,
      new Date(m.dataAlta).toLocaleDateString("ca-ES"),
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href     = url;
    a.download = `militants-jovent-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const rowPad  = densidade === "compact" ? "8px 14px" : "12px 14px";
  const avatarSz = densidade === "compact" ? 26 : 32;

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Militants</h1>
          <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
            {loading ? "Carregant…" : `${militants.length} de ${total} militants`}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={exportarCSV}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--text-primary,#0D1B2A)" }}>
            <Download size={14} /> Exportar
          </button>
          <button
            onClick={() => router.push("/jovent/militants/nou")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            <Plus size={14} /> Nou militant
          </button>
        </div>
      </div>

      {/* Table card */}
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
        {/* Filters */}
        <div style={{ padding: 12, borderBottom: "1px solid var(--border,#E8EDF3)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1 1 260px", minWidth: 200 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary,#9AAABB)" }} />
            <input
              value={search} onChange={(e) => handleSearch(e.target.value)}
              placeholder="Cerca per nom, municipi o comarca…"
              style={{ width: "100%", padding: "8px 10px 8px 32px", borderRadius: 8, border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontFamily: "inherit", background: "var(--background,#F5F7FA)", color: "var(--text-primary,#0D1B2A)", outline: "none" }}
            />
          </div>
          <SelectFilter value={filterActivitat} onChange={(v) => { setFilterActivitat(v); applyFilters({ activitat: v }); }}
            placeholder="Activitat" options={Object.entries(ACTIVITAT_LABELS).map(([value, label]) => ({ value, label }))} />
          <SelectFilter value={filterPotencial} onChange={(v) => { setFilterPotencial(v); applyFilters({ potencial: v }); }}
            placeholder="Potencial" options={Object.entries(POTENCIAL_LABELS).map(([value, label]) => ({ value, label }))} />
          <SelectFilter value={filterEstat} onChange={(v) => { setFilterEstat(v); applyFilters({ estat: v }); }}
            placeholder="Estat" options={Object.entries(ESTAT_LABELS).map(([value, label]) => ({ value, label }))} />
          <SelectFilter value={filterComarca} onChange={(v) => { setFilterComarca(v); applyFilters({ comarca: v }); }}
            placeholder="Comarca" options={comarques.map((c) => ({ value: c, label: c }))} />
          <SelectFilter value={filterTerritori} onChange={(v) => { setFilterTerritori(v); applyFilters({ territori: v }); }}
            placeholder="Territori" options={Object.entries(TERRITORI_LABELS).map(([value, label]) => ({ value, label }))} />
          {hasFilters && (
            <button onClick={clearFilters} style={{
              padding: "6px 10px", fontSize: 11, fontWeight: 600, color: "var(--brand,#0F4C81)",
              background: "var(--brand-light,#E6EFF7)", border: "none", borderRadius: 6, cursor: "pointer",
              display: "inline-flex", alignItems: "center", gap: 4,
            }}>
              <X size={11} /> Esborrar filtres
            </button>
          )}
        </div>

        {/* Table header */}
        <div className="jv-militant-row" style={{
          fontSize: 10, fontWeight: 700, letterSpacing: "1.2px",
          textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)",
          borderBottom: "1px solid var(--border,#E8EDF3)", background: "var(--background,#F5F7FA)",
        }}>
          <SortHeader active={sortBy === "nom"} onClick={() => handleSort("nom")}>Militant</SortHeader>
          <div className="jv-col-hide-md">Municipi · Comarca</div>
          <SortHeader active={sortBy === "edat"} onClick={() => handleSort("edat")} className="jv-col-hide-md">Edat</SortHeader>
          <div className="jv-col-hide-md">Activitat</div>
          <SortHeader active={sortBy === "dataAlta"} onClick={() => handleSort("dataAlta")} className="jv-col-hide-md">Data alta</SortHeader>
          <div style={{ textAlign: "right" }}>Estat</div>
        </div>

        {/* Rows */}
        <div>
          {loading && (
            <div style={{ padding: 24, textAlign: "center", color: "var(--text-tertiary,#9AAABB)", fontSize: 13 }}>
              Carregant militants…
            </div>
          )}
          {!loading && militants.length === 0 && (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-tertiary,#9AAABB)", fontSize: 13 }}>
              Cap militant coincideix amb els filtres actuals.
            </div>
          )}
          {!loading && militants.map((m) => {
            const dataAlta = new Date(m.dataAlta).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
            return (
              <div
                key={m.id}
                className="jv-militant-row"
                onClick={() => router.push(`/jovent/militants/${m.id}`)}
                style={{
                  borderBottom: "1px solid var(--border,#E8EDF3)",
                  cursor: "pointer", transition: "background 100ms",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "var(--background,#F5F7FA)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <div style={{
                    width: avatarSz, height: avatarSz, borderRadius: "50%",
                    background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)",
                    fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    {m.nom.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.nom}</div>
                    {m.etiquetes.length > 0 && (
                      <div style={{ display: "flex", gap: 3, marginTop: 3 }}>
                        {m.etiquetes.slice(0, 2).map((e) => (
                          <span key={e} style={{ fontSize: 9, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: "var(--background,#F5F7FA)", color: "var(--text-tertiary,#9AAABB)", border: "1px solid var(--border,#E8EDF3)" }}>{e}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="jv-col-hide-md" style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)", minWidth: 0 }}>
                  <div style={{ color: "var(--text-primary,#0D1B2A)", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.municipi}</div>
                  <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{m.comarca}</div>
                </div>
                <div className="jv-col-hide-md" style={{ fontSize: 13, color: "var(--text-primary,#0D1B2A)" }}>{m.edat}</div>
                <div className="jv-col-hide-md">
                  <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${ACTIVITAT_COLORS[m.activitat]}15`, color: ACTIVITAT_COLORS[m.activitat] }}>
                    {ACTIVITAT_LABELS[m.activitat]}
                  </span>
                </div>
                <div className="jv-col-hide-md" style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)" }}>{dataAlta}</div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${ESTAT_COLORS[m.estat]}15`, color: ESTAT_COLORS[m.estat] }}>
                    {ESTAT_LABELS[m.estat]}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {!loading && (
          <div style={{ padding: 14, textAlign: "center", fontSize: 12, color: "var(--text-tertiary,#9AAABB)", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <span>Mostrant {militants.length} de {total} militants</span>
            {hasMore && (
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                style={{
                  padding: "7px 18px", borderRadius: 8, border: "1px solid var(--border,#E8EDF3)",
                  background: "var(--surface,#fff)", fontSize: 12, fontWeight: 600,
                  color: "var(--brand,#0F4C81)", cursor: loadingMore ? "not-allowed" : "pointer",
                  opacity: loadingMore ? 0.6 : 1,
                }}
              >
                {loadingMore ? "Carregant…" : "Carregar més"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SelectFilter({ value, onChange, placeholder, options }: {
  value: string; onChange: (v: string) => void; placeholder: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <select
      value={value} onChange={(e) => onChange(e.target.value)}
      style={{
        padding: "7px 28px 7px 10px", borderRadius: 8, border: "1px solid var(--border,#E8EDF3)",
        fontSize: 12, fontFamily: "inherit", background: "var(--surface,#fff)",
        color: value ? "var(--text-primary,#0D1B2A)" : "var(--text-tertiary,#9AAABB)",
        cursor: "pointer", appearance: "none", fontWeight: 500,
        backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239AAABB' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>")`,
        backgroundRepeat: "no-repeat", backgroundPosition: "right 8px center",
      }}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function SortHeader({ active, children, onClick, className }: { active: boolean; children: React.ReactNode; onClick: () => void; className?: string }) {
  return (
    <div onClick={onClick} className={className} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 3, color: active ? "var(--brand,#0F4C81)" : "inherit" }}>
      {children}
      {active && <ArrowDown size={10} />}
    </div>
  );
}
