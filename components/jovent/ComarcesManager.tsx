"use client";

import { useState } from "react";
import { MapPin, Search, ChevronDown, ChevronRight, Trash2, Tag } from "lucide-react";

const TERRITORI_LABELS: Record<string, string> = {
  BCN: "Barcelona", CENTRAL: "Central", GIRONA: "Girona",
  TARRAGONA: "Tarragona", EBRE: "Ebre", PONENT: "Ponent", PIRINEU: "Pirineu",
};

const TERRITORI_COLORS: Record<string, string> = {
  BCN: "#0F4C81", CENTRAL: "#16A34A", GIRONA: "#D97706",
  TARRAGONA: "#B91C1C", EBRE: "#0891B2", PONENT: "#7C3AED", PIRINEU: "#DB2777",
};

interface ComarcaRow {
  id: string;
  nom: string;
  territori: string;
  totalMunicipis: number;
  sinonims: Array<{ id: string; nom: string }>;
}

interface SinonimMunicipiRow {
  id: string;
  nom: string;
  municipiNom: string;
  comarcaNom: string;
  territori: string;
}

interface Props {
  isAdmin: boolean;
  comarques: ComarcaRow[];
  sinonimsMunicipi: SinonimMunicipiRow[];
}

export function ComarcesManager({ isAdmin, comarques, sinonimsMunicipi }: Props) {
  const [tab,    setTab]    = useState<"comarques" | "sinonims">("comarques");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loadingMunicipis, setLoadingMunicipis] = useState<Record<string, Array<{ id: string; nom: string; sinonims: Array<{ id: string; nom: string }> }>>>({});

  const filtered = comarques.filter((c) =>
    !search || c.nom.toLowerCase().includes(search.toLowerCase()) || c.territori.toLowerCase().includes(search.toLowerCase())
  );

  const grouped = Object.entries(TERRITORI_LABELS).map(([t, label]) => ({
    territori: t,
    label,
    color: TERRITORI_COLORS[t],
    comarques: filtered.filter((c) => c.territori === t),
  })).filter((g) => g.comarques.length > 0);

  const toggleComarca = async (comarcaId: string) => {
    const next = new Set(expanded);
    if (next.has(comarcaId)) {
      next.delete(comarcaId);
    } else {
      next.add(comarcaId);
      if (!loadingMunicipis[comarcaId]) {
        const res = await fetch(`/api/jovent/municipis?comarcaId=${comarcaId}`);
        if (res.ok) {
          const data = await res.json();
          setLoadingMunicipis((prev) => ({ ...prev, [comarcaId]: data }));
        }
      }
    }
    setExpanded(next);
  };

  const deleteSinonimComarca = async (sinonimId: string) => {
    if (!confirm("Eliminar aquest sinònim?")) return;
    await fetch("/api/jovent/sinonims", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipus: "comarca", id: sinonimId }),
    });
    window.location.reload();
  };

  const deleteSinonimMunicipi = async (sinonimId: string) => {
    if (!confirm("Eliminar aquest sinònim?")) return;
    await fetch("/api/jovent/sinonims", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipus: "municipi", id: sinonimId }),
    });
    window.location.reload();
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Comarques i municipis</h1>
          <p style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)", margin: "4px 0 0" }}>
            {comarques.length} comarques · Gestiona el catàleg i els sinònims d&apos;importació
          </p>
        </div>
        <div style={{ display: "flex", gap: 4, background: "var(--background,#F5F7FA)", borderRadius: 8, padding: 4, border: "1px solid var(--border,#E8EDF3)" }}>
          {(["comarques", "sinonims"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              style={{ padding: "6px 14px", borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none",
                background: tab === t ? "var(--surface,#fff)" : "transparent",
                color: tab === t ? "var(--text-primary,#0D1B2A)" : "var(--text-secondary,#6B7A8D)",
                boxShadow: tab === t ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>
              {t === "comarques" ? "Comarques" : "Sinònims"}
            </button>
          ))}
        </div>
      </div>

      {tab === "comarques" && (
        <>
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary,#9AAABB)" }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca comarca o territori…"
              style={{ width: "100%", padding: "9px 12px 9px 34px", borderRadius: 8, border: "1px solid var(--border,#E8EDF3)", fontSize: 13, background: "var(--surface,#fff)", boxSizing: "border-box" }}
            />
          </div>

          {grouped.map((g) => (
            <div key={g.territori} style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "12px 16px", background: "var(--background,#F5F7FA)", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--border,#E8EDF3)" }}>
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: g.color }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: g.color }}>{g.label}</span>
                <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", marginLeft: "auto" }}>{g.comarques.length} comarques</span>
              </div>
              {g.comarques.map((c) => (
                <div key={c.id}>
                  <div
                    onClick={() => toggleComarca(c.id)}
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", cursor: "pointer", borderTop: "1px solid var(--border,#E8EDF3)", transition: "background 100ms" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--background,#F5F7FA)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "")}>
                    {expanded.has(c.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <MapPin size={13} color="var(--text-tertiary,#9AAABB)" />
                    <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{c.nom}</span>
                    <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{c.totalMunicipis} municipis</span>
                    {c.sinonims.length > 0 && (
                      <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#8B5CF6" }}>
                        <Tag size={11} /> {c.sinonims.length} sin.
                      </span>
                    )}
                  </div>

                  {expanded.has(c.id) && (
                    <div style={{ padding: "0 16px 12px 40px", display: "flex", flexDirection: "column", gap: 6 }}>
                      {c.sinonims.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#8B5CF6", marginBottom: 6 }}>Sinònims d&apos;importació</div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {c.sinonims.map((s) => (
                              <div key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 20, fontSize: 11, color: "#5B21B6" }}>
                                {s.nom}
                                {isAdmin && (
                                  <button onClick={(e) => { e.stopPropagation(); deleteSinonimComarca(s.id); }}
                                    style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "#7C3AED", display: "flex" }}>
                                    <Trash2 size={10} />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 4 }}>
                        {(loadingMunicipis[c.id] ?? []).map((m) => (
                          <div key={m.id} style={{ fontSize: 12, padding: "4px 8px", borderRadius: 6, background: "var(--background,#F5F7FA)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span>{m.nom}</span>
                            {m.sinonims?.length > 0 && <span style={{ fontSize: 10, color: "#8B5CF6" }}>{m.sinonims.length} sin.</span>}
                          </div>
                        ))}
                        {!loadingMunicipis[c.id] && <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>Carregant…</div>}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </>
      )}

      {tab === "sinonims" && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", background: "var(--background,#F5F7FA)", borderBottom: "1px solid var(--border,#E8EDF3)", fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>
            Sinònims de municipi ({sinonimsMunicipi.length})
          </div>
          {sinonimsMunicipi.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center", fontSize: 13, color: "var(--text-tertiary,#9AAABB)" }}>
              Cap sinònim definit. Es crearan automàticament durant les importacions.
            </div>
          ) : (
            sinonimsMunicipi.map((s) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", padding: "10px 16px", borderTop: "1px solid var(--border,#E8EDF3)", gap: 12 }}>
                <Tag size={13} color="#3B82F6" />
                <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{s.nom}</span>
                <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>→ {s.municipiNom} · {s.comarcaNom} ({s.territori})</span>
                {isAdmin && (
                  <button onClick={() => deleteSinonimMunicipi(s.id)}
                    style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "#EF4444" }}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
